<template>
  <BButton
    class="points-balance-summary"
    :class="[`is-${layout}`, { 'is-loading': !!balanceHint, 'is-unavailable': unavailable }]"
    :aria-label="accessibleLabel"
    :aria-busy="loading"
    :title="accessibleLabel"
    v-click-log="{
      module: '积分明细',
      operation: `打开页面【${entrySource}】`,
    }"
    @click="emit('open-details')"
  >
    <span class="points-balance-summary__icon" aria-hidden="true">
      <SvgIcon :src="icon.growth.coin" size="17" />
    </span>
    <span class="points-balance-summary__body">
      <span class="points-balance-summary__copy">
        <span>{{ t('personCenter.points') }}</span>
        <strong>{{ balanceText }}</strong>
        <small v-if="layout !== 'inline' && !loading && !unavailable">{{
          t(loginRequired ? 'personCenter.pointsLoginRequired' : 'personCenter.pointsDetailHint')
        }}</small>
      </span>
    </span>
    <SvgIcon class="points-balance-summary__arrow" :src="icon.arrow_right" size="15" aria-hidden="true" />
  </BButton>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { isGuestUser } from '@/utils/savePreference';

  const props = withDefaults(
    defineProps<{
      points?: number | null;
      loading?: boolean;
      layout?: 'row' | 'tile' | 'inline';
      entrySource: '桌面个人中心' | '移动个人中心';
    }>(),
    {
      points: null,
      loading: false,
      layout: 'tile',
    },
  );

  const emit = defineEmits<{
    'open-details': [];
  }>();
  const { t, locale } = useI18n();
  const loginRequired = computed(() => isGuestUser());
  const loading = computed(() => !loginRequired.value && props.loading);
  const unavailable = computed(
    () => !loginRequired.value && (props.points == null || !Number.isFinite(Number(props.points))),
  );
  const balanceHint = useLoadingHint(() => loading.value && props.points == null, 'personCenter.pointsLoading');
  const balanceText = computed(() => {
    if (loginRequired.value) return '0';
    if (props.loading && props.points == null) return balanceHint.value;
    if (unavailable.value) return t('personCenter.pointsUnavailable');
    return Number(props.points).toLocaleString(locale.value);
  });
  const accessibleLabel = computed(
    () =>
      `${t('personCenter.points')}，${balanceText.value}，${t(loginRequired.value ? 'personCenter.pointsLoginRequired' : 'personCenter.pointsDetailHint')}`,
  );
</script>

<style scoped lang="less">
  .points-balance-summary.b_btn {
    position: relative;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-68, 68px);
    display: flex;
    justify-content: flex-start;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    color: var(--text-color);
    background: var(--workspace-panel-bg-color);
    line-height: 1.25;
    text-align: left;
    white-space: normal;
  }

  .points-balance-summary__icon {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex: 0 0 var(--ui-layout-28, 28px);
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: #b45309;
    background: #fff7e6;
  }

  .points-balance-summary__copy {
    min-width: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-2, 2px);
    padding-right: var(--ui-space-13, 13px);
  }

  .points-balance-summary__body {
    min-width: 0;
    flex: 1 1 auto;
  }

  .points-balance-summary__copy span {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .points-balance-summary__copy strong {
    max-width: 100%;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .points-balance-summary__copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-9, 9px);
    line-height: 1.2;
  }

  .points-balance-summary__arrow {
    flex: 0 0 auto;
    color: var(--desc-color);
  }

  .points-balance-summary.is-tile .points-balance-summary__arrow {
    position: absolute;
    top: var(--ui-space-8, 8px);
    right: var(--ui-space-7, 7px);
  }

  .points-balance-summary.is-loading .points-balance-summary__copy strong,
  .points-balance-summary.is-unavailable .points-balance-summary__copy strong {
    color: var(--desc-color);
    font-weight: 500;
  }

  .points-balance-summary.is-loading .points-balance-summary__icon,
  .points-balance-summary.is-unavailable .points-balance-summary__icon {
    color: var(--desc-color);
    background: var(--surface-divider-color);
  }

  @media (hover: hover) and (pointer: fine) {
    .points-balance-summary.b_btn:hover {
      border-color: var(--primary-color);
      background: var(--menu-item-h-bg-color);
    }
  }

  .points-balance-summary.b_btn:focus-visible {
    border-color: var(--primary-color);
    background: var(--menu-item-h-bg-color);
  }

  [data-theme='night'] .points-balance-summary__icon {
    color: #f3b44f;
    background: rgba(180, 83, 9, 0.18);
  }

  html.light-note-mobile-rendering .points-balance-summary__icon {
    box-shadow: none;
  }

  .points-balance-summary.is-inline.b_btn {
    min-height: var(--ui-control-50, 50px);
    padding: var(--ui-space-6, 6px) var(--ui-space-3, 3px);
    gap: var(--ui-space-5, 5px);
    background: transparent;
    border: 0;
    .points-balance-summary__icon {
      width: auto;
      height: auto;
      flex: none;
      background: transparent;
    }
    .points-balance-summary__body {
      flex: 0 1 auto;
    }
  }
  .points-balance-summary.is-inline {
    .points-balance-summary__icon {
      color: var(--person-center-menu-store-fg);
    }
    .points-balance-summary__copy {
      padding: 0;
      flex-direction: row;
      align-items: center;
      gap: var(--ui-space-6, 6px);
      flex-wrap: wrap;
      span {
        font-size: var(--ui-font-12, 12px);
      }
      strong {
        font-size: var(--ui-font-16, 16px);
      }
    }
  }
</style>
