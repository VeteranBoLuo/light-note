<template>
  <BModalSheet
    v-model:visible="visible"
    :title="t(type === 'bookmark' ? 'community.feed.addTags' : 'resourceTags.title')"
    width="min(var(--ui-layout-460, 460px), 92vw)"
    height="min(var(--ui-layout-560, 560px), 84vh)"
    :close-disabled="saving"
    initial-focus=".tree-picker__search input"
  >
    <div class="resource-tags__selected" role="group" :aria-label="t('resourceTags.title')">
      <ResourceTagChip
        v-for="tag in selectedTags"
        :key="tag.id"
        class="resource-tags__chip"
        :tag="tag"
        size="medium"
        interactive
        :disabled="saving || locked.has(tag.id)"
        :title="tag.path"
        :aria-label="t('resourceTags.remove', { name: tag.name })"
        @click="remove(tag.id)"
      >
        <template v-if="!locked.has(tag.id)" #suffix><SvgIcon :src="icon.common.close" size="12" aria-hidden="true" /></template>
      </ResourceTagChip>
      <span v-if="ready && !selectedTags.length">{{ t('resourceTags.empty') }}</span>
    </div>

    <TreePicker
      v-model:selected="selected"
      v-model:query="query"
      multiple
      :nodes="nodes"
      :label="t('resourceTags.list')"
      :search-placeholder="t('resourceTags.search')"
      :search-maxlength="NAME_MAX_LENGTH"
      :empty-text="t('resourceTags.noTags')"
      :reveal="library.map((tag) => tag.id)"
      :loading="!ready && !error"
      :error="error"
      :disabled="saving"
      :editing-id="renamingId"
      @retry="load"
      @search-enter="submitQuery"
    >
      <template v-if="createName" #list-start>
        <BButton class="resource-tags__create" type="ghost" :loading="creating" @click="create">
          <SvgIcon :src="icon.common.add" size="15" aria-hidden="true" />
          <span>{{ t('resourceTags.create', { name: createName }) }}</span>
        </BButton>
      </template>
      <!-- 新建入口已经说明没有同名标签，不再重复提示。 -->
      <template v-if="createName" #empty><span /></template>
      <template #actions="{ node }">
        <BButton
          class="resource-tags__rename"
          type="ghost"
          size="inline"
          icon-only
          :disabled="saving"
          :title="t('tagInlineRename.entry')"
          :aria-label="`${t('tagInlineRename.entry')} ${node.label}`"
          @click="renamingId = node.id"
        >
          <SvgIcon :src="icon.cloudSpace.rename" size="15" aria-hidden="true" />
        </BButton>
      </template>
      <template #editor="{ node }">
        <InlineTagRename
          class="resource-tags__editor"
          :tag="{ id: node.id, name: node.label }"
          :existing-tags="siblingsOf(node.id)"
          :guard-scene="`rename-${type}-tag`"
          @renamed="handleRenamed"
          @cancel="renamingId = ''"
        />
      </template>
    </TreePicker>

    <template #footer>
      <BModalActions>
        <template v-if="full" #hint>{{ t('resourceTags.limit', { count: limit }) }}</template>
        <BButton type="secondary" :disabled="saving" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!ready || creating || (type === 'bookmark' && !additions.length)" :loading="saving" @click="save">
          {{ t('common.save') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script setup lang="ts">
  /** 书签、笔记与文件共用的关联标签：搜索、勾选、就地新建和改名都在同一栏完成，保存后才生效。 */
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { recordOperation } from '@/api/commonApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import InlineTagRename from '@/components/tag/InlineTagRename.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import { useTagCreate } from '@/components/tag/useTagCreate';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { treePickerRows, type TreePickerNode } from '@/components/treePicker/treePicker';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { BOOKMARK_TAG_LIMIT, type TagInterface } from '@/config/bookmarkCfg';
  import icon from '@/config/icon';
  import { apiBasePost, apiQueryPost } from '@/http/request';
  import { useUserStore } from '@/store';
  import { bookmarkTagPath, bookmarkTagTree } from '@/utils/bookmarkTagTree';

  const RESOURCES = {
    bookmark: { load: '/api/bookmark/getRelatedTag', save: '/api/search/batchUpdateResourceTags', idKey: 'id', limit: BOOKMARK_TAG_LIMIT, module: '书签-添加标签' },
    note: { load: '/api/note/getNoteTags', save: '/api/note/updateNoteTags', idKey: 'noteId', limit: 3, module: '笔记-标签配置' },
    file: { load: '/api/file/getFileTags', save: '/api/file/updateFileTags', idKey: 'id', limit: 0, module: '云空间-文件标签配置' },
  } as const;
  const NAME_MAX_LENGTH = 50;

  const props = defineProps<{ type: keyof typeof RESOURCES; resourceId?: string }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const emit = defineEmits<{
    saved: [tags: Array<{ id: string; name: string }>];
    /** 改名立即生效；即使随后取消，页面上的标签名也要更新。 */
    renamed: [];
  }>();
  const { t } = useI18n();
  const user = useUserStore();
  const { creating, createTag } = useTagCreate();
  const resource = RESOURCES[props.type];
  const limit = resource.limit;

  const library = ref<TagInterface[]>([]);
  const selected = ref<string[]>([]);
  // 收藏后的快捷整理只追加，完整编辑仍由书签编辑器负责。
  const locked = ref(new Set<string>());
  const additions = computed(() => selected.value.filter((id) => !locked.value.has(id)));
  const query = ref('');
  const renamingId = ref('');
  const ready = ref(false);
  const error = ref('');
  const saving = ref(false);

  const tree = computed(() => bookmarkTagTree(library.value));
  const labelOf = (tag: TagInterface) => tag.shortName || tag.name;
  const full = computed(() => limit > 0 && selected.value.length >= limit);
  const selectedTags = computed(() =>
    selected.value.map((id) => {
      const path = bookmarkTagPath(tree.value.byId, id);
      return { id, name: path.at(-1) || '', path: path.join(' / ') };
    }),
  );
  const nodes = computed(() => {
    const result: TreePickerNode[] = [];
    const visit = (parent: string, depth: number) => {
      for (const tag of tree.value.children.get(parent) || []) {
        result.push({
          id: tag.id,
          depth,
          label: labelOf(tag),
          icon: tag.iconUrl || icon.manage_categoryBtn_tag,
          disabled: locked.value.has(tag.id) || (full.value && !selected.value.includes(tag.id)),
        });
        visit(tag.id, depth + 1);
      }
    };
    visit('', 1);
    return result;
  });

  const normalize = (name: string) => name.trim().toLocaleLowerCase();
  const sameNameTag = computed(() => library.value.find((tag) => normalize(labelOf(tag)) === normalize(query.value)));
  /** 可以新建的名称；已有同名、已选满，或正在用“/”按路径查找时为空。 */
  const createName = computed(() => {
    const name = query.value.trim();
    if (!ready.value || !name || full.value || sameNameTag.value) return '';
    if (name.includes('/') && treePickerRows(nodes.value, new Set(), name).length) return '';
    return name;
  });

  async function fetchLibrary() {
    const res = await apiQueryPost('/api/bookmark/queryTagList', { filters: { userId: user.id } }, { silent: true });
    if (res.status !== 200) throw new Error(res.msg);
    library.value = (res.data || []).map((tag: TagInterface) => ({
      id: String(tag.id),
      name: tag.name,
      shortName: tag.shortName,
      parentId: tag.parentId,
      iconUrl: tag.iconUrl,
    }));
  }

  async function fetchSelected() {
    if (!props.resourceId) return;
    const res = props.type === 'bookmark'
      ? await apiQueryPost(resource.load, { filters: { userId: user.id, id: props.resourceId, type: 'bookmark' } }, { silent: true })
      : await apiBasePost(resource.load, { id: props.resourceId }, { silent: true });
    if (res.status !== 200) throw new Error(res.msg);
    selected.value = (res.data || []).map((tag: TagInterface) => String(tag.id));
  }

  // 任一请求失败都不能继续保存，否则会把已有标签清空。
  async function load() {
    error.value = '';
    try {
      await Promise.all([fetchLibrary(), fetchSelected()]);
      selected.value = selected.value.filter((id) => tree.value.byId.has(id));
      if (props.type === 'bookmark') locked.value = new Set(selected.value);
      ready.value = true;
    } catch (reason) {
      console.error('标签加载失败:', reason);
      error.value = t('resourceTags.loadFailed');
    }
  }
  void load();

  function select(id: string) {
    if (!selected.value.includes(id)) selected.value = [...selected.value, id];
    query.value = '';
  }

  function remove(id: string) {
    selected.value = selected.value.filter((item) => item !== id);
  }

  async function create() {
    const name = createName.value;
    if (!name || creating.value || blockGuestWrite(`create-${props.type}-tag`)) return;
    const created = await createTag(name);
    if (created === 'duplicate') await fetchLibrary().catch(() => undefined);
    else if (created) {
      library.value = [created, ...library.value];
      select(created.id);
      recordOperation({ module: resource.module, operation: `新建共享标签【${name}】` });
    }
  }

  /** 回车：有同名标签就选中它，没有就新建。 */
  function submitQuery() {
    if (createName.value) void create();
    else if (sameNameTag.value && !full.value) select(sameNameTag.value.id);
  }

  function siblingsOf(id: string) {
    const parentId = tree.value.byId.get(id)?.parentId || '';
    return (tree.value.children.get(parentId) || []).map((tag) => ({ id: tag.id, name: labelOf(tag) }));
  }

  function handleRenamed({ id, name }: { id: string; name: string }) {
    library.value = library.value.map((tag) => (tag.id === id ? { ...tag, shortName: name } : tag));
    renamingId.value = '';
    message.success(t('tagInlineRename.renamed', { name }));
    recordOperation({ module: resource.module, operation: `标签改名【${name}】` });
    emit('renamed');
  }

  async function save() {
    if (saving.value || blockGuestWrite(`update-${props.type}-tags`)) return;
    if (!props.resourceId) {
      message.warning(t('resourceTags.notSaved'));
      return;
    }
    saving.value = true;
    try {
      const bookmark = props.type === 'bookmark';
      const request = bookmark
        ? { action: 'add', tagIds: additions.value, items: [{ type: 'bookmark', id: props.resourceId }] }
        : { [resource.idKey]: props.resourceId, tags: selected.value };
      const res = await apiBasePost(resource.save, request);
      if (res.status !== 200) return;
      if (bookmark && (res.data?.validItemCount !== 1 || res.data?.validTagCount !== additions.value.length)) {
        message.warning(t('resourceCenter.batch.submitFailed'));
        return;
      }
      recordOperation({ module: resource.module, operation: `保存标签成功【${selected.value.length}个】` });
      message.success(t('common.saveSuccess'));
      emit('saved', selectedTags.value.map(({ id, name }) => ({ id, name })));
      visible.value = false;
    } catch (reason) {
      // 请求层已提示失败原因，弹窗保留当前选择以便重试。
      console.error('标签保存失败:', reason);
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped lang="less">
  .resource-tags__selected {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-control-28, 28px);
    max-height: var(--ui-layout-100, 100px);
    overflow-y: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .resource-tags__chip {
    max-width: 100%;
  }

  .resource-tags__chip :deep(.b-chip__content) {
    gap: var(--ui-space-4, 4px);
  }

  .resource-tags__create.b_btn {
    display: flex;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    width: 100%;
    min-height: var(--ui-control-36, 36px);
    padding-inline: var(--ui-space-10, 10px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-14, 14px);

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .resource-tags__rename {
    flex: none;
    width: var(--ui-control-28, 28px);
    height: var(--ui-control-28, 28px);
    margin-inline-end: var(--ui-space-4, 4px);
    color: var(--desc-color);
    opacity: 0;

    &:focus-visible,
    :deep(.tree-picker__row):hover & {
      opacity: 1;
    }
  }

  .resource-tags__editor {
    box-sizing: border-box;
    padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
  }

  /* 触屏没有悬停，改名入口常显。 */
  @media (hover: none), (max-width: 767px) {
    .resource-tags__rename {
      opacity: 1;
    }
  }

  @media (max-width: 767px) {
    .resource-tags__selected {
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      max-height: 128px;
    }

    .resource-tags__chip {
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      min-height: 36px;
    }

    .resource-tags__create.b_btn,
    .resource-tags__rename {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      min-height: var(--mobile-touch-size, 44px);
    }

    .resource-tags__rename {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      width: var(--mobile-touch-size, 44px);
      margin-inline-end: 0;
    }
  }
</style>
