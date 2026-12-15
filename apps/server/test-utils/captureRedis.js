import { vi } from 'vitest';

export function captureRedis() {
  const store = new Map();
  const redis = {
    get: vi.fn(async (key) => store.get(key)),
    set: vi.fn(async (key, value, options) => {
      if (options.NX && store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    }),
    eval: vi.fn(async (_, { keys: [key], arguments: [before, after] }) => {
      if (store.get(key) !== before) return 0;
      if (after) store.set(key, after);
      else store.delete(key);
      return 1;
    }),
  };
  return { store, redis };
}
