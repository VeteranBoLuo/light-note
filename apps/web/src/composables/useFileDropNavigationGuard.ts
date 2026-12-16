import { toValue, watchEffect, type MaybeRefOrGetter } from 'vue';

let activeGuards = 0;

// 在冒泡末尾处理未被接收的文件，保留上传区、文件夹和编辑器自己的拖放行为。
function preventFileNavigation(event: DragEvent) {
  if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  if (event.type === 'dragover') event.dataTransfer.dropEffect = 'none';
}

/** 云空间与快速添加可能同时打开，只在最后一处关闭或卸载时移除监听。 */
export function useFileDropNavigationGuard(enabled: MaybeRefOrGetter<boolean | undefined> = true) {
  watchEffect((onCleanup) => {
    if (typeof window === 'undefined' || !toValue(enabled)) return;
    activeGuards++;
    if (activeGuards === 1) {
      window.addEventListener('dragover', preventFileNavigation);
      window.addEventListener('drop', preventFileNavigation);
    }
    onCleanup(() => {
      activeGuards--;
      if (activeGuards > 0) return;
      window.removeEventListener('dragover', preventFileNavigation);
      window.removeEventListener('drop', preventFileNavigation);
    });
  });
}
