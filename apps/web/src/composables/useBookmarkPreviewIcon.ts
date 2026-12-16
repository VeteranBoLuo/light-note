import { computed, ref, watch, type Ref } from 'vue';
import { SITE_ORIGIN } from '@/utils/seoMeta';

type BookmarkSite = { url: string; iconUrl?: string };

function siteHost(url: string) {
  try {
    const { protocol, host, username, password } = new URL(url);
    return /^https?:$/.test(protocol) && !username && !password ? host : '';
  } catch {
    return '';
  }
}

// 只有接管当前页面的浏览器 Worker 能生成预览路径，旧版或不可用时保留首字母。
function requestIcon(site: string, temporary: Ref<string>) {
  const container = navigator.serviceWorker;
  if (!container) return;
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => {
    if (typeof data === 'string' && data.startsWith('/__light-note-sw/bookmark-icon/')) temporary.value = data;
  };
  const send = () => {
    try {
      container.controller?.postMessage({ type: 'bookmark.previewIcon', host: site }, [port2]);
    } catch {
      port1.close();
    }
  };
  if (container.controller) send();
  else container.addEventListener('controllerchange', send, { once: true });
  return () => {
    container.removeEventListener('controllerchange', send);
    port1.onmessage = null;
    port1.postMessage('cancel');
    port1.close();
  };
}

/** 仅供可见的编辑器预览使用，临时地址不进入书签表单、草稿或图标缓存。 */
export function useBookmarkPreviewIcon(
  url: Ref<string>,
  savedIcon: Ref<string | undefined>,
  bookmarks: () => BookmarkSite[],
) {
  const host = computed(() => url.value && !savedIcon.value ? siteHost(url.value) : '');
  const temporary = ref('');
  watch(host, (site, _, onCleanup) => {
    temporary.value = '';
    if (!site) return;
    let cancel: (() => void) | undefined;
    const debounce = setTimeout(() => {
      if (site === new URL(SITE_ORIGIN).host || site === window.location.host) {
        temporary.value = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href || '/favicon.svg';
        return;
      }
      const known = bookmarks().find(item => item.iconUrl?.startsWith('/uploads/bookmark-icon-') && siteHost(item.url) === site);
      if (known?.iconUrl) {
        temporary.value = known.iconUrl;
        return;
      }
      cancel = requestIcon(site, temporary);
    }, 500);
    onCleanup(() => {
      clearTimeout(debounce);
      cancel?.();
    });
  }, { immediate: true });
  return computed(() => savedIcon.value || temporary.value);
}
