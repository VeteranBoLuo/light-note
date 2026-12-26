<template>
  <BButton
    v-if="!mobile"
    class="storage-usage"
    :class="statusClass"
    :aria-label="t('cloudSpace.storageDetailsAria', { percent: usagePercent })"
    aria-haspopup="dialog"
    @click="openDetails()"
  >
    <img src="/brand-scenes/cloud-object.webp" alt="" class="storage-art" />
    <span class="storage-title">{{ t('cloudSpace.capacityLabel') }}</span>
    <span class="storage-percent">{{ t('cloudSpace.storageUsed') }} {{ usagePercent }}%</span>
    <span
      class="storage-bar"
      role="progressbar"
      :aria-label="t('cloudSpace.storageUsed')"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(usagePercent)"
    >
      <span class="storage-bar-fill" :style="{ width: `${usagePercent}%` }"></span>
    </span>
    <span class="storage-value"
      >{{ formattedUsed }} / {{ formattedMax }} <SvgIcon :src="icon.arrow_right" size="11" aria-hidden="true"
    /></span>
    <span v-if="statusLabel" class="storage-status" role="status">{{ statusLabel }}</span>
  </BButton>
  <BModal
    v-model:visible="detailsOpen"
    :title="t('cloudSpace.storageDetailsTitle')"
    width="var(--ui-layout-460, 460px)"
    :show-footer="false"
  >
    <section class="storage-detail-panel" :aria-label="t('cloudSpace.storageDetailsTitle')">
      <div class="storage-overview">
        <header class="storage-balance">
          <img class="balance-art" src="/brand-scenes/cloud-object.webp" alt="" />
          <span>{{ t('cloudSpace.storageRemaining') }}</span>
          <strong>{{ formattedRemaining }}</strong>
          <span v-if="!quotaShortfallMb" class="balance-status" :class="storageStatus">{{ detailStatusText }}</span>
        </header>
        <p v-if="quotaShortfallMb" class="storage-shortfall" role="status">{{ detailStatusText }}</p>
        <div class="usage-totals">
          <span
            >{{ t('cloudSpace.storageUsed') }} <b>{{ formattedUsed }}</b> · {{ usagePercent }}%</span
          >
          <span
            >{{ t('cloudSpace.storageTotal') }} <b>{{ formattedMax }}</b></span
          >
        </div>
        <div class="usage-meter" aria-hidden="true">
          <span v-if="usageRatio" :style="{ width: `${usageRatio * 100}%` }">
            <i :style="{ width: `${trashShare}%` }"></i>
          </span>
        </div>
        <div class="usage-legend">
          <span
            >{{ t('cloudSpace.storageActiveFiles') }}<b>{{ formattedActiveSpace }}</b></span
          >
          <span
            >{{ t('cloudSpace.storageTrashFiles') }}<b>{{ formattedTrashSpace }}</b></span
          >
        </div>
      </div>

      <div class="storage-cleanup-row">
        <span>{{ t('cloudSpace.storageSharedHint') }}</span>
        <BButton type="text" class="storage-cleanup" @click="goToTrash">
          {{ t('cloudSpace.storageCleanup') }}
          <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
        </BButton>
      </div>

      <div class="storage-detail-actions">
        <div class="storage-heading">
          <h3>{{ t('cloudSpace.storageSources') }}</h3>
          <BLoading v-if="growthLoading && !growth" inline loading :title="t('cloudSpace.storageLoading')" />
        </div>
        <BButton type="ghost" class="storage-option" @click="goToGrowthTasks">
          <span class="storage-option-icon" aria-hidden="true">
            <SvgIcon :src="icon.growth.level" size="21" />
          </span>
          <span class="storage-option-copy">
            <span class="storage-option-title">
              <strong>{{
                growth
                  ? t('cloudSpace.storageLevelCapacity', { level: growth.level })
                  : t('cloudSpace.storageUpgradeTitle')
              }}</strong>
              <b v-if="growth">{{ formattedBaseCapacity }}</b>
            </span>
            <small>{{ upgradeDescription }}</small>
          </span>
          <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
        </BButton>

        <BButton type="ghost" class="storage-option" @click="openAcquire">
          <span class="storage-option-icon is-shop" aria-hidden="true">
            <SvgIcon :src="icon.growth.coin" size="21" />
          </span>
          <span class="storage-option-copy">
            <span class="storage-option-title">
              <strong>{{
                growth ? t('cloudSpace.storagePermanentBonus') : t('cloudSpace.storageAcquireTitle')
              }}</strong>
              <b v-if="growth">{{ growth.spaceBonusMb ? '+' : '' }}{{ formattedBonusCapacity }}</b>
            </span>
            <small>{{ t('cloudSpace.storageAcquireDescription') }}</small>
          </span>
          <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
        </BButton>
      </div>
    </section>
  </BModal>
  <EntitlementAcquireModal v-model:visible="acquireVisible" asset="storage" />
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { cloudSpaceStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth';
  import { formatStorageSize } from '@/utils/common';
  import {
    getCloudStorageRemaining,
    getCloudStorageStatus,
    getCloudStorageUsageRatio,
    getLevelBaseCapacity,
    getNextLevelCapacityGain,
  } from './cloudStorageCapacity';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';

  defineProps<{ mobile?: boolean }>();

  const cloud = cloudSpaceStore();
  const router = useRouter();
  const { t } = useI18n();
  const { growth, ranks, loading: growthLoading, load, loadRanks } = useGrowth();
  const detailsOpen = ref(false);
  const acquireVisible = ref(false);
  const quotaShortfallMb = ref(0);

  const usageRatio = computed(() => getCloudStorageUsageRatio(cloud.usedSpace, cloud.maxSpace));

  const usagePercent = computed(() => Number((usageRatio.value * 100).toFixed(1)));
  const trashShare = computed(() => getCloudStorageUsageRatio(cloud.trashSpace, cloud.usedSpace) * 100);
  const storageStatus = computed(() => getCloudStorageStatus(usageRatio.value));
  const statusClass = computed(() => {
    if (storageStatus.value === 'low') return 'progress-red';
    if (storageStatus.value === 'filling') return 'progress-yellow';
    return 'progress-normal';
  });
  const statusLabel = computed(() => {
    if (storageStatus.value === 'low') return t('cloudSpace.storageStatusLow');
    if (storageStatus.value === 'filling') return t('cloudSpace.storageStatusFilling');
    return '';
  });
  const detailStatusText = computed(() => {
    if (quotaShortfallMb.value > 0) {
      return t('cloudSpace.storageUploadShortfall', { capacity: formatStorageSize(quotaShortfallMb.value) });
    }
    return statusLabel.value ? statusLabel.value : t('cloudSpace.storageStatusAvailable');
  });

  const formattedUsed = computed(() => formatStorageSize(cloud.usedSpace));
  const formattedMax = computed(() => formatStorageSize(cloud.maxSpace));
  const formattedActiveSpace = computed(() => formatStorageSize(cloud.activeSpace));
  const formattedTrashSpace = computed(() => formatStorageSize(cloud.trashSpace));
  const formattedRemaining = computed(() =>
    formatStorageSize(getCloudStorageRemaining(cloud.usedSpace, cloud.maxSpace)),
  );
  const baseCapacity = computed(() =>
    getLevelBaseCapacity(Number(growth.value?.spaceMb || 0), Number(growth.value?.spaceBonusMb || 0)),
  );
  const formattedBaseCapacity = computed(() => formatStorageSize(baseCapacity.value));
  const formattedBonusCapacity = computed(() => formatStorageSize(Number(growth.value?.spaceBonusMb || 0)));
  const nextRank = computed(() => ranks.value.find((rank) => rank.level === Number(growth.value?.level || 0) + 1));
  const nextLevelCapacityGain = computed(() => getNextLevelCapacityGain(baseCapacity.value, nextRank.value?.spaceMb));
  const upgradeDescription = computed(() => {
    if (!growth.value) return t('cloudSpace.storageUpgradeDescription');
    if (growth.value.isMax) return t('cloudSpace.storageUpgradeMaxLevel');
    if (!nextRank.value) return t('cloudSpace.storageUpgradeDescription');
    return t('cloudSpace.storageUpgradeGain', {
      level: nextRank.value.level,
      capacity: formatStorageSize(nextLevelCapacityGain.value),
      exp: Number(growth.value.expToNext || 0).toLocaleString(),
    });
  });

  watch(detailsOpen, (open) => {
    if (!open) {
      quotaShortfallMb.value = 0;
      return;
    }
    void Promise.all([load(), loadRanks()]);
  });

  function openDetails(shortfallMb = 0) {
    quotaShortfallMb.value = Math.max(0, Number(shortfallMb) || 0);
    detailsOpen.value = true;
  }

  function closeAndNavigate(to: Parameters<typeof router.push>[0]) {
    void closeCurrentMobileOverlayThen(
      () => {
        detailsOpen.value = false;
      },
      () => {
        void router.push(to);
      },
    );
  }

  function goToGrowthTasks() {
    closeAndNavigate({ path: '/growth', query: { section: 'tasks' } });
  }

  function openAcquire() {
    void closeCurrentMobileOverlayThen(
      () => {
        detailsOpen.value = false;
      },
      () => {
        acquireVisible.value = true;
      },
    );
  }

  function goToTrash() {
    closeAndNavigate('/trash');
  }

  defineExpose({ openDetails });
</script>

<style lang="less" scoped>
  .storage-usage.b_btn {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-7, 7px);
    height: auto;
    flex: none;
    width: 100%;
    min-width: 0;
    padding: var(--ui-space-16, 16px);
    border-radius: 14px;
    color: var(--text-color);
    // 保留渐变层，仅过渡不透明底色，避免移入时先露出页面背景。
    background-color: var(--workspace-purple-selected);
    background-color: color-mix(in srgb, var(--workspace-purple-selected) 50%, var(--workspace-content));
    background-image: linear-gradient(115deg, transparent, var(--workspace-purple-selected));
    font-size: var(--ui-font-12, 12px);
    font-weight: 450;
    line-height: 1.35;
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background-color: var(--workspace-purple-selected);
        color: var(--workspace-purple-text);
      }
    }
    &:focus-visible {
      background-color: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
  }
  .storage-art {
    position: absolute;
    pointer-events: none;
    z-index: -1;
    width: 74%;
    height: 75%;
    object-fit: cover;
    top: -5%;
    right: -11%;
    mask-image: radial-gradient(ellipse at 57% 50%, black 35%, transparent 71%);
  }
  .storage-title {
    font-weight: 650;
    font-size: var(--ui-font-14, 14px);
  }
  .storage-percent {
    margin-bottom: var(--ui-space-10, 10px);
    color: var(--desc-color);
  }
  .storage-value {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    white-space: normal;
    text-align: left;
  }
  .storage-status {
    color: var(--workspace-file-text);
  }
  @media (max-height: 620px) {
    .storage-usage.b_btn {
      padding: var(--ui-space-10, 10px);
      gap: var(--ui-space-4, 4px);
    }
    .storage-percent {
      margin-bottom: 0;
    }
    .storage-art {
      width: 58%;
      height: 64%;
    }
  }
  .storage-bar {
    position: relative;
    overflow: hidden;
    width: 100%;
    height: var(--ui-space-4, 4px);
    border-radius: 999px;
    background: #d7d7d9;
  }

  .storage-bar-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--resource-file-color, #ff8a00);
    transition: width 0.3s ease;
  }

  .storage-usage.progress-yellow {
    .storage-percent {
      color: #a96d00;
    }

    .storage-bar-fill {
      background: #d99a22;
    }
  }

  .storage-usage.progress-red {
    .storage-status {
      color: #b32632;
    }

    .storage-percent {
      color: #d12f3d;
    }

    .storage-bar-fill {
      background: #d84a55;
    }
  }

  :global([data-theme='night'] .storage-usage .storage-bar) {
    background: #5d6677;
  }

  :global([data-theme='night'] .storage-usage .storage-status),
  :global([data-theme='night'] .storage-usage.progress-yellow .storage-percent) {
    color: #ffd782;
  }

  :global([data-theme='night'] .storage-usage.progress-red .storage-status),
  :global([data-theme='night'] .storage-usage.progress-red .storage-percent) {
    color: #ffabb2;
  }
  .storage-detail-panel {
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
    b {
      color: var(--text-color);
      font-weight: 600;
      white-space: nowrap;
    }
  }

  .storage-overview {
    --files: var(--resource-file-color);
    --trash: var(--workspace-purple-text);
    position: relative;
    isolation: isolate;
    overflow: hidden;
    border-radius: 14px;
    padding: var(--ui-space-16, 16px) var(--ui-space-18, 18px);
    background: var(--workspace-purple-selected);
    background-image: linear-gradient(
      110deg,
      color-mix(in srgb, var(--background-color) 56%, transparent),
      transparent
    );
    color: var(--workspace-muted);
    color: color-mix(in srgb, var(--desc-color) 76%, var(--text-color));
  }

  .storage-balance {
    position: relative;
    display: grid;
    justify-items: start;
    gap: var(--ui-space-3, 3px);
    margin-bottom: var(--ui-space-18, 18px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 550;

    strong {
      font-size: min(var(--ui-font-32, 32px), 8vw);
      line-height: 1.2;
      font-weight: 700;
      letter-spacing: -0.035em;
      color: var(--text-color);
    }
  }

  .balance-art {
    position: absolute;
    top: 50%;
    right: calc(-1 * var(--ui-space-12, 12px));
    transform: translateY(-50%);
    width: 52%;
    height: auto;
    z-index: -1;
    pointer-events: none;
    mask-image: radial-gradient(ellipse 52% 53% at 54% 50%, black 56%, transparent 100%);
  }

  // 插画自带白底：深色下反转明暗再与底色滤色混合，白底随之消失，只留下暗色的玻璃与云。
  :global([data-theme='night'] .storage-usage .storage-art),
  :global([data-theme='night'] .storage-detail-panel .balance-art) {
    filter: invert(1) hue-rotate(180deg);
    mix-blend-mode: screen;
    opacity: 0.85;
  }

  .balance-status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    color: var(--success-color);

    &::before {
      content: '';
      width: var(--ui-space-6, 6px);
      height: var(--ui-space-6, 6px);
      border-radius: 50%;
      background: currentColor;
    }
    &.filling {
      color: var(--warning-color);
    }
    &.low {
      color: var(--danger-color);
    }
  }

  .storage-shortfall {
    margin: 0 0 var(--ui-space-10, 10px);
    color: var(--danger-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  .usage-totals,
  .usage-legend,
  .storage-cleanup-row,
  .storage-heading,
  .storage-option-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
  }

  .usage-meter {
    height: var(--ui-space-8, 8px);
    margin: var(--ui-space-8, 8px) 0 var(--ui-space-12, 12px);
    border-radius: 999px;
    overflow: hidden;
    position: relative;
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      background: var(--workspace-purple-text);
      opacity: 0.14;
    }

    span,
    i {
      display: block;
      height: 100%;
    }
    span {
      position: relative;
      background: var(--files);
      min-width: var(--ui-space-2, 2px);
      border-radius: inherit;
      overflow: hidden;
    }
    i {
      margin-left: auto;
      background: var(--trash);
    }
  }

  .usage-legend {
    justify-content: flex-start;
    column-gap: var(--ui-space-22, 22px);
    span {
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-6, 6px);
      &::before {
        content: '';
        width: var(--ui-space-8, 8px);
        height: var(--ui-space-8, 8px);
        background: var(--files);
        border-radius: 3px;
      }
      &:last-child::before {
        background: var(--trash);
      }
    }
  }

  .storage-cleanup-row {
    margin: var(--ui-space-8, 8px) 0 var(--ui-space-14, 14px);
    span {
      flex: 1 1 var(--ui-layout-180, 180px);
    }
  }

  .storage-cleanup.b_btn {
    margin-left: auto;
    gap: var(--ui-space-3, 3px);
    font-size: inherit;
    padding: 0;
  }

  .storage-detail-actions {
    border-top: 1px solid var(--surface-border-color);
    padding-top: var(--ui-space-16, 16px);
  }
  .storage-heading {
    margin-bottom: var(--ui-space-8, 8px);
    h3 {
      margin: 0;
      font-size: var(--ui-font-15, 15px);
      font-weight: 650;
      color: var(--text-color);
    }
  }

  .storage-option.b_btn {
    width: 100%;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px);
    height: auto;
    line-height: 1.45;
    text-align: left;
    white-space: normal;
    color: var(--desc-color);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;

    & + & {
      margin-top: var(--ui-space-8, 8px);
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(:disabled):hover {
        color: var(--workspace-purple-text);
        background-color: var(--surface-card-hover-bg);
        background-color: color-mix(in srgb, var(--surface-card-hover-bg) 64%, var(--workspace-purple-selected));
        border-color: var(--workspace-purple-selected);
        border-color: color-mix(in srgb, var(--workspace-purple-text) 32%, var(--surface-border-color));
      }
    }
    &:focus-visible,
    &:not(:disabled):active {
      color: var(--workspace-purple-text);
      background-color: var(--workspace-purple-selected);
    }
    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  .storage-option-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    border-radius: 10px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 14%, transparent);
    &.is-shop {
      color: var(--workspace-file-text);
      background: var(--workspace-file-selected);
    }
  }

  .storage-option-copy {
    flex: 1;
    min-width: 0;
    small {
      display: block;
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      margin-top: var(--ui-space-3, 3px);
    }
  }

  .storage-option-title {
    color: var(--text-color);
    strong {
      font-weight: 600;
    }
    b {
      font-size: var(--ui-font-13, 13px);
    }
  }

  @media (max-width: 767px) {
    .storage-overview {
      padding: var(--ui-space-14, 14px);
    }
    .usage-legend {
      column-gap: var(--ui-space-12, 12px);
    }
    .storage-option.b_btn {
      padding: var(--ui-space-10, 10px);
      gap: var(--ui-space-8, 8px);
    }
  }
</style>
