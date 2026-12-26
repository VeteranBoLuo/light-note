<template>
  <section
    v-if="findVisible"
    ref="rootRef"
    class="preview-find"
    role="search"
    :aria-label="t('cloudSpace.previewPanel.findInFile')"
    @keydown.stop="handleKeydown"
  >
    <label :for="inputId" class="preview-find__label">{{ t('cloudSpace.previewPanel.findInFile') }}</label>
    <BInput
      :id="inputId"
      ref="inputRef"
      v-model:value="query"
      class="preview-find__input"
      :placeholder="t('cloudSpace.previewPanel.findInFile')"
      clearable
    />
    <span class="preview-find__count" role="status" :class="{ 'is-empty': query && !searching && !matches.length }">
      {{ statusText }}
    </span>
    <div class="preview-find__actions">
      <BButton size="small" :disabled="searching || !matches.length" @click="move(-1)">{{
        t('noteDetail.editor.findPrevious')
      }}</BButton>
      <BButton size="small" :disabled="searching || !matches.length" @click="move(1)">{{
        t('noteDetail.editor.findNext')
      }}</BButton>
      <BButton
        size="small"
        class="preview-find__close"
        :aria-label="t('cloudSpace.previewPanel.closeFind')"
        @click="closeFind"
      >
        <SvgIcon :src="icon.common.close" size="16" />
      </BButton>
    </div>
    <span v-if="detail" class="preview-find__detail" :title="detailTitle || detail">{{ detail }}</span>
  </section>
</template>

<script lang="ts">
  export interface PreviewFindExpose {
    readonly findVisible: boolean;
    openFind: () => Promise<void> | undefined;
    closeFind: () => boolean;
  }
</script>

<script setup lang="ts" generic="T">
  import { computed, nextTick, onBeforeUnmount, readonly, ref, shallowRef, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  /** 文件预览共用的查找条：只管输入、计数和切换，怎么找、怎么定位由各类预览提供。 */
  const props = defineProps<{
    search: (query: string) => T[];
    /** 还没输入时说明查找范围。 */
    hint?: string;
    /** 查找条下方的补充说明，例如当前结果的位置。 */
    detail?: string;
    detailTitle?: string;
    /** 打开前的焦点已经不在时，关闭后把焦点交给正文。 */
    content?: HTMLElement | null;
  }>();
  const emit = defineEmits<{ change: [matches: T[], index: number] }>();
  const { t } = useI18n();
  const inputId = `preview-find-${useId()}`;
  const rootRef = ref<HTMLElement>();
  const inputRef = ref<{ focus: () => void; select: () => void }>();
  const findVisible = ref(false);
  const query = ref('');
  const searching = ref(false);
  const matches = shallowRef<T[]>([]);
  const activeIndex = ref(0);
  let previousFocus: HTMLElement | null = null;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  const statusText = computed(() => {
    if (searching.value) return t('cloudSpace.previewPanel.findSearching');
    if (!query.value) return props.hint || '';
    return matches.value.length
      ? `${activeIndex.value + 1} / ${matches.value.length}`
      : t('cloudSpace.previewPanel.findNoMatch');
  });

  function show(next: T[], index = 0) {
    matches.value = next;
    activeIndex.value = index;
    emit('change', next, index);
  }

  function cancelSearch() {
    clearTimeout(searchTimer);
    searchTimer = undefined;
    searching.value = false;
  }

  function search() {
    cancelSearch();
    show(props.search(query.value));
  }

  function move(direction: number) {
    const total = matches.value.length;
    if (total) show(matches.value, (activeIndex.value + direction + total) % total);
  }

  async function openFind() {
    if (!findVisible.value) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      findVisible.value = true;
    }
    await nextTick();
    if (!findVisible.value) return;
    search();
    inputRef.value?.focus();
    inputRef.value?.select();
  }

  function closeFind() {
    if (!findVisible.value) return false;
    const preview = rootRef.value?.closest('.fullscreen-preview');
    const focus = previousFocus;
    findVisible.value = false;
    cancelSearch();
    show([]);
    void nextTick(() => {
      if (focus?.isConnected && preview?.contains(focus)) focus.focus();
      else props.content?.focus({ preventScroll: true });
    });
    return true;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) closeFind();
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      if (searchTimer) search();
      else move(event.shiftKey ? -1 : 1);
    }
  }

  watch(query, () => {
    clearTimeout(searchTimer);
    searching.value = Boolean(query.value.trim());
    searchTimer = setTimeout(search, 120);
  });
  onBeforeUnmount(() => {
    cancelSearch();
    if (findVisible.value) show([]);
  });
  defineExpose({ findVisible: readonly(findVisible), openFind, closeFind });
</script>

<style scoped>
  .preview-find {
    position: relative;
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    box-sizing: border-box;
    width: 100%;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--border-color);
    background: var(--background-color);
    color: var(--text-color);
  }
  .preview-find__input {
    flex: 1 1 var(--ui-layout-88, 88px);
    min-width: 0;
    max-width: var(--ui-layout-420, 420px);
  }
  .preview-find__label {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    white-space: nowrap;
  }
  .preview-find__actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .preview-find__count,
  .preview-find__detail {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .preview-find__count {
    /* 预留计数宽度，9 / 10 变成 10 / 10 时按钮不移位。 */
    min-width: var(--ui-layout-56, 56px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .preview-find__count.is-empty {
    color: var(--error-color);
  }
  .preview-find__detail {
    flex-basis: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :global(html.light-note-mobile-rendering .preview-find__actions .b_btn) {
    position: relative;
    height: var(--ui-control-32, 32px);
    line-height: var(--ui-control-32, 32px);
  }
  /* 关闭按钮只有图标，外观不变，点击区域扩到 44px。 */
  :global(html.light-note-mobile-rendering .preview-find__close.b_btn::after) {
    content: '';
    position: absolute;
    inset: calc((100% - 44px) / 2);
  }
</style>
