<template>
  <section class="restore-choices">
    <div v-if="plan.fresh" class="restore-choices__fresh">
      <h3>{{ t('dataRestore.freshTitle') }}</h3>
      <p>{{ t('dataRestore.freshHint') }}</p>
    </div>
    <template v-else>
      <h3>{{ t('dataRestore.question') }}</h3>
      <BRadio
        v-model:value="store.mode"
        vertical
        class="restore-choices__modes"
        :options="modes"
        :aria-label="t('dataRestore.question')"
      >
        <template #prefix="{ value }"><DataRestoreModeArt :mode="value as RestoreMode" /></template>
      </BRadio>
      <p v-if="!mobile && note" class="restore-choices__note">{{ note }}</p>
    </template>
    <div class="restore-choices__after">
      <h4>{{ t('dataRestore.after') }}</h4>
      <dl v-for="row in tally" :key="row.kind" :class="`is-${row.kind}`">
        <dt
          ><SvgIcon class="restore-choices__icon" :src="row.icon" size="17" aria-hidden="true" />{{
            t(`dataRestore.kind.${row.kind}`)
          }}</dt
        >
        <dd
          >{{ row.now }}<span aria-hidden="true">→</span><b>{{ row.after }}</b></dd
        >
      </dl>
    </div>
    <slot />
    <p v-if="mobile && note && store.mode === 'back'" class="restore-choices__note">{{ note }}</p>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import useDataRestoreStore from '@/store/dataRestore';
  import type { RestoreMode, RestorePlan } from '@/utils/dataRestore/plan';
  import DataRestoreModeArt from './DataRestoreModeArt.vue';
  import { useRestoreText } from './useRestoreText';

  /** 左侧：选恢复方式，并先看到恢复后每类资料会有多少。 */
  const props = defineProps<{ plan: RestorePlan; mobile: boolean }>();
  const store = useDataRestoreStore();
  const { t } = useI18n();
  const { backupDate, joinNames } = useRestoreText();
  const ICONS = { notes: icon.resource.note, bookmarks: icon.resource.bookmark, files: icon.resource.file };

  const modes = computed(() => [
    { value: 'merge', label: t('dataRestore.mode.merge'), description: t('dataRestore.mode.mergeHint') },
    {
      value: 'back',
      label: t('dataRestore.mode.back'),
      description: t('dataRestore.mode.backHint', {
        kinds: joinNames(props.plan.backup.types.map((kind) => t(`dataRestore.kind.${kind}`))),
        date: backupDate.value,
      }),
    },
  ]);
  const note = computed(() => {
    if (store.mode === 'back') return t('dataRestore.keepBack');
    const count = props.plan.changed.length;
    return count ? t('dataRestore.keepMerge', { count }, count) : '';
  });
  const tally = computed(() => {
    const { inventory, backup, extra } = props.plan;
    const current = {
      notes: inventory.notes.length,
      bookmarks: inventory.bookmarks.length,
      files: inventory.files.filter((file) => !file.trashed).length,
    };
    return backup.types.map((kind) => {
      const count = (items: { kind: string }[]) => items.filter((item) => item.kind === kind).length;
      return {
        kind,
        icon: ICONS[kind],
        now: current[kind],
        after: current[kind] + count(store.add) - (store.mode === 'back' ? count(extra) : 0),
      };
    });
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .restore-choices {
    display: flex;
    flex-direction: column;
    min-height: 0;
    box-sizing: border-box;
    padding: .ui-space(22px) [] .ui-space(20px) [] .ui-space(18px) [];
    border-inline-end: 1px solid var(--surface-divider-color);
    overflow: auto;
  }
  h3 {
    margin: 0 .ui-space(4px) [] .ui-space(12px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .restore-choices__fresh h3 {
    margin-bottom: 0;
    font-size: .ui-font(19px) [];
    font-weight: 700;
  }
  .restore-choices__fresh p {
    margin: .ui-space(8px) [] .ui-space(4px) [] .ui-space(16px) [];
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.6;
  }
  .restore-choices__modes {
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px) [];
  }
  .restore-choices__modes :deep(.b-radio-option.b_btn) {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(11px) [];
    width: 100%;
    height: auto;
    box-sizing: border-box;
    padding: .ui-space(14px) [] .ui-space(16px) [];
    border: 1.5px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--menu-body-bg-color);
    color: var(--text-color);
    text-align: start;
    white-space: normal;
  }
  .restore-choices__modes :deep(.b-radio-option.is-selected) {
    border-color: var(--primary-color);
    background: var(--workspace-purple-selected);
  }
  .restore-choices__modes :deep(.b-radio-option__indicator) {
    flex: none;
    margin-top: .ui-space(3px) [];
  }
  .restore-choices__modes :deep(.b-radio-option__body) {
    display: block;
    flex: 1;
    min-width: 0;
  }
  .restore-choices__modes :deep(strong) {
    display: block;
    font-size: .ui-font(15px) [];
    font-weight: 600;
    line-height: 1.5;
  }
  .restore-choices__modes :deep(.is-selected strong) {
    color: var(--workspace-purple-text);
  }
  .restore-choices__modes :deep(small) {
    display: block;
    margin-top: .ui-space(3px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.55;
    white-space: pre-line;
  }
  .restore-choices__modes :deep(.restore-mode-art) {
    flex: none;
    order: 1;
    align-self: center;
    width: .ui-layout(80px) [];
    height: .ui-layout(62px) [];
    overflow: visible;
  }
  .restore-choices__note {
    margin: .ui-space(14px) [] .ui-space(4px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .restore-choices__after {
    margin-top: auto;
    padding: .ui-space(14px) [] .ui-space(4px) [] 0;
    border-top: 1px solid var(--surface-divider-color);
  }
  h4 {
    margin: 0 0 .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 500;
  }
  dl {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: .ui-control(32px) [];
    margin: 0;
    font-size: .ui-font(14px) [];
    font-variant-numeric: tabular-nums;
  }
  dt {
    display: flex;
    align-items: center;
    gap: .ui-space(9px) [];
  }
  .is-notes .restore-choices__icon {
    color: var(--resource-note-color);
  }
  .is-bookmarks .restore-choices__icon {
    color: var(--resource-bookmark-color);
  }
  .is-files .restore-choices__icon {
    color: var(--resource-file-color);
  }
  dd {
    display: flex;
    align-items: baseline;
    gap: .ui-space(9px) [];
    margin: 0;
    color: var(--desc-color);
  }
  dd b {
    /* ui-density-fixed: 按字号留两位数的宽度 */
    min-width: 2em;
    color: var(--text-color);
    font-size: .ui-font(16px) [];
    font-weight: 650;
    text-align: end;
  }
  // 矮窗口收紧左侧，恢复后的数量不被挡住。
  @media (max-height: 700px) and (min-width: 768px) {
    .restore-choices {
      padding-block: .ui-space(16px) [] .ui-space(10px) [];
    }
    .restore-choices__modes {
      gap: .ui-space(10px) [];
    }
    .restore-choices__modes :deep(.b-radio-option.b_btn) {
      padding-block: .ui-space(10px) [];
    }
    .restore-choices__note {
      margin-block: .ui-space(10px) [];
    }
    .restore-choices__after {
      padding-top: .ui-space(10px) [];
    }
    dl {
      min-height: .ui-control(28px) [];
    }
  }
  @media (max-width: 767px) {
    .restore-choices {
      min-height: auto;
      padding: 0;
      border: 0;
      overflow: visible;
    }
    .restore-choices__modes {
      gap: .ui-space(10px) [];
    }
    .restore-choices__modes :deep(.b-radio-option.b_btn) {
      padding: .ui-space(13px) [] .ui-space(16px) [];
    }
    .restore-choices__after {
      margin-top: .ui-space(14px) [];
      padding: .ui-space(12px) [] .ui-space(16px) [] .ui-space(8px) [];
      border: 0;
      border-radius: 14px;
      background: var(--workspace-canvas);
    }
  }
  @media (max-width: 340px) {
    .restore-choices__modes :deep(.restore-mode-art) {
      width: .ui-layout(60px) [];
      height: .ui-layout(48px) [];
    }
  }
</style>
