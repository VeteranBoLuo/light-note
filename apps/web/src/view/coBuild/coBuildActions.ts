import { isAxiosError } from 'axios';
import { reactive } from 'vue';
import { useRouter, type Router } from 'vue-router';
import { recordOperation } from '@/api/commonApi';
import { toggleFeatureRequestVote, type FeatureRequestItem } from '@/api/featureRequestApi';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import type { ApiResponse } from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import { useCoBuildLists } from './useCoBuildLists';

export function openRelease(router: Router, url: string) {
  if (/^\/(?![\/\\])/.test(url)) void router.push(url);
  else if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
}

export const logCoBuild = (operation: string, title = '') =>
  recordOperation({
    module: '共建轻笺',
    operation: title ? `${operation}【${title.slice(0, 40)}】` : operation,
  });

/** 详情页执行一次保存：期间锁住其他操作，成功后重新读取，返回是否成功。 */
export type CoBuildRun = (
  id: string,
  action: () => Promise<ApiResponse>,
  operation: string,
  done: string,
) => Promise<boolean>;

/** 断网、限流和服务异常由请求层提示；这里只补上服务端明确拒绝时的说明。 */
export function showRejection(error: unknown) {
  if (isAxiosError(error) && error.response) message.error(error.message);
}

/** 访客先登录，登录后回到当前页。需要登录时返回 true。 */
export function useCoBuildLogin() {
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const router = useRouter();
  return (source: 'co_build' | 'co_build_vote') => {
    if (user.id && user.role !== 'visitor') return false;
    bookmark.openAuthModal('登录', source, router.currentRoute.value.fullPath);
    return true;
  };
}

const votingIds = reactive(new Set<string>());

/** 支持和取消支持：先更新界面，失败时还原；建议已经有结果时由 refresh 取回最新状态。 */
export function useFeatureVote(refresh: () => unknown) {
  const user = useUserStore();
  const lists = useCoBuildLists();
  const requireLogin = useCoBuildLogin();

  async function toggleVote(item: Pick<FeatureRequestItem, 'id' | 'title' | 'viewerVoted' | 'voteCount'>) {
    if (requireLogin('co_build_vote') || votingIds.has(item.id)) return;
    const account = user.id;
    const before = { viewerVoted: Boolean(item.viewerVoted), voteCount: Number(item.voteCount) };
    const apply = (vote: typeof before) => {
      if (user.id !== account) return;
      Object.assign(item, vote);
      lists.patchVote(item.id, vote);
    };
    let voteDelta = 0;
    votingIds.add(item.id);
    apply({ viewerVoted: !before.viewerVoted, voteCount: before.voteCount + (before.viewerVoted ? -1 : 1) });
    try {
      const res = await toggleFeatureRequestVote(item.id);
      if (res?.status !== 200) throw new Error('VOTE_FAILED');
      const voted = Boolean(res.data?.voted);
      voteDelta = Number(voted) - Number(before.viewerVoted);
      apply({ viewerVoted: voted, voteCount: Number(res.data?.voteCount || 0) });
      logCoBuild(voted ? '支持需求' : '取消支持需求', item.title);
    } catch (error) {
      apply(before);
      showRejection(error);
      if (user.id === account && isAxiosError(error) && error.response) void refresh();
    } finally {
      votingIds.delete(item.id);
      if (user.id === account) lists.restartReading(voteDelta);
    }
  }
  return { votingIds, toggleVote };
}
