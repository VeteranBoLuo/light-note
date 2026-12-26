<template>
  <component
    :is="inDrawer ? BDrawer : BPopover"
    v-bind="containerProps"
    @update:open="(open: boolean) => !open && cancel()"
    @close="closeDrawer()"
    @after-close="finishDrawer"
  >
    <template #[contentSlot]>
      <!-- 点小条时保留正文光标。 -->
      <div
        v-if="mode === 'bar'"
        ref="panel"
        class="note-link-bar"
        :class="{ 'is-touch': touch, 'is-compact': compact }"
        :style="{ '--note-link-available': `${available}px` }"
        role="toolbar"
        :aria-label="t('noteDetail.editor.linkBar.label')"
        @mousedown.prevent
      >
        <div v-if="titleState === 'done'" class="note-link-bar__done" role="status">
          <SvgIcon :src="icon.message.success" size="16" class="is-success" aria-hidden="true" />
          <span>{{ t('noteDetail.editor.linkBar.titleDone') }}</span>
          <BButton type="text" @click="undoTitle">{{ t('noteDetail.editor.linkBar.undo') }}</BButton>
        </div>
        <template v-else>
          <BTooltip class="note-link-bar__open" :title="link.address" :disabled="touch">
            <a class="note-link-bar__action" :href="openHref" v-bind="openTarget">
              <SvgIcon :src="icon.ai.sourceExternal" size="16" aria-hidden="true" />
              <span class="note-link-bar__verb">{{
                t(link.kind === 'mail' ? 'noteDetail.editor.linkBar.mailTo' : 'noteDetail.editor.linkBar.open')
              }}</span>
              <strong>{{ touch && link.kind === 'web' ? noteLinkShortUrl(link.href) : link.label }}</strong>
            </a>
          </BTooltip>
          <template v-if="titleVisible">
            <span class="note-link-bar__divider" aria-hidden="true" />
            <BTooltip
              v-if="titleState === 'failed'"
              :title="t('noteDetail.editor.linkBar.noTitleTip')"
              :disabled="touch"
            >
              <span class="note-link-bar__action is-note" role="status">
                <SvgIcon v-if="touch" :src="icon.message.warning" size="16" aria-hidden="true" />
                <span>{{ t('noteDetail.editor.linkBar.noTitle') }}</span>
              </span>
            </BTooltip>
            <BButton
              v-else
              class="note-link-bar__action"
              :leading-icon="icon.noteDetail.toolbar.heading"
              :loading="titleState === 'reading'"
              @click="useTitle"
            >
              <span>{{ titleState === 'reading' ? t('noteDetail.editor.linkBar.reading') : actionText('useTitle') }}</span>
            </BButton>
          </template>
          <span class="note-link-bar__divider" aria-hidden="true" />
          <BTooltip v-for="action in iconActions" :key="action.key" :title="action.tip" :disabled="touch">
            <BButton class="note-link-bar__action is-icon" :aria-label="action.tip" @click="action.run">
              <SvgIcon :src="action.icon" size="16" :class="{ 'is-success': action.done }" aria-hidden="true" />
              <span v-if="touch">{{ action.label }}</span>
            </BButton>
          </BTooltip>
          <template v-if="collectable">
            <span class="note-link-bar__divider" aria-hidden="true" />
            <BTooltip
              :title="t(saveState === 'saved' ? 'noteDetail.editor.linkBar.savedTip' : 'noteDetail.editor.linkBar.save')"
              :disabled="touch || (saveState !== 'saved' && !compact)"
            >
              <span v-if="saveState === 'saved'" class="note-link-bar__action note-link-bar__save is-note" role="status">
                <SvgIcon :src="icon.message.success" size="16" class="is-success" aria-hidden="true" />
                <span>{{ actionText('saved') }}</span>
              </span>
              <BButton
                v-else
                class="note-link-bar__action note-link-bar__save"
                :leading-icon="icon.resource.bookmark"
                :loading="saveState === 'saving'"
                :aria-label="t('noteDetail.editor.linkBar.save')"
                @click="saveBookmark"
              >
                <span>{{ actionText('save') }}</span>
              </BButton>
            </BTooltip>
          </template>
        </template>
      </div>
      <form
        v-else
        ref="panel"
        class="note-link-form"
        :class="{ 'is-touch': touch }"
        :style="{ '--note-link-available': `${available}px` }"
        :aria-label="formTitle"
        novalidate
        @submit.prevent="submit"
      >
        <label class="note-link-form__field" :for="urlFieldId">
          <span>{{ t(link.kind === 'mail' ? 'noteDetail.editor.linkBar.mail' : 'noteDetail.editor.linkBar.url') }}</span>
          <BInput
            :id="urlFieldId"
            ref="urlInput"
            v-model:value="draft.url"
            :class="{ 'is-invalid': invalid }"
            :height="fieldHeight"
            :inputmode="link.kind === 'mail' ? 'email' : 'url'"
            placeholder="example.com"
            :aria-invalid="invalid"
            :aria-describedby="`${urlFieldId}-error`"
            @input="invalid = false"
          />
          <em v-if="invalid" :id="`${urlFieldId}-error`" role="alert">{{ t('noteDetail.editor.linkBar.invalid') }}</em>
        </label>
        <label v-if="textEditable" class="note-link-form__field" :for="`${urlFieldId}-text`">
          <span>{{ t('noteDetail.editor.linkBar.text') }}</span>
          <BInput
            :id="`${urlFieldId}-text`"
            v-model:value="draft.text"
            :height="fieldHeight"
            :placeholder="t('noteDetail.editor.linkBar.textPlaceholder')"
          />
        </label>
        <div class="note-link-form__actions">
          <BButton type="secondary" @click="cancel()">{{ t('common.cancel') }}</BButton>
          <BButton type="primary" native-type="submit">{{
            anchor ? t('common.save') : t('noteDetail.editor.linkBar.insert')
          }}</BButton>
        </div>
      </form>
    </template>
  </component>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { recordOperation } from '@/api/commonApi';
  import icon from '@/config/icon';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import { apiBasePost } from '@/http/request';
  import { inboxStore, useUserStore } from '@/store';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import {
    describeNoteLink,
    isPlainTextContent,
    normalizeNoteLinkInput,
    noteLinkDisplayText,
    noteLinkText,
    replaceNoteLinkText,
    saveNoteLink,
    type NoteLinkInfo,
  } from '@/utils/noteLink';

  export interface NoteLinkRequest {
    /** 为空表示在光标处插入新链接。 */
    anchor: HTMLAnchorElement | null;
    /** 直接打开编辑面板（工具栏、⌘K）。 */
    editing: boolean;
  }

  // 与 bookmark.url 字段上限一致，更长的网址存不进书签，也就不用查。
  const BOOKMARK_URL_MAX = 255;
  const HIGHLIGHT_NAME = 'note-link-target';
  const EDGE = 8;

  const props = defineProps<{ editor: any; request: NoteLinkRequest; touch: boolean }>();
  const emit = defineEmits<{ close: []; change: [] }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const inbox = inboxStore();

  const EMPTY_LINK: NoteLinkInfo = { href: '', address: '', text: '', kind: 'web', label: '', bare: false };
  const anchor = shallowRef<HTMLAnchorElement | null>(null);
  const link = shallowRef<NoteLinkInfo>(EMPTY_LINK);
  const mode = ref<'bar' | 'form'>('bar');
  const titleState = ref<'idle' | 'reading' | 'failed' | 'done'>('idle');
  const saveState = ref<'idle' | 'saving' | 'saved'>('idle');
  const copied = ref(false);
  const urlFieldId = useId();
  const urlInput = ref<InstanceType<typeof BInput>>();
  const draft = reactive({ url: '', text: '' });
  const initial = { url: '', text: '' };
  const textEditable = ref(true);
  const invalid = ref(false);

  let disposed = false;
  // 自己改正文时也会触发编辑器事件，不能当成用户继续编辑而收起。
  let applying = false;
  let bookmark: unknown;
  let selection: Range | null = null;
  let originalText = '';
  let titleRequest: AbortController | null = null;
  let titleTimer: number | undefined;
  let copiedTimer: number | undefined;
  let pendingSave: { href: string; text: string | null; released: Promise<unknown> } | null = null;

  const collectable = computed(() => link.value.kind === 'web' && user.role !== 'visitor');
  const titleVisible = computed(() => collectable.value && (link.value.bare || titleState.value !== 'idle'));
  const openHref = computed(() => (link.value.kind === 'web' ? link.value.address : link.value.href));
  const openTarget = computed(() =>
    link.value.kind === 'web' ? { target: '_blank', rel: 'noopener noreferrer' } : {},
  );
  const formTitle = computed(() =>
    t(anchor.value ? 'noteDetail.editor.linkBar.editTitle' : 'noteDetail.editor.linkBar.insertTitle'),
  );
  // ui-density-fixed: 手机输入框固定 46px，满足触控高度。
  const fieldHeight = computed(() => (props.touch ? '46px' : '36px'));
  const iconActions = computed(() => [
    {
      key: 'copy',
      icon: copied.value ? icon.message.success : icon.cloudSpace.preview.copy,
      done: copied.value,
      label: t(copied.value ? 'noteDetail.editor.linkBar.copied' : 'noteDetail.editor.linkBar.copy'),
      tip: t(
        copied.value
          ? 'noteDetail.editor.linkBar.copied'
          : link.value.kind === 'mail'
            ? 'noteDetail.editor.linkBar.copyMail'
            : 'noteDetail.editor.linkBar.copyUrl',
      ),
      run: copyAddress,
    },
    {
      key: 'edit',
      icon: icon.table_edit,
      label: t('noteDetail.editor.linkBar.edit'),
      tip: t('noteDetail.editor.linkBar.edit'),
      run: () => openForm(),
    },
    {
      key: 'unlink',
      icon: icon.noteDetail.toolbar.unlink,
      label: actionText('unlink'),
      tip: t('noteDetail.editor.linkBar.unlink'),
      run: removeLink,
    },
  ]);

  function actionText(key: 'useTitle' | 'unlink' | 'save' | 'saved') {
    return t(`noteDetail.editor.linkBar.${props.touch ? 'short.' : ''}${key}`);
  }

  function noteLinkShortUrl(url: string) {
    return url.replace(/^https?:\/\//iu, '');
  }

  // ---- 位置 ----
  const panel = ref<HTMLElement>();
  const visible = ref(false);
  const offscreen = ref(false);
  const drawerOpen = ref(false);
  const compact = ref(false);
  const available = ref(0);
  const keyboardInset = ref(0);
  const placement = ref<'bottom-left' | 'top-left'>('bottom-left');
  const spot = shallowRef({ left: 0, top: 0, height: 0 });
  let panelSize = { width: 0, height: 0 };
  let panelObserver: ResizeObserver | null = null;

  const inDrawer = computed(() => props.touch && mode.value === 'form');
  const contentSlot = computed(() => (inDrawer.value ? 'default' : 'content'));
  const containerProps = computed(() =>
    inDrawer.value
      ? {
          open: drawerOpen.value,
          title: formTitle.value,
          placement: 'bottom' as const,
          height: 'auto',
          maskClosable: !isDirty(),
          bodyPadding: `14px 16px calc(max(16px, env(safe-area-inset-bottom, 0px)) + ${keyboardInset.value}px)`,
        }
      : {
          open: visible.value && (mode.value === 'form' || !offscreen.value),
          trigger: 'manual' as const,
          placement: placement.value,
          overlayClassName: 'note-link-overlay',
          style: {
            position: 'fixed' as const,
            pointerEvents: 'none' as const,
            left: `${spot.value.left}px`,
            top: `${spot.value.top}px`,
            height: `${spot.value.height}px`,
          },
        },
  );

  /** 链接换行时取所有行的外框，小条才不会盖住第二行。 */
  function targetBox() {
    const target = anchor.value || selection;
    const boxes = target ? [...target.getClientRects()].filter((box) => box.height) : [];
    if (!boxes.length && selection) {
      // 空段落里的光标没有尺寸，用所在段落定位。
      const node = selection.startContainer;
      const element = node instanceof Element ? node : node.parentElement;
      if (element) boxes.push(element.getBoundingClientRect());
    }
    if (!boxes.length) return null;
    return {
      left: Math.min(...boxes.map((box) => box.left)),
      top: Math.min(...boxes.map((box) => box.top)),
      bottom: Math.max(...boxes.map((box) => box.bottom)),
    };
  }

  function place() {
    const viewport = window.visualViewport;
    const viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    keyboardInset.value = inDrawer.value ? Math.max(0, Math.round(window.innerHeight - viewportBottom)) : 0;
    if (inDrawer.value) return;
    const body = props.editor.getBody() as HTMLElement | null;
    const box = body?.isConnected && (!anchor.value || body.contains(anchor.value)) ? targetBox() : null;
    if (!body || !box) return emit('close');
    const bounds = (body.closest('.note-editor-scroll') || body).getBoundingClientRect();
    available.value = Math.floor(bounds.width - EDGE * 2) - 2;
    offscreen.value = box.bottom < bounds.top || box.top > bounds.bottom;
    if (panel.value) panelSize = { width: panel.value.offsetWidth, height: panel.value.offsetHeight };
    const left = Math.max(bounds.left + EDGE, Math.min(box.left - 4, bounds.right - EDGE - panelSize.width));
    const next = { left: Math.round(left), top: Math.round(box.top), height: Math.round(box.bottom - box.top) };
    if (next.left !== spot.value.left || next.top !== spot.value.top || next.height !== spot.value.height) {
      spot.value = next;
    }
    const room = panelSize.height + EDGE * 2;
    const above = box.bottom + room > Math.min(bounds.bottom, viewportBottom) && box.top - room > bounds.top;
    const side = above ? 'top-left' : 'bottom-left';
    if (side !== placement.value) {
      placement.value = side;
      void show();
    }
  }

  // 气泡只在打开时决定放上面还是下面，换方向或换内容要重新打开。
  async function show() {
    visible.value = false;
    await nextTick();
    if (disposed || inDrawer.value) return;
    place();
    await nextTick();
    visible.value = !disposed;
    await fit();
  }

  /** 正文变窄放不下时，「打开」和「存为书签」只留图标。 */
  async function fit() {
    if (props.touch || mode.value !== 'bar') return;
    compact.value = false;
    await nextTick();
    if (panel.value) compact.value = panel.value.offsetWidth > available.value;
  }

  watch(panel, (element) => {
    panelObserver?.disconnect();
    if (!element) return;
    panelObserver = new ResizeObserver(place);
    panelObserver.observe(element);
    place();
  });
  watch([available, titleState, saveState, locale, link], fit);

  // ---- 打开与收起 ----
  function readLink() {
    link.value = anchor.value ? describeNoteLink(anchor.value) : EMPTY_LINK;
  }

  /** 输入框拿走焦点后，仍标出要加链接的文字；已有链接由编辑器自己标出。 */
  function highlight(range: Range | null) {
    const registry = (window as any).CSS?.highlights as Map<string, unknown> | undefined;
    const HighlightClass = (window as any).Highlight;
    if (!registry || !HighlightClass) return;
    if (range) registry.set(HIGHLIGHT_NAME, new HighlightClass(range));
    else registry.delete(HIGHLIGHT_NAME);
  }

  function stopTitle() {
    titleRequest?.abort();
    titleRequest = null;
    window.clearTimeout(titleTimer);
    titleState.value = 'idle';
  }

  function start(request: NoteLinkRequest) {
    // 填了一半时点到别的链接，不能丢掉正在填的内容。
    if (mode.value === 'form' && isDirty() && !request.editing) return;
    if (request.anchor && request.anchor === anchor.value && !request.editing) {
      // 没读到标题时，再点一次链接就能重试。
      if (titleState.value === 'failed') titleState.value = 'idle';
      return;
    }
    stopTitle();
    anchor.value = request.anchor;
    copied.value = false;
    readLink();
    if (request.editing) return openForm();
    mode.value = 'bar';
    void lookupSaved();
    void show();
  }

  async function lookupSaved() {
    saveState.value = 'idle';
    const url = link.value.address;
    if (!collectable.value || url.length > BOOKMARK_URL_MAX) return;
    try {
      const res = await apiBasePost('/api/bookmark/lookupSavedUrls', { urls: [url] }, { silent: true });
      if (link.value.address === url && saveState.value === 'idle' && res.data?.urls?.length) saveState.value = 'saved';
    } catch {
      // 查不到时照常显示「存为书签」，重复收藏由保存接口处理。
    }
  }

  function openForm() {
    stopTitle();
    const range = props.editor.selection.getRng() as Range;
    bookmark = props.editor.selection.getBookmark(2, true);
    selection = anchor.value ? null : range.cloneRange();
    textEditable.value = isPlainTextContent(anchor.value || range.cloneContents());
    initial.url = link.value.kind === 'mail' ? noteLinkDisplayText(link.value.href) : link.value.href;
    initial.text = anchor.value ? (link.value.bare ? '' : link.value.text) : range.toString().replace(/\uFEFF/gu, '').trim();
    Object.assign(draft, initial);
    invalid.value = false;
    mode.value = 'form';
    highlight(selection);
    if (props.touch) {
      visible.value = false;
      drawerOpen.value = true;
      window.setTimeout(focusUrl, 60);
    } else void show().then(focusUrl);
  }

  function focusUrl() {
    if (disposed || mode.value !== 'form') return;
    urlInput.value?.inputEl?.focus({ preventScroll: true });
    urlInput.value?.select();
  }

  function isDirty() {
    return draft.url !== initial.url || draft.text !== initial.text;
  }

  function restoreCaret() {
    if (props.touch) return;
    props.editor.focus();
    if (bookmark) props.editor.selection.moveToBookmark(bookmark);
  }

  function cancel() {
    if (inDrawer.value) return closeDrawer();
    if (mode.value === 'form') restoreCaret();
    emit('close');
  }

  function closeDrawer() {
    drawerOpen.value = false;
  }

  async function finishDrawer() {
    const pending = pendingSave;
    pendingSave = null;
    if (!pending) return emit('close');
    // 抽屉收起前正文不能操作，等它离开页面历史后再写入。
    await pending.released;
    if (!disposed) save(pending.href, pending.text);
  }

  // ---- 改正文 ----
  function change(run: () => void) {
    applying = true;
    try {
      run();
      emit('change');
    } finally {
      applying = false;
    }
    readLink();
  }

  function setText(text: string) {
    const target = anchor.value;
    if (target) change(() => props.editor.undoManager.transact(() => replaceNoteLinkText(target, text)));
  }

  function submit() {
    // 没改过的地址原样保留，旧笔记里的站内相对链接也能只改文字。
    const unchanged = Boolean(anchor.value) && draft.url === initial.url;
    const href = unchanged ? link.value.href : normalizeNoteLinkInput(draft.url);
    if (!href) {
      invalid.value = true;
      urlInput.value?.focus();
      return;
    }
    const typed = draft.text.trim();
    const keepText = typed ? draft.text === initial.text : link.value.bare && unchanged;
    const text = !textEditable.value || keepText ? null : typed || noteLinkDisplayText(href);
    if (inDrawer.value) {
      pendingSave = { href, text, released: closeCurrentMobileOverlayThen(closeDrawer, () => undefined) };
    } else save(href, text);
  }

  function save(href: string, text: string | null) {
    if (!props.touch) props.editor.focus();
    change(() => {
      anchor.value = saveNoteLink(props.editor, { anchor: anchor.value, bookmark }, href, text);
    });
    selection = null;
    highlight(null);
    if (!anchor.value) return emit('close');
    mode.value = 'bar';
    void lookupSaved();
    void show();
  }

  function removeLink() {
    const target = anchor.value;
    if (target) change(() => props.editor.undoManager.transact(() => props.editor.dom.remove(target, true)));
    emit('close');
  }

  async function copyAddress() {
    if (!(await copyTextToClipboard(link.value.address))) {
      message.warning(t('selectionAi.copyFailed'));
      return;
    }
    copied.value = true;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => (copied.value = false), 1500);
  }

  async function useTitle() {
    const target = anchor.value;
    if (!target || titleState.value === 'reading') return;
    const request = new AbortController();
    titleRequest = request;
    titleState.value = 'reading';
    const before = link.value.text;
    try {
      const res = await apiBasePost(
        '/api/bookmark/readPageTitle',
        { url: link.value.address },
        { silent: true, signal: request.signal },
      );
      if (request.signal.aborted) return;
      if (res.status !== 200) throw new Error(res.msg);
      const title = String(res.data?.title || '').trim();
      if (!title) {
        titleState.value = 'failed';
        return;
      }
      if (noteLinkText(target) !== before) return stopTitle();
      originalText = before;
      setText(title);
      titleState.value = 'done';
      titleTimer = window.setTimeout(stopTitle, 6000);
    } catch (error: any) {
      if (request.signal.aborted) return;
      titleState.value = 'idle';
      message.error(error?.message || t('noteDetail.editor.linkBar.titleFailed'));
    }
  }

  function undoTitle() {
    setText(originalText);
    stopTitle();
  }

  async function saveBookmark() {
    if (saveState.value !== 'idle') return;
    const { address, text, bare, label } = link.value;
    saveState.value = 'saving';
    try {
      // 名称优先用网页标题，读不到时用笔记里的显示文字。
      const res = await apiBasePost(
        '/api/bookmark/addBookmark',
        {
          name: (bare ? '' : text.slice(0, 255)) || label,
          url: address,
          description: '',
          saveSnapshot: true,
          addToInbox: true,
          inboxSource: 'quick_capture',
          nameConflict: 'suffix',
        },
        { silent: true },
      );
      if (res.status !== 200) throw new Error(res.msg);
      if (link.value.address === address) saveState.value = 'saved';
      message.success(
        t(res.data?.duplicate ? 'noteDetail.editor.linkBar.savedTip' : 'noteDetail.editor.linkBar.saveDone'),
      );
      void recordOperation(OPERATION_LOG_MAP.inbox.captureBookmark);
      void inbox.refreshCount();
    } catch (error: any) {
      if (link.value.address === address) saveState.value = 'idle';
      message.error(error?.message || t('noteDetail.editor.linkBar.saveFailed'));
    }
  }

  // ---- 继续写或点别处时收起 ----
  function onEditorChange() {
    if (!applying) emit('close');
  }

  function onEditorKeydown(event: KeyboardEvent) {
    const modified = event.metaKey || event.ctrlKey || event.altKey;
    if (mode.value === 'bar' && !modified && !['Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(event.key)) {
      emit('close');
    }
  }

  function onOutside(event: Event) {
    const target = event.target;
    if (!(target instanceof Element) || inDrawer.value) return;
    if (target.closest('.note-link-overlay') || anchor.value?.contains(target)) return;
    if (mode.value === 'form' && isDirty()) return;
    emit('close');
  }

  // 手机上按下可能只是要滑动正文，抬起成为点击才收起。
  const outsideEvent = props.touch ? 'click' : 'pointerdown';
  const editorEvents = 'input undo redo SetContent';

  watch(() => props.request, start);
  onMounted(() => {
    start(props.request);
    props.editor.on(editorEvents, onEditorChange);
    props.editor.on('keydown', onEditorKeydown);
    document.addEventListener(outsideEvent, onOutside, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
  });
  onBeforeUnmount(() => {
    disposed = true;
    stopTitle();
    window.clearTimeout(copiedTimer);
    highlight(null);
    panelObserver?.disconnect();
    props.editor.off(editorEvents, onEditorChange);
    props.editor.off('keydown', onEditorKeydown);
    document.removeEventListener(outsideEvent, onOutside, true);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('resize', place);
  });
</script>

<style lang="less">
  ::highlight(note-link-target) {
    background-color: var(--workspace-purple-selected);
  }
</style>
<style scoped lang="less">
  .note-link-bar {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: var(--ui-space-2, 2px);
    width: max-content;
    padding: var(--ui-space-4, 4px);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    white-space: nowrap;
    user-select: none;
  }

  .note-link-bar :deep(.b-tooltip-wrap) {
    display: flex;
    min-width: 0;
  }

  .note-link-bar .note-link-bar__action {
    --btn-padding: var(--ui-space-10, 10px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-10, 10px);
    border-radius: 7px;
    background: transparent;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
    line-height: 1.2;
    text-decoration: none;
  }

  .note-link-bar .note-link-bar__action.is-icon {
    width: var(--ui-control-32, 32px);
    padding: 0;
  }

  .note-link-bar .note-link-bar__action.is-note {
    color: var(--desc-color);
    cursor: default;
  }

  .note-link-bar .note-link-bar__action:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }

  .note-link-bar__action :deep(.svg-icon),
  .note-link-bar__action :deep(svg) {
    flex: none;
    color: var(--desc-color);
  }

  .note-link-bar :deep(.is-success),
  .note-link-bar :deep(.is-success svg) {
    color: var(--success-color);
  }

  @media (hover: hover) and (pointer: fine) {
    .note-link-bar .note-link-bar__action:not(.is-note):hover {
      background: var(--hover-background);
    }
  }

  .note-link-bar strong {
    overflow: hidden;
    max-width: var(--ui-layout-210, 210px);
    font-weight: 600;
    text-overflow: ellipsis;
  }

  .note-link-bar__divider {
    flex: none;
    /* ui-density-fixed: 分隔线粗细，按边框处理不随密度变化 */
    width: 1px;
    height: var(--ui-space-18, 18px);
    margin: 0 var(--ui-space-2, 2px);
    background: color-mix(in srgb, var(--text-color) 14%, transparent);
  }

  .note-link-bar__done {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-control-32, 32px);
    padding-inline-start: var(--ui-space-8, 8px);
  }

  .note-link-bar.is-compact {
    max-width: var(--note-link-available);

    .note-link-bar__action:not(.is-icon) {
      --btn-padding: var(--ui-space-8, 8px);
      padding: 0 var(--ui-space-8, 8px);
    }

    .note-link-bar__verb,
    .note-link-bar__save > span:last-child {
      display: none;
    }

    .note-link-bar__save {
      width: var(--ui-control-32, 32px);
      padding: 0;
    }
  }

  /* 手机：网址一行，操作一行；图标在上、文字在下，每个按钮等宽。 */
  .note-link-bar.is-touch {
    flex-wrap: wrap;
    /* ui-density-fixed: 手机固定标准密度 */
    width: min(var(--note-link-available), 460px);
    /* ui-density-fixed: 手机固定标准密度 */
    gap: 4px;
    /* ui-density-fixed: 手机固定标准密度 */
    padding: 6px;

    .note-link-bar__divider {
      display: none;
    }

    > * {
      flex: 1 1 0;
      min-width: 0;
    }

    .note-link-bar__action {
      flex: 1 1 0;
      flex-direction: column;
      width: auto;
      /* ui-density-fixed: 手机按钮触控高度 */
      height: 48px;
      /* ui-density-fixed: 手机固定标准密度 */
      gap: 3px;
      padding: 0;
      /* ui-density-fixed: 手机固定标准密度 */
      font-size: 12px;
    }

    > .note-link-bar__open,
    > .note-link-bar__done {
      flex-basis: 100%;
      /* ui-density-fixed: 手机固定标准密度 */
      font-size: 15px;
    }

    .note-link-bar__open .note-link-bar__action {
      flex-direction: row;
      justify-content: flex-start;
      /* ui-density-fixed: 手机按钮触控高度 */
      height: 44px;
      /* ui-density-fixed: 手机固定标准密度 */
      gap: 8px;
      /* ui-density-fixed: 手机固定标准密度 */
      padding: 0 10px;
      background: var(--hover-background);
      /* ui-density-fixed: 手机固定标准密度 */
      font-size: 15px;
    }

    strong {
      max-width: none;
    }

    .note-link-bar__done {
      /* ui-density-fixed: 手机按钮触控高度 */
      min-height: 44px;

      .b_btn {
        margin-inline-start: auto;
        /* ui-density-fixed: 手机按钮触控高度 */
        height: 44px;
        /* ui-density-fixed: 手机固定标准密度 */
        font-size: 15px;
      }
    }
  }

  .note-link-form {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    width: min(var(--ui-layout-360, 360px), var(--note-link-available));
    padding: var(--ui-space-14, 14px);
  }

  .note-link-form__field {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);

    em {
      color: var(--danger-color);
      font-size: var(--ui-font-12, 12px);
      font-style: normal;
    }

    .is-invalid :deep(.b-input),
    .is-invalid :deep(.b-input:focus:not(:disabled):not(:read-only)) {
      border-color: var(--danger-color);
      outline-color: var(--danger-color);
    }
  }

  .note-link-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
  }

  .note-link-form.is-touch {
    width: 100%;
    padding: 0;

    .note-link-form__field,
    .note-link-form__field :deep(.b-input) {
      /* ui-density-fixed: 手机输入文字不小于 16px，避免系统自动放大页面 */
      font-size: 16px;
    }

    .note-link-form__field > span {
      /* ui-density-fixed: 手机固定标准密度 */
      font-size: 14px;
    }

    .note-link-form__actions .b_btn {
      flex: 1;
      /* ui-density-fixed: 手机按钮触控高度 */
      height: 46px;
      /* ui-density-fixed: 手机固定标准密度 */
      font-size: 16px;
    }
  }
</style>
