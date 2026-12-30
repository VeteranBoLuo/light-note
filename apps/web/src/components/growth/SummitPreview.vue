<template>
  <span class="summit-preview is-summit-bubble">{{ t('growth.leaderboard.bubble') }}</span>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import '@/components/communityChat/memberChatBubble.less';
  .summit-preview.is-summit-bubble {
    display: inline-block;
    max-width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid;
    border-radius: 4px 14px 14px;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.6;
    .member-chat-bubble();
  }
</style>
