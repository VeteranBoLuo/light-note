<template>
  <main
    ref="pageRef"
    v-auto-scrollbar
    class="co-build-detail"
    :class="{ 'is-mobile': isMobile, 'is-tablet': bookmark.isTablet }"
    :aria-busy="loading"
  >
    <MobilePageHeader v-if="isMobile" :title="t('coBuild.detail.title')" @back="goBack" />
    <div ref="viewRef" v-auto-scrollbar class="co-build-view">
      <div class="co-build-panel">
        <header v-if="detail || !isMobile" class="co-build-band">
          <BButton v-if="!isMobile" type="text" size="inline" class="co-build-back" @click="goBack">
            <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />{{ t('coBuild.title') }}
          </BButton>
          <div class="co-build-band__row">
            <div v-if="detail" class="co-build-band__title">
              <h1>{{ detail.title }}</h1>
              <p class="co-build-byline">
                <CoBuildAvatar :team="isOfficial" :src="authorAvatar" :icon-size="14" />
                <span>{{ authorName }}</span>
                <span>{{ t(`coBuild.category.${detail.category}`) }}</span>
                <time :datetime="detail.createTime">{{ createdDay }}</time>
              </p>
            </div>
            <template v-if="detail && !isMobile">
              <div v-if="isOpen" class="co-build-band__support">
                <CoBuildSupport :detail="detail" :quiet="isRoot" @toggle="vote" />
                <RouterLink
                  v-if="!isRoot && notificationsOff"
                  class="co-build-settings"
                  to="/settings?section=notification"
                  >{{ t('coBuild.notificationsOffLink') }}</RouterLink
                >
                <span v-else-if="!isRoot">{{
                  t(willBeNotified ? 'coBuild.detail.followingHint' : 'coBuild.detail.followHint')
                }}</span>
              </div>
              <span v-else-if="isReleased && detail.voteCount" class="co-build-band__count">{{
                t('coBuild.detail.supportedCount', { count: detail.voteCount }, detail.voteCount)
              }}</span>
            </template>
          </div>
          <CoBuildTrack v-if="detail && isMobile" :detail="detail" />
        </header>
        <div class="co-build-columns" :class="{ 'is-plain': missing }">
          <div class="co-build-main">
            <MobileNoticeStrip
              v-if="failed"
              class="co-build-notice"
              tone="danger"
              :icon="icon.message.error"
              :title="t('coBuild.detail.loadFailed')"
            >
              <BButton size="inline" :loading="loading" @click="load">{{ t('common.retry') }}</BButton>
            </MobileNoticeStrip>
            <p v-if="missing" class="co-build-missing">{{ t('coBuild.detail.notFound') }}</p>
            <div v-else-if="!detail" class="co-build-loading"><BLoading delayed :loading="loading" /></div>
            <template v-else>
              <MobileNoticeStrip
                v-if="detail.moderationStatus === 'merged' && detail.mergedTo"
                class="co-build-notice"
                :title="t('coBuild.detail.mergedInto', { title: detail.mergedTo.title })"
              >
                <BButton size="inline" @click="router.push(`/co-build/${detail.mergedTo.id}`)">{{
                  t('coBuild.detail.openMerged')
                }}</BButton>
              </MobileNoticeStrip>
              <CommunityMarkdown class="co-build-doc" :body="detail.content" />
              <CoBuildConversation :detail="detail" :removable="isRoot" :disabled="locked" @remove="removeReply" />
              <section v-if="writing" :key="`${detail.id}:${writing.kind}`" class="co-build-section">
                <label class="co-build-section__title" :for="inputId">{{
                  t(`coBuild.detail.${writing.kind}Title`)
                }}</label>
                <CoBuildMessage
                  v-for="note in writing.notes"
                  :key="note.id"
                  :name="t('coBuild.detail.me')"
                  :avatar="user.headPicture"
                  :time="note.createTime"
                  :content="note.content"
                />
                <CoBuildComposer
                  :input-id="inputId"
                  :placeholder="t(`coBuild.detail.${writing.kind}Placeholder`)"
                  :hint="t(writing.hint)"
                  :disabled="locked"
                  :send="sendText"
                />
              </section>
              <template v-if="isRoot">
                <section v-if="detail.sceneNotes.length" class="co-build-section">
                  <h2 class="co-build-section__title">
                    {{ t('coBuild.admin.scenesTitle') }}<span>{{ detail.sceneNotes.length }}</span>
                    <small>{{ t('coBuild.admin.scenesHint') }}</small>
                  </h2>
                  <article v-for="note in detail.sceneNotes" :key="note.id" class="co-build-scene">
                    <CoBuildAvatar :src="note.avatar" />
                    <div>
                      <strong>{{ note.alias || t('coBuild.detail.anonymous') }}</strong>
                      <time :datetime="note.createTime">{{ publicResourceDay(note.createTime, locale) }}</time>
                      <p>{{ note.content }}</p>
                    </div>
                  </article>
                </section>
                <CoBuildAdminPanel :detail="detail" :disabled="locked" :run="run" @saved="load" />
                <section v-if="isMobile" class="co-build-section">
                  <h2 class="co-build-section__title">{{ t('coBuild.detail.progress') }}</h2>
                  <CoBuildSteps
                    removable
                    :detail="detail"
                    :disabled="locked"
                    @changelog="openChangelog"
                    @remove="removeStep"
                  />
                </section>
              </template>
            </template>
          </div>
          <aside v-if="!isMobile && !missing" class="co-build-rail">
            <div v-if="detail" class="co-build-rail__inner">
              <h2>{{ t('coBuild.detail.progress') }}</h2>
              <CoBuildSteps
                :removable="isRoot"
                :detail="detail"
                :disabled="locked"
                @changelog="openChangelog"
                @remove="removeStep"
              />
            </div>
          </aside>
        </div>
      </div>
    </div>
    <div v-if="detail && dock" class="co-build-dock">
      <CoBuildSupport v-if="dock === 'support'" :detail="detail" @toggle="vote" />
      <BButton v-else type="soft" @click="openChangelog">{{ t('coBuild.detail.viewChangelog') }}</BButton>
    </div>
  </main>
</template>

<script setup lang="ts">
  import { isAxiosError } from 'axios';
  import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink, useRoute, useRouter } from 'vue-router';
  import {
    addFeatureRequestUpdate,
    addFeatureSceneNote,
    deleteFeatureRequestUpdate,
    getFeatureRequestDetail,
    type FeatureRequestDetail,
  } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import CommunityMarkdown from '@/components/community/CommunityMarkdown.vue';
  import MobileNoticeStrip from '@/components/mobile/MobileNoticeStrip.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { parseServerTime, publicResourceDay } from '@/utils/publicResourceTime';
  import CoBuildAdminPanel from './CoBuildAdminPanel.vue';
  import CoBuildAvatar from './CoBuildAvatar.vue';
  import CoBuildComposer from './CoBuildComposer.vue';
  import CoBuildConversation from './CoBuildConversation.vue';
  import CoBuildMessage from './CoBuildMessage.vue';
  import CoBuildSteps from './CoBuildSteps.vue';
  import CoBuildSupport from './CoBuildSupport.vue';
  import CoBuildTrack from './CoBuildTrack.vue';
  import { logCoBuild, openRelease, showRejection, useFeatureVote, type CoBuildRun } from './coBuildActions';
  import { isOpenRequest } from './coBuildData';

  const { t, locale } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const inputId = useId();
  const pageRef = ref<HTMLElement | null>(null);
  const viewRef = ref<HTMLElement | null>(null);
  const isMobile = computed(() => bookmark.isMobile);
  const scroller = computed(() => (isMobile.value ? viewRef.value : pageRef.value));
  useDensityScrollAnchor(scroller);

  const detail = ref<FeatureRequestDetail | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  const missing = ref(false);
  const saving = ref(false);
  const requestId = computed(() => String(route.params.id || ''));

  const isRoot = computed(() => user.role === 'root');
  const isMember = computed(() => Boolean(user.id) && user.role !== 'visitor');
  const isOfficial = computed(() => detail.value?.sourceType === 'official');
  const isReleased = computed(
    () => detail.value?.moderationStatus === 'published' && detail.value.progressStatus === 'released',
  );
  /** 还在推进的建议才能投票和补充。 */
  const isOpen = computed(() => Boolean(detail.value) && isOpenRequest(detail.value!));
  /** 提出者不用投票也会收到进展。 */
  const notificationsOff = computed(() => isMember.value && user.preferences?.notifyFeatureRequest === false);
  const willBeNotified = computed(() => Boolean(detail.value?.viewerVoted || detail.value?.viewerIsOwner));

  const authorName = computed(() => {
    if (isOfficial.value) return t('coBuild.detail.team');
    if (detail.value?.viewerIsOwner) return t('coBuild.detail.me');
    return detail.value?.submitterAlias || t('coBuild.fromUser');
  });
  const authorAvatar = computed(() => (detail.value?.viewerIsOwner ? user.headPicture : detail.value?.submitterAvatar));
  const createdDay = computed(() =>
    detail.value
      ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(parseServerTime(detail.value.createTime))
      : '',
  );

  /** 提出者写补充说明，其他人写自己的场景；开发者用下面的处理区答复。 */
  const writing = computed(() => {
    const item = detail.value;
    if (!item || isRoot.value || !isMember.value) return null;
    const pending = item.moderationStatus === 'pending_review';
    if (!isOpen.value && !(pending && item.viewerIsOwner)) return null;
    return item.viewerIsOwner
      ? {
          kind: 'addition' as const,
          hint: `coBuild.detail.${pending ? 'additionPrivateHint' : 'additionPublicHint'}`,
          notes: [],
        }
      : { kind: 'scene' as const, hint: 'coBuild.detail.sceneHint', notes: [...item.sceneNotes].reverse() };
  });
  /** 手机底部的主操作。开发者用页尾的处理区和完整进度，不需要。 */
  const dock = computed(() => {
    if (!isMobile.value || isRoot.value) return '';
    if (isOpen.value) return 'support';
    return isReleased.value && detail.value?.releaseUrl ? 'changelog' : '';
  });

  let reading = 0;
  async function load() {
    const current = ++reading;
    const id = requestId.value;
    loading.value = true;
    failed.value = false;
    try {
      const res = await getFeatureRequestDetail(id);
      if (current !== reading) return;
      if (res?.status !== 200) throw new Error('CO_BUILD_DETAIL_FAILED');
      const switched = Boolean(detail.value) && detail.value!.id !== id;
      detail.value = res.data as FeatureRequestDetail;
      missing.value = false;
      if (switched) scroller.value?.scrollTo({ top: 0 });
    } catch (error) {
      if (current !== reading) return;
      missing.value = isAxiosError(error) && [403, 404].includes(error.response?.status || 0);
      failed.value = !missing.value;
      if (missing.value) detail.value = null;
    } finally {
      if (current === reading) loading.value = false;
    }
  }

  const { votingIds, toggleVote } = useFeatureVote(load);
  // 正在切换到另一条、投票或保存时，页面上的其他操作都先停下。
  const locked = computed(
    () => saving.value || !detail.value || detail.value.id !== requestId.value || votingIds.has(detail.value.id),
  );
  function vote() {
    if (!locked.value) void toggleVote(detail.value!);
  }

  // 切换建议或账号后，旧操作的结果不再影响当前页面。
  let context = 0;
  const run: CoBuildRun = async (id, action, operation, done) => {
    const target = detail.value;
    if (locked.value || target?.id !== id) return false;
    const current = context;
    saving.value = true;
    try {
      const res = await action();
      if (res?.status !== 200) throw new Error('CO_BUILD_ACTION_FAILED');
      logCoBuild(operation, target.title);
      if (current !== context) return false;
      if (isMobile.value) message.open({ type: 'success', content: done, placement: 'top' });
      else message.success(done);
      await load();
      return true;
    } catch (error) {
      if (current === context) showRejection(error);
      return false;
    } finally {
      if (current === context) saving.value = false;
    }
  };
  function sendText(content: string) {
    const { id } = detail.value!;
    return writing.value?.kind === 'addition'
      ? run(id, () => addFeatureRequestUpdate(id, content), '补充产品建议', t('coBuild.detail.additionSent'))
      : run(id, () => addFeatureSceneNote(id, content), '说说使用场景', t('coBuild.detail.sceneSent'));
  }
  const removeReply = (updateId: string) => confirmRemoval(updateId, 'Reply');
  const removeStep = (updateId: string, status: string) => confirmRemoval(updateId, 'Step', status);
  function confirmRemoval(updateId: string, kind: 'Reply' | 'Step', status = '') {
    if (locked.value) return;
    const { id } = detail.value!;
    Alert.alert({
      title: t(`coBuild.admin.delete${kind}Title`, { status }),
      content: t(`coBuild.admin.delete${kind}Confirm`),
      okText: t('common.delete'),
      okType: 'danger',
      onOk: () =>
        run(id, () => deleteFeatureRequestUpdate(id, updateId), '删除共建进度记录', t('coBuild.admin.deleted')),
    });
  }

  function openChangelog() {
    const url = detail.value?.releaseUrl;
    if (url) openRelease(router, url);
  }
  function goBack() {
    // 桌面的返回写着「共建轻笺」，从别处进来时也要回到看板；手机按系统习惯回到来处。
    const previous = String(router.options.history.state.back || '');
    if (isMobile.value || /^\/co-build(\?|$)/.test(previous)) returnToPreviousPage(router, '/co-build');
    else void router.replace('/co-build');
  }
  useMobileTopBar(['coBuildDetail'], { ownTopBar: true, onBack: goBack });

  watch([requestId, () => user.id, () => user.role], ([, userId, role], [, previousUser, previousRole]) => {
    context += 1;
    saving.value = false;
    missing.value = false;
    if (userId !== previousUser || role !== previousRole) detail.value = null;
    void load();
  });
  onMounted(() => {
    void load();
    logCoBuild('查看建议详情');
  });
  onBeforeUnmount(() => {
    reading += 1;
    context += 1;
  });
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-detail {
    .co-build-tokens();
    height: 100%;
    overflow: auto;
  }
  html[data-theme='night'] .co-build-detail {
    .co-build-tokens-night();
  }
  .co-build-view {
    .co-build-shell();
  }
  .co-build-panel {
    .scene-panel();
  }
  @media (max-height: 800px) {
    .co-build-view {
      padding-top: var(--ui-space-12, 12px);
    }
  }

  .co-build-band {
    padding: var(--ui-space-18, 18px) var(--ui-space-40, 40px) var(--ui-space-24, 24px);
    border-radius: 19px 19px 0 0;
    background: var(--scene-wash);
  }
  .co-build-back.b_btn {
    gap: var(--ui-space-4, 4px);
    margin-left: calc(0px - var(--ui-space-4, 4px));
    padding: 0;
    color: var(--scene-muted);
  }
  .co-build-band__row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-32, 32px);
    // 有没有投票按钮、是否读取完成，头部高度都一样。
    min-height: var(--ui-layout-72, 72px);
    margin-top: var(--ui-space-8, 8px);
  }
  .co-build-band__title {
    flex: 1;
    min-width: 0;
  }
  .co-build-band h1 {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
    font-weight: 700;
    line-height: 1.42;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .co-build-byline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    margin: var(--ui-space-8, 8px) 0 0;
    color: var(--scene-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: var(--ui-layout-22, 22px);

    .co-build-avatar {
      width: var(--ui-layout-22, 22px);
      height: var(--ui-layout-22, 22px);
      background: var(--workspace-content);
    }
    // 名字、模块和日期之间的小圆点。
    > * + * + *::before {
      content: '';
      display: inline-block;
      width: var(--ui-space-3, 3px);
      height: var(--ui-space-3, 3px);
      margin-right: var(--ui-space-10, 10px);
      border-radius: 50%;
      background: currentColor;
      opacity: 0.6;
      vertical-align: middle;
    }
  }
  .co-build-settings {
    color: var(--workspace-purple-text);
    text-decoration: none;
  }
  .co-build-band__support {
    display: grid;
    flex: none;
    justify-items: center;
    gap: var(--ui-space-7, 7px);
    color: var(--scene-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }
  .co-build-band__count {
    flex: none;
    color: var(--scene-muted);
    font-size: var(--ui-font-13, 13px);
  }

  .co-build-columns {
    .co-build-columns();
  }
  .co-build-columns.is-plain {
    grid-template-columns: minmax(0, 1fr);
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
  .co-build-rail h2 {
    .co-build-rail-title();
    min-height: var(--ui-layout-28, 28px);
  }
  .co-build-loading {
    position: relative;
    min-height: var(--ui-layout-200, 200px);
  }
  .co-build-missing {
    margin: 0;
    padding: var(--ui-space-64, 64px) 0;
    color: var(--workspace-muted);
    text-align: center;
  }
  .co-build-notice {
    margin-bottom: var(--ui-space-20, 20px);

    .b_btn {
      margin-top: var(--ui-space-6, 6px);
      border: 1px solid currentColor;
      color: inherit;
      background: transparent;
    }
  }
  .co-build-doc.community-markdown {
    .co-build-markdown();
  }
  .co-build-section {
    margin-top: var(--ui-space-28, 28px);
    padding-top: var(--ui-space-22, 22px);
    border-top: 1px solid var(--workspace-divider);

    .co-build-message {
      margin-top: var(--ui-space-16, 16px);
    }
    .co-build-composer {
      margin-top: var(--ui-space-10, 10px);
    }
    .co-build-message + .co-build-composer {
      margin-top: var(--ui-space-20, 20px);
    }
    .co-build-steps {
      padding-inline: 0;
    }
  }
  .co-build-section__title {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
    line-height: 1.6;

    span {
      color: var(--workspace-muted);
      font-weight: 500;
    }
    small {
      margin-left: auto;
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
    }
  }
  .co-build-scene {
    display: flex;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-12, 12px);

    .co-build-avatar {
      width: var(--ui-layout-30, 30px);
      height: var(--ui-layout-30, 30px);
    }
    > div {
      flex: 1;
      min-width: 0;
    }
    strong {
      margin-right: var(--ui-space-9, 9px);
      font-size: var(--ui-font-13, 13px);
      font-weight: var(--scene-strong);
    }
    time {
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
    }
    p {
      margin: var(--ui-space-1, 1px) 0 0;
      line-height: 1.7;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  }

  .co-build-detail.is-tablet {
    .co-build-columns:not(.is-plain) {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-250, 250px);
    }
    .co-build-main,
    .co-build-band {
      padding-inline: var(--ui-space-24, 24px);
    }
  }

  // 手机：导航栏与标题共用同一块渐变，正文从下方的白色面板接上。
  .co-build-detail.is-mobile {
    .co-build-mobile();
    background: var(--scene-wash);

    .co-build-view {
      .co-build-scroll();
      max-width: none;
      margin: 0;
      padding: 0;
    }
    .co-build-panel {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }
    .co-build-band {
      padding: var(--ui-space-4, 4px) var(--ui-space-16, 16px) var(--ui-space-20, 20px);
      border-radius: 0;
      background: transparent;
    }
    .co-build-band__row {
      min-height: 0;
      margin-top: 0;
    }
    .co-build-band h1 {
      font-size: var(--ui-font-20, 20px);
      line-height: 1.45;
    }
    .co-build-columns {
      display: flex;
      flex: 1 0 auto;
      min-height: 0;
    }
    .co-build-main {
      .scene-sheet();
      flex: 1;
      padding-bottom: var(--ui-space-24, 24px);
    }
    .co-build-section {
      margin-top: var(--ui-space-24, 24px);
    }
    .co-build-dock {
      .co-build-dock();
    }
    .co-build-dock .b_btn {
      width: 100%;
      height: var(--ui-control-46, 46px);
      border-radius: 12px;
      font-size: var(--ui-font-15, 15px);
      font-weight: var(--scene-strong);
    }
  }
</style>
