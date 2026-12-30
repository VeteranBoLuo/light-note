<template>
  <section class="update-archive">
    <p class="update-archive__range">{{ range }}</p>
    <h2 class="update-archive__title">{{ t('changelog.earlier') }}</h2>
    <template v-for="group in years" :key="group.year">
      <h3>{{ t('changelog.earlierYear', { year: group.year }) }}</h3>
      <article v-for="item in group.items" :key="item.id" :data-entry="item.id" class="update-archive__entry">
        <time :datetime="item.publishDate">
          <span v-if="item.id === targetId">{{ t('changelog.earlierYear', { year: group.year }) }}</span>
          {{ formatUpdateLogDate(item.publishDate, locale, false) }}
        </time>
        <div>
          <h4><UpdateLogHitText :text="updateLogTitle(item)" :keyword="keyword" /></h4>
          <p v-if="item.summary"><UpdateLogHitText :text="item.summary" :keyword="keyword" /></p>
          <ul v-if="item.highlights.length">
            <li v-for="(highlight, index) in item.highlights" :key="index">
              <UpdateLogHitText :text="highlight" :keyword="keyword" />
            </li>
          </ul>
        </div>
        <BButton
          v-if="editable"
          type="text"
          tone="muted"
          class="update-archive__edit"
          :aria-label="`${t('common.edit')} ${updateLogTitle(item)}`"
          @click="emit('edit', item.id)"
        >
          {{ t('common.edit') }}
        </BButton>
      </article>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { UpdateLogItem } from '@/api/updateLogApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { formatUpdateLogDate, formatUpdateLogMonth, updateLogTitle } from '@/utils/updateLogReading';
  import UpdateLogHitText from './UpdateLogHitText.vue';

  const props = defineProps<{ items: UpdateLogItem[]; keyword?: string; editable?: boolean; targetId?: string }>();
  const emit = defineEmits<{ edit: [id: string] }>();
  const { t, locale } = useI18n();

  const range = computed(() => {
    const [from, to] = [props.items[props.items.length - 1], props.items[0]].map((item) =>
      formatUpdateLogMonth(item.publishDate, locale.value),
    );
    return from === to ? from : `${from} – ${to}`;
  });
  const years = computed(() => {
    const groups: { year: string; items: UpdateLogItem[] }[] = [];
    for (const item of props.items) {
      const year = item.publishDate.slice(0, 4);
      const last = groups[groups.length - 1];
      if (last?.year === year) last.items.push(item);
      else groups.push({ year, items: [item] });
    }
    return groups;
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .update-archive {
    /* ui-density-fixed: 正文行宽，约 48 个汉字 */
    max-width: 744px;
    color: var(--workspace-text);
  }
  .update-archive__range {
    display: flex;
    align-items: center;
    min-height: .ui-control(40px)[];
    margin: 0;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .update-archive__title {
    margin: .ui-space(4px)[] 0 0;
    font-size: .ui-font(26px)[];
    font-weight: 700;
    line-height: 1.35;
  }
  h3 {
    margin: .ui-space(28px)[] 0 .ui-space(4px)[];
    font-size: .ui-font(16px)[];
    font-weight: 700;
  }
  .update-archive__entry {
    display: grid;
    grid-template-columns: .ui-layout(76px)[] minmax(0, 1fr) auto;
    padding: .ui-space(13px)[] 0;
    border-bottom: 1px solid var(--workspace-divider);
  }
  time {
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    line-height: .ui-layout(24px)[];
    font-variant-numeric: tabular-nums;
  }
  time span {
    display: block;
  }
  h4 {
    margin: 0;
    font-size: .ui-font(15px)[];
    font-weight: 600;
    line-height: .ui-layout(24px)[];
    overflow-wrap: anywhere;
  }
  .update-archive__entry p,
  ul {
    margin: .ui-space(4px)[] 0 0;
    color: var(--workspace-muted);
    font-size: .ui-font(14px)[];
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  ul {
    padding-left: .ui-space(18px)[];
  }
  .update-archive__edit.b_btn {
    height: .ui-control(24px)[];
    padding: 0 0 0 .ui-space(12px)[];
    line-height: .ui-control(24px)[];
  }
</style>
