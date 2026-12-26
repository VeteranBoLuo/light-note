<template>
  <NoteImportStage
    v-if="loaded && !records.length"
    :title="t(failed ? 'noteTransfer.recordsFailed' : 'noteTransfer.emptyRecords')"
    :description="failed ? '' : t('noteTransfer.emptyRecordsHint')"
    full
  >
    <BButton class="note-import-records__empty" type="primary" size="large" @click="failed ? load() : emit('pick')">
      {{ t(failed ? 'common.retry' : 'noteTransfer.goImport') }}
    </BButton>
  </NoteImportStage>
  <div v-else class="note-import-records" :class="{ 'is-detail': detailOpen }">
    <section v-show="!mobile || !detailOpen" class="note-import-records__side">
      <div v-auto-scrollbar class="note-import-records__list">
        <BLoading v-if="!loaded" delayed inline loading :title="t('common.loading')" />
        <template v-for="group in groups" :key="group.key">
          <h4>{{ t(`noteTransfer.group.${group.key}`) }}</h4>
          <BButton
            v-for="record in group.records"
            :key="record.id"
            type="text"
            class="note-import-records__row"
            :class="{ 'is-active': !mobile && record.id === selectedId }"
            :aria-current="record.id === selectedId ? 'true' : undefined"
            @click="select(record.id)"
          >
            <SvgIcon :src="noteImportSourceIcon(record.source)" size="40" aria-hidden="true" />
            <span class="note-import-records__name">
              <strong>{{ noteImportRecordName(record, t) }}</strong>
              <small>{{ recordMeta(record) }}</small>
            </span>
            <BChip v-if="chip(record)" class="note-import-records__chip" :tone="chip(record)!.tone">
              {{ chip(record)!.label }}
            </BChip>
            <SvgIcon
              v-if="mobile"
              class="note-import-records__enter"
              :src="icon.arrow_right"
              size="14"
              aria-hidden="true"
            />
          </BButton>
        </template>
      </div>
      <p class="note-import-records__retention">{{ t('noteTransfer.retention') }}</p>
    </section>

    <section v-if="current && (!mobile || detailOpen)" class="note-import-records__detail">
      <header>
        <NoteImportScene banner />
        <SvgIcon :src="noteImportSourceIcon(current.source)" :size="mobile ? 48 : 56" aria-hidden="true" />
        <div class="note-import-records__heading">
          <h3>{{ noteImportRecordName(current, t) }}</h3>
          <p>{{ noteImportSourceLabel(current.source?.kind, t) }} · {{ time(current.createTime) }}</p>
        </div>
        <div v-if="!mobile" class="note-import-records__actions">
          <BButton v-if="removable" type="ghost" :disabled="Boolean(busy)" @click="remove">
            {{ t(waiting ? 'noteTransfer.giveUp' : 'common.delete') }}
          </BButton>
          <BButton v-if="action" type="primary" :loading="busy === 'action'" @click="action.run">{{
            action.label
          }}</BButton>
        </div>
      </header>
      <div ref="bodyRef" v-auto-scrollbar class="note-import-records__body">
        <p v-if="tip" class="note-import-records__tip">{{ tip }}</p>
        <BLoading v-if="detailLoading" delayed inline loading :title="t('common.loading')" />
        <div v-else-if="detailFailed" class="note-import-records__tip" role="alert">
          {{ t('noteTransfer.recordsFailed') }}
          <BButton type="text" @click="loadDetail">{{ t('common.retry') }}</BButton>
        </div>
        <template v-else-if="detail">
          <section v-if="failures.length" class="note-import-records__failures">
            <h4>{{
              t(waiting ? 'noteTransfer.cannotCount' : 'noteTransfer.failedCount', { count: failures.length })
            }}</h4>
            <div v-for="item in failures.slice(0, 50)" :key="item.id">
              <span>{{ item.title }}</span>
              <small>{{ t(noteImportErrorKey(item.errorCode)) }}</small>
            </div>
          </section>
          <NoteImportPaper
            v-if="single"
            :key="single.id"
            class="note-import-records__paper"
            :task-id="detail.id"
            :item="single"
            :meta="t('noteTransfer.inPlace', { name: place(single) })"
          />
          <template v-else-if="notes.length">
            <h4 class="note-import-records__count">
              {{ t(waiting ? 'noteTransfer.chosenNotes' : 'noteTransfer.doneNotes', { count: notes.length }) }}
              <span>{{ t(waiting ? 'noteTransfer.toPlace' : 'noteTransfer.inPlace', { name: targetName }) }}</span>
            </h4>
            <div class="note-import-records__grid">
              <component
                :is="canOpen(item) ? BButton : 'div'"
                v-for="item in notes.slice(0, shown)"
                :key="item.id"
                class="note-import-records__card"
                :class="{ 'is-gone': isGone(item) }"
                v-bind="
                  canOpen(item) ? { type: 'text', 'aria-label': t('noteTransfer.openNote', { name: item.title }) } : {}
                "
                @click="canOpen(item) && emit('openNote', item.noteId!)"
              >
                <span class="note-import-records__copy">
                  <strong>{{ item.title }}</strong>
                  <span class="note-import-records__excerpt">{{ item.excerpt }}</span>
                  <small>
                    <SvgIcon
                      :class="{ 'is-markdown': item.type === 'markdown' }"
                      :src="item.type === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml"
                      size="14"
                      aria-hidden="true"
                    />
                    <span>{{ isGone(item) ? t('noteTransfer.inTrash') : place(item) }}</span>
                  </small>
                </span>
                <template v-if="item.cover && !isGone(item)">
                  <ManagedImagePreview
                    v-if="item.noteId"
                    class="note-import-records__cover"
                    :source="{ sourceType: 'note', sourceId: item.noteId }"
                  >
                    <template #fallback><SvgIcon :src="icon.toolbox.image" size="18" aria-hidden="true" /></template>
                  </ManagedImagePreview>
                  <img
                    v-else-if="!brokenCovers.has(item.id)"
                    class="note-import-records__cover"
                    :src="`/api/note/imports/image?id=${detail.id}&key=${item.cover}`"
                    alt=""
                    loading="lazy"
                    @error="brokenCovers.add(item.id)"
                  />
                </template>
              </component>
            </div>
            <BButton v-if="notes.length > shown" class="note-import-records__more" type="text" @click="shown += PAGE">
              {{ t('noteTransfer.showMore', { count: Math.min(PAGE, notes.length - shown) }) }}
            </BButton>
          </template>
        </template>
      </div>
      <footer v-if="mobile">
        <BButton v-if="removable" type="ghost" :disabled="Boolean(busy)" @click="remove">
          {{ t(waiting ? 'noteTransfer.giveUp' : 'common.delete') }}
        </BButton>
        <BButton v-if="action" type="primary" :loading="busy === 'action'" @click="action.run">{{
          action.label
        }}</BButton>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { NoteImportItem, NoteImportRecord, NoteImportTask } from '@lightnote/shared/note-transfer';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import ManagedImagePreview from '@/components/imagePreview/ManagedImagePreview.vue';
  import icon from '@/config/icon';
  import { useNoteImportStore } from '@/store';
  import { isActiveImport } from '@/store/noteImport';
  import { noteImportErrorKey } from '@/utils/noteImportError';
  import {
    noteImportDay,
    noteImportPath,
    noteImportRecordName,
    noteImportSourceIcon,
    noteImportSourceLabel,
    noteImportTime,
  } from '@/utils/noteImportPresentation';
  import NoteImportPaper from './NoteImportPaper.vue';
  import NoteImportScene from './NoteImportScene.vue';
  import NoteImportStage from './NoteImportStage.vue';

  const props = defineProps<{ mobile: boolean }>();
  const detailOpen = defineModel<boolean>('detailOpen', { default: false });
  const emit = defineEmits<{
    pick: [];
    openTask: [id: string];
    openNote: [id: string];
    openLibrary: [parentId: string | null];
    clearable: [value: boolean];
  }>();
  const { t, locale } = useI18n();
  const store = useNoteImportStore();
  const PAGE = 60;
  const records = ref<NoteImportRecord[]>([]);
  const loaded = ref(false);
  const failed = ref(false);
  const selectedId = ref('');
  const detail = ref<NoteImportTask | null>(null);
  const detailLoading = ref(false);
  const detailFailed = ref(false);
  const shown = ref(PAGE);
  const busy = ref('');
  const brokenCovers = reactive(new Set<string>());
  const bodyRef = ref<HTMLElement | null>(null);
  let alive = true;
  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const current = computed(() => records.value.find((record) => record.id === selectedId.value) || null);
  const time = (value: string | null, full = true) => noteImportTime(value, t, locale.value, full);
  const groups = computed(() =>
    (['today', 'yesterday', 'earlier'] as const)
      .map((key) => ({
        key,
        records: records.value.filter((record) => {
          const day = noteImportDay(record.createTime);
          return (day === 'tomorrow' ? 'today' : day) === key;
        }),
      }))
      .filter((group) => group.records.length),
  );
  function recordMeta(record: NoteImportRecord) {
    const at = time(record.createTime, false);
    if (!record.itemCount) return isActiveImport(record.status) ? t('noteTransfer.recordReading', { time: at }) : at;
    // 导完的写真正进了笔记库的篇数，还没导的写一共读出多少篇。
    return t('noteTransfer.recordMeta', { count: record.completedCount || record.itemCount, time: at });
  }
  function chip(record: NoteImportRecord): { tone: 'pin' | 'pending' | 'neutral' | 'danger'; label: string } | null {
    const label = (key: string, count = 0) => t(`noteTransfer.state.${key}`, { count });
    if (record.status === 'review' || record.status === 'uploading')
      return { tone: 'pin', label: label(record.status) };
    if (isActiveImport(record.status)) return { tone: 'pin', label: label(record.status) };
    if (record.status === 'paused') return { tone: 'pending', label: label('paused') };
    if (record.completedCount && record.failedCount)
      return { tone: 'pending', label: label('partial', record.failedCount) };
    if (record.completedCount) return null;
    return {
      tone: record.status === 'expired' ? 'neutral' : 'danger',
      label: label(record.status === 'expired' ? 'expired' : 'failed'),
    };
  }

  const waiting = computed(() => ['review', 'uploading'].includes(current.value?.status || ''));
  const removable = computed(() => Boolean(current.value) && !['queued', 'running'].includes(current.value!.status));
  const targetName = computed(() => current.value?.parentTitle || t('note.knowledgeRoot'));
  const place = (item: NoteImportItem) => noteImportPath(item) || targetName.value;
  const isGone = (item: NoteImportItem) => Boolean(item.noteId) && item.noteAvailable === false;
  const canOpen = (item: NoteImportItem) => Boolean(item.noteId) && !isGone(item);
  const ownNotes = computed(() => detail.value?.items.filter((item) => item.type !== 'folder') || []);
  const notes = computed(() =>
    ownNotes.value.filter((item) =>
      waiting.value ? item.selected && item.status !== 'failed' : item.status === 'completed',
    ),
  );
  const failures = computed(() => ownNotes.value.filter((item) => item.status === 'failed'));
  /** 只有一篇时直接看全文；临时文件过期后改用卡片。 */
  const single = computed(() =>
    ownNotes.value.length === 1 &&
    notes.value.length === 1 &&
    detail.value?.status !== 'expired' &&
    !isGone(notes.value[0])
      ? notes.value[0]
      : null,
  );
  const tip = computed(() => {
    const record = current.value;
    if (!record) return '';
    if (record.status === 'review') return t('noteTransfer.tipReview', { time: time(record.expiresAt) });
    if (record.status === 'uploading') return t('noteTransfer.tipUploading');
    if (record.status === 'parsing') return t('noteTransfer.tipParsing');
    if (record.status === 'queued' || record.status === 'running') return t('noteTransfer.tipRunning');
    const left = Math.max(0, record.selectedCount - record.completedCount - record.failedCount);
    if (record.status === 'paused') return t('noteTransfer.stoppedHint', { count: left });
    if (record.completedCount) return '';
    if (record.status === 'expired') return t('noteTransfer.tipExpired');
    return t(noteImportErrorKey(record.errorCode));
  });
  const action = computed(() => {
    const record = current.value;
    if (!record) return null;
    const open = () => emit('openTask', record.id);
    if (record.status === 'review') return { label: t('noteTransfer.continue'), run: open };
    if (record.status === 'uploading') return { label: t('noteTransfer.readAgain'), run: open };
    if (isActiveImport(record.status)) return { label: t('noteTransfer.view'), run: open };
    if (record.status === 'paused') return { label: t('noteTransfer.continue'), run: open };
    if (record.completedCount)
      return {
        label: t('noteTransfer.viewInLibrary'),
        run: () => emit('openLibrary', record.parentTitle ? record.parentId : null),
      };
    return { label: t('noteTransfer.reselect'), run: () => emit('pick') };
  });

  async function load() {
    clearTimeout(timer);
    try {
      const next = await store.call<NoteImportRecord[]>('list');
      if (!alive) return;
      const before = current.value;
      records.value = next;
      failed.value = false;
      emit(
        'clearable',
        next.some((record) => ['completed', 'failed', 'expired'].includes(record.status)),
      );
      if (!current.value && !props.mobile && next.length) select(next[0].id);
      else if (before && current.value && before.status !== current.value.status) void loadDetail();
    } catch {
      if (!alive) return;
      failed.value = !records.value.length;
    }
    loaded.value = true;
    // 后台任务由共享状态更新进度，这里只在有任务进行时跟着刷新列表。
    if (records.value.some((record) => isActiveImport(record.status))) timer = setTimeout(() => void load(), 4000);
  }

  function select(id: string) {
    selectedId.value = id;
    if (props.mobile) detailOpen.value = true;
    shown.value = PAGE;
    void loadDetail();
  }

  async function loadDetail() {
    const sequenceId = ++sequence;
    const id = selectedId.value;
    if (detail.value?.id !== id) detail.value = null;
    detailLoading.value = !detail.value;
    detailFailed.value = false;
    try {
      const next = await store.call<NoteImportTask>('detail', { id });
      if (!alive || sequenceId !== sequence) return;
      detail.value = next;
    } catch {
      if (sequenceId === sequence) detailFailed.value = true;
    } finally {
      if (sequenceId === sequence) detailLoading.value = false;
    }
  }

  function remove() {
    const record = current.value;
    if (!record) return;
    const name = noteImportRecordName(record, t);
    Alert.alert({
      title: waiting.value ? t('noteTransfer.abandon') : t('noteTransfer.deleteTitle', { name }),
      content: waiting.value ? t('noteTransfer.abandonHint', { name }) : t('noteTransfer.deleteHint'),
      okText: t(waiting.value ? 'noteTransfer.giveUp' : 'common.delete'),
      okType: 'danger',
      onOk: async () => {
        busy.value = 'remove';
        try {
          await store.call('dismiss', { id: record.id });
          store.forget(record.id);
          if (!alive) return;
          selectedId.value = '';
          detail.value = null;
          detailOpen.value = false;
          await load();
        } catch (error: any) {
          message.error(t(noteImportErrorKey(error?.code)));
        } finally {
          busy.value = '';
        }
      },
    });
  }
  function clearDone() {
    Alert.alert({
      title: t('noteTransfer.clearTitle'),
      content: t('noteTransfer.clearHint'),
      okText: t('noteTransfer.clearDone'),
      okType: 'danger',
      onOk: async () => {
        try {
          const { clearedCount } = await store.call<{ clearedCount: number }>('clear-history');
          message.success(t('noteTransfer.cleared', { count: clearedCount }));
          if (alive) await load();
        } catch (error: any) {
          message.error(t(noteImportErrorKey(error?.code)));
        }
      },
    });
  }

  watch(selectedId, async () => {
    await nextTick();
    if (bodyRef.value) bodyRef.value.scrollTop = 0;
  });
  onMounted(load);
  onBeforeUnmount(() => {
    alive = false;
    clearTimeout(timer);
  });
  defineExpose({ clearDone, reload: load });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-records {
    display: grid;
    flex: 1;
    grid-template-columns: .ui-layout(380px) [] minmax(0, 1fr);
    min-height: 0;
  }
  .note-import-records__empty {
    margin-top: .ui-space(24px) [];
  }
  .note-import-records__side,
  .note-import-records__detail {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .note-import-records__side {
    border-inline-end: 1px solid var(--surface-divider-color);
  }
  .note-import-records__list {
    flex: 1;
    min-height: 0;
    padding: 0 .ui-space(10px) [] .ui-space(12px) [];
    overflow: auto;
  }
  .note-import-records__list h4 {
    margin: 0;
    padding: .ui-space(16px) [] .ui-space(12px) [] .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
  }
  .note-import-records__row.b_btn {
    justify-content: flex-start;
    gap: .ui-space(12px) [];
    width: 100%;
    height: auto;
    min-height: .ui-layout(62px) [];
    padding: .ui-space(9px) [] .ui-space(12px) [];
    border-radius: 12px;
    color: var(--text-color);
    text-align: start;
    white-space: normal;
  }
  .note-import-records__row.is-active.b_btn {
    background: var(--workspace-purple-selected);
  }
  .note-import-records__row > :first-child {
    flex: none;
  }
  .note-import-records__name {
    flex: 1;
    min-width: 0;
  }
  .note-import-records__name strong,
  .note-import-records__name small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-records__name strong {
    font-size: .ui-font(14px) [];
    font-weight: 600;
    line-height: 1.6;
  }
  small {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
    line-height: 1.5;
  }
  .note-import-records__chip {
    flex: none;
  }
  .is-active .note-import-records__chip {
    background: var(--menu-body-bg-color);
  }
  .note-import-records__enter {
    flex: none;
    color: var(--desc-color);
    opacity: 0.7;
  }
  .note-import-records__retention {
    flex: none;
    margin: 0;
    padding: .ui-space(14px) [] .ui-space(22px) [];
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: .ui-font(12.5px) [];
    line-height: 1.55;
  }

  .note-import-records__detail {
    background: var(--workspace-canvas);
  }
  header {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(18px) [];
    min-height: .ui-layout(120px) [];
    box-sizing: border-box;
    padding: .ui-space(20px) [] .ui-space(28px) [];
    overflow: hidden;
    background: var(--note-import-stage);
  }
  header > :not(svg) {
    position: relative;
    flex: none;
  }
  header > .note-import-records__heading {
    flex: 1;
    min-width: 0;
  }
  h3 {
    margin: 0;
    overflow: hidden;
    font-size: .ui-font(22px) [];
    font-weight: 700;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  header p {
    margin: .ui-space(2px) [] 0 0;
    color: var(--note-import-stage-sub);
    font-size: .ui-font(14px) [];
  }
  .note-import-records__actions {
    display: flex;
    gap: .ui-space(8px) [];
  }
  .note-import-records__actions .b_btn {
    min-height: .ui-control(36px) [];
    padding-inline: .ui-space(18px) [];
  }
  .note-import-records__actions .ghost_btn {
    background: var(--menu-body-bg-color);
  }
  .note-import-records__body {
    flex: 1;
    min-height: 0;
    padding: .ui-space(18px) [] .ui-space(28px) [] .ui-space(28px) [];
    overflow: auto;
  }
  .note-import-records__tip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin: 0 0 .ui-space(18px) [];
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    line-height: 1.6;
  }
  .note-import-records__failures {
    margin-bottom: .ui-space(22px) [];
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border-radius: 14px;
    background: var(--chip-pending-bg);
    font-size: .ui-font(14px) [];
  }
  .note-import-records__failures h4 {
    margin: 0 0 .ui-space(6px) [];
    color: var(--chip-pending-fg);
    font-size: .ui-font(14px) [];
    font-weight: 600;
  }
  .note-import-records__failures > div {
    display: flex;
    align-items: baseline;
    gap: .ui-space(16px) [];
    line-height: 2;
  }
  .note-import-records__failures > div > span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-records__failures small {
    flex: none;
    max-width: 60%;
    color: var(--chip-pending-fg);
  }
  .note-import-records__count {
    margin: 0 0 .ui-space(12px) [];
    font-size: .ui-font(14px) [];
    font-weight: 600;
  }
  .note-import-records__count span {
    margin-inline-start: .ui-space(10px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
  }
  .note-import-records__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(12px) [];
  }
  .note-import-records__grid .note-import-records__card {
    display: flex;
    align-items: stretch;
    justify-content: flex-start;
    gap: .ui-space(14px) [];
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: .ui-layout(132px) [];
    line-height: 1.5;
    padding: .ui-space(15px) [] .ui-space(16px) [] .ui-space(13px) [];
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--workspace-content);
    color: var(--text-color);
    text-align: start;
    white-space: normal;
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }
  .note-import-records__grid .note-import-records__card.is-gone {
    border-style: dashed;
    background: none;
  }
  .is-gone strong,
  .is-gone .note-import-records__excerpt {
    opacity: 0.55;
  }
  .note-import-records__copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .note-import-records__copy strong {
    overflow: hidden;
    font-size: .ui-font(15px) [];
    font-weight: 600;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-records__excerpt {
    display: -webkit-box;
    margin-top: .ui-space(4px) [];
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    font-weight: 400;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .note-import-records__copy small {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    margin-top: auto;
    font-size: .ui-font(12.5px) [];
  }
  .note-import-records__copy small > :first-child {
    flex: none;
    color: var(--workspace-note-stat);
  }
  .note-import-records__copy small > .is-markdown:first-child {
    color: var(--note-format-markdown-color);
  }
  .note-import-records__copy small > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-records__cover {
    display: grid;
    flex: none;
    place-items: center;
    width: .ui-layout(96px) [];
    height: 100%;
    overflow: hidden;
    border-radius: 9px;
    background: var(--workspace-canvas);
    color: var(--desc-color);
    object-fit: cover;
  }
  .note-import-records__cover :deep(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .note-import-records__more {
    margin: .ui-space(12px) [] auto 0;
  }
  .note-import-records__paper {
    padding: 0;
    overflow: visible;
    background: none;
  }
  .note-import-records__paper :deep(article) {
    max-width: none;
    min-height: 0;
    padding-bottom: .ui-space(24px) [];
    border-radius: 14px;
  }
  footer {
    display: flex;
    flex: none;
    gap: .ui-space(10px) [];
    padding: .ui-space(12px) [] .ui-space(16px) [];
    padding-bottom: calc(.ui-space(12px) [] + env(safe-area-inset-bottom));
    border-top: 1px solid var(--surface-divider-color);
    background: var(--menu-body-bg-color);
  }
  footer .b_btn {
    min-height: .ui-control(46px) [];
  }
  footer .primary_btn {
    flex: 1;
  }
  @media (hover: hover) {
    .note-import-records__row.b_btn:hover {
      background: var(--workspace-hover);
    }
    .note-import-records__row.is-active.b_btn:hover {
      background: var(--workspace-purple-selected);
    }
    .note-import-records__card.b_btn:not(:disabled):hover {
      border-color: var(--primary-color);
      background: var(--workspace-content);
      box-shadow: 0 10px 24px -14px rgba(42, 34, 96, 0.35);
    }
  }
  @media (max-width: 767px) {
    .note-import-records {
      display: flex;
      flex-direction: column;
    }
    .note-import-records__side,
    .note-import-records__detail {
      flex: 1;
      border: 0;
    }
    header {
      min-height: .ui-layout(104px) [];
      gap: .ui-space(14px) [];
      padding: .ui-space(18px) [] .ui-space(16px) [];
    }
    h3 {
      font-size: .ui-font(19px) [];
    }
    header p {
      font-size: .ui-font(13px) [];
    }
    .note-import-records__body {
      padding: .ui-space(16px) [];
    }
    .note-import-records__grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .note-import-records__grid .note-import-records__card {
      height: .ui-layout(124px) [];
    }
    .note-import-records__failures > div {
      display: block;
      margin-top: .ui-space(8px) [];
      line-height: 1.6;
    }
    .note-import-records__failures small {
      display: block;
      max-width: none;
    }
    .note-import-records__paper :deep(article) {
      border-radius: 14px;
    }
  }
</style>
