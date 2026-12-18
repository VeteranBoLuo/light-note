// 仅用草稿服务的隔离用例不安装完整助手表。保留相同的修订与限制读取语义。
export async function installCapturePolicy(db) {
  await db.query('CREATE TABLE ai_capability_revisions (revision INT PRIMARY KEY, settings JSON NOT NULL)');
  await db.query('INSERT INTO ai_capability_revisions VALUES (1, JSON_OBJECT())');
}
