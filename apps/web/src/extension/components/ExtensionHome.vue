<template>
  <section class="ln-extension-view extension-home" :inert="busy || deleting">
    <div class="home-grid">
      <section>
        <h2>{{ t('browserExtension.home.collect') }}</h2>
        <div class="hero">
          <div class="paper-art" aria-hidden="true"><i></i><b></b></div>
          <h1>{{ t('browserExtension.home.currentPage') }}</h1>
          <p>{{ t('browserExtension.home.currentPageDescription') }}</p>
          <div class="hero-actions">
            <BButton block type="primary" :loading="busy" @click="quickSave">
              <SvgIcon v-if="!busy" :src="icon.contextMenu.inbox" size="16" aria-hidden="true" />
              {{ t('browserExtension.batch.save') }}
            </BButton>
            <BButton block @click="emit('select', 'bookmark')">
              <SvgIcon :src="icon.card_edit" size="15" aria-hidden="true" />
              {{ t('browserExtension.panel.edit') }}
            </BButton>
          </div>
        </div>
        <div v-if="restricted" class="restriction" role="status">
          <span>{{ t('browserExtension.panel.restricted') }}</span>
          <BButton type="text" size="inline" @click="emit('manual')">{{ t('browserExtension.panel.manual') }}</BButton>
        </div>
        <p v-else-if="error" class="ln-extension-inline-error" role="alert">{{ error }}</p>
        <BButton :aria-label="t('browserExtension.batch.title')" class="ln-card batch" @click="emit('select', 'batch')">
          <span class="batch-icon"><SvgIcon :src="icon.common.batchSelect" size="18" aria-hidden="true" /></span>
          <span class="copy"
            >{{ t('browserExtension.batch.title')
            }}<small>{{ t('browserExtension.home.batchDescription') }}</small></span
          >
          <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
        </BButton>
      </section>
      <section class="quick">
        <h2>{{ t('browserExtension.home.quickAdd') }}</h2>
        <div class="ln-card shortcuts">
          <BButton
            v-for="entry in quick"
            :aria-label="t('browserExtension.' + labels[entry])"
            :key="entry"
            type="text"
            @click="emit('select', entry)"
          >
            <span class="tile" :class="entry" aria-hidden="true">
              <SvgIcon :src="icons[entry]" size="19" />
            </span>
            <span class="copy"
              >{{ t('browserExtension.' + labels[entry])
              }}<small>{{ t('browserExtension.panel.' + entry + 'Hint') }}</small></span
            >
            <SvgIcon class="arrow" :src="icon.arrow_right" size="15" aria-hidden="true" />
          </BButton>
        </div>
      </section>
    </div>
    <section v-if="rows.length">
      <div class="ln-row drafts-heading">
        <h2>{{ t('browserExtension.panel.resume') }}</h2>
        <BButton
          v-if="rows.length > limit"
          type="text"
          size="inline"
          :aria-expanded="expanded"
          aria-controls="extension-drafts"
          @click="expanded = !expanded"
        >
          {{
            expanded ? t('browserExtension.panel.collapse') : t('browserExtension.panel.expand', { count: rows.length })
          }}
        </BButton>
      </div>
      <div id="extension-drafts" class="ln-card resumes">
        <div
          v-for="row in expanded ? rows : rows.slice(0, limit)"
          :key="row.kind + (row.index ?? '')"
          class="draft-row"
        >
          <BButton class="resume" type="text" :title="row.label" @click="emit('select', row.kind, row.index)">
            <SvgIcon :src="icons[row.kind]" :class="row.kind" size="16" aria-hidden="true" />
            <span>{{ row.label }}</span>
            <small>{{ row.stamp || t('browserExtension.panel.' + row.kind) }}</small>
          </BButton>
          <BButton
            icon-only
            type="text"
            class="ln-icon-button discard"
            :aria-label="t('browserExtension.panel.removeNamed', { name: row.label })"
            :title="t('browserExtension.panel.removeDraft')"
            @click="confirmDiscard(row)"
          >
            <SvgIcon :src="icon.toolbox.delete" size="15" aria-hidden="true" />
          </BButton>
        </div>
      </div>
    </section>
    <p v-if="deleteError" class="ln-extension-inline-error" role="alert">{{ deleteError }}</p>
    <div v-if="pin" class="ln-row pin">
      <SvgIcon :src="icon.contextMenu.pin" size="14" aria-hidden="true" />
      <span>{{ t('browserExtension.home.pinHint') }}</span>
      <BButton icon-only class="ln-icon-button" :aria-label="t('common.close')" @click="dismissPin">
        <SvgIcon :src="icon.common.close" size="14" />
      </BButton>
    </div>
    <p v-if="!ownerId" class="ln-hint">{{ t('browserExtension.panel.guest') }}</p>
    <footer class="ln-actions">
      <a class="ln-link" :href="EXTENSION_INBOX_URL" target="_blank" rel="noopener noreferrer">
        <SvgIcon :src="icon.contextMenu.inbox" size="16" />{{ t('browserExtension.panel.toInbox') }}
        <SvgIcon :src="icon.noteTree.openPage" size="12" />
      </a>
      <a class="ln-link muted" :href="EXTENSION_HELP_URL" target="_blank" rel="noopener noreferrer">
        <SvgIcon :src="icon.drawingNote.help" size="15" />{{ t('browserExtension.panel.help') }}
      </a>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { resolveBookmarkUrlInput } from '@lightnote/shared';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { buildBookmarkCapturePayload } from '@/utils/bookmarkCapture';
  import { extensionRequest, EXTENSION_REQUEST_TIMEOUT_MS, isExtensionAuthError } from '../api';
  import { listAccountDrafts, removeAccountDraft, type DraftSummary } from '../useAccountDraft';
  import { createStoredExtensionDraft } from '../draftPersistence';
  import { captureCurrentTabAddress, isWebPageUrl } from '../capture';
  import { resolveExtensionOperationReceipt } from '../operationIdempotency';
  import { EXTENSION_INBOX_URL, EXTENSION_HELP_URL } from '../success';
  import type { BookmarkDraft, ExtensionEntry, ExtensionOperationReceipt, ExtensionSuccess } from '../types';

  const props = defineProps<{
    ownerId: string;
    drafts: Partial<Record<ExtensionEntry, string>>;
    bookmarks: BookmarkDraft[];
  }>();
  const emit = defineEmits<{
    select: [type: ExtensionEntry, index?: number | string];
    manual: [];
    discard: [kind: ExtensionEntry, index?: number];
    'auth-required': [];
    busy: [value: boolean];
    success: [result: ExtensionSuccess];
  }>();
  const { t, locale } = useI18n();
  const quick = ['note', 'todo', 'file'] as const;
  const labels = {
    bookmark: 'home.currentPage',
    batch: 'batch.title',
    note: 'home.newNote',
    todo: 'todo.title',
    file: 'home.uploadFile',
  };
  const icons = {
    bookmark: icon.resource.bookmark,
    batch: icon.common.batchSelect,
    note: icon.resource.note,
    todo: icon.todoWorkspace.checkSquare,
    file: icon.resource.file,
  };
  const pinKey = 'lightNoteExtensionPinDismissed';
  const pin = ref(false);
  const limit = 3;
  const expanded = ref(false);
  const deleting = ref(false);
  const deleteError = ref('');
  const restricted = ref(false);
  const batchDraft = shallowRef<{ key: string; revision: string; label: string }>();
  const accountDrafts = shallowRef<DraftSummary[]>([]);
  type Row = { kind: ExtensionEntry; label: string; stamp?: string; index?: number | string; account?: DraftSummary };
  function stamp(time: number) {
    if (!time) return '';
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return t('browserExtension.panel.now');
    if (minutes < 60) return new Intl.RelativeTimeFormat(locale.value, { style: 'narrow' }).format(-minutes, 'minute');
    return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(time);
  }
  const rows = computed(() => {
    const list: Row[] = [];
    props.bookmarks.forEach((item, index) => {
      const label = item.name || item.url || item.description;
      if (label) list.push({ kind: 'bookmark', label, index });
    });
    for (const item of accountDrafts.value) {
      list.push({
        kind: item.kind,
        label: item.title || t('browserExtension.note.untitled'),
        index: item.id,
        account: item,
        stamp: stamp(item.updatedAt),
      });
    }
    if (props.drafts.file) list.push({ kind: 'file', label: props.drafts.file });
    if (batchDraft.value) list.push({ kind: 'batch', label: batchDraft.value.label });
    return list;
  });

  onMounted(async () => {
    const [local, list] = await Promise.all([
      chrome.storage.local.get(pinKey).catch(() => null),
      listAccountDrafts(props.ownerId).catch(() => []),
    ]);
    accountDrafts.value = list;
    pin.value = !local?.[pinKey];
    await loadBatch();
  });

  async function loadBatch() {
    if (!props.ownerId) return;
    const { id } = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
    if (id === undefined) return;
    const batchKey = 'lightNoteBatch:' + props.ownerId + ':' + id;
    const batch = await chrome.storage.session.get(batchKey).catch(() => null);
    const count = batch?.[batchKey]?.value?.items?.filter((item: { status: string }) =>
      ['failed', 'pending'].includes(item.status),
    ).length;
    batchDraft.value = count
      ? {
          key: batchKey,
          revision: batch?.[batchKey].revision,
          label: t('browserExtension.batch.unsaved', { count }),
        }
      : undefined;
  }

  function confirmDiscard(row: Row) {
    const batch = batchDraft.value;
    const hint = row.kind === 'file' ? 'queueHint' : row.kind === 'batch' ? 'discardBatch' : 'discardHint';
    Alert.alert({
      title: t('browserExtension.panel.removeDraft'),
      content: t('browserExtension.panel.' + hint),
      okText: t('browserExtension.panel.remove'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        if (request.signal.aborted || busy.value || deleting.value) return;
        deleting.value = true;
        deleteError.value = '';
        try {
          if (row.account) {
            await removeAccountDraft(props.ownerId, row.account);
            accountDrafts.value = accountDrafts.value.filter((item) => item !== row.account);
          } else {
            if (row.kind === 'batch' && batch) {
              await createStoredExtensionDraft(chrome.storage.session, batch.key).removeRevision(batch.revision);
              batchDraft.value = undefined;
            }
            if (!request.signal.aborted)
              emit('discard', row.kind, typeof row.index === 'number' ? row.index : undefined);
          }
          if (rows.value.length <= limit) expanded.value = false;
        } catch {
          deleteError.value = t('browserExtension.panel.deleteFailed');
          if (row.kind === 'batch') await loadBatch();
          else accountDrafts.value = await listAccountDrafts(props.ownerId).catch(() => accountDrafts.value);
        } finally {
          deleting.value = false;
        }
      },
    });
  }

  function dismissPin() {
    pin.value = false;
    void chrome.storage.local.set({ [pinKey]: true }).catch(() => undefined);
  }

  const busy = ref(false);
  const error = ref('');
  const request = new AbortController();
  let receipt: ExtensionOperationReceipt | undefined;
  onBeforeUnmount(() => {
    request.abort();
    if (busy.value) emit('busy', false);
  });

  async function quickSave() {
    if (busy.value) return;
    const owner = props.ownerId;
    if (!owner) return emit('auth-required');
    busy.value = true;
    restricted.value = false;
    emit('busy', true);
    error.value = '';
    try {
      const tab = await captureCurrentTabAddress();
      if (!isWebPageUrl(tab.url)) {
        restricted.value = true;
        return;
      }
      const url = resolveBookmarkUrlInput(tab.url, { allowTextExtraction: false }).canonicalUrl;
      if (!url) {
        error.value = t('browserExtension.bookmark.invalidUrl');
        return;
      }
      const payload = {
        ...buildBookmarkCapturePayload({
          mode: 'inbox',
          source: 'browser_extension',
          url,
          name: tab.title.trim().slice(0, 255) || new URL(url).hostname,
        }),
        nameConflict: 'suffix',
      };
      receipt = await resolveExtensionOperationReceipt({ current: receipt, scope: 'bookmark:inbox', payload });
      const result = await extensionRequest<{ id: string; addedToInbox: boolean; name?: string; duplicate?: boolean }>(
        '/api/bookmark/addBookmark',
        {
          body: { ...payload, idempotencyKey: receipt.key },
          requireAuth: true,
          expectedUserId: owner,
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS)]),
        },
      );
      if (!result.id || !result.addedToInbox) throw new Error(t('browserExtension.bookmark.saveFailed'));
      if (!request.signal.aborted)
        emit('success', {
          type: 'bookmark',
          title: result.name || payload.name,
          hostname: new URL(url).hostname,
          resourceId: result.id,
          inbox: true,
          duplicate: result.duplicate,
        });
    } catch (failure) {
      if (request.signal.aborted) return;
      if (failure instanceof Error && failure.name === 'CAPTURE_ADDRESS_UNAVAILABLE') restricted.value = true;
      else if (isExtensionAuthError(failure)) emit('auth-required');
      else error.value = failure instanceof Error ? failure.message : t('browserExtension.bookmark.saveFailed');
    } finally {
      busy.value = false;
      if (!request.signal.aborted) emit('busy', false);
    }
  }
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';
  .extension-home {
    gap: .ui-space(18px) [];
  }
  h2 {
    font-size: .ui-font(13px) [];
    color: var(--workspace-muted);
    margin: 0 0 .ui-space(9px) [];
  }
  .home-grid {
    display: grid;
    gap: .ui-space(18px) [];
  }
  section {
    min-width: 0;
  }
  .hero {
    &::after {
      content: '✦';
      position: absolute;
      right: .ui-space(90px) [];
      top: .ui-space(10px) [];
      color: #ffb237;
      font-size: .ui-font(14px) [];
      text-shadow: 4.9em 2em #9086ff;
    }
    position: relative;
    isolation: isolate;
    background: linear-gradient(
      118deg,
      var(--workspace-purple-selected),
      color-mix(in srgb, var(--primary-color) 15%, var(--workspace-content))
    );
    border: 1px solid color-mix(in srgb, var(--primary-color) 22%, var(--workspace-border));
    border-radius: 14px;
    padding: .ui-space(16px) [];
    h1 {
      margin: 0;
      font-size: .ui-font(19px) [];
      line-height: 1.4;
    }
    p {
      margin: .ui-space(4px) [] 0 .ui-space(16px) [];
      color: var(--workspace-muted);
      font-size: .ui-font(12px) [];
      max-width: 75%;
    }
  }
  .paper-art {
    pointer-events: none;
    position: absolute;
    right: .ui-space(20px) [];
    top: .ui-space(15px) [];
    width: .ui-layout(60px) [];
    height: .ui-layout(40px) [];
    transform: rotate(-12deg);
    border-radius: 7px;
    background: linear-gradient(#8c83ff 26%, #fff 27%, #edecff);
    box-shadow: 0 5px 14px #5345df38;
    &::before,
    &::after,
    b,
    i {
      content: '';
      position: absolute;
    }
    &::before {
      inset: 0;
      background: linear-gradient(125deg, #9990ff, #5a50ee);
      border-radius: inherit;
      transform: rotate(23deg) translate(10%, -7%);
      z-index: -1;
    }
    i {
      inset: 0;
      background: inherit;
      border-radius: inherit;
    }
    i::after {
      content: '•••';
      position: absolute;
      top: 0;
      left: 9%;
      color: white;
      font: bold .ui-font(10px) []/1 sans-serif;
      letter-spacing: 0.12em;
    }
    b {
      inset: 8% 14% 25% 63%;
      background: linear-gradient(140deg, #574dec, #9789ff);
      clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%);
    }
    &::after {
      inset: 46% 46% 29% 10%;
      border-block: 3px solid #c2bbff;
    }
  }
  .hero-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: .ui-space(8px) [];
    .b_btn {
      width: 100%;
      font-size: .ui-font(13px) [];
      padding: .ui-space(4px) [];
      height: auto;
      min-height: .ui-control(36px) [];
      gap: .ui-space(4px) [];
      line-height: 1.35;
      white-space: normal;
    }
    .b_btn + .b_btn {
      background: var(--workspace-content);
      color: var(--workspace-purple-text);
      border: 1px solid var(--workspace-border);
    }
  }
  .batch.b_btn,
  .shortcuts .b_btn,
  .resumes .resume {
    display: flex;
    width: 100%;
    height: auto;
    align-items: center;
    gap: .ui-space(10px) [];
    padding: .ui-space(10px) [] .ui-space(12px) [];
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    line-height: 1.45;
    text-align: left;
    &:hover {
      background: var(--workspace-hover);
    }
  }
  .copy {
    flex: 1;
    font-weight: 600;
    white-space: normal;
  }
  small {
    display: block;
    font-size: .ui-font(11px) [];
    color: var(--workspace-muted);
    font-weight: 400;
  }
  .batch.b_btn {
    border-radius: 12px;
    border: 1px solid var(--workspace-border);
    background: var(--workspace-content);
    margin-top: .ui-space(10px) [];
  }
  .batch-icon {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    width: .ui-layout(32px) [];
    height: .ui-layout(32px) [];
    display: grid;
    place-items: center;
    border-radius: 10px;
  }
  .shortcuts,
  .resumes {
    overflow: hidden;
  }
  .shortcuts {
    display: flex;
  }
  .shortcuts .b_btn {
    flex-direction: column;
    justify-content: center;
    text-align: center;
    flex: 1;
    gap: .ui-space(8px) [];
    padding: .ui-space(14px) [] .ui-space(3px) [];
  }
  .shortcuts small,
  .arrow {
    display: none;
  }
  .shortcuts .b_btn + .b_btn {
    border-left: 1px solid var(--workspace-border);
    border-radius: 0;
  }
  .note {
    color: #0eaf91;
  }
  .todo {
    color: #219ae9;
  }
  .file {
    color: #f29422;
  }
  .tile {
    display: grid;
    place-items: center;
    width: .ui-layout(28px) [];
    height: .ui-layout(28px) [];
    border-radius: 8px;
    background: linear-gradient(
      140deg,
      color-mix(in srgb, currentColor 60%, white),
      currentColor 55%,
      color-mix(in srgb, currentColor 78%, black)
    );
    transform: rotate(-7deg);
    box-shadow:
      inset 0 1px 2px #ffffff82,
      0 3px 7px #4442a41a;
    > * {
      color: white;
    }
  }
  .file.tile {
    border-radius: 5px;
    transform: rotate(-5deg);
  }
  .drafts-heading {
    margin-bottom: .ui-space(10px) [];
    h2 {
      margin: 0;
    }
  }
  .restriction {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: .ui-space(8px) [];
    color: var(--workspace-muted);
    font-size: .ui-font(12px) [];
    .b_btn {
      flex: none;
      margin-left: .ui-space(6px) [];
    }
  }
  .draft-row {
    display: flex;
    align-items: center;
    padding-right: .ui-space(6px) [];
    & + & {
      border-top: 1px solid var(--workspace-divider);
    }
    .discard {
      color: var(--workspace-muted);
      &:hover,
      &:focus-visible {
        color: var(--error-color);
      }
    }
  }
  .resumes .resume {
    flex: 1;
    min-width: 0;
    min-height: .ui-control(44px) [];
    gap: .ui-space(8px) [];
  }
  .resumes span {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pin {
    font-size: .ui-font(12px) [];
    color: var(--workspace-muted);
    span {
      flex: 1;
    }
  }
  @media (min-width: 520px) {
    .home-grid {
      grid-template-columns: minmax(0, 1.38fr) minmax(0, 1fr);
      gap: .ui-space(14px) [];
    }
    .quick {
      display: flex;
      flex-direction: column;
    }
    .shortcuts {
      flex-direction: column;
      flex: 1;
    }
    .shortcuts .b_btn {
      flex-direction: row;
      text-align: left;
      padding: .ui-space(10px) [] .ui-space(12px) [];
    }
    .shortcuts .b_btn + .b_btn {
      border-left: none;
      border-top: 1px solid var(--workspace-border);
    }
    .shortcuts small,
    .arrow {
      display: block;
    }
  }
  @media (max-width: 330px) {
    .paper-art {
      right: .ui-space(12px) [];
      width: .ui-layout(44px) [];
      height: .ui-layout(32px) [];
    }
    .hero::after {
      display: none;
    }
    .hero {
      padding: .ui-space(12px) [];
    }
  }
</style>
