import { fetchTagSpaces } from '@/api/tagSpace';
import useUserStore from '@/store/useUser';
import { buildResourceReadScope } from '@/utils/resourceReadScope';

function lastTagSpaceKey() {
  return 'light-note:last-tag-space-id:' + buildResourceReadScope(useUserStore());
}

export function readLastTagSpaceId() {
  try {
    return String(window.localStorage.getItem(lastTagSpaceKey()) || '').trim();
  } catch {
    return '';
  }
}

export function rememberTagSpaceId(id: string) {
  const normalizedId = String(id || '').trim();
  if (!normalizedId) return;
  try {
    window.localStorage.setItem(lastTagSpaceKey(), normalizedId);
  } catch {
    // 隐私模式或受限 WebView 禁用 storage 时，标签空间仍可按最近活跃标签回退。
  }
}

export function forgetTagSpaceId(id?: string) {
  try {
    const storedId = readLastTagSpaceId();
    if (!id || storedId === String(id).trim()) window.localStorage.removeItem(lastTagSpaceKey());
  } catch {
    // storage 不可用时无需额外处理。
  }
}

export async function resolveTagSpaceEntryId() {
  // 历史 ID 只决定导航目标，权限和有效性由详情首屏的请求一次校验。
  const rememberedId = readLastTagSpaceId();
  if (rememberedId) return rememberedId;
  const result = await fetchTagSpaces({ sort: 'recent', includeEmpty: true, includeMetadata: false, page: 1, pageSize: 1 });
  return String(result.items[0]?.id || '').trim();
}
