import { discardQuickEditorDraft, quickCaptureOwner, readQuickEditorDraft } from '@/utils/quickCaptureEditor';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import { apiBasePost } from '@/http/request';
import { preflightBookmarkUrl } from '@/composables/useBookmarkUrlResolution';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import { createTodoPlanV2, previewTodoPlanV2 } from '@/api/todoApi';
import { executeAiSkill } from '@/api/aiSkillApi';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
const account = reactive({ id: 'capture-test-user', adminContext: null });

const route = ref({ path: '/workbenches', fullPath: '/workbenches', query: {} });
const push = vi.fn();
const layout = { isMobile: false, isTablet: false, isDesktop: true };
const inbox = {
  quickCaptureType: 'note' as string | undefined,
  quickCaptureTypeExplicit: true,
  pendingTotal: 0,
  refreshCount: vi.fn(),
  refreshList: vi.fn(),
  takeQuickCaptureShare: () => null,
};
const todo = { refreshCount: vi.fn(), refreshList: vi.fn() };

vi.mock('@/store', () => ({
  useUserStore: () => account,
  bookmarkStore: () => layout,
  inboxStore: () => inbox,
  todoStore: () => todo,
}));
vi.mock('@/router', () => ({ default: {} }));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push, currentRoute: route }),
}));
vi.mock('@/http/request', () => ({ apiBasePost: vi.fn().mockResolvedValue({ status: 200, data: {} }) }));
vi.mock('@/api/aiSkillApi', () => ({ createAiSkillRequest: (value: unknown) => value, executeAiSkill: vi.fn() }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/api/todoApi', () => ({
  createTodoPlanV2: vi.fn(),
  previewTodoPlanV2: vi.fn(),
  getTodoPlanV2Config: vi.fn().mockResolvedValue({ status: 200, data: { quickReminderPresetsEnabled: true } }),
}));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/composables/useBookmarkUrlResolution', () => ({ preflightBookmarkUrl: vi.fn() }));
vi.mock('@/utils/mobileOverlayHistory', () => ({
  closeCurrentMobileOverlayThen: async (close: () => void, next: () => unknown) => {
    close();
    await nextTick();
    return next();
  },
}));
vi.mock('@/components/noteLibrary/library/FormalNoteCreateModal.vue', () => ({
  default: {
    template: `<div class="picker">
      <button class="cancel" @click="$emit('cancel')"/>
      <button class="new" @click="$emit('navigate', { path: '/noteLibrary/add', query: { type: 'html' } })"/>
    </div>`,
  },
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), success: vi.fn(), loading: vi.fn(() => vi.fn()) },
}));

// 外壳透传，输入与页签保留真实组件来验证事件链。
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: {
    name: 'BModalStub',
    props: ['visible'],
    template: '<div v-show="visible" class="shell"><slot name="headerActions" /><slot /></div>',
  },
}));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({
  default: { name: 'BDrawerStub', template: '<div class="shell"><slot name="header-actions" /><slot /></div>' },
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<i />' },
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: vi.fn(), destroy: vi.fn() },
}));
vi.mock('@/components/todo/TodoEditorModal.vue', () => ({
  default: { name: 'TodoEditorModalStub', template: '<div />' },
}));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: {
    name: 'BButtonStub',
    props: ['disabled', 'loading', 'type', 'size'],
    template: '<button :disabled="disabled"><slot /></button>',
  },
}));
vi.mock('@/components/base/BasicComponents/BUpload.vue', () => ({
  default: { name: 'BUploadStub', template: '<div />' },
}));

const { default: QuickCaptureModal } = await import('./QuickCaptureModal.vue');

let cleanup: (() => void) | undefined;

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const visible = ref(true);
  const captured = vi.fn();
  const app = createApp({
    render: () =>
      h(QuickCaptureModal, {
        visible: visible.value,
        onCaptured: captured,
        'onUpdate:visible': (value: boolean) => (visible.value = value),
      }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  // 模板用了 v-click-log,不注册会在挂载时报未知指令
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, visible, captured };
}

async function pasteText(host: HTMLElement, text: string) {
  const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>('.capture-resource-input :is(input, textarea)')!;
  const paste = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(paste, 'clipboardData', { value: { files: [], getData: () => text } });
  input.dispatchEvent(paste);
  // jsdom 不执行原生粘贴的默认输入动作。
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

function selectedTab(host: HTMLElement) {
  return host.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim();
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  route.value = { path: '/workbenches', fullPath: '/workbenches', query: {} };
  account.id = 'capture-test-user';
  vi.mocked(apiBasePost).mockReset();
  inbox.quickCaptureType = 'note';
  inbox.quickCaptureTypeExplicit = true;
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('快速添加 · 正式创建笔记', () => {
  it('仅有标题也能带草稿继续，交接只导航一次，不提前保存', async () => {
    const { host, captured } = mount();
    expect(host.querySelector('.capture-formal-note')?.textContent).toContain('选格式或模板');
    const input = host.querySelector<HTMLInputElement>('#quick-note-title')!;
    input.value = '旅行清单';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(host.querySelector('.capture-formal-note')?.textContent).toContain('另建一篇');
    const editor = host.querySelector<HTMLButtonElement>('.capture-handoff button')!;
    editor.click();
    editor.click();
    await nextTick();
    expect(push).toHaveBeenCalledTimes(1);
    const { path, query } = push.mock.calls[0][0];
    expect(path).toBe('/noteLibrary/add');
    const owner = quickCaptureOwner(account);
    expect(readQuickEditorDraft(query.captureDraft, owner)).toMatchObject({ title: '旅行清单', content: '' });
    expect(captured).not.toHaveBeenCalled();
    discardQuickEditorDraft(query.captureDraft, owner);
  });

  it.each(['cancel', 'back', 'failed'])('%s 后恢复原笔记，不把内容带入新笔记', async (action) => {
    const { host, visible, captured } = mount();
    expect(host.querySelector('.capture-handoff')).toBeNull();
    await pasteText(host, '# 原来的笔记');
    expect(host.querySelector('.capture-handoff')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('.capture-formal-note')!.click();
    await vi.waitFor(() => expect(host.querySelector('.picker')).not.toBeNull());
    const shell = host.querySelector<HTMLElement>('.shell')!;
    expect(shell.style.display).toBe('none');
    if (action === 'failed') push.mockResolvedValueOnce({ type: 'aborted' });
    host.querySelector<HTMLButtonElement>(action === 'cancel' ? '.cancel' : '.new')!.click();
    await vi.waitFor(() => expect(host.querySelector('.picker')).toBeNull());
    if (action === 'cancel') expect(push).not.toHaveBeenCalled();
    else expect(push).toHaveBeenCalledWith({
      path: '/noteLibrary/add', query: { type: 'html' }, state: { fromQuickCreate: true },
    });
    if (action === 'back') {
      for (const path of ['/noteLibrary/add', '/noteLibrary/saved']) {
        route.value = { path, fullPath: path, query: {} };
        await nextTick();
        expect(shell.style.display).toBe('none');
      }
      route.value = { path: '/workbenches', fullPath: '/workbenches', query: {} };
      await nextTick();
    }
    expect(shell.style.display).not.toBe('none');
    expect(visible.value).toBe(true);
    expect(host.querySelector<HTMLTextAreaElement>('#capture-note')?.value).toBe('# 原来的笔记');
    expect(captured).not.toHaveBeenCalled();
  });
});

describe.each([false, true])('快速添加类型选择 · mobile=%s', (isMobile) => {
  beforeEach(() => {
    layout.isMobile = isMobile;
    layout.isDesktop = !isMobile;
  });

  function closePanel(host: HTMLElement) {
    host.querySelector('.shell')!.dispatchEvent(new Event('close'));
  }

  it('关闭后仅桌面端同页恢复入口焦点', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    try {
      opener.focus();
      const { host } = mount();
      opener.blur();
      closePanel(host);
      await nextTick();
      expect(document.activeElement === opener).toBe(!isMobile);
    } finally {
      opener.remove();
    }
  });

  it.each(['title', 'body'])('关闭前保护单独填写的 %s，取消后保留，明确放弃才清空', async (field) => {
    const { host, visible } = mount();
    const selector = field === 'title' ? '#quick-note-title' : '#capture-note';
    const input = host.querySelector<HTMLInputElement>(selector)!;
    input.value = '还在编辑';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    input.focus();
    closePanel(host);
    closePanel(host);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    input.blur();
    vi.mocked(Alert.alert).mock.calls[0][0].onCancel();
    await nextTick();
    expect(document.activeElement === input).toBe(!isMobile);
    expect(visible.value).toBe(true);
    expect(input.value).toBe('还在编辑');
    host.querySelector<HTMLElement>('.capture-tab-label.is-bookmark')!.click();
    await nextTick();
    closePanel(host);
    vi.mocked(Alert.alert).mock.calls[1][0].onOk();
    await nextTick();
    expect(visible.value).toBe(false);
    visible.value = true;
    await nextTick();
    expect(host.querySelector<HTMLInputElement>(selector)?.value).toBe('');
    closePanel(host);
    expect(visible.value).toBe(false);
    expect(Alert.alert).toHaveBeenCalledTimes(2);
    expect(noteRequests()).toHaveLength(0);
  });

  it('跳转到待整理前也能取消，确认后只跳转一次', async () => {
    const { host, visible } = mount();
    await pasteText(host, '未保存');
    const target = host.querySelector<HTMLButtonElement>('.capture-target')!;
    target.click();
    vi.mocked(Alert.alert).mock.calls[0][0].onCancel();
    expect(push).not.toHaveBeenCalled();
    expect(visible.value).toBe(true);
    target.click();
    vi.mocked(Alert.alert).mock.calls[1][0].onOk();
    await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(visible.value).toBe(false);
  });

  it('保存过程中不关闭，保存完成后直关，旧账号的确认不能关闭新面板', async () => {
    const { host, visible } = mount();
    await pasteText(host, '之前的笔记');
    closePanel(host);
    const stale = vi.mocked(Alert.alert).mock.calls[0][0];
    account.id = 'other-owner';
    await nextTick();
    expect(Alert.destroy).toHaveBeenCalled();
    visible.value = true;
    await nextTick();
    await pasteText(host, '新的笔记');
    stale.onOk();
    expect(visible.value).toBe(true);
    let finish!: (result: any) => void;
    vi.mocked(apiBasePost).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await clickSave(host);
    closePanel(host);
    expect(visible.value).toBe(true);
    finish({ status: 200, data: { id: 'new' } });
    await vi.waitFor(() => expect(host.querySelector('.capture-success')).not.toBeNull());
    closePanel(host);
    expect(visible.value).toBe(false);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  it('待办跨页签和创建失败时保留选项，成功继续添加和关闭重开都恢复默认值', async () => {
    inbox.quickCaptureType = 'todo';
    const { host, visible, captured } = mount();
    const title = () => host.querySelector<HTMLInputElement>('.quick-todo-form__title input')!;
    const click = async (selector: string) => {
      host.querySelector<HTMLElement>(selector)!.click();
      await nextTick();
    };
    const fill = () => {
      title().value = '准备材料';
      title().dispatchEvent(new Event('input', { bubbles: true }));
    };
    fill();
    await click('.quick-todo-form__date-options button:nth-child(3)');
    await click('.quick-todo-form__reminder-options button:nth-child(2)');
    if (!isMobile) await click('.quick-todo-form__priority-options [role="radio"]');
    await click('.capture-tab-label.is-note');
    await click('.capture-tab-label.is-todo');
    expect(title().value).toBe('准备材料');
    expect(host.querySelector('.quick-todo-form__date-options .is-active')?.textContent).toContain('明天');
    expect(host.querySelector('.quick-todo-form__reminder-options .is-active')?.textContent).toContain('截止前');
    if (!isMobile) expect(host.querySelector('[aria-checked="true"]')?.textContent).toContain('低');
    vi.mocked(previewTodoPlanV2).mockResolvedValue({ status: 200, data: { previewHash: 'valid' } } as any);
    vi.mocked(createTodoPlanV2)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 200, data: { todoId: 'saved' } } as any);
    await click('.quick-todo-form__actions button:last-child');
    await vi.waitFor(() => expect(message.error).toHaveBeenCalled());
    expect(title().value).toBe('准备材料');
    await click('.quick-todo-form__actions button:last-child');
    await vi.waitFor(() => expect(captured).toHaveBeenCalledWith('todo'));
    expect(vi.mocked(createTodoPlanV2).mock.calls[0][0]).toEqual(vi.mocked(createTodoPlanV2).mock.calls[1][0]);
    await click('.capture-success__continue');
    expect(title().value).toBe('');
    expect(host.querySelector('.quick-todo-form__date-options button')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.quick-todo-form__reminder-options button')?.getAttribute('aria-pressed')).toBe('true');
    fill();
    await nextTick();
    expect(title().value).toBe('准备材料');
    closePanel(host);
    expect(visible.value).toBe(false);
    await nextTick();
    visible.value = true;
    await nextTick();
    expect(title().value).toBe('');
  });

  it('在工作台打开时阻止浏览器打开文件，关闭和卸载后释放监听', async () => {
    const { host, visible } = mount();
    function prevented(target: Element, type: string, types = ['Files']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types, dropEffect: 'copy' } });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }
    expect(prevented(host.querySelector('.capture-intro')!, 'dragover')).toBe(true);
    expect(prevented(document.body, 'drop')).toBe(true);
    expect(prevented(document.body, 'drop', ['text/plain'])).toBe(false);
    visible.value = false;
    await nextTick();
    expect(prevented(document.body, 'drop')).toBe(false);
    visible.value = true;
    await nextTick();
    expect(prevented(document.body, 'drop')).toBe(true);
    cleanup?.();
    cleanup = undefined;
    expect(prevented(document.body, 'dragover')).toBe(false);
    expect(prevented(document.body, 'drop')).toBe(false);
  });

  it('明确从笔记入口打开时，首次挂载粘贴网址仍保留笔记和原文', async () => {
    const { host } = mount();
    await pasteText(host, 'https://example.com/reference');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    expect(host.querySelector('textarea')?.value).toBe('https://example.com/reference');
  });

  it.each([
    { name: '图文混合', fileName: 'image.png', type: 'image/png', text: '来自剪贴板的正文', hint: '' },
    { name: '截图', fileName: 'image.png', type: 'image/png', text: '', hint: zhCN.inbox.quickPasteNoteImage },
    { name: 'PDF', fileName: 'doc.pdf', type: 'application/pdf', text: '', hint: zhCN.inbox.quickPasteNoteFile },
  ])('笔记粘贴$name时保留当前草稿，文件页仍可接收同一文件', async ({ fileName, type, text, hint }) => {
    const { host } = mount();
    await pasteText(host, '原有草稿');
    const input = host.querySelector<HTMLTextAreaElement>('#capture-note')!;
    const file = new File(['fixture'], fileName, { type });
    function clipboardPaste() {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: { files: [file], getData: (format: string) => format === 'text/plain' ? text : '' },
      });
      return event;
    }

    const paste = clipboardPaste();
    const behindModal = vi.fn();
    window.addEventListener('paste', behindModal);
    try {
      input.dispatchEvent(paste);
    } finally {
      window.removeEventListener('paste', behindModal);
    }
    await nextTick();
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    expect(behindModal).not.toHaveBeenCalled();
    expect(paste.defaultPrevented).toBe(!text);
    if (hint) {
      expect(input.value).toBe('原有草稿');
      expect(message.info).toHaveBeenCalledWith(hint);
    } else {
      expect(message.info).not.toHaveBeenCalled();
    }

    const fileTab = [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      tab => tab.textContent?.trim() === zhCN.inbox.file,
    )!;
    fileTab.click();
    await nextTick();
    expect(host.querySelector('.file-list__item')).toBeNull();
    host.querySelector('.capture-modal')!.dispatchEvent(clipboardPaste());
    await nextTick();
    expect(host.querySelector('.file-list__item')?.textContent).toContain(fileName);
  });

  it('通用入口随文本识别笔记和书签，手动选中后固定类型', async () => {
    inbox.quickCaptureType = 'bookmark';
    inbox.quickCaptureTypeExplicit = false;
    const { host } = mount();
    await pasteText(host, '一段笔记');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    await pasteText(host, 'https://example.com');
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
    const noteTab = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]')).find(
      (tab) => tab.textContent?.trim() === zhCN.inbox.note,
    )!;
    noteTab.click();
    await nextTick();
    await pasteText(host, 'https://example.com/another');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
  });

  it('点击当前自动识别的笔记页签也算明确选择', async () => {
    inbox.quickCaptureTypeExplicit = false;
    const { host } = mount();
    host.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!.click();
    await nextTick();
    await pasteText(host, 'https://example.com');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
  });

  it('关闭重开按新入口恢复识别策略，不残留上次手动类型', async () => {
    const { host, visible } = mount();
    await pasteText(host, 'https://example.com');
    visible.value = false;
    await nextTick();
    inbox.quickCaptureType = 'bookmark';
    inbox.quickCaptureTypeExplicit = false;
    visible.value = true;
    await nextTick();
    await pasteText(host, '重新记录');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    await pasteText(host, 'https://example.com/new');
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
    visible.value = false;
    await nextTick();
    inbox.quickCaptureType = 'note';
    inbox.quickCaptureTypeExplicit = true;
    visible.value = true;
    await nextTick();
    await pasteText(host, 'https://example.com/fixed');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
  });
});


async function clickSave(host: HTMLElement) {
  const button = host.querySelector<HTMLButtonElement>('.capture-actions button:last-child')!;
  button.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

function noteRequests() {
  return vi.mocked(apiBasePost).mock.calls.filter(([url]) => url === '/api/note/addNote').map(([, body]) => body as any);
}

describe('通用入口的账号偏好', () => {
  it('首次打开书签，仅保存成功后记住类型，切换账号各自独立', async () => {
    inbox.quickCaptureType = undefined;
    inbox.quickCaptureTypeExplicit = false;
    const { host, visible } = mount();
    const reopen = async (id = account.id) => {
      visible.value = false;
      await nextTick();
      account.id = id;
      await nextTick();
      visible.value = true;
      await nextTick();
    };
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
    await pasteText(host, '第一次尝试');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    vi.mocked(apiBasePost).mockRejectedValueOnce(new Error('failed'));
    await clickSave(host);
    await reopen();
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);

    await pasteText(host, '第二次尝试');
    vi.mocked(apiBasePost).mockResolvedValueOnce({ status: 200, data: { id: 'saved' } } as any);
    await clickSave(host);
    await reopen();
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    await pasteText(host, 'https://example.com/new');
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
    await reopen();
    expect(selectedTab(host)).toBe(zhCN.inbox.note);
    await reopen('another-user');
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
    await reopen('capture-test-user');
    expect(selectedTab(host)).toBe(zhCN.inbox.note);

    inbox.quickCaptureType = 'bookmark';
    await reopen();
    expect(selectedTab(host)).toBe(zhCN.inbox.bookmark);
  });
});

describe('快速添加笔记重试', () => {
  it('响应丢失后的相同输入重试复用一次保存，继续添加相同正文是新操作', async () => {
    const saved = new Map<string, string>();
    const closeError = vi.fn();
    vi.mocked(message.error).mockReturnValueOnce(closeError);
    let loseResponse = true;
    vi.mocked(apiBasePost).mockImplementation(async (_url, body: any) => {
      const key = body.idempotencyKey || `unkeyed-${saved.size}`;
      if (!saved.has(key)) saved.set(key, `note-${saved.size}`);
      if (loseResponse) { loseResponse = false; throw new Error('response lost'); }
      return { status: 200, data: { id: saved.get(key) } } as any;
    });
    const { host } = mount();
    await pasteText(host, '同一份资料');
    await clickSave(host);
    expect(host.querySelector('textarea')?.value).toBe('同一份资料');
    await clickSave(host);
    expect(closeError).toHaveBeenCalledOnce();
    expect(saved.size).toBe(1);
    expect(noteRequests()[0].idempotencyKey).toBeTruthy();
    expect(noteRequests()[1].idempotencyKey).toBe(noteRequests()[0].idempotencyKey);
    host.querySelector<HTMLButtonElement>('.capture-success__actions button:last-child')!.click();
    await nextTick();
    await pasteText(host, '同一份资料');
    await clickSave(host);
    expect(saved.size).toBe(2);
  });

  it('失败后修改正文、关闭重开都使用新操作标识', async () => {
    vi.mocked(apiBasePost).mockRejectedValue(new Error('offline'));
    const { host, visible } = mount();
    await pasteText(host, '旧正文'); await clickSave(host);
    await pasteText(host, '新正文'); await clickSave(host);
    visible.value = false; await nextTick();
    visible.value = true; await nextTick();
    await pasteText(host, '新正文'); await clickSave(host);
    const keys = noteRequests().map((body) => body.idempotencyKey);
    expect(keys.every(Boolean)).toBe(true);
    expect(new Set(keys).size).toBe(3);
  });

  it('切号清除草稿与收据，旧账号迟到响应不展示成功', async () => {
    let finish!: (value: any) => void;
    vi.mocked(apiBasePost).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { host, visible } = mount();
    await pasteText(host, '旧账号资料'); await clickSave(host);
    account.id = 'another-user'; await nextTick();
    finish({ status: 200, data: { id: 'old-account-note' } });
    await new Promise((resolve) => setTimeout(resolve, 0)); await nextTick();
    expect(host.querySelector('.capture-success')).toBeNull();
    expect(host.querySelector('textarea')?.value).toBe('');
    visible.value = false; await nextTick(); visible.value = true; await nextTick();
    vi.mocked(apiBasePost).mockResolvedValue({ status: 200, data: { id: 'new-account-note' } } as any);
    await pasteText(host, '旧账号资料'); await clickSave(host);
    expect(noteRequests()[1].idempotencyKey).not.toBe(noteRequests()[0].idempotencyKey);
  });
});

describe('快速保存异步阶段结束后的会话检查', () => {
  it.each(['switch', 'close', 'unmount'])('网址预检期间 %s 后，不继续提交旧链接', async (action) => {
    inbox.quickCaptureType = 'bookmark';
    let finish!: (value: any) => void;
    vi.mocked(preflightBookmarkUrl).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    vi.mocked(apiBasePost).mockResolvedValue({ status: 200, data: { id: 'bookmark-old' } } as any);
    const { host, visible, captured } = mount();
    await pasteText(host, 'https://example.com/old');
    await clickSave(host);
    const signal = vi.mocked(preflightBookmarkUrl).mock.calls.at(-1)?.[1]?.signal;
    if (action === 'switch') account.id = 'new-owner';
    else if (action === 'unmount') { cleanup?.(); cleanup = undefined; }
    else visible.value = false;
    await nextTick();
    expect(signal?.aborted).toBe(true);
    finish({ ok: true, url: 'https://example.com/old' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(apiBasePost).not.toHaveBeenCalled();
    expect(captured).not.toHaveBeenCalled();
    expect(message.success).not.toHaveBeenCalled();
  });

  it('链接保存响应迟到时不回填已经关闭的面板', async () => {
    inbox.quickCaptureType = 'bookmark';
    vi.mocked(preflightBookmarkUrl).mockResolvedValueOnce({ ok: true, url: 'https://example.com/old' } as any);
    let finish!: (value: any) => void;
    vi.mocked(apiBasePost).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { host, visible, captured } = mount();
    await pasteText(host, 'https://example.com/old');
    await clickSave(host);
    visible.value = false;
    await nextTick();
    finish({ status: 200, data: { id: 'bookmark-old' } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(captured).not.toHaveBeenCalled();
    expect(message.success).not.toHaveBeenCalled();
    expect(inbox.refreshCount).not.toHaveBeenCalled();
  });

  it('保存成功后的列表刷新迟到时，不向新会话发送完成通知', async () => {
    let finish!: () => void;
    inbox.refreshCount.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    vi.mocked(apiBasePost).mockResolvedValue({ status: 200, data: { id: 'note-old' } } as any);
    const { host, captured } = mount();
    await pasteText(host, '已保存的旧账号笔记');
    await clickSave(host);
    account.id = 'new-owner';
    await nextTick();
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(captured).not.toHaveBeenCalled();
    expect(message.success).not.toHaveBeenCalled();
  });
});


describe('快速笔记的命名和待整理选项', () => {
  it.each([
    ['AI_QUOTA_INSUFFICIENT_FOR_REQUEST', '可用约 12'],
    ['AI_QUOTA_EXCEEDED', zhCN.aiQuotaOneTime.exhausted],
    ['NETWORK_ERROR', zhCN.inbox.quickNamingFailed],
  ])('拟题失败不覆盖原文，区分本次不足、余额用尽和一般故障 %s', async (code, hint) => {
    const { host } = mount();
    await pasteText(host, '保留这段笔记');
    vi.mocked(executeAiSkill).mockRejectedValueOnce(Object.assign(new Error('internal'), {
      code, billingMode: 'permanent_only', requiredTokens: 36, availableTokens: 12,
    }));
    host.querySelector<HTMLButtonElement>('.capture-title-row button')!.click();
    await nextTick();
    await nextTick();
    expect(host.querySelector('#capture-note-hint')?.textContent).toContain(hint);
    expect(host.querySelector<HTMLTextAreaElement>('#capture-note')?.value).toBe('保留这段笔记');
    expect(noteRequests()).toHaveLength(0);
  });

  it.each([true, false])('保存正文、采用的 AI 标题和待整理选择 %s', async (pending) => {
    const { host } = mount();
    await pasteText(host, '原文首行\n正文内容');
    const checkbox = host.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    if (!pending) checkbox.click();
    vi.mocked(executeAiSkill).mockResolvedValueOnce({ result: { kind: 'grounded_markdown', content: '新的标题' } } as any);
    host.querySelector<HTMLButtonElement>('.capture-title-row button')!.click();
    await nextTick(); await nextTick();
    expect(host.querySelector<HTMLInputElement>('#quick-note-title')?.value).toBe('新的标题');
    vi.mocked(apiBasePost).mockResolvedValueOnce({ status: 200, data: { id: 'saved-note' } } as any);
    await clickSave(host);
    expect(noteRequests()[0]).toMatchObject({ title: '新的标题', content: '原文首行\n正文内容', addToInbox: pending });
    expect(host.querySelector('.capture-receipt')?.textContent).toContain(pending ? zhCN.inbox.quickPending : zhCN.inbox.quickNotPending);
  });

  it('保存书签后切回笔记，保留未提交的正文、标题及整理选项', async () => {
    const { host } = mount();
    await pasteText(host, '还要继续写的笔记');
    const title = host.querySelector<HTMLInputElement>('#quick-note-title')!;
    title.value = '手动保存标题';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector<HTMLElement>('[role="checkbox"]')!.click();
    const tab = (label: string) => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find(el => el.textContent?.trim() === label)!;
    tab(zhCN.inbox.bookmark).click(); await nextTick();
    await pasteText(host, 'https://example.com/reference');
    vi.mocked(preflightBookmarkUrl).mockResolvedValueOnce({ ok: true, url: 'https://example.com/reference' });
    vi.mocked(apiBasePost).mockResolvedValueOnce({ status: 200, data: { id: 'bookmark' } } as any);
    await clickSave(host);
    host.querySelector<HTMLButtonElement>('.capture-success__continue')!.click(); await nextTick();
    tab(zhCN.inbox.note).click(); await nextTick();
    expect(host.querySelector<HTMLTextAreaElement>('#capture-note')?.value).toBe('还要继续写的笔记');
    expect(host.querySelector<HTMLInputElement>('#quick-note-title')?.value).toBe('手动保存标题');
    expect(host.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('false');
  });

  it.each(['edit', 'save'])('AI 等待期间可以 %s，迟到的结果不会覆盖用户操作', async (action) => {
    const { host } = mount();
    await pasteText(host, '原始标题');
    let finish!: (response: any) => void;
    vi.mocked(executeAiSkill).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    host.querySelector<HTMLButtonElement>('.capture-title-row button')!.click();
    const signal = vi.mocked(executeAiSkill).mock.calls.at(-1)?.[1]?.signal;
    const title = host.querySelector<HTMLInputElement>('#quick-note-title')!;
    if (action === 'edit') {
      title.value = '手写标题';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      vi.mocked(apiBasePost).mockResolvedValueOnce({ status: 200, data: { id: 'saved' } } as any);
      await clickSave(host);
    }
    expect(signal?.aborted).toBe(true);
    finish({ result: { kind: 'grounded_markdown', content: '过时标题' } });
    await nextTick(); await nextTick();
    if (action === 'edit') expect(title.value).toBe('手写标题');
    else expect(noteRequests()[0].title).toBe('原始标题');
  });
});
