import { reactive } from 'vue';
import { OPINION_KINDS } from './opinionTypes';

const emptyDraft = () => ({
  type: OPINION_KINDS[0].value,
  content: '',
  images: [] as { id: number; src: string }[],
  phone: '',
  showContact: false,
});

// 只存在内存里：离开页面去共建、聊天或帮助后回来仍在，刷新或关闭后不保留。
const draft = reactive(emptyDraft());
let owner = '';
let ownerIsGuest = false;

export function resetOpinionDraft() {
  Object.assign(draft, emptyDraft());
}

/** 草稿只属于写它的账号；访客登录后是同一个人，继续保留。 */
export function claimOpinionDraft(userId: string, isGuest: boolean) {
  if (owner !== userId && !(ownerIsGuest && !isGuest)) resetOpinionDraft();
  owner = userId;
  ownerIsGuest = isGuest;
  return draft;
}
