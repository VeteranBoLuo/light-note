<template>
  <main
    ref="pageRef"
    v-auto-scrollbar
    class="co-build-page"
    :class="{ 'is-mobile': isMobile, 'is-wash': isMobile && view === 'board' }"
  >
    <template v-if="isMobile">
      <MobilePageHeader class="co-build-header" :title="mobileTitle" @back="goBack">
        <BButton
          v-if="view === 'all'"
          type="ghost"
          icon-only
          class="co-build-find"
          v-bind="findProps"
          @click="toggleFind"
        >
          <SvgIcon :src="browsing.adminFinding ? icon.common.close : icon.navigation.search" size="20" />
        </BButton>
        <BButton v-else-if="view === 'board' && isRoot" type="text" class="co-build-entry" @click="openView('all')">
          {{ t('coBuild.manage') }}
          <span v-if="pending.total" class="co-build-badge">{{ pending.total }}</span>
        </BButton>
        <BButton
          v-else-if="view === 'board' && !isGuest"
          type="text"
          class="co-build-entry"
          @click="openView('mine')"
          >{{ t('coBuild.myRequests') }}</BButton
        >
      </MobilePageHeader>
      <div ref="scrollRef" v-auto-scrollbar class="co-build-scroll">
        <template v-if="view === 'board'">
          <div class="co-build-hero">
            <strong>{{ t('coBuild.mobileHeroTitle') }}</strong>
            <p>{{ t('coBuild.mobileHeroDesc') }}</p>
          </div>
          <div class="co-build-sheet">
            <CoBuildBoard @suggest="openForm" />
            <CoBuildTalk />
          </div>
        </template>
        <div v-else-if="view === 'mine'" class="co-build-mobile-list">
          <CoBuildPersonal mobile @scope="switchScope" />
        </div>
        <div v-else class="co-build-mobile-admin"><CoBuildAdminList @back="goBack" /></div>
      </div>
      <div v-if="view !== 'all'" class="co-build-dock">
        <BButton type="primary" block @click="openForm()">
          <SvgIcon v-if="!isGuest" :src="icon.common.plus" size="17" />{{ formLabel }}
        </BButton>
      </div>
    </template>

    <div v-else class="co-build-shell" :class="{ 'is-tablet': bookmark.isTablet, 'is-personal': !isRoot && !isGuest }">
      <div class="co-build-panel">
        <header class="co-build-hero">
          <h1>{{ t('coBuild.title') }}</h1>
          <p>{{ t('coBuild.intro') }}</p>
        </header>
        <div class="co-build-columns">
          <div class="co-build-main">
            <CoBuildAdminList v-if="view === 'all'" @back="goBack" />
            <CoBuildBoard v-else @suggest="openForm" />
          </div>
          <aside class="co-build-rail">
            <div class="co-build-rail__inner" :class="{ 'is-expanded': browsing.requestsOpen }">
              <h2 v-if="isRoot || isGuest">
                {{ t(isRoot ? 'coBuild.toReview' : 'coBuild.myRequests') }}
                <span v-if="isRoot && pending.total" class="co-build-badge">{{ pending.total }}</span>
              </h2>
              <template v-if="isGuest">
                <p class="co-build-note">{{ t('coBuild.guestHint') }}</p>
                <BButton type="soft" class="co-build-create" @click="login">{{ t('coBuild.login') }}</BButton>
              </template>
              <template v-else>
                <BButton type="primary" class="co-build-create" @click="openForm()">
                  <SvgIcon :src="icon.common.plus" size="17" />{{ formLabel }}
                </BButton>
                <CoBuildPersonal v-if="!isRoot" @scope="switchScope" />
                <template v-else>
                  <CoBuildRequestList
                    v-model:expanded="browsing.requestsOpen"
                    :limit="5"
                    :list="pending"
                    @more="lists.pending.load(true)"
                    @retry="lists.pending.retry"
                  />
                  <p v-if="pending.loaded && !pending.failed && !pending.items.length" class="co-build-note">{{
                    t('coBuild.toReviewEmpty')
                  }}</p>
                </template>
              </template>
              <BButton
                v-if="isRoot"
                type="text"
                trailing-chevron
                class="co-build-all"
                :class="{ 'is-current': view === 'all' }"
                @click="openView('all')"
                >{{ t('coBuild.allRequests') }}</BButton
              >
              <CoBuildTalk />
            </div>
          </aside>
        </div>
      </div>
    </div>
    <FeatureRequestFormModal
      v-model:visible="formVisible"
      :initial-title="initialTitle"
      :mode="isRoot ? 'plan' : 'user'"
      @saved="handleSaved"
    />
  </main>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
  import type { PersonalScope } from '@/api/featureRequestApi';
  import CoBuildPersonal from './CoBuildPersonal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { restoreScrollTop } from '@/utils/scrollContainer';
  import CoBuildAdminList from './CoBuildAdminList.vue';
  import CoBuildBoard from './CoBuildBoard.vue';
  import CoBuildRequestList from './CoBuildRequestList.vue';
  import CoBuildTalk from './CoBuildTalk.vue';
  import FeatureRequestFormModal from './FeatureRequestFormModal.vue';
  import { logCoBuild, useCoBuildLogin } from './coBuildActions';
  import { useCoBuildLists, type CoBuildView } from './useCoBuildLists';

  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const lists = useCoBuildLists();
  const requireLogin = useCoBuildLogin();
  const { browsing } = lists;
  const initialTitle = ref('');
  const pending = lists.pending.state;
  const pageRef = ref<HTMLElement | null>(null);
  const scrollRef = ref<HTMLElement | null>(null);
  const formVisible = ref(false);
  useDensityScrollAnchor(pageRef);
  useDensityScrollAnchor(scrollRef);

  const isMobile = computed(() => bookmark.isMobile);
  const isGuest = computed(() => !user.id || user.role === 'visitor');
  const isRoot = computed(() => user.role === 'root');
  // 桌面右栏一直显示「我的建议」，只有手机需要单独一页。
  const view = computed<CoBuildView>(() => {
    if (route.query.view === 'all' && isRoot.value) return 'all';
    return route.query.view === 'mine' && isMobile.value && !isGuest.value ? 'mine' : 'board';
  });
  const mobileTitle = computed(() => {
    if (view.value === 'all') return t('coBuild.allRequests');
    return t(view.value === 'mine' ? 'coBuild.myRequests' : 'coBuild.title');
  });
  const formLabel = computed(() => {
    if (isGuest.value) return t('coBuild.loginToSubmit');
    return t(isRoot.value ? 'coBuild.publishPlan' : 'coBuild.submit');
  });
  const findProps = computed(() => ({
    'aria-label': t('coBuild.searchPlaceholder'),
    'aria-expanded': browsing.adminFinding,
  }));

  const openView = (next: CoBuildView) => router.push({ path: '/co-build', query: { view: next } });
  function goBack() {
    if (view.value !== 'board') returnToPreviousPage(router, '/co-build', '/co-build');
    else returnToPreviousPage(router, isMobile.value ? '/personCenter' : '/home');
  }
  useMobileTopBar(['coBuild'], {
    title: () => mobileTitle.value,
    onBack: goBack,
    ownTopBar: true,
    showNotification: false,
  });
  function toggleFind() {
    browsing.adminFinding = !browsing.adminFinding;
    if (!browsing.adminFinding) browsing.adminKeyword = '';
  }
  const login = () => bookmark.openAuthModal('登录', 'co_build', route.fullPath);
  function openForm(title = '') {
    if (requireLogin('co_build')) return;
    initialTitle.value = title;
    formVisible.value = true;
  }
  function switchScope(scope: PersonalScope) {
    lists.selectScope(scope);
    void lists.mine.load();
    if (view.value === 'mine') scrollRef.value?.scrollTo({ top: 0 });
  }

  function refresh(entry = false) {
    if (view.value === 'all') return void lists.openAdmin();
    if (view.value === 'board') lists.refreshBoard(entry);
    if (isRoot.value) {
      if (!entry || !lists.pending.state.loading) void lists.pending.load();
    } else if (!isGuest.value && (!isMobile.value || view.value === 'mine') && (!entry || !lists.mine.state.loading)) {
      void lists.mine.load();
    }
  }
  function handleSaved() {
    if (!isRoot.value) {
      lists.selectScope('mine');
      browsing.requestsOpen = false;
      if (view.value === 'mine') scrollRef.value?.scrollTo({ top: 0 });
    }
    // 手机首页看不到自己的建议，提交后带到那一页。
    if (isMobile.value && !isRoot.value && view.value !== 'mine') void openView('mine');
    else refresh();
  }

  // 从详情返回时恢复原来的位置；重新进入时从头开始看。
  const isReturning = () => typeof router.options.history.state.forward === 'string';
  if (lists.claim(user.id, user.role) || !isReturning()) lists.resetBrowsing();
  const scroller = () => (isMobile.value ? scrollRef.value : pageRef.value);
  function saveScroll() {
    const element = scroller();
    if (element) browsing.scroll[view.value] = element.scrollTop;
  }
  function restoreScroll() {
    const element = scroller();
    if (element) restoreScrollTop(element, isReturning() ? browsing.scroll[view.value] : 0);
  }
  onBeforeRouteUpdate(saveScroll);
  onBeforeRouteLeave(saveScroll);
  watch(view, () => nextTick(restoreScroll));

  // 换账号或身份后先清空，再按新身份读取。
  watch(
    [() => user.id, () => user.role, view, isMobile],
    ([userId, role]) => {
      if (lists.claim(userId, role)) formVisible.value = false;
      refresh(true);
    },
    { immediate: true },
  );
  onMounted(() => {
    restoreScroll();
    logCoBuild('查看需求看板');
  });
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-page {
    .co-build-tokens();
    height: 100%;
    overflow: auto;
  }
  html[data-theme='night'] .co-build-page {
    .co-build-tokens-night();
  }
  .co-build-shell {
    .co-build-shell();
  }
  .co-build-panel {
    .scene-panel();
  }
  .co-build-hero {
    .scene-hero();
  }
  .co-build-panel > .co-build-hero {
    .scene-hero-desktop();
    &::before {
      background-size: auto 100%;
    }
    height: var(--ui-layout-146, 146px);
    // 面板不裁切内容，右栏才能吸顶；头图自己跟随面板圆角。
    overflow: hidden;
    border-radius: 19px 19px 0 0;
  }
  @media (max-height: 800px) {
    .co-build-shell {
      padding-top: var(--ui-space-12, 12px);
    }
    .co-build-panel > .co-build-hero {
      .scene-hero-short();
    }
  }
  .co-build-columns {
    .co-build-columns();
  }
  .co-build-main {
    .co-build-main();
  }
  .co-build-rail {
    .co-build-rail();
  }
  .co-build-rail__inner {
    .co-build-rail-inner();
  }
  // 展开后可能比窗口还高，改为随页面滚动。
  .co-build-rail__inner.is-expanded {
    position: static;
  }
  .co-build-rail h2 {
    .co-build-rail-title();
  }
  .co-build-badge {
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
  .co-build-create.b_btn {
    gap: var(--ui-space-7, 7px);
    width: calc(100% - 2 * var(--ui-space-12, 12px));
    height: var(--ui-control-42, 42px);
    margin: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    border-radius: 12px;
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
  }
  .co-build-note {
    margin: 0;
    padding: 0 var(--ui-space-12, 12px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
  }
  h2 + .co-build-note {
    padding-block: var(--ui-space-6, 6px);
  }
  .co-build-all.b_btn {
    margin: var(--ui-space-8, 8px) 0 0 var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    font-weight: var(--scene-strong);
  }
  // 已经在这一页时保留位置，切换不移动下方内容。
  .co-build-all.b_btn.is-current {
    visibility: hidden;
  }

  .co-build-shell.is-personal {
    .co-build-columns {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-330, 330px);
    }
    .co-build-rail__inner {
      padding-inline: var(--ui-space-26, 26px);
    }
    .co-build-create.b_btn {
      width: 100%;
      margin: 0 0 var(--ui-space-20, 20px);
    }
    .co-build-rail :deep(.co-build-talk.b_btn) {
      margin-top: 0;
      padding-inline: 0;
    }
    @media (max-height: 800px) {
      .co-build-main,
      .co-build-rail__inner {
        padding-top: var(--ui-space-23, 23px);
      }
    }
  }
  .co-build-shell.is-tablet {
    .co-build-rail__inner {
      padding-inline: var(--ui-space-16, 16px);
    }
    .co-build-columns {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-250, 250px);
    }
    .co-build-main,
    .co-build-hero {
      padding-inline: var(--ui-space-24, 24px);
    }
    .co-build-hero p {
      max-width: 52%;
    }
  }

  .co-build-page.is-mobile {
    .co-build-mobile();

    // 导航栏与插画共用同一块渐变，白色内容从插画下方接上。
    &.is-wash {
      background: var(--scene-wash);
    }
    .co-build-scroll {
      .co-build-scroll();
    }
    .co-build-hero {
      .scene-hero-mobile(~'min(var(--ui-layout-410, 410px), 91vw)');
      height: var(--ui-layout-100, 100px);
      &::before {
        bottom: calc(0px - var(--ui-space-10, 10px));
      }
    }
    .co-build-sheet {
      .scene-sheet();
      padding-top: var(--ui-space-15, 15px);
      padding-bottom: var(--ui-space-24, 24px);
    }
    .co-build-dock {
      .co-build-dock();
    }
    .co-build-dock .b_btn {
      gap: var(--ui-space-7, 7px);
      height: var(--ui-control-46, 46px);
      border-radius: 12px;
      font-size: var(--ui-font-15, 15px);
      font-weight: var(--scene-strong);
    }
    .co-build-entry.b_btn {
      gap: var(--ui-space-5, 5px);
      min-height: var(--ui-control-44, 44px);
      font-weight: var(--scene-strong);
    }
    .co-build-find.b_btn {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      color: var(--workspace-muted);
    }
    .co-build-sheet :deep(.co-build-talk.b_btn) {
      margin-top: var(--ui-space-12, 12px);
      padding-inline: 0;
    }
    .co-build-mobile-list {
      padding: 0 var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    }
    .co-build-mobile-admin {
      padding: 0 var(--ui-space-16, 16px) calc(var(--ui-space-20, 20px) + env(safe-area-inset-bottom));
    }
  }
</style>
