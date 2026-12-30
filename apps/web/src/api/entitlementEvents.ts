import { apiBasePost } from '@/http/request';
import { isAdminLoginPreview } from '@/utils/authStorage';
export type EntitlementEvent =
  | 'quota_insufficient'
  | 'enter_points'
  | 'enter_store'
  | 'select_item'
  | 'membership_view'
  | 'membership_details'
  | 'membership_start';
export function recordEntitlementEvent(
  event: EntitlementEvent,
  data: { flowId?: string; source?: string; skuId?: string; asset?: string } = {},
) {
  if (isAdminLoginPreview()) return;
  const { flowId, source, skuId, asset } = data;
  void apiBasePost(
    '/api/support/events',
    { event, flowId, source, skuId, asset },
    { silent: true, feedback: false },
  ).catch(() => {});
}
