<template>
  <p v-if="!items.length" class="restore-compare__empty">{{ t('dataRestore.empty.changed') }}</p>
  <template v-else>
    <header v-if="selectable" class="restore-compare__all">
      <span v-if="!mobile">{{ progress }}</span>
      <BRadio
        variant="segment"
        :block="mobile"
        :value="all"
        :options="[
          { value: 'now', label: t('dataRestore.allNow') },
          { value: 'backup', label: t('dataRestore.allBackup') },
        ]"
        :aria-label="t('dataRestore.allLabel')"
        @update:value="emit('choose', allKeys, $event === 'backup')"
      />
    </header>
    <BVirtualList
      class="restore-compare"
      :items="items"
      item-key="key"
      dynamic-height
      :item-height="mobile ? 268 : 178"
      :gap="14"
      :overscan="4"
    >
      <template #default="{ item }">
        <section class="restore-compare__card" :role="selectable ? 'radiogroup' : undefined" :aria-label="item.title">
          <h4
            ><DataRestoreIcon :item="item" /><span :title="item.title">{{ item.title || t('note.untitled') }}</span></h4
          >
          <div class="restore-compare__sides">
            <component
              :is="selectable ? BButton : 'div'"
              v-for="side in SIDES"
              :key="side"
              class="restore-compare__side"
              :class="{ 'is-on': isOn(item, side), 'is-dim': !selectable && side === 'now' }"
              v-bind="selectable ? { role: 'radio', type: 'text', 'aria-checked': isOn(item, side) } : {}"
              @click="selectable && emit('choose', [item.key], side === 'backup')"
            >
              <span class="restore-compare__head">
                <b>{{ t(`dataRestore.${side}`) }}</b>
                <small>{{ time(item, side) }}</small>
                <span v-if="isOn(item, side)" class="restore-compare__check"
                  ><SvgIcon :src="icon.pwa.check" size="12" aria-hidden="true"
                /></span>
              </span>
              <span v-for="line in item[side]" :key="line.field" class="restore-compare__line">
                <i v-if="!(line.field === 'content' && item.kind === 'notes')">{{
                  t(`dataRestore.field.${line.field}`)
                }}</i>
                <template v-if="hint(item, line)">{{ hint(item, line) }}</template>
                <template v-for="(part, index) in line.parts" v-else :key="index"
                  ><mark v-if="part.changed">{{ show(item, line.field, part.text) }}</mark
                  ><template v-else>{{ show(item, line.field, part.text) }}</template></template
                >
              </span>
            </component>
          </div>
        </section>
      </template>
    </BVirtualList>
  </template>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { normalizeNoteType } from '@lightnote/shared';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatFileSize } from '@/constants/cloudFileCategory';
  import type { ChangedItem, RestoreField, RestoreLine } from '@/utils/dataRestore/plan';
  import DataRestoreIcon from './DataRestoreIcon.vue';
  import { useRestoreText } from './useRestoreText';

  /** 两边都有但内容不同的资料：并排看差异，选一份留下。 */
  const props = defineProps<{
    items: ChangedItem[];
    /** 选了用备份内容的项目。 */
    replaced: ReadonlySet<string>;
    mobile: boolean;
    selectable: boolean;
  }>();
  const emit = defineEmits<{ choose: [keys: string[], backup: boolean] }>();
  const SIDES = ['now', 'backup'] as const;
  type Side = (typeof SIDES)[number];
  const { t } = useI18n();
  const { formatDay } = useRestoreText();

  const allKeys = computed(() => props.items.map((item) => item.key));
  const count = computed(() => allKeys.value.filter((key) => props.replaced.has(key)).length);
  // 逐项选过以后两边都不算选中，改为说明各用了几项。
  const all = computed(() => (!count.value ? 'now' : count.value === props.items.length ? 'backup' : ''));
  const progress = computed(() =>
    all.value
      ? t('dataRestore.chooseEach')
      : t('dataRestore.chosen', { now: props.items.length - count.value, backup: count.value }),
  );
  const isOn = (item: ChangedItem, side: Side) =>
    (side === 'backup') === (!props.selectable || props.replaced.has(item.key));
  function time(item: ChangedItem, side: Side) {
    const date = formatDay(side === 'now' ? item.nowTime : item.backupTime);
    return date ? t('dataRestore.editedAt', { date }) : '';
  }
  function show(item: ChangedItem, field: RestoreField, value: string) {
    if (field === 'top') return t(value ? 'dataRestore.yes' : 'dataRestore.no');
    if (field === 'content' && item.kind === 'files') return formatFileSize(Number(value));
    if (field === 'format') return t(`dataRestore.format.${normalizeNoteType(value)}`);
    if (value) return value;
    return t(field === 'place' ? 'dataRestore.topLevel' : 'dataRestore.none');
  }
  /** 看不出差别的内容用一句话说明，不显示两段一样的文字。 */
  function hint(item: ChangedItem, line: RestoreLine) {
    if (line.field !== 'content') return line.parts.length ? '' : t('dataRestore.none');
    const texts = SIDES.map((side) => item[side].find((entry) => entry.field === 'content')!.parts);
    const [now, backup] = texts.map((parts) => parts.map((part) => part.text).join(''));
    if (now === backup) {
      if (item.kind === 'files') return t('dataRestore.sameSize', { size: formatFileSize(Number(now)) });
      return t(now ? 'dataRestore.sameText' : 'dataRestore.drawingChanged');
    }
    return line.parts.length ? '' : t('dataRestore.noText');
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .restore-compare__empty {
    margin: 0;
    padding: .ui-space(48px) [] .ui-space(24px) [];
    color: var(--desc-color);
    font-size: .ui-font(14px) [];
    text-align: center;
  }
  .restore-compare__all {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    padding: 0 .ui-space(24px) [] .ui-space(10px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  // 右侧底色和分段按钮的底槽相同，加一圈细边才看得出是一组。
  .restore-compare__all :deep(.b-radio-options.is-segment) {
    box-shadow: inset 0 0 0 1px var(--surface-border-color);
  }
  .restore-compare {
    flex: 1;
    min-height: 0;
    padding: 0 .ui-space(24px) [] .ui-space(24px) [];
  }
  .restore-compare__card {
    padding: .ui-space(14px) [] .ui-space(16px) [] .ui-space(16px) [];
    border-radius: 14px;
    background: var(--workspace-content);
  }
  h4 {
    display: flex;
    align-items: center;
    gap: .ui-space(9px) [];
    margin: 0 0 .ui-space(11px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  h4 > :last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .restore-compare__sides {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(12px) [];
  }
  .restore-compare__side,
  .restore-compare__side.b_btn {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: .ui-space(4px) [];
    width: 100%;
    min-width: 0;
    height: auto;
    box-sizing: border-box;
    padding: .ui-space(11px) [] .ui-space(13px) [] .ui-space(13px) [];
    border: 1.5px solid var(--surface-border-color);
    border-radius: 11px;
    background: transparent;
    color: var(--text-color);
    font-weight: 400;
    text-align: start;
    white-space: normal;
  }
  .restore-compare__side.is-on,
  .restore-compare__side.b_btn.is-on,
  .restore-compare__side.b_btn.is-on:hover {
    color: var(--text-color);
    border-color: var(--primary-color);
    background: var(--workspace-purple-selected);
  }
  .restore-compare__side.is-dim {
    opacity: 0.66;
  }
  @media (hover: hover) {
    .restore-compare__side.b_btn:not(.is-on):hover {
      border-color: var(--bl-input-hover-border-color);
      background: transparent;
      color: var(--text-color);
    }
  }
  .restore-compare__head {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    min-height: .ui-layout(20px) [];
    font-size: .ui-font(13px) [];
  }
  .restore-compare__head b {
    font-weight: 600;
  }
  .is-on .restore-compare__head b {
    color: var(--workspace-purple-text);
  }
  small {
    flex: 1;
    color: var(--desc-color);
    font-size: .ui-font(12.5px) [];
  }
  .restore-compare__check {
    display: grid;
    flex: none;
    place-items: center;
    width: .ui-layout(18px) [];
    height: .ui-layout(18px) [];
    border-radius: 50%;
    background: var(--button-primary-bg);
    color: #fff;
  }
  .restore-compare__line {
    display: block;
    font-size: .ui-font(13.5px) [];
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  i {
    margin-inline-end: .ui-space(8px) [];
    color: var(--desc-color);
    font-style: normal;
  }
  mark {
    /* ui-density-fixed: 高亮贴着文字 */
    padding: 1px 2px;
    border-radius: 3px;
    background: var(--chip-pending-bg);
    box-shadow: 0 0 0 1px var(--chip-pending-border);
    color: inherit;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }
  @media (max-width: 767px) {
    .restore-compare__all {
      padding: .ui-space(12px) [] .ui-space(16px) [];
    }
    .restore-compare__all :deep(.b-radio-options) {
      width: 100%;
    }
    .restore-compare {
      padding: 0 .ui-space(16px) [] .ui-space(16px) [];
    }
    .restore-compare__card {
      padding: .ui-space(14px) [] .ui-space(12px) [] .ui-space(12px) [];
    }
    .restore-compare__sides {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(9px) [];
    }
  }
</style>
