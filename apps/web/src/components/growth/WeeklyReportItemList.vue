<template>
  <ul class="wr-items">
    <li v-for="item in items" :key="`${item.type}:${item.id}`">
      <BButton
        class="wr-item"
        :class="{ 'has-passages': item.passages?.length }"
        type="text"
        :title="item.title || t('growth.wrUntitled')"
        v-click-log="{ module: '成长', operation: item.type === 'todo' ? '从周报打开待办' : '从周报打开资源' }"
        @click="emit('open', item)"
      >
        <SvgIcon class="wr-item-icon" :class="`is-${item.type}`" :src="ICONS[item.type]" size="16" aria-hidden="true" />
        <span class="wr-item-title">{{ item.title || t('growth.wrUntitled') }}</span>
        <span class="wr-item-day">{{ dayText(item) }}</span>
        <span v-if="item.passages?.length" class="wr-item-passages">
          <span v-for="(passage, index) in item.passages" :key="index">
            <b v-if="passage.heading">{{ passage.heading }}</b>
            <span v-if="passage.excerpt">{{ passage.excerpt }}</span>
          </span>
        </span>
      </BButton>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { WeeklyReportEntry } from '@/utils/weeklyReport';

  defineProps<{ items: WeeklyReportEntry[] }>();
  const emit = defineEmits<{ open: [item: WeeklyReportEntry] }>();
  const { t, locale } = useI18n();

  const ICONS: Record<WeeklyReportEntry['type'], string> = {
    todo: icon.message.success,
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    file: icon.resource.file,
  };

  function dayText({ day, updated }: WeeklyReportEntry) {
    return updated ? t('growth.wrEditedDay', { day: weekdayOf(day) }) : weekdayOf(day);
  }
  function weekdayOf(value: string | null) {
    if (!value) return '';
    return new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' }).format(
      Date.parse(`${value}T00:00:00Z`),
    );
  }
</script>

<style scoped lang="less">
  .wr-items {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .wr-items li + li {
    border-top: 1px solid var(--surface-divider-color);
  }
  .wr-item.b_btn {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    justify-content: stretch;
    gap: var(--ui-space-10, 10px);
    width: 100%;
    height: auto;
    min-height: var(--ui-control-35, 35px);
    padding: 0;
    border-radius: 6px;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
    line-height: 1.4;
    text-align: left;
  }
  .wr-item-icon.is-todo {
    color: var(--todo-module-color);
  }
  .wr-item-icon.is-bookmark {
    color: var(--resource-bookmark-color);
  }
  .wr-item-icon.is-note {
    color: var(--resource-note-color);
  }
  .wr-item-icon.is-file {
    color: var(--resource-file-color);
  }
  .wr-item-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wr-item-day {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
  }
  // 标题行保持与普通条目同高，小节另起一行。
  .wr-item.has-passages {
    grid-template-rows: var(--ui-control-35, 35px) auto;
    row-gap: 0;
  }
  .wr-item-passages {
    display: grid;
    gap: var(--ui-space-10, 10px);
    grid-column: 2 / -1;
    padding-bottom: var(--ui-space-10, 10px);
    white-space: normal;
  }
  .wr-item-passages b {
    display: block;
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .wr-item-passages span span {
    display: -webkit-box;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  @media (hover: hover) and (pointer: fine) {
    .wr-item.b_btn:hover {
      color: var(--workspace-purple-text);
    }
  }
  html.light-note-mobile-rendering .wr-item.b_btn {
    /* ui-density-fixed: 移动端列表行使用固定触控高度 */
    min-height: 46px;
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 15px;
  }
  html.light-note-mobile-rendering .wr-item.has-passages {
    /* ui-density-fixed: 与移动端普通条目同高 */
    grid-template-rows: 46px auto;
  }
</style>
