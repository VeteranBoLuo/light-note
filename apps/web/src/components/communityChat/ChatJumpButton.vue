<template>
  <BButton
    class="community-message-list__new"
    :class="{ 'community-message-list__new--unread': unreadCount > 0 }"
    :aria-label="unreadCount > 0 ? t('communityChat.newMessages', { count: unreadCount }) : label"
  >
    <SvgIcon :src="latest && !unreadCount ? icon.noteTree.chevron : icon.ai.scrollDown" size="15" aria-hidden="true" />
    <span>{{ label }}</span>
  </BButton>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ latest: boolean; unreadCount: number }>();
  const { t } = useI18n();
  const label = computed(() => props.unreadCount > 0
    ? t('communityChat.newMessages', { count: props.unreadCount > 99 ? '99+' : props.unreadCount })
    : t(props.latest ? 'communityChat.backToLatest' : 'communityChat.backToBottom'));
</script>

<style scoped>
  .community-message-list__new {
    position: absolute;
    left: calc(50% - var(--chat-jump-offset, 0px));
    bottom: var(--ui-space-12, 12px);
    z-index: 1;
    min-height: var(--ui-layout-36, 36px);
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    transform: translateX(-50%);
    border: 1px solid var(--primary-color) !important;
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--card-background) !important;
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
    white-space: nowrap;
  }

  .community-message-list__new--unread {
    color: var(--primary-contrast-color, #fff);
    background: var(--primary-color) !important;
    box-shadow: 0 8px 20px rgb(0 0 0 / 12%);
  }
</style>
