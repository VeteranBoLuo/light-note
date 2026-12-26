import { onBeforeUnmount, ref, type Ref } from 'vue';
import {
  closeCurrentMobileOverlayThen,
  registerMobileOverlayHistory,
  releaseMobileOverlayHistory,
  requestMobileOverlayHistoryClose,
  type MobileOverlayHistoryHandle,
} from '@/utils/mobileOverlayHistory';

/** 全屏弹窗里的下一级页面。手机按返回时先回到上一级，不会直接关掉整个弹窗。 */
export function useMobileLayer(isMobile: Readonly<Ref<boolean>>) {
  const active = ref(false);
  let handle: MobileOverlayHistoryHandle | null = null;

  function enter() {
    if (active.value) return;
    active.value = true;
    if (isMobile.value)
      handle = registerMobileOverlayHistory(() => {
        handle = null;
        active.value = false;
      });
  }
  function release() {
    if (handle) releaseMobileOverlayHistory(handle);
    handle = null;
    active.value = false;
  }
  function leave() {
    if (!requestMobileOverlayHistoryClose(handle)) release();
  }
  /** 后面还要跳转页面或关闭外层时用，等这一级的返回占位真正退出。 */
  async function exit() {
    if (handle) await closeCurrentMobileOverlayThen(release, () => undefined);
    else active.value = false;
  }
  onBeforeUnmount(release);
  return { active, enter, leave, exit };
}
