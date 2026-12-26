import { expect, it } from 'vitest';
import { acquireModalLayer, releaseModalLayer } from './modalLayer';

it('任一弹窗打开期间标记整页滚动的页面锁住背景，全部关闭后才解除', () => {
  const locked = () => document.documentElement.classList.contains('modal-layer-open');
  const first = Symbol('first');
  const second = Symbol('second');
  acquireModalLayer(first);
  acquireModalLayer(second);
  releaseModalLayer(first);
  expect(locked()).toBe(true);
  releaseModalLayer(second);
  expect(locked()).toBe(false);
});

it('锁住整页滚动时补上滚动条的宽度，内容不横移', () => {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: window.innerWidth - 15 });
  root.classList.add('document-scroll');
  const layer = Symbol('layer');
  acquireModalLayer(layer);
  expect(root.style.getPropertyValue('--document-scrollbar-width')).toBe('15px');
  releaseModalLayer(layer);
  root.classList.remove('document-scroll');
  Reflect.deleteProperty(root, 'clientWidth');
});
