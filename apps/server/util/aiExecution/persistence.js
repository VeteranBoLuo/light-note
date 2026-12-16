import pool from '../../db/index.js';

function affectedExactlyOne(result) {
  return Number(result?.affectedRows || 0) === 1;
}

function persistenceError(code) {
  const error = new Error(code);
  error.code = code;
  error.status = 503;
  return error;
}

export async function inTransaction(database, operation) {
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const result = await operation(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function insertAiExecution(execution, database = pool) {
  const grouped = Boolean(execution.organizeRunId && execution.organizeItemId);
  try {
    const insert = async (connection) => {
      // 和注销保持账号先于执行行的锁序，避免外发前记账与注销快照互相等待。
      if (execution.billingPolicy === 'user')
        await connection.query('SELECT id FROM user WHERE id=? LOCK IN SHARE MODE', [execution.actorUserId]);
      const [result] = await connection.query(
        `INSERT INTO ai_executions
        (id, request_id, actor_user_id, subject_user_id, billing_policy, surface, task_type,
         skill_id, skill_version, billing_rule_version, validation_rule_version, status,
         quota_reservation_key, lease_expires_at, input_diagnostics_json${grouped ? ', organize_run_id, organize_item_id' : ''})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?${grouped ? ', ?, ?' : ''})`,
        [
          execution.id,
          execution.requestId,
          execution.actorUserId,
          execution.subjectUserId,
          execution.billingPolicy,
          execution.surface,
          execution.taskType,
          execution.skillId,
          execution.skillVersion,
          execution.billingRuleVersion,
          execution.validationRuleVersion,
          execution.quotaHandle?.reservationKey || null,
          execution.leaseExpiresAt,
          execution.inputDiagnostics ? JSON.stringify(execution.inputDiagnostics) : null,
          ...(grouped ? [execution.organizeRunId, execution.organizeItemId] : []),
        ],
      );
      if (!affectedExactlyOne(result)) throw persistenceError('AI_EXECUTION_START_NOT_PERSISTED');
      // 外发前固化新号成本归属；后续注销或清理账号不会丢失正在执行的实际用量。
      if (execution.billingPolicy === 'user')
        await connection.query(
          `INSERT INTO ai_level_gift_risk_usage (execution_id,created_at)
       SELECT e.id,e.created_at FROM ai_executions e JOIN user u
         ON u.id=CONVERT(e.actor_user_id USING utf8) COLLATE utf8_general_ci
       WHERE e.id=? AND u.role='user' AND u.create_time>=DATE_SUB(NOW(),INTERVAL 7 DAY)`,
          [execution.id],
        );
    };
    if (execution.billingPolicy === 'user') await inTransaction(database, insert);
    else await insert(database);
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') throw persistenceError('AI_EXECUTION_REQUEST_DUPLICATED');
    if (error?.code?.startsWith?.('AI_EXECUTION_')) throw error;
    // 只记录数据库错误分类，不输出 SQL、参数、原始消息或用户材料。
    const databaseCode = new Set([
      'ER_BAD_FIELD_ERROR',
      'ER_NO_SUCH_TABLE',
      'ER_TABLEACCESS_DENIED_ERROR',
      'ER_ACCESS_DENIED_ERROR',
      'ER_DATA_TOO_LONG',
      'ER_TRUNCATED_WRONG_VALUE',
      'ER_BAD_NULL_ERROR',
      'ER_NO_DEFAULT_FOR_FIELD',
      'ER_LOCK_DEADLOCK',
      'ER_LOCK_WAIT_TIMEOUT',
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
    ]).has(error?.code)
      ? error.code
      : 'DATABASE_ERROR';
    console.error('[ai-execution] insert failed code=%s', databaseCode);
    throw persistenceError(
      ['ER_BAD_FIELD_ERROR', 'ER_NO_SUCH_TABLE'].includes(databaseCode)
        ? 'AI_EXECUTION_SCHEMA_UNAVAILABLE'
        : 'AI_EXECUTION_STORE_UNAVAILABLE',
    );
  }
}

export async function renewAiExecutionLease(execution, database = pool) {
  const [result] = await database.query(
    `UPDATE ai_executions
        SET lease_expires_at = ?
      WHERE id = ? AND status = 'running'`,
    [execution.leaseExpiresAt, execution.id],
  );
  if (!affectedExactlyOne(result)) throw persistenceError('AI_EXECUTION_LEASE_NOT_RENEWED');
}

export async function updateAiExecutionReservation(execution, database, reservationKey) {
  const [result] = await database.query(
    `UPDATE ai_executions SET quota_reservation_key = ?, input_diagnostics_json = ?
      WHERE id = ? AND request_id = ? AND actor_user_id = ? AND status = 'running'
        AND quota_reservation_key IS NULL AND lease_expires_at > CURRENT_TIMESTAMP`,
    [
      reservationKey,
      execution.inputDiagnostics ? JSON.stringify(execution.inputDiagnostics) : null,
      execution.id,
      execution.requestId,
      execution.actorUserId,
    ],
  );
  if (!affectedExactlyOne(result)) throw persistenceError('AI_EXECUTION_RESERVATION_NOT_PERSISTED');
}

export async function insertAiProviderSpan(span, database = pool) {
  const insert = async (connection) => {
    const [result] = await connection.query(
      `INSERT INTO ai_provider_spans
      (id, execution_id, trace_id, stage, task_type, kind, billing_scope, sequence_no,
       provider, model, status, trigger_code, usage_status, estimated_tokens,
       prompt_tokens, completion_tokens, total_tokens, estimated_cost, duration_ms, error_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        span.id,
        span.executionId,
        span.traceId,
        span.stage,
        span.taskType,
        span.kind,
        span.billingScope,
        span.sequenceNo,
        span.provider,
        span.model,
        span.status,
        span.triggerCode,
        span.usageStatus,
        span.estimatedTokens,
        span.usage.promptTokens,
        span.usage.completionTokens,
        span.usage.totalTokens,
        span.estimatedCost,
        span.durationMs,
        span.errorCode,
      ],
    );
    if (!affectedExactlyOne(result)) throw persistenceError('AI_PROVIDER_SPAN_NOT_PERSISTED');
    if (span.usage.totalTokens > 0)
      await connection.query(
        'UPDATE ai_level_gift_risk_usage SET provider_tokens=provider_tokens+? WHERE execution_id=?',
        [span.usage.totalTokens, span.executionId],
      );
  };
  // Span 唯一键和计数同事务，重放不能重复累计；此处不再依赖仍然存在的账号行。
  if (span.usage.totalTokens > 0) await inTransaction(database, insert);
  else await insert(database);
}

export async function settleAiExecution(execution, database = pool) {
  const [result] = await database.query(
    `UPDATE ai_executions
        SET status = ?, model_called = ?, provider_call_count = ?, prompt_tokens = ?, completion_tokens = ?,
            provider_tokens = ?, charged_tokens = ?, usage_complete = ?,
            quota_settlement_status = IF(? = 'reservation_failed' AND quota_reservation_key IS NOT NULL, 'deferred', ?),
            error_code = ?, duration_ms = ?, lease_expires_at = NULL,
            updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'running'`,
    [
      execution.status,
      execution.providerCallCount > 0 ? 1 : 0,
      execution.providerCallCount,
      execution.usage.promptTokens,
      execution.usage.completionTokens,
      execution.usage.totalTokens,
      execution.chargedTokens,
      // 用量页的“估算”描述用户被扣额度是否使用了请求前预算。平台承担的修复即使缺失
      // usage 也不能把用户主调用误标为估算；Provider 总量完整性仍保留在 Span 账本中。
      execution.missingBillableUsageSpans === 0 ? 1 : 0,
      execution.quotaSettlementStatus,
      execution.quotaSettlementStatus,
      execution.errorCode,
      execution.durationMs,
      execution.id,
    ],
  );
  if (!affectedExactlyOne(result)) throw persistenceError('AI_EXECUTION_TERMINAL_NOT_PERSISTED');
}

export const defaultAiExecutionPersistence = Object.freeze({
  insertAiExecution,
  updateAiExecutionReservation,
  renewAiExecutionLease,
  insertAiProviderSpan,
  settleAiExecution,
});
