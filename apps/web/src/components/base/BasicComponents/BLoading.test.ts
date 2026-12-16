import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import BLoading from './BLoading.vue';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mountLoading(initialLoading: boolean) {
  const host = document.createElement('div');
  document.body.append(host);
  const loading = ref(initialLoading);
  const app = createApp({
    setup() {
      return () => h(BLoading, { loading: loading.value, bar: true, title: 'Loading page' });
    },
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, loading };
}

describe('BLoading bar', () => {
  it('提供不会阻塞页面操作的全局进度反馈', () => {
    const { host } = mountLoading(true);
    const bar = host.querySelector<HTMLElement>('.b-loading-bar');

    expect(bar?.getAttribute('role')).toBe('progressbar');
    expect(bar?.getAttribute('aria-label')).toBe('Loading page');
    expect(bar?.getAttribute('aria-valuetext')).toBe('Loading page');
    expect(bar?.style.display).not.toBe('none');
  });

  it('导航完成后隐藏进度条', async () => {
    const { host, loading } = mountLoading(true);
    loading.value = false;
    await nextTick();

    expect(host.querySelector<HTMLElement>('.b-loading-bar')?.style.display).toBe('none');
  });
});

describe('BLoading shared data feedback', () => {
  it('延迟提示不延迟忙碌语义，快请求不闪，慢请求完成立即恢复', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    const busy = ref(true);
    const app = createApp({
      render: () => h(BLoading, { delayed: true, loading: busy.value, title: '加载资料' }, () => '内容'),
    });
    app.use(createI18n({ legacy: false, locale: 'zh', messages: { zh: { common: { stillLoading: '请继续等待', loading: '加载中' } } } }));
    app.mount(host);
    const status = () => host.querySelector('[role="status"]');
    try {
      expect(host.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
      await vi.advanceTimersByTimeAsync(120);
      busy.value = false;
      await nextTick();
      busy.value = true;
      await nextTick();
      await vi.advanceTimersByTimeAsync(199);
      expect(status()).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(status()?.textContent).toContain('加载资料');
      await vi.advanceTimersByTimeAsync(2800);
      expect(status()?.textContent).toContain('请继续等待');
      busy.value = false;
      await nextTick();
      expect(status()).toBeNull();
    } finally {
      app.unmount();
      vi.useRealTimers();
    }
  });

  it('自定义插画指示器沿用加载状态与无障碍语义，不额外显示通用圆点', () => {
    const host = document.createElement('div');
    const app = createApp({ render: () => h(BLoading, { loading: true, inline: true, title: '唤醒庄园' }, {
      indicator: () => h('img', { src: '/manor-crest.svg', alt: '' }),
    }) });
    app.mount(host);
    cleanup = () => app.unmount();
    expect(host.querySelector('[role="status"]')?.textContent).toBe('唤醒庄园');
    expect(host.querySelector('.b-loading-inline__indicator')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.b-loading-inline__indicator img')).not.toBeNull();
    expect(host.querySelector('.b-loading-inline__indicator i')).toBeNull();
  });
  it('hides an idle standalone layer and restores it only while loading', async () => {
    const host = document.createElement('div');
    const loading = ref(false);
    const app = createApp({
      render: () => h(BLoading, { loading: loading.value, class: 'both-center' }),
    });
    app.mount(host);
    cleanup = () => app.unmount();
    const layer = host.querySelector<HTMLElement>('.loader-container')!;
    expect(layer.style.display).toBe('none');
    loading.value = true;
    await nextTick();
    expect(layer.style.display).not.toBe('none');
    expect(layer.querySelector('[role="status"]')).not.toBeNull();
    loading.value = false;
    await nextTick();
    expect(layer.style.display).toBe('none');
    expect(layer.querySelector('[role="status"]')).toBeNull();
  });

  it('shows a standalone status and preserves mounted content across loading changes', async () => {
    const host = document.createElement('div');
    const loading = ref(true);
    const app = createApp({
      render: () =>
        h(
          BLoading,
          { loading: loading.value, title: '正在加载' },
          {
            default: () => h('input', { value: '保留内容' }),
          },
        ),
    });
    app.mount(host);
    cleanup = () => app.unmount();
    const input = host.querySelector('input');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('正在加载');
    expect(host.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
    loading.value = false;
    await nextTick();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('input')).toBe(input);
    expect(host.querySelector<HTMLElement>('.loader-container')?.style.display).not.toBe('none');
    expect(input?.value).toBe('保留内容');
  });

  it('renders the same three-dot indicator in inline and standalone modes', () => {
    const host = document.createElement('div');
    const app = createApp({
      render: () => h('div', [h(BLoading, { loading: true }), h(BLoading, { loading: true, inline: true })]),
    });
    app.mount(host);
    cleanup = () => app.unmount();
    expect(host.querySelectorAll('[role="status"]')).toHaveLength(2);
    expect(host.querySelectorAll('.b-loading-inline__indicator')).toHaveLength(2);
    expect(host.querySelectorAll('.b-loading-inline__indicator i')).toHaveLength(6);
    expect(host.querySelector('.loader-container')?.classList.contains('is-standalone')).toBe(true);
  });
});

it('居中加载提供本地化默认说明，行内提示移除重复省略号', async () => {
  const host = document.createElement('div');
  const i18n = createI18n({
    legacy: false,
    locale: 'zh',
    messages: { zh: { common: { loading: '正在加载…' } }, en: { common: { loading: 'Loading...' } } },
  });
  const app = createApp({
    render: () =>
      h('div', [h(BLoading, { loading: true }), h(BLoading, { loading: true, inline: true, title: '加载更多...' })]),
  });
  app.use(i18n);
  app.mount(host);
  cleanup = () => app.unmount();
  expect(host.querySelector('.b-loading-overlay')?.textContent?.trim()).toBe('正在加载');
  expect(host.querySelector('.b-loading-inline__title')?.textContent?.trim()).toBe('正在加载');
  expect(host.querySelector('.b-loading-inline .b-loading-inline__title')?.textContent).toBe('加载更多');
  i18n.global.locale.value = 'en';
  await nextTick();
  expect(host.querySelector('.b-loading-overlay')?.textContent?.trim()).toBe('Loading');
});
