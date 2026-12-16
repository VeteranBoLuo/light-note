import { computed, createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';

vi.mock('@/store', () => ({
  bookmarkStore: () => ({ isMobile: false }),
  useUserStore: () => ({ id: 'test-user', role: 'user', visitorWorkspace: false, adminContext: null }),
}));
vi.mock('@/router', () => ({ default: { push: vi.fn() } }));
vi.mock('@/composables/useNoteSummary', () => ({
  useNoteSummary: () => computed(() => '摘要'),
  useNoteCardPreview: () => ({
    summary: computed(() => '摘要'),
    beforeImage: computed(() => '摘要'),
    afterImage: computed(() => ''),
    imageLocated: computed(() => false),
  }),
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<i aria-hidden="true" />' },
}));
vi.mock('@/components/inbox/InboxPendingBadge.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/base/PinBadge.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/noteLibrary/library/NoteFormatBadge.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/noteLibrary/drawing/DrawingNoteThumbnail.vue', () => ({
  __esModule: true,
  default: { props: ['content'], template: '<div class="drawing-note-thumbnail-stub" />' },
}));
vi.mock('@/components/tag/ResourceTagChip.vue', () => ({ default: { template: '<i />' } }));

const [{ default: NoteCard }, { default: NoteListItem }] = await Promise.all([
  import('./NoteCard.vue'),
  import('./NoteListItem.vue'),
]);

describe.each([
  ['卡片', NoteCard, '.note-card'],
  ['列表', NoteListItem, '.note-list-item'],
] as const)('%s视图父级页面入口', (_label, Component, rootSelector) => {
  let cleanup: (() => void) | null = null;

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = '';
  });

  it('路径各级按自身 ID 导航，父页面前缀打开直接父级且不冒泡', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const open = vi.fn();
    const openParent = vi.fn();
    const note = {
      id: 'current',
      parentId: 'direct-parent',
      title: '开发修复计划',
      type: 'html',
      tags: [],
      path: [
        { id: 'root', title: '笔记库' },
        { id: 'direct-parent', title: '开发文档' },
        { id: 'current', title: '开发修复计划' },
      ],
    };
    const app = createApp({
      render: () => h(Component, { note, onOpen: open, onOpenParent: openParent }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();

    host.querySelector<HTMLButtonElement>('.note-parent-link__prefix')!.click();
    expect(openParent).toHaveBeenCalledWith('direct-parent');
    openParent.mockClear();
    const links = host.querySelectorAll<HTMLButtonElement>('button.note-parent-link__text');
    expect([...links].map((link) => link.textContent?.trim())).toEqual(['笔记库', '开发文档']);
    links[0].click();
    expect(openParent).toHaveBeenCalledExactlyOnceWith('root');
    openParent.mockClear();
    links[1].click();
    expect(openParent).toHaveBeenCalledExactlyOnceWith('direct-parent');

    expect(open).not.toHaveBeenCalled();

    host.querySelector<HTMLElement>(rootSelector)!.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('没有父级时不渲染层级入口', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp({
      render: () =>
        h(Component, {
          note: {
            id: 'root-note',
            parentId: null,
            title: '根页面',
            type: 'markdown',
            tags: [],
            path: [{ id: 'root-note', title: '根页面' }],
          },
        }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();

    expect(host.querySelector('.note-parent-path')).toBeNull();
  });

  it('批量态点击父级入口只切换当前笔记选择，不发生导航', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const open = vi.fn();
    const openParent = vi.fn();
    const note = {
      id: 'current',
      parentId: 'direct-parent',
      title: '开发修复计划',
      type: 'html',
      tags: [],
      isCheck: false,
      path: [
        { id: 'direct-parent', title: '开发文档' },
        { id: 'current', title: '开发修复计划' },
      ],
    };
    const app = createApp({
      render: () => h(Component, { note, selected: note.isCheck, batchMode: true, 'onUpdate:selected': (value: boolean) => { note.isCheck = value; }, onOpen: open, onOpenParent: openParent }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();

    host.querySelector<HTMLButtonElement>('button.note-parent-link__text')!.click();
    await nextTick();

    expect(note.isCheck).toBe(true);
    expect(openParent).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});

describe('笔记卡片缩略图', () => {
  let cleanup: (() => void) | null = null;

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = '';
  });

  it('列表展示图片和手绘预览，纯文字笔记不占用缩略图位置', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp({
      render: () => h('div', [
        h(NoteListItem, { note: { id: 'list-photo', type: 'html', previewImageUrl: '/thumbnail.webp' } }),
        h(NoteListItem, { note: { id: 'list-sketch', type: 'drawing' } }),
        h(NoteListItem, { note: { id: 'list-text', type: 'markdown' } }),
      ]),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();

    await vi.waitFor(() => expect(host.querySelector('.note-row-media img')?.getAttribute('src')).toBe('/fixture-small.webp'));
    expect(host.querySelectorAll('.note-row-media')).toHaveLength(2);
    await vi.waitFor(() => expect(host.querySelector('.note-row-media .drawing-note-thumbnail-stub')).not.toBeNull());
  });

  it('独立懒加载压缩图，失败后保留占位并且不读取原图', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const previewImageUrl = '/api/note/image-thumbnail/hash.webp?source=note';
    const app = createApp({
      render: () =>
        h(NoteCard, {
          note: {
            id: 'note-with-cover',
            title: '带封面的笔记',
            type: 'html',
            tags: [],
            previewImageUrl,
          },
        }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();

    await new Promise(resolve=>setTimeout(resolve,20));
    await nextTick();
    const image = host.querySelector<HTMLImageElement>('.note-preview-image img');
    const previewBodyChildren = [...host.querySelectorAll('.note-preview-body > *')];
    expect(image?.getAttribute('src')).toBe('/fixture-small.webp');
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(image?.getAttribute('decoding')).toBe('async');
    expect(image?.getAttribute('fetchpriority')).toBe('low');
    expect(previewBodyChildren[0]?.classList.contains('note-content')).toBe(true);
    expect(previewBodyChildren[1]?.classList.contains('note-preview-media')).toBe(true);

    image?.dispatchEvent(new Event('load'));
    await nextTick();
    expect(host.querySelector('.note-preview-image')?.classList.contains('is-loaded')).toBe(true);

    image?.dispatchEvent(new Event('error'));
    await nextTick();
    expect(host.querySelector('.note-preview-media')).not.toBeNull();
    expect(host.querySelector('.note-preview-media img')).toBeNull();
    expect(host.querySelector('.note-content')?.textContent).toBe('摘要');
  });

  it('localhost 缩略图失败也不允许回退到本站原图', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const originalImageUrl = 'https://boluo66.top/uploads/note-local-fallback.jpg';
    const previewImageUrl = `/api/note/image-thumbnail/hash.webp?source=${encodeURIComponent(originalImageUrl)}`;
    const app = createApp({
      render: () =>
        h(NoteCard, {
          note: {
            id: 'note-with-local-cover',
            title: '本地缩略图回退',
            type: 'html',
            tags: [],
            previewImageUrl,
          },
        }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('click-log', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();

    await new Promise(resolve=>setTimeout(resolve,20));
    await nextTick();
    const image = host.querySelector<HTMLImageElement>('.note-preview-image img')!;
    image.dispatchEvent(new Event('error'));
    await nextTick();
    expect(image.getAttribute('src')).not.toBe(originalImageUrl);
    expect(host.querySelector('.note-preview-media')).not.toBeNull();

    image.dispatchEvent(new Event('error'));
    await nextTick();
    expect(host.querySelector('.note-preview-media')).not.toBeNull();
    expect(host.querySelector('.note-preview-media img')).toBeNull();
  });
});

vi.mock('@/api/imagePreview',()=>({resolveImagePreviews:vi.fn(async(items)=>items.map(item=>({...item,status:'ready',url:'/fixture-small.webp',expiresAt:Date.now()+600000})))}));
