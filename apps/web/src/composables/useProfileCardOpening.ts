import { getCurrentScope, onScopeDispose, ref } from 'vue';

export function useProfileCardOpening() {
  const visible = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;

  function cancelPending() {
    generation++;
    clearTimeout(timer);
    timer = undefined;
  }

  function close() {
    cancelPending();
    visible.value = false;
  }

  // 已有资料直接展示。慢请求只展开一次，关闭后迟到的响应不能重新打开名片。
  function open(pending?: Promise<unknown>) {
    cancelPending();
    if (!pending || visible.value) {
      void pending?.catch(() => undefined);
      visible.value = true;
      return;
    }
    const current = generation;
    function reveal() {
      if (current !== generation) return;
      cancelPending();
      visible.value = true;
    }
    timer = setTimeout(reveal, 150);
    void pending.then(reveal, reveal);
  }

  if (getCurrentScope()) onScopeDispose(cancelPending);
  return { visible, open, close };
}
