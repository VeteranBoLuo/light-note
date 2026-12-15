import { computed, onScopeDispose, ref, watch } from 'vue';
import { FEATURE_ANNOUNCEMENTS } from '@lightnote/shared';
import { getAnnualReportDefinition, isAnnualReportOpen } from '@lightnote/shared/annual-report';
import { RoleEnum } from '@/config/bookmarkCfg';
import userApi from '@/api/userApi';
import { getAnnualReportStatus } from '@/api/growthApi';
import { useUserStore } from '@/store';
import {
  featureAnnouncementSeenVersion,
  hasLocalFeatureAnnouncementSeen,
  markLocalFeatureAnnouncementSeen,
  shouldShowFeatureAnnouncement,
  withFeatureAnnouncementSeen,
} from '@/utils/featureAnnouncements';

export const ANNUAL_REPORT_YEAR = 2026;
const ANNOUNCEMENT = FEATURE_ANNOUNCEMENTS.ANNUAL_REPORT_2026;
const definition = getAnnualReportDefinition(ANNUAL_REPORT_YEAR)!;

// 长时间停留在工作台或 App 从后台恢复时重新判断边界，不沿用上一个阶段的入口缓存。
function useEntryPhase() {
  const phase = ref<'preview' | 'open' | 'ended'>('preview');
  let timer: ReturnType<typeof setTimeout> | undefined;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    const end = Date.parse(definition.entryUntil);
    phase.value = now >= end ? 'ended' : isAnnualReportOpen(definition, now) ? 'open' : 'preview';
    if (phase.value === 'ended') return;
    const next = phase.value === 'preview' ? Date.parse(definition.openFrom) : end;
    timer = setTimeout(sync, Math.min(next - now, 2_147_483_647));
  }
  sync();
  document.addEventListener('visibilitychange', sync);
  onScopeDispose(() => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', sync);
  });
  return phase;
}

interface EntryStatus {
  ownerKey: string;
  available: boolean;
  eligible: boolean;
  entryActive: boolean;
}

// 同一账号在一次会话内只查一次入口状态；成长中心与「今日」共用结果和在途请求。
const cachedStatus = ref<EntryStatus | null>(null);
const seenVersion = ref(0);
let inflight: Promise<void> | null = null;
let inflightOwner = '';

// 预览仅在本机消除提醒，不能占用正式开放后的同一账号已读记录。
function localOwnerKey(user: ReturnType<typeof useUserStore>, preview: boolean) {
  return preview ? `preview:${user.id}` : user.id;
}

function ownerKeyOf(user: ReturnType<typeof useUserStore>) {
  return `${user.id || ''}|${user.role || ''}`;
}

/**
 * 关闭只收起「今日」，打开报告才清除成长中心红点并停止正式通知。
 * 游客与管理员代看不写入。
 */
export async function markAnnualReportSeen(action: 'dismiss' | 'open') {
  const user = useUserStore();
  if (!user.id || user.role === 'visitor' || user.visitorWorkspace || user.adminContext) return;
  const preview = !isAnnualReportOpen(definition);
  if (preview && user.role !== RoleEnum.Root && user.role !== RoleEnum.TEST) return;
  const opened = action === 'open';
  const localKey = localOwnerKey(user, preview);
  const key = opened ? ANNOUNCEMENT.openedKey : ANNOUNCEMENT.id;
  if (!preview && featureAnnouncementSeenVersion(user.preferences, key) === ANNOUNCEMENT.version) return;

  // 两个本机标记分开保存，打开后即使同步还没完成，返回成长中心也不再显示红点。
  markLocalFeatureAnnouncementSeen(ANNOUNCEMENT.id, localKey);
  if (opened) markLocalFeatureAnnouncementSeen(ANNOUNCEMENT.id, `opened:${localKey}`);
  seenVersion.value++;
  if (preview) return;

  const owner = ownerKeyOf(user);
  user.preferences = withFeatureAnnouncementSeen(user.preferences, ANNOUNCEMENT.id) as typeof user.preferences;
  try {
    const res = await userApi.markFeatureAnnouncementSeen({
      announcementId: ANNOUNCEMENT.id,
      version: ANNOUNCEMENT.version,
      opened,
    });
    // 关闭过入口的账号也要上报首次打开。只有保存成功才跳过再次上报。
    if (opened && res?.status === 200 && res.data?.persisted && owner === ownerKeyOf(user) && !user.adminContext) {
      user.preferences = {
        ...user.preferences,
        featureAnnouncements: {
          ...user.preferences?.featureAnnouncements,
          [ANNOUNCEMENT.id]: ANNOUNCEMENT.version,
          [ANNOUNCEMENT.openedKey]: ANNOUNCEMENT.version,
        },
      };
    }
  } catch (error) {
    console.warn('记录年度报告已读失败:', error);
  }
}

/**
 * 年度报告入口（成长中心按钮、移动「今日」入口行）。
 * 游客、管理员代看都不请求。成长中心红点按打开记录判断，「今日」另检查是否已关闭。
 */
export function useAnnualReportEntry() {
  const user = useUserStore();
  const phase = useEntryPhase();
  const ownerKey = computed(() => `${ownerKeyOf(user)}|${phase.value}`);
  const enabled = computed(
    () =>
      Boolean(user.id) &&
      user.role !== RoleEnum.VISITOR &&
      !user.visitorWorkspace &&
      !user.adminContext &&
      phase.value !== 'ended' &&
      (phase.value === 'open' || user.role === RoleEnum.Root || user.role === RoleEnum.TEST),
  );

  async function refresh() {
    if (!enabled.value) return;
    const owner = ownerKey.value;
    if (cachedStatus.value?.ownerKey === owner) return;
    if (inflight && inflightOwner === owner) return inflight;
    inflightOwner = owner;
    inflight = (async () => {
      try {
        const res = await getAnnualReportStatus(definition.year);
        if (owner !== ownerKey.value || res?.status !== 200 || !res.data) return;
        cachedStatus.value = {
          ownerKey: owner,
          available: Boolean(res.data.available),
          eligible: Boolean(res.data.eligible),
          entryActive: Boolean(res.data.entryActive),
        };
      } catch (error) {
        // 入口只是锦上添花，失败时保持隐藏，不打扰当前页面。
        console.warn('获取年度报告入口状态失败:', error);
      } finally {
        if (inflightOwner === owner) inflight = null;
      }
    })();
    return inflight;
  }

  watch(
    [enabled, ownerKey],
    () => {
      if (cachedStatus.value && cachedStatus.value.ownerKey !== ownerKey.value) cachedStatus.value = null;
      void refresh();
    },
    { immediate: true },
  );

  const status = computed(() =>
    enabled.value && cachedStatus.value?.ownerKey === ownerKey.value ? cachedStatus.value : null,
  );
  const visible = computed(() => {
    const current = status.value;
    return Boolean(current?.available && current.eligible && current.entryActive);
  });

  const unseen = computed(() => {
    void seenVersion.value;
    if (!visible.value) return false;
    const preview = phase.value === 'preview';
    if (hasLocalFeatureAnnouncementSeen(ANNOUNCEMENT.id, `opened:${localOwnerKey(user, preview)}`)) return false;
    return preview || featureAnnouncementSeenVersion(user.preferences, ANNOUNCEMENT.openedKey) !== ANNOUNCEMENT.version;
  });

  const todayVisible = computed(() => {
    void seenVersion.value;
    if (!unseen.value) return false;
    if (phase.value === 'preview') {
      return !hasLocalFeatureAnnouncementSeen(ANNOUNCEMENT.id, localOwnerKey(user, true));
    }
    return shouldShowFeatureAnnouncement({
      announcementId: ANNOUNCEMENT.id,
      guest: false,
      preferences: user.preferences,
      localOwnerKey: user.id,
    });
  });

  async function dismissToday() {
    if (todayVisible.value) await markAnnualReportSeen('dismiss');
  }

  return {
    year: definition.year,
    route: `/growth/annual/${definition.year}`,
    visible,
    unseen,
    refresh,
    todayVisible,
    dismissToday,
  };
}
