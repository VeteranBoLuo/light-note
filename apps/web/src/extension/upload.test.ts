import { beforeEach, describe, expect, it, vi } from 'vitest';

const extensionRequest = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ extensionRequest }));

const { uploadExtensionFile } = await import('./upload');

class SuccessfulXhr {
  status = 200;
  upload = { addEventListener: vi.fn() };
  private listeners = new Map<string, Array<() => void>>();
  open = vi.fn();
  setRequestHeader = vi.fn();
  addEventListener(name: string, listener: () => void) {
    const listeners = this.listeners.get(name) || [];
    listeners.push(listener);
    this.listeners.set(name, listeners);
  }
  send = vi.fn(() => queueMicrotask(() => this.emit('load')));
  abort = vi.fn(() => this.emit('abort'));
  protected emit(name: string) {
    for (const listener of this.listeners.get(name) || []) listener();
  }
}

class PendingXhr extends SuccessfulXhr {
  override send = vi.fn();
}

describe('浏览器插件托管文件上传', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extensionRequest.mockResolvedValueOnce({
      uploadUrl: 'https://obs.example/upload',
      objectKey: 'files/user-1/uploads/00000000-0000-4000-8000-000000000001.pdf',
      headers: {},
      fileType: 'application/pdf',
    });
  });

  it('确认失败会调用中止接口清理未确认对象', async () => {
    vi.stubGlobal('XMLHttpRequest', SuccessfulXhr);
    extensionRequest.mockRejectedValueOnce(new Error('confirm failed')).mockResolvedValueOnce({ deleted: true });
    const file = new File(['pdf'], '资料.pdf', { type: 'application/pdf' });

    await expect(uploadExtensionFile(file, { addToInbox: true, ownerId: 'user-1' })).rejects.toThrow('confirm failed');
    expect(extensionRequest).toHaveBeenNthCalledWith(
      3,
      '/api/file/abortManagedUpload',
      expect.objectContaining({
        expectedUserId: 'user-1',
        body: { objectKey: 'files/user-1/uploads/00000000-0000-4000-8000-000000000001.pdf' },
      }),
    );
    expect(extensionRequest.mock.calls.map(([, options]) => options.expectedUserId)).toEqual([
      'user-1',
      'user-1',
      'user-1',
    ]);
  });

  it('将用户选择的文件夹传给确认接口，签名上传只用文件元数据', async () => {
    vi.stubGlobal('XMLHttpRequest', SuccessfulXhr);
    extensionRequest.mockResolvedValueOnce({ fileId: 'f-1', filename: 'hello.txt' });
    await uploadExtensionFile(new File(['one'], 'hello.txt'), {
      ownerId: 'u',
      folderId: 'folder-1',
      addToInbox: false,
    });
    expect(extensionRequest.mock.calls[0][1].body).not.toHaveProperty('folderId');
    expect(extensionRequest.mock.calls[1][1].body).toMatchObject({ folderId: 'folder-1', addToInbox: false });
  });

  it('用户取消 PUT 后同样清理对象并保留 AbortError 供队列标记可重试', async () => {
    vi.stubGlobal('XMLHttpRequest', PendingXhr);
    extensionRequest.mockResolvedValueOnce({ deleted: true });
    const controller = new AbortController();
    const promise = uploadExtensionFile(new File(['x'], 'x.txt'), {
      addToInbox: false,
      ownerId: 'user-1',
      signal: controller.signal,
    });
    await Promise.resolve();
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(extensionRequest).toHaveBeenNthCalledWith(
      2,
      '/api/file/abortManagedUpload',
      expect.objectContaining({
        expectedUserId: 'user-1',
        body: { objectKey: 'files/user-1/uploads/00000000-0000-4000-8000-000000000001.pdf' },
      }),
    );
  });

  it('确认回包丢失但对象已落库时从中止核验恢复成功，不让重试生成重复文件', async () => {
    vi.stubGlobal('XMLHttpRequest', SuccessfulXhr);
    extensionRequest.mockRejectedValueOnce(new TypeError('response lost')).mockResolvedValueOnce({
      deleted: false,
      alreadyConfirmed: true,
      fileId: '31',
      filename: '资料.pdf',
    });

    await expect(
      uploadExtensionFile(new File(['pdf'], '资料.pdf', { type: 'application/pdf' }), {
        addToInbox: true,
        ownerId: 'user-1',
      }),
    ).resolves.toEqual({ fileId: '31', filename: '资料.pdf', addedToInbox: true });
  });
});
