import { searchNameFields } from '@lightnote/shared/search-pinyin';
import { transaction } from './services/organizeSuggestionStorage.js';

const sources = [
  ['bookmark', 'name'],
  ['note', 'title'],
  ['files', 'file_name'],
  ['tag', 'name'],
  ['todo_items', 'title'],
  ['public_resource_revisions', 'title'],
];

const missingSearchName = '(search_pinyin IS NULL OR search_initials IS NULL)';

// 纯拉丁名称会写空串。只有 NULL 表示尚未回填，门禁只需找出每张表的首个缺口。
export async function pendingPinyinTables(db) {
  const pending = [];
  for (const [table] of sources) {
    const [rows] = await db.query(`SELECT 1 FROM ${table} WHERE ${missingSearchName} LIMIT 1`);
    if (rows.length) pending.push(table);
  }
  return pending;
}

export async function migrateSearchPinyin(db, { rebuild = false } = {}) {
  for (const [table, name] of sources) {
    const [columns] = await db.query(`SHOW COLUMNS FROM ${table}`);
    const missing = ['search_pinyin', 'search_initials'].filter((key) => !columns.some((c) => c.Field === key));
    if (missing.length) {
      await db.query(
        `ALTER TABLE ${table} ${missing.map((key) => 'ADD COLUMN ' + key + ' VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NULL').join(', ')}`,
      );
    }
    const preserveDates = columns
      .filter((c) => /on update/i.test(c.Extra))
      .map((c) => `, \`${c.Field}\`=\`${c.Field}\``)
      .join('');
    const pending = rebuild ? '1=1' : missingSearchName;
    let cursor;
    for (;;) {
      const [rows] = await db.query(
        `SELECT id, ${name} AS name FROM ${table} WHERE ${pending}
         ${cursor === undefined ? '' : 'AND id > ?'} ORDER BY id LIMIT 250`,
        cursor === undefined ? [] : [cursor],
      );
      if (!rows.length) break;
      // 发版时要停写等它跑完。逐行提交每行都要刷盘，一批只提交一次；中途失败只退回当前批，重跑会接着补。
      await transaction(db, async (connection) => {
        for (const row of rows) {
          await connection.query(
            `UPDATE ${table} SET ?${preserveDates} WHERE id=? AND BINARY ${name} <=> BINARY ? AND ${pending}`,
            [searchNameFields(row.name), row.id, row.name],
          );
        }
      });
      cursor = rows.at(-1).id;
    }
  }
}
