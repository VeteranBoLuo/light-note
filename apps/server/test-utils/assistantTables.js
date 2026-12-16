import { readFile } from 'node:fs/promises';

// 仅用草稿服务的隔离用例不安装完整助手表。保留相同的修订与限制读取语义。
export async function installCapturePolicy(db) {
  await db.query('CREATE TABLE ai_capability_revisions (revision INT PRIMARY KEY, settings JSON NOT NULL)');
  await db.query('INSERT INTO ai_capability_revisions VALUES (1, JSON_OBJECT())');
}

export async function installAssistantTables(db) {
  for (const name of ['tasks', 'context', 'policy', 'window']) {
    const file = new URL('../migrations/20261215_ai_assistant_' + name + '.sql', import.meta.url);
    await db.query(await readFile(file, 'utf8'));
  }
  for (const file of [
    '20260809_admin_operation_audit.sql',
    '20261216_ai_assistant_publication.sql',
    '20261216_ai_assistant_writes.sql',
    '20261216_ai_capability_controls.sql',
  ]) {
    await db.query(await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'));
  }
}
