export function todoReminderPauseTargetSql(alias) {
  return `COALESCE(NULLIF(${alias}.series_id, ''), ${alias}.id)`;
}

export function todoReminderPauseJoinSql(alias) {
  return `LEFT JOIN todo_reminder_pauses reminder_pause
    ON reminder_pause.owner_id = ${alias}.user_id AND reminder_pause.target_id = ${todoReminderPauseTargetSql(alias)}`;
}

export function v2ReminderAfterPauseSql(alias) {
  return `((reminder_pause.paused_until_utc IS NULL OR ${alias}.scheduled_at_utc >= reminder_pause.paused_until_utc) AND NOT COALESCE(
    ${alias}.retry_count > 0 AND ${alias}.original_scheduled_at_utc >= reminder_pause.paused_from_utc
      AND ${alias}.original_scheduled_at_utc < reminder_pause.paused_until_utc, 0))`;
}

/** Internal SQL aliases only. Both list readers use the same pending Job fact. */
export function nextTodoReminderAtSql(todoAlias) {
  return `(SELECT MIN(j.scheduled_at_local)
       FROM todo_reminder_jobs j
      WHERE j.todo_id = ${todoAlias}.id AND j.user_id = ${todoAlias}.user_id
        AND ${v2ReminderAfterPauseSql('j')}
        AND j.status IN ('pending','processing'))`;
}
