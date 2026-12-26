<template>
  <section class="note-import-list">
    <header v-if="mode === 'review'" class="note-import-list__top">
      <BCheckbox
        controlled
        :checked="total > 0 && selected === total"
        :indeterminate="selected > 0 && selected < total"
        :disabled="!total"
        :aria-label="t('noteTransfer.selectAll')"
        @change="emit('toggleAll')"
      />
      <strong>{{ t('noteTransfer.selected', { count: selected }) }}</strong>
      <BChip
        v-if="attention"
        class="note-import-list__filter"
        tone="pending"
        interactive
        :selected="onlyAttention"
        :aria-pressed="onlyAttention"
        @click="onlyAttention = !onlyAttention"
      >
        {{ t('noteTransfer.needsLook', { count: attention }) }}
      </BChip>
    </header>
    <header v-else class="note-import-list__top">
      <strong>{{ t('noteTransfer.importedNotes') }}</strong>
    </header>
    <BVirtualList
      ref="listRef"
      class="note-import-list__rows"
      :items="rows"
      dynamic-height
      :item-height="mobile ? 48 : 38"
      :gap="2"
      :overscan="10"
      :retained-keys="activeId ? [activeId] : []"
    >
      <template #default="{ item: row }">
        <p v-if="row.kind === 'heading'" class="note-import-list__heading">{{ row.title }}</p>
        <div
          v-else
          class="note-import-list__row"
          :class="{
            'is-active': !mobile && mode === 'review' && row.id === activeId,
            'is-off': mode === 'review' && row.check === 'off' && (row.kind === 'note' || row.kind === 'folder'),
            'is-folder': row.kind === 'folder',
          }"
          :style="{ '--depth': Math.min(row.depth, 6) }"
        >
          <BCheckbox
            v-if="mode === 'review' && (row.kind === 'note' || row.kind === 'folder')"
            controlled
            :checked="row.check === 'on'"
            :indeterminate="row.check === 'half'"
            :aria-label="
              t(row.kind === 'folder' ? 'noteTransfer.selectFolderNotes' : 'noteTransfer.selectNote', {
                name: row.title,
              })
            "
            @change="emit('toggle', row)"
          />
          <NoteImportMark v-else :mark="mode === 'review' ? 'failed' : marks?.get(row.id) || 'waiting'" />
          <BButton
            v-if="row.expandable"
            type="text"
            icon-only
            class="note-import-list__fold"
            :class="{ 'is-folded': row.folded }"
            :aria-expanded="!row.folded"
            :aria-label="t('noteTransfer.toggleFolder', { name: row.title })"
            @click="emit('fold', row.id)"
          >
            <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
          </BButton>
          <BButton
            type="text"
            class="note-import-list__main"
            :disabled="!canActivate(row)"
            :aria-current="mode === 'review' && row.id === activeId ? 'true' : undefined"
            @click="emit('activate', row)"
          >
            <SvgIcon
              v-if="row.item && row.kind !== 'folder'"
              class="note-import-list__type"
              :class="{ 'is-markdown': row.item.type === 'markdown' }"
              :src="row.item.type === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml"
              size="16"
              aria-hidden="true"
            />
            <span class="note-import-list__text">
              <span class="note-import-list__title">{{ row.title }}</span>
              <small v-if="row.path || row.hint" :class="{ 'is-failed': isFailed(row), 'is-warning': !isFailed(row) }">
                <i v-if="row.path">{{ row.path }}</i
                >{{ row.hint }}
              </small>
            </span>
            <SvgIcon
              v-if="mobile && canActivate(row)"
              class="note-import-list__enter"
              :src="icon.arrow_right"
              size="14"
              aria-hidden="true"
            />
          </BButton>
        </div>
      </template>
    </BVirtualList>
    <label v-if="mode === 'review' && hasFolders" class="note-import-list__keep">
      <span>
        <strong>{{ t('noteTransfer.keepFolders') }}</strong>
        <small>{{ t(keepFolders ? 'noteTransfer.keepFoldersOn' : 'noteTransfer.keepFoldersOff') }}</small>
      </span>
      <BSwitch
        controlled
        :checked="keepFolders"
        :aria-label="t('noteTransfer.keepFolders')"
        @change="emit('keepFolders', $event)"
      />
    </label>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { NoteImportListMode, NoteImportMark as Mark, NoteImportRow } from '@/utils/noteImportPresentation';
  import NoteImportMark from './NoteImportMark.vue';

  const props = withDefaults(
    defineProps<{
      rows: NoteImportRow[];
      mode: NoteImportListMode;
      mobile: boolean;
      activeId?: string;
      selected?: number;
      total?: number;
      attention?: number;
      hasFolders?: boolean;
      keepFolders?: boolean;
      marks?: Map<string, Mark>;
    }>(),
    { activeId: '', selected: 0, total: 0, attention: 0, hasFolders: false, keepFolders: true, marks: undefined },
  );
  const onlyAttention = defineModel<boolean>('onlyAttention', { default: false });
  const emit = defineEmits<{
    toggleAll: [];
    toggle: [row: NoteImportRow];
    fold: [id: string];
    activate: [row: NoteImportRow];
    keepFolders: [value: boolean];
  }>();
  const { t } = useI18n();
  const isFailed = (row: NoteImportRow) =>
    row.kind === 'broken' || row.kind === 'skipped' || row.item?.status === 'failed';
  /** 核对时点开看内容；导完以后点开笔记本身。没有内容可看的行只做说明。 */
  const canActivate = (row: NoteImportRow) =>
    props.mode === 'review' ? row.kind !== 'skipped' : Boolean(row.item?.noteId && row.item.noteAvailable !== false);
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-inline-end: 1px solid var(--surface-divider-color);
  }
  .note-import-list__top {
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(6px) [];
    min-height: .ui-layout(52px) [];
    padding: 0 .ui-space(14px) [] 0 .ui-space(18px) [];
    font-size: .ui-font(14px) [];
  }
  .note-import-list__top strong {
    font-weight: 600;
  }
  .note-import-list__filter {
    margin-inline-start: auto;
    min-height: .ui-control(28px) [];
    padding-inline: .ui-space(10px) [];
    font-size: .ui-font(13px) [];
  }
  .note-import-list__rows {
    flex: 1;
    min-height: 0;
    padding: 0 .ui-space(10px) [] .ui-space(12px) [];
  }
  .note-import-list__heading {
    margin: 0;
    padding: .ui-space(14px) [] .ui-space(12px) [] .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .note-import-list__row {
    display: flex;
    align-items: flex-start;
    min-height: .ui-control(38px) [];
    /* 每深一层缩进一格，太深时不再缩进，避免标题被挤没。 */
    padding-inline-start: calc(.ui-space(8px) [] + var(--depth, 0) * .ui-space(20px) []);
    border-radius: 9px;
  }
  .note-import-list__row > .b-checkbox,
  .note-import-list__row > .note-import-mark {
    flex: none;
    margin-top: .ui-space(7px) [];
  }
  .note-import-list__row > .note-import-mark {
    margin-inline: .ui-space(3px) [];
    margin-top: .ui-space(10px) [];
  }
  .note-import-list__row.is-active {
    background: var(--workspace-purple-selected);
  }
  .note-import-list__row.is-active .note-import-list__title {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .note-import-list__row.is-off .note-import-list__main {
    opacity: 0.55;
  }
  .note-import-list__fold.b_btn {
    flex: none;
    width: .ui-control(24px) [];
    min-width: 0;
    height: .ui-control(38px) [];
    color: var(--desc-color);
  }
  .note-import-list__fold :deep(.btn-icon) {
    transition: transform 0.16s;
  }
  .note-import-list__fold.is-folded :deep(.btn-icon) {
    transform: rotate(-90deg);
  }
  .note-import-list__main.b_btn {
    flex: 1;
    justify-content: flex-start;
    align-items: flex-start;
    gap: .ui-space(8px) [];
    min-width: 0;
    height: auto;
    min-height: .ui-control(38px) [];
    padding: .ui-space(8px) [] .ui-space(10px) [] .ui-space(8px) [] .ui-space(6px) [];
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    font-weight: 400;
    text-align: start;
    white-space: normal;
  }
  /* 只做说明、点不开的行保持正常文字，不显示成禁用按钮。 */
  button.note-import-list__main.b_btn:disabled {
    --button-disabled-fg: var(--text-color);
    cursor: default;
  }
  .is-folder .note-import-list__title {
    font-weight: 600;
  }
  .note-import-list__type {
    flex: none;
    margin-top: .ui-space(3px) [];
    color: var(--workspace-note-stat);
  }
  .note-import-list__type.is-markdown {
    color: var(--note-format-markdown-color);
  }
  .note-import-list__text {
    flex: 1;
    min-width: 0;
  }
  .note-import-list__title {
    display: block;
    overflow: hidden;
    line-height: 1.6;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    display: block;
    overflow: hidden;
    color: var(--desc-color);
    font-size: .ui-font(12.5px) [];
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small i {
    margin-inline-end: .ui-space(8px) [];
    color: var(--desc-color);
    font-style: normal;
  }
  small.is-warning {
    color: var(--warning-color);
  }
  small.is-failed {
    color: var(--danger-color);
    white-space: normal;
  }
  .note-import-list__enter {
    flex: none;
    align-self: center;
    color: var(--desc-color);
    opacity: 0.7;
  }
  .note-import-list__keep {
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(12px) [];
    min-height: .ui-layout(60px) [];
    padding: .ui-space(8px) [] .ui-space(20px) [];
    border-top: 1px solid var(--surface-divider-color);
    font-size: .ui-font(14px) [];
  }
  .note-import-list__keep > span {
    flex: 1;
    min-width: 0;
  }
  .note-import-list__keep strong {
    display: block;
    font-weight: 500;
    line-height: 1.45;
  }
  @media (hover: hover) {
    .note-import-list__row:hover {
      background: var(--workspace-hover);
    }
    .note-import-list__row.is-active:hover {
      background: var(--workspace-purple-selected);
    }
    .note-import-list__main.b_btn:hover {
      background: none;
    }
  }
  @media (max-width: 767px) {
    .note-import-list {
      flex: 1;
      border: 0;
    }
    .note-import-list__top {
      padding-inline-start: .ui-space(10px) [];
    }
    .note-import-list__top > strong:first-child {
      padding-inline-start: .ui-space(10px) [];
    }
    .note-import-list__filter {
      min-height: .ui-control(36px) [];
    }
    .note-import-list__heading {
      padding-inline-start: .ui-space(14px) [];
    }
    .note-import-list__rows {
      padding-inline: .ui-space(6px) [];
    }
    .note-import-list__row {
      min-height: .ui-control(48px) [];
      padding-inline-start: calc(.ui-space(4px) [] + var(--depth, 0) * .ui-space(16px) []);
    }
    .note-import-list__row > .b-checkbox,
    .note-import-list__top > .b-checkbox {
      margin-top: 0;
      padding: .ui-space(14px) [] .ui-space(10px) [];
    }
    .note-import-list__row > .note-import-mark {
      margin-inline: .ui-space(11px) [];
      margin-top: .ui-space(15px) [];
    }
    .note-import-list__fold.b_btn {
      width: .ui-control(32px) [];
      height: .ui-control(48px) [];
    }
    .note-import-list__main.b_btn {
      min-height: .ui-control(48px) [];
      padding-block: .ui-space(12px) [];
    }
  }
</style>
