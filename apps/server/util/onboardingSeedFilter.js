// 注册时自动生成的新手示例资源不算用户自己的记录；周报、年度报告和备份提醒共用这组过滤条件。
export const SEED_FILTER = {
  bookmark: `NOT EXISTS (
          SELECT 1 FROM onboarding_seed_resources osr
          WHERE osr.user_id = b.user_id AND osr.resource_type = 'bookmark' AND osr.resource_id = b.id
        )`,
  note: `NOT EXISTS (
          SELECT 1 FROM onboarding_seed_resources osr
          WHERE osr.user_id = n.create_by AND osr.resource_type = 'note' AND osr.resource_id = n.id
        )`,
  file: `NOT EXISTS (
          SELECT 1 FROM onboarding_seed_resources osr
          WHERE osr.user_id = f.create_by AND osr.resource_type = 'file'
            AND osr.resource_id = CAST(f.id AS CHAR)
        )`,
  todo: `NOT EXISTS (
          SELECT 1 FROM onboarding_seed_resources osr
          WHERE osr.user_id = t.user_id AND osr.resource_type = 'todo' AND osr.resource_id = t.id
        )`,
  organize: `NOT EXISTS (
          SELECT 1 FROM onboarding_seed_resources osr
          WHERE osr.user_id = ri.user_id AND osr.resource_type = ri.resource_type
            AND osr.resource_id = ri.resource_id
        )`,
};

// 保留已删除的本人记录作为使用痕迹。彻底清空后仍可由已完成的首次任务识别。
export async function shouldShowStarter(db, userId) {
  const [rows] = await db.query(
    `SELECT NOT EXISTS (
       SELECT 1 FROM user_growth_tasks WHERE user_id = ? AND status = 'completed'
       AND task_key IN ('first_note', 'first_bookmark', 'first_file', 'first_todo')
     ) AND NOT EXISTS (SELECT 1 FROM note n WHERE n.create_by = ? AND ${SEED_FILTER.note})
       AND NOT EXISTS (SELECT 1 FROM bookmark b WHERE b.user_id = ? AND ${SEED_FILTER.bookmark})
       AND NOT EXISTS (SELECT 1 FROM files f WHERE f.create_by = ? AND ${SEED_FILTER.file})
       AND NOT EXISTS (SELECT 1 FROM todo_items t WHERE t.user_id = ? AND ${SEED_FILTER.todo}) AS showStarter`,
    [userId, userId, userId, userId, userId],
  );
  return Number(rows[0]?.showStarter) === 1;
}
