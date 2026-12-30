import { apiBaseGet, apiBasePost } from '@/http/request';
import type { CheckoutPaymentProvider } from './supportApi';

export type MembershipTool = 'bookmark' | 'workshop' | 'resource';

export interface MembershipCenterData {
  dayKey: string;
  timezone: string;
  active: boolean;
  activatedAt: string | null;
  amount: number;
  aiClaimed: boolean;
  skuId: 'lifetime-member';
  catalogVersion: string;
  providers: CheckoutPaymentProvider[];
  alipayWapAvailable?: boolean;
  remaining: Record<MembershipTool, number> | null;
  frame: string | null;
  background: string | null;
}

export async function getMembershipCenter(): Promise<MembershipCenterData> {
  const response = await apiBaseGet('/api/support/membership', undefined, { silent: true });
  const data = response.data;
  if (
    response.status !== 200 ||
    typeof data?.active !== 'boolean' ||
    !Number.isFinite(data.amount) ||
    !Array.isArray(data.providers) ||
    (!data.active && data.providers.length && (data.skuId !== 'lifetime-member' || !data.catalogVersion))
  )
    throw new Error('Membership is unavailable');
  return data;
}

export async function claimDailyMemberAi(): Promise<{ dayKey: string; awarded: number }> {
  const response = await apiBasePost('/api/support/membership/daily-ai', {}, { silent: true });
  if (response.status !== 200) throw new Error('Membership reward is unavailable');
  return response.data;
}

export interface BookmarkAutoCheck {
  enabled: boolean;
  total: number;
  checkedToday: number;
  /** 第一遍已经查了多少个；查完后为 null。 */
  firstRunChecked: number | null;
  suspect: number;
  /** 能打开，但停在另一个网站。 */
  moved: number;
  unknown: number;
  archived: number;
  lastCheckedAt: string | null;
  recent: {
    id: string;
    name: string;
    url: string;
    iconUrl: string | null;
    suspect: boolean;
    changedAt: string;
    hasSnapshot: boolean;
  }[];
}

export async function getBookmarkAutoCheck(): Promise<BookmarkAutoCheck> {
  const response = await apiBaseGet('/api/support/membership/auto-check', undefined, { silent: true });
  if (response.status !== 200) throw new Error('Automatic link checks are unavailable');
  return response.data;
}

export async function setBookmarkAutoCheck(enabled: boolean): Promise<BookmarkAutoCheck> {
  const response = await apiBasePost('/api/support/membership/auto-check', { enabled }, { silent: true });
  if (response.status !== 200) throw new Error('Automatic link checks could not be saved');
  return response.data;
}
