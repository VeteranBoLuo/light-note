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
