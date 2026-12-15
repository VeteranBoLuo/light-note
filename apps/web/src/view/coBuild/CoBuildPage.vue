<template>
  <div ref="pageRef" class="co-build-page" :class="{ 'is-mobile': bookmark.isMobile }" v-auto-scrollbar>
    <header v-if="bookmark.isMobile" class="mobile-heading">
      <BButton icon-only class="mobile-back" :aria-label="t('common.back')" @click="goBack">
        <SvgIcon :src="icon.arrow_left" size="20" />
      </BButton>
      <h1>{{ t('coBuild.mobileTitle') }}</h1>
      <div v-if="isRoot" class="mobile-actions">
        <BActionMenu
          :items="officialActions"
          placement="bottom-right"
          :aria-label="t('coBuild.moreActions')"
          @select="openSubmit(true)"
        >
          <BButton icon-only class="mobile-more" :aria-label="t('coBuild.moreActions')">
            <SvgIcon :src="icon.common.more" size="20" />
          </BButton>
        </BActionMenu>
      </div>
    </header>

    <main class="co-build-shell">
      <header class="page-heading">
        <div class="heading-copy">
          <h1 v-if="!bookmark.isMobile">{{ t('coBuild.title') }}</h1>
          <p>{{ t('coBuild.boardSubtitle') }}</p>
          <p v-if="isVisitor" class="visitor-hint">{{ t('coBuild.visitorHint') }}</p>
        </div>
        <div class="heading-actions">
          <BButton v-if="canContact" class="contact-button" :loading="contactBusy" @click="contactDeveloper">
            <SvgIcon v-if="!contactBusy" :src="icon.ai.conversations" size="16" aria-hidden="true" />
            {{ t('communityDirect.contactDeveloper') }}
          </BButton>
          <BButton type="primary" @click="startSubmit">
            <SvgIcon :src="icon.common.plus" size="16" aria-hidden="true" />{{ submitLabel }}
          </BButton>
          <BButton v-if="isRoot && !bookmark.isMobile" class="official-button" @click="openSubmit(true)">
            <SvgIcon :src="icon.coBuild.official" size="16" aria-hidden="true" />{{ t('coBuild.submitOfficial') }}
          </BButton>
        </div>
      </header>

      <section class="board-section" :aria-label="t('coBuild.publicTab')">
        <div class="board-navigation">
          <BTabs v-model:active-tab="activeTab" variant="line" :options="tabOptions" @change="changeTab" />
          <BInput
            v-if="showFilters"
            v-model:value="filters.keyword"
            class="filter-search"
            clearable
            :aria-label="t('coBuild.boardSearchPlaceholder')"
            :placeholder="t('coBuild.boardSearchPlaceholder')"
            @input="scheduleSearch"
            @enter="applyFilters"
          >
            <template #prefix><SvgIcon :src="icon.navigation.search" size="16" /></template>
          </BInput>
        </div>
        <p v-if="activeTab === 'mine'" class="mine-hint">{{ t('coBuild.myPendingHint') }}</p>

        <div v-if="showFilters" class="filter-row">
          <BTabs
            v-if="activeTab === 'public'"
            v-model:active-tab="filters.progressStatus"
            class="progress-filters"
            variant="pill"
            :options="progressTabs"
            :aria-label="t('coBuild.allProgress')"
            @change="applyFilters"
          >
            <template #label="{ tab }">
              <span class="progress-filter-label">
                <span class="filter-dot" :class="`is-${tab.key || 'all'}`" aria-hidden="true" />{{ tab.label }}
              </span>
            </template>
          </BTabs>
          <div class="filter-selects">
            <template v-if="activeTab === 'public'">
              <BSelect
                variant="compact"
                :leading-icon="icon.cloudSpace.filter"
                :highlighted="!!filters.category"
                v-model:value="filters.category"
                :options="categoryFilterOptions"
                :placeholder="t('coBuild.allCategory')"
                :aria-label="t('coBuild.categoryLabel')"
                @change="applyFilters"
              />
              <BSelect
                variant="compact"
                :leading-icon="icon.cloudSpace.sort"
                :highlighted="filters.sort !== 'updated'"
                v-model:value="filters.sort"
                :options="sortOptions"
                :aria-label="t('coBuild.sortLabel')"
                @change="applyFilters"
              />
            </template>
            <template v-else>
              <BSelect
                variant="compact"
                :leading-icon="icon.cloudSpace.filter"
                :highlighted="!!filters.moderationStatus"
                v-model:value="filters.moderationStatus"
                :options="moderationFilterOptions"
                :placeholder="t('coBuild.allModeration')"
                :aria-label="t('coBuild.allModeration')"
                @change="applyFilters"
              />
              <BSelect
                variant="compact"
                :leading-icon="icon.cloudSpace.filter"
                :highlighted="!!filters.progressStatus"
                v-model:value="filters.progressStatus"
                :options="progressFilterOptions"
                :placeholder="t('coBuild.allProgress')"
                :aria-label="t('coBuild.allProgress')"
                @change="applyFilters"
              />
            </template>
          </div>
        </div>

        <div v-if="loadError" class="load-error" role="alert">
          <span>{{ t('coBuild.loadFailed') }}</span>
          <BButton type="text" :loading="loading" @click="loadData()">{{ t('coBuild.retry') }}</BButton>
        </div>

        <div class="board-content" :aria-busy="loading">
          <div v-if="loading && !items.length" class="board-loading" role="status" :aria-label="t('common.loading')">
            <div v-for="index in 4" :key="index" class="loading-row" aria-hidden="true"><i /><span /><span /></div>
          </div>
          <div v-else-if="items.length" class="request-list">
            <article
              v-for="item in items"
              :key="item.id"
              class="request-row"
              :class="{ 'has-vote': item.moderationStatus === 'published' }"
            >
              <BButton
                v-if="item.moderationStatus === 'published'"
                icon-only
                class="vote-button"
                :class="{ 'is-voted': Boolean(item.viewerVoted) }"
                :loading="votingIds.has(item.id)"
                :disabled="loading"
                :aria-pressed="Boolean(item.viewerVoted)"
                :aria-label="
                  t(item.viewerVoted ? 'coBuild.unvoteRequest' : 'coBuild.voteRequest', {
                    title: item.title,
                    count: item.voteCount || 0,
                  })
                "
                @click="toggleVote(item)"
              >
                <span class="vote-content">
                  <SvgIcon :src="item.viewerVoted ? icon.coBuild.vote : icon.coBuild.voteOutline" size="15" />
                  <b>{{ item.voteCount || 0 }}</b>
                </span>
              </BButton>
              <div class="request-body">
                <h2
                  ><RouterLink class="request-link" :to="`/co-build/${item.id}`">{{ item.title }}</RouterLink></h2
                >
                <div class="request-meta">
                  <span
                    v-if="item.sourceType === 'official' || activeTab !== 'public'"
                    class="co-build-source"
                    :class="{ 'is-official': item.sourceType === 'official' }"
                  >
                    <SvgIcon v-if="item.sourceType === 'official'" :src="icon.coBuild.official" size="13" />
                    {{ t(item.sourceType === 'official' ? 'coBuild.sourceOfficial' : 'coBuild.sourceUser') }}
                  </span>
                  <span class="co-build-category" :data-category="item.category">{{
                    t(`coBuild.category.${item.category}`)
                  }}</span>
                  <span v-if="activeTab !== 'public'" class="co-build-moderation">{{
                    t(`coBuild.moderation.${item.moderationStatus}`)
                  }}</span>
                  <time class="updated-time" :datetime="item.updateTime">{{
                    t('coBuild.updatedAt', { time: formatTime(item.updateTime) })
                  }}</time>
                </div>
                <p class="request-content">{{ item.content }}</p>
                <p v-if="item.developerReply" class="reply-preview">
                  <strong>{{ t('coBuild.developerReply') }}</strong>
                  <span>{{ item.developerReply }}</span>
                </p>
              </div>
              <div class="row-status">
                <span class="co-build-status" :class="`is-${item.progressStatus}`">{{
                  t(`coBuild.progress.${item.progressStatus}`)
                }}</span>
                <SvgIcon v-if="!bookmark.isMobile" :src="icon.arrow_right" size="14" aria-hidden="true" />
              </div>
            </article>
          </div>
          <div v-else-if="!loadError" class="board-empty">
            <span class="empty-icon" aria-hidden="true">
              <SvgIcon :src="hasFilters ? icon.navigation.search : icon.coBuild.board" size="18" />
            </span>
            <h2>{{ emptyTitle }}</h2>
            <p>{{ emptyDescription }}</p>
            <BButton v-if="hasFilters" type="text" @click="clearFilters">{{ t('coBuild.clearFilters') }}</BButton>
          </div>
        </div>

        <footer v-if="total > 0" class="board-footer">
          <span v-if="total <= pageSize && pageSize === defaultPageSize">{{ t('coBuild.resultCount', { count: total }) }}</span>
          <BPagination
            v-else
            :current="currentPage"
            :page-size="pageSize"
            :total="total"
            @page-change="changePage"
            @size-change="changePageSize"
          />
        </footer>
      </section>
    </main>
    <FeatureRequestFormModal v-model:visible="submitVisible" :official="submitOfficial" @saved="handleSaved" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getDirectContact } from '@/api/communityDirectApi';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import { RouterLink, useRouter } from 'vue-router';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BPagination from '@/components/base/BasicComponents/BPagination.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import FeatureRequestFormModal from './FeatureRequestFormModal.vue';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import {
    listAdminFeatureRequests,
    listMyFeatureRequests,
    listPublicFeatureRequests,
    normalizeFeatureRequestSummary,
    toggleFeatureRequestVote,
    type FeatureRequestCategory,
    type FeatureRequestItem,
    type FeatureRequestListResult,
    type FeatureRequestModerationStatus,
    type FeatureRequestProgressStatus,
  } from '@/api/featureRequestApi';
  import { recordOperation } from '@/api/commonApi';

  type BoardTab = 'public' | 'mine' | 'admin';
  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const chatUnread = useCommunityChatUnread();
  const pageRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(pageRef);
  const goBack = () => returnToPreviousPage(router, '/personCenter');
  useMobileTopBar(['coBuild'], {
    title: () => t('coBuild.title'),
    onBack: goBack,
    ownTopBar: true,
    showNotification: false,
  });
  const isVisitor = computed(() => user.role === 'visitor');
  const isRoot = computed(() => user.role === 'root');
  const contactBusy = ref(false);
  const rootCanContact = ref(false);
  const canContact = computed(() => !user.adminContext && (!isRoot.value || rootCanContact.value));
  let contactGeneration = 0;
  watch(
    () => [user.id, user.role, user.adminContext?.id],
    async () => {
      const generation = ++contactGeneration;
      rootCanContact.value = false;
      contactBusy.value = false;
      if (!isRoot.value || user.adminContext) return;
      const result = await getDirectContact().catch(() => null);
      if (generation === contactGeneration) rootCanContact.value = Boolean(result?.data?.userPublicId);
    },
    { immediate: true },
  );

  async function contactDeveloper() {
    if (!canContact.value || contactBusy.value) return;
    if (isVisitor.value) {
      bookmark.openAuthModal('登录', 'co_build');
      return;
    }

    const generation = contactGeneration;
    const sourcePath = router.currentRoute.value.fullPath;
    const isCurrent = () =>
      generation === contactGeneration && pageActive && router.currentRoute.value.fullPath === sourcePath;
    contactBusy.value = true;
    try {
      const { data } = await getDirectContact();
      if (!isCurrent()) return;
      const peer = data?.userPublicId;
      if (!peer) throw new Error('CONTACT_UNAVAILABLE');
      chatUnread.restoreDirectConversationOnOpen(peer);
      const failure = await router.push({
        path: '/community/chat',
        query: { peer, from: 'co-build' },
      });
      if (failure) throw failure;
    } catch {
      if (isCurrent()) message.error(t('communityDirect.contactFailed'));
    } finally {
      if (generation === contactGeneration) contactBusy.value = false;
    }
  }

  const submitLabel = computed(() => t(isVisitor.value ? 'coBuild.loginToSubmit' : 'coBuild.submit'));
  const officialActions = computed(() => [
    { key: 'official', label: t('coBuild.submitOfficial'), icon: icon.coBuild.official },
  ]);
  const activeTab = ref<BoardTab>('public');
  const loading = ref(false);
  const loadError = ref(false);
  const items = ref<FeatureRequestItem[]>([]);
  const total = ref(0);
  const currentPage = ref(1);
  const defaultPageSize = 12;
  const pageSize = ref(defaultPageSize);
  const summary = ref<Record<FeatureRequestProgressStatus, number> | null>(null);
  const filters = reactive({
    keyword: '',
    category: '',
    progressStatus: '',
    moderationStatus: '',
    sort: 'updated' as 'updated' | 'newest' | 'popular',
  });
  const submitVisible = ref(false);
  const submitOfficial = ref(false);
  const votingIds = ref(new Set<string>());
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  let loadGeneration = 0;
  let pageActive = true;

  const categoryKeys: FeatureRequestCategory[] = ['bookmark', 'note', 'cloud', 'tag', 'ai', 'experience', 'other'];
  const progressKeys: FeatureRequestProgressStatus[] = ['evaluating', 'planned', 'in_progress', 'released', 'declined'];
  const moderationKeys: FeatureRequestModerationStatus[] = [
    'pending_review',
    'published',
    'rejected',
    'merged',
    'hidden',
  ];
  const tabOptions = computed(() => [
    { key: 'public', label: t('coBuild.publicTab') },
    ...(!isVisitor.value ? [{ key: 'mine', label: t('coBuild.mineTab') }] : []),
    ...(isRoot.value ? [{ key: 'admin', label: t('coBuild.adminTab') }] : []),
  ]);
  const publicCount = computed(() =>
    summary.value ? Object.values(summary.value).reduce((sum, count) => sum + count, 0) : null,
  );
  const progressTabs = computed(() => [
    { key: '', label: t('coBuild.all'), badge: publicCount.value || undefined },
    ...progressKeys.map((key) => ({
      key,
      label: t(`coBuild.progress.${key}`),
      badge: summary.value?.[key] || undefined,
    })),
  ]);
  const categoryFilterOptions = computed(() => [
    { value: '', label: t('coBuild.allCategory') },
    ...categoryKeys.map((value) => ({ value, label: t(`coBuild.category.${value}`) })),
  ]);
  const progressFilterOptions = computed(() => [
    { value: '', label: t('coBuild.allProgress') },
    ...progressKeys.map((value) => ({ value, label: t(`coBuild.progress.${value}`) })),
  ]);
  const moderationFilterOptions = computed(() => [
    { value: '', label: t('coBuild.allModeration') },
    ...moderationKeys.map((value) => ({ value, label: t(`coBuild.moderation.${value}`) })),
  ]);
  const sortOptions = computed(() => [
    { value: 'updated', label: t('coBuild.sortUpdated') },
    { value: 'newest', label: t('coBuild.sortNewest') },
    { value: 'popular', label: t('coBuild.sortPopular') },
  ]);
  const hasFilters = computed(() =>
    Boolean(filters.keyword.trim() || filters.category || filters.progressStatus || filters.moderationStatus),
  );
  const showFilters = computed(
    () =>
      activeTab.value === 'admin' ||
      (activeTab.value === 'public' &&
        (publicCount.value !== 0 || hasFilters.value || total.value > 0 || items.value.length > 0)),
  );
  const emptyTitle = computed(() =>
    t(
      hasFilters.value || activeTab.value === 'admin'
        ? 'coBuild.empty'
        : activeTab.value === 'mine'
          ? 'coBuild.mineEmpty'
          : 'coBuild.publicEmpty',
    ),
  );
  const emptyDescription = computed(() =>
    t(
      hasFilters.value || activeTab.value === 'admin'
        ? 'coBuild.emptyDesc'
        : activeTab.value === 'mine'
          ? 'coBuild.mineEmptyDesc'
          : 'coBuild.publicEmptyDesc',
    ),
  );

  async function loadData() {
    if (!pageActive) return;
    const generation = ++loadGeneration;
    const tab = activeTab.value;
    const account = user.id;
    const role = user.role;
    const query = { currentPage: currentPage.value, pageSize: pageSize.value };
    const filterSnapshot = { ...filters };
    const isCurrent = () => generation === loadGeneration && account === user.id && role === user.role;
    loading.value = true;
    loadError.value = false;
    try {
      const res =
        tab === 'mine'
          ? await listMyFeatureRequests(query)
          : tab === 'admin'
            ? await listAdminFeatureRequests({
                ...query,
                filters: {
                  keyword: filterSnapshot.keyword,
                  moderationStatus: filterSnapshot.moderationStatus,
                  progressStatus: filterSnapshot.progressStatus,
                },
              })
            : await listPublicFeatureRequests({
                ...query,
                filters: {
                  keyword: filterSnapshot.keyword,
                  category: filterSnapshot.category,
                  progressStatus: filterSnapshot.progressStatus,
                  sort: filterSnapshot.sort,
                },
              });
      if (!isCurrent()) return;
      if (res?.status !== 200) {
        loadError.value = true;
        return;
      }
      const data = res.data as FeatureRequestListResult;
      items.value = data.items || [];
      total.value = Number(data.total || 0);
      if (tab === 'public') summary.value = normalizeFeatureRequestSummary(data.summary);
    } catch {
      if (isCurrent()) loadError.value = true;
    } finally {
      if (isCurrent()) loading.value = false;
    }
  }
  function cancelSearch() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = null;
  }
  function resetAndLoad() {
    cancelSearch();
    currentPage.value = 1;
    items.value = [];
    total.value = 0;
    void loadData();
  }
  function changeTab() {
    Object.assign(filters, { keyword: '', category: '', progressStatus: '', moderationStatus: '' });
    resetAndLoad();
  }
  function scheduleSearch() {
    cancelSearch();
    // Invalidate an in-flight query immediately, not only when the debounce expires.
    ++loadGeneration;
    searchTimer = setTimeout(resetAndLoad, 350);
  }
  function applyFilters() {
    resetAndLoad();
  }
  function clearFilters() {
    Object.assign(filters, { keyword: '', category: '', progressStatus: '', moderationStatus: '' });
    resetAndLoad();
  }
  function returnToBoard() {
    pageRef.value?.scrollTo?.({ top: 0, behavior: 'auto' });
  }
  function changePage(page: number) {
    returnToBoard();
    cancelSearch();
    currentPage.value = page;
    items.value = [];
    void loadData();
  }
  function changePageSize(size: number) {
    returnToBoard();
    pageSize.value = size;
    resetAndLoad();
  }
  function openRegister() {
    bookmark.openAuthModal('注册', 'co_build');
    recordOperation({ module: '共建轻笺', operation: '游客点击注册后提建议' });
  }
  function startSubmit() {
    if (isVisitor.value) openRegister();
    else openSubmit(false);
  }
  function openSubmit(official: boolean) {
    if (isVisitor.value) {
      openRegister();
      return;
    }
    if (official && !isRoot.value) return;
    submitOfficial.value = official;
    submitVisible.value = true;
  }
  function handleSaved() {
    if (isVisitor.value || (submitOfficial.value && !isRoot.value)) return;
    if (submitOfficial.value) {
      resetAndLoad();
    } else {
      activeTab.value = 'mine';
      changeTab();
    }
  }
  async function toggleVote(item: FeatureRequestItem) {
    if (isVisitor.value) {
      openRegister();
      return;
    }
    if (loading.value || votingIds.value.has(item.id)) return;
    const account = user.id;
    const role = user.role;
    const queryGeneration = loadGeneration;
    votingIds.value.add(item.id);
    try {
      const res = await toggleFeatureRequestVote(item.id);
      if (res?.status !== 200 || user.id !== account || user.role !== role) return;
      if (queryGeneration !== loadGeneration && pageActive) {
        if (searchTimer) {
          currentPage.value = 1;
          cancelSearch();
        }
        await loadData();
      } else {
        const current = items.value.find((row) => row.id === item.id);
        if (current) {
          current.viewerVoted = Boolean(res.data?.voted);
          current.voteCount = Number(res.data?.voteCount || 0);
        }
      }
      if (user.id !== account || user.role !== role) return;
      recordOperation({
        module: '共建轻笺',
        operation: `${res.data?.voted ? '支持需求' : '取消支持需求'}【${item.title.slice(0, 40)}】`,
      });
    } catch {
      /* The request layer presents write failures. */
    } finally {
      votingIds.value.delete(item.id);
    }
  }
  function formatTime(value: string) {
    if (!value) return '--';
    const date = new Date(value.replace(' ', 'T'));
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(date);
  }
  watch(
    () => [user.id, user.role],
    () => {
      if ((activeTab.value === 'admin' && !isRoot.value) || isVisitor.value) activeTab.value = 'public';
      submitVisible.value = false;
      summary.value = null;
      changeTab();
    },
  );
  onMounted(() => {
    void loadData();
    recordOperation({ module: '共建轻笺', operation: '查看需求看板' });
  });
  onActivated(() => {
    if (!pageActive) {
      pageActive = true;
      void loadData();
    }
  });
  onDeactivated(() => {
    pageActive = false;
    if (contactBusy.value) {
      ++contactGeneration;
      contactBusy.value = false;
    }
    ++loadGeneration;
    loading.value = false;
    cancelSearch();
  });
  onBeforeUnmount(() => {
    ++contactGeneration;
    pageActive = false;
    ++loadGeneration;
    cancelSearch();
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) './coBuildShared.less';
  .co-build-page {
    .workspace-panel-backdrop();
    .co-build-semantics();
    height: 100%;
    overflow: auto;
    color: var(--workspace-text);
  }
  .co-build-shell {
    width: 100%;
    max-width: calc(var(--ui-layout-900, 900px) + 2 * var(--ui-space-24, 24px));
    margin: 0 auto;
    padding: var(--ui-space-24, 24px) var(--ui-space-24, 24px) var(--ui-space-32, 32px);
    box-sizing: border-box;
  }
  .page-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-18, 18px);
  }
  .heading-copy {
    flex: 1 1 var(--ui-layout-240, 240px);
    min-width: 0;
  }
  .heading-copy h1 {
    margin: 0 0 var(--ui-space-4, 4px);
    font-size: var(--ui-font-26, 26px);
    line-height: 1.3;
  }
  .heading-copy p {
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
  }
  .heading-copy .visitor-hint {
    margin-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
  }
  .heading-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .heading-actions .b_btn {
    gap: var(--ui-space-6, 6px);
    height: var(--ui-control-36, 36px);
    line-height: 1.4;
    padding-inline: var(--ui-space-12, 12px);
    font-weight: 600;
  }
  .contact-button.b_btn {
    border: 1px solid var(--workspace-purple-text);
    border-color: color-mix(in srgb, var(--workspace-purple-text) 42%, var(--workspace-purple-selected));
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .official-button {
    border: 1px solid var(--workspace-border);
    background: var(--workspace-content);
  }
  .official-button > :first-child {
    color: var(--warning-color);
  }
  .board-section {
    .workspace-content-surface();
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    padding: 0 var(--ui-space-18, 18px);
  }
  .board-navigation {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .board-navigation :deep(.tab-container.is-line) {
    width: fit-content;
    gap: var(--ui-space-12, 12px);
    margin: 0;
    padding: 0;
    border-bottom: 0;
  }
  .board-navigation :deep(.tab) {
    padding: var(--ui-space-13, 13px) var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
  }
  .board-navigation :deep(.tab.is-active) {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .filter-search {
    align-self: center;
    width: var(--ui-layout-220, 220px);
    min-width: 0;
    margin-block: var(--ui-space-6, 6px);
  }
  .filter-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px) 0;
    border-bottom: 1px solid var(--workspace-divider);
  }
  .progress-filters {
    flex-wrap: wrap;
    max-width: 100%;
  }
  .progress-filters :deep(.tab) {
    min-height: var(--ui-control-32, 32px);
    padding: var(--ui-space-4, 4px) var(--ui-space-7, 7px);
    font-size: var(--ui-font-13, 13px);
  }
  .progress-filters :deep(.tab.is-active) {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    box-shadow: none;
  }
  .progress-filters :deep(.tab-badge),
  .progress-filters :deep(.tab.is-active .tab-badge) {
    min-width: auto;
    padding: 0;
    background: transparent;
    color: inherit;
    font-variant-numeric: tabular-nums;
  }
  .mine-hint {
    margin: 0;
    padding: var(--ui-space-12, 12px) 0;
    border-bottom: 1px solid var(--workspace-divider);
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .progress-filter-label {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .filter-dot {
    display: inline-block;
    flex: none;
    width: var(--ui-layout-6, 6px);
    height: var(--ui-layout-6, 6px);
    border-radius: 50%;
    background: var(--desc-color);
  }
  .filter-dot.is-all,
  .filter-dot.is-planned {
    background: var(--workspace-purple-text);
  }
  .filter-dot.is-in_progress {
    background: var(--info-color);
  }
  .filter-dot.is-released {
    background: var(--success-color);
  }
  .filter-selects {
    display: flex;
    gap: var(--ui-space-8, 8px);
    max-width: 100%;
    margin-inline-start: auto;
  }
  .filter-selects > * {
    width: var(--ui-layout-144, 144px);
    min-width: 0;
  }
  .filter-selects :deep(.select-trigger) {
    min-height: var(--ui-control-32, 32px);
    box-sizing: border-box;
    padding-inline-start: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
  }
  .request-row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    column-gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) 0;
  }
  .request-row.has-vote {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .request-row + .request-row {
    border-top: 1px solid var(--workspace-divider);
  }
  .request-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
  }
  .request-body h2 {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .request-link {
    color: var(--workspace-text);
    text-decoration: none;
  }
  .request-link::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 6px;
  }
  .request-link:focus-visible {
    outline: none;
  }
  .request-link:focus-visible::after {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .request-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
  }
  .request-content {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .reply-preview {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-2, 2px) 0 0;
    padding-inline-start: var(--ui-space-8, 8px);
    border-inline-start: 2px solid var(--workspace-divider);
    min-width: 0;
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
    line-height: 1.6;
  }
  .reply-preview strong {
    flex: none;
    color: var(--workspace-text);
    font-weight: 550;
  }
  .reply-preview > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--workspace-muted);
  }
  .row-status .co-build-status {
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
  }
  .updated-time {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }
  .vote-button.b_btn {
    position: relative;
    z-index: 1;
    align-self: start;
    width: auto;
    min-width: var(--ui-layout-44, 44px);
    height: var(--ui-control-44, 44px);
    padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    border: 1px solid var(--workspace-border);
    border-radius: 9px;
    color: var(--workspace-muted);
    background: var(--workspace-content);
  }
  .vote-content {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    line-height: 1.2;
    font-size: var(--ui-font-13, 13px);
  }
  .vote-button.is-voted {
    color: var(--workspace-purple-text);
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .board-footer {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: var(--ui-space-16, 16px) 0;
    border-top: 1px solid var(--workspace-divider);
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
  }
  .board-empty {
    min-height: var(--ui-layout-152, 152px);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    padding: var(--ui-space-20, 20px) var(--ui-space-8, 8px);
    text-align: center;
    box-sizing: border-box;
  }
  .empty-icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    margin-bottom: var(--ui-space-3, 3px);
    border-radius: 8px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .board-empty h2 {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
  }
  .board-empty p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
    color: var(--workspace-muted);
  }
  .load-error {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-20, 20px) 0;
    font-size: var(--ui-font-14, 14px);
    color: var(--danger-color);
  }
  .board-loading {
    display: grid;
  }
  .loading-row {
    display: grid;
    grid-template-columns: var(--ui-layout-44, 44px) minmax(0, 1fr);
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) 0;
    border-bottom: 1px solid var(--workspace-divider);
  }
  .loading-row i,
  .loading-row span {
    background: var(--workspace-hover);
    border-radius: 6px;
  }
  .loading-row i {
    grid-row: span 2;
    height: var(--ui-control-44, 44px);
  }
  .loading-row span {
    height: var(--ui-layout-18, 18px);
    width: 80%;
  }
  .loading-row span:last-child {
    width: 60%;
  }
  @media (hover: hover) and (pointer: fine) {
    .contact-button.b_btn:hover {
      border-color: var(--workspace-purple-text);
    }
    .request-row:hover .request-link {
      color: var(--workspace-purple-text);
    }
    .vote-button:hover {
      border-color: var(--workspace-purple-text);
    }
  }

  .is-mobile {
    background: linear-gradient(var(--workspace-content) var(--ui-layout-56, 56px), var(--workspace-canvas) var(--ui-layout-180, 180px));
    .co-build-shell {
      padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) var(--ui-space-32, 32px);
    }
    .mobile-heading {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      min-height: var(--ui-layout-56, 56px);
      padding: 0 var(--ui-space-12, 12px);
      background: var(--workspace-content);
      box-sizing: border-box;
    }
    .mobile-heading h1 {
      position: absolute;
      left: 50%;
      width: calc(100% - var(--ui-layout-120, 120px));
      transform: translateX(-50%);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      margin: 0;
      font-size: var(--ui-font-18, 18px);
      line-height: 1.4;
      text-align: center;
    }
    .mobile-back.b_btn,
    .mobile-more.b_btn {
      flex: none;
      width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
      padding: 0;
      background: transparent;
    }
    .mobile-actions {
      margin-inline-start: auto;
    }
    .page-heading {
      margin-bottom: var(--ui-space-14, 14px);
    }
    .heading-copy {
      flex-basis: 100%;
    }
    .heading-actions .b_btn {
      height: var(--ui-control-44, 44px);
    }
    .board-section {
      padding: 0 var(--ui-space-12, 12px);
    }
    .board-navigation {
      flex-direction: column;
      gap: 0;
    }
    .board-navigation :deep(.tab-container.is-line) {
      width: 100%;
      gap: 0;
    }
    .board-navigation :deep(.tab) {
      flex: 1;
      justify-content: center;
      padding: var(--ui-space-12, 12px) var(--ui-space-4, 4px);
      font-size: var(--ui-font-14, 14px);
    }
    .filter-search {
      width: 100%;
    }
    .progress-filters {
      flex-basis: 100%;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--ui-space-4, 4px);
    }
    .progress-filters :deep(.tab) {
      padding-inline: var(--ui-space-4, 4px);
      min-height: var(--ui-control-40, 40px);
      justify-content: center;
      flex-wrap: wrap;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .filter-selects {
      margin-inline-start: 0;
      flex: 1 1 100%;
    }
    .filter-selects > * {
      flex: 1;
    }
    .request-row {
      grid-template-columns: minmax(0, 1fr);
      column-gap: var(--ui-space-8, 8px);
      row-gap: var(--ui-space-5, 5px);
    }
    .request-row.has-vote {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .row-status {
      grid-column: -2 / -1;
    }
    .reply-preview {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }
    .reply-preview strong {
      margin-inline-end: var(--ui-space-6, 6px);
    }
    .reply-preview > span {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .board-footer :deep(.bpagination__pages) {
      max-width: 100%;
      flex-wrap: wrap;
      justify-content: center;
    }
  }
</style>
