import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

// 虚拟机的端口转发会在 mysqld 启动前就接受连接，只有收到 MySQL 的握手包（协议版本 10）才算就绪。
export function mysqlAnswers(port, timeout = 2000) {
  return new Promise(resolve => {
    const client = net.createConnection({ host: '127.0.0.1', port });
    let received = Buffer.alloc(0);
    const finish = value => { client.destroy(); resolve(value); };
    client.setTimeout(timeout, () => finish(false));
    client.on('error', () => finish(false));
    client.on('close', () => finish(false));
    client.on('data', chunk => {
      received = Buffer.concat([received, chunk]);
      if (received.length > 4) finish(received[4] === 10); // 前 4 字节是包长和序号
    });
  });
}

// 仅识别 5.7.44 入口探测配置时的日志。初始化、恢复、服务运行或未知阶段均不能自动重试。
function isConfigProbe(log) {
  const lines = log.trim().split(/\r?\n/);
  return lines[0].includes('[Entrypoint]: Entrypoint script for MySQL Server') &&
    lines.every(line => /\[Note\] \[Entrypoint\]: (Entrypoint script for MySQL Server .* started\.|Switching to dedicated user 'mysql')$/.test(line));
}

export async function startLocalMysql({ runtime, launch, waitReady, readLog }) {
  for (let attempt = 1; ; attempt++) {
    const child = launch();
    try {
      await waitReady(child);
      if (child.exitCode != null || child.signalCode) throw new Error('MySQL 在就绪前退出。');
      // 就绪后与其他常驻服务使用相同的退出处理，禁止运行中静默重启。
      child.persistent = true;
      return;
    } catch (error) {
      if (runtime !== 'qemu' || child.exitCode !== 139 || attempt >= 4 || !isConfigProbe(readLog())) throw error;
      console.warn(`[本机测试] QEMU 下 MySQL 配置探测退出 139，准备第 ${attempt + 1} 次启动。`);
      await sleep(500); // 等待 Docker --rm 释放容器名。
    }
  }
}
