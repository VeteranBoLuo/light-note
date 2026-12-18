import { Temporal } from '@js-temporal/polyfill';

// DATETIME 是实例的墙上时间。直接读取 SQL 文本，避免驱动先用服务器时区转换或修正夏令时缺口。
export function todoDueInstant(local, zone) {
  if (!local || !zone) throw new RangeError('待办截止时间或时区缺失');
  return Temporal.PlainDateTime.from(local, { overflow: 'reject' })
    .toZonedDateTime(zone, { disambiguation: 'reject' })
    .toInstant();
}
