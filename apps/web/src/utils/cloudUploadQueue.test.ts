import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { apiBasePost } from '@/http/request';
import { CLOUD_UPLOAD_BATCH_SIZE, CLOUD_UPLOAD_CONCURRENCY, createCloudUploadQueue } from './cloudUploadQueue';

vi.mock('axios', () => ({ default: { put: vi.fn() } }));
vi.mock('@/http/request', () => ({ apiBasePost: vi.fn() }));
const post = vi.mocked(apiBasePost);
const put = vi.mocked(axios.put);
const photos = (count: number) =>
  Array.from({ length: count }, (_, i) => new File(['photo'], `photo-${i}.jpg`, { type: 'image/jpeg' }));
const ok = (data: any) => ({ status: 200, data, msg: '' });
const network = () => Object.assign(new Error('network'), { code: 'ERR_NETWORK' });
let serial = 0;
let confirmed: string[];
function fixture(url: string, data: any) {
  if (url.endsWith('/uploadFiles'))
    return ok(
      data.files.map((file: any) => ({
        filename: file.fileName,
        fileType: file.fileType,
        uploadUrl: `https://obs.test/${++serial}`,
        objectKey: `object-${serial}`,
        expiresIn: 900,
      })),
    );
  if (url.endsWith('/confirmUpload'))
    return ok(
      data.files.map((file: any) => {
        confirmed.push(file.objectKey);
        return { filename: file.fileName, fileId: file.objectKey, status: '已上传' };
      }),
    );
  throw new Error('Unexpected API');
}
beforeEach(() => {
  vi.useFakeTimers();
  serial = 0;
  confirmed = [];
  post.mockReset().mockImplementation(async (url, data) => fixture(url, data));
  put.mockReset().mockResolvedValue({} as never);
});
afterEach(() => vi.useRealTimers());

async function finish(queue: ReturnType<typeof createCloudUploadQueue>) {
  const running = queue.run();
  await vi.runAllTimersAsync();
  await running;
}

describe('云空间批量上传队列', () => {
  it('前面连续多个大文件时仍给后面的小文件补位，跨签名批次且不超出并发上限', async () => {
    const files = photos(64);
    const largeCount = CLOUD_UPLOAD_BATCH_SIZE + 1;
    for (const file of files.slice(0, largeCount)) Object.defineProperty(file, 'size', { value: 2 * 1024 ** 3 });
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    let active = 0, peak = 0;
    put.mockImplementation(async (_url, file) => {
      peak = Math.max(peak, ++active);
      if (file.size > 1024 ** 3) await hold;
      active--;
      return {} as never;
    });
    const queue = createCloudUploadQueue(files, null, () => {});
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(500);
    expect(queue.results().map((item) => item.taskId)).toEqual(files.slice(largeCount).map((_, i) => i + largeCount));
    // 小文件清空后，第三个名额也能传大文件。
    expect(queue.snapshot()).toMatchObject({ running: true, pending: largeCount, transferring: 3 });
    release();
    await run;
    expect(peak).toBe(CLOUD_UPLOAD_CONCURRENCY);
    expect(queue.snapshot().success).toBe(files.length);
    expect(put).toHaveBeenCalledTimes(files.length);
    expect(serial).toBe(files.length);
    for (const [, body] of post.mock.calls) expect(body.files.length).toBeLessThanOrEqual(CLOUD_UPLOAD_BATCH_SIZE);
  });

  it('只有一个慢文件在传时，稍后追加到其他目录的文件立即开始并先保存', async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    put.mockImplementationOnce(async () => { await hold; return {} as never; });
    const queue = createCloudUploadQueue(photos(1), 'video', () => {});
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(100);
    queue.append(photos(23).map((f) => new File([f], 'added-' + f.name)), 'photos');
    await vi.advanceTimersByTimeAsync(500);
    expect(queue.snapshot()).toMatchObject({ success: 23, running: true, pending: 1 });
    const folders = () => post.mock.calls.filter(([url]) => url.endsWith('/confirmUpload')).map(([, b]) => b.folderId);
    expect(folders()).toEqual(['photos', 'photos']);
    release();
    await run;
    expect(folders()).toEqual(['photos', 'photos', 'video']);
    expect(new Set(confirmed).size).toBe(24);
  });

  it('同批慢文件不会卡住先传完的文件，确认回执到达后才计入成功', async () => {
    let releaseTransfer!: () => void;
    let releaseSave!: () => void;
    const transfer = new Promise<void>((resolve) => { releaseTransfer = resolve; });
    const save = new Promise<void>((resolve) => { releaseSave = resolve; });
    put.mockImplementation(async (_url, file, options) => {
      if (file.name === 'photo-11.jpg') {
        options?.onUploadProgress?.({ loaded: 2, total: 5 } as any);
        await transfer;
      }
      return {} as never;
    });
    post.mockImplementation(async (url, data) => {
      if (url.endsWith('/confirmUpload')) await save;
      return fixture(url, data);
    });
    const changes = vi.fn();
    const queue = createCloudUploadQueue(photos(12), 'album-a', changes);
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(500);
    expect(post.mock.calls.filter(([url]) => url.endsWith('/confirmUpload')).map(([, data]) => data.files.length)).toEqual([11]);
    expect(queue.snapshot()).toMatchObject({ success: 0, saving: 11, transferring: 1 });
    expect(queue.snapshot().preview[0]).toMatchObject({ name: 'photo-11.jpg', progress: 40 });
    releaseSave();
    await vi.advanceTimersByTimeAsync(150);
    expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({
      success: 11, running: true, preview: [expect.objectContaining({ name: 'photo-11.jpg' })],
    }));
    releaseTransfer();
    await run;
    expect(confirmed).toHaveLength(12);
    expect(new Set(confirmed).size).toBe(12);
    expect(queue.snapshot()).toMatchObject({ success: 12, overall: 100, preview: [] });
  });

  it('传输与保存并行，前次确认未返回时不并发确认，取消后重试未保存的原对象', async () => {
    let releaseSave!: () => void;
    const save = new Promise<void>((resolve) => { releaseSave = resolve; });
    put.mockImplementation(async (_url, file) => {
      if (file.name === 'photo-3.jpg') await new Promise((resolve) => setTimeout(resolve, 450));
      return {} as never;
    });
    post.mockImplementation(async (url, data) => {
      if (url.endsWith('/confirmUpload')) await save;
      return fixture(url, data);
    });
    const queue = createCloudUploadQueue(photos(4), null, () => {});
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(900);
    expect(queue.snapshot()).toMatchObject({ saving: 4, success: 0, running: true });
    expect(post.mock.calls.filter(([url]) => url.endsWith('/confirmUpload'))).toHaveLength(1);
    queue.cancel();
    releaseSave();
    await run;
    expect(queue.snapshot()).toMatchObject({ success: 3, pending: 1 });
    await finish(queue);
    expect(put).toHaveBeenCalledTimes(4);
    expect(confirmed).toEqual(['object-1', 'object-2', 'object-3', 'object-4']);
  });

  it('上传中连续追加 30 批各 100 张，并发始终不超过 3，签名/确认每批最多 20 项，预览有界', async () => {
    let active = 0,
      peak = 0,
      previewPeak = 0;
    const files = photos(3000);
    let appended = false;
    put.mockImplementation(async (_url, _file, options) => {
      peak = Math.max(peak, ++active);
      if (!appended) {
        appended = true;
        for (let offset = 100; offset < files.length; offset += 100) queue.append(files.slice(offset, offset + 100), 'album-a');
      }
      options?.onUploadProgress?.({ loaded: 3, total: 5 } as any);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return {} as any;
    });
    const queue = createCloudUploadQueue(files.slice(0, 100), 'album-a', (state) => {
      previewPeak = Math.max(previewPeak, state.preview.length);
    });
    await finish(queue);
    expect(peak).toBe(CLOUD_UPLOAD_CONCURRENCY);
    expect(previewPeak).toBeLessThanOrEqual(8);
    expect(queue.snapshot()).toMatchObject({
      total: 3000,
      success: 3000,
      failed: 0,
      pending: 0,
      overall: 100,
      running: false,
    });
    expect(confirmed).toHaveLength(3000);
    expect(put).toHaveBeenCalledTimes(3000);
    for (const [url, data] of post.mock.calls) {
      expect(data.files.length).toBeLessThanOrEqual(CLOUD_UPLOAD_BATCH_SIZE);
      expect(data.files.every((file: any) => !('file' in file))).toBe(true);
      if (url.endsWith('/confirmUpload')) expect(data.folderId).toBe('album-a');
    }
    expect(post).toHaveBeenCalledTimes(300);
  });

  it('上传中追加的批次各自保留目标文件夹，确认请求不会跨文件夹合批', async () => {
    const first = photos(7);
    const second = photos(26).map((file) => new File([file], `second-${file.name}`));
    const third = photos(3).map((file) => new File([file], `third-${file.name}`));
    const queue = createCloudUploadQueue(first, 'first-folder', () => {});
    put.mockImplementationOnce(async () => {
      queue.append(second, 'second-folder');
      queue.append(third, null);
      return {} as any;
    });
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ total: 36, success: 36, failed: 0 });
    const confirms = post.mock.calls.filter(([url]) => url.endsWith('/confirmUpload')).map(([, data]) => data);
    expect(confirms.map((data) => [data.folderId, data.files.length])).toEqual([
      ['first-folder', 7], ['second-folder', 20], ['second-folder', 6], [null, 3],
    ]);
    for (const data of confirms) {
      expect(data.files.every((file: any) => data.folderId === 'first-folder' ? file.fileName.startsWith('photo-')
        : data.folderId === 'second-folder' ? file.fileName.startsWith('second-') : file.fileName.startsWith('third-'))).toBe(true);
    }
    expect(new Set(queue.results().map((item) => item.taskId)).size).toBe(36);
  });

  it('短暂传输失败自动退避重试，只在确认入库后报告成功', async () => {
    let state = '';
    put.mockRejectedValueOnce(network()).mockImplementation(async () => {
      expect(queue.snapshot().success).toBe(0);
      return {} as any;
    });
    const queue = createCloudUploadQueue(photos(1), null, (snapshot) => {
      if (snapshot.preview[0]?.status === 'retrying') state = 'retrying';
    });
    await finish(queue);
    expect(put).toHaveBeenCalledTimes(2);
    expect(state).toBe('retrying');
    expect(queue.snapshot().success).toBe(1);
  });

  it('自动重试耗尽后追加新批次不会重试失败项，显式重试只传剩余文件并保留原目标', async () => {
    let failing = true;
    put.mockImplementation(async (_url, file) => {
      if ((file as File).name === 'photo-1.jpg' && failing) throw network();
      return {} as any;
    });
    const queue = createCloudUploadQueue(photos(3), 'original-folder', () => {});
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 2, failed: 1 });
    expect(put).toHaveBeenCalledTimes(5);
    expect(queue.reservedFileNames()).toEqual(['photo-1.jpg']);
    queue.append([new File(['new'], 'new.jpg')], 'new-folder');
    await queue.run(false);
    expect(queue.snapshot()).toMatchObject({ total: 4, success: 3, failed: 1 });
    expect(put).toHaveBeenCalledTimes(6);
    expect(post.mock.calls.at(-1)![1].folderId).toBe('new-folder');
    failing = false;
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 4, failed: 0 });
    expect(put).toHaveBeenCalledTimes(7);
    expect(confirmed).toHaveLength(4);
    expect(post.mock.calls.at(-1)![1].folderId).toBe('original-folder');
    expect(queue.reservedFileNames()).toEqual([]);
  });

  it('确认响应丢失且重试耗尽，手动重试只确认相同对象、不重新签名或 PUT', async () => {
    let fail = true;
    post.mockImplementation(async (url, data) => {
      if (url.endsWith('/confirmUpload') && fail) throw network();
      return fixture(url, data);
    });
    const queue = createCloudUploadQueue(photos(2), 'bound-folder', () => {});
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 0, failed: 2 });
    const firstKeys = post.mock.calls
      .find(([url]) => url.endsWith('/confirmUpload'))![1]
      .files.map((file: any) => file.objectKey);
    fail = false;
    await finish(queue);
    expect(put).toHaveBeenCalledTimes(2);
    expect(post.mock.calls.filter(([url]) => url.endsWith('/uploadFiles'))).toHaveLength(1);
    expect(confirmed).toEqual(firstKeys);
    expect(queue.snapshot().success).toBe(2);
  });

  it('429 遵守服务端 retryAfter，等待期间不继续发送请求', async () => {
    post.mockRejectedValueOnce({ status: 429, retryAfter: 30 });
    const queue = createCloudUploadQueue(photos(1), null, () => {});
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(29000);
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await run;
    expect(queue.snapshot().success).toBe(1);
  });

  it('容量不足停止后续批次，保留等待项，扩容后可重试', async () => {
    post.mockResolvedValueOnce({ status: 413, data: { shortfallMB: 12 }, msg: '' });
    const queue = createCloudUploadQueue(photos(65), null, () => {});
    await finish(queue);
    expect(post).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
    expect(queue.snapshot()).toMatchObject({ success: 0, failed: 20, pending: 45, blocked: 'quota' });
    expect(queue.shortfallMB()).toBe(12);
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 65, blocked: '' });
  });

  it('取消会停止领取，已传完但未确认的对象保留供重试确认', async () => {
    let count = 0;
    const queue = createCloudUploadQueue(photos(25), null, () => {});
    put.mockImplementation(async () => {
      if (++count === 1) queue.cancel();
      return {} as any;
    });
    await finish(queue);
    expect(put.mock.calls.length).toBeLessThanOrEqual(3);
    expect(confirmed).toHaveLength(0);
    expect(queue.snapshot().pending).toBe(25);
    put.mockResolvedValue({} as never);
    await finish(queue);
    expect(queue.snapshot().success).toBe(25);
    expect(put).toHaveBeenCalledTimes(25);
  });

  it('取消后不再补位，已提交的确认读取真实结果，提前传完的对象重试时只补确认', async () => {
    const queue = createCloudUploadQueue(photos(25), null, () => {});
    let startedAtCancel = 0;
    post.mockImplementation(async (url, data) => {
      const result = fixture(url, data);
      if (url.endsWith('/confirmUpload') && !startedAtCancel) {
        startedAtCancel = put.mock.calls.length;
        queue.cancel();
      }
      return result;
    });
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 20, pending: 5, failed: 0 });
    expect(startedAtCancel).toBeLessThanOrEqual(CLOUD_UPLOAD_BATCH_SIZE + CLOUD_UPLOAD_CONCURRENCY);
    expect(put).toHaveBeenCalledTimes(startedAtCancel);
    await finish(queue);
    expect(put).toHaveBeenCalledTimes(25);
    expect(new Set(confirmed).size).toBe(25);
    expect(queue.snapshot().success).toBe(25);
  });

  it('同批确认中的单个业务冲突隔离处理，不阻塞其余对象', async () => {
    post.mockImplementation(async (url, data) => {
      if (url.endsWith('/confirmUpload') && data.files.some((file: any) => file.fileName === 'photo-1.jpg')) {
        return { status: 409, msg: '', data: null };
      }
      return fixture(url, data);
    });
    const queue = createCloudUploadQueue(photos(3), null, () => {});
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 2, failed: 1 });
    expect(put).toHaveBeenCalledTimes(3);
  });

  it('重试等待中的取消立即收口，不继续自动重试或领取后续文件', async () => {
    post.mockRejectedValueOnce(network());
    const queue = createCloudUploadQueue(photos(50), null, () => {});
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(100);
    queue.cancel();
    await run;
    await vi.advanceTimersByTimeAsync(10000);
    expect(post).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
    expect(queue.snapshot()).toMatchObject({ running: false, success: 0, failed: 0, pending: 50 });
  });

  it('等待重试超过签名有效期时仅为未传完的文件换签名', async () => {
    let fail = true;
    put.mockImplementation(async (_url, file) => {
      if ((file as File).name === 'photo-1.jpg' && fail) throw network();
      return {} as any;
    });
    const queue = createCloudUploadQueue(photos(2), null, () => {});
    await finish(queue);
    expect(queue.snapshot()).toMatchObject({ success: 1, failed: 1 });
    await vi.advanceTimersByTimeAsync(901000);
    fail = false;
    await finish(queue);
    const prepares = post.mock.calls.filter(([url]) => url.endsWith('/uploadFiles'));
    expect(prepares).toHaveLength(2);
    expect(prepares[1][1].files.map((file: any) => file.fileName)).toEqual(['photo-1.jpg']);
    expect(put.mock.calls.at(-1)![0]).toBe('https://obs.test/3');
    expect(queue.snapshot().success).toBe(2);
  });

  it('鉴权失败停止后续批次，不把整个相册继续提交到失效会话', async () => {
    post.mockResolvedValueOnce({ status: 403, data: null, msg: '' });
    const queue = createCloudUploadQueue(photos(65), null, () => {});
    await finish(queue);
    expect(post).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
    expect(queue.snapshot()).toMatchObject({ running: false, blocked: 'auth', failed: 20, pending: 45 });
  });

  it('销毁会话后忽略迟到结果并停止后续上传', async () => {
    let resolve: ((value: any) => void) | undefined;
    post.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const changed = vi.fn();
    const queue = createCloudUploadQueue(photos(30), null, changed);
    const run = queue.run();
    await vi.advanceTimersByTimeAsync(0);
    queue.dispose();
    changed.mockClear();
    resolve!(fixture('/uploadFiles', { files: photos(20).map((file) => ({ fileName: file.name })) }));
    await run;
    expect(put).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});
