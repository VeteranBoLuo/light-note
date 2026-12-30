<template>
  <BModalSheet
    v-if="service === 'tags'"
    :visible="open"
    :title="tagTitle"
    :close-disabled="saving"
    width="min(var(--ui-layout-480, 480px), 92vw)"
    mobile-height="auto"
    @update:visible="close"
  >
    <template #title>
      <span class="tag-title">
        <SvgIcon :src="icon.resource.tag" :size="21" color="var(--workspace-purple-text)" aria-hidden="true" />
        {{ tagTitle }}
      </span>
    </template>
    <div class="tag-settings">
      <div class="scope-block">
        <strong>{{ l('rangeCol') }}</strong>
        <BRadio
          v-model:value="scope"
          variant="segment"
          block
          :disabled="saving || initializing || loadFailed"
          :aria-label="l('rangeCol')"
          :options="[
            { value: 'new', label: l('newBookmarksOnly') },
            { value: 'all', label: l('allBookmarks') },
          ]"
        />
        <div aria-live="polite">
          <BLoading v-if="initializing || previewing" inline delayed loading />
          <div v-else-if="loadFailed || previewFailed" role="alert"
            >{{ l('servicesUnavailable') }}
            <BButton type="text" @click="loadFailed ? readScope() : preview()">{{ l('retry') }}</BButton>
          </div>
          <p v-else-if="scope === 'new'" class="tag-note">{{ l(run ? 'tagBatchStop' : 'tagNewOnly') }}</p>
          <template v-else-if="run && (run.state !== 'completed' || run.discovered)">
            <div class="batch-head">
              <b :class="{ warn: paused || waiting }">{{
                l(paused ? 'tagBatchPause' : completed ? 'tagBatchDone' : waiting ? 'tagBatchWait' : 'tagBatchRun')
              }}</b>
              <span>{{
                l('tagBatchCount', {
                  progress: run.total ? run.processed + ' / ' + run.total : run.processed,
                  skipped: run.skipped,
                })
              }}</span>
            </div>
            <p class="tag-note">{{
              l(
                paused
                  ? 'historyPauseTip'
                  : completed
                    ? 'tagBatchComplete'
                    : waiting
                      ? 'historyReason'
                      : 'tagBatchInfo',
              )
            }}</p>
          </template>
          <p v-else-if="total" class="tag-note"
            ><i18n-t keypath="autoServices.previewTags" scope="global"
              ><template #n
                ><b>{{ total.toLocaleString() }}</b></template
              ></i18n-t
            ></p
          >
          <p v-else class="tag-note">{{ l('tagBatchNoWork') }}</p>
        </div>
      </div>
      <div class="matching">
        <strong>{{ l('tagMatch') }}</strong>
        <p class="tag-note">{{ l('matchHint') }}</p>
        <TagCreationOption v-model="create" :disabled="saving" />
      </div>
      <div class="tag-usage">
        <SvgIcon :src="icon.organize.spark" :size="19" color="var(--workspace-purple-text)" aria-hidden="true" />
        <div>
          <div class="tag-usage-heading">
            <strong>{{ l('tagCost') }}</strong>
            <BButton
              type="text"
              size="small"
              :aria-expanded="expanded"
              :aria-controls="infoId"
              @click="expanded = !expanded"
            >
              {{ expanded ? l('collapseDetails') : l('aboutRecognition') }}
              <SvgIcon :src="icon.arrow_right" :size="14" class="disclosure-arrow" aria-hidden="true" />
            </BButton>
          </div>
          <p class="tag-note">{{ l(board?.creditEnabled === false ? 'tagFreeOnly' : 'sharedRecognitionLimit') }}</p>
          <p v-show="expanded" :id="infoId" class="tag-note tag-detail">{{ l('recognitionDetails') }}</p>
        </div>
      </div>
    </div>
    <template #footer>
      <BModalActions>
        <BButton :disabled="saving" @click="close(false)">{{ l('cancel') }}</BButton>
        <BButton type="primary" :loading="saving" :disabled="blocked" @click="submit(false)">
          {{ submitText }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
  <BModalSheet
    v-else-if="service === 'archive'"
    :visible="open"
    :title="label('archive')"
    :close-disabled="saving"
    width="min(var(--ui-layout-480, 480px), 92vw)"
    mobile-height="auto"
    @update:visible="close"
  >
    <div class="archive-settings">
      <strong>{{ l('archiveScope') }}</strong>
      <BRadio
        v-model:value="scope"
        variant="segment"
        block
        :disabled="saving"
        :aria-label="l('archiveScope')"
        :options="[
          { value: 'new', label: l('newBookmarksOnly') },
          { value: 'all', label: l('allBookmarks') },
        ]"
      />
      <p aria-live="polite">{{ l(scope === 'new' ? 'archiveNewHint' : 'archiveAllHint') }}</p>
      <small>{{ l('archiveRetention') }}</small>
      <div v-if="failures?.length" class="archive-failures">
        <BButton type="text" :aria-expanded="expanded" :aria-controls="infoId" @click="expanded = !expanded">
          {{ l('archiveIssues', { n: failures.reduce((total, item) => total + Number(item.count), 0) }) }}
          <SvgIcon :src="icon.arrow_right" :size="14" class="disclosure-arrow" aria-hidden="true" />
        </BButton>
        <div v-show="expanded" :id="infoId">
          <small v-for="failure in failures" :key="failure.reason">
            {{ failure.count }} ×
            {{
              t(
                te('bookmarkMg.archiveFailure.' + failure.reason)
                  ? 'bookmarkMg.archiveFailure.' + failure.reason
                  : 'bookmarkMg.archiveFailureUnknown',
              )
            }}
          </small>
        </div>
      </div>
    </div>
    <template #footer>
      <BModalActions>
        <BButton :disabled="saving" @click="close(false)">{{ l('cancel') }}</BButton>
        <BButton type="primary" :loading="saving" @click="submit(false)">
          {{ active ? l('saveSettings') : l('enable') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
  <BModal
    v-else
    :visible="open"
    @update:visible="close"
    :title="service === 'setup' ? l('chooseServices') : label(service)"
    :show-footer="false"
    :close-disabled="saving"
    width="var(--ui-layout-480,480px)"
  >
    <div class="consent">
      <p>{{ l('lightnoteWillAccessYourBookmarksInThe') }}</p>
      <template v-if="service === 'setup'">
        <BCheckbox v-model="health">{{ label('health') }}</BCheckbox>
        <BCheckbox v-model="archive">{{ l('archiveNewlySavedPages') }}</BCheckbox>
        <small>{{ l('enableSmartTaggingSeparatelyInMembershipNo') }}</small>
      </template>
      <div class="actions"
        ><BButton :disabled="saving" @click="service === 'setup' ? submit(true) : (open = false)">{{
          service === 'setup' ? l('later') : l('cancel')
        }}</BButton>
        <BButton type="primary" :loading="saving" @click="submit(false)">{{
          service === 'setup' || active ? l('saveSettings') : l('enable')
        }}</BButton></div
      >
    </div>
  </BModal>
</template>
<script setup lang="ts">
  import { computed, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import TagCreationOption from './TagCreationOption.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { useServiceText } from './serviceUi';
  import { membershipService as api, type Board, type Service } from '@/api/memberServices';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  const { t, te } = useI18n();
  const { l, label } = useServiceText();
  const props = defineProps<{
    service: Service | 'setup';
    active?: boolean;
    saving: boolean;
    initialScope?: 'new' | 'all';
    allowCreate?: boolean;
    failures?: { reason: string; count: number }[];
  }>();
  const emit = defineEmits<{ save: [payload: Record<string, unknown>] }>();
  const open = defineModel<boolean>('visible');
  const tagTitle = computed(() => label('tags'));
  const expanded = ref(false);
  const infoId = useId();
  const create = ref(false),
    archive = ref(false),
    health = ref(false),
    scope = ref<'new' | 'all'>('new');
  const board = ref<Board>(),
    initializing = ref(false),
    loadFailed = ref(false),
    previewing = ref(false),
    previewFailed = ref(false),
    total = ref(0);
  const run = computed(() => (board.value?.run?.state === 'cancelled' ? null : board.value?.run));
  const paused = computed(() => run.value?.state === 'paused');
  const completed = computed(() => run.value?.state === 'completed');
  const waiting = computed(() => !!board.value?.queue.waitingHistory);
  const blocked = computed(() => initializing.value || loadFailed.value || previewing.value || previewFailed.value);
  const submitText = computed(() => {
    if (run.value && scope.value === 'new') return l('tagSaveStop');
    if (!run.value && scope.value === 'all' && total.value)
      return l(props.active ? 'tagSaveStart' : 'historyEnableConfirm');
    return l(props.active ? 'saveSettings' : 'enable');
  });
  let request = 0;
  async function readScope() {
    const id = ++request;
    initializing.value = true;
    loadFailed.value = false;
    try {
      const data = await api<Board>('board');
      if (id !== request) return;
      board.value = data;
      scope.value = run.value ? 'all' : 'new';
    } catch {
      if (id === request) loadFailed.value = true;
    } finally {
      if (id === request) initializing.value = false;
    }
  }
  async function preview() {
    const id = ++request;
    previewing.value = true;
    previewFailed.value = false;
    try {
      const data = await api<{ total: number }>('previewHistory');
      if (id === request) total.value = data.total;
    } catch {
      if (id === request) previewFailed.value = true;
    } finally {
      if (id === request) previewing.value = false;
    }
  }
  watch(
    open,
    (visible) => {
      ++request;
      if (!visible) return;
      board.value = undefined;
      initializing.value = loadFailed.value = previewing.value = previewFailed.value = false;
      total.value = 0;
      expanded.value = false;
      scope.value = props.service === 'archive' ? props.initialScope || 'new' : 'new';
      create.value = !!props.allowCreate;
      archive.value = health.value = false;
      if (props.service === 'tags' && props.active) void readScope();
    },
    { immediate: true },
  );
  watch(
    scope,
    (value) => {
      if (!open.value || props.service !== 'tags' || run.value || initializing.value) return;
      ++request;
      total.value = 0;
      previewing.value = previewFailed.value = false;
      if (value === 'all') void preview();
    },
    { flush: 'sync' },
  );
  function close(v: boolean) {
    if (v || props.saving) return;
    if (props.service === 'setup') submit(true);
    else open.value = false;
  }
  function submit(skip: boolean) {
    if (props.service === 'tags' && blocked.value) return;
    emit('save', {
      service: props.service,
      enabled: true,
      create: create.value,
      consent: true,
      ...(props.service === 'tags'
        ? {
            tagScope: scope.value,
            batch: run.value?.batch ?? null,
            historyConsent: scope.value === 'all' && !run.value && total.value > 0,
          }
        : { scope: props.service === 'setup' ? 'new' : scope.value }),
      archive: !skip && archive.value,
      health: !skip && health.value,
    });
  }
</script>
<style scoped>
  .archive-settings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
    line-height: 1.6;
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
  }
  .archive-settings p {
    margin: 0;
  }
  .archive-settings small {
    display: block;
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .archive-failures {
    padding-top: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-divider-color);
  }
  .archive-failures .b_btn {
    padding-inline: 0;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .archive-failures small {
    margin-top: var(--ui-space-8, 8px);
  }
  .consent {
    display: grid;
    gap: var(--ui-space-16, 16px);
    line-height: 1.7;
  }
  .consent p {
    margin: 0;
  }
  .consent small {
    color: var(--sub-text-color);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
  }

  .tag-title,
  .batch-head,
  .tag-usage-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .tag-settings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-18, 18px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .tag-settings p {
    margin: 0;
  }
  .scope-block {
    display: grid;
    gap: var(--ui-space-10, 10px);
  }
  .scope-block .tag-note b {
    color: var(--workspace-purple-text);
  }
  .batch-head {
    justify-content: space-between;
    flex-wrap: wrap;
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .batch-head b {
    color: var(--success-color);
  }
  .batch-head .warn {
    color: var(--warning-color);
  }
  .matching .tag-choice {
    margin-top: var(--ui-space-12, 12px);
  }
  .scope-block > div:last-child {
    min-height: calc(var(--ui-font-14, 14px) * 3.2);
  }
  .tag-settings strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .tag-settings .tag-note {
    display: block;
    margin-top: var(--ui-space-4, 4px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .tag-usage {
    border-top: 1px solid var(--workspace-border);
    padding-top: var(--ui-space-14, 14px);
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }
  .tag-usage > :first-child {
    margin-top: var(--ui-space-4, 4px);
  }
  .tag-usage-heading {
    flex-wrap: wrap;
    justify-content: space-between;
    row-gap: 0;
  }
  .tag-usage-heading .b_btn {
    padding-inline: 0;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-purple-text);
  }
  .disclosure-arrow {
    transform: rotate(90deg);
  }
  [aria-expanded='true'] .disclosure-arrow {
    transform: rotate(-90deg);
  }
  .tag-settings .tag-detail {
    margin-top: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
  }
</style>
