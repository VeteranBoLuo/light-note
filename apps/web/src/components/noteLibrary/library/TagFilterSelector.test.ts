import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import TagFilterSelector from './TagFilterSelector.vue';

vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: true }) }));

let cleanup: () => void;
afterEach(() => cleanup?.());

async function mountFilter(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/noteLibrary', component: TagFilterSelector }],
  });
  await router.push({ path: '/noteLibrary', query });
  const app = createApp(TagFilterSelector, { compact: true, allTags: [{ id: 'work', name: '工作' }] });
  app.use(router);
  app.use(createI18n({
    legacy: false,
    locale: 'zh',
    missingWarn: false,
    messages: { zh: { note: { tagsTab: '标签', allNote: '全部笔记' }, inbox: { pendingBadge: '待整理' } } },
  }));
  app.directive('click-log', () => {});
  const host = document.createElement('div');
  document.body.append(host);
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { trigger: host.querySelector('button')!, router };
}

describe('笔记库移动端标签筛选', () => {
  it('图标入口保留可访问名称，选择标签后收起并显示筛选状态', async () => {
    const { trigger, router } = await mountFilter();
    expect(trigger.textContent?.trim()).toBe('');
    expect(trigger.getAttribute('aria-label')).toContain('全部笔记');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const item = document.querySelector('.filter-item .tag-prefix')!.closest('button')!;
    expect(item.textContent).toContain('工作');
    item.click();
    await vi.waitFor(() => expect(router.currentRoute.value.query.tag).toBe('work'));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-label')).toContain('工作');
    expect(trigger.classList.contains('active')).toBe(true);
  });

  it('待整理仍有文字提示，清空筛选保留目录范围', async () => {
    const { trigger, router } = await mountFilter({ tag: 'work', pending: '1', parent: 'docs' });
    expect(trigger.textContent?.trim()).toBe('待整理');
    expect(trigger.getAttribute('aria-label')).toContain('工作');
    trigger.click();
    await nextTick();
    document.querySelector<HTMLButtonElement>('.clear-action--mobile')!.click();
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ parent: 'docs' }));
    expect(trigger.textContent?.trim()).toBe('');
    expect(trigger.classList.contains('active')).toBe(false);
  });
});
