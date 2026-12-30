<template>
  <PublicationReadingLayout
    class="publication-reading-pane"
    :title="material?.title || item.title"
    :meta="meta"
    :mobile="mobile"
  >
    <template v-if="!selecting" #actions>
      <BButton v-if="!mobile" type="ghost" :disabled="disabled || item.sourceUnavailable" @click="emit('source')">{{
        t('publicResources.openSource')
      }}</BButton>
      <BButton
        v-if="publication && canWithdrawPublication(publication)"
        type="secondary"
        :disabled="disabled || error === 'PUBLIC_RESOURCE_VERSION_CONFLICT'"
        @click="emit('withdraw')"
        >{{
          t(
            publication.publishedRevision
              ? 'publicResources.workspace.cancelPublic'
              : 'publicResources.workspace.cancelSubmission',
          )
        }}</BButton
      >
      <BButton
        v-if="submitLabel && !showLive"
        type="primary"
        :loading="submitting"
        :disabled="disabled || closed || loading || !!error"
        @click="emit('submit')"
        >{{ t(submitLabel) }}</BButton
      >
    </template>
    <template #notice>
      <p v-if="failure" class="publication-pane__error" role="alert">{{ t(publicResourceErrorKey(failure)) }}</p>
      <p v-if="!publication" class="publication-pane__status">{{ t(`publicResources.manage.${item.kind}Scope`) }}</p>
      <div v-else :class="{ 'publication-pane__attention': needsAttention }">
        <div class="publication-pane__status">
          <PublicationStatus :status="publication.status" />
          <span v-if="!needsAttention">{{ statusText }}</span>
          <span v-if="publication.saveCount != null" class="publication-pane__saves">{{
            t(
              item.kind === 'bookmark'
                ? 'publicResources.workspace.lifetimeBookmarkSaves'
                : 'publicResources.workspace.lifetimeNoteSaves',
              publication.saveCount,
            )
          }}</span>
          <!-- 只提交过一次时，状态行已经说完，不再给记录入口。 -->
          <BButton
            v-if="records.length > 1"
            class="publication-pane__records-toggle"
            type="text"
            size="inline"
            :aria-expanded="recordsOpen"
            @click="recordsOpen = !recordsOpen"
            >{{ t('publicResources.workspace.records') }}</BButton
          >
        </div>
        <template v-if="needsAttention">
          <p v-if="publication.reason">{{ publication.reason }}</p>
          <p v-if="publication.status === 'removed'">{{ t('publicResources.removedHint') }}</p>
          <p v-else-if="publication.oldVersionPublic">{{
            t('publicResources.manage.oldVersion', { time: day(publication.publishedAt) })
          }}</p>
        </template>
      </div>
      <ol v-if="recordsOpen" class="publication-pane__records">
        <li v-for="revision in records" :key="revision.revision"
          ><time :datetime="revision.createdAt">{{ day(revision.createdAt, true) }}</time
          ><span
            >{{ t('publicResources.manage.record', { revision: revision.revision }) }} ·
            {{ t(recordStatus(revision)) }}</span
          ></li
        >
      </ol>
    </template>
    <BLoading v-if="loading" delayed inline loading :title="t('publicResources.loading')" />
    <template v-else>
      <div v-if="error" class="publication-pane__error" role="alert">
        <span>{{ t(publicResourceErrorKey(error)) }}</span>
        <BButton v-if="!isContentError" type="text" @click="recover">{{ t('publicResources.retry') }}</BButton>
      </div>
      <div v-if="material && publication" class="publication-pane__version">
        <span>{{ versionLabel }}</span>
        <BButton
          v-if="canCompare"
          type="text"
          size="small"
          :disabled="disabled || submitting"
          @click="showLive = !showLive"
        >
          {{
            t(
              showLive
                ? draft
                  ? 'publicResources.showDraft'
                  : 'publicResources.showLatest'
                : 'publicResources.showLive',
            )
          }}
        </BButton>
      </div>
      <PublicationContent v-if="material" bare :material="{ ...material, kind: item.kind }" />
    </template>
  </PublicationReadingLayout>
</template>
<script setup lang="ts">
  import { computed, ref, toRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { canWithdrawPublication, type PublicationWorkspaceItem } from '@lightnote/shared/public-resources';
  import type { PublicationRevision } from '@/api/publicResources';
  import { usePublicationReader } from '@/composables/usePublicationReader';
  import { publicationKey } from '@/composables/usePublicationSelection';
  import { publicResourceErrorKey } from '@/utils/publicResourceErrors';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import PublicationContent from './PublicationContent.vue';
  import PublicationReadingLayout from './PublicationReadingLayout.vue';
  import PublicationStatus from './PublicationStatus.vue';
  const props = defineProps<{
    item: PublicationWorkspaceItem;
    mobile?: boolean;
    /** Batch selection moves every operation to the shared bar. */
    selecting?: boolean;
    disabled?: boolean;
    /** Submissions are paused; withdrawing stays available. */
    closed?: boolean;
    submitting?: boolean;
    failure?: string;
  }>();
  const emit = defineEmits<{
    source: [];
    submit: [];
    withdraw: [];
    refresh: [];
    material: [key: string, fingerprint: string];
  }>();
  const { t, locale } = useI18n();
  const { detail, draft, loading, error, retry } = usePublicationReader(toRef(props, 'item'));
  const recordsOpen = ref(false);
  const publication = computed(() => props.item.publication);
  const day = (value: string | null, withTime = false) => publicResourceDay(value, locale.value, withTime);
  const meta = computed(
    () =>
      `${t('publicResources.' + props.item.kind)} · ${t('publicResources.updatedAt', { time: day(props.item.updatedAt) })}`,
  );
  const records = computed(() => [...(detail.value?.revisions || [])].sort((a, b) => b.revision - a.revision));
  const latest = computed(() => records.value.find((r) => r.revision === publication.value?.latestRevision));
  const showLive = ref(false);
  const live = computed(() => {
    const current = publication.value;
    if (!current || !(current.status === 'published' || current.oldVersionPublic)) return null;
    return records.value.find((revision) => revision.revision === current.publishedRevision) || null;
  });
  const original = computed(() => draft.value || latest.value || live.value);
  const canCompare = computed(() => {
    const first = original.value;
    const second = live.value;
    if (!first || !second) return false;
    if (first.fingerprint && second.fingerprint) return first.fingerprint !== second.fingerprint;
    return (
      first.title !== second.title ||
      first.body !== second.body ||
      first.url !== second.url ||
      first.description !== second.description
    );
  });
  const material = computed(() => (showLive.value && canCompare.value ? live.value : original.value));
  const versionLabel = computed(() => {
    if (showLive.value || (live.value && !canCompare.value)) return t('publicResources.liveVersion');
    return t(draft.value ? 'publicResources.currentDraft' : 'publicResources.lastSubmission');
  });
  const needsAttention = computed(() => ['rejected', 'removed'].includes(publication.value?.status || ''));
  const changed = computed(() => {
    const p = publication.value;
    if (!p || !draft.value) return false;
    const current = p.pendingRevision || p.publishedRevision;
    return records.value.find((r) => r.revision === current)?.fingerprint !== draft.value.fingerprint;
  });
  const submitLabel = computed(() => {
    const status = publication.value?.status;
    if (!status) return 'publicResources.submitReview';
    if (['rejected', 'withdrawn'].includes(status)) return 'publicResources.manage.resubmit';
    // Live and waiting items only need an action once the original has moved on.
    return status !== 'removed' && changed.value ? 'publicResources.manage.update' : '';
  });
  const statusText = computed(() => {
    const p = publication.value!;
    if (p.status === 'withdrawn') return t('publicResources.manage.hidden');
    if (p.status === 'published')
      return t(changed.value ? 'publicResources.manage.outdated' : 'publicResources.manage.live', {
        time: day(p.publishedAt),
      });
    const waiting = t('publicResources.manage.waiting', { time: day(latest.value?.createdAt || p.updatedAt) });
    return p.oldVersionPublic
      ? `${waiting}${t('publicResources.manage.oldVersion', { time: day(p.publishedAt) })}`
      : waiting;
  });
  const recordStatus = (revision: PublicationRevision) =>
    'publicResources.' +
    ({ approved: 'workspace.approved', pending_review: 'pending_review', rejected: 'rejected' }[revision.status] ||
      'workspace.obsolete');
  /** These describe the original itself: retrying without editing it cannot succeed. */
  const isContentError = computed(() =>
    [
      'PUBLIC_RESOURCE_TEXT_ONLY',
      'PUBLIC_RESOURCE_EMPTY',
      'PUBLIC_RESOURCE_TOO_LARGE',
      'PUBLIC_RESOURCE_INVALID_URL',
      'PUBLIC_RESOURCE_READ_ONLY',
      'PUBLIC_RESOURCE_REMOVED',
      'PUBLIC_RESOURCE_SOURCE_UNAVAILABLE',
    ].includes(error.value),
  );
  function recover() {
    if (error.value === 'PUBLIC_RESOURCE_VERSION_CONFLICT') emit('refresh');
    else void retry();
  }
  watch([() => publicationKey(props.item), () => publication.value?.version, loading], () => {
    showLive.value = false;
    recordsOpen.value = false;
  });
  watch(
    draft,
    (value) => {
      if (value) emit('material', publicationKey(props.item), value.fingerprint);
    },
    { immediate: true },
  );
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-pane__version {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: .ui-space(8px) [];
    margin-bottom: .ui-space(14px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    .b_btn {
      padding-inline: 0;
    }
    @media (max-width: 767px) {
      .b_btn {
        min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      }
    }
  }
  .publication-pane__status {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: .ui-space(2px) [] .ui-space(14px) [];
    margin: .ui-space(12px) [] 0 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
  }
  .publication-pane__attention {
    margin-top: .ui-space(16px) [];
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border-radius: 12px;
    background: var(--button-danger-wash);
    font-size: .ui-font(14px) [];
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .publication-pane__saves {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .publication-pane__attention p {
    margin: .ui-space(4px) [] 0 0;
  }
  .publication-pane__attention .publication-pane__status {
    margin: 0;
  }
  .publication-pane__records-toggle.b_btn {
    height: auto;
    padding: 0;
    line-height: inherit;
  }
  .publication-pane__records {
    margin: .ui-space(10px) [] 0 0;
    padding: 0;
    list-style: none;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 2;
  }
  .publication-pane__records li {
    display: flex;
    gap: .ui-space(16px) [];
  }
  .publication-pane__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(4px) [] .ui-space(12px) [];
    margin: .ui-space(12px) [] 0 0;
    color: var(--warning-color);
    font-size: .ui-font(14px) [];
    line-height: 1.7;
  }
  .publication-reading__body > .publication-pane__error {
    margin: 0 0 .ui-space(16px) [];
  }
</style>
