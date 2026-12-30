import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const apiQueryPost = vi.fn();
const apiBasePost = vi.fn();

vi.mock('@/http/request.ts', () => ({
  apiQueryPost: (...args: unknown[]) => apiQueryPost(...args),
  apiBasePost: (...args: unknown[]) => apiBasePost(...args),
}));

import cloudSpaceStore from './cloudSpace';

const file = (id: string) => ({ id, fileName: `${id}.txt` });

beforeEach(() => {
  setActivePinia(createPinia());
  apiQueryPost.mockReset();
  apiBasePost.mockReset();
  apiBasePost.mockResolvedValue({
    status: 200,
    data: { totalSizeMB: 10, activeSizeMB: 8, trashSizeMB: 2, quotaMB: 100, sharedWithTrash: true },
  });
});

describe('queryFieldList 的静默模式', () => {
  it('静默刷新不进 loading，页面因此不闪骨架屏', async () => {
    const cloud = cloudSpaceStore();
    let loadingDuringRequest: boolean | null = null;
    apiQueryPost.mockImplementation(() => {
      loadingDuringRequest = cloud.loading;
      return Promise.resolve({ status: 200, data: { items: [file('a')], page: 1, total: 1, hasMore: false } });
    });

    await cloud.queryFieldList({ silent: true });

    expect(loadingDuringRequest).toBe(false);
    expect(cloud.fileList).toEqual([file('a')]);
  });

  it('不传 silent 时仍走 loading，保持原有骨架行为', async () => {
    const cloud = cloudSpaceStore();
    let loadingDuringRequest: boolean | null = null;
    apiQueryPost.mockImplementation(() => {
      loadingDuringRequest = cloud.loading;
      return Promise.resolve({ status: 200, data: { items: [], page: 1, total: 0, hasMore: false } });
    });

    await cloud.queryFieldList();

    expect(loadingDuringRequest).toBe(true);
    expect(cloud.loading).toBe(false);
  });

  it('切换时保留列表，过期失败不覆盖新结果，当前目录失败后清除旧文件', async () => {
    const cloud = cloudSpaceStore();
    const page = (id: string) => ({ status: 200, data: { items: [file(id)], page: 1, total: 1 } });
    apiQueryPost.mockResolvedValueOnce(page('a'));
    await cloud.queryFieldList();

    let rejectOld!: () => void;
    apiQueryPost.mockImplementationOnce(() => new Promise((resolve) => {
      rejectOld = () => resolve({ status: 500 });
    }));
    const old = cloud.queryFieldList();
    expect(cloud.loading).toBe(true);
    expect(cloud.fileList).toEqual([file('a')]);
    apiQueryPost.mockResolvedValueOnce(page('b'));
    await cloud.queryFieldList();
    rejectOld();
    await old;
    expect(cloud.fileList).toEqual([file('b')]);
    expect(cloud.fileError).toBe(false);

    apiQueryPost.mockResolvedValueOnce({ status: 500 });
    await cloud.queryFieldList();
    expect(cloud.fileError).toBe(true);
    expect(cloud.fileList).toEqual([]);
    expect(cloud.fileTotal).toBe(0);
    expect(cloud.loading).toBe(false);
  });

  it('防抖期间忽略已发出的旧查询，下次正式请求解除等待', async () => {
    const cloud = cloudSpaceStore();
    apiQueryPost.mockResolvedValueOnce({ status: 200, data: { items: [file('old')] } });
    const previous = cloud.queryFieldList();
    cloud.beginSearchInput();
    expect(await previous).toBe(false);
    expect(cloud.fileList).toEqual([]);
    expect(cloud.searchPending).toBe(true);
    expect(cloud.loading).toBe(true);

    apiQueryPost.mockResolvedValueOnce({ status: 200, data: { items: [file('new')] } });
    await cloud.queryFieldList();
    expect(cloud.searchPending).toBe(false);
    expect(cloud.loading).toBe(false);
    expect(cloud.fileList).toEqual([file('new')]);
  });

  it('回访同一范围不遮挡，正在更新第一页时不续页，换目录后旧响应失效', async () => {
    const cloud = cloudSpaceStore();
    const page = { status: 200, data: { items: [file('a')], page: 1, total: 2, hasMore: true } };
    apiQueryPost.mockResolvedValueOnce(page);
    await cloud.queryFieldList();
    cloud.prepareFileEntry('all');
    expect(cloud.loading).toBe(false);
    expect(cloud.fileList).toEqual([file('a')]);
    apiQueryPost.mockResolvedValueOnce(page);
    const pending = cloud.queryFieldList({ silent: true });
    const more = cloud.loadMoreFiles();
    cloud.prepareFileEntry('elsewhere');
    expect(cloud.fileList).toEqual([]);
    expect(cloud.fileTotal).toBe(0);
    expect(cloud.loading).toBe(true);
    expect(await pending).toBe(false);
    expect(await more).toBe(false);
    expect(apiQueryPost).toHaveBeenCalledTimes(2);
    expect(cloud.fileList).toEqual([]);
  });

  it('快速回访复用在途目录读取，重置身份后重新读取', async () => {
    const cloud = cloudSpaceStore();
    const one = cloud.loadEntryFolders();
    const two = cloud.loadEntryFolders();
    expect(apiBasePost).toHaveBeenCalledTimes(1);
    cloud.reset();
    const three = cloud.loadEntryFolders();
    expect(apiBasePost).toHaveBeenCalledTimes(2);
    expect(await Promise.all([one, two, three])).toEqual([false, false, true]);
  });

  it('静默刷新失败时保留旧文件列表', async () => {
    const cloud = cloudSpaceStore();
    apiQueryPost.mockResolvedValueOnce({ status: 200, data: { items: [file('a'), file('b')], page: 1, total: 2 } });
    await cloud.queryFieldList();
    expect(cloud.fileList).toHaveLength(2);

    apiQueryPost.mockResolvedValueOnce({ status: 500, data: null });
    const ok = await cloud.queryFieldList({ silent: true });

    expect(ok).toBe(false);
    expect(cloud.fileList).toHaveLength(2);
  });
});

describe('getUsedSpace / queryFolder 可等待且失败不清空', () => {
  it('成功时返回 true 并写入用量', async () => {
    const cloud = cloudSpaceStore();
    apiBasePost.mockResolvedValueOnce({
      status: 200,
      data: { totalSizeMB: 42, activeSizeMB: 30, trashSizeMB: 12, quotaMB: 1024, sharedWithTrash: true },
    });

    await expect(cloud.getUsedSpace()).resolves.toBe(true);
    expect(cloud.usedSpace).toBe(42);
    expect(cloud.activeSpace).toBe(30);
    expect(cloud.trashSpace).toBe(12);
    expect(cloud.maxSpace).toBe(1024);
    expect(cloud.sharedWithTrash).toBe(true);
  });

  it('用量请求失败时保留上一次的值，不写成 0', async () => {
    const cloud = cloudSpaceStore();
    apiBasePost.mockResolvedValueOnce({ status: 200, data: { totalSizeMB: 42 } });
    await cloud.getUsedSpace();

    apiBasePost.mockRejectedValueOnce(new Error('network'));
    await expect(cloud.getUsedSpace()).resolves.toBe(false);
    expect(cloud.usedSpace).toBe(42);
  });

  it('文件夹成功时返回 true，失败时保留旧文件夹', async () => {
    const cloud = cloudSpaceStore();
    apiBasePost.mockResolvedValueOnce({
      status: 200,
      data: {
        maxDepth: 8,
        allFileCount: 7,
        items: [
          { id: 'f1', name: '文档', parentId: null, depth: 1, childCount: 1 },
          { id: 'f2', name: '合同', parentId: 'f1', depth: 2, fullPath: '文档 / 合同' },
        ],
      },
    });
    await expect(cloud.queryFolder()).resolves.toBe(true);
    expect(apiBasePost).toHaveBeenCalledWith('/api/file/queryFolder', { treeVersion: 2 });
    expect(cloud.folderList).toHaveLength(2);
    expect(cloud.allFileCount).toBe(7);
    expect(cloud.folderList[1]).toMatchObject({ id: 'f2', parentId: 'f1', fullPath: '文档 / 合同' });

    apiBasePost.mockResolvedValueOnce({ status: 500, data: null });
    await expect(cloud.queryFolder()).resolves.toBe(false);
    expect(cloud.folderList).toHaveLength(2);
    expect(cloud.allFileCount).toBe(7);
  });

  it('文件归属变化后同时刷新文件列表与文件夹计数快照', async () => {
    const cloud = cloudSpaceStore();
    const filesSpy = vi.spyOn(cloud, 'queryFieldList').mockResolvedValue(true);
    const foldersSpy = vi.spyOn(cloud, 'queryFolder').mockResolvedValue(true);

    await expect(cloud.refreshAfterFileMutation()).resolves.toBe(true);
    expect(filesSpy).toHaveBeenCalledOnce();
    expect(foldersSpy).toHaveBeenCalledOnce();

    foldersSpy.mockResolvedValueOnce(false);
    await expect(cloud.refreshAfterFileMutation()).resolves.toBe(false);
  });
});

describe('账号身份切换', () => {
  it('立即清空账号归属数据并进入加载态', () => {
    const cloud = cloudSpaceStore();
    cloud.fileList = [file('guest')] as any;
    cloud.folderList = [{ id: 'guest-folder', name: '游客文件夹' }] as any;
    cloud.usedSpace = 42;
    cloud.fileTotal = 1;

    cloud.reset({ showLoading: true });

    expect(cloud.fileList).toEqual([]);
    expect(cloud.folderList).toEqual([]);
    expect(cloud.usedSpace).toBe(0);
    expect(cloud.activeSpace).toBe(0);
    expect(cloud.trashSpace).toBe(0);
    expect(cloud.maxSpace).toBe(1024);
    expect(cloud.fileTotal).toBe(0);
    expect(cloud.folder?.id).toBe('all');
    expect(cloud.loading).toBe(true);
    expect(cloud.folderLoading).toBe(true);
  });

  it('忽略身份切换前尚未返回的文件夹和空间用量响应', async () => {
    const cloud = cloudSpaceStore();
    let resolveFolder!: (value: any) => void;
    let resolveSpace!: (value: any) => void;
    apiBasePost
      .mockReturnValueOnce(new Promise((resolve) => (resolveFolder = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (resolveSpace = resolve)));

    const folderRequest = cloud.queryFolder();
    const spaceRequest = cloud.getUsedSpace();
    cloud.reset({ showLoading: true });
    resolveFolder({ status: 200, data: { items: [{ id: 'guest-folder', name: '游客文件夹' }] } });
    resolveSpace({ status: 200, data: { totalSizeMB: 42, quotaMB: 100 } });

    await expect(folderRequest).resolves.toBe(false);
    await expect(spaceRequest).resolves.toBe(false);
    expect(cloud.folderList).toEqual([]);
    expect(cloud.usedSpace).toBe(0);
    expect(cloud.folderLoading).toBe(true);
  });

  it('忽略身份切换前尚未返回的文件列表响应', async () => {
    const cloud = cloudSpaceStore();
    let resolveFiles!: (value: any) => void;
    apiQueryPost.mockReturnValueOnce(new Promise((resolve) => (resolveFiles = resolve)));

    const fileRequest = cloud.queryFieldList();
    cloud.reset({ showLoading: true });
    resolveFiles({
      status: 200,
      data: { items: [file('guest')], page: 1, total: 1, hasMore: false },
    });

    await expect(fileRequest).resolves.toBe(false);
    expect(cloud.fileList).toEqual([]);
    expect(cloud.loading).toBe(true);
  });
});

describe('上传与标签完成后的已加载范围刷新', () => {
  it('上传后保留已加载页并同步文件夹和容量，刷新期间不并发追加', async () => {
    const cloud = cloudSpaceStore();
    cloud.fileList = [file('old')] as any;
    cloud.filePage = 2;
    cloud.fileHasMore = true;
    apiQueryPost.mockImplementation(async (_url, body) => {
      expect(cloud.fileList[0].id).toBe('old');
      expect(await cloud.loadMoreFiles()).toBe(false);
      return {
        status: 200,
        data: { items: [file(`new-${body.currentPage}`)], page: body.currentPage, total: 3, hasMore: true },
      };
    });
    apiBasePost.mockImplementation(async (url) => ({
      status: 200,
      data: url.endsWith('/queryFolder') ? { items: [], allFileCount: 3 } : { totalSizeMB: 42, quotaMB: 100 },
    }));

    expect(await cloud.refreshAfterFileMutation({ preserveLoaded: true })).toBe(true);
    expect(cloud.fileList.map((item) => item.id)).toEqual(['new-1', 'new-2']);
    expect(cloud.filePage).toBe(2);
    expect(cloud.fileTotal).toBe(3);
    expect(cloud.allFileCount).toBe(3);
    expect(cloud.usedSpace).toBe(42);
    expect(cloud.loadingMore).toBe(false);
    expect(apiQueryPost.mock.calls.map((call) => call[1].currentPage)).toEqual([1, 2]);
  });

  it('完整加载原页数后一次更新，不回到第一页或提前清空', async () => {
    const cloud = cloudSpaceStore();
    cloud.fileList = [file('old')] as any;
    cloud.filePage = 2;
    cloud.fileHasMore = true;
    apiQueryPost.mockImplementation(async (_url, body) => {
      expect(cloud.fileList[0].id).toBe('old');
      expect(cloud.loading).toBe(false);
      return {
        status: 200,
        data: { items: [file(String(body.currentPage))], page: body.currentPage, total: 3, hasMore: true },
      };
    });
    expect(await cloud.refreshLoadedFiles()).toBe(true);
    expect(cloud.fileList.map((item) => item.id)).toEqual(['1', '2']);
    expect(cloud.filePage).toBe(2);
    expect(apiQueryPost.mock.calls.map((call) => call[1].currentPage)).toEqual([1, 2]);
  });
  it('后续页失败时保留旧列表与分页，切换身份后丢弃旧响应', async () => {
    const cloud = cloudSpaceStore();
    cloud.fileList = [file('old')] as any;
    cloud.filePage = 2;
    apiQueryPost
      .mockResolvedValueOnce({ status: 200, data: { items: [file('new')], page: 1, hasMore: true } })
      .mockResolvedValueOnce({ status: 500 });
    expect(await cloud.refreshLoadedFiles()).toBe(false);
    expect(cloud.fileList[0].id).toBe('old');
    expect(cloud.filePage).toBe(2);
    let resolve!: (value: any) => void;
    apiQueryPost.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = cloud.refreshLoadedFiles();
    cloud.reset({ showLoading: true });
    resolve({ status: 200, data: { items: [file('stale')], page: 1, hasMore: false } });
    expect(await pending).toBe(false);
    expect(cloud.fileList).toEqual([]);
  });
});
