<template>
  <!--
    资源中心各资源列表视图共用的移动端顶栏。

    搜索结果和待整理列表是不同路由，但都需要一致的返回、局部搜索和快速添加入口。
    它们不能用共享顶栏——那里的全局搜索按钮在本页会变成第二个搜索入口。

    左侧按选择、查找结果、来源页分层返回。右侧按页面提供菜单或快速添加。
  -->
  <header
    class="resource-center-topbar"
    :class="{
      'is-selection-mode': selectionMode,
      'is-search': searchActions && !selectionMode,
      'is-results': returnHome && !selectionMode,
    }"
  >
    <BButton
      class="resource-center-topbar__back"
      :aria-label="t(selectionMode ? 'inbox.mobileBatchCancel' : returnHome ? 'resourceCenter.discover.back' : 'common.back')"
      @click="selectionMode ? emit('cancelSelection') : emit('back')"
    >
      <SvgIcon :src="icon.noteDetail.back" size="19" aria-hidden="true" />
      <span v-if="searchActions && !selectionMode" class="home-label" aria-hidden="true">{{ t('navigation.index') }}</span>
    </BButton>

    <strong v-if="selectionMode" class="resource-center-topbar__selection-title">
      {{ t('inbox.selectedCount', { count: selectedCount }) }}
    </strong>
    <strong v-else-if="compactTitle" class="resource-center-topbar__title">{{ title }}</strong>
    <BInput
      v-else
      :id="inputId"
      class="resource-center-topbar__input"
      :value="keyword"
      :placeholder="placeholder || t('globalSearch.placeholder')"
      height="44px"
      clearable
      @update:value="(next: string | number | undefined) => emit('update:keyword', String(next ?? ''))"
      @enter="emit('submit')"
    >
      <template #prefix>
        <slot name="search-prefix"><SvgIcon :src="icon.navigation.search" size="15" aria-hidden="true" /></slot>
      </template>
      <template v-if="$slots['search-suffix']" #suffix><slot name="search-suffix" /></template>
    </BInput>

    <div v-if="selectionMode && selectionVariant === 'inbox'" class="resource-center-topbar__selection-actions">
      <BButton
        size="small"
        type="primary"
        :disabled="selectedCount < 1 || selectionDisabled"
        :aria-label="t('inbox.completeSelected')"
        @click="emit('completeSelected')"
      >
        {{ t('inbox.completeSelected') }}
      </BButton>
      <BButton
        size="small"
        type="danger"
        :disabled="selectedCount < 1 || selectionDisabled"
        :aria-label="t('inbox.deleteSelected')"
        @click="emit('deleteSelected')"
      >
        {{ t('inbox.deleteSelected') }}
      </BButton>
    </div>
    <BButton
      v-else-if="showMenu && !selectionMode"
      class="resource-center-topbar__menu"
      :aria-label="menuTitle"
      :title="menuTitle"
      @click="menuOpen = true"
    >
      <SvgIcon :src="icon.common.more" size="19" aria-hidden="true" />
    </BButton>
    <BButton
      v-else
      class="resource-center-topbar__action"
      :aria-label="createLabel || t('inbox.quickCapture')"
      :title="createLabel || t('inbox.quickCapture')"
      @click="emit('create')"
    >
      <SvgIcon :src="icon.common.plus" size="20" aria-hidden="true" />
    </BButton>
  </header>
  <MobilePageActionsDrawer
    v-model:open="menuOpen"
    :title="menuTitle"
    :actions="menuActions"
    @action="emitMenu"
  />
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import icon from '@/config/icon';

  const props = withDefaults(
    defineProps<{
      keyword: string;
      returnHome?: boolean;
      inputId: string;
      placeholder?: string;
      createLabel?: string;
      title?: string;
      compactTitle?: boolean;
      showMenu?: boolean;
      selectionMode?: boolean;
      selectionDisabled?: boolean;
      selectedCount?: number;
      selectionVariant?: 'inbox' | 'basic';
      allowBatch?: boolean;
      allowSort?: boolean;
      searchActions?: boolean;
      allowPublications?: boolean;
    }>(),
    {
      placeholder: '',
      createLabel: '',
      title: '',
      compactTitle: false,
      showMenu: false,
      selectionMode: false,
      selectedCount: 0,
      selectionVariant: 'inbox',
      allowBatch: true,
      allowSort: true,
    },
  );

  const emit = defineEmits<{
    (event: 'update:keyword', value: string): void;
    (event: 'submit'): void;
    (event: 'back'): void;
    (event: 'create' | 'batch' | 'sort' | 'filter' | 'browse' | 'publish' | 'organize'): void;
    (event: 'cancelSelection'): void;
    (event: 'completeSelected'): void;
    (event: 'deleteSelected'): void;
  }>();

  const { t } = useI18n();
  const menuTitle = computed(() => t(props.searchActions ? 'resourceCenter.title' : 'inbox.mobileMenu'));
  const menuOpen = ref(false);
  const menuActions = computed<MobilePageActionItem[]>(() => {
    const actions: MobilePageActionItem[] = [
      { key: 'create', label: props.createLabel || t('inbox.quickCapture'), icon: icon.common.plus },
    ];
    if (props.allowBatch) actions.push({ key: 'batch', label: t('inbox.mobileBatchSelect') });
    if (props.allowSort) actions.push({ key: 'sort', label: t('inbox.mobileSort') });
    actions.push({ key: 'filter', label: t('inbox.mobileFilter') });
    if (props.searchActions) {
      actions.push({ key: 'browse', label: t('resourceCenter.viewAll'), icon: icon.navigation.portal });
      actions.push({ key: 'organize', label: t('resourceCenter.sections.organize'), icon: icon.ai.organize });
      if (props.allowPublications) {
        actions.push({ key: 'publish', label: t('publicResources.title'), icon: icon.cloudSpace.preview.globe });
      }
    }
    return actions;
  });

  function emitMenu(action: MobilePageActionItem) {
    if (action.key === 'create' || action.key === 'batch' || action.key === 'sort' || action.key === 'filter' ||
        action.key === 'browse' || action.key === 'publish' || action.key === 'organize') {
      emit(action.key);
    }
  }
</script>

<style scoped lang="less">
  .resource-center-topbar {
    height: var(--ui-layout-56, 56px);
    padding: 0 var(--ui-space-8, 8px) 0 var(--ui-space-4, 4px);
    box-sizing: border-box;
    flex: 0 0 var(--ui-layout-56, 56px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--surface-page-bg, var(--background-color));
  }

  .resource-center-topbar__back {
    width: var(--ui-layout-44, 44px);
    min-width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    padding: 0;
    flex: 0 0 auto;
    border-radius: 11px;
    color: var(--text-color);
    background: transparent !important;
  }

  // 首页预留同样的返回文案宽度，输入首字切到结果时光标不横移。
  .is-search .resource-center-topbar__back {
    gap: 0;
    width: auto;
    font-size: var(--ui-font-13, 13px);
  }
  .is-search:not(.is-results) .home-label {
    visibility: hidden;
  }

  .is-results {
    background: linear-gradient(115deg, var(--workspace-purple-selected), var(--workspace-open-canvas));

    .resource-center-topbar__back {
      color: var(--workspace-purple-text);
    }
    .resource-center-topbar__input :deep(.b-input) {
      background: var(--workspace-content);
    }
  }

  .resource-center-topbar__input {
    min-width: 0;
    flex: 1 1 auto;
  }

  .resource-center-topbar__title,
  .resource-center-topbar__selection-title {
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-center-topbar__selection-title {
    color: var(--primary-color);
  }

  .resource-center-topbar__selection-actions {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }

  .resource-center-topbar__selection-actions :deep(.b_btn) {
    height: var(--ui-layout-40, 40px);
    padding: 0 var(--ui-space-9, 9px);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-center-topbar__input :deep(.b-input) {
    border-radius: 10px;
    font-size: var(--ui-font-13, 13px);
  }

  .resource-center-topbar__action {
    width: var(--ui-layout-44, 44px);
    min-width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    padding: 0;
    flex: 0 0 auto;
    border-radius: 11px;
    color: var(--text-color);
    background: transparent !important;
  }

  .resource-center-topbar__menu {
    width: var(--ui-layout-44, 44px);
    min-width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    padding: 0;
    flex: 0 0 auto;
    border-radius: 11px;
    color: var(--text-color);
    background: transparent !important;
  }

  .resource-center-topbar__action:active {
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 8%, transparent) !important;
  }
</style>
