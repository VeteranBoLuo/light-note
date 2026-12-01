import type { InjectionKey, Ref } from 'vue';

export const mobileChatKeyboardMotionKey: InjectionKey<{
  settling: Readonly<Ref<boolean>>;
  offset: Readonly<Ref<number>>;
}> = Symbol('mobileChatKeyboardMotion');

export const MOBILE_CHAT_KEYBOARD_MOTION_MS = 150;
