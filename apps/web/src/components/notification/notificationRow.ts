import { notificationPresentation } from '@lightnote/shared/notification-presentation';
import type { Composer } from 'vue-i18n';
import type { NotificationItem } from '@/composables/useNotification';
import icon from '@/config/icon';

export function notificationMeta(item: NotificationItem) {
  if (typeof item.meta !== 'string') return item.meta || {};
  try {
    return JSON.parse(item.meta) || {};
  } catch {
    return {};
  }
}

export function reminderId(item: NotificationItem) {
  return item.type === 'todo_reminder' ? String(notificationMeta(item).todoId || '').trim() : '';
}

export function reminderState(item: NotificationItem) {
  if (!reminderId(item)) return 'unavailable';
  return item.todoState === 'completed' || item.todoState === 'unavailable' ? item.todoState : 'pending';
}

export function reminderAction(item: NotificationItem, label: string, disabled: boolean) {
  return reminderState(item) === 'pending'
    ? [{ key: 'complete-todo', label, icon: icon.growth.action, disabled }]
    : [];
}

// 只调整站内列表的阅读顺序。保留详情原文、推送文案及批量审核的结果统计。
export function notificationRow(item: NotificationItem, locale: string, t: Composer['t']) {
  const meta = notificationMeta(item);
  const review = item.type === 'public_resource' && meta.kind === 'result' && !meta.counts ? meta.action : null;
  const saved = item.type === 'public_resource' && meta.kind === 'save' ? meta.resourceKind : null;
  let { title, content } = notificationPresentation({ ...item, meta }, locale);
  if (item.type === 'todo_reminder' && content.trim()) {
    title = content.trim();
    content = t('notification.tabTodoReminder');
  } else if (['approve', 'reject', 'remove', 'unlock'].includes(review)) {
    title = t('notification.review.' + review);
    const resource = meta.resourceTitle ? t('notification.resourceTitle', { name: meta.resourceTitle }) : '';
    content = [resource, meta.reason].filter(Boolean).join(' · ');
  } else if (meta.weeklyReport) {
    title = title.replace(/^📊\s*/u, '');
  }
  return { item, title, content, meta, review, saved };
}
