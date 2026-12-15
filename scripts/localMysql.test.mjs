import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startLocalMysql } from './localMysql.mjs';

const probe = '2026-12-15 [Note] [Entrypoint]: Entrypoint script for MySQL Server 5.7.44-1.el7 started.';

function fixture({ runtime = 'qemu', log = probe, exitCodes = [139, null] } = {}) {
  const children = [];
  const start = () => startLocalMysql({
    runtime,
    launch() {
      const child = { exitCode: exitCodes[children.length], persistent: false };
      children.push(child);
      return child;
    },
    async waitReady(child) {
      if (child.exitCode != null) throw new Error('not ready');
    },
    readLog: () => log,
  });
  return { children, start };
}

test('配置探测退出 139 后重试，只有已就绪的进程进入常驻模式', async () => {
  const { children, start } = fixture();
  await start();
  assert.deepEqual(children.map(child => child.persistent), [false, true]);
});

test('不重试原生运行、OOM、初始化、运行期或无法确认阶段的退出', async () => {
  for (const options of [
    { runtime: 'native' }, { exitCodes: [137] }, { log: '' },
    { log: probe + '\n[Note] [Entrypoint]: Initializing database files' },
    { log: probe + '\n[Note] mysqld: ready for connections.' },
  ]) {
    const { children, start } = fixture(options);
    await assert.rejects(start(), /not ready/);
    assert.equal(children.length, 1);
  }
});

test('配置探测连续失败时保留错误并停止重试', async () => {
  const { children, start } = fixture({ exitCodes: Array(4).fill(139) });
  await assert.rejects(start(), /not ready/);
  assert.equal(children.length, 4);
});
