import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { test } from 'node:test';
import { mysqlAnswers, startLocalMysql } from './localMysql.mjs';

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

test('端口接受连接但没有 MySQL 握手时不算就绪', async () => {
  const greeting = Buffer.from([0x4a, 0, 0, 0, 10, ...Buffer.from('5.7.44\0')]);
  const refused = Buffer.from([0x10, 0, 0, 0, 0xff, 0x6a, 0x04]);
  for (const [name, onConnect, expected] of [
    ['转发已接通、后端未启动', socket => socket.destroy(), false],
    ['接受连接后没有应答', () => {}, false],
    ['返回错误包', socket => socket.write(refused), false],
    ['握手包', socket => socket.write(greeting), true],
    ['握手包分段到达', socket => { socket.write(greeting.subarray(0, 3)); setTimeout(() => socket.write(greeting.subarray(3)), 20); }, true],
  ]) {
    const sockets = [];
    const server = net.createServer(socket => { sockets.push(socket.on('error', () => {})); onConnect(socket); });
    await once(server.listen(0, '127.0.0.1'), 'listening');
    const { port } = server.address();
    try { assert.equal(await mysqlAnswers(port, 200), expected, name); }
    finally { sockets.forEach(socket => socket.destroy()); server.close(); await once(server, 'close'); }
    assert.equal(await mysqlAnswers(port, 200), false, `${name}：端口关闭后`);
  }
});
