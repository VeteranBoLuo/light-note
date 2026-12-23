import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { useTypedText } from './typedText';

function start(initial = '') {
  const source = ref(initial);
  const arriving = ref(true);
  const scope = effectScope();
  const typed = scope.run(() =>
    useTypedText(
      () => source.value,
      () => arriving.value,
    ),
  )!;
  return { source, arriving, scope, ...typed };
}

/** 逐帧记下写出过的每个中间状态。 */
function frames(run: ReturnType<typeof start>) {
  const seen: string[] = [];
  for (let i = 0; run.typing.value && i < 2000; i += 1) {
    vi.advanceTimersToNextFrame();
    seen.push(run.text.value);
  }
  return seen;
}

describe('逐步写出回答', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('no-preference') }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('一次到齐的长回答逐步写出，几秒内写完', () => {
    const run = start();
    run.source.value = '导入书签的步骤。'.repeat(400);
    expect(run.text.value).toBe('');
    expect(run.typing.value).toBe(true);
    vi.advanceTimersByTime(1000);
    const early = run.text.value.length;
    expect(early).toBeGreaterThan(500);
    expect(early).toBeLessThan(1200);
    vi.advanceTimersByTime(3200);
    expect(run.text.value).toBe(run.source.value);
    expect(run.typing.value).toBe(false);
  });

  it('陆续到达时接着写，重新生成时从头写', () => {
    const run = start();
    run.source.value = '第一段。';
    frames(run);
    expect(run.text.value).toBe('第一段。');
    run.source.value += '\n\n第二段。';
    expect(run.text.value).toBe('第一段。');
    expect(frames(run).at(-1)).toBe('第一段。\n\n第二段。');
    run.source.value = '';
    expect(run.text.value).toBe('');
    run.source.value = '修复后的内容';
    expect(run.text.value).toBe('');
    expect(frames(run).at(-1)).toBe('修复后的内容');
  });

  it('链接、来源、加粗、代码、表格和列表符号不会只露出一半', () => {
    const run = start();
    run.arriving.value = false;
    run.source.value = [
      '打开[意见反馈](https://boluo66.top/opinions)直接**询问我们**，或输入`快捷键`。',
      '[1] [12]',
      '| 名称 | 容量 |\n| --- | --- |\n| 普通 | 1 GB |',
      '1. **第一步** 打开设置\n2. 第二步\n- [链接](https://a.cn)',
      '## 小标题',
      '```js\nconst a = 1;\n```',
      '结尾[3]',
    ].join('\n\n');
    const seen = frames(run);
    expect(seen.at(-1)).toBe(run.source.value);
    for (const text of seen) {
      expect(text.replace(/\[[^\]]*\](\([^)]*\))?/g, '')).not.toMatch(/[[\]]/);
      expect(text.match(/\*\*/g)?.length ?? 0).toSatisfy((count: number) => count % 2 === 0);
      expect(text).not.toMatch(/(^|\n)(\d+\.?|-|#+) *$/);
      expect(text).not.toMatch(/\|[^\n|]*$/);
      expect(text).not.toMatch(/容量 \|\n?$/);
    }
  });

  it('链接还没收全时先不显示，请求结束后照原样写完', () => {
    const run = start();
    run.source.value = '请到[意见反馈](https://boluo';
    vi.advanceTimersByTime(2000);
    expect(run.text.value).toBe('请到');
    expect(run.typing.value).toBe(true);
    run.source.value += '66.top/opinions)询问';
    vi.advanceTimersByTime(2000);
    expect(run.text.value).toBe('请到[意见反馈](https://boluo66.top/opinions)询问');
    run.source.value += '**没写完';
    vi.advanceTimersByTime(1000);
    expect(run.text.value).not.toContain('**');
    run.arriving.value = false;
    vi.advanceTimersByTime(1000);
    expect(run.text.value).toBe(run.source.value);
    expect(run.typing.value).toBe(false);
  });

  it('不把表情符号拆成两半', () => {
    const run = start();
    run.source.value = '好的👍👍👍👍👍👍';
    for (const text of frames(run)) expect(text).not.toMatch(/[\uD800-\uDBFF]$/);
  });

  it('系统要求减少动画时直接显示全部', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const run = start();
    run.source.value = '全部内容';
    expect(run.text.value).toBe('全部内容');
    expect(run.typing.value).toBe(false);
  });

  it('页面关闭后不再继续', () => {
    const run = start();
    run.source.value = '还没写完的回答';
    run.scope.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});
