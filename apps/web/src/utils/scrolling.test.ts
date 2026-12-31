import { describe, expect, it, vi } from 'vitest';
import {
  findVerticalScrollContainer,
  scrollCenterIntoContainer,
  scrollIntoContainer,
  scrollNearestHorizontallyIntoContainer,
  scrollNearestIntoContainer,
  scrollRangeIntoContainer,
} from './scrolling';

describe('scrollIntoContainer', () => {
  it('默认平滑滚动，也允许聊天消息导航选择一次到位', () => {
    const container = document.createElement('div');
    const target = document.createElement('div');
    const scrollTo = vi.fn();
    Object.defineProperties(container, {
      scrollTop: { configurable: true, writable: true, value: 120 },
      scrollTo: { configurable: true, value: scrollTo },
    });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ top: 100 } as DOMRect);
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 300 } as DOMRect);

    scrollIntoContainer(container, target, 40);
    scrollIntoContainer(container, target, 40, 'auto');

    expect(scrollTo).toHaveBeenNthCalledWith(1, { top: 280, behavior: 'smooth' });
    expect(scrollTo).toHaveBeenNthCalledWith(2, { top: 280, behavior: 'auto' });
  });
});

describe('scrollCenterIntoContainer', () => {
  it('把目标中心对齐到容器中心，并限制在合法滚动范围内', () => {
    const container = document.createElement('div');
    const target = document.createElement('div');
    const scrollTo = vi.fn();
    Object.defineProperties(container, {
      scrollTop: { configurable: true, writable: true, value: 100 },
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 300 },
      scrollTo: { configurable: true, value: scrollTo },
    });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 300 } as DOMRect);
    const targetRect = vi.spyOn(target, 'getBoundingClientRect');

    targetRect.mockReturnValue({ top: 400, height: 200 } as DOMRect);
    scrollCenterIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 350, behavior: 'auto' });

    targetRect.mockReturnValue({ top: 1200, height: 300 } as DOMRect);
    scrollCenterIntoContainer(container, target, 'smooth');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 700, behavior: 'smooth' });
  });
});

describe('scrollNearestIntoContainer', () => {
  it('目标不可见时只滚动指定容器到最近边缘，已经可见时不滚动', () => {
    const container = document.createElement('div');
    const target = document.createElement('div');
    const scrollTo = vi.fn();
    Object.defineProperties(container, {
      scrollTop: { configurable: true, writable: true, value: 100 },
      scrollTo: { configurable: true, value: scrollTo },
    });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 300 } as DOMRect);
    const targetRect = vi.spyOn(target, 'getBoundingClientRect');

    targetRect.mockReturnValue({ top: 260, bottom: 340 } as DOMRect);
    scrollNearestIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 140, behavior: 'auto' });

    targetRect.mockReturnValue({ top: 60, bottom: 90 } as DOMRect);
    scrollNearestIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 60, behavior: 'auto' });

    targetRect.mockReturnValue({ top: 120, bottom: 180 } as DOMRect);
    scrollNearestIntoContainer(container, target);
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });
});

describe('scrollRangeIntoContainer', () => {
  it.each([
    ['整段可见时不动', 160, 380, null],
    ['底部被遮住时只补足差额', 200, 420, 130],
    ['顶部被吸顶栏盖住时向上露出', 110, 300, 70],
    ['放不下时优先保住结尾', 120, 460, 170],
    ['向上露出时不把结尾推出可视区', 60, 370, 80],
  ])('%s', (_, start, end, top) => {
    const container = document.createElement('div');
    const [first, last] = [document.createElement('div'), document.createElement('div')];
    const scrollTo = vi.fn();
    Object.defineProperties(container, {
      scrollTop: { configurable: true, writable: true, value: 100 },
      scrollTo: { configurable: true, value: scrollTo },
    });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 400 } as DOMRect);
    vi.spyOn(first, 'getBoundingClientRect').mockReturnValue({ top: start } as DOMRect);
    vi.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: end } as DOMRect);

    scrollRangeIntoContainer(container, first, last, { top: 40, bottom: 10 });

    if (top === null) expect(scrollTo).not.toHaveBeenCalled();
    else expect(scrollTo).toHaveBeenCalledWith({ top, behavior: 'auto' });
  });
});

describe('scrollNearestHorizontallyIntoContainer', () => {
  it('左右露出被裁切的标签，限制滚动范围，且不改变纵向和外层滚动', () => {
    const outer = document.createElement('div');
    const container = document.createElement('div');
    const target = document.createElement('div');
    outer.append(container);
    container.append(target);
    const outerScrollTo = vi.fn();
    const scrollTo = vi.fn();
    Object.defineProperty(outer, 'scrollTo', { value: outerScrollTo });
    Object.defineProperties(container, {
      clientLeft: { value: 2 },
      clientWidth: { value: 200 },
      scrollWidth: { value: 600 },
      scrollLeft: { value: 50, writable: true },
      scrollTop: { value: 70 },
      scrollTo: { value: scrollTo },
    });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ left: 100 } as DOMRect);
    const targetRect = vi.spyOn(target, 'getBoundingClientRect');

    targetRect.mockReturnValue({ left: 240, right: 340 } as DOMRect);
    scrollNearestHorizontallyIntoContainer(container, target, 'smooth');
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 88, behavior: 'smooth' });

    targetRect.mockReturnValue({ left: 90, right: 160 } as DOMRect);
    scrollNearestHorizontallyIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 38, behavior: 'auto' });

    targetRect.mockReturnValue({ left: 120, right: 280 } as DOMRect);
    scrollNearestHorizontallyIntoContainer(container, target);
    expect(scrollTo).toHaveBeenCalledTimes(2);

    targetRect.mockReturnValue({ left: 700, right: 800 } as DOMRect);
    scrollNearestHorizontallyIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 400, behavior: 'auto' });
    targetRect.mockReturnValue({ left: -200, right: -100 } as DOMRect);
    scrollNearestHorizontallyIntoContainer(container, target);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'auto' });
    expect(container.scrollTop).toBe(70);
    expect(outerScrollTo).not.toHaveBeenCalled();
  });
});

describe('findVerticalScrollContainer', () => {
  function setScrollMetrics(element: HTMLElement, scrollHeight: number, clientHeight: number) {
    Object.defineProperties(element, {
      scrollHeight: { configurable: true, value: scrollHeight },
      clientHeight: { configurable: true, value: clientHeight },
    });
  }

  it('桌面端优先使用最近的实际滚动内容区', () => {
    const page = document.createElement('div');
    const table = document.createElement('div');
    const target = document.createElement('div');
    page.style.overflowY = 'hidden';
    table.style.overflowY = 'auto';
    setScrollMetrics(page, 900, 900);
    setScrollMetrics(table, 1600, 500);
    page.appendChild(table);
    table.appendChild(target);
    document.body.appendChild(page);

    expect(findVerticalScrollContainer(target, table)).toBe(table);
    page.remove();
  });

  it('移动端内容区展开后跳过它，选择真正滚动的页面外壳', () => {
    const page = document.createElement('div');
    const table = document.createElement('div');
    const target = document.createElement('div');
    page.style.overflowY = 'auto';
    table.style.overflowY = 'visible';
    setScrollMetrics(page, 4600, 840);
    setScrollMetrics(table, 4500, 4500);
    page.appendChild(table);
    table.appendChild(target);
    document.body.appendChild(page);

    expect(findVerticalScrollContainer(target, table)).toBe(page);
    page.remove();
  });
});
