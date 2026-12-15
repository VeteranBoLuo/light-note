import { afterEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, nextTick, onMounted } from 'vue';
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router';
import { getMainRouteViewKey, markNoteDraftPromoted } from './routeViewKey';

describe('getMainRouteViewKey', () => {
  afterEach(() => markNoteDraftPromoted(null));

  it('切换已有笔记沿用工作区 key', () => {
    const first = getMainRouteViewKey({ name: 'noteDetail', params: { id: 'note-a' } });
    const second = getMainRouteViewKey({ name: 'noteDetail', params: { id: 'note-b' } });

    expect(first).toBe('note-detail:existing');
    expect(second).toBe(first);
  });

  it('同一笔记保持稳定 key', () => {
    expect(getMainRouteViewKey({ name: 'noteDetail', params: { id: 'note-a' } })).toBe(
      getMainRouteViewKey({ name: 'noteDetail', params: { id: 'note-a' } }),
    );
  });

  it('新建草稿首次保存为真实 ID 时沿用同一 key', () => {
    const addKey = getMainRouteViewKey({ name: 'noteDetail', params: { id: 'add' } });
    markNoteDraftPromoted('note-created');

    expect(addKey).toBe('note-detail:add');
    expect(getMainRouteViewKey({ name: 'noteDetail', params: { id: 'note-created' } })).toBe(addKey);
    expect(getMainRouteViewKey({ name: 'noteDetail', params: { id: 'another-note' } })).not.toBe(addKey);
  });

  it('其他页面保持统一 key，查询参数变化不会误重建主内容', () => {
    expect(getMainRouteViewKey({ name: 'cloudSpace', params: { id: 'a' } })).toBe('main-route-view');
    expect(getMainRouteViewKey({ name: 'cloudSpace', params: { id: 'b' } })).toBe('main-route-view');
  });

  it('Vue Router 切换已有笔记时复用详情组件', async () => {
    let mountedCount = 0;
    const NoteDetailStub = defineComponent({
      setup() {
        const route = useRoute();
        onMounted(() => {
          mountedCount += 1;
        });
        return () => h('div', String(route.params.id || ''));
      },
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/noteLibrary/:id', name: 'noteDetail', component: NoteDetailStub }],
    });
    const AppStub = defineComponent({
      setup() {
        const route = useRoute();
        return () => h(RouterView, { key: getMainRouteViewKey(route) });
      },
    });

    await router.push('/noteLibrary/note-a');
    await router.isReady();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp(AppStub);
    app.use(router);
    app.mount(host);
    try {
      await nextTick();
      expect(host.textContent).toBe('note-a');
      expect(mountedCount).toBe(1);

      await router.push('/noteLibrary/note-b');
      await nextTick();
      expect(host.textContent).toBe('note-b');
      expect(mountedCount).toBe(1);
    } finally {
      app.unmount();
      host.remove();
    }
  });
});
