<template>
  <section class="trash-band" :aria-label="t('trash.restoreInfo')">
    <div
      class="trash-band__ring"
      :class="{ 'is-soon': soon, 'is-kept': daysLeft === null }"
      role="img"
      :aria-label="daysLeft === null ? t('trash.keptForever') : t('trash.daysLeft', { count: daysLeft }, daysLeft)"
      :style="{ '--left': `${share}%` }"
    >
      <SvgIcon v-if="daysLeft === null" :src="icon.userCenter.menu.trash" size="24" aria-hidden="true" />
      <template v-else>
        <b>{{ daysLeft }}</b>
        <small>{{ t('trash.dayUnit', daysLeft) }}</small>
      </template>
    </div>
    <div class="trash-band__copy">
      <h3>{{ t('trash.restoreTo', { place: trashPlace(item, t) }) }}</h3>
      <p class="trash-band__times">
        <span>{{ t('trash.deletedOn', { time: formatTrashDeletedAt(item, t, locale, now) }) }}</span
        ><component :is="soon ? 'strong' : 'span'">{{
          cleanup ? t('trash.cleanupOn', { date: formatTrashDay(cleanup, locale, now) }) : t('trash.keptForever')
        }}</component>
      </p>
      <p v-if="item.locationLost || item.batchCount > 1 || item.shareCount" class="trash-band__notes">
        <span v-if="item.locationLost">{{ t('trash.parentGone') }}</span>
        <span v-if="item.batchCount > 1">{{
          t('trash.pagesTogether', { count: item.batchCount }, item.batchCount)
        }}</span>
        <span v-if="item.shareCount"
          >{{ t('trash.sharesAgain', { count: item.shareCount }, item.shareCount) }}{{ ' '
          }}<BButton
            class="trash-band__revoke"
            type="text"
            size="inline"
            :disabled="disabled"
            @click="emit('revoke')"
            >{{ t('trash.revokeShare') }}</BButton
          ></span
        >
      </p>
    </div>
    <div v-if="$slots.default" class="trash-band__actions"><slot /></div>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    TRASH_SOON_DAYS,
    formatTrashDay,
    formatTrashDeletedAt,
    trashCleanupDate,
    trashDaysLeft,
    trashPlace,
    type TrashItem,
  } from '@/utils/trashPresentation';
  /** 恢复前最关心的三件事：会回到哪里、什么时候清理、会一起带回什么。 */
  const props = defineProps<{ item: TrashItem; retainDays: number | null; now: number; disabled?: boolean }>();
  const emit = defineEmits<{ revoke: [] }>();
  const { t, locale } = useI18n();
  const daysLeft = computed(() => trashDaysLeft(props.item, props.retainDays, props.now));
  const cleanup = computed(() => trashCleanupDate(props.item, props.retainDays));
  const soon = computed(() => daysLeft.value !== null && daysLeft.value <= TRASH_SOON_DAYS);
  const share = computed(() => Math.round(((daysLeft.value ?? 0) / (props.retainDays || 1)) * 100));
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-band {
    --band-start: #f5f3ff;
    position: relative;
    z-index: 0;
    display: grid;
    flex: none;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(8px) [] .ui-space(16px) [];
    box-sizing: border-box;
    padding: .ui-space(14px) [] .ui-space(18px) [] .ui-space(14px) [] .ui-space(16px) [];
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--primary-color) 20%, var(--card-background));
    border-radius: 16px;
    background: linear-gradient(105deg, var(--band-start), var(--workspace-purple-selected));
    color: var(--text-color);
  }
  .trash-band::before {
    content: '';
    position: absolute;
    inset: 0 0 0 48%;
    z-index: -1;
    background: url('@/assets/img/workbenches/brief-hills.svg') right bottom / 100% 100% no-repeat;
    opacity: 0.5;
    pointer-events: none;
  }
  html[data-theme='night'] .trash-band {
    --band-start: #312f45;
  }
  html[data-theme='night'] .trash-band::before {
    opacity: 0.08;
  }
  // 圆环是剩余天数占保留期的比例；内圈盖住圆锥渐变的中心。
  .trash-band__ring {
    --ring-color: var(--workspace-purple-text);
    position: relative;
    display: grid;
    align-content: center;
    place-items: center;
    width: .ui-layout(58px) [];
    height: .ui-layout(58px) [];
    border-radius: 50%;
    color: var(--ring-color);
    background: conic-gradient(var(--ring-color) var(--left), var(--workspace-border) 0);
    line-height: 1;
    isolation: isolate;
  }
  .trash-band__ring::before {
    content: '';
    position: absolute;
    /* ui-density-fixed: 圆环线宽不随界面密度变化 */
    inset: 4px;
    z-index: -1;
    border-radius: 50%;
    background: var(--workspace-content);
  }
  .trash-band__ring.is-soon {
    --ring-color: var(--warning-color);
  }
  .trash-band__ring.is-kept {
    background: var(--workspace-content);
  }
  .trash-band__ring b {
    font-size: .ui-font(18px) [];
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.02em;
  }
  .trash-band__ring small {
    margin-top: .ui-space(2px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .trash-band__copy {
    min-width: 0;
  }
  .trash-band h3 {
    margin: 0;
    font-size: .ui-font(16px) [];
    font-weight: 650;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .trash-band p {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  // 换行时整段换，不把日期拆开。
  .trash-band__times > * {
    display: inline-block;
  }
  .trash-band p strong {
    color: var(--warning-color);
    font-weight: 600;
  }
  .trash-band__notes {
    display: flex;
    flex-wrap: wrap;
  }
  .trash-band__notes > span:not(:last-child)::after {
    content: '·';
    margin-inline: .ui-space(5px) [];
  }
  .trash-band .trash-band__revoke.b_btn {
    display: inline;
    width: auto;
    height: auto;
    min-height: 0;
    padding: 0;
    font-size: inherit;
    line-height: inherit;
  }
  .trash-band__actions {
    display: flex;
    gap: .ui-space(8px) [];
  }
  @media (max-width: 767px) {
    .trash-band {
      gap: .ui-space(12px) [];
      padding: .ui-space(12px) [];
    }
    .trash-band h3 {
      font-size: .ui-font(15px) [];
      font-weight: 700;
    }
    .trash-band__notes {
      display: block;
    }
    .trash-band__notes > span {
      display: block;
    }
    .trash-band__notes > span:not(:last-child)::after {
      content: none;
    }
    // 行内文字按钮保持文字高度，点击区域向上下扩展。
    .trash-band__revoke.b_btn {
      position: relative;
    }
    .trash-band__revoke.b_btn::after {
      content: '';
      position: absolute;
      inset: calc(-1 * .ui-space(12px) []) calc(-1 * .ui-space(8px) []);
    }
  }
</style>
