import { COMMUNITY_FEED_LIMITS } from '@lightnote/shared/community-feed';
import { apiBasePost } from '@/http/request';

export interface HtmlDraft {
  title: string;
  body: string;
  topic: string;
  pinned: boolean;
  file?: File;
  cover?: File;
  extracted: boolean;
  usePublishedCover: boolean;
  revision?: number;
}

// Keep the original files local until publication. A single IndexedDB write also
// avoids localStorage's small quota and mismatched metadata after a reload.
export async function htmlDraftStore(key: string, value?: HtmlDraft | null): Promise<HtmlDraft | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('lightnote-community-html', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drafts');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<HtmlDraft | undefined>((resolve, reject) => {
      const tx = db.transaction('drafts', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('drafts');
      const read = value === undefined ? store.get(key) : null;
      if (value === null) store.delete(key);
      else if (value) store.put(value, key);
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function cloudHtmlFile(id: string, owner: string, signal: AbortSignal) {
  const { data, status } = await apiBasePost('/api/file/getFileInfo', { id }, { silent: true, signal });
  if (
    status !== 200 ||
    !data?.fileUrl ||
    String(data.createBy ?? data.create_by) !== owner ||
    Number(data.fileSize ?? data.file_size ?? data.size) > COMMUNITY_FEED_LIMITS.htmlBytes
  )
    throw Error('htmlCloudError');
  const response = await fetch(data.fileUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok || Number(response.headers.get('content-length')) > COMMUNITY_FEED_LIMITS.htmlBytes)
    throw Error('htmlCloudError');
  return new File([await response.blob()], data.fileName ?? data.file_name, { type: 'text/html' });
}

export async function inspectHtmlFile(file: File) {
  if (!file.size || file.size > COMMUNITY_FEED_LIMITS.htmlBytes || !/^[^/\\\x00-\x1f]{1,249}\.html?$/i.test(file.name))
    throw Error('htmlInvalid');
  const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (!/<body[\s>]/i.test(source) || source.includes('\0')) throw Error('htmlInvalid');
  // An inert template neither runs the selected file nor follows external image URLs.
  const template = document.createElement('template');
  template.innerHTML = source;
  const root = template.content;
  if (
    root.querySelector(
      'base,form,iframe,object,embed,link,meta[http-equiv],script[src],[srcset],[src]:not([src^="data:" i]),[href]:not([href^="#"])',
    ) ||
    [...root.querySelectorAll('*')].some((el) => el.getAttributeNames().some((name) => name.startsWith('on')))
  )
    throw Error('htmlExternal');
  const name =
    root.querySelector('title')?.textContent?.trim() ||
    root.querySelector('h1')?.textContent?.trim() ||
    file.name.replace(/\.html?$/i, '');
  const title = Array.from(name).slice(0, COMMUNITY_FEED_LIMITS.title).join('');
  const banner =
    root.querySelector('img[data-cover],.cover img,img.cover,[data-cover] img') ||
    root.querySelector('img[src^="data:image/"]');
  const src = banner?.getAttribute('src') || '';
  const match = /^data:image\/(webp|jpeg|png);base64,/i.exec(src);
  if (!match) return { title };
  try {
    const bytes = Uint8Array.from(atob(src.slice(match[0].length)), (char) => char.charCodeAt(0));
    const cover = new File([bytes], 'cover.' + match[1], { type: 'image/' + match[1] });
    return { title, cover };
  } catch {
    return { title };
  }
}
