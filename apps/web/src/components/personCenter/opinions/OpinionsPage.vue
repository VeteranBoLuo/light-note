<template>
  <main
    ref="pageRef"
    v-auto-scrollbar
    class="opinion-page"
    :class="{ 'is-mobile': isMobile, 'is-wash': isMobile && view === 'compose' }"
  >
    <template v-if="isMobile">
      <MobilePageHeader class="opinion-mobile-header" :title="mobileTitle" @back="goBack">
        <BButton v-if="view === 'compose' && !isGuest" type="text" class="opinion-mine" @click="openList">
          {{ t('personCenter.opinions.myFeedback') }}
          <span v-if="user.unreadOpinionReplyTotal" class="opinion-badge">{{ user.unreadOpinionReplyTotal }}</span>
        </BButton>
      </MobilePageHeader>
      <div ref="scrollRef" v-auto-scrollbar class="opinion-mobile-scroll">
        <div v-show="view === 'compose'" class="opinion-mobile-compose">
          <div class="opinion-hero">
            <strong>{{ t('personCenter.opinions.mobileHeroTitle') }}</strong>
            <p>{{ t('personCenter.opinions.mobileHeroDesc') }}</p>
          </div>
          <div class="opinion-mobile-sheet">
            <OpinionCompose :is-guest="isGuest" @submitted="handleSubmitted" />
          </div>
        </div>
        <section v-if="view === 'list'" class="opinion-mobile-list" :aria-label="t('personCenter.opinions.myFeedback')">
          <BLoading delayed :loading="firstLoading" />
          <OpinionRecords v-if="hasRecords || records.failed.value" show-reply v-bind="listProps" v-on="listEvents" />
          <div v-else-if="records.loaded.value" class="opinion-empty">
            <img :src="envelope" alt="" />
            <strong>{{ t('personCenter.opinions.emptyTitle') }}</strong>
            <p>{{ t('personCenter.opinions.emptyDesc') }}</p>
            <BButton type="soft" @click="goBack">{{ t('personCenter.opinions.write') }}</BButton>
          </div>
        </section>
        <section v-if="view === 'detail'" class="opinion-mobile-detail">
          <OpinionThread v-if="selected" :key="selected.id" :item="selected" />
          <OpinionDetailState v-else :failed="detailFailed" @retry="openRecord" />
        </section>
      </div>
    </template>

    <div v-else class="opinion-shell">
      <div class="opinion-panel" :class="{ 'is-tablet': bookmark.isTablet }">
        <header class="opinion-hero">
          <h1>{{ t('personCenter.feedback') }}</h1>
          <p>{{ t(`personCenter.opinions.${isGuest ? 'guestPageIntro' : 'pageIntro'}`) }}</p>
        </header>
        <div class="opinion-columns">
          <div ref="scrollRef" v-auto-scrollbar class="opinion-main">
            <OpinionCompose v-show="mainView === 'compose'" :is-guest="isGuest" @submitted="handleSubmitted" />
            <template v-if="mainView === 'detail'">
              <OpinionThread v-if="selected" :key="selected.id" :item="selected" />
              <OpinionDetailState v-else :failed="detailFailed" @retry="openRecord" />
            </template>
            <BLoading v-if="mainView === 'pending'" delayed :loading="true" />
          </div>
          <aside class="opinion-rail" :aria-label="t('personCenter.opinions.myFeedback')">
            <h2>
              {{ t('personCenter.opinions.myFeedback') }}
              <span v-if="!isGuest && user.unreadOpinionReplyTotal" class="opinion-badge">{{
                user.unreadOpinionReplyTotal
              }}</span>
            </h2>
            <div v-if="isGuest" class="opinion-empty">
              <img :src="envelope" alt="" />
              <strong>{{ t('personCenter.opinions.guestTitle') }}</strong>
              <p>{{ t('personCenter.opinions.guestDesc') }}</p>
              <BButton type="soft" @click="bookmark.openAuthModal('登录', 'opinions', route.fullPath)">{{
                t('personCenter.opinions.login')
              }}</BButton>
            </div>
            <template v-else>
              <BButton
                v-if="hasRecords || view !== 'compose'"
                class="opinion-write"
                :class="{ 'is-selected': mainView === 'compose' }"
                :aria-current="mainView === 'compose' ? 'true' : undefined"
                @click="openCompose"
              >
                <SvgIcon :src="icon.drawingNote.pen" size="17" />{{ t('personCenter.opinions.write') }}
              </BButton>
              <BLoading delayed :loading="firstLoading" />
              <OpinionRecords
                v-if="hasRecords || records.failed.value"
                class="opinion-rail__list"
                v-bind="listProps"
                v-on="listEvents"
              />
              <div v-else-if="records.loaded.value" class="opinion-empty">
                <img :src="envelope" alt="" />
                <strong>{{ t('personCenter.opinions.emptyTitle') }}</strong>
                <p>{{ t('personCenter.opinions.emptyDesc') }}</p>
              </div>
            </template>
          </aside>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
  import envelope from '@/assets/img/notifications-read.webp';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { restoreScrollTop } from '@/utils/scrollContainer';
  import OpinionCompose from './OpinionCompose.vue';
  import OpinionDetailState from './OpinionDetailState.vue';
  import OpinionRecords from './OpinionRecords.vue';
  import OpinionThread from './OpinionThread.vue';
  import { isUnreadReply } from './opinionTypes';
  import { useOpinionRecords } from './useOpinionRecords';

  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const records = useOpinionRecords();
  const pageRef = ref<HTMLElement | null>(null);
  const scrollRef = ref<HTMLElement | null>(null);
  const detailFailed = ref(false);
  useDensityScrollAnchor(pageRef);
  useDensityScrollAnchor(scrollRef);

  const isMobile = computed(() => bookmark.isMobile);
  // 访客共用同一个账号，没有属于自己的记录，只能提交。
  const isGuest = computed(() => !user.id || user.role === 'visitor');
  const opinionId = computed(() => (isGuest.value ? '' : String(route.query.opinionId || '')));
  const view = computed<'compose' | 'list' | 'detail'>(() => {
    if (opinionId.value) return 'detail';
    return !isGuest.value && route.query.tab === 'history' ? 'list' : 'compose';
  });
  // 桌面没有单独的列表页：等记录到达后会选中一条，期间不闪现表单。
  const mainView = computed(() => {
    if (view.value !== 'list') return view.value;
    return records.failed.value ? 'compose' : 'pending';
  });
  const selected = computed(() => (opinionId.value ? records.find(opinionId.value) : null));
  const hasRecords = computed(() => records.items.value.length > 0);
  const firstLoading = computed(() => records.loading.value && !records.loaded.value && !hasRecords.value);
  const needsRecords = computed(() => !isGuest.value && (!isMobile.value || view.value === 'list'));
  const mobileTitle = computed(() => {
    if (view.value === 'detail') return t('personCenter.opinions.detailTitle');
    return t(view.value === 'list' ? 'personCenter.opinions.myFeedback' : 'personCenter.feedback');
  });

  const listProps = computed(() => ({
    items: records.items.value,
    selectedId: isMobile.value ? undefined : opinionId.value,
    loading: records.loading.value,
    appending: records.appending.value,
    failed: records.failed.value,
    appendFailed: records.appendFailed.value,
    hasMore: records.hasMore.value,
  }));
  const listEvents = {
    select: (id: string) => navigate({ tab: 'history', opinionId: id }),
    retry: () => records.load(records.appendFailed.value),
    more: () => records.load(true),
  };

  // 手机上每一层都能用系统返回退回；桌面只是切换右侧选中项，不堆积历史。
  function navigate(query: LocationQueryRaw, replace = !isMobile.value) {
    return router[replace ? 'replace' : 'push']({ path: '/opinions', query });
  }
  const openCompose = () => navigate({});
  const openList = () => navigate({ tab: 'history' });
  function goBack() {
    if (view.value === 'detail') returnToPreviousPage(router, { path: '/opinions', query: { tab: 'history' } });
    else if (view.value === 'list') returnToPreviousPage(router, '/opinions');
    else returnToPreviousPage(router, isMobile.value ? '/personCenter' : '/home');
  }
  useMobileTopBar(['opinions'], {
    title: () => mobileTitle.value,
    onBack: goBack,
    ownTopBar: true,
    showNotification: false,
  });

  async function openRecord() {
    const id = opinionId.value;
    detailFailed.value = false;
    if (!id) return;
    const current = records.find(id);
    // 待回复的内容可能已经有了新回复，打开时取一次最新状态。
    if (current && current.status !== 'pending') return;
    const result = await records.refreshOne(id);
    if (id !== opinionId.value || current) return;
    if (result === 'missing') {
      message.warning(t('personCenter.opinions.detailMissing'));
      void navigate(isMobile.value ? { tab: 'history' } : {}, true);
    } else if (result === 'failed') detailFailed.value = true;
  }

  async function handleSubmitted() {
    if (isGuest.value) return;
    records.invalidate();
    if (isMobile.value) {
      void navigate({ tab: 'history' }, true);
      return;
    }
    const loaded = await records.load();
    const latest = records.items.value[0];
    if (loaded && latest && view.value === 'compose') void navigate({ tab: 'history', opinionId: latest.id });
  }

  // 手机列表和详情共用滚动容器。返回时保留分页，避免首页请求覆盖已经翻到的记录。
  let listScrollTop = 0;
  let newReplyWhileReading = false;
  watch(
    [() => user.id, needsRecords, view],
    ([userId, needed, current], [previousId, wasNeeded, previous]) => {
      if (userId !== previousId) {
        if (previousId !== undefined) records.reset();
        listScrollTop = 0;
        newReplyWhileReading = false;
      }
      if (!needed || (wasNeeded && userId === previousId)) return;
      const returning = isMobile.value && previous === 'detail' && current === 'list' && hasRecords.value;
      if (!returning || newReplyWhileReading) void records.load(false, true);
      newReplyWhileReading = false;
    },
    { immediate: true },
  );
  watch([opinionId, () => user.id], openRecord, { immediate: true });
  watch(
    selected,
    (item) => {
      if (item && isUnreadReply(item)) void records.markViewed(item);
    },
    { immediate: true },
  );
  watch(
    [view, isMobile, records.loaded, records.items],
    () => {
      if (isMobile.value || view.value !== 'list' || !records.loaded.value) return;
      const target = records.items.value.find(isUnreadReply) || records.items.value[0];
      void navigate(target ? { tab: 'history', opinionId: target.id } : {}, true);
    },
    { immediate: true },
  );
  // 停留在本页时收到新回复，更新列表状态。
  watch(
    () => user.unreadOpinionReplyTotal,
    (count, previous) => {
      if (count <= previous || !records.loaded.value) return;
      if (!needsRecords.value) {
        if (view.value === 'detail') newReplyWhileReading = true;
        return;
      }
      if (count > records.items.value.filter(isUnreadReply).length) void records.load();
    },
  );
  watch([view, opinionId], async ([current], [previous]) => {
    if (isMobile.value && previous === 'list') listScrollTop = scrollRef.value?.scrollTop ?? 0;
    const top = isMobile.value && previous === 'detail' && current === 'list' ? listScrollTop : 0;
    await nextTick();
    if (scrollRef.value) restoreScrollTop(scrollRef.value, top);
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/scene-panel.less';

  .opinion-page {
    .workspace-panel-backdrop();
    .scene-wash();
    .scene-strong();
    --scene-image: url('@/assets/img/feedback/letter-scene.svg');
    height: 100%;
    overflow: auto;
    color: var(--workspace-text);
    font-size: var(--ui-font-14, 14px);
  }
  html[data-theme='night'] .opinion-page {
    .scene-wash-night();
    --scene-image: url('@/assets/img/feedback/letter-scene-night.svg');
  }
  .opinion-shell {
    width: 100%;
    height: 100%;
    max-width: calc(var(--ui-layout-1120, 1120px) + 2 * var(--ui-space-24, 24px));
    min-height: var(--ui-layout-580, 580px);
    margin: 0 auto;
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) var(--ui-space-28, 28px);
    box-sizing: border-box;
  }
  .opinion-panel {
    .scene-panel();
    display: flex;
    flex-direction: column;
    height: 100%;
    max-height: var(--ui-layout-740, 740px);
    overflow: hidden;
  }
  .opinion-hero {
    .scene-hero();
  }
  .opinion-hero p {
    max-width: 58%;
  }
  .opinion-panel > .opinion-hero {
    .scene-hero-desktop();
  }
  @media (max-height: 800px) {
    .opinion-shell {
      padding-block: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    }
    .opinion-panel > .opinion-hero {
      .scene-hero-short();
    }
    html[data-density='comfortable'] .opinion-panel {
      > .opinion-hero {
        height: var(--ui-layout-88, 88px);
      }
      .opinion-main,
      .opinion-rail {
        padding-top: var(--ui-space-14, 14px);
      }
    }
  }
  .opinion-columns {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-340, 340px);
    min-height: 0;
  }
  .opinion-main {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: auto;
    // 底部留白由表单和详情各自提供，提交栏才能贴住面板下缘。
    padding: var(--ui-space-24, 24px) var(--ui-space-40, 40px) 0;
  }
  .opinion-rail {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: var(--ui-space-24, 24px) 0 0 var(--ui-space-18, 18px);
    border-left: 1px solid var(--workspace-divider);
    background: var(--workspace-canvas);
  }
  .opinion-rail h2 {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0 var(--ui-space-12, 12px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-16, 16px);
    font-weight: var(--scene-strong);
    line-height: 1.5;
  }
  .opinion-rail__list {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 var(--ui-space-18, 18px) var(--ui-space-18, 18px) 0;
  }
  .opinion-badge {
    min-width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    box-sizing: border-box;
    padding: 0 var(--ui-space-5, 5px);
    border-radius: 9px;
    color: #fff;
    background: var(--button-danger-bg);
    font-size: var(--ui-font-11, 11px);
    font-weight: var(--scene-strong);
    line-height: var(--ui-layout-18, 18px);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .opinion-write.b_btn {
    flex: none;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    width: calc(100% - var(--ui-space-18, 18px));
    height: var(--ui-control-44, 44px);
    margin-bottom: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-12, 12px);
    border: 1px solid transparent;
    border-radius: 12px;
    color: var(--text-color);
    background: transparent;
    font-weight: var(--scene-strong);
  }
  .opinion-write.b_btn.is-selected {
    border-color: var(--workspace-border);
    color: var(--workspace-purple-text);
    background: var(--workspace-content);
    box-shadow: var(--surface-raised-shadow);
  }
  @media (hover: hover) and (pointer: fine) {
    .opinion-write.b_btn:not(.is-selected):hover {
      background: var(--workspace-hover);
    }
  }
  .opinion-empty {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0 var(--ui-space-32, 32px) var(--ui-space-40, 40px) var(--ui-space-14, 14px);
    text-align: center;
  }
  .opinion-empty img {
    width: var(--ui-layout-130, 130px);
    height: var(--ui-layout-130, 130px);
    object-fit: contain;
  }
  .opinion-empty strong {
    margin-top: var(--ui-space-8, 8px);
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
  }
  .opinion-empty p {
    margin: var(--ui-space-5, 5px) 0 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .opinion-empty .b_btn {
    height: var(--ui-control-36, 36px);
    margin-top: var(--ui-space-16, 16px);
  }

  .opinion-panel.is-tablet {
    .opinion-columns {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-250, 250px);
    }
    .opinion-main,
    > .opinion-hero {
      padding-inline: var(--ui-space-24, 24px);
    }
    > .opinion-hero p {
      max-width: 46%;
    }
  }

  .opinion-page.is-mobile {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--workspace-content);

    // 导航栏与插画共用同一块渐变，正文白底从插画下方接上。
    &.is-wash {
      background: var(--scene-wash);
    }
    .opinion-mobile-scroll {
      flex: 1;
      min-height: 0;
      overflow: auto;
      overscroll-behavior-y: contain;
    }
    .opinion-mobile-compose {
      display: flex;
      flex-direction: column;
      min-height: 100%;
    }
    .opinion-hero {
      .scene-hero-mobile(~'min(var(--ui-layout-440, 440px), 104vw)');
    }
    .opinion-mobile-sheet {
      .scene-sheet();
      flex: 1;
    }
    .opinion-mine.b_btn {
      gap: var(--ui-space-4, 4px);
      min-height: var(--ui-control-44, 44px);
      font-weight: var(--scene-strong);
    }
    .opinion-mobile-list,
    .opinion-mobile-detail {
      position: relative;
      display: flex;
      flex-direction: column;
      min-height: 100%;
      box-sizing: border-box;
      padding: var(--ui-space-4, 4px) var(--ui-space-16, 16px)
        calc(var(--ui-space-20, 20px) + env(safe-area-inset-bottom));
    }
    .opinion-mobile-list {
      padding-inline: var(--ui-space-8, 8px);
    }
    .opinion-mobile-list :deep(.opinion-record.b_btn) {
      padding: var(--ui-space-14, 14px) var(--ui-space-12, 12px);
      border-bottom-color: var(--workspace-divider);
      border-radius: 0;
    }
    .opinion-empty {
      padding-inline: var(--ui-space-24, 24px);
    }
  }
</style>
