<template>
  <section v-if="progress" class="archive-batch" aria-live="polite">
    <div class="archive-batch-copy">
      <strong>{{ t(progress.pending ? 'bookmarkMg.backfill.running' : 'bookmarkMg.backfill.done',
        { done: ids.length - progress.pending, total: ids.length }) }}</strong>
      <span>{{ t('bookmarkMg.backfill.stats', { saved: progress.saved, failed: progress.failedIds.length,
        pending: progress.pending, skipped: progress.skipped }) }}</span>
      <BProgress v-if="progress.pending" size="small" :percent="100 * (ids.length - progress.pending) / ids.length"
        :aria-label="t('bookmarkMg.backfill.title')" />
      <span v-if="offline">{{ t('bookmarkMg.backfill.offline') }}</span>
    </div>
    <div class="archive-batch-actions">
      <BButton v-if="progress.failedIds.length" size="small" :aria-expanded="showReasons" @click="showReasons = !showReasons">
        {{ t(showReasons ? 'bookmarkMg.backfill.fold' : 'bookmarkMg.backfill.view') }}
      </BButton>
      <BButton v-if="progress.failedIds.length && !progress.pending" size="small" :disabled="busy"
        @click="start(progress.failedIds)">
        {{ t('bookmarkMg.backfill.retry') }}
      </BButton>
      <BButton size="small" @click="dismiss">{{ t(progress.pending ? 'bookmarkMg.backfill.hide' : 'common.close') }}</BButton>
    </div>
    <div v-if="showReasons && progress.failedIds.length" class="archive-batch-reasons">
      <div v-for="{ code, count } in progress.reasons" :key="code">
        {{ t('bookmarkMg.backfill.reason', { count }) }}
        {{ t(te('bookmarkMg.archiveFailure.' + code) ? 'bookmarkMg.archiveFailure.' + code : 'bookmarkMg.archiveFailureUnknown') }}
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { apiBasePost } from '@/http/request';
  import { archiveOwner } from '@/composables/useBookmarkArchives';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import type { useResourceSelection } from '@/composables/useResourceSelection';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';

  const props = defineProps<{ selection: ReturnType<typeof useResourceSelection> }>();
  const emit = defineEmits<{ refresh: [] }>();
  const { t, te } = useI18n();
  const showReasons = ref(false);
  const user = useUserStore();
  const key = computed(() => 'bookmark-archive-batch:' + archiveOwner(user));
  const busy = ref(false);
  const offline = ref(false);
  const ids = ref<string[]>([]);
  const progress = ref<{ saved: number; pending: number; failedIds: string[]; skipped: number; reasons: { code: string; count: number }[] } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let disposed = false;

  function schedule(delay = 500) {
    clearTimeout(timer);
    if (!document.hidden && !disposed && progress.value?.pending) timer = setTimeout(poll, delay);
  }

  async function poll() {
    const ticket = ++revision;
    try {
      const res = await apiBasePost('/api/bookmark/getArchiveBatchProgress', { ids: ids.value },
        { silent: true, activity: 'background' });
      if (ticket !== revision) return;
      if (res.status !== 200 || !Array.isArray(res.data?.failedIds)) throw new Error('PROGRESS_UNAVAILABLE');
      offline.value = false;
      progress.value = res.data;
      if (!res.data.pending) {
        emit('refresh');
        try { sessionStorage.removeItem(key.value); } catch { /* 无存储权限时仍可在当前页面查看进度 */ }
      }
    } catch {
      if (ticket === revision) offline.value = true;
    } finally {
      if (ticket === revision) schedule(offline.value ? 12000 : 4000);
    }
  }

  function track(next: string[]) {
    revision++;
    ids.value = next;
    showReasons.value = false;
    offline.value = false;
    progress.value = next.length ? { pending: next.length, saved: 0, skipped: 0, failedIds: [], reasons: [] } : null;
    schedule();
  }
  function dismiss() {
    track([]);
    try { sessionStorage.removeItem(key.value); } catch { /* 当前标签页未启用存储 */ }
  }
  watch(key, () => {
    let previous: string[] = [];
    try {
      const stored = JSON.parse(sessionStorage.getItem(key.value) || '[]');
      if (Array.isArray(stored) && stored.every(id => typeof id === 'string')) previous = stored;
    } catch { /* 忽略损坏的进度记录 */ }
    track(previous);
  }, { immediate: true, flush: 'sync' });
  function visibilityChanged() {
    revision++;
    schedule();
  }
  document.addEventListener('visibilitychange', visibilityChanged);
  onBeforeUnmount(() => {
    disposed = true;
    revision++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibilityChanged);
  });

  async function start(failedIds?: string[]) {
    if (busy.value || props.selection.busy.value || blockGuestWrite('archive-bookmark')) return;
    if (user.adminContext?.mode === 'readonly') {
      message.warning(t('bookmarkMg.backfill.readonly'));
      return;
    }
    const owner = key.value;
    const op = failedIds ? null : await props.selection.prepare();
    if (!op && !failedIds) return;
    const current = () => !disposed && key.value === owner && (!op || props.selection.current(op));
    const finish = () => {
      if (op) props.selection.finish(op);
      busy.value = false;
    };
    const selected = failedIds || op!.items.map(item => item.id);
    busy.value = true;
    try {
      const res = await apiBasePost('/api/bookmark/previewArchiveBatch', { ids: selected }, { silent: true });
      if (!current()) return finish();
      if (res.status !== 200 || !res.data?.fingerprint) throw new Error('PREVIEW_FAILED');
      const plan = res.data;
      const retryOnly = !plan.missing && plan.failed > 0;
      const reasons = (retry: boolean) => {
        const skipped = { saved: plan.saved, active: plan.active, failed: retry ? 0 : plan.failed,
          blocked: plan.blocked, unavailable: plan.unavailable };
        return Object.entries(skipped)
          .filter(([, count]) => count > 0)
          .map(([key, count]) => [t(`bookmarkMg.backfill.${key}`), t('bookmarkMg.backfill.count', { count })]);
      };
      if (!plan.missing && !plan.failed) {
        const details = reasons(false).map(row => row.join(' ')).join(' · ');
        message.info([t('bookmarkMg.backfill.none'), details].filter(Boolean).join(' · '));
        emit('refresh');
        return finish();
      }
      const title = t('bookmarkMg.backfill.title');
      const content = (retry: boolean) => {
        const count = plan.missing + (retry ? plan.failed : 0);
        const rows = reasons(retry).map(([label, value]) =>
          `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
        return `<div class="bookmark-archive-plan">
          <dl class="archive-plan-totals" aria-live="polite">
            <div><dt>${t('bookmarkMg.backfill.selected')}</dt><dd>${plan.total}</dd></div>
            <div class="archive-plan-target"><dt>${t('bookmarkMg.backfill.target')}</dt><dd>${count}</dd></div>
            <div><dt>${t('bookmarkMg.backfill.skipped')}</dt><dd>${plan.total - count}</dd></div>
          </dl>
          ${rows ? `<strong>${t('bookmarkMg.backfill.reasons')}</strong><dl class="archive-plan-reasons">${rows}</dl>` : ''}
          <div class="archive-plan-hint">${t('bookmarkMg.backfill.hint')}</div>
        </div>`;
      };
      Alert.alert({
        title,
        content: content(retryOnly),
        okText: t(retryOnly ? 'bookmarkMg.backfill.retry' : 'bookmarkMg.backfill.start'),
        checkbox: plan.failed && plan.missing ? {
          label: t('bookmarkMg.backfill.include', { count: plan.failed }),
          value: 'retry', title, content: content(true),
        } : undefined,
        onCancel: finish,
        async onOk(option?: string) {
          if (!current()) return finish();
          try {
            const result = await apiBasePost('/api/bookmark/batchArchive', {
              ids: selected, fingerprint: plan.fingerprint, retryFailed: retryOnly || option === 'retry',
            }, { silent: true });
            if (!current()) return;
            if (result.status !== 200 || !result.data?.ids?.length) {
              const reason = result.data?.reason;
              message.warning(t(reason === 'QUEUE_FULL' ? 'bookmarkMg.backfill.full'
                : reason === 'SELECTION_CHANGED' ? 'bookmarkMg.backfill.changed' : 'bookmarkMg.backfill.error'));
              emit('refresh');
              return;
            }
            track(result.data.ids);
            try { sessionStorage.setItem(key.value, JSON.stringify(ids.value)); } catch { /* 仅当前页面跟踪 */ }
            if (op) {
              props.selection.finish(op);
              props.selection.clear();
            }
            emit('refresh');
          } catch {
            if (current()) {
              message.warning(t('bookmarkMg.backfill.uncertain'));
              emit('refresh');
            }
          } finally {
            finish();
          }
        },
      });
    } catch {
      if (current()) message.error(t('bookmarkMg.backfill.error'));
      finish();
    }
  }
  defineExpose({ start, busy });
</script>

<style scoped>
  .archive-batch, .archive-batch-actions, .archive-batch-copy {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }
  .archive-batch {
    flex: none;
    align-items: center;
    flex-wrap: wrap;
    margin-block: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px);
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .archive-batch-copy {
    flex: 1 1 24em;
    flex-direction: column;
  }
  .archive-batch-copy span { color: var(--desc-color); }
  .archive-batch-actions { flex-wrap: wrap; }
  .archive-batch-reasons {
    flex: 1 1 100%;
    line-height: 1.6;
    max-height: 18vh;
    overflow-y: auto;
  }
</style>

<!-- Alert 在独立容器中渲染富文本，样式限定到补存预览。 -->
<style lang="less">
  .bookmark-archive-plan {
    text-align: left;
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
    dl, dt, dd { margin: 0; }
    strong, dd { color: var(--text-color); font-weight: 600; }
    .archive-plan-totals {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      align-items: center;
      background: var(--bl-input-noBorder-bg-color);
      border-radius: 12px;
      text-align: center;
      padding: var(--ui-space-12, 12px) 0;
      margin-bottom: var(--ui-space-16, 16px);
      dd {
        font-size: var(--ui-font-22, 22px);
        line-height: 1.3;
        margin-top: var(--ui-space-4, 4px);
      }
    }
    .archive-plan-target {
      border-inline: 1px solid var(--surface-border-color);
      font-weight: 600;
      &, dd { color: var(--workspace-purple-text); }
    }
    .archive-plan-reasons > div {
      display: flex;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
      margin-top: var(--ui-space-8, 8px);
      dd { flex: none; }
    }
    .archive-plan-reasons + .archive-plan-hint {
      border-top: 1px solid var(--surface-border-color);
      padding-top: var(--ui-space-12, 12px);
      margin-top: var(--ui-space-12, 12px);
    }
  }
</style>
