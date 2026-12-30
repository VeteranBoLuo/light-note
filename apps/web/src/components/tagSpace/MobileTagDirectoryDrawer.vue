<template>
  <BDrawer
    :open="open"
    placement="bottom"
    mobile-centered-header
    show-handle
    height="min(78dvh, 680px)"
    body-padding="0"
    :title="t(batchActive ? 'tagSpace.batchTitle' : 'tagSpace.switchTag')"
    :close-disabled="busy"
    :close-label="t('common.close')"
    @close="emit('update:open', false)"
  >
    <template #header-leading="{ close }">
      <BButton
        class="mobile-tag-directory__close"
        :aria-label="t('common.close')"
        :disabled="busy"
        @click="close"
      >
        <SvgIcon :src="icon.common.close" size="22" aria-hidden="true" />
      </BButton>
    </template>
    <div class="mobile-tag-directory">
      <div class="mobile-tag-directory__toolbar">
        <BInput variant="search" v-model:value="keyword" :disabled="busy" clearable height="var(--ui-control-42, 42px)" :placeholder="t('tagSpace.searchPlaceholder')">
          <template #prefix>
            <SvgIcon :src="icon.navigation.search" size="17" aria-hidden="true" />
          </template>
        </BInput>
      </div>

      <TagDirectoryBatch
        v-if="open"
        v-model:active="batchActive"
        v-model:keyword="keyword"
        v-model:busy="busy"
        mobile
        :tags="tags"
        :total="total"
        :scope="scope"
        :current-id="activeTagId"
        :open-branches="expanded"
        :read-only="readOnly || batchReadOnly"
        :disabled="loading || error || batchDisabled"
        :delete-disabled="deleteDisabled"
        @deleted="afterDelete"
        @refresh="emit('retry')"
      />
      <div v-if="error && tags.length" class="mobile-tag-directory__inline-error" role="alert">
        <span>{{ t('tagSpace.staleError') }}</span>
        <BButton size="small" @click="emit('retry')">{{ t('common.retry') }}</BButton>
      </div>

      <div
        v-if="loading && !tags.length"
        v-show="loadingHint"
        class="mobile-tag-directory__skeleton"
        :aria-label="loadingHint"
        aria-busy="true"
      >
        <span v-for="index in 8" :key="index" class="mobile-tag-directory__skeleton-row">
          <i></i>
          <b></b>
          <small></small>
        </span>
      </div>

      <div v-else-if="error && !tags.length" class="mobile-tag-directory__state" role="alert">
        <span class="mobile-tag-directory__state-icon">!</span>
        <strong>{{ t('tagSpace.loadFailedTitle') }}</strong>
        <p>{{ t('tagSpace.loadFailedDesc') }}</p>
        <BButton type="primary" @click="emit('retry')">{{ t('common.retry') }}</BButton>
      </div>

      <div v-else-if="!batchActive && !directoryTree.rows.length" class="mobile-tag-directory__state">
        <span class="mobile-tag-directory__state-icon">#</span>
        <strong>{{ keyword.trim() ? t('tagSpace.noMatchTitle') : t('tagSpace.emptyTitle') }}</strong>
        <p>{{ keyword.trim() ? t('tagSpace.switcherNoMatchDesc') : t('tagSpace.emptyDesc') }}</p>
        <BButton v-if="keyword.trim()" @click="keyword = ''">{{ t('tagSpace.clearSearch') }}</BButton>
        <BButton v-else-if="!readOnly" type="primary" @click="createTag">{{ t('tagSpace.createTag') }}</BButton>
      </div>

      <div v-else-if="!batchActive" v-auto-scrollbar class="mobile-tag-directory__list" :aria-busy="loading">
        <DirectoryRows v-slot="{ item: tagItem, guides, expandable }" :branches="directoryTree.groups">
          <TagDirectoryBranch
            :label="tagItem.name"
            :guides="guides"
            :selected="activeTagId === String(tagItem.id)"
            :depth="guides.length"
            :hierarchical="hasHierarchy"
            :expandable="!keyword.trim() && expandable"
            :expanded="expanded.has(tagItem.id)"
            mobile
            @toggle="toggleBranch(tagItem.id)"
          >
            <BButton
              class="mobile-tag-directory__row"
              :class="{ 'is-active': activeTagId === String(tagItem.id) }"
              :aria-current="activeTagId === String(tagItem.id) ? 'page' : undefined"
              :aria-label="
                !tagItem.counts.total && tagItem.todoCounts?.total
                  ? tagItem.name + ' · ' + t('tagSpace.taskBadge', { count: tagItem.todoCounts.total })
                  : t('tagSpace.openSpaceBreakdownAria', {
                  name: tagItem.name,
                  total: tagItem.counts.total,
                  bookmark: tagItem.counts.bookmark,
                  note: tagItem.counts.note,
                  file: tagItem.counts.file,
                })
              "
              @click="activateTag(tagItem.id, selectTag)"
            >
              <span class="mobile-tag-directory__row-icon" aria-hidden="true">
                <SvgIcon :src="tagItem.iconUrl || icon.resource.tag" size="19" />
              </span>
              <span class="mobile-tag-directory__row-copy">
                <span class="mobile-tag-directory__row-title">
                  <strong>{{ tagItem.shortName || tagItem.name }}</strong>
                </span>
                <span v-if="!tagItem.counts.total && tagItem.todoCounts?.total" class="mobile-tag-directory__metrics" aria-hidden="true">
                  {{ t('tagSpace.mobileTodos') }}
                </span>
                <span v-else class="mobile-tag-directory__metrics" aria-hidden="true">
                  <span
                    class="mobile-tag-directory__metric mobile-tag-directory__metric--bookmark"
                    :class="{ 'is-zero': !tagItem.counts.bookmark }"
                  >
                    <i></i>{{ t('tagSpace.bookmark') }} <b>{{ tagItem.counts.bookmark }}</b>
                  </span>
                  <span
                    class="mobile-tag-directory__metric mobile-tag-directory__metric--note"
                    :class="{ 'is-zero': !tagItem.counts.note }"
                  >
                    <i></i>{{ t('tagSpace.note') }} <b>{{ tagItem.counts.note }}</b>
                  </span>
                  <span
                    class="mobile-tag-directory__metric mobile-tag-directory__metric--file"
                    :class="{ 'is-zero': !tagItem.counts.file }"
                  >
                    <i></i>{{ t('tagSpace.file') }} <b>{{ tagItem.counts.file }}</b>
                  </span>
                </span>
              </span>
              <strong class="mobile-tag-directory__row-total">
                <SvgIcon v-if="!tagItem.counts.total && tagItem.todoCounts?.total" :src="icon.todoWorkspace.checkSquare" size="14" />
                {{ tagItem.counts.total || tagItem.todoCounts?.total || 0 }}
              </strong>
            </BButton>
          </TagDirectoryBranch>
        </DirectoryRows>
      </div>
    </div>
  </BDrawer>
</template>

<script setup lang="ts">
  import DirectoryRows from '@/components/workspace/DirectoryRows.vue';
  import { computed, ref, watch } from 'vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import type { TagSpaceSummary } from '@/api/tagSpace';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import TagDirectoryBatch from './TagDirectoryBatch.vue';
  import TagDirectoryBranch from './TagDirectoryBranch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useTagDirectoryTree } from '@/composables/useTagDirectoryTree';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = withDefaults(
    defineProps<{
      open: boolean;
      tags: TagSpaceSummary[];
      total: number;
      currentTagId: string;
      switchingTagId?: string;
      loading?: boolean;
      error?: boolean;
      readOnly?: boolean;
      batchReadOnly?: boolean;
      batchDisabled?: boolean;
      deleteDisabled?: boolean;
      scope: string;
    }>(),
    {
      switchingTagId: '',
      loading: false,
      error: false,
      readOnly: false,
    },
  );

  const emit = defineEmits<{
    'update:open': [value: boolean];
    select: [id: string];
    create: [];
    retry: [];
    deleted: [ids: string[]];
  }>();
  const { t } = useI18n();
  const loadingHint = useLoadingHint(() => props.open && props.loading && !props.tags.length);
  const keyword = ref('');
  const batchActive = ref(false);
  const busy = ref(false);

  async function afterDelete(ids: string[]) {
    if (!ids.includes(props.currentTagId)) return emit('deleted', ids);
    await closeCurrentMobileOverlayThen(
      () => emit('update:open', false),
      () => emit('deleted', ids),
    );
  }

  const activeTagId = computed(() => props.switchingTagId || props.currentTagId);
  const { visibleTree: directoryTree, hasHierarchy, expanded, toggleBranch, activateTag } = useTagDirectoryTree({
    tags: () => props.tags,
    keyword: () => keyword.value,
    activeId: () => activeTagId.value,
  });

  async function selectTag(id: string) {
    await closeCurrentMobileOverlayThen(
      () => emit('update:open', false),
      () => emit('select', id),
    );
  }

  async function createTag() {
    await closeCurrentMobileOverlayThen(
      () => emit('update:open', false),
      () => emit('create'),
    );
  }

  watch(
    () => props.open,
    (open) => {
      if (!open) keyword.value = '';
    },
  );
</script>

<style scoped lang="less">
  .mobile-tag-directory__close.b_btn {
    width: 44px;
    min-width: 44px;
    height: 44px;
    padding: 0;
    background: transparent;
    color: var(--text-color);

    &:hover {
      background: transparent;
      color: var(--primary-color);
    }

    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -4px;
    }
  }

  .mobile-tag-directory {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface-page-bg, var(--background-color));
  }

  .mobile-tag-directory__toolbar {
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px) var(--ui-space-6, 6px);
  }

  .mobile-tag-directory__list {
    --directory-gap: var(--ui-space-6, 6px);
    min-height: 0;
    padding: 8px 12px max(14px, env(safe-area-inset-bottom));
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 6px;
    overflow: auto;
  }

  .mobile-tag-directory__row {
    width: 100%;
    min-width: 0;
    min-height: var(--ui-control-60, 60px);
    height: auto;
    padding: 9px 10px;
    padding-inline-start: calc(var(--ui-space-10, 10px) + var(--tag-directory-row-offset, 0px));
    justify-content: flex-start;
    gap: 10px;
    border: 1px solid transparent;
    border-radius: 12px;
    color: var(--text-color);
    background: transparent;
    text-align: left;
    transition:
      border-color 0.18s ease,
      background 0.18s ease;
  }

  .mobile-tag-directory__row:hover,
  .mobile-tag-directory__row:focus-visible {
    border-color: var(--surface-border-color);
    background: var(--workspace-panel-bg-color);
  }

  .mobile-tag-directory__row.is-active {
    border-color: var(--chip-tag-border);
    background: var(--workspace-tag-selected);
    color: var(--workspace-tag-text);
    .mobile-tag-directory__row-total { color: inherit; }
  }

  .mobile-tag-directory__row-icon {
    width: var(--ui-layout-26, 26px);
    height: var(--ui-layout-26, 26px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    border-radius: 10px;
    color: var(--resource-tag-color, #ec4899);
    background: var(--workspace-panel-bg-color);
    overflow: hidden;
  }

  .mobile-tag-directory__row-copy {
    min-width: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 6px;
  }

  .mobile-tag-directory__row-title {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .mobile-tag-directory__row-title strong {
    min-width: 0;
    overflow: hidden;
    flex: 0 1 auto;
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-height: 1.45;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .mobile-tag-directory__metrics {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    flex-wrap: wrap;
    color: var(--desc-color);
    font-size: 11px;
    line-height: 1.2;
    white-space: nowrap;
  }

  .mobile-tag-directory__metric {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .mobile-tag-directory__metric i {
    width: 5px;
    height: 5px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: currentColor;
  }

  .mobile-tag-directory__metric b {
    color: var(--text-color);
    font-size: inherit;
    font-variant-numeric: tabular-nums;
  }

  .mobile-tag-directory__metric--bookmark {
    color: var(--resource-bookmark-color, #615ced);
  }

  .mobile-tag-directory__metric--note {
    color: var(--resource-note-color, #00a884);
  }

  .mobile-tag-directory__metric--file {
    color: var(--resource-file-color, #ff8a00);
  }

  .mobile-tag-directory__metric.is-zero {
    color: var(--desc-color);
    opacity: 0.85;
  }

  .mobile-tag-directory__row-total {
    min-width: 26px;
    flex: 0 0 auto;
    color: var(--text-color);
    font-size: 16px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .mobile-tag-directory__inline-error {
    margin: 10px 12px 0;
    padding: 9px 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border: 1px solid var(--warning-color, #d97706);
    border-radius: 10px;
    color: var(--text-color);
    background: var(--card-background, var(--background-color));
    font-size: 12px;
  }

  .mobile-tag-directory__state {
    min-height: 0;
    padding: 32px 24px max(24px, env(safe-area-inset-bottom));
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 9px;
    color: var(--desc-color);
    text-align: center;
  }

  .mobile-tag-directory__state strong {
    color: var(--text-color);
    font-size: 16px;
  }

  .mobile-tag-directory__state p {
    max-width: 280px;
    margin: 0 0 4px;
    font-size: 13px;
    line-height: 1.6;
  }

  .mobile-tag-directory__state-icon {
    width: 42px;
    height: 42px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--resource-tag-color, #ec4899);
    border-radius: 13px;
    color: var(--resource-tag-color, #ec4899);
    font-size: 19px;
    font-weight: 700;
  }

  .mobile-tag-directory__skeleton {
    min-height: 0;
    padding: 8px 12px max(14px, env(safe-area-inset-bottom));
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 4px;
    overflow: hidden;
  }

  .mobile-tag-directory__skeleton-row {
    min-height: 52px;
    padding: 9px 10px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    border-radius: 12px;
  }

  .mobile-tag-directory__skeleton-row i,
  .mobile-tag-directory__skeleton-row b,
  .mobile-tag-directory__skeleton-row small {
    display: block;
    border-radius: 8px;
    background: var(--skeleton-bg, var(--workspace-panel-bg-color));
    animation: mobile-tag-directory-pulse 1.35s ease-in-out infinite;
  }

  .mobile-tag-directory__skeleton-row i {
    width: 32px;
    height: 32px;
    flex: 0 0 auto;
  }

  .mobile-tag-directory__skeleton-row b {
    width: min(54%, 190px);
    height: 13px;
  }

  .mobile-tag-directory__skeleton-row small {
    width: 24px;
    height: 11px;
    margin-left: auto;
  }

  :global(html.light-note-mobile-rendering .mobile-tag-directory__inline-error) {
    box-shadow: none;
  }

  @keyframes mobile-tag-directory-pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mobile-tag-directory__row {
      transition: none;
    }

    .mobile-tag-directory__skeleton-row i,
    .mobile-tag-directory__skeleton-row b,
    .mobile-tag-directory__skeleton-row small {
      animation: none;
    }
  }
</style>
