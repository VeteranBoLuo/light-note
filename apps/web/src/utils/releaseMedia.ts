// Only verified releases provide this map. Local dev, older pages and rollback keep first-party paths.
const origin = 'https://light-note-static-cn.obs.cn-south-1.myhuaweicloud.com';
let lastData: string | undefined;
let paths: Record<string, string> = {};

export function releaseMediaUrl(path: string) {
  const data = document.getElementById('lightnote-media')?.textContent;
  if (!data) return path;
  try {
    if (data !== lastData) {
      paths = JSON.parse(data);
      lastData = data;
    }
    const key = paths?.[path];
    if (typeof key === 'string' && /^screenshots\/v1\/[\w-]{43}\.webp$/.test(key)) return origin + '/' + key;
  } catch {
    /* Invalid manifest: stay on the original host. */
  }
  return path;
}
