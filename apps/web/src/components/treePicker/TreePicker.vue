<template>
  <div class="tree-picker" :class="[`is-${tone}`, { 'is-multiple': multiple }]">
    <div class="tree-picker__search" @keydown.down.prevent="focusTarget(0)">
      <BInput
        v-model:value="query"
        :placeholder="searchPlaceholder"
        :aria-label="searchPlaceholder"
        :maxlength="searchMaxlength"
        clearable
        @enter="emit('searchEnter')"
      >
        <template #prefix><SvgIcon :src="icon.navigation.search" size="15" aria-hidden="true" /></template>
      </BInput>
    </div>

    <div v-if="error" class="tree-picker__state" role="alert">
      <p>{{ error }}</p>
      <BButton size="small" @click="emit('retry')">{{ t('treePicker.retry') }}</BButton>
    </div>
    <div v-else-if="loading" class="tree-picker__state">
      <BLoading inline loading delayed :title="t('common.loading')" />
    </div>
    <div
      v-else
      ref="list"
      v-auto-scrollbar
      class="tree-picker__list"
      role="group"
      :aria-label="label"
      @keydown="handleKeydown"
    >
      <slot name="list-start" />
      <template v-for="row in rows" :key="row.node.id">
      <slot v-if="editingId === row.node.id" name="editor" :node="row.node" />
      <div
        v-else
        class="tree-picker__row"
        :class="{ 'is-selected': isSelected(row.node.id), 'is-disabled': row.node.disabled, 'is-match': row.parentPath }"
        :style="{ '--tree-picker-depth': Math.min(row.depth, 8) - 1 }"
        :data-tree-id="row.node.id"
      >
        <BButton
          v-if="row.hasChildren"
          class="tree-picker__toggle"
          type="ghost"
          size="inline"
          icon-only
          :aria-expanded="expanded.has(row.node.id)"
          :aria-label="t(expanded.has(row.node.id) ? 'treePicker.collapse' : 'treePicker.expand', { name: row.node.label })"
          @click="toggle(row.node.id)"
        >
          <SvgIcon
            :class="{ 'is-collapsed': !expanded.has(row.node.id) }"
            :src="icon.noteTree.chevron"
            size="13"
            aria-hidden="true"
          />
        </BButton>
        <span v-else-if="hasLevels" class="tree-picker__toggle" aria-hidden="true" />

        <component
          :is="multiple ? BCheckbox : BButton"
          class="tree-picker__target"
          v-bind="targetProps(row.node)"
          :disabled="disabled || row.node.disabled"
          v-on="multiple ? { change: () => pick(row.node) } : { click: () => pick(row.node) }"
        >
          <SvgIcon
            class="tree-picker__icon"
            :src="row.node.icon"
            size="17"
            :style="row.node.iconColor ? { color: row.node.iconColor } : undefined"
            aria-hidden="true"
          />
          <span class="tree-picker__copy" :title="row.node.label">
            <span class="tree-picker__label">{{ row.label[0] }}<mark v-if="row.label[1]">{{ row.label[1] }}</mark>{{ row.label[2] }}</span>
            <small v-if="row.parentPath">{{ row.parentPath }}</small>
          </span>
          <small v-if="row.node.note || row.node.count" class="tree-picker__note">
            {{ row.node.note || row.node.count }}
          </small>
          <SvgIcon
            v-if="!multiple && isSelected(row.node.id)"
            class="tree-picker__check"
            :src="icon.filterPanel.check"
            size="15"
            aria-hidden="true"
          />
        </component>
        <slot name="actions" :node="row.node" />
      </div>
      </template>
      <slot v-if="!rows.length" name="empty">
        <p class="tree-picker__state" role="status">
          {{ searching ? t('treePicker.noMatch', { keyword: query.trim() }) : emptyText }}
        </p>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { treePickerRows, treePickerTrail, type TreePickerNode } from './treePicker';

  const props = withDefaults(
    defineProps<{
      nodes: TreePickerNode[];
      label: string;
      searchPlaceholder: string;
      emptyText?: string;
      tone?: 'note' | 'file' | 'default';
      multiple?: boolean;
      /** 首次展开到这些节点所在的位置。 */
      reveal?: Array<string | null | undefined>;
      loading?: boolean;
      error?: string;
      disabled?: boolean;
      searchMaxlength?: number;
      /** 正在就地编辑的行，由 editor 插槽接管整行。 */
      editingId?: string;
    }>(),
    {
      emptyText: '',
      tone: 'default',
      multiple: false,
      reveal: () => [],
      loading: false,
      error: '',
      disabled: false,
      searchMaxlength: undefined,
      editingId: '',
    },
  );
  const selected = defineModel<string[]>('selected', { default: () => [] });
  const query = defineModel<string>('query', { default: '' });
  const emit = defineEmits<{ retry: []; searchEnter: [] }>();
  const { t } = useI18n();
  const list = ref<HTMLElement | null>(null);
  const expanded = ref(new Set<string>());
  const revealed = new Set<string>();
  const searching = computed(() => Boolean(query.value.trim()));
  const rows = computed(() => treePickerRows(props.nodes, expanded.value, query.value));
  /** 没有任何层级时不为展开箭头留位置。 */
  const hasLevels = computed(() => !searching.value && props.nodes.some((node) => node.depth > 1));
  const selectedSet = computed(() => new Set(selected.value));
  const isSelected = (id: string) => selectedSet.value.has(id);

  function expandTo(ids: Array<string | null | undefined>) {
    for (const id of ids) {
      for (const node of treePickerTrail(props.nodes, id).slice(0, -1)) expanded.value.add(node.id);
    }
  }

  async function showSelected() {
    await nextTick();
    list.value?.querySelector('.tree-picker__row.is-selected')?.scrollIntoView?.({ block: 'nearest' });
  }

  // 每个位置只自动展开一次，节点刷新后不撤销用户手动收起的层级。
  watch(
    [() => props.nodes, () => props.reveal.join('\n')],
    () => {
      const ids = new Set(props.nodes.map((node) => node.id));
      const pending = props.reveal.filter((id): id is string => Boolean(id) && ids.has(id!) && !revealed.has(id!));
      expandTo(pending);
      pending.forEach((id) => revealed.add(id));
    },
    { immediate: true },
  );
  watch(selected, () => {
    if (!props.multiple) void showSelected();
  });
  watch(query, async () => {
    if (!searching.value) {
      // 退出搜索后回到完整目录，仍能看到刚才选中的位置。
      expandTo(selected.value);
      void showSelected();
      return;
    }
    // 单选结果被搜索隐藏时一并取消，避免确认到看不见的位置。
    if (!props.multiple && !rows.value.some((row) => isSelected(row.node.id))) selected.value = [];
    await nextTick();
    if (list.value) list.value.scrollTop = 0;
  });

  function targetProps(node: TreePickerNode) {
    return props.multiple ? { controlled: true, modelValue: isSelected(node.id) } : { 'aria-pressed': isSelected(node.id) };
  }

  function toggle(id: string) {
    if (!expanded.value.delete(id)) expanded.value.add(id);
  }

  function pick(node: TreePickerNode) {
    if (props.disabled || node.disabled) return;
    if (!props.multiple) selected.value = [node.id];
    else if (isSelected(node.id)) selected.value = selected.value.filter((id) => id !== node.id);
    else selected.value = [...selected.value, node.id];
  }

  function targets() {
    return [
      ...(list.value?.querySelectorAll<HTMLElement>(
        '.tree-picker__target:not(:disabled):not([aria-disabled="true"])',
      ) || []),
    ];
  }

  function focusTarget(index: number) {
    const items = targets();
    items[Math.max(0, Math.min(index, items.length - 1))]?.focus();
  }

  function handleKeydown(event: KeyboardEvent) {
    const current = event.target instanceof HTMLElement ? event.target : null;
    const row = current?.closest<HTMLElement>('.tree-picker__row');
    if (!current || !row) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = targets();
      const index = items.indexOf(row.querySelector<HTMLElement>('.tree-picker__target')!);
      focusTarget(index + (event.key === 'ArrowDown' ? 1 : -1));
      return;
    }
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const id = row.dataset.treeId || '';
    if (!row.querySelector('[aria-expanded]') || expanded.value.has(id) === (event.key === 'ArrowRight')) return;
    event.preventDefault();
    toggle(id);
  }
</script>

<style scoped lang="less">
  .tree-picker {
    --tree-picker-text: var(--workspace-purple-text);
    --tree-picker-selected: var(--workspace-purple-selected);

    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    min-height: 0;

    &.is-note {
      --tree-picker-text: var(--workspace-note-text);
      --tree-picker-selected: var(--workspace-note-selected);
    }

    &.is-file {
      --tree-picker-text: var(--workspace-file-text);
      --tree-picker-selected: var(--workspace-file-selected);
    }
  }

  .tree-picker__search {
    flex: none;
  }

  .tree-picker__list {
    flex: 1 1 auto;
    min-height: var(--ui-layout-160, 160px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .tree-picker__row {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    min-height: var(--ui-control-36, 36px);
    margin-block: var(--ui-space-2, 2px);
    padding-inline-start: calc(var(--ui-space-6, 6px) + var(--tree-picker-depth, 0) * var(--ui-space-18, 18px));
    border: 1px solid transparent;
    border-radius: 9px;
    color: var(--text-color);

    &:hover:not(.is-disabled, .is-selected) {
      background: var(--surface-card-hover-bg);
    }

    &.is-selected {
      border-color: var(--tree-picker-text);
      color: var(--tree-picker-text);
      background: var(--tree-picker-selected);
      font-weight: 600;
    }

    /* 多选靠复选框表达选中，只保留浅底色。 */
    .is-multiple &.is-selected {
      border-color: transparent;
      color: var(--text-color);
      font-weight: 500;
    }

    &.is-disabled {
      color: var(--desc-color);

      .tree-picker__icon {
        opacity: 0.45;
      }
    }
  }

  .tree-picker__toggle {
    box-sizing: border-box;
    flex: none;
    width: var(--ui-control-24, 24px);
    min-width: 0;
    height: var(--ui-control-28, 28px);
    color: var(--desc-color);

    .is-collapsed {
      transform: rotate(-90deg);
    }
  }

  .tree-picker__target.tree-picker__target {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    align-self: stretch;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    height: auto;
    min-height: inherit;
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px) var(--ui-space-4, 4px) var(--ui-space-4, 4px);
    border: 0;
    color: inherit;
    background: transparent;
    font-size: var(--ui-font-14, 14px);
    font-weight: inherit;
    text-align: start;
    opacity: 1;

    /* BCheckbox 把内容包在标签里，展开成与按钮同一套布局。 */
    :deep(.b-checkbox__label) {
      display: flex;
      flex: 1 1 0;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      min-width: 0;
      color: inherit;
    }
  }

  .tree-picker__icon,
  .tree-picker__note,
  .tree-picker__check {
    flex: none;
  }

  .tree-picker__copy {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-width: 0;
    line-height: 1.4;
  }

  .tree-picker__label,
  .tree-picker__copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-picker__copy small,
  .tree-picker__note {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
    line-height: 1.4;
  }

  .tree-picker__label mark {
    color: var(--tree-picker-text);
    background: none;
    font-weight: 600;
  }

  .tree-picker__state {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-160, 160px);
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    text-align: center;
    overflow-wrap: anywhere;

    p {
      margin: 0;
    }
  }

  @media (max-width: 767px) {
    .tree-picker__row {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      min-height: var(--mobile-touch-size, 44px);
      /* ui-density-fixed: 只在手机宽度生效，手机不使用界面密度。 */
      padding-inline-start: calc(var(--tree-picker-depth, 0) * 18px);
    }

    .tree-picker__toggle {
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      width: var(--mobile-touch-size, 44px);
      /* ui-density-fixed: 手机触控区域不随界面密度变小。 */
      height: var(--mobile-touch-size, 44px);
    }
  }
</style>
