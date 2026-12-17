<template>
  <section class="choices">
    <div class="head">
      <BButton v-if="!listsOnly" :type="lists ? 'text' : 'soft'" @click="lists = false">{{
        t(allowFile ? 'assistant.materials' : 'assistant.files')
      }}</BButton>
      <BButton v-if="!destination" :type="lists ? 'soft' : 'text'" @click="lists = true">{{
        t('assistant.lists')
      }}</BButton>
      <BButton type="text" class="back" @click="emit('close')">{{
        t(destination ? 'assistant.discard' : 'assistant.back')
      }}</BButton>
    </div>
    <p>{{ t(destination ? 'assistant.destinationHint' : lists ? 'assistant.listHint' : 'assistant.fileHint') }}</p>
    <p v-if="!lists && allowFile">{{ t('assistant.cloudHint') }}</p>
    <BInput
      v-if="!lists"
      v-model:value="keyword"
      :placeholder="t(allowFile ? 'assistant.materialSearch' : 'assistant.search')"
      allow-clear
    />
    <p v-if="failed || (!lists && searchFailed)" role="alert"
      >{{ t('assistant.materialError') }}
      <BButton type="text" @click="load">{{ t('common.retry') }}</BButton>
    </p>
    <p v-else-if="loading || listLoading" v-show="sourcesHint" role="status">{{ sourcesHint }}</p>
    <div v-else class="rows">
      <template v-if="lists">
        <BButton
          v-for="item in options"
          :key="item.id"
          type="text"
          class="option"
          :disabled="destination?.busy || destination?.id === item.id"
          @click="pick({ kind: 'list', id: item.id, title: item.name })"
          ><span
            ><bdi>{{ item.name }}</bdi
            ><small v-if="destination">{{ item.id }}</small></span
          ></BButton
        >
        <p v-if="!options.length">{{ t('assistant.none') }}</p>
      </template>
      <template v-else>
        <BButton
          v-for="item in results"
          :key="resourceItemKey(item)"
          type="text"
          class="option"
          :disabled="choosing"
          @click="choose(item)"
        >
          <small>{{ t('assistant.' + item.type) }}</small>
          <span
            >{{ item.title }}<small v-if="item.path">{{ item.path }}</small></span
          >
        </BButton>
        <p v-if="!results.length">{{ t('assistant.none') }}</p>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getTodoLists, type TodoList } from '@/api/todoApi';
  import { selectMaterial } from '@/api/assistantStatus';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import {
    useResourcePickerSearch,
    resourceItemKey,
    type ResourcePickerItem,
  } from '@/composables/useResourcePickerSearch';
  import type { Source } from './useAssistant';
  const props = defineProps<{
    policyRevision: number;
    listsOnly: boolean;
    selected: Source[];
    allowFile: boolean;
    destination?: { id?: string; busy: boolean };
  }>();
  const emit = defineEmits<{ picked: [value: Source]; close: [] }>();
  const { t } = useI18n();
  const lists = ref(props.listsOnly);
  const options = ref<TodoList[]>([]);
  const keyword = ref('');
  const listLoading = ref(false),
    choosing = ref(false),
    failed = ref(false);
  const { search, searchNow, results, loading, debouncing, reset, searchFailed } = useResourcePickerSearch({
    allowedTypes: () => (props.allowFile ? ['note', 'bookmark', 'file'] : ['note', 'bookmark']),
    fileExtensions: () => (props.allowFile ? ['txt', 'md', 'markdown'] : undefined),
    perType: 10,
    limit: 30,
    excludeKeys: () => props.selected.flatMap((s) => (s.kind === 'material' ? [resourceItemKey(s.ref)] : [])),
  });
  const sourcesHint = useLoadingHint(() => listLoading.value || (loading.value && !debouncing.value), 'assistant.loading');
  let seq = 0;
  const controller = new AbortController();
  async function load() {
    const ticket = ++seq;
    reset();
    failed.value = false;
    choosing.value = listLoading.value = false;
    if (!lists.value) return searchNow(keyword.value);
    listLoading.value = true;
    try {
      const response = await getTodoLists();
      if (ticket !== seq) return;
      if (response?.status !== 200 || !Array.isArray(response.data?.items)) throw Error();
      options.value = response.data.items;
    } catch {
      if (ticket === seq) failed.value = true;
    } finally {
      if (ticket === seq) listLoading.value = false;
    }
  }
  watch(lists, load, { immediate: true });
  watch(keyword, (v) => {
    seq++;
    choosing.value = false;
    failed.value = false;
    search(v);
  });
  onBeforeUnmount(() => {
    seq++;
    controller.abort();
    reset();
  });
  function pick(source: Source) {
    emit('picked', source);
  }
  async function choose(item: ResourcePickerItem) {
    if (
      choosing.value ||
      (item.type !== 'note' && item.type !== 'bookmark' && !(props.allowFile && item.type === 'file'))
    )
      return;
    choosing.value = true;
    const ticket = ++seq;
    try {
      const data = await selectMaterial({ type: item.type, id: item.id }, props.policyRevision, controller.signal);
      if (ticket === seq) pick({ kind: 'material', ...data });
    } catch {
      if (ticket === seq) failed.value = true;
    } finally {
      if (ticket === seq) choosing.value = false;
    }
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .choices {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px) [];
    padding: .ui-space(16px) [] 0;
    box-sizing: border-box;
  }
  p,
  small {
    margin: 0;
    color: var(--desc-color);
    line-height: 1.6;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(6px) [];
  }
  .back {
    margin-left: auto;
  }
  .rows {
    min-height: 0;
    overflow: auto;
  }
  .option.b_btn {
    display: flex;
    text-align: left;
    justify-content: flex-start;
    align-items: baseline;
    gap: .ui-space(12px) [];
    color: var(--text-color);
    width: 100%;
    height: auto;
    padding: .ui-space(12px) [] 0;
    line-height: 1.6;
    white-space: normal;
    overflow-wrap: anywhere;
    border-bottom: 1px solid var(--surface-divider-color);
    border-radius: 0;
  }
  .option small {
    display: block;
    flex: none;
  }
</style>
