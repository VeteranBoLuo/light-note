<template>
  <component
    :is="post === null ? 'span' : 'a'"
    class="chat-message-link"
    :class="{
      'chat-message-link--entry': entryLabel,
      'chat-message-link--post': post !== undefined,
      'chat-message-link--html': isHtml,
    }"
    :href="post === null ? undefined : href"
    :target="post === null ? undefined : '_blank'"
    :rel="post === null ? undefined : 'noopener noreferrer nofollow ugc'"
    :aria-busy="post === 'pending' || undefined"
    :title="resolved?.title"
    @click="open"
  >
    <template v-if="entryLabel">
      <span class="chat-message-link__mark" aria-hidden="true">
        <SvgIcon :src="isFeedback ? feedback.icon : isHtml ? icon.resource.note : icon.navigation.portal" size="16" />
      </span>
      <span class="chat-message-link__label">
        <span v-if="post !== undefined" class="chat-message-link__kind">
          {{ isHtml ? t('communityChat.postLinkHtml') : t('communityChat.postLinkLabel') }}
        </span>
        <span class="chat-message-link__title">{{ entryLabel }}</span>
      </span>
      <span v-if="post" class="chat-message-link__arrow" aria-hidden="true">
        <SvgIcon :src="icon.arrow_right" size="14" />
      </span>
    </template>
    <template v-else>{{ href }}</template>
  </component>
</template>

<script setup lang="ts">
  import { computed, inject } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import icon from '@/config/icon';
  import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { chatMessageLinkAppPath, chatMessageLinkNavigatorKey, chatMessageMatchesPage, type ChatPostLink } from './chatMessageLinks';

  const props = defineProps<{ href: string; post?: ChatPostLink | 'pending' }>();
  const { t } = useI18n();
  const router = useRouter();
  const navigate = inject(chatMessageLinkNavigatorKey, (path: string) => void router.push(path));
  const feedback = PERSON_CENTER_ENTRIES.feedback;
  const isFeedback = computed(() => chatMessageMatchesPage(props.href, feedback.path));
  const resolved = computed(() => typeof props.post === 'object' ? props.post : null);
  const isHtml = computed(() => resolved.value?.isHtml);
  const entryLabel = computed(() => {
    if (props.post === undefined) return isFeedback.value ? t(feedback.labelKey) : '';
    if (props.post === null) return t('communityChat.postLinkUnavailable');
    if (props.post === 'pending') return t('communityChat.postLinkLoading');
    return resolved.value?.title || t('communityChat.postLinkOpen');
  });

  // 站内页面在应用内跳转；站外链接、文件地址和修饰键点击交给浏览器新开页面。
  function open(event: MouseEvent) {
    if (props.post === null || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const path = chatMessageLinkAppPath(props.href);
    if (!path || router.resolve(path).name === 'not-found') return;
    event.preventDefault();
    navigate(path);
  }
</script>

<style scoped lang="less">
  .chat-message-link {
    color: var(--workspace-purple-text);
    text-decoration: none;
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
    border: 1px solid var(--chat-link-card-border);
    border-radius: var(--ui-space-8, 8px);
    background: var(--card-background);
    color: var(--text-color);
    font-weight: 600;
    line-height: 1.35;
    text-decoration: none;
    vertical-align: middle;
    white-space: normal;

    &:active {
      background: var(--surface-card-hover-bg);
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
    color: var(--chat-link-card-detail);
    background: var(--chat-link-card-icon-surface);
  }

  .chat-message-link__label {
    display: grid;
    min-width: 0;
  }

  .chat-message-link__kind {
    color: var(--chat-link-card-detail);
    font-size: var(--ui-font-11, 11px);
    font-weight: 500;
  }

  .chat-message-link--post {
    display: flex;
    width: var(--ui-layout-320, 320px);
    max-width: 100%;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-radius: var(--ui-space-12, 12px);
    font-size: var(--ui-font-14, 14px);
    text-align: start;

    .chat-message-link__label {
      flex: 1;
      gap: var(--ui-space-3, 3px);
    }

    .chat-message-link__title {
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
    }

    .chat-message-link__mark {
      width: var(--ui-layout-36, 36px);
      height: var(--ui-layout-36, 36px);
      border-radius: var(--ui-space-9, 9px);
    }

    &[aria-busy='true'], &:not([href]) {
      color: var(--desc-color);
      font-weight: 500;
    }
  }

  .chat-message-link--html {
    border-color: var(--chat-link-card-detail);
    background: linear-gradient(115deg, var(--chat-link-card-icon-surface), var(--card-background));
    .chat-message-link__kind {
      font-weight: 700;
    }
    .chat-message-link__mark {
      background: var(--chat-link-card-detail);
      color: var(--card-background);
    }
  }

  .chat-message-link__arrow {
    display: inline-flex;
    flex: none;
    color: var(--chat-link-card-detail);
  }

  @media (hover: hover) and (pointer: fine) {
    .chat-message-link--entry[href]:hover {
      background: var(--surface-card-hover-bg);
      text-decoration: none;
    }
  }
</style>
