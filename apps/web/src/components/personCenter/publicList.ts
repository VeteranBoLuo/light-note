import { getCurrentInstance, type App } from 'vue';

/** 仅用于与身份无关的公开目录。在同一个应用内合并并发读取，短时间返回时直接使用成功结果。 */
export function createPublicListReader<T>(fetchList: () => Promise<T[]>) {
  const readers = new WeakMap<App, ReturnType<typeof createReader>>();

  function createReader() {
    let snapshot: { items: T[]; received: number } | undefined;
    let pending: Promise<T[]> | undefined;
    const recent = (age: number) => snapshot && Date.now() - snapshot.received < age ? snapshot.items : undefined;
    const peek = () => recent(30_000);
    // 超过 30 秒仍照常请求。两分钟内的公开目录只用来填充等待中的页面。
    const preview = () => recent(120_000);

    function load() {
      const cached = peek();
      if (cached) return Promise.resolve(cached);
      pending ??= fetchList().then((items) => {
        snapshot = { items, received: Date.now() };
        return items;
      }).finally(() => { pending = undefined; });
      return pending;
    }

    return { peek, preview, load };
  }

  return function usePublicList() {
    const app = getCurrentInstance()!.appContext.app;
    const reader = readers.get(app) ?? createReader();
    readers.set(app, reader);
    return reader;
  };
}
