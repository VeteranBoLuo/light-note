<template>
  <div class="filter-panel">
    <div v-if="bookmark.tagLoading" class="tag-skeleton-wrap">
      <div class="skeleton-input"></div>
      <div class="skeleton-body"></div>
    </div>
    <b-list
      v-else
      class="header-input"
      :list-options="filterTagList"
      :node-type="{ id: 'id', title: 'name' }"
    >
      <template #input>
        <div class="filter-tools">
          <b-input id="ref1" v-model:value="tagName" class="tag-search-input" :placeholder="$t('home.tagSearch')">
            <template #prefix>
              <svg-icon :src="icon.navigation.search" size="16" />
            </template>
          </b-input>
          <BookmarkScopeControl v-if="bookmark.isMobile" />
          <div v-if="!bookmark.isMobile" class="desktop-empty-tag-toggle">
            <span>{{ $t(hideEmptyTags ? 'home.onlyTagsWithBookmarks' : 'home.showAllTags') }}</span>
            <BSwitch v-model:checked="hideEmptyTags" />
          </div>
          <div v-if="bookmark.isMobile" class="mobile-empty-tag-toggle">
            <span>{{ $t('home.hideEmptyTags') }}</span>
            <BSwitch v-model:checked="hideEmptyTags" />
          </div>
          <BButton
            class="filter-all-entry"
            :class="{ active: bookmark.type === 'all', 'is-drop-inside': dropTarget?.id === null }"
            :aria-current="bookmark.type === 'all' ? 'true' : undefined"
            @click="handleViewAll"
            @dragover="onTagDragOver($event, null)"
            @dragleave="onTagDragLeave($event, null)"
            @drop="onTagDrop($event, null)"
          >
            <svg-icon size="18" :src="icon.resource.bookmark" />
            <span class="filter-all-label">{{ $t('home.allBookmarks') }}</span>
            <span class="filter-all-count">{{ user.bookmarkTotal || bookmark.bookmarkList.length }}</span>
          </BButton>
        </div>
      </template>
      <template #item="{ item }: { item: TagInterface }">
        <BActionMenu
          class="bookmark-tag-action-menu"
          :items="tagContextMenu"
          :triggers="tagMenuTriggers"
          placement="right-start"
          :disabled="!bookmark.isDesktop || isTagDragging"
          @select="(action, source) => handleTagMenu(action, item, source)"
        >
          <div
            class="category-item"
            :style="{
              '--bookmark-tag-depth': Math.min(depthById.get(item.id) || 0, 8),
              '--bookmark-tag-drop-depth': dropAfterRow?.id === item.id ? dropAfterRow.depth : undefined,
            }"
            :class="{
              'is-current': bookmark.tagData?.id === item.id,
              'is-moving-tag': draggingTagId === item.id,
              'is-drop-before': dropTarget?.id === item.id && dropTarget.position === 'before',
              'is-drop-inside': dropTarget?.id === item.id && dropTarget.position === 'inside',
              'is-drop-after': dropAfterRow?.id === item.id,
            }"
            :data-bookmark-tag-id="item.id"
            :draggable="tagDraggable"
            @dragstart="onTagDragStart($event, item)"
            @dragover="onTagDragOver($event, item.id)"
            @dragleave="onTagDragLeave($event, item.id)"
            @drop="onTagDrop($event, item.id)"
            @dragend="clearTagDrag"
            :title="tagDraggable ? t('home.dragTagHint') : undefined"
          >
            <BButton
              v-if="visibleBranchIds.has(item.id) && !tagName.trim()"
              type="text"
              class="bookmark-tag-expand"
              :class="{ 'is-closed': collapsed.has(item.id) }"
              :aria-label="t(collapsed.has(item.id) ? 'bookmarkHierarchy.expand' : 'bookmarkHierarchy.collapse', { name: item.shortName || item.name })"
              :aria-expanded="!collapsed.has(item.id)"
              @click.stop="toggleBranch(item.id)"
            >
              <SvgIcon :src="icon.noteTree.chevron" :size="14" />
            </BButton>
            <span v-else-if="hasHierarchy" class="bookmark-tag-spacer" aria-hidden="true"></span>
            <BButton
              type="text"
              class="bookmark-tag-select"
              :aria-current="bookmark.tagData?.id === item.id ? 'true' : undefined"
              v-click-log="{ module: '首页', operation: `查询标签【${item.name}】下的书签列表` }"
              @click="handleClickTag(item)"
            >
              <SvgIcon
                :size="bookmark.isMobile ? 18 : 17"
                :src="item.iconUrl ? item.iconUrl : icon.manage_categoryBtn_tag"
                class="tag-item-icon"
              />
              <span class="text-hidden tag-item-name" :title="item.name">{{ item.shortName || item.name }}</span>
              <SvgIcon
                v-if="bookmark.isMobile && bookmark.tagData?.id === item.id"
                class="tag-item-check"
                :src="icon.filterPanel.check"
                size="16"
                aria-hidden="true"
              />
              <span class="tag-item-count">{{ item.bookmarkList?.length || 0 }}</span>
            </BButton>
          </div>
        </BActionMenu>
      </template>
      <template #empty>
        <div class="empty-tag-prompt">
          <!-- 搜索无命中 ≠ 没有标签:搜索时不引导"创建第一个标签" -->
          <div v-if="tagName.trim()" class="empty-card">
            <h3>{{ $t('home.noTagMatch') }}</h3>
          </div>
          <div v-else class="empty-card">
            <h3>{{ $t('home.noTags') }}</h3>
            <div>{{ $t('home.createFirstTag') }}</div>
            <br />
            <b-button size="small" type="primary" @click="router.push({ name: 'tagMg', query: { create: '1' } })">{{
              $t('home.addTag')
            }}</b-button>
          </div>
        </div>
      </template>
    </b-list>
    <BModal
      v-model:visible="renameVisible"
      :title="t(tagDialogTitle)"
      :mask-closable="false"
      :close-disabled="renameSaving"
      width="min(var(--ui-layout-440, 440px), 88vw)"
      initial-focus=".tag-rename-input .b-input"
      @ok="handleRename"
    >
      <BInput
        v-model:value="newName"
        class="tag-rename-input"
        :disabled="renameSaving"
        @enter="handleRename"
      />
      <template #footer>
        <div class="tag-rename-footer">
          <BButton type="primary" :loading="renameSaving" @click="handleRename">{{ t('common.confirm') }}</BButton>
          <BButton :disabled="renameSaving" @click="renameVisible = false">{{ t('common.cancel') }}</BButton>
        </div>
      </template>
    </BModal>
    <BookmarkTagMoveModal
      v-if="movingTag"
      :source="movingTag"
      :tags="bookmark.tagList"
      :saving="moveSaving"
      @close="movingTag = null"
      @confirm="confirmTagMove"
    />
    <footer v-if="!bookmark.tagLoading && !bookmark.isMobile" class="filter-panel-footer">
      <i18n-t v-if="dropHint" :keypath="dropHint.key" tag="div" class="tag-drop-feedback" role="status">
        <template #name><span class="tag-drop-name">{{ dropHint.name }}</span></template>
      </i18n-t>
      <template v-else>
        <span>{{
          $t('home.bookmarkDirectorySummary', {
            tags: bookmark.tagList.length,
            untagged: bookmarkCoverage.untaggedBookmarkCount,
          })
        }}</span>
        <BButton size="small" @click="router.push('/manage/tagMg')">{{ $t('home.manageTags') }}</BButton>
      </template>
    </footer>
  </div>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { apiBasePost } from '@/http/request.ts';
  import { bookmarkStore, useUserStore } from '@/store';
  import { updatePreference } from '@/utils/savePreference';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import { useRouter } from 'vue-router';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type {
    BActionMenuItem,
    BActionMenuSource,
    BActionMenuTrigger,
  } from '@/components/base/BasicComponents/actionMenu';
  import { TagInterface } from '@/config/bookmarkCfg.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import BList from '@/components/base/BasicComponents/BList.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { recordOperation } from '@/api/commonApi.ts';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { summarizeBookmarkCoverage } from '@/utils/bookmarkCoverage';
  import { bookmarkTagTree } from '@/utils/bookmarkTagTree';
  import { createBookmarkTagMovePlanner, type BookmarkTagMove } from '@/utils/bookmarkTagMove';
  import { setResourceDragLabel } from '@/utils/resourceDragLabel';
  import { resolveTreeRowDropPosition, type TreeRowDropPosition } from '@/utils/treeRowDrop';
  import BookmarkTagMoveModal from '@/components/home/BookmarkTagMoveModal.vue';
  import BookmarkScopeControl from '@/components/home/BookmarkScopeControl.vue';

  const tagName = ref('');
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const router = useRouter();
  const collapsed = ref(new Set<string>());
  const tree = computed(() => bookmarkTagTree(bookmark.tagList));
  const hasHierarchy = computed(() => bookmark.tagList.some(tag => Boolean(tag.parentId)));
  const visibleTree = computed(() => {
    const keyword = tagName.value.trim().toLocaleLowerCase();
    const { byId, children } = tree.value;
    const included = new Set<string>();
    for (const tag of bookmark.tagList) {
      if (keyword && !tag.name.toLocaleLowerCase().includes(keyword)) continue;
      if (hideEmptyTags.value && !tag.bookmarkList?.length) continue;
      let ancestor: TagInterface | undefined = tag;
      while (ancestor && !included.has(ancestor.id)) {
        included.add(ancestor.id);
        ancestor = byId.get(String(ancestor.parentId ?? ''));
      }
    }
    const rows: TagInterface[] = [];
    const depths = new Map<string, number>();
    const branches = new Set<string>();
    function visit(parentId: string, depth: number) {
      for (const tag of children.get(parentId) || []) {
        if (!included.has(tag.id) || depths.has(tag.id)) continue;
        rows.push(tag);
        depths.set(tag.id, depth);
        if (children.get(tag.id)?.some(child => included.has(child.id))) {
          branches.add(tag.id);
          if (keyword || !collapsed.value.has(tag.id)) visit(tag.id, depth + 1);
        }
      }
    }
    visit('', 0);
    return { rows, depths, branches };
  });
  const filterTagList = computed(() => visibleTree.value.rows);
  const depthById = computed(() => visibleTree.value.depths);
  const visibleBranchIds = computed(() => visibleTree.value.branches);
  const draggingTagId = ref('');
  const isTagDragging = computed(() => Boolean(draggingTagId.value));
  const dropTarget = ref<{ id: string | null; position: TreeRowDropPosition } | null>(null);
  const dragPlanner = computed(() => createBookmarkTagMovePlanner(bookmark.tagList, draggingTagId.value));
  const moveSaving = ref(false);
  const movingTag = ref<TagInterface | null>(null);
  const tagContextId = computed(() => user.adminContext?.id || user.id);
  const canMoveTags = computed(() => Boolean(user.id) && (
    user.adminContext ? user.adminContext.mode === 'maintain' : user.role !== 'visitor'
  ));
  const tagDraggable = computed(
    () => bookmark.isDesktop && !bookmark.isTouchDevice && canMoveTags.value && !tagName.value.trim() && !moveSaving.value,
  );
  const dropAfterRow = computed(() => {
    if (dropTarget.value?.position !== 'after') return null;
    const id = dropTarget.value.id;
    if (!id) return null;
    const rows = filterTagList.value;
    const depth = depthById.value.get(id) || 0;
    const index = rows.findIndex(tag => tag.id === id);
    if (index < 0) return null;
    let end = index;
    while (end + 1 < rows.length && (depthById.value.get(rows[end + 1].id) || 0) > depth) end++;
    return { id: rows[end].id, depth: Math.min(depth, 8) };
  });
  const dropHint = computed(() => {
    if (!dropTarget.value) return null;
    const { id, position } = dropTarget.value;
    if (id === null) return { key: 'bookmarkHierarchy.moveDropRoot', name: '' };
    const target = tree.value.byId.get(id);
    const key = position === 'before' ? 'bookmarkHierarchy.moveDropBefore'
      : position === 'after' ? 'bookmarkHierarchy.moveDropAfter' : 'bookmarkHierarchy.moveDropInside';
    return { key, name: target?.shortName || target?.name || '' };
  });

  function expandAncestors(id: string | null) {
    const seen = new Set<string>();
    let current = id;
    while (current && !seen.has(current)) {
      seen.add(current);
      collapsed.value.delete(current);
      current = tree.value.byId.get(current)?.parentId || null;
    }
  }
  watch(() => bookmark.tagData?.id, id => {
    expandAncestors(tree.value.byId.get(String(id))?.parentId || null);
  });
  watch(tagDraggable, enabled => {
    if (!enabled) clearTagDrag();
  });
  watch(tagContextId, () => {
    clearTagDrag();
    movingTag.value = null;
  });

  function toggleBranch(id: string) {
    if (collapsed.value.has(id)) collapsed.value.delete(id);
    else collapsed.value.add(id);
  }
  const bookmarkCoverage = computed(() =>
    summarizeBookmarkCoverage(
      bookmark.tagList,
      Math.max(Number(user.bookmarkTotal) || 0, bookmark.bookmarkList.length),
    ),
  );
  const managementQuery = computed(() =>
    String(router.currentRoute.value.query.mode || '') === 'manage' ? { mode: 'manage' } : {},
  );
  const tagMenuTriggers: BActionMenuTrigger[] = ['hover', 'contextmenu'];
  const tagContextMenu = computed<BActionMenuItem[]>(() => [
    { key: 'addBookmark', label: t('home.menuAddBookmark'), icon: icon.manage_categoryBtn_bookmark },
    { key: 'addChild', label: t('bookmarkHierarchy.addChild'), icon: icon.common.plus },
    ...(canMoveTags.value ? [{ key: 'move', label: t('bookmarkHierarchy.moveTag'), icon: icon.noteTree.move }] : []),
    { key: 'rename', label: t('common.reName'), icon: icon.cloudSpace.rename },
    { key: 'edit', label: t('common.edit'), icon: icon.table_edit },
    { key: 'tag-actions-divider', divider: true },
    { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
  ]);

  const hideEmptyTags = computed({
    get: () => user.preferences.hideEmptyTags ?? false,
    set: (val: boolean) => updatePreference({ hideEmptyTags: val }),
  });

  const newName = ref('');
  const renameVisible = ref(false);
  const renameSaving = ref(false);
  const renamingTag = ref<TagInterface | null>(null);
  const tagAction = ref<'rename' | 'addChild'>('rename');
  const tagDialogTitle = computed(() => tagAction.value === 'rename' ? 'common.reName' : 'bookmarkHierarchy.addChild');

  function openTagDialog(action: typeof tagAction.value, tag: TagInterface) {
    tagAction.value = action;
    renamingTag.value = tag;
    newName.value = action === 'rename' ? tag.shortName || tag.name : '';
    renameVisible.value = true;
  }

  function handleTagMenu(action: string, tag: TagInterface, source: BActionMenuSource = 'contextmenu') {
    const actionLabel = tagContextMenu.value.find((item: any) => item.key === action)?.label || action;
    const sourceLabel: Record<BActionMenuSource, string> = {
      hover: '悬浮菜单',
      contextmenu: '右键菜单',
      click: '点击菜单',
      keyboard: '键盘菜单',
    };
    recordOperation({
      module: '首页',
      operation: `${sourceLabel[source]}${actionLabel}标签【${tag.name}】`,
    });
    const actions = {
      rename: () => openTagDialog('rename', tag),
      addChild: () => openTagDialog('addChild', tag),
      move: () => { movingTag.value = tag; },
      edit: () =>
        navigateFromMobileFilter(() =>
          router.push({ name: 'tagDetail', params: { id: tag.id }, query: { edit: '1' } }),
        ),
      delete: () => handleDeleteTag(tag),
      addBookmark: () => navigateFromMobileFilter(() => router.push(`/manage/editBookmark/add/${tag.id}`)),
    };
    void actions[action]?.();
  }

  const handleDeleteTag = (tag: TagInterface) => {
    Alert.alert({
      title: t('common.defaultTitle'),
      content: t('home.delTagConfirm', { name: tag.name }),
      onOk() {
        apiBasePost('/api/bookmark/delTag', { id: tag.id }).then((res) => {
          if (res.status === 200) {
            message.success(t('common.deleteSuccess'));
            if (tag.id === router.currentRoute.value.params?.id) {
              bookmark.type = 'all';
            }
            bookmark.refreshTag();
          }
        });
      },
    });
  };

  async function handleRename() {
    const tag = renamingTag.value;
    if (!tag || renameSaving.value) return;
    const name = newName.value.trim();
    if (!name) {
      message.warning(t('home.tagNameRequired'));
      return;
    }
    if (tagAction.value === 'rename' && name === (tag.shortName || tag.name)) {
      renameVisible.value = false;
      return;
    }
    renameSaving.value = true;
    try {
      const res = tagAction.value === 'addChild'
        ? await apiBasePost('/api/bookmark/addTag', { name, parentId: tag.id })
        : await apiBasePost('/api/bookmark/updateTag', { id: tag.id, name });
      if (res.status === 200) {
        renameVisible.value = false;
        collapsed.value.delete(tag.id);
        if (tagAction.value === 'rename') message.success(t('home.renameSuccess'));
        bookmark.refreshTag();
      }
    } catch {
      // 请求层统一提示失败，保留弹框和草稿供用户重试。
    } finally {
      renameSaving.value = false;
    }
  }

  function navigateFromMobileFilter<T>(navigate: () => T | Promise<T>) {
    if (!bookmark.isMobile) return navigate();
    return closeCurrentMobileOverlayThen(() => {
      bookmark.isFold = true;
    }, navigate);
  }

  async function handleClickTag(tag: TagInterface) {
    if (tag.id === router.currentRoute.value.params?.id) {
      bookmark.isFold = true;
      bookmark.refreshData();
    } else {
      bookmark.type = 'normal';
      await navigateFromMobileFilter(() =>
        router.push({ path: `/home/${tag.id}`, query: managementQuery.value }),
      );
      bookmark.refreshData();
    }
  }

  async function handleViewAll() {
    bookmark.type = 'all';
    bookmark.tagData = null;
    bookmark.bookmarkSearch = '';
    await navigateFromMobileFilter(() => router.replace({ path: '/home', query: managementQuery.value }));
    bookmark.refreshData();
  }
  function onTagDragStart(event: DragEvent, tag: TagInterface) {
    if (!tagDraggable.value || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    draggingTagId.value = tag.id;
    event.dataTransfer.setData('text/x-lightnote-bookmark-tag', tag.id);
    event.dataTransfer.effectAllowed = 'move';
    setResourceDragLabel(event.dataTransfer, tag.shortName || tag.name, 'bookmark');
  }

  function clearTagDrag() {
    draggingTagId.value = '';
    dropTarget.value = null;
  }

  function dropPosition(event: DragEvent, id: string | null) {
    if (id === null) return 'inside';
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return resolveTreeRowDropPosition(rect.height ? (event.clientY - rect.top) / rect.height : 0.5);
  }

  function onTagDragOver(event: DragEvent, id: string | null) {
    if (!isTagDragging.value) return;
    const position = dropPosition(event, id);
    if (!dragPlanner.value.plan(id, position)) {
      dropTarget.value = null;
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    if (!dropTarget.value || dropTarget.value.id !== id || dropTarget.value.position !== position)
      dropTarget.value = { id, position };
  }

  function onTagDragLeave(event: DragEvent, id: string | null) {
    const next = event.relatedTarget;
    if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return;
    if (dropTarget.value?.id === id) dropTarget.value = null;
  }

  function onTagDrop(event: DragEvent, id: string | null) {
    if (!isTagDragging.value) return;
    event.preventDefault();
    const move = dragPlanner.value.plan(id, dropPosition(event, id));
    clearTagDrag();
    if (move) void submitTagMove(move.request);
  }

  async function confirmTagMove(move: BookmarkTagMove) {
    if (await submitTagMove(move)) movingTag.value = null;
  }

  async function submitTagMove(move: BookmarkTagMove) {
    if (moveSaving.value) return false;
    const contextId = tagContextId.value;
    const owner = String(user.adminContext?.subjectUserId || user.id || '');
    moveSaving.value = true;
    try {
      const response = await apiBasePost('/api/bookmark/updateTag', move);
      if (response.status !== 200 || contextId !== tagContextId.value) return false;
      if (response.data?.moved) {
        expandAncestors(response.data.parentId ?? null);
        const tags = await bookmark.loadTagList(owner, { showLoading: false });
        if (contextId !== tagContextId.value) return false;
        if (!tags) bookmark.refreshTag();
        else if (bookmark.type === 'normal') bookmark.refreshData();
        message.success(t('bookmarkHierarchy.moveSuccess'));
      }
      return true;
    } catch {
      // Keep the target and position selected so a failed move can be retried.
      return false;
    } finally {
      moveSaving.value = false;
    }
  }
</script>

<style lang="less" scoped>
  .category-item.is-moving-tag { opacity: 0.5; }
  .category-item.is-drop-before::after,
  .category-item.is-drop-after::after {
    position: absolute;
    inset-inline-start: calc(var(--ui-space-6, 6px) + var(--bookmark-tag-drop-depth, var(--bookmark-tag-depth, 0)) * var(--ui-space-10, 10px));
    inset-inline-end: var(--ui-space-6, 6px);
    z-index: 2;
    /* ui-density-fixed: 插入线使用 2px 实色描边区分放置位置。 */
    height: 2px;
    background: var(--workspace-purple-stat);
    content: '';
    pointer-events: none;
  }
  .category-item.is-drop-before::after { inset-block-start: 0; }
  .category-item.is-drop-after::after { inset-block-end: 0; }
  .category-item {
    display: flex;
    align-items: center;
    min-width: 0;
    --bookmark-tag-indent: calc(var(--bookmark-tag-depth, 0) * var(--ui-space-10, 10px));
  }
  .bookmark-tag-select.b_btn {
    display: flex;
    flex: 1 1 0;
    width: 100%;
    min-width: 0;
    height: 100%;
    padding: 0;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    color: inherit;
    background: transparent;
    border: 0;
    font: inherit;
    text-align: start;
  }

  .bookmark-tag-select.b_btn:not(:disabled):hover {
    text-decoration: none;
  }
  .bookmark-tag-expand.b_btn,
  .bookmark-tag-spacer {
    flex: 0 0 var(--ui-control-24, 24px);
    width: var(--ui-control-24, 24px);
    min-width: var(--ui-control-24, 24px);
    min-height: var(--ui-control-24, 24px);
    padding: 0;
  }
  .bookmark-tag-expand.is-closed {
    transform: rotate(-90deg);
  }
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .filter-panel {
    min-width: 0;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .header-input {
    width: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    overflow: hidden;
  }
  .header-input :deep(.category-body) {
    min-height: 0;
    height: auto !important;
    flex: 1;
  }

  .filter-tools {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  :deep(.tag-search-input .b-input) {
    border: 1px solid color-mix(in srgb, var(--surface-border-color) 72%, transparent) !important;
    background: color-mix(
      in srgb,
      var(--bl-input-noBorder-bg-color) 70%,
      var(--bl-input-noBorder-hover-bg-color) 30%
    ) !important;
    box-shadow: none !important;
    transition:
      border-color 0.18s ease,
      box-shadow 0.18s ease,
      background 0.18s ease;

    &:hover {
      border-color: color-mix(
        in srgb,
        var(--resource-bookmark-color, #615ced) 22%,
        var(--surface-border-color)
      ) !important;
      background: color-mix(
        in srgb,
        var(--bl-input-noBorder-bg-color) 30%,
        var(--bl-input-noBorder-hover-bg-color) 70%
      ) !important;
    }

    &:focus-visible {
      border-color: color-mix(
        in srgb,
        var(--resource-bookmark-color, #615ced) 48%,
        var(--surface-border-color)
      ) !important;
      background: var(--bl-input-noBorder-hover-bg-color) !important;
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--resource-bookmark-color, #615ced) 8%, transparent) !important;
    }
  }

  .filter-all-entry,
  .desktop-empty-tag-toggle,
  .mobile-empty-tag-toggle {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    display: flex;
    align-items: center;
  }

  .filter-all-entry {
    min-height: 52px;
    justify-content: flex-start;
    gap: var(--ui-space-9, 9px);
    padding: 0 var(--ui-space-10, 10px);
    border: 1px solid transparent;
    color: var(--text-color);
    background: transparent;

    &.active {
      border-color: var(--resource-bookmark-color, #615ced);
      color: var(--resource-bookmark-color, #615ced);
      background: var(--mobile-selected-bg);
      font-weight: 650;
    }
  }

  .filter-all-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }

  .filter-all-count,
  .tag-item-count {
    width: var(--ui-layout-34, 34px);
    flex: 0 0 var(--ui-layout-34, 34px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .filter-all-label,
  .tag-item-name {
    margin-right: auto;
  }

  .tag-item-check {
    flex: 0 0 auto;
    color: var(--resource-bookmark-color, #615ced);
  }

  .mobile-empty-tag-toggle {
    min-height: 44px;
    justify-content: space-between;
    padding: 0 var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .desktop-empty-tag-toggle {
    min-height: var(--ui-control-28, 28px);
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-7, 7px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .filter-panel-footer {
    min-width: 0;
    min-height: var(--ui-layout-42, 42px);
    flex: 0 0 auto;
    margin-top: var(--ui-space-6, 6px);
    padding: var(--ui-space-7, 7px) var(--ui-space-2, 2px) 0;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }

  .filter-panel-footer > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filter-panel-footer :deep(.b_btn) {
    min-height: var(--ui-control-28, 28px);
    padding-inline: var(--ui-space-8, 8px);
    border-radius: 7px;
    white-space: nowrap;
  }

  .tag-drop-feedback {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 0;
    min-height: var(--ui-control-34, 34px);
    padding-inline: var(--ui-space-6, 6px);
    box-sizing: border-box;
    border-radius: 8px;
    background: var(--resource-bookmark-color, #615ced);
    color: #fff;
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
    white-space: pre;
    pointer-events: none;
  }

  .tag-drop-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag-item-name {
    min-width: 0;
    flex: 1;
  }

  .tag-item-icon {
    flex: 0 0 auto;
  }

  .bookmark-tag-action-menu {
    display: block;
    width: 100%;
  }

  // 书签标签由 BList 的 slot 渲染，不会继承 BList scoped 样式里的 14px，
  // 此前实际回退成页面默认 16px。桌面端在这里与笔记、云空间侧栏统一为紧凑扫描密度；
  // 移动抽屉继续由下方规则保留 54px 触控高度和更舒展的字号。
  @media (min-width: 768px) {
    .filter-all-entry {
      min-height: var(--ui-control-38, 38px);
      margin: var(--ui-space-2, 2px) 0 var(--ui-space-6, 6px);
      border-radius: 9px;
    }

    .category-item {
      position: relative;
      height: var(--ui-control-34, 34px);
      margin: var(--ui-space-2, 2px) 0;
      padding: 0 var(--ui-space-8, 8px);
      padding-inline-start: calc(var(--ui-space-8, 8px) + var(--bookmark-tag-indent));
      gap: var(--ui-space-4, 4px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
      line-height: 1.2;
      transition:
        color 160ms ease,
        background 160ms ease;

      &:hover {
        color: var(--resource-bookmark-color, #615ced);
        background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 7%, transparent);
      }

      &:focus-within {
        color: var(--resource-bookmark-color, #615ced);
        background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 7%, transparent);
        outline: 2px solid var(--resource-bookmark-color, #615ced);
        outline-offset: -2px;
      }

      &.is-current {
        color: var(--resource-bookmark-color, #615ced);
        background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 10%, var(--workspace-panel-bg-color));
        font-weight: 600;

        &::before {
          position: absolute;
          top: 7px;
          bottom: 7px;
          left: 2px;
          width: 3px;
          border-radius: 999px;
          background: var(--resource-bookmark-color, #615ced);
          content: '';
        }
      }
    }

    .bookmark-tag-action-menu.is-menu-open .category-item:not(.is-current) {
      color: var(--resource-bookmark-color, #615ced);
      background: color-mix(in srgb, var(--resource-bookmark-color, #615ced) 7%, transparent);
    }
  }

  .tag-skeleton-wrap {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }

  .skeleton-input,
  .skeleton-body {
    position: relative;
    overflow: hidden;
    background: var(--background-color);
    box-shadow: var(--ant-table-boxShadow);
  }

  .skeleton-input {
    height: var(--ui-control-34, 34px);
    border-radius: 8px;
  }

  .skeleton-body {
    height: auto;
    min-height: 260px;
    flex: 1;
    border-radius: 10px;
    background:
      linear-gradient(rgba(120, 120, 120, 0.18) 0 0) 14px 16px / calc(100% - 28px) 16px no-repeat,
      linear-gradient(rgba(120, 120, 120, 0.18) 0 0) 14px 48px / calc(75% - 14px) 12px no-repeat,
      linear-gradient(rgba(120, 120, 120, 0.18) 0 0) 14px 76px / calc(88% - 14px) 12px no-repeat,
      linear-gradient(rgba(120, 120, 120, 0.18) 0 0) 14px 104px / calc(66% - 14px) 12px no-repeat,
      linear-gradient(rgba(120, 120, 120, 0.18) 0 0) 14px 132px / calc(82% - 14px) 12px no-repeat,
      var(--background-color);
  }

  .skeleton-input::after,
  .skeleton-body::after {
    content: '';
    position: absolute;
    top: 0;
    left: -60%;
    width: 60%;
    height: 100%;
    background: linear-gradient(90deg, transparent, var(--skeleton-body-bg-color), transparent);
    animation: filter-skeleton-shine 1.2s infinite;
  }

  @keyframes filter-skeleton-shine {
    0% {
      left: -60%;
    }
    100% {
      left: 120%;
    }
  }

  .tag-rename-footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
    padding: 0 var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }

  .filter-panel-menu {
    height: calc(100% - 53px);
    padding-right: var(--ui-space-10, 10px);
    width: 180px;
    overflow: hidden auto;
  }

  @media (max-width: 767px) {
    .filter-panel {
      min-width: unset;
      width: 100%;
      height: 100%;
      padding: 0;
    }

    .tag-skeleton-wrap {
      width: 100%;
    }

    .filter-tools {
      position: sticky;
      z-index: 2;
      top: 0;
      padding-bottom: var(--ui-space-4, 4px);
      background: var(--card-background);
    }

    .category-item {
      width: 100%;
      min-height: 54px;
      margin: 0;
      padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
      padding-inline-start: calc(var(--ui-space-10, 10px) + var(--bookmark-tag-indent));
      gap: var(--ui-space-4, 4px);
      border-left: 3px solid transparent;
      border-radius: 8px;

      &:hover {
        background-color: unset;
      }

      &.is-current {
        border-left-color: var(--resource-bookmark-color, #615ced);
        color: var(--resource-bookmark-color, #615ced);
        background: var(--mobile-selected-bg) !important;
        font-weight: 650;
      }
    }

    .filter-panel-menu {
      width: unset;
      padding-right: unset;
    }
  }

  .empty-tag-prompt {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    padding: var(--ui-space-20, 20px);

    .empty-card {
      background: transparent;
      padding: var(--ui-space-24, 24px) var(--ui-space-12, 12px);
      text-align: center;
      max-width: 200px;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;

      .empty-icon {
        color: var(--primary-color, #1890ff);
        margin-bottom: var(--ui-space-16, 16px);
      }

      h3 {
        margin: 0 0 var(--ui-space-8, 8px) 0;
        font-size: var(--ui-font-16, 16px);
        color: var(--text-color, #333);
        font-weight: 500;
      }

      p {
        margin: 0 0 var(--ui-space-16, 16px) 0;
        font-size: var(--ui-font-14, 14px);
        color: var(--text-secondary-color, #666);
      }

      .b_btn {
        width: 100%;
      }
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。

  .filter-panel { .workspace-navigation-colors(); }
  .filter-panel .category-item:hover, .filter-all-entry:hover { .workspace-navigation-hover(); }
  .filter-panel .category-item.is-current, .filter-all-entry.active { .workspace-navigation-selected(); }
  .filter-all-count { color: var(--workspace-purple-stat); }
  .filter-all-entry.active { border-color: var(--workspace-purple-stat); }
  .filter-panel .category-item.is-drop-inside,
  .filter-panel .filter-all-entry.is-drop-inside {
    outline: 2px solid var(--workspace-purple-stat);
    outline-offset: -2px;
    background: var(--workspace-purple-selected);
  }
</style>
