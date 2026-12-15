import { formatTodoDueAt, normalizeTodoLocale } from './todoDateFormat.js';

export function buildTodoReminderEmail(reminder, siteUrl = process.env.SITE_URL || 'https://boluo66.top') {
  const locale = normalizeTodoLocale(reminder?.locale);
  const english = locale === 'en-US';
  const title = String(reminder?.todo?.title || '');
  const description = reminder?.todo?.description ? String(reminder.todo.description).slice(0, 1000) : '';
  const dueAt = formatTodoDueAt(reminder?.todo?.dueAt, locale);
  const link = `/inbox?tab=todo&todoId=${encodeURIComponent(reminder?.todoId || '')}`;
  const cleanSiteUrl = String(siteUrl).replace(/\/$/, '');
  const lines = english
    ? ['Your Light Note todo reminder is due.', '', `Todo: ${title}`]
    : ['你设置的待办提醒已到时间。', '', `待办：${title}`];
  if (description) lines.push(english ? `Description: ${description}` : `说明：${description}`);
  if (dueAt) lines.push(english ? `Due: ${dueAt}` : `截止时间：${dueAt}`);
  lines.push(
    '',
    `${english ? 'Open Light Note “Inbox” to handle it: ' : '打开轻笺“待处理”查看：'}${cleanSiteUrl}${link}`,
  );
  return {
    subject: `${english ? 'Light Note todo reminder: ' : '轻笺待办提醒：'}${title.slice(0, 120)}`,
    text: lines.join('\n'),
  };
}
