<template>
  <PublicationReadingLayout
    v-if="current"
    class="public-review-panel"
    :title="current.title"
    :meta="meta"
    :mobile="mobile"
  >
    <template v-if="!selecting" #actions>
      <template v-if="report">
        <template v-if="report.status === 'pending'">
          <BButton type="secondary" :disabled="busy" @click="emit('decision', 'dismiss')">{{
            t('publicResources.dismiss')
          }}</BButton>
          <BButton type="danger" :disabled="busy" @click="emit('decision', 'removeReport')">{{
            t('publicResources.remove')
          }}</BButton>
        </template>
      </template>
      <BButton v-else-if="detail.removed" type="secondary" :disabled="busy" @click="emit('decision', 'unlock')">{{
        t('publicResources.unlock')
      }}</BButton>
      <BButton
        v-else-if="publishedView && isPublic"
        type="danger"
        :disabled="busy"
        @click="emit('decision', 'remove')"
        >{{ t('publicResources.remove') }}</BButton
      >
      <template v-else-if="!publishedView && detail.hasPending && !detail.withdrawn">
        <BButton type="secondary" :disabled="busy" @click="emit('decision', 'reject')">{{
          t('publicResources.reject')
        }}</BButton>
        <BButton type="primary" :disabled="busy" @click="emit('decision', 'approve')">{{
          t('publicResources.approve')
        }}</BButton>
      </template>
    </template>
    <template #notice>
      <p v-if="failure" class="review-failure" role="alert">{{ failure }}</p>
      <p v-if="attention" class="review-attention">{{ attention }}</p>
      <div v-if="isUpdate || detail.actions.length > 1" class="review-context" :class="{ 'is-mobile': mobile }">
        <span v-if="isUpdate">{{ t('publicResources.review.updateHint', { time: day(published!.createdAt) }) }}</span>
        <BButton
          v-if="isUpdate && !selecting"
          class="review-link is-danger"
          type="text"
          size="inline"
          :disabled="busy"
          @click="emit('decision', 'remove')"
          >{{ t('publicResources.review.takeDown') }}</BButton
        >
        <BButton
          v-if="detail.actions.length > 1"
          class="review-link"
          type="text"
          size="inline"
          :aria-expanded="historyOpen"
          @click="toggleHistory"
          >{{ t('publicResources.history') }}</BButton
        >
        <BTabs v-if="isUpdate" v-model:active-tab="reading" class="review-reading" variant="pill" :options="readings" />
      </div>
      <div v-if="historyOpen" class="review-history">
        <p v-if="historyError" role="alert"
          >{{ t('publicResources.error') }}
          <BButton type="text" @click="loadHistory(historyPage)">{{ t('publicResources.retry') }}</BButton></p
        >
        <ol :aria-busy="historyLoading">
          <li v-for="action in actions" :key="action.publicId">
            <time :datetime="action.createdAt">{{ day(action.createdAt, true) }}</time>
            <span
              >{{ action.actorName }} · {{ t('publicResources.actions.' + action.action)
              }}{{ action.reason ? ' · ' + action.reason : '' }}</span
            >
          </li>
        </ol>
        <BPagination
          v-if="historyTotal > 20"
          :current="historyPage"
          :page-size="20"
          :show-size-selector="false"
          :total="historyTotal"
          @page-change="loadHistory"
        />
      </div>
    </template>
    <PublicResourceAiAssessment v-if="aiEnabled || current.ai" :assessment="current" enabled />
    <PublicationChanges v-if="isUpdate && reading === 'changes'" :previous="published!" :next="current" />
    <PublicationContent v-else bare :material="{ ...current, kind: detail.kind }" />
    <p v-if="detail.kind === 'bookmark'" class="review-scope">{{ t('publicResources.linkScope') }}</p>
  </PublicationReadingLayout>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    publicGet,
    type ModerationAction,
    type ModerationDetail,
    type PublicPage,
    type PublicReport,
  } from '@/api/publicResources';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import PublicationChanges from './PublicationChanges.vue';
  import PublicationContent from './PublicationContent.vue';
  import PublicationReadingLayout from './PublicationReadingLayout.vue';
  import PublicResourceAiAssessment from './PublicResourceAiAssessment.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPagination from '@/components/base/BasicComponents/BPagination.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  const props = defineProps<{
    detail: ModerationDetail;
    report?: PublicReport | null;
    busy?: boolean;
    mobile?: boolean;
    /** Batch selection moves every decision to the shared bar. */
    selecting?: boolean;
    aiEnabled?: boolean;
    publishedView?: boolean;
    failure?: string;
  }>();
  const emit = defineEmits<{ decision: [action: string] }>();
  const { t, locale } = useI18n();
  const reading = ref('changes'),
    actions = ref<ModerationAction[]>([]),
    historyOpen = ref(false),
    historyPage = ref(1),
    historyTotal = ref(0),
    historyLoading = ref(false),
    historyError = ref(false);
  let historyGeneration = 0;
  const byRevision = (revision: number | null) => props.detail.revisions.find((r) => r.revision === revision);
  const published = computed(() => byRevision(props.detail.publishedRevision));
  // A report is judged on the version that was reported, never on a later edit.
  const current = computed(
    () => props.report?.evidence || (props.publishedView ? published.value : byRevision(props.detail.latestRevision)),
  );
  const isPublic = computed(() => !!published.value && !props.detail.removed && !props.detail.withdrawn);
  const isUpdate = computed(
    () =>
      !props.report &&
      !props.publishedView &&
      isPublic.value &&
      props.detail.hasPending &&
      props.detail.publishedRevision !== props.detail.latestRevision,
  );
  const attention = computed(() => props.report?.reason || (props.detail.removed ? props.detail.reason : ''));
  const day = (value: string, withTime = false) => publicResourceDay(value, locale.value, withTime);
  const meta = computed(() =>
    [props.detail.authorName, day(current.value?.createdAt || '', true)].filter(Boolean).join(' · '),
  );
  const readings = computed(() =>
    ['changes', 'full'].map((key) => ({ key, label: t('publicResources.review.' + key) })),
  );
  async function loadHistory(page = 1) {
    const generation = ++historyGeneration;
    historyPage.value = page;
    historyLoading.value = true;
    historyError.value = false;
    try {
      const data = await publicGet<PublicPage<ModerationAction>>(`moderation/${props.detail.publicId}/history`, {
        page,
      });
      if (generation !== historyGeneration) return;
      actions.value = data.items;
      historyTotal.value = data.total;
    } catch {
      if (generation === historyGeneration) historyError.value = true;
    } finally {
      if (generation === historyGeneration) historyLoading.value = false;
    }
  }
  function toggleHistory() {
    historyOpen.value = !historyOpen.value;
    if (historyOpen.value) void loadHistory();
  }
  watch(
    () => [props.detail.publicId, props.detail.version],
    () => {
      historyGeneration++;
      historyOpen.value = false;
      actions.value = [];
      historyTotal.value = 0;
      reading.value = 'changes';
    },
  );
  onBeforeUnmount(() => {
    historyGeneration++;
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  p {
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  .review-context {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(4px) [] .ui-space(14px) [];
    min-height: .ui-control(34px) [];
    margin-top: .ui-space(10px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
  }
  .review-link.b_btn {
    height: auto;
    padding: 0;
    line-height: inherit;
  }
  .review-link.is-danger:not(:disabled) {
    color: var(--danger-color);
  }
  .review-context > .review-reading {
    margin: 0 0 0 auto;
  }
  .review-context.is-mobile > span {
    flex-basis: 100%;
  }
  .review-failure {
    margin: .ui-space(12px) [] 0 0;
    color: var(--warning-color);
    font-size: .ui-font(14px) [];
  }
  .review-attention {
    margin: .ui-space(16px) [] 0 0;
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border-radius: 12px;
    background: var(--button-danger-wash);
    font-size: .ui-font(14px) [];
  }
  .review-history,
  .review-scope {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .review-history ol {
    margin: .ui-space(10px) [] 0 0;
    padding: 0;
    list-style: none;
    line-height: 2;
  }
  .review-history li {
    display: flex;
    gap: .ui-space(16px) [];
  }
  .review-history time {
    flex-shrink: 0;
  }
  .review-history span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .review-scope {
    margin: .ui-space(24px) [] 0 0;
  }
</style>
