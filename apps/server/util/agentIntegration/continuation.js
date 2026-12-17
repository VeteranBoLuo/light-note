import { timingSafeEqual } from 'node:crypto';
import { AgentAccessError, signAgentPage } from './grants.js';

// 只校验本次分页的位置与范围。授权每次重新检查，游标不能替代授权或证明资料未变化。
export function pageProof(userId, tool, filters, position) {
  const expires = Date.now() + 15 * 60_000;
  return expires + '.' + signAgentPage([userId, tool, filters, position, expires]);
}

export function verifyPage(userId, tool, filters, position, proof) {
  const [time, signature, ...extra] = proof.split('.');
  const expires = Number(time);
  if (!extra.length && Number.isSafeInteger(expires) && expires > Date.now()) {
    const expected = Buffer.from(signAgentPage([userId, tool, filters, position, expires]));
    const actual = Buffer.from(signature || '');
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return;
  }
  throw new AgentAccessError('PAGE_CURSOR_INVALID', 400, '分页位置无效。');
}
