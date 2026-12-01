<template>
  <span v-if="postTitle === null">{{ t('communityChat.postLinkUnavailable') }}</span>
  <a
    v-else
    class="chat-message-link"
    :class="{ 'chat-message-link--entry': entryLabel, 'chat-message-link--post': postTitle }"
    :href="href"
    target="_blank"
    rel="noopener noreferrer nofollow ugc"
    @click="open"
  >
    <template v-if="entryLabel">
      <span class="chat-message-link__mark" aria-hidden="true">
        <SvgIcon :src="isFeedback ? feedback.icon : icon.navigation.portal" size="16" />
      </span>
      <span class="chat-message-link__label">
        <span v-if="postTitle" class="chat-message-link__kind">{{ t('communityChat.postLinkLabel') }}</span>
        <span class="chat-message-link__title">{{ entryLabel }}</span>
      </span>
      <span v-if="postTitle" class="chat-message-link__arrow" aria-hidden="true">
        <SvgIcon :src="icon.arrow_right" size="14" />
      </span>
    </template>
    <template v-else>{{ href }}</template>
  </a>
</template>

<script setup lang="ts">
  import { computed, inject } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import icon from '@/config/icon';
  import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { chatMessageLinkAppPath, chatMessageLinkNavigatorKey, chatMessageMatchesPage } from './chatMessageLinks';

  const props = defineProps<{ href: string; postTitle?: string | null }>();
  const { t } = useI18n();
  const router = useRouter();
  const navigate = inject(chatMessageLinkNavigatorKey, (path: string) => void router.push(path));
  const feedback = PERSON_CENTER_ENTRIES.feedback;
  const isFeedback = computed(() => chatMessageMatchesPage(props.href, feedback.path));
  const entryLabel = computed(() => props.postTitle || (isFeedback.value ? t(feedback.labelKey) : ''));

  // 站内页面在应用内跳转；站外链接、文件地址和修饰键点击交给浏览器新开页面。
  function open(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const path = chatMessageLinkAppPath(props.href);
    if (!path || router.resolve(path).name === 'not-found') return;
    event.preventDefault();
    navigate(path);
  }
</script>

<style scoped lang="less">
  .chat-message-link {
    color: var(--workspace-purple-text);
    text-decoration: underline;
    text-underline-offset: 0.15em;
    overflow-wrap: anywhere;
  }

  .chat-message-link--entry {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-height: var(--ui-control-44, 44px);
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    border: 1px solid var(--chat-link-border, var(--workspace-border));
    border-radius: var(--ui-space-8, 8px);
    background: var(--chat-link-surface, var(--workspace-purple-selected));
    color: var(--chat-link-text, var(--workspace-purple-text));
    font-weight: 600;
    line-height: 1.35;
    text-decoration: none;
    vertical-align: middle;
    white-space: normal;

    &:active {
      border-color: currentColor;
      background: var(--chat-link-active-surface, var(--workspace-hover));
    }

    &:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
  }

  .chat-message-link__mark {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: var(--ui-space-6, 6px);
    color: var(--chat-link-icon, var(--workspace-purple-text));
    background: var(--chat-link-icon-surface, var(--workspace-content));
  }

  .chat-message-link__label {
    display: grid;
    min-width: 0;
  }

  .chat-message-link__kind {
    color: var(--chat-link-kind, var(--workspace-muted));
    font-size: var(--ui-font-11, 11px);
    font-weight: 500;
  }

  .chat-message-link__arrow {
    display: none;
    flex: none;
  }

  :global([data-theme='night'] .chat-message-link--entry) {
    --chat-link-surface: var(--surface-page-bg);
    --chat-link-text: var(--workspace-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .chat-message-link--entry:hover {
      border-color: var(--chat-link-icon, var(--workspace-purple-text));
    }
  }
</style>
