import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID, type ChatBubbleId } from '@lightnote/shared';

export function chatBubbleClass(id?: ChatBubbleId) {
  if (id === MEMBER_CHAT_BUBBLE_ID) return 'is-member-bubble';
  if (id === SUMMIT_CHAT_BUBBLE_ID) return 'is-summit-bubble';
  return '';
}
