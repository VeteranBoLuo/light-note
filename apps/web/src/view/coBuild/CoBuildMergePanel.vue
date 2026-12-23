<template>
  <section ref="panelRef" class="co-build-merge">
    <h3>{{ t('coBuild.admin.mergeTitle') }}</h3>
    <CoBuildSearch v-model="keyword" height="40px" focus-on-mount :label="t('coBuild.admin.mergeSearch')" />
    <div class="co-build-merge__list">
      <BRadio
        v-if="options.length"
        v-model:value="targetId"
        variant="card"
        :options="options"
        :disabled="disabled"
        :aria-label="t('coBuild.admin.mergeTitle')"
      />
      <p v-else-if="candidates.state.loaded && !candidates.state.failed">{{ t('coBuild.admin.mergeEmpty') }}</p>
      <CoBuildListTail :list="candidates.state" @retry="candidates.retry" />
    </div>
    <div class="co-build-merge__actions">
      <span>{{ t('coBuild.admin.mergeHint') }}</span>
      <BButton type="secondary" :disabled="merging" @click="emit('close')">{{ t('common.cancel') }}</BButton>
      <BButton type="primary" :loading="merging" :disabled="disabled || !target" @click="confirmMerge">{{
        t('coBuild.admin.mergeSubmit')
      }}</BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    getFeatureRequestBoard,
    mergeFeatureRequest,
    type FeatureBoardItem,
    type FeatureRequestDetail,
  } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import CoBuildListTail from './CoBuildListTail.vue';
  import CoBuildSearch from './CoBuildSearch.vue';
  import type { CoBuildRun } from './coBuildActions';
  import { createList } from './useCoBuildLists';

  const props = defineProps<{ detail: FeatureRequestDetail; disabled: boolean; run: CoBuildRun }>();
  const emit = defineEmits<{ close: [] }>();
  const { t } = useI18n();
  const keyword = ref('');
  const targetId = ref('');
  const merging = ref(false);
  const panelRef = ref<HTMLElement | null>(null);
  const candidates = createList<FeatureBoardItem>(() => getFeatureRequestBoard(keyword.value.trim()));

  // 只列前几条，找不到再搜索。
  const shown = computed(() => candidates.state.items.filter((item) => item.id !== props.detail.id).slice(0, 6));
  const options = computed(() =>
    shown.value.map((item) => ({
      value: item.id,
      label: item.title,
      description: t(`coBuild.status.${item.progressStatus}`),
    })),
  );
  const target = computed(() => shown.value.find((item) => item.id === targetId.value));

  watch(keyword, (value, _previous, onCleanup) => {
    const timer = window.setTimeout(() => void candidates.load(), value.trim() ? 300 : 0);
    onCleanup(() => window.clearTimeout(timer));
  });
  // 候选出来后面板会变长，把整块带进视野，不用再往下找「合并」。
  onMounted(async () => {
    await candidates.load();
    await nextTick();
    panelRef.value?.scrollIntoView({ block: 'nearest' });
  });
  onBeforeUnmount(candidates.reset);

  function confirmMerge() {
    const { id, title } = props.detail;
    const into = target.value;
    if (!into) return;
    Alert.alert({
      title: t('coBuild.admin.mergeConfirmTitle'),
      content: t('coBuild.admin.mergeConfirm', { title, target: into.title }),
      okText: t('coBuild.admin.mergeSubmit'),
      onOk: async () => {
        merging.value = true;
        const merged = await props.run(
          id,
          () => mergeFeatureRequest(id, into.id),
          '合并产品建议',
          t('coBuild.admin.merged'),
        );
        merging.value = false;
        if (merged) emit('close');
      },
    });
  }
</script>

<style scoped lang="less">
  .co-build-merge {
    scroll-margin-block: var(--ui-space-40, 40px);
  }
  h3 {
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
    line-height: 1.6;
  }
  .co-build-merge__list {
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-6, 6px);
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-content);

    > p {
      margin: 0;
      padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
    }
    // 标题在左、状态在右，选中只换底色。
    :deep(.b-radio-options) {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    :deep(.b-radio-option.b_btn) {
      min-height: var(--ui-control-42, 42px);
      padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
      border: 0;
      border-radius: 9px;
      box-shadow: none;
    }
    :deep(.b-radio-option__body) {
      display: flex;
      flex: 1;
      align-items: baseline;
      gap: var(--ui-space-12, 12px);
    }
    :deep(.b-radio-option__body strong) {
      flex: 1;
      min-width: 0;
      font-weight: 400;
    }
    :deep(.is-selected strong) {
      color: var(--workspace-purple-text);
      font-weight: var(--scene-strong);
    }
    :deep(.b-radio-option__body small) {
      flex: none;
    }
    :deep(.b-radio-option__indicator) {
      display: none;
    }
  }
  .co-build-merge__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-12, 12px);

    > span {
      flex: 1 1 var(--ui-layout-200, 200px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
      text-align: right;
    }
    .b_btn {
      height: var(--ui-control-36, 36px);
      padding: 0 var(--ui-space-16, 16px);
      border-radius: 10px;
      font-weight: var(--scene-strong);
    }
  }
</style>
