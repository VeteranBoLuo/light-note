import { effectScope, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReport } from './useReport';

const owner = ref('root');
const post = vi.fn();
vi.mock('@/http/request', () => ({ apiBasePost: (...args: unknown[]) => post(...args) }));
vi.mock('./assistantRoot', () => ({ useAssistantRoot: () => owner }));

describe('Root 统计报告', () => {
  let scope = effectScope();
  beforeEach(() => {
    scope = effectScope();
    owner.value = 'root';
    post.mockReset();
  });
  afterEach(() => scope.stop());
  it('更换周期后旧请求晚返回，不能覆盖新报告或显示旧错误', async () => {
    const days = ref(7);
    let resolve!: (data: unknown) => void;
    const old = new Promise((done) => {
      resolve = done;
    });
    post.mockReturnValueOnce(old).mockResolvedValueOnce({ status: 200, data: { total: 25 } });
    const report = scope.run(() => useReport('sample', () => ({ days: days.value })))!;
    days.value = 30;
    await Promise.resolve();
    expect(report.data.value).toEqual({ total: 25 });
    resolve({ status: 200, data: { total: 4 } });
    await old;
    expect(report.data.value).toEqual({ total: 25 });
    expect(report.failed.value).toBe(false);
  });
  it('读取失败可重试，切号和降权立即移除上个账号的数据并忽略迟到结果', async () => {
    post.mockRejectedValueOnce(Error()).mockResolvedValue({ status: 200, data: { total: 1 } });
    const report = scope.run(() => useReport('sample', () => ({ days: 7 })))!;
    await Promise.resolve();
    expect(report.failed.value).toBe(true);
    report.reload();
    await Promise.resolve();
    expect(report.data.value).toEqual({ total: 1 });
    owner.value = 'new';
    expect(report.data.value).toBeUndefined();
    owner.value = '';
    report.reload();
    await Promise.resolve();
    expect(post).toHaveBeenCalledTimes(3);
    expect(report.data.value).toBeUndefined();
    expect(report.failed.value).toBe(false);
  });
});
