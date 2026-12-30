import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';

const apiBasePost = vi.fn();
const apiQueryPost = vi.fn();
const blockGuestWrite = vi.fn((_scene: string) => false);
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() }));

vi.mock('@/http/request', () => ({ apiBasePost, apiQueryPost }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: toast }));
vi.mock('@/store', () => ({
  bookmarkStore: () => ({ isMobile: false }),
  useUserStore: () => ({ id: 'user-1', role: 'user' }),
}));
vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', () => ({
  default: { template: '<section><slot /><slot name="footer" /></section>' },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));

const { default: ResourceTagsModal } = await import('./ResourceTagsModal.vue');

/** 标签接口的 name 是完整路径，shortName 才是标签自己的名字。 */
const LIBRARY = [
  { id: 't1', name: '工作', shortName: '工作', parentId: null },
  { id: 't2', name: '工作 / 会议', shortName: '会议', parentId: 't1' },
  { id: 't3', name: '证书', shortName: '证书', parentId: null },
  { id: 't4', name: '椅子', shortName: '椅子', parentId: null },
];
let responses: Record<string, () => unknown>;
let cleanup: (() => void) | undefined;
const settle = async () => {
  for (let i = 0; i < 8; i += 1) await nextTick();
};

async function mount(type: 'note' | 'file' | 'bookmark' = 'note', current: string[] = [], resourceId: string | undefined = 'r1') {
  const ok = (data: unknown = null) => () => ({ status: 200, data });
  const own = LIBRARY.filter((tag) => current.includes(tag.id));
  responses = {
    '/api/note/getNoteTags': ok(own),
    '/api/file/getFileTags': ok(own),
    '/api/note/updateNoteTags': ok(),
    '/api/file/updateFileTags': ok(),
    '/api/bookmark/updateTag': ok(),
    '/api/bookmark/addTag': ok({ id: 'new' }),
    ...responses,
  };
  apiBasePost.mockImplementation(async (url: string) => responses[url]());
  const host = document.body.appendChild(document.createElement('div'));
  const visible = ref(true);
  const saved = vi.fn();
  const renamed = vi.fn();
  const app = createApp({
    render: () =>
      h(ResourceTagsModal, {
        type,
        resourceId,
        visible: visible.value,
        'onUpdate:visible': (next: boolean) => (visible.value = next),
        onSaved: saved,
        onRenamed: renamed,
      }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => (app.unmount(), host.remove());
  await settle();
  const query = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector);
  const button = (text: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === text)!;
  const row = (id: string) => query(`[data-tree-id="${id}"]`)!;
  const type_ = async (selector: string, value: string) => {
    const input = query<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
    return input;
  };
  return {
    host, visible, saved, renamed, query, button, row,
    chips: () => [...host.querySelectorAll('.resource-tags__chip')].map((item) => item.textContent?.trim()),
    rows: () => [...host.querySelectorAll('.tree-picker__label')].map((item) => item.textContent),
    search: (value: string) => type_('.tree-picker__search input', value),
    enter: async () => {
      query('.tree-picker__search input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
    },
    toggle: async (id: string) => {
      row(id).querySelector<HTMLElement>('.tree-picker__target')!.click();
      await settle();
    },
    rename: async (id: string, name: string) => {
      row(id).querySelector<HTMLElement>('.resource-tags__rename')!.click();
      await settle();
      await type_('.inline-tag-rename input', name);
      query('.inline-tag-rename__submit')!.click();
      await settle();
    },
    save: async () => {
      button('保存').click();
      await settle();
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  responses = {};
  blockGuestWrite.mockReturnValue(false);
  apiQueryPost.mockImplementation(async () => ({ status: 200, data: LIBRARY }));
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('关联标签', () => {
  it('收藏书签只能追加本人选择的标签，保留现有关联', async () => {
    apiQueryPost.mockImplementation(async (url: string) => ({
      status: 200, data: url.endsWith('/getRelatedTag') ? [LIBRARY[0]] : LIBRARY,
    }));
    responses['/api/search/batchUpdateResourceTags'] = () => ({
      status: 200, data: { validItemCount: 1, validTagCount: 1 },
    });
    const view = await mount('bookmark');
    expect(view.chips()).toEqual(['工作']);
    await view.toggle('t2');
    await view.save();
    expect(apiBasePost).toHaveBeenCalledWith('/api/search/batchUpdateResourceTags', {
      action: 'add', items: [{ type: 'bookmark', id: 'r1' }], tagIds: ['t2'],
    });
    expect(view.visible.value).toBe(false);
  });

  it('一栏列出全部标签并保留层级，勾选后保存到笔记', async () => {
    const view = await mount('note', ['t3']);
    expect(view.rows()).toEqual(['工作', '会议', '证书', '椅子']);
    expect(view.chips()).toEqual(['证书']);

    await view.toggle('t2');
    expect(view.chips()).toEqual(['证书', '会议']);
    await view.save();

    expect(apiBasePost).toHaveBeenLastCalledWith('/api/note/updateNoteTags', { noteId: 'r1', tags: ['t3', 't2'] });
    expect(view.saved).toHaveBeenCalledWith([{ id: 't3', name: '证书' }, { id: 't2', name: '会议' }]);
    expect(view.visible.value).toBe(false);
  });

  it('点已选标签即可移除；文件走自己的接口且没有数量上限', async () => {
    const view = await mount('file', ['t1', 't2', 't3']);
    await view.toggle('t4');
    expect(view.chips()).toHaveLength(4);
    view.query('.resource-tags__chip')!.click();
    await settle();
    await view.save();
    expect(apiBasePost).toHaveBeenLastCalledWith('/api/file/updateFileTags', { id: 'r1', tags: ['t2', 't3', 't4'] });
  });

  it('笔记选满 3 个后说明原因，未选标签不可再选，也不提供新建', async () => {
    const view = await mount('note', ['t1', 't2', 't3']);
    expect(view.host.textContent).toContain('最多关联 3 个，先移除一个再选');
    await view.toggle('t4');
    expect(view.chips()).toHaveLength(3);
    await view.search('全新标签');
    expect(view.query('.resource-tags__create')).toBeNull();
    expect(view.host.textContent).toContain('没有找到「全新标签」');
  });

  it('搜不到同名标签时直接新建并选中，未保存的选择不丢', async () => {
    const view = await mount('note', ['t3']);
    await view.search('密码学');
    view.query('.resource-tags__create')!.click();
    await settle();
    expect(apiBasePost).toHaveBeenCalledWith('/api/bookmark/addTag', { name: '密码学' }, { silent: true });
    expect(view.chips()).toEqual(['证书', '密码学']);
    expect(view.query<HTMLInputElement>('.tree-picker__search input')!.value).toBe('');
    expect(apiQueryPost).toHaveBeenCalledTimes(1);
  });

  it('回车时已有同名标签就直接选中，不重复创建', async () => {
    const view = await mount();
    await view.search(' 会议 ');
    expect(view.query('.resource-tags__create')).toBeNull();
    await view.enter();
    expect(view.chips()).toEqual(['会议']);
    expect(apiBasePost).not.toHaveBeenCalledWith('/api/bookmark/addTag', expect.anything(), expect.anything());
  });

  it('按“/”查找已有路径时不提供新建，查不到时仍可用作名称', async () => {
    const view = await mount();
    await view.search('工作/会');
    expect(view.rows()).toEqual(['会议']);
    expect(view.query('.resource-tags__create')).toBeNull();
    await view.search('UI/UX');
    expect(view.query('.resource-tags__create')?.textContent).toContain('UI/UX');
  });

  it('子标签改名只提交自己的名字，立即同步到已选标签并通知页面', async () => {
    const view = await mount('note', ['t2']);
    await view.rename('t2', '周会');
    expect(apiBasePost).toHaveBeenLastCalledWith('/api/bookmark/updateTag', { id: 't2', name: '周会' }, { silent: true });
    expect(view.chips()).toEqual(['周会']);
    expect(view.rows()).toEqual(['工作', '周会', '证书', '椅子']);
    expect(view.renamed).toHaveBeenCalledOnce();
  });

  it('改名只和同一层级查重', async () => {
    const view = await mount();
    await view.rename('t2', '证书');
    expect(apiBasePost).toHaveBeenLastCalledWith('/api/bookmark/updateTag', { id: 't2', name: '证书' }, { silent: true });
    apiBasePost.mockClear();
    await view.rename('t4', '证书');
    expect(apiBasePost).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledOnce();
  });

  it('改名时按 Esc 只退出改名，不会连弹窗一起关掉', async () => {
    const view = await mount();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    view.row('t4').querySelector<HTMLElement>('.resource-tags__rename')!.click();
    await settle();
    view.query('.inline-tag-rename input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    document.removeEventListener('keydown', outer);
    expect(view.query('.inline-tag-rename')).toBeNull();
    expect(outer).not.toHaveBeenCalled();
  });

  it('已选标签读取失败时不能保存，重试成功后恢复', async () => {
    responses['/api/note/getNoteTags'] = () => ({ status: 500 });
    const view = await mount('note', ['t3']);
    expect(view.host.textContent).toContain('标签没有加载出来');
    expect(view.button('保存').disabled).toBe(true);
    responses['/api/note/getNoteTags'] = () => ({ status: 200, data: [LIBRARY[2]] });
    view.button('重新加载').click();
    await settle();
    expect(view.chips()).toEqual(['证书']);
    expect(view.button('保存').disabled).toBe(false);
  });

  it('保存失败时留在弹窗并保留选择；未保存的笔记只提示', async () => {
    responses['/api/note/updateNoteTags'] = () => ({ status: 500 });
    const view = await mount('note', ['t3']);
    await view.toggle('t4');
    await view.save();
    expect(view.visible.value).toBe(true);
    expect(view.chips()).toEqual(['证书', '椅子']);
    expect(view.saved).not.toHaveBeenCalled();
    cleanup?.();

    const draft = await mount('note', [], '');
    await draft.save();
    expect(toast.warning).toHaveBeenCalledWith('笔记还没有保存，暂时不能关联标签');
  });

  it('游客保存和新建都会被拦下', async () => {
    blockGuestWrite.mockReturnValue(true);
    const view = await mount();
    apiBasePost.mockClear();
    await view.search('新标签');
    await view.enter();
    await view.save();
    expect(blockGuestWrite.mock.calls.map(([scene]) => scene)).toEqual(['create-note-tag', 'update-note-tags']);
    expect(apiBasePost).not.toHaveBeenCalled();
  });
});
