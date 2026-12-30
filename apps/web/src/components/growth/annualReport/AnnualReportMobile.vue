<template>
  <div class="ar-mobile" :class="{ 'is-report': ready, 'is-cover': ready && isFirst }">
    <template v-if="ready">
      <div class="arm-top">
        <div class="arm-progress" aria-hidden="true">
          <i
            v-for="(chapter, chapterIndex) in chapters"
            :key="chapter"
            :class="{ done: chapterIndex < index, current: chapterIndex === index }"
          />
        </div>
        <div class="arm-bar">
          <span
            >{{ t('annualReport.pageTitle', { year }) }} ·
            {{ t('annualReport.pager', { n: index + 1, total: chapters.length }) }}</span
          >
          <BButton type="text" icon-only class="arm-close" :aria-label="t('annualReport.close')" @click="emit('back')">
            <SvgIcon :src="icon.common.close" size="22" />
          </BButton>
        </div>
      </div>

      <div
        v-if="current && current !== 'poster'"
        :key="current"
        class="arm-story"
        @click="onTap"
        @touchstart.passive="onTouchStart"
        @touchend="onTouchEnd"
      >
        <AnnualStory
          :key="current"
          :report="report!"
          :chapter="current"
          variant="immersive"
          :display-name="displayName"
          @next="emit('next')"
          @poster="emit('poster')"
          @details="sheetOpen = true"
        />
      </div>
      <div v-if="!isFirst && !isLast" class="arm-turn">
        <BButton type="text" :leading-icon="icon.arrow_left" @click="emit('prev')">{{
          t('annualReport.prev')
        }}</BButton>
        <BButton type="primary" trailing-chevron @click="emit('next')">
          {{
            chapters[index + 1] === 'poster'
              ? t('annualReport.directPoster')
              : t('annualReport.next') + ' · ' + t('annualReport.chapters.' + chapters[index + 1])
          }}
        </BButton>
      </div>

      <AnnualFinal
        v-if="isLast"
        :key="ownerKey + year"
        mobile
        :report="report!"
        :owner-key="ownerKey"
        :display-name="displayName"
        :avatar-src="avatarSrc"
        v-model:show-name="showName"
        v-model:show-keywords="showKeywords"
        @prev="emit('prev')"
      />

      <BDrawer
        :open="sheetOpen && Boolean(current) && current !== 'poster'"
        placement="bottom"
        height="min(63vh, var(--ui-layout-540, 540px))"
        :aria-label="t('annualReport.viewDetails')"
        show-handle
        @close="sheetOpen = false"
      >
        <AnnualReportDetails v-if="current && current !== 'poster'" sheet :report="report!" :chapter="current" />
      </BDrawer>
    </template>

    <AnnualReportState
      v-else
      immersive
      :kind="stateKind"
      :year="year"
      :open-from="report?.openFrom"
      @retry="emit('retry')"
      @back="emit('back')"
      @login="emit('login')"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AnnualReportChapter } from '@lightnote/shared/annual-report';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { annualReportStateKind, type AnnualReport } from '@/utils/annualReport';
  import AnnualReportDetails from './AnnualReportDetails.vue';
  import AnnualReportState from './AnnualReportState.vue';
  import AnnualFinal from './AnnualFinal.vue';
  import AnnualStory from './AnnualStory.vue';

  const SWIPE_DISTANCE = 50;

  const props = defineProps<{
    year: number;
    report: AnnualReport | null;
    state: 'loading' | 'ready' | 'failed';
    chapters: AnnualReportChapter[];
    index: number;
    current: AnnualReportChapter | null;
    isFirst: boolean;
    isLast: boolean;
    ownerKey: string;
    displayName: string;
    avatarSrc: string;
  }>();
  const showName = defineModel<boolean>('showName', { required: true });
  const showKeywords = defineModel<boolean>('showKeywords', { required: true });
  const emit = defineEmits<{
    next: [];
    prev: [];
    poster: [];
    retry: [];
    back: [];
    login: [];
  }>();
  const { t } = useI18n();

  const ready = computed(
    () => props.state === 'ready' && Boolean(props.report?.available) && props.report?.tier !== 'empty',
  );
  const stateKind = computed(() => annualReportStateKind(props.state, props.report));

  /* ---------- 切换章节时收起明细抽屉 ---------- */
  const sheetOpen = ref(false);
  watch(
    () => props.current,
    () => {
      sheetOpen.value = false;
    },
  );

  /* ---------- 点左侧 30% 返回、其余继续；左右滑动翻页，滑动后不再触发点按 ---------- */
  let touchStart: { x: number; y: number } | null = null;
  let swiped = false;
  function onTouchStart(event: TouchEvent) {
    const touch = event.touches[0];
    touchStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
    swiped = false;
  }
  function onTouchEnd(event: TouchEvent) {
    const touch = event.changedTouches[0];
    if (!touchStart || !touch) return;
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped = true;
    if (dx < 0) emit('next');
    else emit('prev');
  }
  function onTap(event: MouseEvent) {
    if (swiped) {
      swiped = false;
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('button, a, input, [role="button"], [role="switch"]')) return;
    const area = event.currentTarget as HTMLElement;
    const rect = area.getBoundingClientRect();
    if (event.clientX - rect.left < rect.width * 0.3) emit('prev');
    else emit('next');
  }
</script>

<style scoped lang="less">
  /* 移动端沉浸页：独占整屏、唯一滚动容器在各自区域内；封面使用浅色信笺。 */
  .ar-mobile {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--background-color);
  }
  .ar-mobile.is-report {
    background: #0b0d1d;
    color: #fff;
  }
  .arm-top {
    position: absolute;
    z-index: 3;
    inset: 0 0 auto;
    padding: calc(env(safe-area-inset-top, 0px) + var(--ui-space-12, 12px)) var(--ui-space-16, 16px)
      var(--ui-space-8, 8px);
    background: linear-gradient(#0d1738 75%, transparent);
  }
  .arm-progress {
    display: flex;
    /* ui-density-fixed: 移动沉浸页专用尺寸 */
    gap: 4px;
  }
  .arm-progress i {
    flex: 1;
    /* ui-density-fixed: 移动沉浸页专用尺寸 */
    height: 3px;
    border-radius: 2px;
    background: currentColor;
    opacity: 0.25;
  }
  .arm-progress i.done,
  .arm-progress i.current {
    opacity: 1;
  }
  .arm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    /* ui-density-fixed: 移动沉浸页专用尺寸 */
    margin-top: 6px;
    font-size: var(--ui-font-14, 14px);
    color: inherit;
  }
  .arm-top .arm-close {
    /* ui-density-fixed: 移动沉浸页专用尺寸，保证 44px 触控区 */
    width: 44px;
    /* ui-density-fixed: 移动沉浸页专用尺寸，保证 44px 触控区 */
    height: 44px;
    /* ui-density-fixed: 移动沉浸页专用尺寸 */
    margin-right: -10px;
    color: inherit;
  }
  .arm-story {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-tap-highlight-color: transparent;
  }
  .arm-story > .ar-story {
    min-height: 100%;
  }

  .arm-turn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-20, 20px)
      calc(env(safe-area-inset-bottom, 0px) + var(--ui-space-18, 18px));
    border-top: 1px solid #ffffff20;
    background: #0c132d;
    .b_btn {
      min-height: var(--ui-control-44, 44px);
      height: auto;
      border-radius: 12px;
      white-space: normal;
    }
    .b_btn:first-child {
      flex: none;
      color: #c5cee5;
      padding-inline: 0;
    }
  }
  .is-cover .arm-top {
    background: linear-gradient(#f3f6fd 72%, transparent);
    color: #25344d;
  }
</style>
