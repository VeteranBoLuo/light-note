import { inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, type InjectionKey, type ShallowRef } from 'vue';
import { useCommunityChatSocket, type UseCommunityChatSocketOptions } from './useCommunityChatSocket';

export const communityChatConnectionKey: InjectionKey<{
  socket: ReturnType<typeof useCommunityChatSocket>;
  workspace: ShallowRef<UseCommunityChatSocketOptions | undefined>;
}> = Symbol('communityChatConnection');

/** 同一应用内只切换事件接收方。独立挂载的聊天页仍可自行建立连接。 */
export function useCommunityChatWorkspaceSocket(options: UseCommunityChatSocketOptions) {
  const connection = inject(communityChatConnectionKey, null);
  if (!connection) return useCommunityChatSocket(options);

  const { socket, workspace } = connection;
  let paused = false;
  function activate() {
    workspace.value = options;
    if (!paused) return;
    paused = false;
    // KeepAlive 停活期间只有角标接收事件。若原连接仍在，恢复时也需要校准消息和置顶。
    void nextTick(() => {
      if (workspace.value === options && options.enabled.value && socket.status.value === 'connected') {
        void options.onSynchronized?.();
      }
    });
  }
  function release() {
    paused = true;
    if (workspace.value === options) workspace.value = undefined;
  }
  onMounted(activate);
  onActivated(activate);
  onDeactivated(release);
  onBeforeUnmount(release);
  return socket;
}
