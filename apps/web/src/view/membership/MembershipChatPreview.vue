<template>
  <div class="chat-preview" role="img" :aria-label="t('membership.chatPreview')">
    <div>
      <slot name="peer" />
      <p class="bubble">{{ t('membership.chatIncoming') }}</p>
    </div>
    <div class="is-own">
      <p class="bubble" :class="chatBubbleClass(bubbleId)">{{ t('membership.chatOutgoing') }}</p>
      <slot name="own" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import type { ChatBubbleId } from '@lightnote/shared';
  import { chatBubbleClass } from '@/components/communityChat/chatBubbleStyle';

  defineProps<{ bubbleId: ChatBubbleId }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import '@/components/communityChat/memberChatBubble.less';

  // 气泡放在和聊天室一样的浅底上，会员气泡才显得出来。
  .chat-preview {
    display: grid;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    border-radius: var(--ui-space-14, 14px);
    background: var(--surface-panel-bg);

    > div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-width: 0;
    }
    .is-own {
      justify-content: flex-end;
    }
  }
  .bubble {
    box-sizing: border-box;
    min-width: 0;
    margin: 0;
    padding: var(--ui-space-9, 9px) var(--ui-space-13, 13px);
    border: 1px solid var(--surface-border-color);
    border-radius: 4px 14px 14px;
    background: var(--card-background);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .is-own .bubble {
    border-color: var(--primary-color);
    border-radius: 14px 4px 14px 14px;
    background: var(--primary-color);
    color: #fff;
  }
  // 手机上气泡右侧留给图案，两边收窄才放得下一行字。
  @media (max-width: 767px) {
    .chat-preview {
      padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);

      > div {
        gap: var(--ui-space-6, 6px);
      }
    }
  }
  .is-own .bubble:is(.is-member-bubble, .is-summit-bubble) {
    .member-chat-bubble();
  }
</style>
