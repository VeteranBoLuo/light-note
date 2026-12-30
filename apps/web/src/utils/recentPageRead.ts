// 足够从主导航走完一圈。只用于回访时的首帧，展示后仍立即校验。
export const RESOURCE_ENTRY_MAX_AGE_MS = 60_000;

/** 默认只共享同一范围的在途请求。指定有效期后，仅保留最近一个范围的成功结果，不落盘。 */
export function createRecentPageRead<T>(maxAgeMs = 0) {
  let snapshot: { key: string; value: T; expires: number } | undefined;
  let pending: { key: string; promise: Promise<T> } | undefined;

  function peek(key: string) {
    return snapshot?.key === key && Date.now() < snapshot.expires ? snapshot.value : undefined;
  }

  function read(key: string, fetch: () => Promise<T>, force = false) {
    if (!force && pending?.key === key) return pending.promise;
    if (force || snapshot?.key !== key) snapshot = undefined;
    const promise = fetch();
    pending = { key, promise };
    promise.then(
      (value) => {
        if (pending?.promise !== promise) return;
        pending = undefined;
        if (maxAgeMs > 0) snapshot = { key, value, expires: Date.now() + maxAgeMs };
      },
      () => {
        if (pending?.promise === promise) pending = undefined;
      },
    );
    return promise;
  }

  // 写入、删除后不能让仍在返回途中的旧读取重新填充快照。
  function clear() {
    snapshot = undefined;
    pending = undefined;
  }

  return { peek, read, clear };
}
