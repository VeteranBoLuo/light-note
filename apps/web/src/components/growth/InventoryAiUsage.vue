<template>
  <section class="inventory-ai-usage" :aria-label="t('settings.ai.pageTitle')">
    <BCard as="section" class="ai-quota-panel" padding="20px" radius="14px"
      :aria-label="t('personCenter.aiQuotaLabel')"
    >
      <div v-if="metrics.length" class="ai-quota-summary" :class="{ 'has-acquire': canAcquire }">
        <div v-for="metric in metrics" :key="metric.key" class="ai-quota-metric"
          :class="{ 'is-primary': metric.key === 'available', 'is-pending': metric.key === 'pending' && pendingTokens > 0 }"
        >
          <span>{{ metric.label }}</span>
          <strong>{{ metric.value }} <small v-if="metric.unit">{{ metric.unit }}</small></strong>
          <span v-if="metric.hint">{{ metric.hint }}</span>
        </div>
        <BButton v-if="canAcquire" class="ai-quota-acquire" type="soft" @click="emit('acquire')">
          {{ t('settings.ai.acquireQuota') }}
        </BButton>
      </div>
      <div v-else class="ai-quota-state" :role="unavailable ? 'alert' : 'status'">
        <template v-if="unavailable">
          <SvgIcon :src="icon.message.warning" size="18" aria-hidden="true" />
          <span>{{ t('settings.ai.quotaUnavailable') }}</span>
          <BButton size="small" @click="refreshQuota">{{ t('common.retry') }}</BButton>
        </template>
        <strong v-else-if="status?.exempt">{{ t('settings.ai.quotaUnlimited') }}</strong>
        <strong v-else-if="quotaFallbackText">{{ quotaFallbackText }}</strong>
        <BLoading delayed v-else inline loading :title="t('settings.ai.quotaLoading')" />
      </div>
      <p v-if="pendingTokens && !permanentOnly && metrics.length" class="ai-quota-settling" role="status">
        <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
        {{ t('settings.ai.quotaSettling', {
          pending: formatAiQuotaTokens(pendingTokens, locale),
          available: formatAiQuotaTokens(status?.availableRemaining ?? status?.remaining, locale),
        }) }}
      </p>
    </BCard>
    <BCard padding="20px" radius="14px">
      <AiUsageCenter @refresh="refreshQuota" />
    </BCard>
  </section>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AiUsageCenter from '@/components/aiSkills/AiUsageCenter.vue';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import icon from '@/config/icon';

  const props = defineProps<{ readOnly?: boolean; active?: boolean; balanceRevision?: number }>();
  const emit = defineEmits<{ acquire: [] }>();
  const { t, locale } = useI18n();
  const { status, unavailable, permanentOnly, load } = useAiQuotaStatus();
  const pendingTokens = computed(() => status.value?.pendingReservedTokens || 0);

  type Metric = { key: string; label: string; value: string; unit?: string; hint?: string };
  const formatter = computed(() => new Intl.NumberFormat(locale.value));

  function metric(key: string, label: string, value: number | undefined, hint?: string): Metric {
    return { key, label: t(label), value: formatter.value.format(value ?? 0), unit: 'tokens', hint };
  }

  const metrics = computed<Metric[]>(() => {
    const quota = status.value;
    if (!quota || quota.exempt || unavailable.value) return [];
    const available = quota.availableRemaining ?? quota.remaining;
    if (!Number.isFinite(available) || !Number.isFinite(quota.bonusTokens)) return [];
    if (permanentOnly.value) {
      return [
        metric('available', 'aiQuotaOneTime.available', available),
        metric('balance', 'growth.assetAiBalance', quota.bonusTokens),
        metric(
          'pending',
          'aiQuotaOneTime.pending',
          quota.pendingReservedTokens,
          pendingTokens.value > 0 ? t('aiQuotaOneTime.pendingHint') : '',
        ),
      ];
    }
    if (!Number.isFinite(quota.dailyQuota) || !Number.isFinite(quota.dailyUsed) || !Number.isFinite(quota.dailyRemaining))
      return [];
    return [
      metric('available', 'settings.ai.totalAvailable', available),
      {
        key: 'daily',
        label: t('settings.ai.dailyQuota'),
        value: t('settings.ai.remainingOf', {
          remaining: formatAiQuotaTokens(quota.dailyRemaining, locale.value),
          total: formatAiQuotaTokens(quota.dailyQuota, locale.value),
        }),
        hint: t('settings.ai.dailyUsed', { used: formatAiQuotaTokens(quota.dailyUsed, locale.value) }),
      },
      metric('balance', 'settings.ai.permanentBalance', quota.bonusTokens),
    ];
  });
  const canAcquire = computed(() => !props.readOnly && metrics.value.length > 0);
  const quotaFallbackText = computed(() => {
    const quota = status.value;
    if (!quota || !Number.isFinite(quota.used) || !Number.isFinite(quota.quota)) return '';
    return t('settings.ai.quotaUsage', {
      used: formatAiQuotaTokens(quota.used, locale.value),
      quota: formatAiQuotaTokens(quota.quota, locale.value),
    });
  });

  function refreshQuota() {
    void load({ force: true });
  }

  watch(() => props.active, (active) => {
    if (active) refreshQuota();
  });
  watch(() => props.balanceRevision, refreshQuota);
</script>

<style scoped lang="less">
  .inventory-ai-usage {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-18, 18px);
  }
  .ai-quota-summary {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) repeat(2, minmax(0, 1fr)) auto;
    align-items: start;
    gap: var(--ui-space-16, 16px);
  }
  .ai-quota-metric {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-5, 5px);
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .ai-quota-metric strong {
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .ai-quota-metric small {
    font-size: var(--ui-font-11, 11px);
    font-weight: normal;
    color: var(--desc-color);
  }
  .ai-quota-metric.is-primary {
    color: var(--text-color);
    font-weight: 650;
  }
  .ai-quota-metric.is-primary strong {
    font-size: var(--ui-font-30, 30px);
  }
  .ai-quota-metric.is-pending > span:first-child {
    color: var(--warning-color);
  }
  .ai-quota-acquire {
    justify-self: end;
    align-self: center;
  }
  .ai-quota-state,
  .ai-quota-settling {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .ai-quota-state[role='alert'] {
    color: var(--error-color);
  }
  .ai-quota-settling {
    margin: var(--ui-space-12, 12px) 0 0;
    color: var(--warning-color);
  }
  @media (max-width: 767px) {
    .inventory-ai-usage :deep(.usage-filters) {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-140, 140px)), 1fr));
    }
    .ai-quota-summary {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      gap: var(--ui-space-12, 12px);
    }
    .ai-quota-metric:not(.is-primary) small { display: block; }
    .ai-quota-metric.is-primary {
      grid-column: 1 / -1;
      padding-bottom: var(--ui-space-9, 9px);
      border-bottom: 1px solid var(--workspace-divider);
    }
    .ai-quota-acquire {
      grid-column: 1 / -1;
      justify-self: start;
    }
  }
  @media (min-width: 360px) and (max-width: 767px) {
    .ai-quota-summary.has-acquire {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    }
    .ai-quota-summary.has-acquire::before {
      content: '';
      grid-area: 1 / 1 / 2 / -1;
      align-self: end;
      border-bottom: 1px solid var(--workspace-divider);
      pointer-events: none;
    }
    .ai-quota-summary.has-acquire .ai-quota-metric.is-primary {
      grid-area: 1 / 1 / 2 / 2;
      border-bottom: 0;
    }
    .ai-quota-acquire {
      grid-area: 1 / 2 / 2 / 3;
      align-self: start;
      justify-self: end;
    }
  }
</style>
