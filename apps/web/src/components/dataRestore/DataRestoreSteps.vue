<template>
  <section class="restore-steps">
    <h4>{{ t(done ? 'dataRestore.stepsDone' : 'dataRestore.stepsRunning') }}</h4>
    <ul>
      <li v-for="step in steps" :key="step.kind">
        <NoteImportMark :mark="step.mark" />
        <span>{{ step.name }}</span>
        <small>{{ step.count }}</small>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import NoteImportMark from '@/components/noteLibrary/transfer/NoteImportMark.vue';
  import useDataRestoreStore from '@/store/dataRestore';
  import type { RestoreStep } from '@/utils/dataRestore/run';

  /** 恢复中和结束后，每类资料各完成了多少；顺序就是实际执行的顺序。 */
  const props = defineProps<{ done: boolean }>();
  const store = useDataRestoreStore();
  const { t } = useI18n();
  const ORDER: RestoreStep[] = ['bookmarks', 'files', 'notes', 'trash'];

  const steps = computed(() => {
    const { progress, result } = store;
    if (!progress) return [];
    const kinds = ORDER.filter((kind) => progress[kind].total);
    const current = kinds.find((kind) => progress[kind].done < progress[kind].total);
    return kinds.map((kind) => {
      const { done, total } = progress[kind];
      const failed = result?.failures.filter((item) => item.key && item.kind === kind).length || 0;
      const finished = done >= total;
      const amount = (count: number | string) => t('dataRestore.items', { count }, Number(count) || 2);
      return {
        kind,
        name: t(kind === 'trash' ? 'dataRestore.tab.extra' : `dataRestore.kind.${kind}`),
        mark:
          failed || (props.done && !finished)
            ? ('failed' as const)
            : finished
              ? ('done' as const)
              : kind === current
                ? ('current' as const)
                : ('waiting' as const),
        count: failed
          ? amount(`${done - failed} / ${total}`)
          : finished
            ? amount(total)
            : kind === current || done
              ? amount(`${done} / ${total}`)
              : t('dataRestore.waiting'),
      };
    });
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .restore-steps {
    box-sizing: border-box;
    padding: .ui-space(22px) [] .ui-space(20px) [];
    border-inline-end: 1px solid var(--surface-divider-color);
    overflow: auto;
  }
  h4 {
    margin: 0 .ui-space(4px) [] .ui-space(12px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    min-height: .ui-control(46px) [];
    padding: 0 .ui-space(4px) [];
    font-size: .ui-font(15px) [];
  }
  li > span:nth-child(2) {
    flex: 1;
  }
  small {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 767px) {
    .restore-steps {
      flex: none;
      border: 0;
      padding: .ui-space(16px) [] .ui-space(20px) [];
    }
  }
</style>
