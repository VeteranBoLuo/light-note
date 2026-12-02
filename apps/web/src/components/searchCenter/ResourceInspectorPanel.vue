<template>
  <div
    v-if="resource"
    class="resource-inspector-panel"
    :class="{ 'resource-inspector-panel--drawer': presentation === 'drawer' }"
  >
    <div
      class="resource-inspector-hero"
      :class="[
        'is-' + resource.type,
        { 'resource-inspector-hero--expanded': resource.type === 'note' && presentation === 'sidebar' },
      ]"
    >
      <div class="resource-inspector-identity">
        <span class="resource-inspector-icon" aria-hidden="true">
          <SvgIcon :src="iconSrc" size="23" />
        </span>
        <div class="resource-inspector-identity__copy">
          <span>{{ t('resourceCenter.currentResource') }}</span>
          <strong>{{ typeLabel }}</strong>
        </div>
        <div v-if="publicationAction" class="resource-inspector-publication" aria-live="polite">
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
      </div>
      <h2>{{ resource.title || '-' }}</h2>
      <p v-auto-scrollbar class="resource-inspector-description">{{ preview }}</p>
    </div>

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
      <div v-if="resource.type !== 'todo'">
        <dt>{{ t(resource.type === 'note' ? 'resourceCenter.location' : 'resourceCenter.source') }}</dt>
        <dd>
          {{
            resource.type === 'note'
              ? resource.path || t('resourceCenter.rootLocation')
              : resource.domain || resource.category || '-'
          }}
        </dd>
      </div>
      <div>
        <dt>{{ t('resourceCenter.updatedAt') }}</dt>
        <dd>{{ resource.updatedAtText || resource.extra || '-' }}</dd>
      </div>
    </dl>

    <div v-if="resource.tagNames.length" class="resource-inspector-tags">
      <span class="resource-inspector-tags__label">{{ t('resourceCenter.tags') }}</span>
      <ResourceTagChip
        v-for="tag in resource.tagNames.slice(0, 6)"
        :key="tag"
        :tag="{ name: tag }"
        size="small"
        max-width="min(100%, var(--ui-layout-180, 180px))"
      />
    </div>

    <div class="resource-inspector-actions" :class="{ 'resource-inspector-actions--todo': resource.type === 'todo' }">
      <BButton block size="large" type="primary" @click="emit('open', resource)">
        <SvgIcon :src="icon.noteTree.openPage" size="17" aria-hidden="true" />
        {{ t(resource.type === 'todo' ? 'resourceCenter.todo.open' : 'resourceCenter.openResource') }}
      </BButton>
      <BButton v-if="resource.type === 'bookmark'" block size="large" @click="emit('readArchive', resource)">
        <SvgIcon :src="icon.bookmarkManage.snapshot" size="17" aria-hidden="true" />
        {{ t('resourceCenter.readArchive') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        block
        size="large"
        class="resource-inspector-action--ai"
        @click="emit('analyze', resource)"
      >
        <SvgIcon :src="icon.ai.organize" size="17" aria-hidden="true" />
        {{ t('resourceCenter.analyzeResource') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        block
        size="large"
        class="resource-inspector-action--inbox"
        @click="emit('inbox', resource)"
      >
        <SvgIcon :src="icon.contextMenu.inbox" size="16" aria-hidden="true" />
        {{ t('inbox.addExisting') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        block
        size="large"
        class="resource-inspector-action--tags"
        @click="emit('manageTags', resource)"
      >
        <SvgIcon :src="icon.resource.tag" size="16" aria-hidden="true" />
        {{ t('resourceCenter.manageResourceTags') }}
      </BButton>
      <BButton
        v-if="isTaggableResourceType(resource.type)"
        block
        size="large"
        type="danger"
        class="resource-inspector-action--delete"
        @click="emit('delete', resource)"
      >
        <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
        {{ t('inbox.deleteResource') }}
      </BButton>
    </div>
  </div>

  <div v-else class="resource-inspector-empty">
    <strong>{{ t('resourceCenter.inspectorEmptyTitle') }}</strong>
    <p>{{ t('resourceCenter.inspectorEmptyDesc') }}</p>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import TodoSearchMeta from './TodoSearchMeta.vue';
  import { isTaggableResourceType } from '@/utils/globalSearchTypes';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import icon from '@/config/icon.ts';
  import type { DisplaySearchItem } from '@/components/searchCenter/searchUtils.ts';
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
    }>(),
    { presentation: 'sidebar' },
  );

  const emit = defineEmits<{
    open: [resource: DisplaySearchItem];
    readArchive: [resource: DisplaySearchItem];
    analyze: [resource: DisplaySearchItem];
    inbox: [resource: DisplaySearchItem];
    manageTags: [resource: DisplaySearchItem];
    delete: [resource: DisplaySearchItem];
    publicationAction: [];
  }>();
  const { t } = useI18n();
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
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .resource-inspector-panel {
    min-height: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }

  .resource-inspector-hero {
    --inspector-accent: var(--primary-color);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-11, 11px);
    padding: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
  }

  .resource-inspector-hero.is-bookmark {
    --inspector-accent: var(--resource-bookmark-color, #7166ff);
  }

  .resource-inspector-hero.is-note {
    --inspector-accent: var(--resource-note-color, #10a77a);
  }

  .resource-inspector-hero.is-todo {
    --inspector-accent: var(--todo-accent-color);
  }

  .resource-inspector-hero.is-file {
    --inspector-accent: var(--resource-file-color, #f58b22);
  }

  .resource-inspector-hero--expanded {
    min-height: 0;
    flex: 1 1 0;
    overflow: hidden;
  }

  .resource-inspector-identity {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }

  .resource-inspector-publication {
    margin-inline-start: auto;
    max-width: 100%;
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
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  @media (hover: hover) and (pointer: fine) {
    .resource-inspector-publication__button:hover {
      background: var(--surface-panel-bg);
    }
  }

  .resource-inspector-publication__status {
    min-height: var(--ui-control-32, 32px);
    white-space: nowrap;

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

  .resource-inspector-panel--drawer .resource-inspector-publication__button {
    min-height: var(--ui-control-44, 44px);
  }

  .resource-inspector-icon {
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
    flex: 0 0 var(--ui-layout-42, 42px);
    display: grid;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--inspector-accent) 28%, var(--surface-border-color));
    border-radius: 13px;
    color: var(--inspector-accent);
    background: color-mix(in srgb, var(--inspector-accent) 11%, var(--card-background));
  }

  .resource-inspector-identity__copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }

  .resource-inspector-identity__copy > span,
  .resource-inspector-description,
  .resource-inspector-empty p {
    color: var(--desc-color);
  }

  .resource-inspector-identity__copy > span {
    font-size: var(--ui-font-11, 11px);
  }

  .resource-inspector-identity__copy > strong {
    color: var(--inspector-accent);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-inspector-hero h2 {
    flex-shrink: 0;
    margin: 0;
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--ui-font-17, 17px);
    line-height: 1.4;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .resource-inspector-description {
    margin: 0;
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
  }

  .resource-inspector-hero--expanded .resource-inspector-description {
    min-height: 0;
    display: block;
    flex: 1 1 auto;
    overflow: hidden auto;
    -webkit-line-clamp: unset;
  }

  .resource-inspector-meta {
    display: grid;
    gap: var(--ui-space-7, 7px);
    margin: 0;
    padding: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--surface-panel-bg);
  }

  .resource-inspector-meta > div {
    display: grid;
    grid-template-columns: var(--ui-layout-74, 74px) minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }

  .resource-inspector-meta dt,
  .resource-inspector-meta dd {
    margin: 0;
    font-size: var(--ui-font-12, 12px);
  }

  .resource-inspector-meta dt {
    color: var(--desc-color);
  }

  .resource-inspector-meta dd {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-inspector-tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }

  .resource-inspector-tags__label {
    width: 100%;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-inspector-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
    margin-top: auto;
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-border-color);
  }

  .resource-inspector-actions--todo {
    grid-template-columns: minmax(0, 1fr);
  }

  .resource-inspector-actions :deep(.b_btn) {
    width: 100%;
    min-width: 0;
  }

  .resource-inspector-actions :deep(.b_btn) {
    padding-inline: var(--ui-space-10, 10px);
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }

  .resource-inspector-action--ai,
  .resource-inspector-action--inbox,
  .resource-inspector-action--tags {
    border-color: color-mix(in srgb, var(--primary-color) 28%, var(--surface-border-color));
    color: var(--workspace-purple-text);
    background: color-mix(in srgb, var(--primary-color) 8%, var(--card-background));
  }

  .resource-inspector-action--delete {
    grid-column: 1 / -1;
  }

  .resource-inspector-empty {
    min-height: var(--ui-layout-220, 220px);
    display: grid;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }

  .resource-inspector-empty p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }

  @media (max-width: 720px) {
    .resource-inspector-panel {
      padding-bottom: max(var(--ui-space-4, 4px), env(safe-area-inset-bottom));
    }

    .resource-inspector-hero--expanded {
      flex: none;
    }

    .resource-inspector-actions {
      position: sticky;
      bottom: 0;
      padding: var(--ui-space-10, 10px) 0 0;
      background: var(--background-color);
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .resource-inspector-panel,
  .resource-inspector-hero {
    .workspace-content-surface();
  }
</style>
