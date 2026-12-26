import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';

const mocks = vi.hoisted(() => ({
  user: null as any,
  report: vi.fn(),
  render: vi.fn(),
  archive: vi.fn(),
  record: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  /** 每次生成依次取用；默认立即写完，null 表示停在生成中。 */
  drafts: [] as Array<string | { content: string; unverifiedNumbers?: string[]; sources?: unknown[] } | null>,
}));
vi.mock('@/store', () => ({ useUserStore: () => mocks.user }));
vi.mock('@/api/growthApi', () => ({ getWeeklyReport: mocks.report, archiveWeeklyReport: mocks.archive }));
vi.mock('@/composables/useAiSkillAvailability', async () => ({
  useAiSkillAvailability: () => ({ available: { value: true } }),
}));
vi.mock('@/components/aiSkills/AiSkillPanel.vue', () => ({
  default: defineComponent({
    emits: ['result', 'busy'],
    mounted() {
      const content = mocks.drafts.length ? mocks.drafts.shift() : '本周整理了笔记';
      this.$emit('busy', true);
      if (!content) return;
      const { sources = [], ...result } = typeof content === 'string' ? { content } : content;
      this.$emit('result', { result: { kind: 'grounded_markdown', ...result }, sources });
    },
    render: () => h('section', { 'data-testid': 'generating' }),
  }),
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: mocks.record }));
vi.mock('@/utils/canvasExport', () => ({ prepareMaskedIconsForCanvas: vi.fn() }));
vi.mock('html2canvas', () => ({ default: mocks.render }));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({
    push: mocks.push,
    resolve: (target: any) => ({ href: typeof target === 'string' ? target : target.path }),
  }),
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.confirm } }));
vi.mock('@/composables/useMobileLayout', async () => {
  const { ref } = await import('vue');
  return { useMobileLayout: () => ref(false) };
});
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => h('span') } }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: defineComponent({
    props: { visible: Boolean, showFooter: { type: Boolean, default: true } },
    setup:
      (props, { slots }) =>
      () =>
        props.visible
          ? h('section', { class: 'modal-view', tabindex: -1 }, [
              slots.title?.(),
              slots.default?.(),
              props.showFooter ? slots.footer?.() : null,
            ])
          : null,
  }),
}));
vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  }),
}));
vi.mock('./WeeklyReportPoster.vue', () => ({
  default: defineComponent({
    props: ['report'],
    setup(props, { expose }) {
      let root: HTMLElement;
      expose({
        get root() {
          return root;
        },
      });
      return () =>
        h(
          'article',
          {
            'data-period': props.report.kind || 'history',
            ref: (el: any) => {
              root = el;
            },
          },
          props.report.start,
        );
    },
  }),
}));
vi.mock('./WeeklyReportInsights.vue', () => ({
  default: defineComponent({
    props: ['report', 'lastWeek'],
    emits: ['show-last'],
    setup:
      (props, { emit }) =>
      () =>
        h('aside', { 'data-testid': 'items' }, [
          props.report.items?.map((item: any) => item.title).join(','),
          props.lastWeek ? h('button', { onClick: () => emit('show-last') }, `回看 ${props.lastWeek.start}`) : null,
        ]),
  }),
}));
import WeeklyReportModal from './WeeklyReportModal.vue';

const reply = (start: string, title = start) => ({
  status: 200,
  data: {
    notes: 1,
    period: { kind: 'current', start, end: start, dataEnd: start, elapsedDays: 1, inProgress: true },
    items: [{ type: 'note', id: title, title }],
  },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
let app: ReturnType<typeof createApp> | undefined;
let host: HTMLElement;
let owner = 0;
let model: { visible: boolean };
async function mount(snapshot: any = null) {
  host = document.createElement('div');
  document.body.append(host);
  model = reactive({ visible: true });
  app = createApp({ render: () => h(WeeklyReportModal, { visible: model.visible, snapshot }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: {}, missingWarn: false, fallbackWarn: false }));
  app.directive('auto-scrollbar', {});
  app.mount(host);
  await nextTick();
}
async function settled() {
  await vi.waitFor(() => expect(host.querySelector('[data-testid="items"]')).not.toBeNull());
}
function button(key: string) {
  const found = [...host.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.includes(key));
  if (!found) throw new Error(`Missing button: ${key}`);
  return found;
}
function tab(index: number) {
  return host.querySelectorAll<HTMLElement>('[role="tab"]')[index];
}
async function write(text: string) {
  const edit = await vi.waitFor(() => {
    const textarea = host.querySelector('textarea');
    expect(textarea).not.toBeNull();
    return textarea!;
  });
  edit.value = text;
  edit.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  return edit;
}
const sharePage = () => host.querySelector<HTMLElement>('.wr-share')!;
async function openShare() {
  button('growth.wrShareCard').click();
  await vi.waitFor(() => expect(sharePage().style.display).toBe(''));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.drafts = [];
  mocks.push.mockResolvedValue(undefined);
  // 草稿保留在模块级内存里，每个用例使用独立账号，避免互相影响。
  mocks.user = reactive({ id: `owner-${++owner}`, adminContext: null, alias: 'A' });
  mocks.report.mockResolvedValue(reply('2026-10-19', 'private-a'));
  mocks.archive.mockResolvedValue({ status: 200, data: { noteId: 'weekly-note' } });
  mocks.render.mockResolvedValue({ toBlob: (done: (blob: Blob) => void) => done(new Blob(['png'])) });
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:local'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  app?.unmount();
  host?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('WeeklyReportModal 数据归属与异步操作', () => {
  it('快速切换周期时迟到的旧响应不会覆盖新周期', async () => {
    const first = deferred<any>();
    mocks.report.mockReturnValueOnce(first.promise).mockResolvedValueOnce(reply('2026-10-12', 'last-week'));
    await mount();
    tab(1).click();
    await settled();
    expect(host.textContent).toContain('last-week');
    first.resolve(reply('2026-10-19', 'stale-current'));
    await nextTick();
    await nextTick();
    expect(host.textContent).not.toContain('stale-current');
  });
  it('首次失败可重试；切换失败保留原内容与原选中周期', async () => {
    mocks.report.mockRejectedValueOnce(new Error('offline'));
    await mount();
    await vi.waitFor(() => expect(host.textContent).toContain('growth.wrRetry'));
    button('growth.wrRetry').click();
    await settled();
    mocks.report.mockRejectedValueOnce(new Error('offline'));
    tab(1).click();
    await vi.waitFor(() => expect(mocks.report).toHaveBeenCalledTimes(3));
    await nextTick();
    await nextTick();
    expect(host.textContent).toContain('private-a');
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('wrPeriodCurrent');
  });
  it('切换账号立即移除私密内容，关闭后迟到响应也不能复活内容', async () => {
    await mount();
    await settled();
    const next = deferred<any>();
    mocks.report.mockReturnValueOnce(next.promise);
    mocks.user.id = 'b';
    await nextTick();
    expect(host.textContent).not.toContain('private-a');
    expect(mocks.report).toHaveBeenCalledTimes(2);
    model.visible = false;
    await nextTick();
    next.resolve(reply('2026-10-19', 'private-b'));
    await nextTick();
    await nextTick();
    expect(host.textContent).not.toContain('private-b');
  });
  it('历史通知不会被不同一周的实时数据替换', async () => {
    await mount(reply('2026-09-28', 'historical-snapshot').data);
    await settled();
    await nextTick();
    expect(host.textContent).toContain('historical-snapshot');
    expect(host.textContent).not.toContain('private-a');
    expect(host.querySelector('article')?.dataset.period).toBe('history');
  });
  it('关闭期间切换账号，重开不会复用原账号的通知快照', async () => {
    await mount(reply('2026-09-28', 'private-snapshot-a').data);
    await settled();
    model.visible = false;
    await nextTick();
    mocks.user.id = 'b';
    await nextTick();
    mocks.report.mockResolvedValueOnce(reply('2026-10-19', 'private-b'));
    model.visible = true;
    await nextTick();
    expect(host.textContent).not.toContain('private-snapshot-a');
    await vi.waitFor(() => expect(host.textContent).toContain('private-b'));
  });
  it('导出期间周期保持稳定，下载的文件名属于导出时的周报', async () => {
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:local'), revokeObjectURL: vi.fn() });
    const rendered = deferred<any>();
    mocks.render.mockReturnValueOnce(rendered.promise);
    await mount();
    await settled();
    await openShare();
    button('growth.wrExport').click();
    await nextTick();
    // 导出未完成就返回概览，也不能切到别的周。
    host.querySelector<HTMLElement>('.wr-back')!.click();
    await nextTick();
    tab(1).click();
    expect(mocks.report).toHaveBeenCalledTimes(1);
    rendered.resolve({ toBlob: (done: any) => done(new Blob(['image'])) });
    await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledOnce());
    const file = vi.mocked(URL.createObjectURL).mock.calls[0][0] as File;
    expect(file.name).toContain('2026-10-19');
  });
  it('只有签到和经验时说明原因，只提供分享卡片', async () => {
    mocks.report.mockResolvedValueOnce({
      status: 200,
      data: { period: reply('2026-10-19').data.period, items: [], exp: 6, checkinDays: 1 },
    });
    await mount();
    await settled();
    expect(host.textContent).toContain('growth.wrNeedsMaterial');
    expect(host.textContent).not.toContain('growth.wrAnalyze');
    await openShare();
    expect(button('growth.wrShare').disabled).toBe(false);
    expect(button('growth.wrExport').disabled).toBe(false);
  });
  it('本周没有任何记录时不显示操作栏，可直接回看上周', async () => {
    const empty = { status: 200, data: { period: reply('2026-10-19').data.period, items: [] } };
    const last = reply('2026-10-12', 'last-week');
    last.data.period.kind = 'last';
    mocks.report.mockResolvedValueOnce(empty).mockResolvedValueOnce(last);
    await mount();
    await vi.waitFor(() => expect(host.textContent).toContain('回看 2026-10-12'));
    expect(host.querySelector('footer')).toBeNull();
    button('回看').click();
    await vi.waitFor(() => expect(host.textContent).toContain('last-week'));
    expect(mocks.report).toHaveBeenCalledTimes(2);
  });
  it('只有完成待办也可起草；关闭弹窗、切换周后草稿仍在，且不会带到别的周和别的账号', async () => {
    const current = {
      status: 200,
      data: {
        period: reply('2026-10-19').data.period,
        items: [],
        todos: 1,
        completedTodos: [{ id: 't1', title: '验收', day: '2026-10-19' }],
      },
    };
    mocks.report.mockResolvedValue(current);
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    await write('验收已通过');
    host.querySelector<HTMLElement>('.wr-back')!.click();
    await nextTick();
    expect(host.textContent).toContain('growth.wrResumeNote');

    mocks.report.mockResolvedValueOnce(reply('2026-10-12', 'last-week'));
    tab(1).click();
    await vi.waitFor(() => expect(host.textContent).toContain('last-week'));
    expect(host.textContent).not.toContain('growth.wrResume');
    tab(0).click();
    await vi.waitFor(() => expect(host.textContent).toContain('growth.wrResumeNote'));

    button('growth.wrResume').click();
    await nextTick();
    model.visible = false;
    await nextTick();
    model.visible = true;
    await nextTick();
    await vi.waitFor(() => expect(host.textContent).toContain('growth.wrResumeNote'));
    button('growth.wrResume').click();
    await nextTick();
    expect(host.querySelector('textarea')?.value).toBe('验收已通过');

    mocks.user.id = `${mocks.user.id}-other`;
    await nextTick();
    await vi.waitFor(() => expect(host.textContent).toContain('growth.wrAnalyze'));
    expect(host.textContent).not.toContain('growth.wrResume');
  });
  it('写作页按 Esc 先回到概览，弹窗保持打开', async () => {
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    const edit = await write('写到一半');
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    edit.dispatchEvent(event);
    await nextTick();
    expect(event.defaultPrevented).toBe(true);
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.textContent).toContain('growth.wrResumeNote');
  });
  it('改过正文后重新生成要先确认；停止生成会回到原来的正文', async () => {
    mocks.drafts = ['AI 初稿', 'AI 第二稿', null];
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    await vi.waitFor(() => expect(host.querySelector('textarea')?.value).toBe('AI 初稿'));
    button('aiSkills.regenerate').click();
    await vi.waitFor(() => expect(host.querySelector('textarea')?.value).toBe('AI 第二稿'));
    expect(mocks.confirm).not.toHaveBeenCalled();

    await write('我改过的内容');
    button('aiSkills.regenerate').click();
    await nextTick();
    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(mocks.confirm.mock.calls[0][0].keyboard).toBe(true);
    expect(host.querySelector('textarea')?.value).toBe('我改过的内容');
    mocks.confirm.mock.calls[0][0].onOk();
    await vi.waitFor(() => expect(host.querySelector('[data-testid="generating"]')).not.toBeNull());
    button('aiSkills.stopGenerating').click();
    await nextTick();
    expect(host.querySelector('textarea')?.value).toBe('我改过的内容');
  });
  it('首次生成中停止会回到概览，不留下空草稿', async () => {
    mocks.drafts = [null];
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    await vi.waitFor(() => expect(host.querySelector('[data-testid="generating"]')).not.toBeNull());
    button('aiSkills.stopGenerating').click();
    await nextTick();
    expect(host.querySelector('[data-testid="generating"]')).toBeNull();
    expect(button('growth.wrAnalyze').disabled).toBe(false);
    expect(host.textContent).not.toContain('growth.wrResume');
  });
  it('写作页起草时列出全部素材，写完只列正文用到的，点开不会丢掉正文', async () => {
    const opened = vi.fn();
    vi.stubGlobal('open', opened);
    const current = reply('2026-10-19');
    const note = { id: 'old', title: '旧笔记', day: '2026-10-20', updated: true };
    mocks.report.mockResolvedValue({
      ...current,
      data: {
        ...current.data,
        items: [
          { type: 'note', id: 'n1', title: '新笔记' },
          { type: 'file', id: 'f1', title: '附件.pdf' },
        ],
        draftNotes: [note, { id: 'n1', title: '新笔记', updated: false }],
        completedTodos: Array.from({ length: 11 }, (_, index) => ({ id: `t${index}`, title: `待办${index}` })),
      },
    });
    mocks.drafts = [
      null,
      {
        content: '最小一档也失败，共 400 次。\n\n[1]',
        unverifiedNumbers: ['400'],
        sources: [{ type: 'note', ...note, section: '长档案', excerpt: '旧版五档均为 0/40' }],
      },
    ];
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    await nextTick();
    const rail = () => host.querySelector('aside.wr-rail')!.textContent!;
    for (const title of ['growth.wrRailPending', '旧笔记', 'growth.wrEditedDay', '附件.pdf', '待办9'])
      expect(rail()).toContain(title);
    expect(rail()).not.toContain('待办10');
    expect(rail().split('新笔记')).toHaveLength(2);

    button('aiSkills.stopGenerating').click();
    await nextTick();
    button('growth.wrAnalyze').click();
    await vi.waitFor(() => expect(host.querySelector('textarea')?.value).toBe('最小一档也失败，共 400 次。'));
    await nextTick();
    expect(rail()).toContain('growth.wrRailHint');
    expect(rail()).toContain('长档案旧版五档均为 0/40');
    expect(rail()).not.toContain('附件.pdf');
    expect(host.querySelector('.wr-unverified')?.textContent).toContain('growth.wrUnverified');
    button('旧笔记').click();
    expect(opened).toHaveBeenCalledWith(expect.any(String), '_blank', 'noopener,noreferrer');
    expect(host.querySelector('textarea')?.value).toBe('最小一档也失败，共 400 次。');
  });
  it('没有新增、只改过旧笔记的一周也能写周报', async () => {
    const current = reply('2026-10-19');
    mocks.report.mockResolvedValue({
      ...current,
      data: { ...current.data, notes: 0, items: [], draftNotes: [{ id: 'old', title: '旧笔记', updated: true }] },
    });
    await mount();
    await settled();
    expect(host.textContent).toContain('growth.wrDraftSources');
    expect(host.querySelector('.wr-open-draft')).not.toBeNull();
  });
  it('周报笔记在回收站时引导恢复，不再提供重写', async () => {
    const current = reply('2026-10-19');
    mocks.report.mockResolvedValue({
      ...current,
      data: { ...current.data, archive: { noteId: 'weekly-note', trashed: true } },
    });
    await mount();
    await settled();
    expect(host.textContent).toContain('growth.wrTrashed');
    expect(host.textContent).not.toContain('growth.wrAnalyze');
    button('growth.wrOpenTrash').click();
    await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/trash'));
  });
  it('管理员查看他人周报时只能看和分享卡片，没有写作入口', async () => {
    mocks.user.adminContext = { id: 'ctx', subjectUserId: 'u', subjectAlias: 'U', mode: 'view' };
    await mount();
    await settled();
    expect(host.textContent).toContain('growth.wrShareCard');
    expect(host.textContent).not.toContain('growth.wrAnalyze');
    expect(host.textContent).not.toContain('growth.wrNeedsMaterial');
  });
  it('绘制卡片期间切换账号，不会将草稿或卡片保存到新账号', async () => {
    const render = deferred<any>();
    mocks.render.mockReturnValueOnce(render.promise);
    await mount();
    await settled();
    button('growth.wrAnalyze').click();
    await vi.waitFor(() => expect(host.querySelector('textarea')).not.toBeNull());
    button('growth.wrArchiveNote').click();
    await vi.waitFor(() => expect(mocks.render).toHaveBeenCalledOnce());
    mocks.report.mockResolvedValueOnce(reply('2026-10-19', 'private-b'));
    mocks.user.id = 'b';
    await vi.waitFor(() => expect(host.textContent).toContain('private-b'));
    render.resolve({ toBlob: (done: any) => done(new Blob(['png'])) });
    await nextTick();
    expect(mocks.archive).not.toHaveBeenCalled();
  });
  it('上周通知的实时草稿可编辑，保存失败后重试使用同一草稿，成功后显示笔记入口', async () => {
    const live = reply('2026-10-12', 'live-last');
    live.data.period.kind = 'last';
    mocks.report.mockResolvedValue(live);
    await mount(live.data);
    await settled();
    await vi.waitFor(() => expect(host.querySelector('article')?.dataset.period).toBe('last'));
    button('growth.wrAnalyze').click();
    const edit = await vi.waitFor(() => {
      const textarea = host.querySelector('textarea');
      expect(textarea).not.toBeNull();
      return textarea!;
    });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(mocks.archive).not.toHaveBeenCalled();
    edit.value = '修改后的上周小结';
    edit.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    mocks.archive.mockResolvedValueOnce({ status: 413, msg: '空间不足' });
    button('growth.wrArchiveNote').click();
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain('空间不足'));
    expect(edit.value).toBe('修改后的上周小结');
    button('growth.wrArchiveNote').click();
    await vi.waitFor(() => expect(host.textContent).toContain('growth.wrViewNote'));
    expect(mocks.archive).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'growth.wrFileName-2026-10-12.png', type: 'image/png' }),
      expect.objectContaining({ period: 'last', start: '2026-10-12', draft: '修改后的上周小结' }),
    );
  });
  it.each(['unsupported', 'NotAllowedError', 'NotSupportedError'])(
    '文件分享不可用时下载同一张 PNG：%s',
    async (reason) => {
      const share = vi.fn().mockRejectedValue(new DOMException('unavailable', reason));
      vi.stubGlobal('navigator', { share, canShare: () => reason !== 'unsupported' });
      await mount();
      await settled();
      await openShare();
      button('growth.wrShare').click();
      await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledOnce());
      expect(mocks.record).not.toHaveBeenCalled();
    },
  );
  it('取消系统分享不下载、不记录分享成功，操作按钮恢复', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    vi.stubGlobal('navigator', { share, canShare: () => true });
    await mount();
    await settled();
    await openShare();
    button('growth.wrShare').click();
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce());
    await nextTick();
    await nextTick();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
    expect(button('growth.wrShare').disabled).toBe(false);
  });
});
