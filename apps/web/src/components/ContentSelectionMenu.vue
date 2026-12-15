<template>
  <PdfExcerptBar
    v-if="excerptVisible && selectedExcerpt && !explanation"
    ref="excerptBarRef"
    :style="excerptBarStyle"
    :mode="excerptMode"
    :status="excerptStatus"
    :mobile="isMobileLayout"
    :excerpt="selectedExcerpt"
    :file="excerpt?.file"
    :busy="excerptBusy"
    :can-explain="Boolean(explanationScope)"
    @explain="openExplanation"
    @copy="copyExcerpt"
    @insert="insertExcerpt"
    @undo="undoExcerpt"
    @hold-change="excerptHeld = $event"
  />
  <PdfExcerptExplanation
    v-if="explanation && source"
    :excerpt="explanation.excerpt"
    :mobile="explanation.mobile"
    :style="explanation.mobile ? undefined : explanationInsets"
    :resource-type="source.type"
    :cached="answers.get(explanation.key)"
    @resolved="cacheExplanation"
    @close="closeExplanation"
  />
</template>

<script setup lang="ts">
  import {
    computed,
    defineAsyncComponent,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
    shallowRef,
    watch,
    type ComponentPublicInstance,
    type CSSProperties,
  } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import useUserStore from '@/store/useUser';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import type { ContentExcerpt, PdfExcerptHandler } from '@/utils/pdfExcerpt';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import PdfExcerptBar from './cloudSpace/PdfExcerptBar.vue';

  const PdfExcerptExplanation = defineAsyncComponent(() => import('./cloudSpace/PdfExcerptExplanation.vue'));
  const props = defineProps<{
    workspace: HTMLElement | null;
    viewport: HTMLElement | null;
    content: HTMLElement | null;
    readSelection?: () => { range: Range; excerpt: ContentExcerpt } | null;
    excerpt?: PdfExcerptHandler;
    source?: { type: 'note' | 'file'; id: string };
    suspended?: boolean;
  }>();
  const emit = defineEmits<{ 'excerpt-docked': [docked: boolean] }>();
  const { t, locale } = useI18n();
  const isMobileLayout = useMobileLayout();
  let excerptStatusTimer: number | null = null;
  let selectionFrame: number | null = null;
  let mouseSelecting = false;
  let disposed = false;

  const excerptBarRef = ref<ComponentPublicInstance | null>(null);
  const selectedExcerpt = shallowRef<ContentExcerpt | null>(null);
  const explanationScope = computed(() => {
    if (!props.source) return '';
    const user = useUserStore();
    return user.id && user.role !== 'visitor'
      ? JSON.stringify([props.source.type, props.source.id, user.id, user.adminContext?.id, locale.value])
      : '';
  });
  const explanation = shallowRef<{ excerpt: ContentExcerpt; key: string; mobile: boolean } | null>(null);
  const explanationInsets = shallowRef<CSSProperties>({});
  const answers = new Map<string, AiSkillResponse>();
  let selectedRange: Range | null = null;
  let explanationHighlight: Highlight | null = null;
  const excerptStatus = ref<'idle' | 'copied' | 'inserted'>('idle');
  const excerptBarPosition = ref<{ left: number; top: number } | null>(null);
  const excerptBusy = ref(false);
  const excerptHeld = ref(false);
  const excerptMode = computed(() => props.excerpt?.mode ?? 'copy');
  // 双指缩放时页面正在变形，先隐藏摘录条；电脑上要算出位置后才显示，避免先闪在角落。
  const excerptVisible = computed(
    () =>
      Boolean(selectedExcerpt.value) && !props.suspended && (isMobileLayout.value || Boolean(excerptBarPosition.value)),
  );
  const excerptBarStyle = computed<CSSProperties | undefined>(() =>
    isMobileLayout.value || !excerptBarPosition.value
      ? undefined
      : { left: `${excerptBarPosition.value.left}px`, top: `${excerptBarPosition.value.top}px` },
  );

  function readSelectedExcerpt() {
    if (props.readSelection) return props.readSelection();
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!props.content?.contains(range.commonAncestorContainer)) return null;
    const text = selection.toString();
    return text.trim() ? { range, excerpt: { text } } : null;
  }

  function clearExcerptStatusTimer() {
    if (excerptStatusTimer !== null) window.clearTimeout(excerptStatusTimer);
    excerptStatusTimer = null;
  }

  function clearExcerpt() {
    clearExcerptStatusTimer();
    selectedRange = null;
    selectedExcerpt.value = null;
    excerptStatus.value = 'idle';
    excerptBarPosition.value = null;
  }

  function positionExplanation() {
    if (!props.workspace || !props.viewport || explanation.value?.mobile) return;
    const host = props.workspace.getBoundingClientRect();
    const view = props.viewport.getBoundingClientRect();
    const style = getComputedStyle(props.workspace);
    const gap = parseFloat(style.getPropertyValue('--ui-space-12')) || 12;
    const width = parseFloat(style.getPropertyValue('--ui-layout-360')) || 360;
    let top = Math.max(host.top, view.top);
    let bottom = Math.min(host.bottom, view.bottom);
    const selection = selectedRange?.getBoundingClientRect?.();
    if (
      selection &&
      selection.right > host.right - gap - width &&
      selection.left < host.right - gap &&
      selection.bottom > top &&
      selection.top < bottom
    ) {
      // 同列选区优先留在面板外。选区占满视口时仍给解释留出可滚动的空间。
      const minHeight = Math.min((bottom - top) / 2, parseFloat(style.getPropertyValue('--ui-layout-160')) || 160);
      if (bottom - selection.bottom > selection.top - top) {
        top = Math.min(selection.bottom, bottom - minHeight);
      } else {
        bottom = Math.max(selection.top, top + minHeight);
      }
    }
    explanationInsets.value = {
      '--explanation-inset-top': `${Math.max(0, top - host.top)}px`,
      '--explanation-inset-bottom': `${Math.max(0, host.bottom - bottom)}px`,
    };
  }

  function openExplanation() {
    const excerpt = selectedExcerpt.value;
    if (!explanationScope.value || !excerpt || explanation.value) return;
    explanation.value = {
      excerpt,
      key: JSON.stringify([excerpt.pageStart, excerpt.pageEnd, excerpt.text]),
      mobile: isMobileLayout.value,
    };
    positionExplanation();
    if (selectedRange && typeof Highlight !== 'undefined' && globalThis.CSS?.highlights) {
      explanationHighlight = new Highlight(selectedRange);
      CSS.highlights.set('pdf-excerpt-explanation', explanationHighlight);
    }
  }

  function cacheExplanation(response: AiSkillResponse) {
    if (!explanation.value) return;
    const oldest = answers.keys().next();
    if (answers.size >= 8 && !oldest.done) answers.delete(oldest.value);
    answers.set(explanation.value.key, response);
  }

  function dismissExplanation() {
    explanation.value = null;
    if (explanationHighlight && globalThis.CSS?.highlights?.get('pdf-excerpt-explanation') === explanationHighlight) {
      CSS.highlights.delete('pdf-excerpt-explanation');
    }
    explanationHighlight = null;
  }

  function closeExplanation() {
    if (!explanation.value) return false;
    dismissExplanation();
    if (selectedRange && props.content?.contains(selectedRange.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(selectedRange);
      updateExcerptBarPosition(selectedRange);
      void nextTick(() =>
        excerptBarRef.value?.$el?.querySelector('.pdf-excerpt-bar__explain')?.focus({ preventScroll: true }),
      );
    }
    return true;
  }
  defineExpose({ closeExplanation });

  function showExcerptStatus(status: 'copied' | 'inserted', duration: number) {
    clearExcerptStatusTimer();
    excerptStatus.value = status;
    excerptStatusTimer = window.setTimeout(clearExcerpt, duration);
  }

  /** 电脑上摘录条浮在选区上方，上方放不下时放到下方；选区滚出可视区时隐藏。手机固定在底部。 */
  function updateExcerptBarPosition(range?: Range | null) {
    if (isMobileLayout.value) return;
    const workspace = props.workspace;
    const viewer = props.viewport;
    const activeRange = range ?? readSelectedExcerpt()?.range;
    const bounds = activeRange?.getBoundingClientRect?.();
    if (!workspace || !viewer || !bounds?.width || !bounds.height) {
      excerptBarPosition.value = null;
      return;
    }
    const base = workspace.getBoundingClientRect();
    const view = viewer.getBoundingClientRect();
    const { top, bottom, left, right } = bounds;
    if (bottom < view.top || top > view.bottom || right < view.left || left > view.right) {
      excerptBarPosition.value = null;
      return;
    }
    const bar = excerptBarRef.value?.$el as HTMLElement | undefined;
    const style = getComputedStyle(workspace);
    const gap = parseFloat(style.getPropertyValue('--ui-space-8')) || 8;
    const width = bar?.offsetWidth || parseFloat(style.getPropertyValue('--ui-layout-220')) || 220;
    const height = bar?.offsetHeight || parseFloat(style.getPropertyValue('--ui-control-40')) || 40;
    const y = top - height - gap >= view.top ? top - height - gap : Math.min(bottom + gap, view.bottom - height - gap);
    const x = Math.min(
      Math.max(gap, (left + right) / 2 - width / 2 - base.left),
      Math.max(gap, base.width - width - gap),
    );
    excerptBarPosition.value = { left: Math.round(x), top: Math.round(y - base.top) };
  }

  function handleSelectionChange() {
    if (selectionFrame !== null) return;
    selectionFrame = requestAnimationFrame(() => {
      selectionFrame = null;
      // 选笔记浮层打开、插入或跳转进行中时，焦点离开了 PDF，保留这次摘录；鼠标拖选中途也先不弹出。
      if (explanation.value || excerptHeld.value || excerptBusy.value || mouseSelecting) return;
      const result = readSelectedExcerpt();
      if (!result) {
        if (excerptStatus.value === 'idle') clearExcerpt();
        return;
      }
      clearExcerptStatusTimer();
      excerptStatus.value = 'idle';
      selectedExcerpt.value = result.excerpt;
      selectedRange = result.range.cloneRange();
      updateExcerptBarPosition(result.range);
      void nextTick(() => updateExcerptBarPosition());
    });
  }

  async function copyExcerpt() {
    const excerpt = selectedExcerpt.value;
    if (!excerpt) return;
    const copied = await copyTextToClipboard(excerpt.text);
    if (disposed || selectedExcerpt.value !== excerpt) return;
    if (!copied) {
      message.warning(t('cloudSpace.previewPanel.pdfExcerptCopyFailed'));
      return;
    }
    showExcerptStatus('copied', 2000);
  }

  async function insertExcerpt() {
    const handler = props.excerpt;
    const excerpt = selectedExcerpt.value;
    if (handler?.mode !== 'insert' || !excerpt || excerptBusy.value) return;
    excerptBusy.value = true;
    let inserted = false;
    try {
      inserted = await handler.insert(excerpt, handler.file);
    } catch {
      inserted = false;
    } finally {
      excerptBusy.value = false;
    }
    if (disposed || selectedExcerpt.value !== excerpt) return;
    if (!inserted) {
      message.error(t('cloudSpace.previewPanel.pdfExcerptInsertFailed'));
      return;
    }
    showExcerptStatus('inserted', 4000);
    // 插入后焦点可能已回到编辑器，只清理仍在预览正文里的选区。
    if (readSelectedExcerpt()) window.getSelection()?.removeAllRanges();
  }

  function undoExcerpt() {
    if (props.excerpt?.mode === 'insert') props.excerpt.undo();
    clearExcerpt();
  }

  function handlePointerDown(event: PointerEvent) {
    if (explanation.value) dismissExplanation();
    mouseSelecting = event.pointerType === 'mouse' && event.button === 0;
    if (mouseSelecting && !excerptHeld.value && !excerptBusy.value) clearExcerpt();
  }
  function handleOutsidePointerDown(event: PointerEvent) {
    if (!selectedExcerpt.value || props.source?.type !== 'note' || explanation.value?.mobile || !(event.target instanceof Node)) return;
    if (!props.workspace?.contains(event.target)) {
      dismissExplanation();
      clearExcerpt();
    }
  }
  function cancelPointerSelection() {
    mouseSelecting = false;
  }
  function handlePointerUp() {
    if (!mouseSelecting) return;
    mouseSelecting = false;
    handleSelectionChange();
  }
  function reposition() {
    if (explanation.value) positionExplanation();
    else if (selectedExcerpt.value && excerptStatus.value === 'idle' && !excerptHeld.value) updateExcerptBarPosition();
  }
  watch(
    () => props.viewport,
    (viewport, _, onCleanup) => {
      viewport?.addEventListener('pointerdown', handlePointerDown);
      viewport?.addEventListener('scroll', reposition, { passive: true });
      onCleanup(() => {
        viewport?.removeEventListener('pointerdown', handlePointerDown);
        viewport?.removeEventListener('scroll', reposition);
      });
    },
    { immediate: true },
  );
  watch(
    () => (selectedExcerpt.value && !isMobileLayout.value ? props.viewport : null),
    (viewport, _, onCleanup) => {
      if (!viewport || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(reposition);
      observer.observe(viewport);
      onCleanup(() => observer.disconnect());
    },
  );
  watch(
    () => (excerptVisible.value || Boolean(explanation.value)) && isMobileLayout.value,
    (docked) => emit('excerpt-docked', docked),
  );
  watch(excerptHeld, (held) => {
    if (!held) handleSelectionChange();
  });
  watch(explanationScope, () => {
    dismissExplanation();
    answers.clear();
    clearExcerpt();
  });

  onMounted(() => {
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('pointerup', handlePointerUp, true);
    window.addEventListener('pointercancel', cancelPointerSelection, true);
    window.addEventListener('blur', cancelPointerSelection);
    window.addEventListener('resize', reposition);
  });
  onBeforeUnmount(() => {
    disposed = true;
    document.removeEventListener('selectionchange', handleSelectionChange);
    document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    window.removeEventListener('pointerup', handlePointerUp, true);
    window.removeEventListener('pointercancel', cancelPointerSelection, true);
    window.removeEventListener('blur', cancelPointerSelection);
    window.removeEventListener('resize', reposition);
    if (selectionFrame !== null) cancelAnimationFrame(selectionFrame);
    dismissExplanation();
    clearExcerptStatusTimer();
    emit('excerpt-docked', false);
  });
</script>

<style>
  ::highlight(pdf-excerpt-explanation) {
    background-color: rgb(97 92 237 / 28%);
  }
</style>
