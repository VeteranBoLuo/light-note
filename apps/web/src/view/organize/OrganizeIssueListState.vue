<template>
  <div class="organize-list-state" :aria-busy="loading">
    <BLoading v-if="loading" delayed :inline="!empty" :class="{ 'is-refreshing': !empty }" loading :title="t('organize.loading')" />
    <div v-if="error && empty" class="organize-state organize-state--error" role="alert">
      <strong>{{ t('organize.loadFailedTitle') }}</strong>
      <span>{{ t('organize.loadFailedDescription') }}</span>
      <BButton size="small" type="primary" @click="emit('retry')">{{ t('organize.retry') }}</BButton>
    </div>
    <div v-else-if="empty && !loading" class="organize-state organize-state--empty">
      <span class="organize-state__mark" :class="{ 'is-pending': emptyPending }" aria-hidden="true">
        <SvgIcon :src="emptyPending ? icon.message.info : icon.message.success" size="25" />
      </span>
      <strong>{{ emptyTitle }}</strong>
      <span>{{ emptyDescription }}</span>
    </div>
    <div v-else-if="!empty" class="organize-list-state__content" :inert="loading || undefined">
      <div v-if="error" class="organize-inline-warning is-error" role="status">
        {{ t('organize.partialListError') }}
      </div>
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  withDefaults(
    defineProps<{
      loading?: boolean;
      error?: boolean;
      empty?: boolean;
      /** 还没有结论（未检测或检测中），不能显示成“没有问题”的对勾。 */
      emptyPending?: boolean;
      emptyTitle?: string;
      emptyDescription?: string;
    }>(),
    {
      loading: false,
      error: false,
      empty: false,
      emptyPending: false,
      emptyTitle: '',
      emptyDescription: '',
    },
  );

  const emit = defineEmits<{ retry: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .organize-list-state {
    position: relative;
    min-height: var(--ui-layout-240, 240px);
    flex: 1 1 auto;
  }

  .organize-list-state__content {
    min-height: 100%;
  }

  .organize-state {
    min-height: var(--ui-layout-230, 230px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-24, 24px);
    box-sizing: border-box;
    color: var(--desc-color);
    text-align: center;
  }

  .organize-state strong {
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
  }

  .organize-state__mark {
    width: var(--ui-layout-46, 46px);
    height: var(--ui-layout-46, 46px);
    display: grid;
    place-items: center;
    border: 2px solid var(--success-color, #00a884);
    border-radius: 50%;
    color: var(--success-color, #00a884);
    font-size: var(--ui-font-21, 21px);
    font-weight: 800;
  }

  .organize-state__mark.is-pending {
    border-color: var(--surface-border-color);
    color: var(--desc-color);
  }

  .organize-state--error {
    border: 1px solid var(--danger-color, #dc3f4f);
    border-radius: 14px;
    background: var(--card-background);
  }

  .organize-inline-warning {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-11, 11px);
    border: 1px solid var(--danger-color, #dc3f4f);
    border-radius: 10px;
    color: var(--danger-color, #dc3f4f);
    background: var(--card-background);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }
</style>
