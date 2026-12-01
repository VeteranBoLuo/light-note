import type { InjectionKey, Ref } from 'vue';

export const mobileChatKeyboardSettlingKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('mobileChatKeyboardSettling');

export const MOBILE_CHAT_KEYBOARD_SETTLE_DELAY_MS = 150;
