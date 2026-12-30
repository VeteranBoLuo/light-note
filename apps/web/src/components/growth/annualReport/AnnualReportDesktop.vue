<template>
  <div :class="['ar-desktop', { compact: device.isTablet }]">
    <header class="ard-head">
      <BButton type="text" tone="muted" :leading-icon="icon.arrow_left" class="ard-back" @click="emit('back')">
        {{ t('annualReport.backToGrowth') }}
      </BButton>
      <h1>{{ t('annualReport.pageTitle', { year }) }}</h1>
      <span class="ard-spacer" />
      <BButton
        v-if="ready && !isLast"
        type="text"
        :leading-icon="icon.growth.crown"
        class="ard-link"
        @click="emit('poster')"
      >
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
          :disabled="editing"
          type="ghost"
          :class="{ 'is-current': chapterIndex === index }"
          :aria-current="chapterIndex === index ? 'step' : undefined"
          @click="emit('go', chapterIndex)"
        >
          <SvgIcon :src="ANNUAL_CHAPTER_ICONS[chapter]" size="17" />
          <span class="ard-rail-label">{{ t(`annualReport.chapters.${chapter}`, { year }) }}</span
          ><small>{{ String(chapterIndex + 1).padStart(2, '0') }}</small>
        </BButton>
      </nav>

      <template v-if="current && current !== 'poster'">
        <div class="ard-stage">
          <AnnualStory
            :key="current"
            :report="report!"
            :chapter="current"
            :display-name="displayName"
            @next="emit('next')"
          />
        </div>
        <AnnualReportDetails :key="current" v-auto-scrollbar :report="report!" :chapter="current" />
      </template>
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
      <div class="ard-arrows">
        <BButton
          v-if="!isFirst"
          :disabled="editing"
          type="secondary"
          icon-only
          :aria-label="t('annualReport.prev')"
          @click="emit('prev')"
        >
          <SvgIcon :src="icon.arrow_left" size="20" />
        </BButton>
        <BButton
          v-if="!isLast"
          type="secondary"
          icon-only
          class="ard-next"
          :aria-label="t('annualReport.next')"
          @click="emit('next')"
        >
          <SvgIcon :src="icon.arrow_right" size="20" />
        </BButton>
      </div>
      <div class="ard-pager">
        <span>{{ t('annualReport.pager', { n: index + 1, total: chapters.length }) }}</span>
        <div aria-hidden="true"><i v-for="(key, n) in chapters" :key="key" :class="{ on: n === index }" /></div>
        <BButton v-if="isLast" :disabled="editing" type="text" tone="muted" size="small" @click="emit('go', 0)">{{
          t('annualReport.album.backToCover')
        }}</BButton>
        <template v-else><kbd>←</kbd><kbd>→</kbd>{{ t('annualReport.keyboardHint') }}</template>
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
  import { ANNUAL_CHAPTER_ICONS, annualReportStateKind, type AnnualReport } from '@/utils/annualReport';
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
  const { t } = useI18n();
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
    padding: var(--ui-space-18, 18px) var(--ui-space-28, 28px) var(--ui-space-10, 10px);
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
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    font-weight: 650;
  }
  .ard-head h1::before {
    content: '';
    height: var(--ui-space-16, 16px);
    border-left: 1px solid var(--workspace-border);
  }
  .ard-head .ard-back {
    margin-inline: calc(-1 * var(--ui-space-8, 8px)) calc(-1 * var(--ui-space-4, 4px));
    padding-inline: var(--ui-space-8, 8px);
  }
  .ard-back:focus-visible {
    background: var(--workspace-purple-selected);
  }
  @media (hover: hover) and (pointer: fine) {
    .ard-back:hover {
      background: var(--workspace-purple-selected);
    }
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
    --report-height: clamp(
      var(--ui-layout-560, 560px),
      calc(100vh - var(--ui-layout-180, 180px)),
      var(--ui-layout-680, 680px)
    );
    --report-side: 32%;
    --report-gap: var(--ui-space-24, 24px);
    --report-inset: var(--ui-space-54, 54px);
    display: grid;
    grid-template-columns: var(--ui-layout-216, 216px) minmax(0, 1fr) var(--report-side);
    grid-template-rows: var(--report-height) auto;
    align-items: start;
    gap: var(--ui-space-8, 8px) var(--report-gap);
  }
  .ard-rail {
    grid-row: 1/3;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-10, 10px);
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    background: var(--workspace-content);
  }
  .ard-directory {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px) var(--ui-space-10, 10px);
  }
  .ard-rail-item small {
    margin-left: auto;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    font-variant-numeric: tabular-nums;
  }
  .ard-rail-item.is-current small {
    color: inherit;
  }
  .compact .ard-body {
    --report-side: 35%;
    --report-gap: var(--ui-space-12, 12px);
    --report-inset: var(--ui-space-44, 44px);
    grid-template-columns: minmax(0, 1fr) var(--report-side);
    grid-template-rows: auto var(--report-height) auto;
  }
  .compact .ard-rail {
    grid-column: 1/-1;
    grid-row: 1;
    flex-direction: row;
    flex-wrap: wrap;
    padding: var(--ui-space-4, 4px);
  }
  .compact .ard-rail-item {
    width: auto;
  }
  .compact .ard-directory,
  .compact .ard-rail-item small {
    display: none;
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
  .ard-rail .ard-rail-item.is-current,
  .ard-rail .ard-rail-item.is-current:hover {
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

  .ard-stage,
  .ard-arrows,
  .ard-pager {
    grid-column: -3/-2;
    grid-row: -3/-2;
    display: flex;
    justify-content: center;
    min-width: 0;
  }
  .ard-stage {
    padding-inline: var(--report-inset);
    height: 100%;
  }
  .ard-arrows {
    pointer-events: none;
    align-self: center;
    justify-content: space-between;
    z-index: 1;
    padding: 0 max(0px, calc((100% - var(--ui-layout-400, 400px)) / 2 - var(--ui-space-64, 64px)));
    .b_btn {
      pointer-events: auto;
      width: var(--ui-control-40, 40px);
      height: var(--ui-control-40, 40px);
      border-radius: 50%;
      background: var(--workspace-content);
    }
    .b_btn:hover {
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    .ard-next {
      margin-left: auto;
    }
  }
  .ard-pager {
    grid-row: -2/-1;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-12, 12px);
    min-height: var(--ui-control-24, 24px);
    color: var(--desc-color);
    > div {
      display: flex;
      gap: var(--ui-space-6, 6px);
      margin-inline: var(--ui-space-12, 12px);
    }
    i {
      width: var(--ui-space-6, 6px);
      height: var(--ui-space-6, 6px);
      background: var(--workspace-border);
      border-radius: 6px;
    }
    .on {
      width: var(--ui-space-18, 18px);
      background: var(--primary-color);
    }
    kbd {
      width: var(--ui-space-20, 20px);
      text-align: center;
      line-height: 1.3;
      border: 1px solid var(--workspace-border);
      border-radius: 4px;
      background: var(--workspace-content);
    }
  }
</style>
