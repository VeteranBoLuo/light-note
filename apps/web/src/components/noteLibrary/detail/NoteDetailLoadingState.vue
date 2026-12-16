<template>
  <section
    v-show="error || loadingHint"
    class="note-detail-loading-state"
    :class="`note-detail-loading-state--${variant}`"
    :role="error ? 'alert' : 'status'"
    :aria-live="error ? 'assertive' : 'polite'"
    :aria-label="t(titleKey)"
  >
    <ResourceLoginPrompt v-if="error && loginRequired" @login="emit('login')" />
    <div v-else-if="error" class="note-detail-loading-state__error">
      <h2>{{ t(titleKey) }}</h2>
      <p>{{ t(unavailable ? 'noteDetail.unavailableDescription' : 'noteDetail.loadFailedDescription') }}</p>
      <BButton v-if="unavailable" type="primary" @click="emit('back')">{{ t('noteDetail.returnToLibrary') }}</BButton>
      <BButton v-else type="primary" @click="emit('retry')">{{ t('noteDetail.retryLoad') }}</BButton>
    </div>
    <template v-else>
      <span class="sr-only">{{ t('noteDetail.loadingDescription') }}</span>
      <div v-if="variant === 'page'" class="note-detail-loading-state__header">
        <span class="skeleton skeleton--back"></span>
        <span class="skeleton skeleton--heading"></span>
        <span class="skeleton skeleton--action"></span>
      </div>
      <template v-if="variant === 'page'">
        <div class="note-detail-loading-state__breadcrumb">
          <span class="skeleton skeleton--crumb"></span>
          <span class="skeleton skeleton--crumb-divider"></span>
          <span class="skeleton skeleton--crumb skeleton--crumb-current"></span>
        </div>
        <div class="note-detail-loading-state__title-row">
          <span class="skeleton skeleton--page-title"></span>
        </div>
        <div class="note-detail-loading-state__toolbar" aria-hidden="true">
          <span v-for="index in 6" :key="index" class="skeleton skeleton--tool"></span>
        </div>
      </template>
      <div class="note-detail-loading-state__body">
        <span class="skeleton skeleton--title"></span>
        <span class="skeleton skeleton--line skeleton--line-wide"></span>
        <span class="skeleton skeleton--line"></span>
        <span class="skeleton skeleton--line skeleton--line-short"></span>
        <span class="skeleton skeleton--block"></span>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import ResourceLoginPrompt from '@/components/login/ResourceLoginPrompt.vue';

  const props = withDefaults(
    defineProps<{
      variant?: 'page' | 'editor';
      error?: boolean;
      unavailable?: boolean;
      loginRequired?: boolean;
    }>(),
    {
      variant: 'editor',
      error: false,
      unavailable: false,
      loginRequired: false,
    },
  );

  const emit = defineEmits<{
    retry: [];
    back: [];
    login: [];
  }>();
  const loadingHint = useLoadingHint(() => !props.error);
  const titleKey = computed(() => {
    if (!props.error) return 'noteDetail.loadingTitle';
    if (props.loginRequired) return 'auth.resourceLogin.title';
    return props.unavailable ? 'noteDetail.unavailableTitle' : 'noteDetail.loadFailedTitle';
  });
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .note-detail-loading-state {
    width: 100%;
    min-height: var(--ui-layout-280, 280px);
    box-sizing: border-box;
    color: var(--font-color);
    background: var(--background-color);
  }

  .note-detail-loading-state--page {
    min-height: calc(100vh - var(--ui-layout-64, 64px));
  }

  .note-detail-loading-state__header {
    height: var(--ui-layout-64, 64px);
    padding: 0 var(--ui-space-24, 24px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-18, 18px);
    border-bottom: 1px solid var(--surface-divider-color);
  }

  .note-detail-loading-state__breadcrumb {
    min-height: var(--ui-layout-42, 42px);
    padding: 0 var(--ui-space-24, 24px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color);
  }

  .note-detail-loading-state__title-row {
    min-height: var(--ui-layout-74, 74px);
    padding: 0 var(--ui-space-24, 24px);
    display: flex;
    align-items: center;
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color);
  }

  .note-detail-loading-state__toolbar {
    min-height: var(--ui-layout-58, 58px);
    padding: var(--ui-space-7, 7px) var(--ui-space-16, 16px);
    display: flex;
    align-items: stretch;
    gap: var(--ui-space-8, 8px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--surface-panel-bg, var(--background-color));
  }

  // 正文骨架模拟文档内容，阅读宽度、字号占位与段落间距不随界面密度变化。
  .note-detail-loading-state__body {
    width: min(920px, calc(100% - 48px));
    margin: 0 auto;
    padding: 42px 0;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .skeleton {
    display: block;
    border-radius: 8px;
    background: var(--note-detail-skeleton-bg, #e4e7ed);
    animation: note-detail-skeleton-pulse 1.35s ease-in-out infinite;
  }

  .skeleton--back {
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    border-radius: 50%;
  }

  .skeleton--heading {
    width: var(--ui-layout-152, 152px);
    height: var(--ui-layout-22, 22px);
  }

  .skeleton--action {
    width: var(--ui-layout-82, 82px);
    height: var(--ui-layout-32, 32px);
    margin-left: auto;
  }

  .skeleton--crumb {
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-14, 14px);
  }

  .skeleton--crumb-divider {
    width: var(--ui-space-5, 5px);
    height: var(--ui-layout-14, 14px);
  }

  .skeleton--crumb-current {
    width: var(--ui-layout-116, 116px);
  }

  .skeleton--page-title {
    width: min(var(--ui-layout-320, 320px), 54%);
    height: var(--ui-layout-30, 30px);
  }

  .skeleton--tool {
    width: var(--ui-layout-92, 92px);
    height: var(--ui-layout-44, 44px);
  }

  .skeleton--title {
    width: min(360px, 58%);
    height: 34px;
    margin-bottom: 12px;
  }

  .skeleton--line {
    width: 76%;
    height: 16px;
  }

  .skeleton--line-wide {
    width: 94%;
  }

  .skeleton--line-short {
    width: 52%;
  }

  .skeleton--block {
    width: 100%;
    height: 132px;
    margin-top: 12px;
  }

  .note-detail-loading-state__error {
    font-size: var(--ui-font-16, 16px);
    min-height: var(--ui-layout-320, 320px);
    padding: var(--ui-space-40, 40px) var(--ui-space-24, 24px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    text-align: center;
  }

  .note-detail-loading-state__error h2 {
    margin: 0 0 var(--ui-space-10, 10px);
    font-size: var(--ui-font-20, 20px);
  }

  .note-detail-loading-state__error p {
    max-width: var(--ui-layout-420, 420px);
    margin: 0 0 var(--ui-space-20, 20px);
    color: var(--desc-color);
    line-height: 1.65;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  @keyframes note-detail-skeleton-pulse {
    0%,
    100% {
      opacity: 0.72;
    }
    50% {
      opacity: 0.94;
    }
  }

  @media (max-width: 768px) {
    .note-detail-loading-state--page {
      min-height: calc(100vh - 56px);
    }

    .note-detail-loading-state__header {
      height: 54px;
      padding: 0 16px;
      gap: 12px;
    }

    .note-detail-loading-state__breadcrumb {
      min-height: 32px;
      padding: 0 16px;
      gap: 9px;
    }

    .note-detail-loading-state__title-row {
      min-height: 44px;
      padding: 0 16px;
    }

    .note-detail-loading-state__toolbar {
      min-height: 52px;
      padding: 5px 8px;
      gap: 6px;
    }

    .skeleton--page-title {
      width: 62%;
      height: 24px;
    }

    .skeleton--tool {
      width: auto;
      height: 42px;
      flex: 1 1 0;
    }

    .note-detail-loading-state__body {
      width: calc(100% - 32px);
      padding: 24px 0;
      gap: 15px;
    }

    .skeleton--title {
      width: 64%;
      height: 28px;
    }

    .skeleton--block {
      height: 112px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .skeleton {
      animation: none;
      opacity: 0.78;
    }
  }
</style>
