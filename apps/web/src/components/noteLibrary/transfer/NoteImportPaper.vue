<template>
  <div ref="scrollRef" v-auto-scrollbar class="note-import-paper">
    <article>
      <p class="note-import-paper__meta">
        <SvgIcon
          v-if="!folder"
          :class="{ 'is-markdown': item.type === 'markdown' }"
          :src="item.type === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml"
          size="16"
          aria-hidden="true"
        />
        <span>{{ meta || item.sourceName.split('/').join(' / ') }}</span>
      </p>
      <div v-if="editable" class="note-import-paper__title is-editable">
        <BInput
          ref="titleRef"
          type="textarea"
          :rows="1"
          :value="item.title"
          :maxlength="255"
          submit-on-enter
          :aria-label="t('noteTransfer.noteTitle')"
          @input="onTitle"
          @enter="blurTitle"
          @focusout="emit('titleBlur')"
        />
        <SvgIcon :src="icon.card_edit" size="16" aria-hidden="true" />
      </div>
      <h2 v-else class="note-import-paper__title">{{ item.title }}</h2>
      <ul v-if="item.tags?.length" class="note-import-paper__tags">
        <li v-for="tag in item.tags" :key="tag"
          ><BChip tone="tag">{{ tag }}</BChip></li
        >
      </ul>

      <p v-if="folder" class="note-import-paper__muted">
        {{ keepFolders ? t('noteTransfer.folderPage', { count: folder.count }) : t('noteTransfer.folderFlat') }}
      </p>
      <div v-else-if="item.status === 'failed'" class="note-import-paper__failed">
        <strong>{{ t('noteTransfer.cannotImportTitle', { reason: t(noteImportErrorKey(item.errorCode)) }) }}</strong>
        <span>{{ t('noteTransfer.cannotImportHint') }}</span>
      </div>
      <template v-else>
        <div v-for="notice in notices" :key="notice.code" class="note-import-paper__notice">
          <strong>{{ t(`noteTransfer.attention.${notice.code}`, { count: notice.count }) }}</strong>
          <span v-if="notice.sources.length" class="note-import-paper__sources">{{ notice.sources.join('、') }}</span>
          <small>{{ t(`noteTransfer.notice.${notice.code}`) }}</small>
        </div>
        <BLoading v-if="loading" delayed inline loading :title="t('common.loading')" />
        <div v-else-if="failed" class="note-import-paper__retry" role="alert">
          <span>{{ t('noteTransfer.previewFailed') }}</span>
          <BButton type="text" @click="load">{{ t('common.retry') }}</BButton>
        </div>
        <div
          v-else-if="html"
          ref="bodyRef"
          v-mermaid
          class="note-import-paper__body note-rich-content"
          @click="onBodyClick"
          v-html="html"
        />
        <p v-else class="note-import-paper__muted">{{ t('noteTransfer.emptyBody') }}</p>
      </template>
    </article>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { NoteImportItem } from '@lightnote/shared/note-transfer';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useNoteCodeHighlight } from '@/composables/useNoteCodeHighlight';
  import icon from '@/config/icon';
  import { useNoteImportStore } from '@/store';
  import { normalizeNoteContentResourceUrls, noteContentToHtml } from '@/utils/common';
  import { handleNoteAnchorActivation } from '@/utils/noteAnchors';
  import { noteImportErrorKey } from '@/utils/noteImportError';
  import { noteImportAttention } from '@/utils/noteImportPresentation';
  import { scrollIntoContainer } from '@/utils/scrolling';

  /** 导入后的样子：标题、标签和正文都按笔记本身的排版显示。 */
  const props = defineProps<{
    taskId: string;
    item: NoteImportItem;
    editable?: boolean;
    keepFolders?: boolean;
    folder?: { count: number } | null;
    /** 代替来源路径显示的一行说明。 */
    meta?: string;
  }>();
  const emit = defineEmits<{ title: [value: string]; titleBlur: []; navigate: [itemId: string] }>();
  const { t } = useI18n();
  const store = useNoteImportStore();
  const scrollRef = ref<HTMLElement | null>(null);
  const bodyRef = ref<HTMLElement | null>(null);
  const titleRef = ref<InstanceType<typeof BInput> | null>(null);
  const html = ref('');
  const loading = ref(false);
  const failed = ref(false);
  const notices = computed(() => noteImportAttention(props.item));
  useNoteCodeHighlight(bodyRef, html);

  const LINK = 'https://note-import.invalid/note/';
  let sequence = 0;
  async function load() {
    const current = ++sequence;
    html.value = '';
    failed.value = false;
    loading.value = !props.folder && props.item.status !== 'failed';
    if (!loading.value) return;
    try {
      const result = await store.call<{ content: string; type: string }>('preview', {
        id: props.taskId,
        itemId: props.item.id,
      });
      const rendered = await noteContentToHtml(normalizeNoteContentResourceUrls(result.content), result.type);
      if (current === sequence) html.value = rendered;
    } catch {
      if (current === sequence) failed.value = true;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  /** 标题可能很长，输入框跟着内容长高，不出现内部滚动条。 */
  function fitTitle() {
    const element = titleRef.value?.inputEl;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }
  function onTitle(value: string) {
    emit('title', value.replace(/[\r\n]+/g, ' '));
    void nextTick(fitTitle);
  }
  const blurTitle = () => titleRef.value?.inputEl?.blur();

  /** 指向同一批笔记的链接直接切到那一篇，外部网页在新窗口打开。 */
  function onBodyClick(event: MouseEvent) {
    const jumped = handleNoteAnchorActivation(event, bodyRef.value, (target) => {
      if (scrollRef.value) scrollIntoContainer(scrollRef.value, target, 24);
    });
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (jumped || !link) return;
    event.preventDefault();
    if (link.href.startsWith(LINK)) emit('navigate', link.href.slice(LINK.length));
    else if (/^https?:$/.test(link.protocol)) window.open(link.href, '_blank', 'noopener,noreferrer');
  }

  watch(
    () => `${props.taskId}:${props.item.id}`,
    async () => {
      void load();
      await nextTick();
      if (scrollRef.value) scrollRef.value.scrollTop = 0;
      fitTitle();
    },
    { immediate: true },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-paper {
    min-width: 0;
    min-height: 0;
    padding: .ui-space(24px) [] .ui-space(28px) [] 0;
    overflow: auto;
    background: var(--workspace-canvas);
  }
  article {
    box-sizing: border-box;
    max-width: .ui-layout(640px) [];
    min-height: 100%;
    margin: 0 auto;
    padding: .ui-space(26px) [] .ui-space(40px) [] .ui-space(44px) [];
    border-radius: 14px 14px 0 0;
    background: var(--workspace-content);
    box-shadow:
      0 1px 2px rgba(31, 26, 74, 0.04),
      0 14px 40px -18px rgba(42, 34, 96, 0.2);
  }
  .note-import-paper__meta {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(7px) [];
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .note-import-paper__meta > :first-child:not(:last-child) {
    flex: none;
    margin-top: .ui-space(2px) [];
    color: var(--workspace-note-stat);
  }
  .note-import-paper__meta > .is-markdown:first-child {
    color: var(--note-format-markdown-color);
  }
  .note-import-paper__title {
    margin: .ui-space(12px) [] 0 .ui-space(14px) [];
    font-family: 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif;
    font-size: .ui-font(27px) [];
    font-weight: 700;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .note-import-paper__title.is-editable {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    margin-inline: calc(-1 * .ui-space(10px) []);
    padding: .ui-space(2px) [] .ui-space(10px) [];
    border: 1px solid transparent;
    border-radius: 9px;
    color: var(--desc-color);
  }
  .note-import-paper__title.is-editable:focus-within {
    border-color: var(--bl-input-focus-border-color);
    background: var(--bl-input-bg-color);
  }
  .note-import-paper__title > :last-child:not(:first-child) {
    flex: none;
  }
  .note-import-paper__title :deep(.input-container) {
    flex: 1;
    min-width: 0;
  }
  .note-import-paper__title :deep(.b-textarea) {
    display: block;
    width: 100%;
    min-height: 0;
    /* 只在这里覆盖输入框自带的内边距，让标题和正文左对齐。 */
    padding: 0 !important;
    overflow: hidden;
    border: 0;
    outline: 0;
    background: none;
    box-shadow: none;
    color: var(--text-color);
    font: inherit;
    resize: none;
  }
  .note-import-paper__tags {
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(6px) [];
    margin: 0 0 .ui-space(16px) [];
    padding: 0;
    list-style: none;
  }
  .note-import-paper__muted {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.7;
  }
  .note-import-paper__failed,
  .note-import-paper__notice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: .ui-space(4px) [];
    margin-bottom: .ui-space(14px) [];
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border-radius: 10px;
    background: var(--chip-pending-bg);
    font-size: .ui-font(14px) [];
    line-height: 1.6;
  }
  .note-import-paper__failed {
    background: var(--chip-danger-bg);
  }
  .note-import-paper__failed strong {
    color: var(--danger-color);
    font-weight: 600;
  }
  .note-import-paper__notice strong {
    color: var(--chip-pending-fg);
    font-weight: 600;
  }
  .note-import-paper__sources {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow-wrap: anywhere;
  }
  .note-import-paper__notice small {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .note-import-paper__retry {
    display: flex;
    align-items: center;
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
  }
  .note-import-paper__body {
    /* ui-density-fixed: 正文阅读字号不随界面密度变化 */
    font-size: 15px;
    line-height: 1.85;
    overflow-wrap: anywhere;
  }
  .note-import-paper__body {
    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      /* ui-density-fixed: 随正文字号变化 */
      margin: 1.2em 0 0.4em;
      line-height: 1.5;
    }
    :deep(h1) {
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 1.45em;
    }
    :deep(h2) {
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 1.28em;
    }
    :deep(h3) {
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 1.14em;
    }
    :deep(h4) {
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 1.05em;
    }
    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(blockquote),
    :deep(pre) {
      /* ui-density-fixed: 随正文字号变化 */
      margin: 0 0 0.7em;
    }
    :deep(ul),
    :deep(ol) {
      /* ui-density-fixed: 随正文字号变化 */
      padding-inline-start: 1.5em;
    }
    :deep(blockquote) {
      /* ui-density-fixed: 随正文字号变化 */
      padding: 0.1em 0 0.1em 1em;
      border-inline-start: 3px solid var(--primary-color);
      color: var(--desc-color);
    }
    :deep(blockquote > :last-child) {
      margin-bottom: 0;
    }
    :deep(> :first-child) {
      margin-top: 0;
    }
    :deep(img),
    :deep(video) {
      max-width: 100%;
      height: auto;
      border-radius: 10px;
    }
    :deep(img[src='']),
    :deep(img:not([src])) {
      display: none;
    }
    :deep(table) {
      display: block;
      max-width: 100%;
      overflow: auto;
    }
    :deep(pre) {
      /* ui-density-fixed: 随正文字号变化 */
      padding: 0.9em 1em;
      overflow: auto;
      border-radius: 10px;
      background: var(--workspace-canvas);
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 0.88em;
      line-height: 1.7;
    }
    :deep(a) {
      color: var(--workspace-purple-text);
    }
    :deep(a[href^='https://note-import.invalid/note/']) {
      display: inline-block;
      max-width: 100%;
      /* ui-density-fixed: 随正文字号变化 */
      padding: 0 0.65em;
      border: 1px solid color-mix(in srgb, var(--primary-color) 26%, transparent);
      border-radius: 99px;
      background: color-mix(in srgb, var(--primary-color) 8%, transparent);
      /* ui-density-fixed: 随正文字号变化 */
      font-size: 0.94em;
      line-height: 1.65;
      text-decoration: none;
    }
  }
  @media (max-width: 767px) {
    .note-import-paper {
      flex: 1;
      padding: 0;
      background: var(--workspace-content);
    }
    article {
      max-width: none;
      padding: .ui-space(18px) [] .ui-space(20px) [] .ui-space(40px) [];
      border-radius: 0;
      box-shadow: none;
    }
    .note-import-paper__title {
      font-size: .ui-font(24px) [];
    }
  }
</style>
