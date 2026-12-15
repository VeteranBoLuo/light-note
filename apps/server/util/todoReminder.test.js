import { describe, expect, it } from 'vitest';
import { buildTodoReminderEmail } from './todoReminder.js';

describe('todoReminder', () => {
  it('中文邮件使用大众化截止时间，不泄漏 Date 默认时区字符串', () => {
    const email = buildTodoReminderEmail(
      {
        locale: 'zh-CN',
        todoId: 'todo-1',
        todo: {
          title: '测试的标题',
          description: '测试说明',
          dueAt: '2026-07-30 09:00:00',
        },
      },
      'https://example.com',
    );

    expect(email.subject).toBe('轻笺待办提醒：测试的标题');
    expect(email.text).toContain('截止时间：2026年7月30日（周四）09:00');
    expect(email.text).not.toContain('GMT+');
    expect(email.text).toContain('https://example.com/inbox?tab=todo&todoId=todo-1');
  });

  it('英文邮件按用户语言同步标题、正文和截止时间', () => {
    const email = buildTodoReminderEmail(
      {
        locale: 'en-US',
        todoId: 'todo-2',
        todo: { title: 'Review the plan', dueAt: '2026-07-30 18:05:00' },
      },
      'https://example.com/',
    );

    expect(email.subject).toBe('Light Note todo reminder: Review the plan');
    expect(email.text).toContain('Due: Thu, Jul 30, 2026, 6:05 PM');
    expect(email.text).toContain(
      'Open Light Note “Inbox” to handle it: https://example.com/inbox?tab=todo&todoId=todo-2',
    );
  });
});
