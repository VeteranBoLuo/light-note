<template>
  <div :class="['ar-desktop', { compact: device.isTablet }]">
    <header class="ard-head">
      <BButton class="ard-back" @click="emit('back')">
        <SvgIcon :src="icon.arrow_left" size="16" />
        <span>{{ t('annualReport.backToGrowth') }}</span>
      </BButton>
      <h1>{{ t('annualReport.pageTitle', { year }) }}</h1>
      <span v-if="rangeLabel" class="ard-range">{{ rangeLabel }}</span>
      <span class="ard-spacer" />
      <BButton v-if="ready && !isLast" type="text" class="ard-link" @click="emit('poster')">
        {{ t('annualReport.directPoster') }}
      </BButton>
    </header>

    <div v-if="!ready" class="ard-state">
      <AnnualReportState
        :kind="stateKind"
        :year="year"
        :open-from="report?.openFrom"
        @retry="emit('retry')"
        @back="emit('back')"
        @login="emit('login')"
      />
    </div>

    <div v-else class="ard-body">
      <nav class="ard-rail" :aria-label="t('annualReport.directory')">
        <div class="ard-directory">{{ t('annualReport.directory') }}</div>
        <BButton
          v-for="(chapter, chapterIndex) in chapters"
          :key="chapter"
          class="ard-rail-item"
          :class="{ 'is-current': chapterIndex === index }"
          :aria-current="chapterIndex === index ? 'step' : undefined"
          @click="emit('go', chapterIndex)"
        >
          <SvgIcon :src="ANNUAL_CHAPTER_ICONS[chapter]" size="16" />
          <span class="ard-rail-label">{{ t(`annualReport.chapters.${chapter}`, { year }) }}</span>
        </BButton>
        <p class="ard-rail-foot">
          <SvgIcon :src="icon.growth.lock" size="13" />
          <span>{{ t('annualReport.privateOnly') }}</span>
        </p>
      </nav>

      <div class="ard-stage">
        <AnnualStory
          v-if="current && current !== 'poster'"
          :key="current"
          :report="report!"
          :chapter="current"
          :display-name="displayName"
          :avatar-src="avatarSrc"
          @next="emit('next')"
        >
          <AnnualReportDetails v-if="annualChapterHasDetails(report!, current)" :report="report!" :chapter="current" />
        </AnnualStory>
        <AnnualFinal
          v-else
          :key="ownerKey + year"
          :report="report!"
          :owner-key="ownerKey"
          :display-name="displayName"
          :avatar-src="avatarSrc"
          v-model:show-name="showName"
          v-model:show-keywords="showKeywords"
          @editing="editing = $event"
        />
        <div class="ard-pager">
          <span v-if="isFirst">{{ t('annualReport.aboutMinute') }}</span>
          <BButton v-else type="text" tone="muted" :leading-icon="icon.arrow_left" @click="emit('prev')">{{
            t('annualReport.prev')
          }}</BButton>
          <span class="ard-meter"
            ><span><i :style="{ width: ((index + 1) / chapters.length) * 100 + '%' }" /></span>
            {{ t('annualReport.pager', { n: index + 1, total: chapters.length }) }}</span
          >
          <span v-if="isFirst">←　→　{{ t('annualReport.keyboardHint') }}</span>
          <BButton v-else type="text" tone="muted" trailing-chevron @click="isLast ? emit('go', 0) : emit('next')">
            {{
              isLast
                ? t('annualReport.chapters.cover')
                : t('annualReport.next') + ' · ' + t('annualReport.chapters.' + chapters[index + 1], { year })
            }}
          </BButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AnnualReportChapter } from '@lightnote/shared/annual-report';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import AnnualFinal from './AnnualFinal.vue';
  import {
    ANNUAL_CHAPTER_ICONS,
    annualChapterHasDetails,
    annualReportStateKind,
    formatAnnualDate,
    type AnnualReport,
  } from '@/utils/annualReport';
  import AnnualReportDetails from './AnnualReportDetails.vue';
  import AnnualReportState from './AnnualReportState.vue';
  import AnnualStory from './AnnualStory.vue';

  const device = bookmarkStore();
  const editing = ref(false);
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
    go: [index: number];
    next: [];
    prev: [];
    poster: [];
    retry: [];
    back: [];
    login: [];
  }>();
  const { t, locale } = useI18n();
  watch(
    () => props.current,
    () => {
      editing.value = false;
    },
  );

  const ready = computed(
    () => props.state === 'ready' && Boolean(props.report?.available) && props.report?.tier !== 'empty',
  );
  const stateKind = computed(() => annualReportStateKind(props.state, props.report));
  const rangeLabel = computed(() => {
    const report = props.report;
    if (!report?.available || !report.dataEnd) return '';
    return report.phase === 'final'
      ? t('annualReport.rangeFinal', { year: report.year })
      : t('annualReport.rangePreview', { date: formatAnnualDate(report.dataEnd, locale.value) });
  });

  /* ---------- ← / → 翻页：输入框和可编辑区域内不拦截 ---------- */
  function onKeydown(event: KeyboardEvent) {
    if (editing.value || !ready.value || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)
      return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('.annual-final, input, textarea, select, [contenteditable="true"], [role="dialog"]')
    ) {
      return;
    }
    if (event.key === 'ArrowRight') emit('next');
    else if (event.key === 'ArrowLeft') emit('prev');
    else return;
    event.preventDefault();
  }
  onMounted(() => window.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<style scoped lang="less">
  .ar-desktop {
    min-height: 100%;
    box-sizing: border-box;
    max-width: var(--ui-layout-1240, 1240px);
    margin: 0 auto;
    padding: var(--ui-space-18, 18px) var(--ui-space-28, 28px) var(--ui-space-40, 40px);
    color: var(--text-color);
  }
  .ard-head {
    display: flex;
    flex-wrap: wrap;
    row-gap: var(--ui-space-8, 8px);
    align-items: center;
    column-gap: var(--ui-space-14, 14px);
    min-height: var(--ui-layout-40, 40px);
    margin-bottom: var(--ui-space-16, 16px);
  }
  .ard-head h1 {
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    font-weight: 650;
  }
  .ard-back {
    gap: var(--ui-space-4, 4px);
  }
  .ard-range {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .ard-spacer {
    flex: 1;
  }
  .ard-link {
    color: var(--workspace-purple-text);
  }
  .ard-state {
    display: flex;
    justify-content: center;
    padding-top: var(--ui-space-24, 24px);
  }
  .ard-body {
    display: grid;
    grid-template-columns: var(--ui-layout-196, 196px) minmax(0, 1fr);
    gap: var(--ui-space-28, 28px);
    align-items: start;
  }
  .ard-rail {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    position: sticky;
    top: var(--ui-space-16, 16px);
  }
  .ard-directory {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    padding: var(--ui-space-12, 12px);
  }
  .compact .ard-body {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-12, 12px);
  }
  .compact .ard-rail {
    position: static;
    flex-direction: row;
    flex-wrap: wrap;
  }
  .compact .ard-rail-item {
    width: auto;
  }
  .compact .ard-directory,
  .compact .ard-rail-foot {
    display: none;
  }
  .compact .ard-head {
    flex-wrap: wrap;
  }
  .ard-rail-item {
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    width: 100%;
    min-height: var(--ui-control-40, 40px);
    padding: 0 var(--ui-space-10, 10px);
    border-left: 3px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--text-color);
  }
  .ard-rail-item:hover {
    background: var(--workspace-hover);
  }
  .ard-rail-item.is-current {
    border-left-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .ard-rail-label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .ard-rail-foot {
    display: flex;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-8, 8px) var(--ui-space-6, 6px) var(--ui-space-4, 4px);
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--workspace-divider);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }
  .ard-stage {
    min-width: 0;
  }
  .ard-pager,
  .ard-meter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
  }
  .ard-pager {
    min-height: var(--ui-layout-64, 64px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .ard-meter > span {
    width: var(--ui-layout-144, 144px);
    height: var(--ui-space-4, 4px);
    background: var(--workspace-border);
    border-radius: 4px;
    overflow: hidden;
  }
  .ard-meter i {
    display: block;
    height: 100%;
    background: var(--primary-color);
  }
</style>
