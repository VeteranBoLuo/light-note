import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, ref } from 'vue';
import { useEscapeExit } from './useEscapeExit';

const active = ref(true),
  exit = vi.fn();
let app: ReturnType<typeof createApp>;
function mount() {
  document.body.innerHTML = '<div id="app"></div><button aria-expanded="true"></button><p></p>';
  app = createApp({
    setup() {
      useEscapeExit(() => active.value, exit);
      return () => h('div');
    },
  });
  app.mount('#app');
}
/** Mirrors the Android shell: a cancelled Escape means the back key was used up. */
const handled = (target: EventTarget) =>
  !target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
afterEach(() => {
  app.unmount();
  active.value = true;
  exit.mockClear();
});

it('退出模式时标记按键已处理，安卓返回键不会再多退一层', () => {
  mount();
  expect(handled(document.querySelector('p')!)).toBe(true);
  expect(exit).toHaveBeenCalledTimes(1);
});
it('不在模式中或有展开的菜单时不处理，交给原有返回', () => {
  mount();
  expect(handled(document.querySelector('button')!)).toBe(false);
  active.value = false;
  expect(handled(document)).toBe(false);
  expect(exit).not.toHaveBeenCalled();
});
