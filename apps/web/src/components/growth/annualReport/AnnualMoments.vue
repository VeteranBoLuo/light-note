<template>
  <div v-if="rows.length" class="moments" :class="{ 'is-immersive': immersive }">
    <div v-for="moment in rows" :key="moment.label" class="record">
      <SvgIcon
        :src="ANNUAL_TYPE_META[moment.type].icon"
        size="20"
        :style="{ color: ANNUAL_TYPE_META[moment.type].story }"
      />
      <div class="record-text">
        <div class="meta"
          ><span>{{ moment.label }}</span
          ><span v-if="moment.date">{{ formatAnnualDate(moment.date, locale) }}</span></div
        >
        <strong :title="moment.title">{{ moment.title || t('annualReport.details.untitled') }}</strong>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { ANNUAL_TYPE_META, formatAnnualDate, type AnnualResourceItem } from '@/utils/annualReport';
  defineProps<{ rows: (Omit<AnnualResourceItem, 'id'> & { label: string })[]; immersive: boolean }>();
  const { t, locale } = useI18n();
</script>
<style scoped lang="less">
  .moments {
    background: linear-gradient(105deg, #b5c5ff13, #b5c5ff09);
    padding-inline: var(--ui-space-16, 16px);
    border: 1px solid #b4c3ff30;
    border-radius: 15px;
  }
  .record {
    display: flex;
    align-items: center;
    gap: var(--ui-space-13, 13px);
    min-height: var(--ui-layout-68, 68px);
    padding-block: var(--ui-space-8, 8px);
    box-sizing: border-box;
  }
  .record + .record {
    border-top: 1px solid #d2d7ff24;
  }
  .record-text {
    flex: 1;
    min-width: 0;
  }
  .meta {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    flex-wrap: wrap;
    color: #bac3df;
    font-size: var(--ui-font-12, 12px);
    margin-bottom: var(--ui-space-4, 4px);
  }
  .record strong {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 550;
    font-size: var(--ui-font-14, 14px);
  }
  .is-immersive .record {
    min-height: var(--ui-layout-80, 80px);
  }
  .is-immersive .record strong {
    font-size: var(--ui-font-15, 15px);
  }
</style>
