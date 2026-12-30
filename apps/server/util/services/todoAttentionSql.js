export const VISIBLE_TODO_SQL = "del_flag = 0 AND COALESCE(instance_state, 'normal') = 'normal'";

// 单条待办也会存储开始日期供日历定位，只有系列或纯日期任务能用实例日判断到期。
export function todoOccurrenceDueSql(alias = '') {
  const prefix = alias ? `${alias}.` : '';
  return `(${prefix}start_at IS NULL OR NULLIF(${prefix}series_id, '') IS NOT NULL)`;
}

/** Navigation counts and workspace attention filters share the same date boundaries. */
export function todoDueSql(alias = '') {
  const prefix = alias ? `${alias}.` : '';
  const overdue = `((${prefix}due_at IS NOT NULL AND ${prefix}due_at < NOW())
    OR (${prefix}due_at IS NULL AND ${todoOccurrenceDueSql(alias)} AND ${prefix}occurrence_date IS NOT NULL AND ${prefix}occurrence_date < CURDATE()))`;
  const today = `((${prefix}due_at IS NOT NULL AND ${prefix}due_at >= NOW() AND ${prefix}due_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY))
    OR (${prefix}due_at IS NULL AND ${todoOccurrenceDueSql(alias)} AND ${prefix}occurrence_date = CURDATE()))`;
  return {
    overdue,
    today,
    week: `((${prefix}due_at IS NOT NULL AND ${prefix}due_at >= NOW()
    AND ${prefix}due_at < DATE_ADD(CURDATE(), INTERVAL (7 - WEEKDAY(CURDATE())) DAY))
    OR (${prefix}due_at IS NULL AND ${todoOccurrenceDueSql(alias)} AND ${prefix}occurrence_date >= CURDATE()
    AND ${prefix}occurrence_date < DATE_ADD(CURDATE(), INTERVAL (7 - WEEKDAY(CURDATE())) DAY)))`,
    attention: `(${prefix}status = 'pending' AND (${overdue} OR ${today}))`,
  };
}
