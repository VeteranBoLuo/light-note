import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import BTable from './BTable/BTable.vue';
import BVirtualList from './BVirtualList.vue';

const cleanups: Array<() => void> = [];

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

function mount(
  component: Parameters<typeof h>[0],
  props: Record<string, unknown>,
  slots?: Record<string, () => unknown>,
) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () => h(component, props, slots);
    },
  });
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanups.push(() => {
    app.unmount();
    host.remove();
  });
  return host;
}

describe('virtual list scroll layout', () => {
  it('synchronizes horizontal scrolling in both directions without changing the vertical position', async () => {
    const host = mount(BTable, {
      data: [{ id: 1, name: 'one' }],
      columns: [{ title: 'Name', key: 'name', width: '180px' }],
    });
    await nextTick();
    const body = host.querySelector<HTMLElement>('.table-body')!;
    const header = host.querySelector<HTMLElement>('.table-header-viewport')!;
    body.scrollTop = 80;
    body.scrollLeft = 160;
    body.dispatchEvent(new Event('scroll'));
    expect(header.scrollLeft).toBe(160);
    header.scrollLeft = 320;
    header.dispatchEvent(new Event('scroll'));
    expect(body.scrollLeft).toBe(320);
    expect(body.scrollTop).toBe(80);
  });
  it('keeps BTable offsets inside a fixed-height content sizer instead of growing the scroller padding', async () => {
    const data = Array.from({ length: 1_000 }, (_, id) => ({ id, name: `row-${id}` }));
    const host = mount(BTable, {
      data,
      columns: [{ title: 'Name', key: 'name', ellipsis: false }],
      fill: true,
      virtual: true,
      rowHeight: 40,
      overscan: 2,
    });
    await nextTick();

    const scroller = host.querySelector<HTMLElement>('.table-body')!;
    const sizer = host.querySelector<HTMLElement>('.table-row-sizer')!;
    const window = host.querySelector<HTMLElement>('.table-row-window')!;

    expect(scroller.style.paddingTop).toBe('');
    expect(scroller.style.paddingBottom).toBe('');
    expect(sizer.style.height).toBe('47992px');
    expect(host.querySelectorAll('.table-row')).toHaveLength(4);

    scroller.scrollTop = 960;
    scroller.dispatchEvent(new Event('scroll'));
    await nextTick();

    expect(window.style.transform).toBe('translateY(864px)');
    expect(sizer.style.height).toBe('47992px');
    expect(host.textContent).toContain('row-18');
  });

  it('keeps BVirtualList total height on an inner sizer while loaded items grow', async () => {
    const items = ref(Array.from({ length: 50 }, (_, id) => ({ id })));
    const host = mount(
      BVirtualList,
      {
        get items() {
          return items.value;
        },
        itemHeight: 72,
        gap: 8,
        overscan: 2,
      },
      { default: ({ item }: any) => `item-${item.id}` } as any,
    );
    await nextTick();

    const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
    const sizer = host.querySelector<HTMLElement>('.b-virtual-list__sizer')!;
    const window = host.querySelector<HTMLElement>('.b-virtual-list__window')!;

    expect(scroller.style.paddingTop).toBe('');
    expect(scroller.style.paddingBottom).toBe('');
    expect(sizer.style.height).toBe('3992px');

    scroller.scrollTop = 800;
    scroller.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(window.style.transform).toBe('translateY(640px)');

    items.value = Array.from({ length: 100 }, (_, id) => ({ id }));
    await nextTick();
    expect(sizer.style.height).toBe('7992px');
    expect(scroller.style.paddingBottom).toBe('');
  });

  it('reserves the known cursor total before later pages arrive', async () => {
    const items = ref(Array.from({ length: 20 }, (_, id) => ({ id })));
    const loadMore = vi.fn();
    const host = mount(
      BVirtualList,
      {
        get items() {
          return items.value;
        },
        totalCount: 100,
        itemHeight: 40,
        gap: 0,
        overscan: 2,
        hasMore: true,
        onLoadMore: loadMore,
      },
      { default: ({ item }: any) => `item-${item.id}` } as any,
    );
    await nextTick();

    const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
    const sizer = host.querySelector<HTMLElement>('.b-virtual-list__sizer')!;
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
    expect(sizer.style.height).toBe('4000px');

    scroller.scrollTop = 720;
    scroller.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(loadMore).toHaveBeenCalled();

    items.value = Array.from({ length: 40 }, (_, id) => ({ id }));
    await nextTick();
    expect(sizer.style.height).toBe('4000px');
  });

  it('asks for the next BTable cursor page automatically when loaded rows do not fill the viewport', async () => {
    const loadMore = vi.fn();
    mount(BTable, {
      data: [{ id: 1, name: 'row-1' }],
      columns: [{ title: 'Name', key: 'name', ellipsis: false }],
      fill: true,
      virtual: true,
      rowHeight: 40,
      hasMore: true,
      onLoadMore: loadMore,
    });

    await nextTick();
    await nextTick();

    expect(loadMore).toHaveBeenCalled();
  });

  it('can reveal a keyboard-active row without mounting the full list', async () => {
    const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
    const items = Array.from({ length: 100 }, (_, id) => ({ id }));
    const Wrapper = {
      setup() {
        return () =>
          h(
            BVirtualList,
            {
              ref: listRef,
              items,
              itemHeight: 40,
              overscan: 2,
            },
            { default: ({ item }: any) => `item-${item.id}` },
          );
      },
    };
    const host = mount(Wrapper, {});
    await nextTick();

    const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
    scroller.scrollTop = 0;

    listRef.value?.scrollToIndex(10);
    await nextTick();

    expect(scroller.scrollTop).toBe(320);
    expect(host.textContent).toContain('item-8');
    expect(host.querySelectorAll('.b-virtual-list__item').length).toBeLessThan(100);
  });

  it('captures a semantic row anchor and restores the same row after reorder', async () => {
    const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
    const items = ref([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const positions: Array<{ top: number; viewportHeight: number }> = [];
    const Wrapper = {
      setup() {
        return () =>
          h(
            BVirtualList,
            {
              ref: listRef,
              items: items.value,
              itemHeight: 40,
              overscan: 2,
              onScrollPosition: (position: { top: number; viewportHeight: number }) => positions.push(position),
            },
            { default: ({ item }: any) => `item-${item.id}` },
          );
      },
    };
    const host = mount(Wrapper, {});
    await nextTick();

    const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
    scroller.scrollTop = 85;
    scroller.dispatchEvent(new Event('scroll'));
    const anchor = listRef.value?.captureScrollAnchor();
    expect(anchor).toEqual({ key: 'c', index: 2, offset: 5 });

    items.value = [{ id: 'c' }, { id: 'a' }, { id: 'b' }];
    await nextTick();
    expect(listRef.value?.restoreScrollAnchor(anchor!)).toBe(true);
    expect(scroller.scrollTop).toBe(5);
    expect(positions.at(-1)).toEqual({ top: 5, viewportHeight: 120 });
  });

  it('can virtualize against the nearest page scroller without taking over the mouse wheel', async () => {
    const items = Array.from({ length: 100 }, (_, id) => ({ id }));
    const Wrapper = {
      setup() {
        return () =>
          h(
            'div',
            { class: 'page-scroller', style: 'height:120px;overflow-y:auto' },
            h(
              BVirtualList,
              {
                items,
                itemHeight: 40,
                overscan: 2,
                scrollMode: 'ancestor',
              },
              { default: ({ item }: any) => `item-${item.id}` },
            ),
          );
      },
    };
    const host = mount(Wrapper, {});
    await nextTick();

    const pageScroller = host.querySelector<HTMLElement>('.page-scroller')!;
    const list = host.querySelector<HTMLElement>('.b-virtual-list')!;
    Object.defineProperty(pageScroller, 'clientHeight', { configurable: true, value: 120 });
    Object.defineProperty(pageScroller, 'scrollHeight', { configurable: true, value: 4_000 });
    pageScroller.getBoundingClientRect = () =>
      ({ top: 0, right: 320, bottom: 120, left: 0, width: 320, height: 120, x: 0, y: 0, toJSON() {} }) as DOMRect;
    list.getBoundingClientRect = () =>
      ({
        top: -pageScroller.scrollTop,
        right: 320,
        bottom: 4_000 - pageScroller.scrollTop,
        left: 0,
        width: 320,
        height: 4_000,
        x: 0,
        y: -pageScroller.scrollTop,
        toJSON() {},
      }) as DOMRect;

    pageScroller.scrollTop = 800;
    pageScroller.dispatchEvent(new Event('scroll'));
    await nextTick();

    expect(list.classList.contains('is-ancestor-scroll')).toBe(true);
    expect(list.scrollTop).toBe(0);
    expect(host.textContent).toContain('item-18');
    expect(host.querySelectorAll('.b-virtual-list__item').length).toBeLessThan(100);
  });
});

describe('dynamic BVirtualList', () => {
  it('restores the visible header above an ancestor-scrolled list', async () => {
    const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
    const host = mount({
      setup: () => () => h('div', { class: 'page-scroller', style: 'overflow-y:auto' }, [
        h(BVirtualList, {
          ref: listRef,
          items: [{ id: 'first' }],
          dynamicHeight: true,
          scrollMode: 'ancestor',
        }),
      ]),
    }, {});
    await nextTick();

    const page = host.querySelector<HTMLElement>('.page-scroller')!;
    const list = host.querySelector<HTMLElement>('.b-virtual-list')!;
    list.getBoundingClientRect = () => new DOMRect(0, 150 - page.scrollTop, 320, 600);
    for (const top of [0, 24, 180]) {
      listRef.value!.restoreScrollAnchor({ key: 'first', index: 0, offset: top - 150 });
      expect(page.scrollTop).toBe(top);
    }
  });

  it('retains an active operation row, releases it afterwards, and unobserves recycled DOM', async () => {
    const original = globalThis.ResizeObserver;
    const observed = new Set<Element>();
    globalThis.ResizeObserver = class {
      observe(element: Element) {
        observed.add(element);
      }
      unobserve(element: Element) {
        observed.delete(element);
      }
      disconnect() {
        observed.clear();
      }
    } as any;
    try {
      const retained = ref([0]);
      const items = Array.from({ length: 5000 }, (_, id) => ({ id }));
      const host = mount(
        {
          setup: () => () =>
            h(
              BVirtualList,
              {
                items,
                dynamicHeight: true,
                itemHeight: 40,
                overscan: 2,
                retainedKeys: retained.value,
              },
              { default: ({ item }: any) => `row-${item.id}` },
            ),
        },
        {},
      );
      await nextTick();
      const first = host.querySelector('[data-virtual-index="0"]');
      const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
      for (const top of [1000, 10000, 50000]) {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event('scroll'));
        await nextTick();
        expect(host.querySelector('[data-virtual-index="0"]')).toBe(first);
        expect(observed.size).toBeLessThan(15);
        expect([...observed].every((element) => element.isConnected)).toBe(true);
      }
      retained.value = [];
      await nextTick();
      expect(host.querySelector('[data-virtual-index="0"]')).toBeNull();
      expect(observed.has(first!)).toBe(false);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it.each(['self', 'ancestor'] as const)(
    'keeps the top at the top and preserves a reading row after prepending (%s)',
    async (scrollMode) => {
      const items = ref(Array.from({ length: 100 }, (_, id) => ({ id })));
      const host = mount(
        {
          setup: () => () =>
            h('main', { style: 'height:120px;overflow-y:auto' }, [
              h(BVirtualList, { items: items.value, dynamicHeight: true, itemHeight: 40, scrollMode }),
            ]),
        },
        {},
      );
      await nextTick();
      const list = host.querySelector<HTMLElement>('.b-virtual-list')!;
      const scroller = scrollMode === 'self' ? list : host.querySelector<HTMLElement>('main')!;
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
      Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 4000 });
      if (scrollMode === 'ancestor') {
        vi.spyOn(scroller, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 400, 120));
        vi.spyOn(list, 'getBoundingClientRect').mockImplementation(
          () => new DOMRect(0, -scroller.scrollTop, 400, 4000),
        );
      }
      scroller.dispatchEvent(new Event('scroll'));
      items.value = [{ id: -1 }, ...items.value];
      await nextTick();
      await nextTick();
      expect(scroller.scrollTop).toBe(0);

      // Read the actual viewport even if its scroll event has not arrived yet.
      scroller.scrollTop = 85;
      items.value = [{ id: -2 }, ...items.value];
      await nextTick();
      await nextTick();
      expect(scroller.scrollTop).toBe(125);

      items.value = [...items.value, { id: 100 }];
      await nextTick();
      await nextTick();
      expect(scroller.scrollTop).toBe(125);
    },
  );

  it('measures expanded rows without fixing their height and preserves the visible anchor', async () => {
    const original = globalThis.ResizeObserver;
    const callbacks: ResizeObserverCallback[] = [];
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;
    try {
      const host = mount(
        BVirtualList,
        { items: Array.from({ length: 1000 }, (_, id) => ({ id })), dynamicHeight: true, itemHeight: 40, overscan: 2 },
        { default: ({ item }: any) => `row-${item.id}` } as any,
      );
      await nextTick();
      const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 120 });
      scroller.scrollTop = 80;
      scroller.dispatchEvent(new Event('scroll'));
      await nextTick();
      const first = host.querySelector<HTMLElement>('[data-virtual-index="0"]')!;
      expect(first.style.height).toBe('');
      callbacks[0]([{ target: first, borderBoxSize: [{ blockSize: 140 }] }] as any, {} as any);
      await nextTick();
      await nextTick();
      expect(scroller.scrollTop).toBe(180);
      expect(host.querySelector<HTMLElement>('[data-virtual-index="1"]')!.style.top).toBe('140px');
      expect(host.querySelectorAll('.b-virtual-list__item').length).toBeLessThan(15);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
  it('preserves fractional row heights when only the container width changes', async () => {
    const original = globalThis.ResizeObserver;
    const callbacks: ResizeObserverCallback[] = [];
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;
    try {
      const host = mount(
        BVirtualList,
        {
          items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
          dynamicHeight: true,
          itemHeight: 160,
          gap: 12,
        },
        { default: () => 'row' } as any,
      );
      await nextTick();
      const rows = [...host.querySelectorAll<HTMLElement>('.b-virtual-list__item')];
      for (const row of rows) {
        Object.defineProperty(row, 'offsetHeight', { configurable: true, value: 242 });
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ height: 242.375 } as DOMRect);
      }
      callbacks[0](rows.map((target) => ({ target, borderBoxSize: [{ blockSize: 242.375 }] })) as any, {} as any);
      await nextTick();
      const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
      Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 599 });
      // Row heights did not change: the browser only notifies the container observer.
      callbacks[1]([{ target: scroller }] as any, {} as any);
      await nextTick();
      expect(rows[1].style.top).toBe('254.375px');
      expect(rows[2].style.top).toBe('508.75px');
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
  it('does not auto-load a paused group', async () => {
    const load = vi.fn();
    const paused = ref(true);
    const host = mount(
      {
        setup: () => () =>
          h(BVirtualList, {
            items: [{ id: 'tail' }],
            dynamicHeight: true,
            hasMore: true,
            paused: paused.value,
            onLoadMore: load,
          }),
      },
      {},
    );
    await nextTick();
    expect(load).not.toHaveBeenCalled();
    paused.value = false;
    await nextTick();
    await nextTick();
    expect(load).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('.b-virtual-list__item').length).toBe(1);
  });
  it('keeps a focused row mounted outside the window without rendering all intervening rows', async () => {
    const host = mount(
      BVirtualList,
      { items: Array.from({ length: 1000 }, (_, id) => ({ id })), dynamicHeight: true, itemHeight: 40, overscan: 2 },
      { default: ({ item }: any) => h('button', `row-${item.id}`) } as any,
    );
    await nextTick();
    const scroller = host.querySelector<HTMLElement>('.b-virtual-list')!;
    const button = host.querySelector<HTMLButtonElement>('button')!;
    button.focus();
    scroller.scrollTop = 10000;
    scroller.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(document.activeElement).toBe(button);
    expect(host.querySelectorAll('.b-virtual-list__item').length).toBeLessThan(15);
  });
});
