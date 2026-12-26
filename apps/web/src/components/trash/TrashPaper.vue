<template>
  <article ref="scrollRef" v-auto-scrollbar class="trash-paper" tabindex="0" :aria-label="t('trash.preview')">
    <p class="trash-paper__type" :class="`is-${item.resourceType}`">
      <SvgIcon v-if="item.resourceType !== 'file'" :src="typeIcon" size="18" aria-hidden="true" />
      {{ t(`trash.${item.resourceType}`) }}
      <span v-if="item.resourceType === 'file'">{{ trashSummary(item, t) }}</span>
    </p>
    <h2 :class="{ 'is-file': item.resourceType === 'file' }">{{ item.name || '-' }}</h2>

    <template v-if="item.resourceType === 'bookmark'">
      <a v-if="safeUrl" class="trash-paper__link" :href="safeUrl" target="_blank" rel="noopener noreferrer">
        <span>{{ item.url }}</span>
        <SvgIcon :src="icon.noteTree.openPage" size="16" aria-hidden="true" />
      </a>
      <div v-if="item.summary" class="trash-paper__body is-plain">{{ item.summary }}</div>
    </template>

    <div v-else-if="failed" class="trash-paper__body trash-paper__failed" role="alert">
      <span>{{ t('trash.previewFailed') }}</span>
      <BButton type="text" @click="retry">{{ t('common.retry') }}</BButton>
    </div>

    <template v-else-if="item.resourceType === 'file'">
      <img
        v-if="picture"
        class="trash-paper__image"
        :src="picture"
        :alt="t('trash.imageAlt', { name: item.name || '-' })"
        @error="brokenUrl = picture"
      />
      <BLoading v-else-if="loading" delayed inline loading :title="t('common.loading')" />
      <div v-else class="trash-paper__file">
        <SvgIcon :src="fileIcon" size="72" aria-hidden="true" />
      </div>
      <p v-if="!isImage || (!picture && !loading)" class="trash-paper__muted is-centered">{{ t('trash.fileHint') }}</p>
    </template>

    <div v-else class="trash-paper__body">
      <BLoading v-if="loading" delayed inline loading :title="t('common.loading')" />
      <template v-else-if="item.resourceType === 'todo'">
        <p v-if="preview?.description" class="trash-paper__description">{{ preview.description }}</p>
        <ul v-if="preview?.checklist?.length" class="trash-paper__checklist">
          <li v-for="(entry, index) in preview.checklist" :key="index" :class="{ 'is-done': entry.done }">
            <SvgIcon
              :src="entry.done ? icon.todoWorkspace.checkSquare : icon.todoWorkspace.square"
              size="18"
              :aria-label="t(entry.done ? 'trash.todoDone' : 'trash.todoOpen')"
            />
            <span>{{ entry.text }}</span>
          </li>
        </ul>
        <p class="trash-paper__muted">{{ trashTodoMeta(item, t) }}</p>
      </template>
      <DrawingNoteEditor
        v-else-if="preview?.noteType === 'drawing'"
        class="trash-paper__drawing"
        :content="preview.content || ''"
        :title="item.name || ''"
        :note-id="item.id"
        readonly
      />
      <div
        v-else-if="html"
        ref="contentRef"
        class="trash-paper__rich note-rich-content"
        @click="handleContentClick"
        v-html="html"
        v-mermaid
      />
      <p v-else class="trash-paper__muted">{{ t('trash.emptyNote') }}</p>
    </div>
  </article>
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useNoteCodeHighlight } from '@/composables/useNoteCodeHighlight';
  import { useTrashPreview } from '@/composables/useTrashPreview';
  import { getCloudFileCategory } from '@/constants/cloudFileCategory';
  import { getFileIcon } from '@/utils/fileIcon';
  import { handleNoteAnchorActivation } from '@/utils/noteAnchors';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import { trashSummary, trashTodoMeta, type TrashItem } from '@/utils/trashPresentation';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  /** 只读查看已删除的内容，帮助确认是不是要找的那一条。 */
  const props = defineProps<{ item: TrashItem }>();
  const { t } = useI18n();
  const DrawingNoteEditor = defineAsyncComponent(
    () => import('@/components/noteLibrary/drawing/DrawingNoteEditor.vue'),
  );
  const { preview, html, loading, failed, retry } = useTrashPreview(() => props.item);
  const scrollRef = ref<HTMLElement | null>(null);
  const contentRef = ref<HTMLElement | null>(null);
  const brokenUrl = ref('');
  useNoteCodeHighlight(contentRef, html);
  const typeIcon = computed(() => {
    const type = props.item.resourceType;
    return type === 'todo' ? icon.todoWorkspace.checkSquare : icon.resource[type];
  });
  const file = computed(() => ({ fileName: props.item.name, fileType: props.item.fileType }));
  const fileIcon = computed(() => getFileIcon(file.value));
  const isImage = computed(() => getCloudFileCategory(file.value) === 'image');
  // 原图返回前先用列表缩略图；视频和 PDF 只有缩略图。
  const picture = computed(
    () => [preview.value?.imageUrl, props.item.imagePreview?.url].find((url) => url && url !== brokenUrl.value) || '',
  );
  const safeUrl = computed(() => (/^https?:\/\//i.test(props.item.url || '') ? props.item.url : ''));
  /** 正文链接在新窗口打开；指向轻笺内部资料的引用在恢复前不可用。 */
  function handleContentClick(event: MouseEvent) {
    const jumped = handleNoteAnchorActivation(event, contentRef.value, (target) => {
      if (scrollRef.value) scrollIntoContainer(scrollRef.value, target, 24);
    });
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (jumped || !link) return;
    event.preventDefault();
    if (/^https?:$/.test(link.protocol)) window.open(link.href, '_blank', 'noopener,noreferrer');
  }
  watch(
    () => props.item.key,
    async () => {
      brokenUrl.value = '';
      await nextTick();
      if (scrollRef.value) scrollRef.value.scrollTop = 0;
    },
  );
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-paper {
    flex: 1;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    padding: .ui-space(30px) [] .ui-space(40px) [] var(--trash-paper-inset, .ui-space(48px) []);
    overflow: auto;
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    background: var(--workspace-content);
    box-shadow:
      0 1px 2px rgba(61, 53, 148, 0.05),
      0 12px 36px rgba(61, 53, 148, 0.08);
    color: var(--text-color);
  }
  html[data-theme='night'] .trash-paper {
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.24);
  }
  .trash-paper__type {
    display: flex;
    align-items: center;
    gap: .ui-space(7px) [];
    margin: 0;
    color: var(--workspace-purple-text);
    font-size: .ui-font(13px) [];
    font-weight: 600;
    line-height: 1.55;
  }
  .trash-paper__type.is-note {
    color: var(--workspace-note-text);
  }
  .trash-paper__type.is-file {
    color: var(--workspace-file-text);
  }
  .trash-paper__type.is-todo {
    color: var(--chip-todo-fg);
  }
  .trash-paper__type span {
    color: var(--desc-color);
    font-weight: 400;
  }
  h2 {
    margin: .ui-space(10px) [] 0 0;
    font-family: 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif;
    font-size: .ui-font(28px) [];
    font-weight: 700;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  h2.is-file {
    font-family: inherit;
    font-size: .ui-font(22px) [];
    font-weight: 650;
  }
  .trash-paper__body {
    margin-top: .ui-space(20px) [];
    padding-top: .ui-space(20px) [];
    border-top: 1px solid var(--workspace-divider);
    /* ui-density-fixed: 正文阅读字号不随界面密度变化 */
    font-size: 15px;
    line-height: 1.85;
    overflow-wrap: anywhere;
  }
  .trash-paper__body.is-plain,
  .trash-paper__description {
    white-space: pre-wrap;
  }
  .trash-paper__body p {
    margin: 0;
  }
  .trash-paper__body .trash-paper__description,
  .trash-paper__checklist {
    margin: 0 0 .ui-space(14px) [];
  }
  .trash-paper__muted,
  .trash-paper__failed {
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
  }
  .trash-paper__failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }
  .trash-paper__muted.is-centered {
    margin: .ui-space(14px) [] 0 0;
    font-size: .ui-font(13px) [];
    text-align: center;
  }
  .trash-paper__link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(18px) [];
    padding: .ui-space(12px) [] .ui-space(14px) [];
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    color: var(--workspace-purple-text);
    font-size: .ui-font(14px) [];
    line-height: 1.6;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .trash-paper__link > :last-child {
    flex: none;
    color: var(--desc-color);
  }
  .trash-paper__image {
    display: block;
    max-width: 100%;
    /* ui-density-fixed: 图片按视口高度完整显示 */
    max-height: min(62vh, 640px);
    margin: .ui-space(18px) [] auto 0;
    border-radius: 12px;
    background: var(--workspace-canvas);
  }
  .trash-paper__file {
    display: grid;
    place-items: center;
    margin-top: .ui-space(18px) [];
    padding: .ui-space(44px) [] .ui-space(20px) [];
    border-radius: 12px;
    background: var(--workspace-canvas);
  }
  .trash-paper__checklist {
    padding: 0;
    list-style: none;
  }
  .trash-paper__checklist li {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(8px) [];
    padding-block: .ui-space(3px) [];
  }
  .trash-paper__checklist li > :first-child {
    flex: none;
    margin-top: .ui-space(5px) [];
    color: var(--desc-color);
  }
  .trash-paper__checklist .is-done {
    color: var(--desc-color);
  }
  .trash-paper__drawing {
    /* ui-density-fixed: 画布按视口高度显示 */
    height: min(56vh, 560px);
  }
  .trash-paper__rich {
    :deep(> :first-child) {
      margin-top: 0;
    }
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
    :deep(img),
    :deep(video) {
      max-width: 100%;
      height: auto;
      border-radius: 8px;
    }
    :deep(blockquote) {
      /* ui-density-fixed: 随正文字号变化 */
      padding: 0.1em 0 0.1em 1em;
      border-inline-start: 3px solid var(--workspace-border);
      color: var(--desc-color);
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
  }
  @media (max-width: 767px) {
    .trash-paper {
      padding: .ui-space(20px) [] .ui-space(18px) [] .ui-space(28px) [];
    }
    h2 {
      font-size: .ui-font(23px) [];
    }
    h2.is-file {
      font-size: .ui-font(18px) [];
    }
    .trash-paper__image {
      /* ui-density-fixed: 手机抽屉内的图片高度 */
      max-height: 46vh;
    }
  }
</style>
