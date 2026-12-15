<template>
  <div class="tag-editor-form">
    <BCard as="section" variant="card" padding="var(--ui-space-16, 16px)" class="tag-editor-base">
      <div class="tag-field">
        <span class="tag-field__label">{{ $t('tagManage.tagName') }}</span>
        <BInput v-model:value="tag.name" />
      </div>
      <div class="tag-field tag-field--icon">
        <TagIconPicker v-model:value="tag.iconUrl" :tag-name="tag.name" />
      </div>
      <div class="tag-field tag-field--description">
        <span class="tag-field__label">{{ $t('tagManage.tagDescription') }}</span>
        <BInput
          v-model:value="tag.description"
          :maxlength="500"
          :placeholder="$t('tagManage.tagDescriptionPlaceholder')"
        />
      </div>
      <!-- 手工「相关标签」多选已下线:标签关系改由共同资源自动推导,无需用户维护关系网 -->
    </BCard>

    <BCard
      as="section"
      variant="panel"
      padding="var(--ui-space-14, 14px)"
      class="tag-editor-resources"
      :style="{ '--section-color': activeResourceSection.color }"
    >
      <div class="resource-toolbar">
        <div class="resource-tabs no-scrollbar">
          <BButton
            v-for="section in resourceSections"
            :key="section.type"
            class="resource-tab"
            :class="{ active: activeResourceType === section.type }"
            @click="activeResourceType = section.type"
          >
            <span class="resource-tab-dot" :style="{ background: section.color }"></span>
            <span>{{ section.label }}</span>
            <strong>{{ section.selectedCount }}/{{ section.items.length }}</strong>
          </BButton>
        </div>
        <BInput
          v-model:value="searchMap[activeResourceType]"
          class="resource-search"
          :placeholder="$t('placeholder.searchPlaceholder')"
          clearable
        />
      </div>

      <div :key="activeResourceType" class="resource-grid">
        <BCard
          v-for="item in activeResourceSection.filteredItems"
          :key="`${activeResourceType}-${item.rawId}`"
          as="label"
          variant="card"
          padding="0 var(--ui-space-12, 12px)"
          class="resource-card"
          :class="{ active: activeResourceSection.selectedIds.includes(item.rawId) }"
        >
          <BCheckbox
            :checked="activeResourceSection.selectedIds.includes(item.rawId)"
            @change="(checked: boolean) => emit('toggleResource', activeResourceSection.type, item.rawId, checked)"
          />
          <span class="resource-name text-hidden" :title="item.name">{{ item.name }}</span>
        </BCard>
        <div v-if="!activeResourceSection.filteredItems.length" class="resource-empty">
          {{ $t('tagManage.listEmptyText') }}
        </div>
      </div>
    </BCard>

    <footer class="tag-editor-footer">
      <span>{{ $t('tagManage.linkedCount', { count: totalSelectedCount }) }}</span>
      <div class="tag-editor-footer__actions">
        <BButton
          v-if="canDelete"
          class="tag-editor-footer__delete"
          type="danger"
          :loading="deleting"
          :disabled="saving"
          @click="emit('delete')"
        >
          {{ $t('tagManage.deleteTag') }}
        </BButton>
        <BButton :disabled="saving || deleting" @click="emit('cancel')">{{ $t('common.cancel') }}</BButton>
        <BButton type="primary" :loading="saving" :disabled="deleting" @click="emit('submit')">
          {{ $t('common.save') }}
        </BButton>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
  import type { TagInterface } from '@/config/bookmarkCfg.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import TagIconPicker from './TagIconPicker.vue';
  import type { TagResourceItem, TagResourceKind } from '@/composables/useTagEditor.ts';

  type ResourceSection = {
    type: TagResourceKind;
    label: string;
    color: string;
    items: TagResourceItem[];
    filteredItems: TagResourceItem[];
    selectedIds: string[];
    selectedCount: number;
  };

  defineProps<{
    searchMap: Record<TagResourceKind, string>;
    resourceSections: ResourceSection[];
    activeResourceSection: ResourceSection;
    totalSelectedCount: number;
    saving: boolean;
    canDelete?: boolean;
    deleting?: boolean;
  }>();
  const tag = defineModel<TagInterface>('tag', { required: true });
  const activeResourceType = defineModel<TagResourceKind>('activeResourceType', { required: true });
  const emit = defineEmits<{
    toggleResource: [type: TagResourceKind, id: string, checked: boolean];
    submit: [];
    cancel: [];
    delete: [];
  }>();
</script>

<style scoped lang="less">
  .tag-editor-form {
    font-size: var(--ui-font-16, 16px);
    width: min(var(--ui-layout-1180, 1180px), 100%);
    height: 100%;
    margin: 0 auto;
    display: grid;
    grid-template-rows: auto minmax(var(--ui-layout-260, 260px), 1fr) auto;
    gap: var(--ui-space-14, 14px);
    color: var(--text-color);
  }

  .tag-editor-base,
  .tag-editor-resources {
    border-radius: 14px;
  }

  .tag-editor-base {
    --b-card-background: var(--card-background);
    --b-card-border-color: var(--surface-border-color);
    --b-card-shadow: var(--surface-card-shadow);

    display: grid;
    grid-template-columns: minmax(var(--ui-layout-220, 220px), 0.85fr) minmax(var(--ui-layout-420, 420px), 1.65fr);
    gap: var(--ui-space-14, 14px);
  }

  .tag-editor-base :deep(.b-input) {
    border: 1px solid var(--surface-divider-color) !important;
    background: var(--surface-panel-bg);
    box-shadow: none !important;
  }

  .tag-editor-base :deep(.b-input:hover),
  .tag-editor-base :deep(.b-input:focus-visible) {
    border-color: color-mix(in srgb, var(--primary-color) 40%, var(--surface-border-color)) !important;
    background: color-mix(in srgb, var(--primary-color) 6%, var(--surface-panel-bg));
  }

  .tag-field {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .tag-field__label {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .tag-field--description {
    grid-column: 1 / -1;
  }

  .tag-editor-resources {
    --b-card-background: var(--workspace-panel-bg-color);
    --b-card-border-color: var(--surface-border-color);

    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    overflow: hidden;
  }

  .resource-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
  }

  .resource-tabs {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    overflow-x: auto;
  }

  .resource-tab {
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-7, 7px);
    color: var(--desc-color);
    border: 1px solid transparent;
    background: transparent;

    strong {
      font-size: var(--ui-font-11, 11px);
      font-weight: 550;
    }

    &.active {
      color: var(--text-color);
      border-color: color-mix(in srgb, var(--section-color) 36%, var(--surface-border-color));
      background: color-mix(in srgb, var(--section-color) 9%, var(--card-background));
    }
  }

  .resource-tab-dot {
    width: 8px;
    height: 8px;
    flex: 0 0 auto;
    border-radius: 50%;
  }

  .resource-search {
    width: var(--ui-layout-260, 260px);
    flex: 0 0 auto;
  }

  .resource-grid {
    min-height: 0;
    flex: 1;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--ui-layout-200, 200px), 1fr));
    grid-auto-rows: var(--ui-control-44, 44px);
    align-content: start;
    gap: var(--ui-space-8, 8px);
    overflow: auto;
  }

  .resource-card {
    --b-card-background: var(--card-background);
    --b-card-border-color: var(--surface-border-color);
    --b-card-shadow: var(--surface-card-shadow);

    min-width: 0;
    height: var(--ui-control-44, 44px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    border-radius: 9px;
    cursor: pointer;

    &.active {
      border-color: color-mix(in srgb, var(--section-color) 42%, var(--surface-border-color));
      background: color-mix(in srgb, var(--section-color) 7%, var(--card-background));
    }
  }

  .resource-name {
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }

  .resource-empty {
    grid-column: 1 / -1;
    padding: var(--ui-space-40, 40px) 0;
    color: var(--desc-color);
    text-align: center;
  }

  .tag-editor-footer {
    min-height: var(--ui-control-44, 44px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .tag-editor-footer__actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }

  /* 危险操作与常规操作留出间隔,避免和「取消/保存」误触 */
  .tag-editor-footer__delete {
    margin-right: var(--ui-space-10, 10px);
  }

  @media (max-width: 1100px) {
    .tag-editor-form {
      height: auto;
      min-height: 100%;
      grid-template-rows: auto minmax(320px, 1fr) auto;
    }

    .tag-editor-base {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 767px) {
    .tag-editor-form {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .tag-editor-base,
    .tag-editor-resources {
      padding: 12px;
      border-radius: 12px;
    }

    .resource-toolbar {
      align-items: stretch;
      flex-direction: column;
      gap: 8px;
    }

    .resource-search {
      width: 100%;
    }

    .resource-grid {
      display: flex;
      flex-direction: column;
      max-height: min(42vh, 360px);
    }

    .resource-card {
      min-height: 44px;
      flex: 0 0 44px;
    }

    .tag-editor-footer {
      position: sticky;
      bottom: 0;
      z-index: 2;
      padding: 10px 0 max(4px, env(safe-area-inset-bottom));
      background: var(--card-background);
    }

    .tag-editor-footer__actions > .b_btn {
      min-height: var(--ui-control-44, 44px);
    }
  }
</style>
