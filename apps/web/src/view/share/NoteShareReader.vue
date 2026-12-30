<template>
  <div ref="readerRef" class="note-share-reader">
    <header class="note-share-reader__header">
      <BButton class="note-share-reader__brand" @click="router.push('/')">
        <span class="note-share-reader__brand-mark">L</span>
        <span>LIGHT NOTE</span>
      </BButton>
      <nav class="note-share-reader__nav" :aria-label="t('noteShare.siteNavigation')">
        <BButton class="note-share-reader__nav-help" @click="openInNewPage('/help')">
          {{ t('noteShare.help') }}
        </BButton>
        <BButton type="primary" @click="openInNewPage('/app')">{{ t('noteShare.openLightNote') }}</BButton>
      </nav>
    </header>

    <main v-if="loading && !page.id" class="note-share-reader__center" aria-live="polite">
      <BLoading delayed inline loading :title="t('noteShare.loadingShare')" />
    </main>

    <main v-else-if="requiresCode && !page.id" class="note-share-reader__center">
      <section class="note-share-reader__gate">
        <span class="note-share-reader__gate-icon"><SvgIcon :src="icon.share" size="24" /></span>
        <h1>{{ t('noteShare.protectedTitle') }}</h1>
        <p>{{ t('noteShare.protectedHint') }}</p>
        <BInput
          v-model:value="accessCode"
          :maxlength="12"
          autocomplete="one-time-code"
          :placeholder="t('noteShare.accessCodePlaceholder')"
          @enter="resolveShare"
        />
        <p v-if="errorMessage" class="note-share-reader__gate-error" role="alert">{{ errorMessage }}</p>
        <BButton type="primary" :loading="loading" @click="resolveShare">{{ t('noteShare.openShare') }}</BButton>
      </section>
    </main>

    <main v-else-if="errorMessage && !page.id" class="note-share-reader__center">
      <section class="note-share-reader__gate" role="alert">
        <span class="note-share-reader__gate-icon is-error"><SvgIcon :src="icon.message.info" size="24" /></span>
        <h1>{{ t('noteShare.unavailableTitle') }}</h1>
        <p>{{ errorMessage }}</p>
        <BButton :loading="loading" @click="resolveShare">{{ t('common.retry') }}</BButton>
      </section>
    </main>

    <main v-else class="note-share-reader__workspace" :class="{ 'has-sidebar': desktopSidebarVisible }">
      <aside v-if="desktopSidebarVisible" class="note-share-reader__sidebar">
        <BTabs
          v-if="isSubtreeShare"
          v-model:active-tab="sidebarTab"
          class="note-share-reader__tabs"
          variant="segment"
          :options="navigationTabs"
        />
        <h2 v-else class="note-share-reader__sidebar-title">
          {{ t(isSubtreeShare ? 'noteShare.pages' : 'noteShare.outline') }}
        </h2>
        <div
          class="note-share-reader__sidebar-scroll"
          :class="{ 'is-outline': !isSubtreeShare || sidebarTab === 'outline' }"
        >
          <template v-if="isSubtreeShare && sidebarTab === 'pages'">
            <PublicNoteTree
              v-if="rootTreeNode"
              :node="rootTreeNode"
              :active-id="page.id"
              :get-children="getTreeChildren"
              :expanded-ids="expandedShareNodes"
              @toggle="toggleShareNode"
              @open="openPage"
            />
          </template>
          <div v-else-if="outlineLoading" class="note-share-reader__outline-status" role="status">
            <BLoading delayed inline loading :title="t('common.loading')" />
          </div>
          <div v-else-if="!headings.length" class="note-share-reader__outline-status" role="status">
            <p>{{ t('noteShare.emptyOutline') }}</p>
            <span>{{ t('noteShare.emptyOutlineHint') }}</span>
          </div>
          <NoteOutlineList
            v-else
            class="note-share-reader__outline-list"
            :headings="headings"
            :active-index="activeHeadingIndex"
            variant="share"
            @select="scrollToHeading"
          />
        </div>
      </aside>

      <section class="note-share-reader__document-shell">
        <div v-if="isSubtreeShare || headings.length" class="note-share-reader__mobile-bar">
          <BButton @click="mobileNavigationOpen = true">
            <SvgIcon :src="icon.noteTree.sidebarOpen" size="17" />
            {{ t(isSubtreeShare ? 'noteShare.pagesAndOutline' : 'noteShare.outline') }}
          </BButton>
        </div>
        <article class="note-share-reader__article" :aria-busy="pageLoading">
          <nav
            v-if="breadcrumb.length > 1"
            class="note-share-reader__breadcrumb"
            :aria-label="t('noteShare.breadcrumb')"
          >
            <template v-for="(item, index) in breadcrumb" :key="item.id">
              <span v-if="index" aria-hidden="true">/</span>
              <BButton v-if="item.id !== page.id" @click="openPage(item.id)">{{ item.title }}</BButton>
              <span v-else aria-current="page">{{ item.title }}</span>
            </template>
          </nav>
          <div class="note-share-reader__title-row">
            <h1>{{ page.title || t('note.untitled') }}</h1>
            <p v-if="share.description" class="note-share-reader__description">{{ share.description }}</p>
          </div>
          <div class="note-share-reader__meta">
            <span v-if="share.creatorName">{{ t('noteShare.sharedBy', { name: share.creatorName }) }}</span>
            <span v-if="page.updateTime">{{ t('noteShare.updatedAt', { time: formatDate(page.updateTime) }) }}</span>
          </div>

          <div v-if="pageHint" class="note-share-reader__page-loading">
            <BLoading inline loading :title="pageHint" />
          </div>
          <DrawingNoteEditor
            v-if="page.type === 'drawing'"
            class="note-share-reader__drawing"
            :content="page.content"
            :title="page.title"
            :note-id="page.id"
            readonly
          />
          <div
            v-else-if="renderedHtml"
            ref="contentRef"
            class="note-share-reader__content note-rich-content"
            @click="handleContentClick"
            v-html="renderedHtml"
          />
          <p v-else class="note-share-reader__empty">{{ t('noteShare.emptyPage') }}</p>
        </article>
        <footer class="note-share-reader__footer">{{ t('noteShare.poweredBy') }}</footer>
      </section>
    </main>

    <BDrawer
      v-if="isSubtreeShare || headings.length"
      :key="token"
      :open="mobileNavigationOpen"
      :destroy-on-close="false"
      placement="bottom"
      height="min(76dvh, 680px)"
      :title="t(isSubtreeShare ? 'noteShare.pagesAndOutline' : 'noteShare.outline')"
      body-padding="12px"
      @close="mobileNavigationOpen = false"
    >
      <BTabs
        v-if="isSubtreeShare"
        v-model:active-tab="sidebarTab"
        class="note-share-reader__tabs"
        variant="segment"
        :options="navigationTabs"
      />
      <PublicNoteTree
        v-if="isSubtreeShare && sidebarTab === 'pages' && rootTreeNode"
        :node="rootTreeNode"
        :active-id="page.id"
        :get-children="getTreeChildren"
        :expanded-ids="expandedShareNodes"
        @toggle="toggleShareNode"
        @open="openPageFromDrawer"
      />
      <div v-else-if="outlineLoading" class="note-share-reader__outline-status" role="status">
        <BLoading delayed inline loading :title="t('common.loading')" />
      </div>
      <div v-else-if="!headings.length" class="note-share-reader__outline-status" role="status">
        <p>{{ t('noteShare.emptyOutline') }}</p>
        <span>{{ t('noteShare.emptyOutlineHint') }}</span>
      </div>
      <NoteOutlineList
        v-else
        class="note-share-reader__drawer-outline"
        :headings="headings"
        :active-index="activeHeadingIndex"
        variant="share"
        mobile
        @select="scrollFromDrawer"
      />
    </BDrawer>
  </div>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import icon from '@/config/icon';
  import NoteOutlineList from '@/components/noteLibrary/detail/NoteOutlineList.vue';
  import PublicNoteTree from '@/components/noteLibrary/share/PublicNoteTree.vue';
  import {
    getPublicNoteSharePage,
    getPublicNoteShareTree,
    readNoteShareSessionTicket,
    resolvePublicNoteShare,
    saveNoteShareSessionTicket,
    type PublicNoteSharePage,
    type PublicNoteShareTreeItem,
  } from '@/api/noteShare';
  import { normalizeNoteContentResourceUrls, noteContentToHtml } from '@/utils/common';
  import { bindSharedNoteImages } from '@/utils/noteShareImages';
  import { parseResourceHref } from '@/utils/noteResourceRefs';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import { openContentLinkInNewWindow } from '@/utils/contentLinks';
  import { handleNoteAnchorActivation } from '@/utils/noteAnchors';

  const DrawingNoteEditor = defineAsyncComponent(
    () => import('@/components/noteLibrary/drawing/DrawingNoteEditor.vue'),
  );
  const route = useRoute();
  const router = useRouter();
  const { t, locale } = useI18n();
  const loading = ref(false);
  const pageLoading = ref(false);
  const pageHint = useLoadingHint(() => pageLoading.value);
  const requiresCode = ref(false);
  const accessCode = ref('');
  const errorMessage = ref('');
  const accessTicket = ref('');
  const mobileNavigationOpen = ref(false);
  const sidebarTab = ref('pages');
  const readerRef = ref<HTMLElement | null>(null);
  const contentRef = ref<HTMLElement | null>(null);
  const renderedHtml = ref('');
  const headings = ref<Array<{ id: string; text: string; level: number; element: HTMLElement }>>([]);
  const activeHeadingIndex = ref<number | null>(null);
  const breadcrumb = ref<Array<{ id: string; title: string }>>([]);
  const expandedShareNodes = reactive(new Set<string>());
  function toggleShareNode(id: string) {
    if (expandedShareNodes.has(id)) expandedShareNodes.delete(id);
    else expandedShareNodes.add(id);
  }

  const treeChildren = new Map<string, PublicNoteShareTreeItem[]>();
  const pendingTreeReads = new Map<string, Promise<PublicNoteShareTreeItem[]>>();
  let referrerMeta: HTMLMetaElement | null = null;
  let previousReferrerPolicy: string | null = null;
  let headingSpyFrame = 0;
  let pageRenderVersion = 0;
  const share = reactive({
    id: '',
    rootNoteId: '',
    rootTitle: '',
    rootType: 'html',
    scopeType: 'single' as 'single' | 'subtree',
    description: '',
    creatorName: '',
    expiresAt: '',
  });
  const page = reactive<PublicNoteSharePage>({
    id: '',
    parentId: null,
    title: '',
    content: '',
    type: 'html',
    revision: 1,
    updateTime: null,
  });

  const token = computed(() => {
    const hash = String(route.hash || '').replace(/^#/, '');
    return new URLSearchParams(hash).get('token') || '';
  });
  const isSubtreeShare = computed(() => share.scopeType === 'subtree');
  const navigationTabs = computed(() => [
    { key: 'pages', label: t('noteShare.pages') },
    { key: 'outline', label: t('noteShare.outline') },
  ]);
  const outlineLoading = computed(() => pageLoading.value || loading.value);
  const desktopSidebarVisible = computed(() => isSubtreeShare.value || headings.value.length > 0);
  const rootTreeNode = computed<PublicNoteShareTreeItem | null>(() =>
    share.rootNoteId
      ? {
          id: share.rootNoteId,
          parentId: null,
          title: share.rootTitle,
          type: share.rootType,
          revision: 1,
          updateTime: null,
          childCount: treeChildren.get(share.rootNoteId)?.length || 0,
          hasChildren: (treeChildren.get(share.rootNoteId)?.length || 0) > 0,
        }
      : null,
  );

  async function applyPage(
    nextPage: PublicNoteSharePage,
    nextBreadcrumb: Array<{ id: string; title: string }>,
    renderVersion: number,
  ) {
    // 正文转换完成后一起提交标题、路径和内容，慢网切页时保留当前阅读位置。
    const html = nextPage.type === 'drawing' ? ''
      : await noteContentToHtml(normalizeNoteContentResourceUrls(nextPage.content), nextPage.type);
    if (renderVersion !== pageRenderVersion) return;
    const content = nextPage.protectedImages ? bindSharedNoteImages(html, share.id, nextPage.id) : html;
    Object.assign(page, { ...nextPage, protectedImages: nextPage.protectedImages === true });
    renderedHtml.value = content;
    headings.value = [];
    activeHeadingIndex.value = null;
    breadcrumb.value = nextBreadcrumb;
    for (const ancestor of nextBreadcrumb) {
      if (ancestor.id !== nextPage.id) expandedShareNodes.add(ancestor.id);
    }
  }

  async function collectRenderedHeadings(renderVersion = pageRenderVersion) {
    await nextTick();
    if (renderVersion !== pageRenderVersion) return;
    const content = contentRef.value;
    if (!content) return;
    const elements = Array.from(content.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')).filter((element) =>
      Boolean(String(element.textContent || '').trim()),
    );
    const minimum = elements.length ? Math.min(...elements.map((element) => Number(element.tagName.slice(1)))) : 1;
    headings.value = elements.map((element, index) => {
      const id = `shared-heading-${index}`;
      return {
        id,
        text: String(element.textContent || '').trim() || t('noteDetail.catalogUntitled'),
        level: Math.min(minimum + 3, Number(element.tagName.slice(1))),
        element,
      };
    });
    if (!isSubtreeShare.value) sidebarTab.value = 'outline';
    updateActiveHeading();
  }

  async function resolveShare() {
    const renderVersion = ++pageRenderVersion;
    if (!token.value) {
      loading.value = false;
      requiresCode.value = false;
      errorMessage.value = t('noteShare.unavailableDescription');
      return;
    }
    loading.value = true;
    errorMessage.value = '';
    try {
      const requestedPage = String(route.query.page || '');
      const sessionTicket = readNoteShareSessionTicket(token.value);
      const data = await resolvePublicNoteShare(token.value, accessCode.value.trim(), requestedPage, sessionTicket);
      if (renderVersion !== pageRenderVersion) return;
      accessTicket.value = data.accessTicket;
      saveNoteShareSessionTicket(token.value, data.accessTicket, data.ticketExpiresIn);
      Object.assign(share, data.share);
      expandedShareNodes.clear();
      expandedShareNodes.add(data.share.rootNoteId);
      pendingTreeReads.clear();
      treeChildren.clear();
      treeChildren.set(data.share.rootNoteId, data.children || []);
      await applyPage(data.page, data.breadcrumb || [], renderVersion);
      if (renderVersion !== pageRenderVersion) return;
      requiresCode.value = false;
      sidebarTab.value = data.share.scopeType === 'subtree' ? 'pages' : 'outline';
      document.title = `${data.page.title || t('note.untitled')} · ${t('noteShare.sharedNote')}`;
    } catch (error: any) {
      if (renderVersion !== pageRenderVersion) return;
      const code = String(error?.code || '');
      requiresCode.value = code === 'SHARE_CODE_REQUIRED' || code === 'SHARE_CODE_INVALID';
      if (requiresCode.value) {
        errorMessage.value = code === 'SHARE_CODE_INVALID' ? error.message : '';
      } else {
        const reasons: Record<string, string> = {
          SHARE_NOT_FOUND: 'noteShare.unavailableDescription',
          SHARE_REVOKED: 'noteShare.revokedLink',
          SHARE_EXPIRED: 'noteShare.expiredLink',
          SHARE_NOTE_UNAVAILABLE: 'noteShare.noteUnavailable',
          SHARE_ACCESS_LIMIT_REACHED: 'noteShare.limitReached',
        };
        errorMessage.value = t(reasons[code] || 'noteShare.readerLoadFailed');
      }
    } finally {
      if (renderVersion === pageRenderVersion) loading.value = false;
    }
  }

  async function openPage(noteId: string) {
    if (!noteId || noteId === page.id || pageLoading.value) return;
    const renderVersion = ++pageRenderVersion;
    pageLoading.value = true;
    try {
      const data = await getPublicNoteSharePage(accessTicket.value, noteId);
      if (renderVersion !== pageRenderVersion) return;
      await applyPage(data.page, data.breadcrumb || [], renderVersion);
      if (renderVersion !== pageRenderVersion) return;
      // Vue Router 在只传 query 时会清空 fragment；必须显式保留其中的分享令牌，保证复制/刷新仍可访问。
      await router.replace({
        query: { ...route.query, page: noteId === share.rootNoteId ? undefined : noteId },
        hash: route.hash,
      });
      if (renderVersion !== pageRenderVersion) return;
      document.title = `${data.page.title || t('note.untitled')} · ${t('noteShare.sharedNote')}`;
    } catch (error: any) {
      if (renderVersion === pageRenderVersion) message.warning(error?.message || t('noteShare.pageUnavailable'));
    } finally {
      if (renderVersion === pageRenderVersion) pageLoading.value = false;
    }
  }

  async function getTreeChildren(parentId: string) {
    const cached = treeChildren.get(parentId);
    if (cached) return cached;
    const pending = pendingTreeReads.get(parentId);
    if (pending) return pending;

    const ticket = accessTicket.value;
    const request = getPublicNoteShareTree(ticket, parentId).then(data => {
      const items = data.items || [];
      if (ticket === accessTicket.value) treeChildren.set(parentId, items);
      return items;
    }).catch(error => {
      if (ticket === accessTicket.value) message.warning(error?.message || t('noteShare.directoryUnavailable'));
      throw error;
    }).finally(() => {
      if (pendingTreeReads.get(parentId) === request) pendingTreeReads.delete(parentId);
    });
    pendingTreeReads.set(parentId, request);
    return request;
  }

  function scrollToHeading(index: number) {
    const heading = headings.value[index];
    if (!readerRef.value || !heading?.element) return;
    activeHeadingIndex.value = index;
    scrollIntoContainer(readerRef.value, heading.element, 84);
  }

  function openPageFromDrawer(noteId: string) {
    mobileNavigationOpen.value = false;
    void openPage(noteId);
  }

  function scrollFromDrawer(index: number) {
    mobileNavigationOpen.value = false;
    nextTick(() => scrollToHeading(index));
  }

  function openInNewPage(path: string) {
    const href = router.resolve(path).href;
    const opened = window.open(href, '_blank', 'noopener,noreferrer');
    if (opened) opened.opener = null;
  }

  function scheduleActiveHeading() {
    if (headingSpyFrame) return;
    headingSpyFrame = window.requestAnimationFrame(() => {
      headingSpyFrame = 0;
      updateActiveHeading();
    });
  }

  function updateActiveHeading() {
    const reader = readerRef.value;
    if (!reader || !headings.value.length) return;
    const anchor = reader.getBoundingClientRect().top + 86;
    let selected = 0;
    for (const [index, heading] of headings.value.entries()) {
      if (heading.element.getBoundingClientRect().top <= anchor) selected = index;
      else break;
    }
    activeHeadingIndex.value = selected;
  }

  function handleContentClick(event: MouseEvent) {
    if (
      handleNoteAnchorActivation(event, contentRef.value, (destination) => {
        if (readerRef.value) scrollIntoContainer(readerRef.value, destination, 84);
      })
    ) return;
    const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!target) return;
    const href = String(target.getAttribute('href') || '');
    const resource = parseResourceHref(href);
    if (!resource) {
      // 畸形的 lightnote: 引用也不能交给浏览器或系统协议处理器，避免绕过分享范围校验。
      if (/^lightnote:/i.test(href)) {
        event.preventDefault();
        message.info(t('noteShare.privateReference'));
        return;
      }
      openContentLinkInNewWindow(event);
      return;
    }
    event.preventDefault();
    if (resource.type === 'note') {
      void openPage(resource.id);
    } else {
      message.info(t('noteShare.privateReference'));
    }
  }

  function formatDate(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  watch(token, () => {
    pageLoading.value = false;
    renderedHtml.value = '';
    headings.value = [];
    activeHeadingIndex.value = null;
    breadcrumb.value = [];
    mobileNavigationOpen.value = false;
    Object.assign(page, {
      id: '',
      parentId: null,
      title: '',
      content: '',
      type: 'html',
      revision: 1,
      updateTime: null,
    });
    accessTicket.value = '';
    requiresCode.value = false;
    void resolveShare();
  });

  watch(outlineLoading, (busy) => {
    if (!busy) void collectRenderedHeadings(pageRenderVersion);
  });

  onMounted(() => {
    readerRef.value?.addEventListener('scroll', scheduleActiveHeading, { passive: true });
    window.addEventListener('resize', scheduleActiveHeading, { passive: true });
    referrerMeta = document.head.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    if (!referrerMeta) {
      referrerMeta = document.createElement('meta');
      referrerMeta.name = 'referrer';
      referrerMeta.dataset.noteShareReferrer = 'true';
      document.head.appendChild(referrerMeta);
    } else {
      previousReferrerPolicy = referrerMeta.content;
    }
    referrerMeta.content = 'no-referrer';
    void resolveShare();
  });

  onBeforeUnmount(() => {
    pageRenderVersion++;
    if (headingSpyFrame) window.cancelAnimationFrame(headingSpyFrame);
    readerRef.value?.removeEventListener('scroll', scheduleActiveHeading);
    window.removeEventListener('resize', scheduleActiveHeading);
    if (!referrerMeta) return;
    if (referrerMeta.dataset.noteShareReferrer === 'true') referrerMeta.remove();
    else referrerMeta.content = previousReferrerPolicy || '';
    referrerMeta = null;
  });
</script>

<style scoped lang="less">
  .note-share-reader {
    height: 100%;
    min-height: 100vh;
    min-height: 100dvh;
    overflow-x: hidden;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    color: var(--text-color, #24231f);
    background: var(--workspace-canvas, #f5f3ee);
  }

  .note-share-reader__header {
    position: sticky;
    top: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 62px;
    padding: 0 clamp(24px, 3vw, 48px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--card-border-color, #e5e1d8);
    background: var(--menu-body-bg-color, #fff);
  }

  .note-share-reader__brand {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 0 14px 0 0;
    font-weight: 750;
    letter-spacing: 0.08em;
  }

  .note-share-reader__brand-mark {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    color: #fff;
    background: var(--primary-color, #4e4b46);
    letter-spacing: 0;
  }

  .note-share-reader__nav {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .note-share-reader__center {
    display: grid;
    place-items: center;
    min-height: calc(100vh - 62px);
    min-height: calc(100dvh - 62px);
    padding: 24px;
  }

  .note-share-reader__gate {
    display: grid;
    gap: 14px;
    width: min(100%, 390px);
    padding: 30px;
    border: 1px solid var(--card-border-color, #e5e1d8);
    border-radius: 18px;
    background: var(--menu-body-bg-color, #fff);

    h1,
    p {
      margin: 0;
    }

    p {
      color: var(--desc-color, #77736a);
      line-height: 1.6;
    }
  }

  .note-share-reader__gate-icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border: 1px solid var(--primary-color);
    border-radius: 14px;
    color: var(--primary-color);
    background: var(--selected-bg-color);

    &.is-error {
      color: var(--error-color, #b53a3a);
      border-color: var(--error-color, #b53a3a);
      background: var(--error-bg-color, #fff2f2);
    }
  }

  .note-share-reader__gate-error {
    color: var(--error-color, #b53a3a) !important;
  }

  .note-share-reader__workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: calc(100vh - 62px);
    min-height: calc(100dvh - 62px);

    &.has-sidebar {
      grid-template-columns: 286px minmax(0, 1fr);
    }
  }

  .note-share-reader__sidebar {
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 62px;
    height: calc(100vh - 62px);
    height: calc(100dvh - 62px);
    border-right: 1px solid var(--card-border-color, #e5e1d8);
    background: var(--menu-body-bg-color, #fff);
  }

  .note-share-reader__sidebar-scroll {
    flex: 1;
    min-height: 0;
    padding: 10px;
    box-sizing: border-box;
    overflow: auto;

    &.is-outline {
      overflow: hidden;
    }
  }

  .note-share-reader__tabs.is-segment {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    margin: 10px;
    border-radius: 8px;

    :deep(.tab) {
      min-width: 0;
      min-height: 36px;
      justify-content: center;
      box-sizing: border-box;
      font-size: 14px;
      line-height: 20px;
      border-bottom: 2px solid transparent;
      padding: 7px 14px 5px;
    }

    :deep(.tab.is-active) {
      border-bottom-color: var(--primary-color);
      box-shadow: none;
    }
  }

  .note-share-reader__outline-status {
    min-height: 180px;
    padding: 24px 16px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    text-align: center;

    p {
      margin: 0;
      font-size: 14px;
    }

    span {
      color: var(--desc-color);
      font-size: 13px;
      line-height: 1.6;
    }
  }

  .note-share-reader__sidebar-title {
    height: 54px;
    margin: 0;
    padding: 18px 16px 0;
    box-sizing: border-box;
    font-size: 14px;
  }

  .note-share-reader__outline-list {
    height: 100%;
    margin: 0;
  }

  .note-share-reader__drawer-outline.is-mobile {
    min-height: 0;
    padding: 0;
    margin: 0;
  }

  .note-share-reader__document-shell {
    min-width: 0;
  }

  .note-share-reader__mobile-bar {
    display: none;
  }

  .note-share-reader__article {
    position: relative;
    width: min(calc(100% - 48px), 880px);
    min-height: calc(100vh - 150px);
    margin: 34px auto 24px;
    padding: 54px 68px 70px;
    box-sizing: border-box;
    border: 1px solid var(--card-border-color, #e5e1d8);
    border-radius: 18px;
    background: var(--menu-body-bg-color, #fff);
  }

  .note-share-reader__breadcrumb {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 24px;
    color: var(--desc-color);
    font-size: 13px;

    .b_btn {
      min-height: 26px;
      padding: 0 4px;
      color: var(--desc-color);
    }
  }

  .note-share-reader__title-row {
    h1 {
      margin: 0;
      font-size: clamp(30px, 4vw, 44px);
      line-height: 1.18;
      letter-spacing: -0.035em;
    }
  }

  .note-share-reader__description {
    margin: 12px 0 0;
    color: var(--desc-color);
    line-height: 1.65;
  }


  .note-share-reader__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-top: 18px;
    padding-bottom: 24px;
    border-bottom: 1px solid var(--card-border-color);
    color: var(--desc-color);
    font-size: 12px;
  }

  .note-share-reader__content {
    padding-top: 28px;
    font-size: 16px;
    line-height: 1.85;
    overflow-wrap: anywhere;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4),
    :deep(h5),
    :deep(h6) {
      scroll-margin-top: 84px;
      margin: 1.6em 0 0.65em;
      line-height: 1.35;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
      border-radius: 10px;
    }

    :deep(pre) {
      padding: 16px;
      overflow: auto;
      border: 1px solid var(--card-border-color);
      border-radius: 10px;
      background: var(--workspace-canvas);
    }

    :deep(code) {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    :deep(blockquote) {
      margin-left: 0;
      padding-left: 16px;
      border-left: 3px solid var(--primary-color);
      color: var(--desc-color);
    }

    :deep(table) {
      display: block;
      max-width: 100%;
      border-collapse: collapse;
      overflow-x: auto;
    }

    :deep(th),
    :deep(td) {
      padding: 8px 10px;
      border: 1px solid var(--card-border-color);
    }
  }

  .note-share-reader__drawing {
    min-height: 520px;
    margin-top: 28px;
  }

  .note-share-reader__page-loading {
    position: absolute;
    top: var(--ui-space-12, 12px);
    inset-inline-end: var(--ui-space-12, 12px);
    pointer-events: none;
    background: var(--menu-body-bg-color, #fff);
  }

  .note-share-reader__empty {
    display: grid;
    place-items: center;
    min-height: 220px;
    color: var(--desc-color);
  }

  .note-share-reader__footer {
    text-align: center;
    padding: 4px 24px 30px;
    color: var(--desc-color);
    font-size: 12px;
  }

  @media (max-width: 900px) {
    .note-share-reader__workspace.has-sidebar {
      grid-template-columns: minmax(0, 1fr);
    }

    .note-share-reader__sidebar {
      display: none;
    }

    .note-share-reader__mobile-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 46px;
      padding: 0 16px;
      border-bottom: 1px solid var(--card-border-color);
      color: var(--desc-color);
      background: var(--menu-body-bg-color);
      font-size: 12px;
    }
  }

  @media (max-width: 640px) {
    .note-share-reader__header {
      height: 56px;
      padding: 0 max(14px, env(safe-area-inset-right)) 0 max(14px, env(safe-area-inset-left));
    }

    .note-share-reader__brand {
      font-size: 12px;
    }

    .note-share-reader__brand-mark {
      width: 28px;
      height: 28px;
    }

    .note-share-reader__nav-help {
      display: none;
    }

    .note-share-reader__article {
      width: 100%;
      min-height: auto;
      margin: 0;
      padding: 34px 20px 50px;
      border: 0;
      border-radius: 0;
    }

    .note-share-reader__title-row h1 {
      font-size: 30px;
    }


    .note-share-reader__footer {
      background: var(--menu-body-bg-color);
    }

    .note-share-reader__gate {
      padding: 24px;
    }
  }

  html.light-note-mobile-rendering & {
    .note-share-reader__article,
    .note-share-reader__header,
    .note-share-reader__mobile-bar {
      box-shadow: none;
    }

    .note-share-reader__gate-icon {
      border-width: 1px;
      border-style: solid;
    }
  }
</style>
