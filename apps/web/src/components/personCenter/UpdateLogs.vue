<template>
  <main class="update-logs logs-container" :class="{ 'is-mobile': isMobile, 'is-tablet': isTablet }">
    <MobilePageHeader v-if="isMobile" :title="mobileTitle" @back="goBack">
      <template v-if="!reading">
        <BButton
          type="ghost"
          icon-only
          class="update-logs__icon update-logs__heart"
          :aria-label="t('entitlementStore.sponsor.title')"
          v-click-log="{ module: '更新日志', operation: '从更新日志打开支持轻笺' }"
          @click="openDonation"
        >
          <SvgIcon :src="icon.support.heart" size="18" aria-hidden="true" />
        </BButton>
        <BButton
          v-if="isRoot"
          type="ghost"
          icon-only
          class="update-logs__icon"
          :aria-label="t('changelog.newLog')"
          v-click-log="{ module: '更新日志', operation: '新建更新日志' }"
          @click="editLog()"
        >
          <SvgIcon :src="icon.common.plus" size="20" aria-hidden="true" />
        </BButton>
      </template>
    </MobilePageHeader>
    <header v-else class="update-logs__header">
      <h1 class="intro-title">{{ t('changelog.pageTitle') }}</h1>
      <BButton
        v-if="isTablet && published.length"
        type="secondary"
        class="update-logs__all"
        :leading-icon="icon.filterPanel.list"
        @click="directoryOpen = true"
      >
        {{ t('changelog.allVersions') }}
      </BButton>
      <span class="update-logs__spacer"></span>
      <BButton
        type="text"
        tone="muted"
        class="update-logs__support update-logs__heart"
        :leading-icon="icon.support.heart"
        v-click-log="{ module: '更新日志', operation: '从更新日志打开支持轻笺' }"
        @click="openDonation"
      >
        {{ t('entitlementStore.sponsor.title') }}
      </BButton>
      <BButton
        v-if="isRoot"
        type="primary"
        v-click-log="{ module: '更新日志', operation: '新建更新日志' }"
        @click="editLog()"
      >
        {{ t('changelog.newLog') }}
      </BButton>
    </header>

    <div v-if="!published.length && !groups.drafts.length" class="update-logs__state">
      <BLoading v-if="loading" delayed :loading="true" inline :title="t('common.loading')" />
      <div v-else-if="failed" role="alert">
        <p>{{ t('changelog.errorInfo') }}</p>
        <BButton type="secondary" @click="load">{{ t('common.retry') }}</BButton>
      </div>
      <p v-else>{{ t('changelog.empty') }}</p>
    </div>

    <template v-else>
      <aside v-if="!isTablet" v-show="!isMobile || !reading" class="update-logs__side">
        <UpdateLogDirectory ref="directoryRef" v-model:keyword="keyword" v-bind="directoryProps" @open="open" @edit="editLog" />
      </aside>
      <BDrawer
        v-else
        :open="directoryOpen"
        placement="left"
        width="min(400px, 88vw)"
        body-padding="var(--ui-space-12, 12px) 0 0 var(--ui-space-10, 10px)"
        :title="t('changelog.allVersions')"
        @close="directoryOpen = false"
      >
        <UpdateLogDirectory v-model:keyword="keyword" v-bind="directoryProps" @open="open" @edit="editLog" />
      </BDrawer>

      <div
        v-if="reading"
        ref="mainRef"
        v-auto-scrollbar
        class="update-logs__main"
        @scroll.passive="handleScroll"
      >
        <div v-if="failed" class="update-logs__notice" role="alert">
          {{ t('changelog.errorInfo') }}
          <BButton type="text" @click="load">{{ t('common.retry') }}</BButton>
        </div>
        <UpdateLogArchive
          v-if="archiveOpen"
          class="update-logs__content"
          :items="groups.archive"
          :target-id="isMobile ? target?.id : undefined"
          :keyword="highlight"
          :editable="isRoot"
          @edit="editLog"
        />
        <UpdateLogArticle
          v-else-if="rendered"
          :key="rendered.item.id"
          class="update-logs__content"
          :log="rendered"
          :mobile="isMobile"
          :latest="rendered.item.id === groups.entries[0]?.id"
        >
          <template #actions>
            <BButton
              type="ghost"
              icon-only
              class="update-logs__icon"
              :aria-label="t('changelog.copyLink')"
              :title="t('changelog.copyLink')"
              @click="copyLink(rendered.item)"
            >
              <SvgIcon :src="icon.noteDetail.toolbar.link" size="18" aria-hidden="true" />
            </BButton>
            <BButton
              v-if="isRoot"
              :type="isMobile ? 'ghost' : 'text'"
              tone="muted"
              :icon-only="isMobile"
              :leading-icon="isMobile ? undefined : icon.card_edit"
              :class="isMobile ? 'update-logs__icon' : 'update-logs__edit'"
              :aria-label="t('changelog.editLog')"
              v-click-log="{ module: '更新日志', operation: '编辑更新日志' }"
              @click="editLog(rendered.item.id)"
            >
              <SvgIcon v-if="isMobile" :src="icon.card_edit" size="16" aria-hidden="true" />
              <template v-else>{{ t('common.edit') }}</template>
            </BButton>
          </template>
          <template #footer>
            <nav v-if="newer || older" class="update-logs__siblings">
              <a v-if="newer" :href="hrefFor(newer.key)" @click="follow($event, newer.key)">
                <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
                <span
                  ><small>{{ t('changelog.newer') }}</small
                  >{{ newer.label }}</span
                >
              </a>
              <a v-if="older" class="is-older" :href="hrefFor(older.key)" @click="follow($event, older.key)">
                <span
                  ><small>{{ t('changelog.older') }}</small
                  >{{ older.label }}</span
                >
                <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
              </a>
            </nav>
          </template>
        </UpdateLogArticle>
        <div v-else class="update-logs__state">
          <BLoading v-if="loading || current" delayed :loading="true" inline :title="t('common.loading')" />
          <p v-else>{{ t('changelog.empty') }}</p>
        </div>
      </div>
    </template>

    <SupportDonationModal
      v-model:visible="donationVisible"
      :desktop="alipayDesktop"
      :alipay-available="donationAlipayAvailable"
      @alipay="donationProgress?.startDonation($event)"
    />
    <EntitlementPurchaseProgress
      v-if="donationOpened"
      ref="donationProgress"
      hide-trigger
      :alipay-desktop="alipayDesktop"
      :alipay-wap="donationWap"
      @view-orders="openPurchaseHistory"
    />
  </main>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import EntitlementPurchaseProgress from '@/components/support/EntitlementPurchaseProgress.vue';
  import SupportDonationModal from '@/view/entitlementStore/SupportDonationModal.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { getSupportCatalog } from '@/api/supportApi';
  import type { UpdateLogItem } from '@/api/updateLogApi';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { restoreScrollTop } from '@/utils/scrollContainer';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import {
    findUpdateLog,
    formatUpdateLogDate,
    keepMixedWords,
    UPDATE_LOG_ARCHIVE_KEY,
    updateLogKey,
    updateLogTitle,
  } from '@/utils/updateLogReading';
  import UpdateLogArchive from './updateLogs/UpdateLogArchive.vue';
  import UpdateLogArticle from './updateLogs/UpdateLogArticle.vue';
  import UpdateLogDirectory from './updateLogs/UpdateLogDirectory.vue';
  import { useRenderedUpdateLog, useUpdateLogs } from './updateLogs/useUpdateLogs';

  const { t, locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const { isRoot, groups, loading, loaded, failed, load } = useUpdateLogs();

  const isMobile = computed(() => bookmark.isMobile);
  const isTablet = computed(() => bookmark.isTablet);
  const published = computed(() => [...groups.value.entries, ...groups.value.archive]);

  const routeKey = computed(() => (typeof route.query.v === 'string' ? route.query.v : ''));
  const target = computed(() =>
    routeKey.value === UPDATE_LOG_ARCHIVE_KEY ? undefined : findUpdateLog(routeKey.value, published.value),
  );
  const archiveOpen = computed(() => {
    const { archive } = groups.value;
    if (!archive.length) return false;
    return routeKey.value === UPDATE_LOG_ARCHIVE_KEY || Boolean(target.value && archive.includes(target.value));
  });
  const current = computed(() => (archiveOpen.value ? undefined : target.value || groups.value.entries[0]));
  // 手机上目录和正文是两层；桌面与平板始终显示正文。
  const reading = computed(() => !isMobile.value || Boolean(routeKey.value));

  const keyword = ref('');
  // 点开搜索结果时才标出命中，输入过程中正文保持不动；清空搜索后撤掉。
  const highlight = ref('');
  watch(keyword, (value) => {
    if (!value.trim()) highlight.value = '';
  });
  const rendered = useRenderedUpdateLog(
    () => (reading.value ? current.value : undefined),
    () => highlight.value,
  );

  const directoryProps = computed(() => ({
    groups: groups.value,
    mobile: isMobile.value,
    currentId: isMobile.value ? undefined : (target.value || current.value)?.id,
    archiveSelected: !isMobile.value && archiveOpen.value,
  }));

  const hrefFor = (key: string) => router.resolve({ name: 'updateLogs', query: { v: key } }).href;
  /** 手机从列表进入某一版要能用系统返回退回；其余只是换一版看，不堆积历史。 */
  function show(key: string) {
    const method = isMobile.value && !reading.value ? 'push' : 'replace';
    return router[method]({ name: 'updateLogs', query: key ? { v: key } : {} });
  }
  async function open(key: string) {
    const term = keyword.value.trim();
    const alreadyOpen =
      term === highlight.value && (key === routeKey.value || (current.value && key === updateLogKey(current.value, published.value)));
    directoryOpen.value = false;
    highlight.value = term;
    await show(key);
    // 再点一次正在看的这条，回到命中处或开头。
    if (alreadyOpen) await positionContent();
  }
  function follow(event: MouseEvent, key: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    highlight.value = '';
    void show(key);
  }
  watch([target, loading], () => {
    // 网址里的版本不存在时回到默认内容，同时去掉无效参数。
    if (!loaded.value || loading.value || failed.value || !routeKey.value || target.value) return;
    if (routeKey.value !== UPDATE_LOG_ARCHIVE_KEY || !groups.value.archive.length) {
      void router.replace({ name: 'updateLogs' });
    }
  });

  const siblingLabel = (item: UpdateLogItem) =>
    keepMixedWords([item.productVersion, updateLogTitle(item)].filter(Boolean).join(' '));
  const currentIndex = computed(() => groups.value.entries.findIndex((item) => item.id === rendered.value?.item.id));
  const toSibling = (item?: UpdateLogItem) =>
    item && { key: updateLogKey(item, published.value), label: siblingLabel(item) };
  const newer = computed(() => toSibling(groups.value.entries[currentIndex.value - 1]));
  const older = computed(() => {
    if (currentIndex.value < 0) return undefined;
    const next = toSibling(groups.value.entries[currentIndex.value + 1]);
    if (next || !groups.value.archive.length) return next;
    return { key: UPDATE_LOG_ARCHIVE_KEY, label: t('changelog.earlier') };
  });

  const directoryOpen = ref(false);
  const directoryRef = ref<InstanceType<typeof UpdateLogDirectory> | null>(null);
  const mainRef = ref<HTMLElement | null>(null);
  const titlePassed = ref(false);
  let listScrollTop = 0;
  const HIT_OFFSET = 120;
  const ENTRY_OFFSET = 12;

  /** 换内容后的落点：命中的旧记录或第一处命中，否则从头看起。 */
  async function positionContent() {
    await nextTick();
    const main = mainRef.value;
    if (!main) return;
    const entry =
      archiveOpen.value && target.value
        ? Array.from(main.querySelectorAll<HTMLElement>('[data-entry]')).find(
            (element) => element.dataset.entry === target.value?.id,
          )
        : undefined;
    const hit = highlight.value
      ? main.querySelector<HTMLElement>('.update-article__summary mark, .update-article__body mark')
      : null;
    if (entry) scrollIntoContainer(main, entry, ENTRY_OFFSET, 'auto');
    else if (hit) scrollIntoContainer(main, hit, HIT_OFFSET, 'auto');
    else main.scrollTop = 0;
    handleScroll();
  }
  watch(
    [() => rendered.value?.item.id, () => rendered.value?.keyword, archiveOpen, () => archiveOpen.value && target.value?.id],
    ([id, term, archived, entry], [previousId, , previousArchived, previousEntry]) => {
      // 只是清空搜索时停在原处，不打断正在读的内容。
      if (id === previousId && archived === previousArchived && entry === previousEntry && !term) return;
      void positionContent();
    },
    { flush: 'post' },
  );

  // 手机顶栏：标题滚出后改显示版本号，往下读时也知道在看哪一版。
  function handleScroll() {
    const main = mainRef.value;
    const heading = isMobile.value ? main?.querySelector('h2') : null;
    titlePassed.value =
      Boolean(main && heading) && heading!.getBoundingClientRect().bottom < main!.getBoundingClientRect().top + 4;
  }
  // 手机进入某一版后，列表位置要留着，返回时回到刚才那一行。
  watch(
    reading,
    (open) => {
      if (open) listScrollTop = directoryRef.value?.listRef?.scrollTop || 0;
    },
    { flush: 'sync' },
  );
  watch(
    reading,
    (open) => {
      titlePassed.value = false;
      const list = directoryRef.value?.listRef;
      if (!open && list) restoreScrollTop(list, listScrollTop);
    },
    { flush: 'post' },
  );

  const mobileTitle = computed(() => {
    if (!reading.value || !titlePassed.value) return t('changelog.pageTitle');
    if (archiveOpen.value) return t('changelog.earlier');
    const item = rendered.value?.item;
    return item?.productVersion || (item ? formatUpdateLogDate(item.publishDate, locale.value, false) : '');
  });
  function goBack() {
    if (isMobile.value && reading.value) returnToPreviousPage(router, '/updateLogs');
    else returnToPreviousPage(router, isMobile.value ? '/personCenter' : '/home');
  }
  useMobileTopBar(['updateLogs'], {
    title: () => mobileTitle.value,
    onBack: goBack,
    ownTopBar: true,
    showNotification: false,
  });

  function editLog(id = '') {
    directoryOpen.value = false;
    void router.push({ name: 'updateLogEdit', params: id ? { id } : {} });
  }
  async function copyLink(item: UpdateLogItem) {
    const copied = await copyTextToClipboard(`${location.origin}${hrefFor(updateLogKey(item, published.value))}`);
    if (copied) message.success(t('changelog.linkCopied'));
    else message.error(t('changelog.copyFailed'));
  }

  const donationOpened = ref(false);
  const donationVisible = ref(false);
  const donationProgress = ref<InstanceType<typeof EntitlementPurchaseProgress> | null>(null);
  const donationAlipayAccount = ref('');
  const alipayDesktop = computed(() => !bookmark.isMobile && !bookmark.isTablet && !bookmark.isMobileDevice);
  const donationWap = ref(false);
  const canCheckAlipay = computed(
    () => !!user.id && user.role !== 'visitor' && !user.adminContext,
  );
  const donationAlipayAvailable = computed(() =>
    canCheckAlipay.value && donationAlipayAccount.value === user.id && (alipayDesktop.value || donationWap.value),
  );

  function openDonation() {
    donationOpened.value = true;
    donationVisible.value = true;
  }
  function openPurchaseHistory() {
    void router.push({ name: 'entitlementStore', query: { records: 'purchase' } });
  }
  watch([donationVisible, () => user.id, canCheckAlipay], async ([visible, owner, eligible], _, onCleanup) => {
    if (!visible) return;
    donationAlipayAccount.value = '';
    donationWap.value = false;
    if (!eligible) return;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    try {
      const catalog = await getSupportCatalog({ allowLocalPreview: false });
      if (!cancelled && catalog.donationAlipayAvailable) {
        donationWap.value = Boolean(catalog.alipayWapAvailable);
        donationAlipayAccount.value = owner;
      }
    } catch {
      // 支付宝资格检查失败时，仍可通过爱发电支持。
    }
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/ui-density.less';

  .update-logs {
    .workspace-open-surface();
    // 目录与正文合起来 1216px，整体居中；两侧各自滚动，正文滚动条留在窗口最右。
    /* ui-density-fixed: 本页固定标准密度，框架总宽 1216px */
    --update-gutter: max(var(--ui-space-48, 48px), calc((100% - 1216px) / 2));
    position: relative;
    display: grid;
    grid-template-rows: .ui-layout(68px)[] minmax(0, 1fr);
    /* ui-density-fixed: 本页固定标准密度，目录宽 412px */
    grid-template-columns: calc(var(--update-gutter) + 412px) minmax(0, 1fr);
    height: 100%;
    overflow: hidden;
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
  }
  .update-logs__header {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: .ui-space(8px)[];
    padding: 0 var(--update-gutter);
  }
  .intro-title {
    margin: 0;
    font-size: .ui-font(24px)[];
    font-weight: 700;
  }
  .update-logs__all {
    margin-left: .ui-space(6px)[];
  }
  .update-logs__spacer {
    flex: 1;
  }
  .update-logs__support.b_btn {
    padding: 0;
  }
  // 只给爱心上色，与资源商店的珊瑚红爱心对应；文字保持次要层级。
  .update-logs__heart :deep(.btn-icon) {
    color: var(--support-heart-color);
  }
  .update-logs__support + .b_btn {
    margin-left: .ui-space(8px)[];
  }
  // 文字按钮内边距比图标按钮小，补齐后文字与正文右边缘对齐。
  .update-logs__edit.b_btn {
    margin-right: .ui-space(4px)[];
  }
  .update-logs__side {
    display: flex;
    justify-content: flex-end;
    min-height: 0;
    border-right: 1px solid var(--workspace-divider);
  }
  // 目录行向左外扩一个内边距，标题文字与页面标题对齐。
  .update-logs__side > * {
    /* ui-density-fixed: 与上面的目录宽一致 */
    width: calc(412px + var(--ui-space-14, 14px));
  }
  .update-logs__main {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 0 .ui-space(48px)[] 0 .ui-space(60px)[];
  }
  .update-logs__content {
    padding-bottom: .ui-space(64px)[];
    animation: update-log-in 160ms ease-out;
  }
  @keyframes update-log-in {
    from {
      opacity: 0.25;
    }
  }
  .update-logs__state {
    display: grid;
    grid-column: 1 / -1;
    place-content: center;
    justify-items: center;
    min-height: .ui-layout(240px)[];
    color: var(--workspace-muted);
    text-align: center;
  }
  .update-logs__state .b_btn {
    margin: .ui-space(12px)[] auto 0;
  }
  .update-logs__notice {
    display: flex;
    align-items: center;
    color: var(--workspace-muted);
  }
  .update-logs__siblings {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: .ui-space(12px)[];
    margin-top: .ui-space(40px)[];
    padding-top: .ui-space(12px)[];
    border-top: 1px solid var(--workspace-divider);
  }
  .update-logs__siblings a {
    display: grid;
    grid-template-columns: .ui-layout(18px)[] minmax(0, 1fr);
    align-items: center;
    gap: .ui-space(8px)[];
    // 外扩一个内边距，悬停底色外溢后文字仍与正文左右对齐。
    margin-left: calc(-1 * var(--ui-space-14, 14px));
    padding: .ui-space(12px)[] .ui-space(14px)[];
    border-radius: 10px;
    color: var(--workspace-muted);
    text-decoration: none;
    transition: background-color 160ms ease-out;
  }
  .update-logs__siblings a:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  .update-logs__siblings .is-older {
    grid-column: 2;
    grid-template-columns: minmax(0, 1fr) .ui-layout(18px)[];
    margin-right: calc(-1 * var(--ui-space-14, 14px));
    margin-left: 0;
    text-align: right;
  }
  .update-logs__siblings span {
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
    font-weight: 600;
    line-height: .ui-layout(21px)[];
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .update-logs__siblings small {
    display: block;
    margin-bottom: .ui-space(2px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-weight: 400;
  }
  @media (hover: hover) and (pointer: fine) {
    .update-logs__siblings a:hover {
      background: var(--workspace-hover);
    }
  }

  .update-logs.is-tablet {
    /* ui-density-fixed: 与正文最大宽度一致 */
    --update-gutter: max(var(--ui-space-32, 32px), calc((100% - 744px) / 2));
    grid-template-columns: minmax(0, 1fr);

    .update-logs__main {
      padding: 0 var(--update-gutter);
    }
  }

  .update-logs.is-mobile {
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);

    .update-logs__side {
      border: 0;
    }
    .update-logs__side > * {
      width: 100%;
    }
    .update-logs__main {
      padding: 0 .ui-space(16px)[];
      overscroll-behavior-y: contain;
    }
    .update-logs__content {
      padding-bottom: calc(var(--ui-space-48, 48px) + env(safe-area-inset-bottom));
    }
    .update-logs__icon.b_btn {
      width: .ui-control(44px)[];
      min-width: .ui-control(44px)[];
      height: .ui-control(44px)[];
      padding: 0;
    }
    :deep(.update-article__meta) {
      min-height: .ui-control(44px)[];
    }
    // 图标按钮的点击区向外扩，图标本身与正文右边缘对齐。
    :deep(.update-article__actions) {
      gap: 0;
      margin-right: calc(-1 * var(--ui-space-14, 14px));
    }
    :deep(.update-article__title),
    :deep(.update-archive__title) {
      font-size: .ui-font(22px)[];
      word-break: normal;
      line-break: strict;
      text-wrap: balance;
    }
    :deep(.update-article__summary),
    :deep(.update-article__body) {
      font-size: .ui-font(16px)[];
    }
    :deep(.update-article__sections .b_btn) {
      min-height: .ui-control(44px)[];
      font-size: .ui-font(15px)[];
    }
    :deep(.update-archive__entry) {
      grid-template-columns: .ui-layout(74px)[] minmax(0, 1fr) auto;
    }
    .update-logs__siblings {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .update-logs__siblings span {
      word-break: normal;
      line-break: strict;
      text-wrap: balance;
    }
    .update-logs__siblings .is-older {
      grid-column: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .update-logs__content {
      animation: none;
    }
    .update-logs__siblings a {
      transition: none;
    }
  }
</style>
