import { vi } from 'vitest';

// 模拟配额适配器在事务提交前调用关联函数。真实事务与故障注入由隔离 MySQL 测试覆盖。
export function mockReservation(...handles) {
  return vi.fn(async (_req, options) => {
    const handle = handles.length > 1 ? handles.shift() : handles[0];
    if (!handle.blocked) await options.linkReservation({}, handle.reservationKey);
    return handle;
  });
}
