<template>
  <BCard
    as="section"
    class="auto-check"
    :class="{ 'is-mobile': device.isMobile, 'is-loading': !data && !failed }"
    :padding="device.isMobile ? '16px' : '22px 26px 24px'"
    aria-labelledby="member-auto-check-title"
  >
    <header>
      <h2 id="member-auto-check-title">{{ t('membership.autoCheck') }}</h2>
      <BSwitch
        v-if="data"
        controlled
        :checked="data.enabled"
        :disabled="saving"
        :aria-label="t('membership.autoCheck')"
        @change="toggle"
      />
    </header>
    <p v-if="failed" class="note failed" role="alert">
      <span>{{ t('membership.autoCheckLoadFailed') }}</span>
      <BButton type="text" @click="load">{{ t('common.retry') }}</BButton>
    </p>
    <BLoading v-else-if="!data" delayed inline loading :title="t('membership.loading')" />
    <template v-else>
      <div class="status">
        <span class="tile"><SvgIcon :src="icon.bookmarkManage.healthCheck" size="24" aria-hidden="true" /></span>
        <div class="copy" role="status">
          <strong>{{ t('membership.autoCheck' + state, { n: n(data.total) }) }}</strong>
          <p v-if="state === 'First' || state === 'Empty'">{{ t(`membership.autoCheck${state}Hint`) }}</p>
          <p v-else>
            <span v-if="state === 'Weekly' && data.checkedToday">{{
              t('membership.autoCheckToday', { n: n(data.checkedToday) })
            }}</span>
            <span v-else-if="data.lastCheckedAt">{{
              t('membership.autoCheckLast', { date: day(data.lastCheckedAt) })
            }}</span>
            <span v-if="state === 'Off'">{{ t('membership.autoCheckKept') }}</span>
          </p>
        </div>
      </div>
      <div v-if="state === 'First'" class="progress">
        <BProgress size="small" :percent="(100 * firstRun) / data.total" :aria-label="t('membership.autoCheck')" />
        <small>{{ n(firstRun) }} / {{ n(data.total) }}</small>
      </div>
      <template v-else-if="data.total">
        <div class="counts">
          <component
            :is="data.suspect ? 'RouterLink' : 'div'"
            :class="{ dead: data.suspect }"
            :to="data.suspect ? { path: '/organize', query: { issue: 'bookmark_health' } } : undefined"
          >
            <strong>{{ n(data.suspect) }}</strong
            ><span>{{ t('membership.autoCheckBroken') }}{{ data.suspect ? ' →' : '' }}</span>
          </component>
          <div
            ><strong>{{ n(data.archived) }}</strong
            ><span>{{ t('membership.autoCheckArchived') }}</span></div
          >
        </div>
        <!-- 和上面两项一样是全部书签的累计，不跟在“今天查了”后面，以免看成当天的数量。 -->
        <p v-if="data.moved || data.unknown" class="others">
          <RouterLink
            v-if="data.moved"
            :to="{ path: '/organize', query: { issue: 'bookmark_health', health: 'moved' } }"
            >{{ t('membership.autoCheckMoved', { n: n(data.moved) }) }} →</RouterLink
          >
          <RouterLink
            v-if="data.unknown"
            :to="{ path: '/organize', query: { issue: 'bookmark_health', health: 'unknown' } }"
            >{{ t('membership.autoCheckUnknown', { n: n(data.unknown) }) }} →</RouterLink
          >
        </p>
      </template>
      <div v-if="state === 'Weekly' && data.recent.length" class="recent">
        <h3>{{ t('membership.autoCheckRecent') }}</h3>
        <ul>
          <li v-for="item in data.recent" :key="item.id">
            <BookmarkFavicon :bookmark-id="item.id" :src="item.iconUrl || ''" :size="14" :tile-size="20" />
            <b :title="item.name || item.url">{{ item.name || item.url }}</b>
            <em :class="{ dead: item.suspect }">{{
              t(item.suspect ? 'bookmarkMg.broken' : 'membership.autoCheckBack')
            }}</em>
            <time>{{ day(item.changedAt) }}</time>
            <BButton v-if="item.hasSnapshot" type="text" @click="openArchive(item.id)">{{
              t('membership.autoCheckView')
            }}</BButton>
          </li>
        </ul>
      </div>
      <ul v-else-if="tips.length" class="tips">
        <li v-for="tip in tips" :key="tip">{{ t('membership.autoCheckTip' + tip) }}</li>
      </ul>
      <p v-else-if="state === 'Off'" class="note">{{ t('membership.autoCheckResume') }}</p>
      <p v-else class="note">
        <RouterLink to="/home">{{ t('membership.autoCheckAdd') }} →</RouterLink>
      </p>
    </template>
    <BookmarkSnapshotModal v-if="archiveId" v-model:visible="archiveVisible" :bookmark-id="archiveId" />
  </BCard>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getBookmarkAutoCheck, setBookmarkAutoCheck, type BookmarkAutoCheck } from '@/api/membershipApi';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { parseServerTime, publicResourceDay } from '@/utils/publicResourceTime';

  const BookmarkSnapshotModal = defineAsyncComponent(
    () => import('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue'),
  );
  const FIRST_RUN_POLL_MS = 5000;

  const { t, n, locale } = useI18n();
  const device = bookmarkStore();
  const data = ref<BookmarkAutoCheck | null>(null);
  const failed = ref(false);
  const saving = ref(false);
  const archiveId = ref('');
  const archiveVisible = ref(false);

  // 取值同时是文案 key 的后缀。
  const state = computed(() => {
    if (!data.value?.enabled) return 'Off';
    if (!data.value.total) return 'Empty';
    return data.value.firstRunChecked == null ? 'Weekly' : 'First';
  });
  const firstRun = computed(() => data.value?.firstRunChecked ?? 0);
  const tips = computed(
    () => ({ First: ['Weekly', 'Mark', 'Archive'], Weekly: ['Mark', 'Archive'], Off: [], Empty: [] })[state.value],
  );

  function day(value: string) {
    const days = (new Date().setHours(0, 0, 0, 0) - parseServerTime(value).setHours(0, 0, 0, 0)) / 86_400_000;
    return days < 1.5
      ? new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(-Math.round(days), 'day')
      : publicResourceDay(value, locale.value);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let request = 0;
  async function load() {
    const current = ++request;
    clearTimeout(timer);
    try {
      const result = await getBookmarkAutoCheck();
      if (current !== request) return;
      data.value = result;
      failed.value = false;
    } catch {
      if (current !== request) return;
      // 已经有结果时，后台刷新失败不打断查看。
      failed.value = !data.value;
    }
    if (data.value && state.value === 'First' && !document.hidden) timer = setTimeout(load, FIRST_RUN_POLL_MS);
  }

  async function toggle(enabled: boolean) {
    request++;
    clearTimeout(timer);
    saving.value = true;
    try {
      data.value = await setBookmarkAutoCheck(enabled);
    } catch {
      message.error(t('membership.autoCheckSaveFailed'));
    } finally {
      saving.value = false;
    }
    void load();
  }

  function openArchive(id: string) {
    archiveId.value = id;
    archiveVisible.value = true;
  }

  function onVisible() {
    if (!document.hidden && !saving.value) void load();
  }
  onMounted(() => {
    void load();
    document.addEventListener('visibilitychange', onVisible);
  });
  onBeforeUnmount(() => {
    request++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  });
</script>

<style scoped lang="less">
  .auto-check {
    min-width: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
  }
  // 读取完成前先占住大致高度，手机上下方内容不会突然下移。
  .is-loading {
    min-height: var(--ui-layout-220, 220px);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  h2,
  strong,
  b {
    color: var(--text-color);
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
    line-height: 1.4;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a,
  .failed .b_btn,
  .recent .b_btn {
    color: var(--workspace-purple-text);
    font-size: inherit;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  a:not(.dead):hover {
    color: var(--primary-color);
  }
  .status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    margin-top: var(--ui-space-16, 16px);
  }
  .tile {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    border-radius: var(--ui-space-14, 14px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .copy {
    flex: 1;
    min-width: 0;

    strong {
      display: block;
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: 1.5;
    }
    p {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--ui-space-10, 10px);
      margin: var(--ui-space-2, 2px) 0 0;
    }
  }
  .progress {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-16, 16px);

    > :first-child {
      flex: 1;
    }
    small {
      font-size: var(--ui-font-12, 12px);
      font-variant-numeric: tabular-nums;
    }
  }
  .counts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-16, 16px);

    > * {
      display: flex;
      align-items: baseline;
      gap: var(--ui-space-6, 6px);
      min-width: 0;
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
      border-radius: var(--ui-space-10, 10px);
      background: var(--surface-panel-bg);
      white-space: normal;
    }
    > .dead:hover {
      background: var(--workspace-hover, var(--surface-divider-color));
    }
    strong {
      font-size: var(--ui-font-22, 22px);
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
    }
  }
  .dead,
  .dead strong {
    color: var(--warning-color);
  }
  .others {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--ui-space-18, 18px);
    margin: var(--ui-space-10, 10px) 0 0;

    a:not(:hover) {
      color: inherit;
      font-weight: 400;
    }
  }
  .recent {
    margin-top: var(--ui-space-16, 16px);

    h3 {
      margin: 0 0 var(--ui-space-4, 4px);
      font-size: inherit;
      font-weight: 500;
    }
    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto auto minmax(var(--ui-layout-60, 60px), auto);
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-height: var(--ui-control-32, 32px);
    }
    b {
      overflow: hidden;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    em {
      font-style: normal;
      font-weight: 600;

      &:not(.dead) {
        color: var(--success-color);
      }
    }
    time {
      min-width: var(--ui-layout-72, 72px);
      text-align: end;
    }
    .b_btn {
      justify-self: end;
      height: auto;
      padding: 0;
    }
  }
  .tips {
    display: grid;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-18, 18px);

    li {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);

      &::before {
        flex: none;
        width: var(--ui-space-6, 6px);
        height: var(--ui-space-6, 6px);
        border-radius: 50%;
        background: var(--primary-color);
        content: '';
      }
    }
  }
  .note {
    margin: var(--ui-space-16, 16px) 0 0;
  }
  .failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--ui-space-4, 4px);
  }
  @media (max-width: 1099px) {
    .recent li {
      grid-template-columns: auto minmax(0, 1fr) auto minmax(var(--ui-layout-60, 60px), auto);
    }
    .recent time {
      display: none;
    }
  }
  .is-mobile {
    .status {
      gap: var(--ui-space-12, 12px);
    }
    .counts > * {
      min-height: var(--ui-control-44, 44px);
      box-sizing: border-box;
      padding-inline: var(--ui-space-12, 12px);
    }
    .recent li {
      display: flex;
      min-height: var(--ui-control-40, 40px);
    }
    .recent b {
      flex: 1;
    }
    .recent .b_btn {
      min-height: var(--ui-control-40, 40px);
    }
    // 只放大可点范围，不改变看到的大小。
    .others a,
    .note a,
    .b-switch {
      position: relative;

      &::after {
        position: absolute;
        inset: calc(-1 * var(--ui-space-11, 11px)) calc(-1 * var(--ui-space-6, 6px));
        content: '';
      }
    }
  }
  @media (max-width: 340px) {
    .is-mobile .counts > * {
      flex-direction: column;
      gap: 0;
    }
  }
</style>
