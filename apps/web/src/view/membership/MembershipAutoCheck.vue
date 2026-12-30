<template>
  <BCard
    as="section"
    class="auto-check"
    :class="{ 'is-mobile': device.isMobile, 'is-loading': !data && !failed }"
    :padding="device.isMobile ? '16px' : '20px 26px'"
    aria-labelledby="member-auto-check-title"
  >
    <header>
      <h2 id="member-auto-check-title">{{ t('membership.autoCheck') }}</h2>
      <BSwitch
        v-if="data&&!readonly"
        controlled
        :checked="data.enabled"
        :disabled="saving"
        :aria-label="t('membership.autoCheck')"
        @change="toggle"
      />
    </header>
    <p v-if="failed" class="failed" role="alert">
      <span>{{ t('membership.autoCheckLoadFailed') }}</span>
      <BButton type="text" @click="load">{{ t('common.retry') }}</BButton>
    </p>
    <BLoading v-else-if="!data" delayed inline loading :title="t('membership.loading')" />
    <template v-else>
      <p class="status" role="status">{{ status }}</p>
      <div v-if="state === 'First'" class="progress">
        <BProgress
          :percent="(100 * firstRun) / data.total"
          stroke-color="var(--pass-ring)"
          trail-color="var(--pass-gold-bg)"
          :aria-label="t('membership.autoCheck')"
        />
        <small
          ><strong>{{ n(firstRun) }}</strong> / {{ n(data.total) }}</small
        >
      </div>
      <!-- 都是全部书签的累计。有结果可看的带箭头，直达整理中心对应的列表。 -->
      <div v-else-if="data.total" class="counts" :class="{ dense: counts.some((item) => item.count >= 1000) }">
        <component
          :is="item.to ? 'RouterLink' : 'div'"
          v-for="item in counts"
          :key="item.label"
          :to="item.to"
          :class="{ dead: item.dead }"
        >
          <strong>{{ n(item.count) }}</strong>
          <span
            >{{ t(item.label) }}<SvgIcon v-if="item.to" :src="icon.arrow_right" size="12" aria-hidden="true"
          /></span>
        </component>
      </div>
      <ul v-if="state === 'Weekly' && data.recent.length" class="recent" :aria-label="t('membership.autoCheckRecent')">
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
      <p v-else class="note" :class="{ fine: state === 'Weekly' && !data.suspect }">
        <SvgIcon
          :src="state === 'Weekly' && !data.suspect ? icon.organize.check : icon.bookmarkManage.healthCheck"
          size="17"
          aria-hidden="true"
        />
        <span>
          {{ t(`membership.autoCheck${state}Hint`) }}
          <RouterLink v-if="state === 'Empty'" to="/home">{{ t('membership.autoCheckAdd') }}</RouterLink>
        </span>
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

  defineProps<{readonly?:boolean}>();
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
  const status = computed(() => {
    const { total, checkedToday, lastCheckedAt } = data.value!;
    const compact = device.isMobile && state.value === 'Weekly' && total >= 1000;
    const parts = [t(compact ? 'membership.autoCheckTotal' : 'membership.autoCheck' + state.value, { n: n(total) })];
    if (state.value === 'Weekly' && checkedToday) parts.push(t('membership.autoCheckToday', { n: n(checkedToday) }));
    else if ((state.value === 'Weekly' || state.value === 'Off') && lastCheckedAt)
      parts.push(t('membership.autoCheckLast', { date: day(lastCheckedAt) }));
    return parts.join(' · ');
  });
  // 跳到别处和没法判断的，有才列出来。
  const counts = computed(() => {
    const { suspect, moved, unknown, archived } = data.value!;
    const list = (health?: string) => ({ path: '/organize', query: { issue: 'bookmark_health', health } });
    return [
      { label: 'membership.autoCheckBroken', count: suspect, dead: suspect > 0, to: suspect ? list() : undefined },
      { label: 'membership.autoCheckMoved', count: moved, to: moved ? list('moved') : undefined },
      { label: 'membership.autoCheckUnknown', count: unknown, to: unknown ? list('unknown') : undefined },
      { label: 'membership.autoCheckArchived', count: archived },
    ].filter((item, index) => item.count || index === 0 || index === 3);
  });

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
  .note a,
  .failed .b_btn,
  .recent .b_btn {
    color: var(--workspace-purple-text);
    font-size: inherit;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .note a:hover {
    color: var(--primary-color);
  }
  .status {
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--sub-text-color);
    line-height: 1.6;
  }
  .progress {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    margin-top: var(--ui-space-20, 20px);

    > :first-child {
      flex: 1;
    }
    small {
      color: var(--sub-text-color);
      font-size: inherit;
      font-variant-numeric: tabular-nums;
    }
    strong {
      font-size: var(--ui-font-24, 24px);
      line-height: 1.2;
    }
  }
  .counts {
    display: flex;
    margin-top: var(--ui-space-16, 16px);

    > * {
      flex: 1 1 0;
      min-width: 0;
      padding-inline-start: var(--ui-space-20, 20px);
      border-inline-start: 1px solid var(--surface-divider-color);
      color: var(--sub-text-color);
      text-decoration: none;
    }
    > :first-child {
      padding-inline-start: 0;
      border: 0;
    }
    > a:hover span {
      color: var(--workspace-purple-text);
    }
    strong {
      display: block;
      font-size: var(--ui-font-26, 26px);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.01em;
      line-height: 1.2;
    }
    span {
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-3, 3px);
      margin-top: var(--ui-space-3, 3px);
      line-height: 1.5;
    }
  }
  .dead,
  .counts .dead,
  .dead strong {
    color: var(--warning-color);
  }
  .dead span {
    font-weight: 600;
  }
  .recent {
    margin-top: var(--ui-space-16, 16px);

    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto auto minmax(var(--ui-layout-60, 60px), auto);
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-height: var(--ui-control-40, 40px);
      border-top: 1px solid var(--surface-divider-color);
    }
    b {
      overflow: hidden;
      font-weight: 600;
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
      color: var(--sub-text-color);
      text-align: end;
    }
    .b_btn {
      justify-self: end;
      height: auto;
      padding: 0;
    }
  }
  .note {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-9, 9px);
    margin: var(--ui-space-18, 18px) 0 0;
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    border-radius: var(--ui-space-11, 11px);
    background: var(--surface-panel-bg);
    color: var(--sub-text-color);
    text-wrap: pretty;

    > :first-child {
      flex: none;
      margin-top: var(--ui-space-2, 2px);
    }
    &.fine > :first-child {
      color: var(--success-color);
    }
  }
  .failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--ui-space-4, 4px);
    margin: var(--ui-space-16, 16px) 0 0;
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
    .counts,
    .recent {
      margin-top: var(--ui-space-14, 14px);
    }
    .counts > * {
      flex-basis: auto;
      padding-inline-start: var(--ui-space-12, 12px);
    }
    .counts > :first-child {
      padding-inline-start: 0;
    }
    .counts strong {
      font-size: var(--ui-font-23, 23px);
    }
    .counts span {
      font-size: var(--ui-font-12, 12px);
    }
    .recent li {
      display: flex;
      min-height: var(--ui-control-44, 44px);
    }
    .recent b {
      flex: 1;
    }
    .recent .b_btn {
      min-height: var(--ui-control-44, 44px);
    }
    // 只放大可点范围，不改变看到的大小。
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
  // 大数值和窄屏给每个结果留出足够的宽度，保留进入列表的箭头。
  .paired-counts() {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: var(--ui-space-12, 12px);
    > :nth-child(odd) {
      padding-inline-start: 0;
      border: 0;
    }
  }
  .is-mobile .counts.dense {
    .paired-counts();
  }
  @media (max-width: 379px) {
    .is-mobile .counts {
      .paired-counts();
    }
  }
</style>
