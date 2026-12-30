<template>
  <div
    class="tag-editor-form"
    @pointerdown.capture="holdDescription"
    :class="{ folded, mobile, finding: mobile && finding }"
  >
    <div class="tag-editor-base">
      <TagIconPicker ref="iconPicker" v-model:value="tag.iconUrl" compact :tag-name="tag.name" :disabled="busy" />
      <div class="fields">
        <small v-if="tag.parentName" class="parent-name">{{ tag.parentName }}</small>
        <label class="tag-name">
          <span class="name-measure" aria-hidden="true">{{ tag.name || t('tagManage.tagNameRequired') }}</span>
          <span class="visually-hidden">{{ t('tagManage.tagName') }}</span>
          <BInput
            ref="nameInput"
            v-model:value="tag.name"
            :disabled="busy"
            :maxlength="255"
            :aria-invalid="touched && !tag.name.trim()"
            :placeholder="t('tagManage.tagNameRequired')"
            @focusout="touched = true"
          />
          <SvgIcon :src="icon.card_edit" size="14" />
        </label>
        <label class="description" :class="{ expanded: expandedDesc }">
          <span class="visually-hidden">{{ t('tagManage.tagDescription') }}</span>
          <BInput
            v-model:value="tag.description"
            type="textarea"
            :rows="1"
            :disabled="busy"
            :maxlength="500"
            :placeholder="t('tagManage.desc')"
            @focus="editingDesc = true"
            @focusout="editingDesc = false"
          />
          <small v-if="expandedDesc">{{ tag.description?.length || 0 }} / 500</small>
        </label>
      </div>
    </div>
    <BButton v-if="creating" class="fold" :aria-expanded="!folded" @click="folded = !folded">
      <SvgIcon :src="icon.resource.tag" size="16" />{{ t('tagManage.associate') }}
      <span>{{
        editor.totalSelectedCount
          ? t('tagManage.batchSelected', { count: editor.totalSelectedCount })
          : t('tagManage.optional')
      }}</span>
      <SvgIcon class="arrow" :src="icon.arrow_right" size="14" />
    </BButton>
    <template v-if="!folded">
      <div class="editor-tools">
        <div class="segments" role="group" :aria-label="t('tagManage.associate')">
          <BButton
            v-for="s in editor.sections"
            :key="s.type"
            :aria-pressed="editor.slot === s.type"
            :aria-label="s.hint"
            :title="s.hint"
            @click="
              editor.active = s.type;
              editor.only = false;
            "
          >
            {{ s.label
            }}<span class="count"
              ><b :style="{ minWidth: digits(s.total) }">{{ s.count }}</b
              >/{{ s.total }}</span
            >
          </BButton>
        </div>
        <div class="search-controls">
          <BCheckbox v-model="editor.only">{{ t('tagManage.onlySelected') }}</BCheckbox>
          <BInput
            v-model:value="editor.query"
            class="search"
            clearable
            :maxlength="255"
            :placeholder="t('tagManage.searchKind', { type: editor.only ? t('tagManage.selection') : current.label })"
            @focus="finding = mobile"
            @enter="finish"
            @keydown.esc="escapeSearch"
          >
            <template #prefix><SvgIcon :src="icon.navigation.phone_search" size="15" /></template>
          </BInput>
          <BButton v-if="mobile && finding" type="text" class="finish" @click="finish">{{
            t('tagManage.done')
          }}</BButton>
        </div>
      </div>
      <div v-if="isTodo" class="task-filters">
        <BButton
          v-for="state in filters"
          :key="state"
          :aria-pressed="state === todos.filter"
          @click="todos.filter = state"
        >
          {{ statusLabel(state) }} <small>{{ todos.stats[state] }}</small>
        </BButton>
        <small v-if="!mobile">{{ t('tagManage.taskHint') }}</small>
      </div>
      <div ref="list" class="choice-list" :aria-busy="isTodo && todos.busy" @scroll.passive="loadMore">
        <div v-for="group in visibleGroups" :key="group.type" class="choice-group" :class="{ reviewing: editor.only }">
          <h3 v-if="editor.only"
            ><SvgIcon :src="groupIcons[group.type]" size="15" />{{ group.label }} {{ group.items.length }}</h3
          >
          <div class="choices">
            <TagEditorRow
              v-for="item in group.shown"
              :key="item.rawId"
              :item="item"
              :checked="editor.selected[item.type].has(item.rawId)"
              :locked="editor.locked(item)"
              :disabled="busy"
              @change="toggle(item, $event)"
            />
          </div>
        </div>
        <BLoading v-if="isTodo && todos.busy" loading inline />
        <p v-else-if="isTodo && todos.failed" role="alert" class="blank">
          {{ t('todoWorkspace.loadFailed') }} <BButton @click="todos.fetchPage">{{ t('common.retry') }}</BButton>
        </p>
        <div v-else-if="!visibleGroups.length" class="blank" role="status">
          <SvgIcon :src="editor.only ? icon.resource.tag : icon.navigation.phone_search" size="26" />
          <strong>{{ emptyText }}</strong>
          <BButton v-if="otherTasks" type="text" @click="todos.filter = otherState">
            {{ t('tagManage.switchStatus', { state: statusLabel(otherState), count: todos.stats[otherState] }) }}
          </BButton>
          <BButton v-else-if="editor.query" type="text" @click="editor.query = ''">{{
            t('tagManage.resetSearch')
          }}</BButton>
          <BButton v-else-if="editor.only" type="text" @click="editor.only = false">{{ t('tagManage.pick') }}</BButton>
        </div>
      </div>
      <div v-if="undoItem" class="undo" role="status">
        <span>{{ t('tagManage.unlinked', { name: undoItem.name }) }}</span>
        <BButton type="text" :disabled="busy" @click="toggle(undoItem, true)">{{ t('common.undo') }}</BButton>
      </div>
    </template>
    <div v-if="editor.saveError" role="alert" class="invalid error">{{ editor.saveError }}</div>
    <footer class="tag-editor-footer">
      <div v-if="!folded" class="summary" aria-live="polite">
        <BButton class="review" :aria-pressed="editor.only" @click="editor.only = !editor.only">
          <template v-if="editor.only"
            ><SvgIcon class="back" :src="icon.arrow_right" size="13" />{{
              t('tagManage.goBack', { type: current.label })
            }}</template
          >
          <template v-else
            >{{ t('tagManage.review') }}<b>{{ editor.totalSelectedCount }}</b
            ><SvgIcon :src="icon.arrow_right" size="13"
          /></template>
        </BButton>
        <small v-if="delta">{{ delta }}</small>
      </div>
      <div class="actions">
        <BButton :disabled="busy" @click="editor.requestCancel">{{ t('common.cancel') }}</BButton>
        <BButton
          type="primary"
          :loading="editor.saving"
          :disabled="busy || !editor.isDirty || !tag.name.trim()"
          @click="editor.submit"
          >{{ t(creating ? 'tagManage.createAction' : 'common.save') }}</BButton
        >
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount, onMounted, nextTick, toRef } from 'vue';
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import type { TagEditor, TagResourceItem } from '@/composables/useTagEditor';
  import type { TodoFilter } from '@/composables/useTagEditorTodos';
  import TagEditorRow from './TagEditorRow.vue';
  import TagIconPicker from './TagIconPicker.vue';

  const props = defineProps<{ editor: TagEditor }>();
  const folded = defineModel<boolean>('folded', { required: true });
  const { editor } = props;
  const tag = toRef(editor, 'tag');
  const todos = editor.todos;
  const { t } = useI18n();
  const mobile = useMobileLayout();
  const creating = computed(() => editor.handleType === 'add');
  const iconPicker = ref<InstanceType<typeof TagIconPicker>>();
  defineExpose({ dismissIconPicker: () => iconPicker.value?.dismiss() });
  const nameInput = ref<InstanceType<typeof BInput>>();
  const list = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(list);
  const editingDesc = ref(false),
    touched = ref(false),
    finding = ref(false);
  // 点击下方按钮时，textarea 会在 pointerdown 和 click 之间失焦。先保持高度，避免目标移走。
  const holding = ref(false);
  const expandedDesc = computed(() => folded.value || editingDesc.value || holding.value);
  function holdDescription(event: PointerEvent) {
    if (!editingDesc.value || folded.value) return;
    // 图标始终靠上。让说明先收起，下拉面板直接按收起后的高度定位。
    if (event.target instanceof Element && event.target.closest('.tag-icon-picker')) return;
    holding.value = true;
    window.addEventListener('pointerup', releaseDescription);
    window.addEventListener('pointercancel', releaseDescription);
  }
  function releaseDescription() {
    window.removeEventListener('pointerup', releaseDescription);
    window.removeEventListener('pointercancel', releaseDescription);
    requestAnimationFrame(() => {
      holding.value = false;
    });
  }
  onBeforeUnmount(() => {
    if (holding.value) releaseDescription();
  });
  const busy = computed(() => editor.saving || editor.deleting);
  const current = computed(() => editor.sections.find((s) => s.type === editor.active)!);
  const groupIcons = {
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    file: icon.resource.cloud,
    todo: icon.todoWorkspace.checkSquare,
  };
  const filters: TodoFilter[] = ['pending', 'completed', 'all'];
  const isTodo = computed(() => editor.slot === 'todo');
  const statusLabel = (state: TodoFilter) =>
    t(state === 'pending' ? 'inbox.todoPending' : state === 'completed' ? 'inbox.todoCompleted' : 'tagManage.all');
  const otherState = computed(() => (todos.filter === 'pending' ? 'completed' : 'pending'));
  const otherTasks = computed(() => isTodo.value && todos.filter !== 'all' && todos.stats[otherState.value] > 0);
  const emptyText = computed(() => {
    if (editor.only && !editor.totalSelectedCount) return t('tagManage.noSelected');
    if (editor.query) return t('tagManage.noMatch');
    return otherTasks.value
      ? t('tagManage.noTask', { state: statusLabel(todos.filter) })
      : t('tagManage.listEmptyText');
  });
  const digits = (value: number) => String(value).length + 'ch';
  const delta = computed(() =>
    [
      editor.only ? t('tagManage.batchSelected', { count: editor.totalSelectedCount }) : '',
      !creating.value && editor.added ? t('tagManage.added', { count: editor.added }) : '',
      !creating.value && editor.removed ? t('tagManage.removed', { count: editor.removed }) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );

  const limit = ref(40);
  const positions = new Map<string, { top: number; limit: number }>();
  const viewKey = computed(() => editor.slot + (isTodo.value ? todos.filter : ''));
  const visibleGroups = computed(() =>
    editor.groups.map((group) => ({ ...group, shown: group.items.slice(0, limit.value) })),
  );
  watch([viewKey, () => editor.query], ([key], [previous]) => {
    if (key === previous) {
      for (const k of positions.keys()) if (k.startsWith(editor.slot)) positions.delete(k);
      limit.value = 40;
      if (list.value) list.value.scrollTop = 0;
      return;
    }
    positions.set(previous, { top: list.value?.scrollTop || 0, limit: limit.value });
    limit.value = positions.get(key)?.limit || 40;
    void nextTick(() => {
      if (list.value) list.value.scrollTop = positions.get(key)?.top || 0;
    });
  });
  function loadMore() {
    const el = list.value;
    if (!el || el.scrollHeight - el.clientHeight - el.scrollTop > el.clientHeight * 0.6) return;
    if (editor.groups.some((g) => g.items.length > limit.value)) limit.value += 40;
    else if (isTodo.value && todos.more && !todos.busy && !todos.failed) void todos.fetchPage();
  }
  function finish() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    finding.value = false;
  }
  function escapeSearch(event: KeyboardEvent) {
    if (!editor.query && !finding.value) return;
    event.preventDefault();
    event.stopPropagation();
    if (editor.query) editor.query = '';
    else finish();
  }
  const undoItem = ref<TagResourceItem>();
  let undoTimer: ReturnType<typeof setTimeout>;
  function toggle(item: TagResourceItem, checked: boolean) {
    editor.toggleResource(item, checked);
    if (!checked) {
      clearTimeout(undoTimer);
      undoItem.value = item;
      undoTimer = setTimeout(() => (undoItem.value = undefined), 6000);
    } else if (undoItem.value?.type === item.type && undoItem.value.rawId === item.rawId) undoItem.value = undefined;
  }
  onBeforeUnmount(() => clearTimeout(undoTimer));
  onMounted(() => {
    if (creating.value && !mobile.value) nameInput.value?.focus();
  });
</script>

<style scoped lang="less">
  .tag-editor-form {
    --pad: var(--ui-space-24, 24px);
    --soft: var(--surface-panel-bg);
    --purple: var(--workspace-purple-text, var(--primary-color));
    display: flex;
    flex-direction: column;
    position: relative;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    line-height: 1.5;
    &.folded:not(.mobile) {
      height: auto;
    }
  }
  .visually-hidden {
    position: absolute;
    width: var(--ui-space-1, 1px);
    height: var(--ui-space-1, 1px);
    overflow: hidden;
    clip-path: inset(50%);
  }
  .tag-editor-base,
  .editor-tools,
  .segments,
  .actions,
  .summary,
  .task-filters,
  .tag-editor-footer,
  .search-controls,
  .review,
  .choice-group h3,
  .undo,
  .tag-name,
  .description {
    display: flex;
    align-items: center;
  }
  .tag-editor-base,
  .editor-tools,
  .task-filters,
  .choice-list,
  .fold {
    margin-inline: var(--pad);
  }
  .tag-editor-base {
    gap: var(--ui-space-8, 8px);
    align-items: flex-start;
    flex: none;
    padding: var(--ui-space-5, 5px) 0 var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--surface-border-color);
  }
  .fields {
    flex: 1;
    min-width: 0;
  }
  .parent-name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--desc-color);
    padding-left: var(--ui-space-13, 13px);
  }
  .tag-editor-base :deep(.tag-icon-picker) {
    flex: none;
    align-self: stretch;
  }
  .tag-name {
    display: grid;
    grid-template-columns: minmax(0, max-content) auto;
    justify-content: start;
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
  }
  .tag-name .input-container,
  .name-measure {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .name-measure {
    visibility: hidden;
    white-space: pre;
    overflow: hidden;
    font-size: var(--ui-font-19, 19px);
    font-weight: 650;
    padding-inline: var(--ui-space-14, 14px);
  }
  .tag-name .input-container {
    width: 100%;
    contain: inline-size;
  }
  .tag-editor-base :deep(.b-input),
  .tag-editor-base :deep(.b-textarea) {
    display: block;
    border-color: transparent;
    background: transparent;
    line-height: 1.5;
    &:hover {
      background: var(--soft);
    }
  }
  .tag-editor-base :deep(.b-input) {
    font-size: var(--ui-font-19, 19px);
    font-weight: 650;
    height: var(--ui-control-34, 34px);
  }
  .tag-editor-base :deep(.b-input[aria-invalid='true']) {
    border-color: var(--danger-color);
  }
  .description {
    margin-block-start: var(--ui-space-8, 8px);
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    align-items: flex-end;
  }
  .description :deep(.b-textarea) {
    height: var(--ui-control-28, 28px);
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
    resize: none;
  }
  .description .input-container {
    min-width: 0;
    flex: 1;
  }
  .description.expanded :deep(.b-textarea) {
    height: var(--ui-layout-72, 72px);
    color: var(--text-color);
    white-space: pre-wrap;
    word-break: normal;
    overflow: auto;
    border-color: var(--surface-border-color);
  }
  .description small {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .tag-editor-form .fold {
    width: auto;
    gap: var(--ui-space-7, 7px);
    min-height: var(--ui-control-38, 38px);
    flex: none;
    margin-block: var(--ui-space-5, 5px);
  }
  .fold span {
    margin-left: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .fold .arrow {
    transform: rotate(-90deg);
  }
  .folded .arrow {
    transform: rotate(90deg);
  }
  .tag-editor-form.folded .tag-editor-base {
    border: 0;
  }
  .folded .tag-editor-footer {
    margin-top: var(--ui-space-14, 14px);
  }
  .editor-tools {
    justify-content: space-between;
    min-height: var(--ui-layout-66, 66px);
    flex: none;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
    padding-block: var(--ui-space-10, 10px);
    box-sizing: border-box;
  }
  .segments {
    gap: var(--ui-space-4, 4px);
    background: var(--soft);
    padding: var(--ui-space-3, 3px);
    border-radius: 0.8em;
    max-width: 100%;
    overflow-x: auto;
    box-sizing: border-box;
    scrollbar-width: none;
  }
  .segments .b_btn,
  .task-filters .b_btn {
    flex: none;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    padding: 0 var(--ui-space-11, 11px);
    border-radius: 0.56em;
    background: transparent;
    color: var(--desc-color);
    height: var(--ui-control-32, 32px);
    font-weight: 550;
    &:hover {
      color: var(--purple);
      background: var(--hover-background);
    }
    &:focus-visible {
      outline-offset: -2px;
    }
  }
  .segments .b_btn[aria-pressed='true'] {
    background: var(--card-background);
    color: var(--purple);
    box-shadow:
      0 0 0 1px var(--surface-border-color),
      0 2px 5px var(--surface-border-color);
  }
  .count {
    font-size: var(--ui-font-11, 11px);
    font-weight: 450;
    font-variant-numeric: tabular-nums;
  }
  .count b {
    display: inline-block;
    font-weight: 550;
    text-align: right;
  }
  .search-controls {
    gap: var(--ui-space-11, 11px);
    flex: 0 1 var(--ui-layout-300, 300px);
    min-width: 0;
  }
  .search-controls .b-checkbox {
    white-space: nowrap;
    flex: none;
  }
  .search-controls :deep(.b-checkbox__label) {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .search-controls .is-checked :deep(.b-checkbox__label) {
    color: var(--purple);
  }
  .search {
    flex: 1;
    min-width: var(--ui-layout-100, 100px);
  }
  .search :deep(.b-input) {
    height: var(--ui-control-36, 36px);
    font-size: var(--ui-font-13, 13px);
    background: var(--soft);
    border-color: transparent;
  }
  .search :deep(.prefix-icon) {
    color: var(--desc-color);
  }
  .task-filters {
    flex: none;
    gap: var(--ui-space-4, 4px);
    padding-bottom: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }
  .task-filters > small {
    margin-left: auto;
    color: var(--desc-color);
  }
  .task-filters .b_btn[aria-pressed='true'] {
    color: var(--purple);
    background: var(--surface-card-hover-bg);
    box-shadow: inset 0 0 0 1px var(--navigation-pill-active-border);
  }
  .choice-list {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-2, 2px) 0 var(--ui-space-7, 7px);
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-4, 4px) var(--ui-space-28, 28px);
    position: relative;
  }
  .choice-group:not(.reviewing) .choices::before {
    content: '';
    position: absolute;
    left: 50%;
    inset-block: var(--ui-space-7, 7px);
    width: var(--ui-space-1, 1px);
    background: var(--surface-border-color);
  }
  .choice-group.reviewing {
    display: grid;
    grid-template-columns: var(--ui-layout-100, 100px) minmax(0, 1fr);
    margin-bottom: var(--ui-space-8, 8px);
  }
  .choice-group h3 {
    font-size: var(--ui-font-13, 13px);
    font-weight: 550;
    color: var(--desc-color);
    align-self: start;
    margin: var(--ui-space-14, 14px) 0;
    gap: var(--ui-space-6, 6px);
  }
  .reviewing .choices,
  .mobile .choices {
    grid-template-columns: minmax(0, 1fr);
  }
  .tag-editor-footer {
    justify-content: space-between;
    padding: var(--ui-space-13, 13px) var(--pad);
    border-top: 1px solid var(--surface-border-color);
    gap: var(--ui-space-11, 11px);
    flex: none;
  }
  .actions {
    gap: var(--ui-space-10, 10px);
    margin-left: auto;
  }
  .actions .b_btn {
    min-width: var(--ui-layout-84, 84px);
    height: var(--ui-control-36, 36px);
    border-radius: 0.65em;
    font-weight: 550;
  }
  .summary {
    gap: var(--ui-space-14, 14px);
    flex-wrap: wrap;
    min-width: 0;
  }
  .summary small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .summary .review {
    gap: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-11, 11px);
    font-size: var(--ui-font-13, 13px);
    height: var(--ui-control-36, 36px);
    border-radius: 0.66em;
    color: var(--purple);
    background: var(--surface-card-hover-bg);
    border: 1px solid var(--surface-border-color);
  }
  .summary .review:hover {
    background: var(--navigation-pill-active-bg);
  }
  .review b {
    display: grid;
    place-items: center;
    min-width: var(--ui-layout-22, 22px);
    line-height: var(--ui-layout-22, 22px);
    padding: 0 var(--ui-space-3, 3px);
    border-radius: 1em;
    background: var(--button-primary-bg);
    color: white;
    font-size: var(--ui-font-13, 13px);
  }
  .back {
    transform: rotate(180deg);
  }
  .invalid {
    color: var(--danger-color);
  }
  .error {
    margin: var(--ui-space-6, 6px) var(--pad);
  }
  .blank {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    flex-direction: column;
    min-height: 100%;
    color: var(--desc-color);
  }
  .blank strong {
    font-weight: 500;
  }
  .undo {
    position: absolute;
    bottom: var(--ui-layout-76, 76px);
    left: 50%;
    transform: translateX(-50%);
    gap: var(--ui-space-10, 10px);
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    box-shadow: var(--surface-raised-shadow);
    padding: var(--ui-space-5, 5px) var(--ui-space-14, 14px);
    border-radius: 0.72em;
    width: max-content;
    max-width: 85%;
    z-index: 1;
  }
  .undo span {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .undo .b_btn,
  .finish.b_btn {
    padding: 0;
    flex: none;
  }
  .mobile {
    --pad: var(--ui-space-15, 15px);
    .tag-editor-base {
      padding: var(--ui-space-7, 7px) 0 var(--ui-space-11, 11px);
      gap: var(--ui-space-5, 5px);
    }
    .editor-tools {
      flex-direction: column;
      align-items: stretch;
      padding: var(--ui-space-11, 11px) 0 var(--ui-space-8, 8px);
      gap: var(--ui-space-8, 8px);
    }
    .segments {
      gap: var(--ui-space-1, 1px);
    }
    .segments .b_btn {
      flex: auto;
      padding: 0 var(--ui-space-3, 3px);
      gap: var(--ui-space-4, 4px);
      min-width: max-content;
    }
    .search-controls {
      flex: auto;
      gap: var(--ui-space-7, 7px);
    }
    .search {
      order: -1;
    }
    .search :deep(.b-input:focus),
    .description.expanded :deep(.b-textarea) {
      font-size: var(--ui-font-16, 16px);
    }
    .description.expanded :deep(.b-textarea) {
      height: var(--ui-layout-88, 88px);
    }
    .task-filters .b_btn {
      padding-inline: var(--ui-space-6, 6px);
    }
    .choice-group .choices::before {
      display: none;
    }
    .choice-group.reviewing {
      display: block;
    }
    .choice-group h3 {
      margin: var(--ui-space-9, 9px) 0;
    }
    .summary {
      gap: var(--ui-space-4, 4px);
      flex-direction: column;
      align-items: flex-start;
    }
    .summary small {
      font-size: var(--ui-font-11, 11px);
    }
    .summary .review {
      padding-inline: var(--ui-space-6, 6px);
      gap: var(--ui-space-4, 4px);
      max-width: 100%;
    }
    .actions {
      gap: var(--ui-space-7, 7px);
    }
    .actions .b_btn {
      min-width: var(--ui-layout-64, 64px);
      padding-inline: var(--ui-space-10, 10px);
      min-height: var(--ui-control-44, 44px);
    }
    .tag-editor-footer {
      padding-block: var(--ui-space-10, 10px) max(var(--ui-space-10, 10px), env(safe-area-inset-bottom));
      gap: var(--ui-space-7, 7px);
      margin-top: auto;
    }
    .undo {
      bottom: var(--ui-layout-90, 90px);
    }
    &.finding .tag-editor-base,
    &.finding .fold {
      display: none;
    }
  }
  @media (max-height: 500px) {
    .tag-editor-form {
      overflow: auto;
    }
    .tag-editor-form .choice-list {
      min-height: var(--ui-layout-140, 140px);
    }
    .tag-editor-footer {
      position: sticky;
      bottom: 0;
      background: var(--card-background);
    }
  }
</style>
