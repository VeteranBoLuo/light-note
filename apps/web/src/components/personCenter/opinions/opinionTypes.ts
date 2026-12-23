import icon from '@/config/icon';

export interface OpinionRecord {
  id: string;
  type: string;
  content: string;
  imgArray?: string | string[] | null;
  status: 'pending' | 'replied' | 'viewed';
  replyViewed?: number | boolean;
  createTime: string;
  replyContent?: string | null;
  replyTime?: string | null;
}

export type OpinionKind = 'bug' | 'ask' | 'idea';

// value 是写入数据库、供后台查看的固定名称，不随界面语言变化。legacy 只用来给旧反馈配图标。
export const OPINION_KINDS: { key: OpinionKind; value: string; legacy: string[]; icon: string }[] = [
  { key: 'bug', value: '遇到问题', legacy: ['功能故障', 'Function Fault'], icon: icon.opinion.bug },
  { key: 'ask', value: '使用疑问', legacy: [], icon: icon.userCenter.menu.help },
  { key: 'idea', value: '功能建议', legacy: ['产品建议', 'Product Suggestion'], icon: icon.userCenter.menu.coBuild },
];

/** 旧反馈保留提交时的类型名称，只有新类型随界面语言显示。 */
export function describeOpinionType(type: string, t: (key: string) => string) {
  const kind = OPINION_KINDS.find((item) => item.value === type || item.legacy.includes(type));
  return {
    key: kind?.key || 'ask',
    icon: kind?.icon || icon.userCenter.menu.feedback,
    label: kind?.value === type ? t(`personCenter.opinions.kinds.${kind.key}`) : type,
  };
}

export const isUnreadReply = (item: OpinionRecord) => item.status === 'replied' && !item.replyViewed;

export function opinionStatus(item: OpinionRecord): 'new' | 'pending' | 'replied' {
  if (item.status === 'pending') return 'pending';
  return isUnreadReply(item) ? 'new' : 'replied';
}

export function parseOpinionImages(value: OpinionRecord['imgArray']): string[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}
