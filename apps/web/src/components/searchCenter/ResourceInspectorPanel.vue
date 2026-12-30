<template>
  <div
    v-if="resource"
    class="resource-inspector-panel"
    :class="{ 'resource-inspector-panel--drawer': presentation === 'drawer' }"
  >
    <div class="resource-inspector-identity" :class="'is-' + resource.type">
      <span class="resource-inspector-type">
        <SvgIcon :src="iconSrc" size="21" aria-hidden="true" />
        {{ typeLabel }}
      </span>
      <div v-if="isTaggableResourceType(resource.type) || canEditTodo" class="resource-inspector-tools">
        <div v-if="publicationAction && !canEditTodo" class="resource-inspector-publication" aria-live="polite">
          <span v-if="publicationStatus" class="resource-inspector-publication__status" :class="publicationAction">
            <SvgIcon :src="publicationIcons[publicationAction]" size="16" aria-hidden="true" />
            {{ t(publicationLabels[publicationAction]) }}
          </span>
          <BButton
            v-else
            class="resource-inspector-publication__button"
            :loading="publicationBusy"
            @click="emit('publicationAction')"
          >
            <SvgIcon v-if="!publicationBusy" :src="publicationIcons[publicationAction]" size="16" aria-hidden="true" />
            {{ t(publicationLabels[publicationAction]) }}
          </BButton>
        </div>
        <BButton
          type="ghost"
          tone="danger"
          icon-only
          class="resource-inspector-action--delete"
          :title="deleteLabel"
          :aria-label="deleteLabel"
          :disabled="canEditTodo && !!todoPending"
          :loading="canEditTodo && todoPending === 'delete'"
          @click="emit('delete', resource)"
        >
          <SvgIcon :src="icon.table_delete" size="18" aria-hidden="true" />
        </BButton>
      </div>
    </div>
    <div :key="resource.type + ':' + resource.id" v-auto-scrollbar class="inspector-content">
      <SearchArtwork v-if="resource.type !== 'todo'" class="resource-inspector-cover" :item="resource" />
      <h2>{{ resource.title || '-' }}</h2>
      <p class="resource-inspector-description">
        {{ excerpt && !expanded ? excerpt : preview }}
        <BButton v-if="excerpt" class="toggle-preview" type="text" size="small" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ t(expanded ? 'resourceCenter.discover.collapsePreview' : 'resourceCenter.discover.expandPreview') }}
        </BButton>
      </p>

      <TodoSearchMeta v-if="resource.type === 'todo'" :item="resource" />
      <dl class="resource-inspector-meta">
        <div v-if="resource.type === 'todo'">
          <dt>{{ t('resourceCenter.todo.priority') }}</dt>
          <dd>{{ t(`resourceCenter.todo.priority${resource.priority ?? 1}`) }}</dd>
        </div>
        <div v-if="resource.type === 'note'">
          <dt>{{ t('resourceCenter.noteType') }}</dt>
          <dd>{{ noteTypeLabel }}</dd>
        </div>
        <div v-if="resource.type === 'note'">
          <dt>{{ t('resourceCenter.location') }}</dt>
          <dd>{{ resource.path || t('resourceCenter.rootLocation') }}</dd>
        </div>
        <div v-else-if="resource.fileMeta">
          <dt>{{ t('resourceCenter.fileInfo') }}</dt>
          <dd>{{ resource.fileMeta }}</dd>
        </div>
        <div v-else-if="resource.domain">
          <dt>{{ t('resourceCenter.source') }}</dt>
          <dd>{{ resource.domain }}</dd>
        </div>
        <div v-if="time?.value">
          <dt>{{ t(time.key) }}</dt>
          <dd>{{ time.value }}</dd>
        </div>
        <div v-if="resource.tagNames.length">
          <dt class="resource-inspector-tags__label">{{ t('resourceCenter.tags') }}</dt>
          <dd class="resource-inspector-tags">
            <ResourceTagChip
              v-for="tag in resource.tagNames.slice(0, 6)"
              :key="tag"
              :tag="{ name: tag }"
              size="small"
              max-width="min(100%, var(--ui-layout-180, 180px))"
            />
          </dd>
        </div>
      </dl>
    </div>

    <div class="resource-inspector-actions" :class="{ 'has-todo-actions': canEditTodo }">
      <BButton
        v-if="canEditTodo"
        type="secondary"
        :loading="todoPending === 'toggle'"
        :disabled="!!todoPending"
        @click="emit('toggleTodo', resource)"
      >
        {{ t(resource.status === 'completed' ? 'resourceCenter.todo.reopen' : 'resourceCenter.todo.complete') }}
      </BButton>
      <BButton block type="primary" :leading-icon="icon.noteTree.openPage" @click="emit('open', resource)">
        {{ t(resource.type === 'todo' ? 'resourceCenter.todo.open' : 'resourceCenter.openResource') }}
      </BButton>
      <BButton
        v-if="resource.type === 'bookmark'"
        type="secondary"
        :leading-icon="icon.bookmarkManage.snapshot"
        @click="emit('readArchive', resource)"
      >
        {{ t('resourceCenter.readArchive') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        type="soft"
        :leading-icon="icon.ai.organize"
        class="resource-inspector-action--ai"
        :title="allowanceLabel"
        @click="emit('analyze', resource)"
      >
        {{ t('tagSpace.askAi') }}
        <small v-if="remaining !== null" class="resource-inspector-ai-count">
          <MembershipBadge compact chip /> {{ remaining }}/{{ memberToolLimits.resource }}
        </small>
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        type="secondary"
        :leading-icon="icon.contextMenu.inbox"
        class="resource-inspector-action--inbox"
        @click="emit('inbox', resource)"
      >
        {{ t('inbox.addExisting') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        type="secondary"
        :leading-icon="icon.resource.tag"
        class="resource-inspector-action--tags"
        @click="emit('manageTags', resource)"
      >
        {{ t('resourceCenter.manageResourceTags') }}
      </BButton>
    </div>
  </div>

  <div v-else class="resource-inspector-empty">
    <strong>{{ t('resourceCenter.inspectorEmptyTitle') }}</strong>
    <p>{{ t('resourceCenter.inspectorEmptyDesc') }}</p>
  </div>
</template>

<script setup lang="ts">
  import SearchArtwork from './SearchArtwork.vue';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { memberToolLimits } from '@/view/membership/membershipBenefits';
  import { useMemberToolRemaining } from '@/composables/useMemberToolRemaining';
  import { computed, ref, watch } from 'vue';
  import TodoSearchMeta from './TodoSearchMeta.vue';
  import { isTaggableResourceType } from '@/utils/globalSearchTypes';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import icon from '@/config/icon.ts';
  import { inspectorTime, type DisplaySearchItem } from '@/components/searchCenter/searchUtils.ts';
  import type { SearchPublicationAction } from '@/composables/useSearchResourcePublication';

  const props = withDefaults(
    defineProps<{
      resource: DisplaySearchItem | null;
      iconSrc: string;
      typeLabel: string;
      preview: string;
      noteTypeLabel: string;
      presentation?: 'sidebar' | 'drawer';
      publicationAction?: SearchPublicationAction | null;
      publicationBusy?: boolean;
      todoWritable?: boolean;
      todoPending?: 'toggle' | 'delete' | 'undo' | null;
    }>(),
    { presentation: 'sidebar' },
  );

  const { remaining } = useMemberToolRemaining('resource', () => Boolean(props.resource && isTaggableResourceType(props.resource.type)));

  const emit = defineEmits<{
    open: [resource: DisplaySearchItem];
    readArchive: [resource: DisplaySearchItem];
    analyze: [resource: DisplaySearchItem];
    inbox: [resource: DisplaySearchItem];
    manageTags: [resource: DisplaySearchItem];
    delete: [resource: DisplaySearchItem];
    toggleTodo: [resource: DisplaySearchItem];
    publicationAction: [];
  }>();
  const { t } = useI18n();
  const expanded = ref(false);
  const excerpt = computed(() => {
    if (props.presentation !== 'sidebar' || props.resource?.type !== 'note') return '';
    const chars = Array.from(props.preview || '');
    return chars.length > 90 ? chars.slice(0, 90).join('').trimEnd() + '…' : '';
  });
  watch([() => props.resource?.type, () => props.resource?.id], () => { expanded.value = false; });
  const time = computed(() => props.resource && inspectorTime(props.resource));
  const canEditTodo = computed(() =>
    props.todoWritable && props.resource?.type === 'todo' && props.resource.origin !== 'public',
  );
  const deleteLabel = computed(() => t(canEditTodo.value ? 'inbox.deleteTodo' : 'inbox.deleteResource'));
  const allowanceLabel = computed(() => remaining.value === null ? undefined
    : t('membership.freeToolUses', { remaining: remaining.value, total: memberToolLimits.resource }));
  const publicationStatus = computed(
    () => props.publicationAction === 'reviewing' || props.publicationAction === 'published' || props.publicationAction === 'removed',
  );
  const publicationLabels: Record<SearchPublicationAction, string> = {
    publish: 'publicResources.single.publish',
    reviewing: 'publicResources.reviewing',
    published: 'publicResources.published',
    removed: 'publicResources.removed',
    refresh: 'publicResources.single.refresh',
    check: 'publicResources.single.check',
    retry: 'publicResources.single.retry',
  };
  const publicationIcons: Record<SearchPublicationAction, string> = {
    publish: icon.publicResources.publish,
    reviewing: icon.common.time,
    published: icon.cloudSpace.preview.globe,
    removed: icon.message.warning,
    refresh: icon.cloudSpace.preview.retry,
    check: icon.common.time,
    retry: icon.cloudSpace.preview.retry,
  };
</script>

<style scoped lang="less">
  .resource-inspector-cover {
    width: 100%;
    height: clamp(var(--ui-layout-96, 96px), 16vh, var(--ui-layout-144, 144px));
  }

  .resource-inspector-panel {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
    flex: 1 0 auto;
  }

  .inspector-content {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    > * { flex: none; }
  }
  .resource-inspector-panel:not(.resource-inspector-panel--drawer) {
    flex: 1 1 auto;
    min-height: 0;
    .resource-inspector-identity, .resource-inspector-actions { flex: none; }
    .inspector-content {
      min-height: var(--ui-layout-96, 96px);
      overflow: hidden auto;
      overscroll-behavior: contain;
    }
    h2 { font-size: var(--ui-font-18, 18px); }
    .resource-inspector-actions {
      --action-gap: var(--ui-space-8, 8px);
      padding-top: var(--ui-space-12, 12px);
    }
    .resource-inspector-actions:not(.has-todo-actions) > .b_btn:not(.primary_btn) {
      flex-basis: max(calc((100% - 2 * var(--action-gap)) / 3), var(--ui-layout-108, 108px));
      font-size: var(--ui-font-12, 12px);
      padding-inline: var(--ui-space-6, 6px);
      gap: var(--ui-space-4, 4px);
    }
  }
  .resource-inspector-identity,
  .resource-inspector-tools,
  .resource-inspector-type {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .resource-inspector-identity {
    flex-wrap: wrap;
    color: var(--workspace-purple-text);
    font-weight: 600;
    font-size: var(--ui-font-15, 15px);

    &.is-note { color: var(--workspace-note-text); }
    &.is-file { color: var(--workspace-file-text); }
    &.is-todo { color: var(--chip-todo-fg); }
  }

  .resource-inspector-tools {
    margin-inline-start: auto;
    max-width: 100%;
  }

  .resource-inspector-publication {
    min-width: 0;
  }

  .resource-inspector-action--delete.b_btn {
    color: var(--workspace-muted);

    &:focus-visible,
    &:active {
      color: var(--danger-color);
    }
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        color: var(--danger-color);
      }
    }
  }

  .resource-inspector-publication__button,
  .resource-inspector-publication__status {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    padding-inline: var(--ui-space-10, 10px);
    background: var(--card-background);
    color: var(--workspace-purple-text);
    max-width: 100%;
    min-height: var(--ui-control-32, 32px);
    height: auto;
    line-height: 1.35;
    white-space: normal;
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  @media (hover: hover) and (pointer: fine) {
    .resource-inspector-publication__button:hover {
      background: var(--surface-panel-bg);
    }
  }

  .resource-inspector-publication__status {
    &.reviewing {
      color: var(--warning-color);
    }
    &.published {
      color: var(--success-color);
    }
    &.removed {
      color: var(--danger-color);
    }
  }

  .resource-inspector-panel h2 {
    margin: var(--ui-space-4, 4px) 0 0;
    font-size: var(--ui-font-20, 20px);
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .toggle-preview.b_btn {
    display: inline-flex;
    padding: 0;
    height: auto;
    line-height: inherit;
    vertical-align: baseline;
  }
  .resource-inspector-description {
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.65;
    overflow-wrap: anywhere;
  }

  .resource-inspector-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-14, 14px);
    margin: var(--ui-space-4, 4px) 0 var(--ui-space-12, 12px);
    padding-top: var(--ui-space-18, 18px);
    border-top: 1px solid var(--workspace-border);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }

  .resource-inspector-meta > div {
    display: flex;
    min-width: 0;
    gap: var(--ui-space-6, 6px);
    overflow-wrap: anywhere;
  }

  .resource-inspector-meta dt {
    flex: none;
    color: var(--workspace-muted);
  }

  .resource-inspector-meta dd {
    min-width: 0;
    margin: 0;
  }

  .resource-inspector-panel:not(.resource-inspector-panel--drawer) .resource-inspector-meta {
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-4, 4px);
    padding-top: var(--ui-space-12, 12px);
    > div {
      display: grid;
      grid-template-columns: var(--ui-layout-72, 72px) minmax(0, 1fr);
    }
  }

  .resource-inspector-tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }

  .resource-inspector-actions {
    --action-gap: var(--ui-space-10, 10px);
    display: flex;
    flex-wrap: wrap;
    gap: var(--action-gap);
    margin-top: auto;
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--workspace-border);
  }

  .resource-inspector-ai-count {
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .resource-inspector-actions > .b_btn {
    flex: 1 1 auto;
    width: auto;
    min-width: min-content;
    max-width: 100%;
    height: auto;
    min-height: var(--ui-control-38, 38px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    line-height: 1.4;
    white-space: normal;
    font-size: var(--ui-font-13, 13px);
  }

  .resource-inspector-actions > .b_btn:not(.primary_btn) {
    flex-basis: max(calc((100% - var(--action-gap)) / 2), var(--ui-layout-124, 124px));
  }

  .resource-inspector-actions > .primary_btn {
    flex-basis: 100%;
    font-size: var(--ui-font-14, 14px);
  }

  .resource-inspector-actions.has-todo-actions > .b_btn {
    flex: 1 1 0;
    min-width: min(100%, var(--ui-layout-124, 124px));
    font-size: var(--ui-font-13, 13px);
  }

  .resource-inspector-panel--drawer {
    min-height: 100%;

    .resource-inspector-actions > .b_btn:not(.primary_btn) {
      min-height: var(--ui-control-44, 44px);
    }

    .resource-inspector-meta {
      margin-bottom: var(--ui-space-4, 4px);
      padding-top: var(--ui-space-12, 12px);
      gap: var(--ui-space-10, 10px);
    }

    .resource-inspector-actions {
      padding-top: var(--ui-space-12, 12px);
      padding-bottom: max(var(--ui-space-16, 16px), env(safe-area-inset-bottom));

      @media (min-height: 600px) {
        position: sticky;
        bottom: 0;
        z-index: 1;
        background: var(--background-color);
      }
    }

    .resource-inspector-action--delete,
    .resource-inspector-publication__button,
    .resource-inspector-actions > .primary_btn {
      min-height: var(--ui-control-44, 44px);
    }

    .resource-inspector-action--delete {
      width: var(--ui-control-44, 44px);
    }
  }

  .resource-inspector-empty {
    min-height: var(--ui-layout-220, 220px);
    display: grid;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }

  .resource-inspector-empty p {
    color: var(--workspace-muted);
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }

</style>
