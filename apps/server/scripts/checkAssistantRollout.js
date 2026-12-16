import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
try {
  if (args[0] === '--build' && args.length === 2) {
    const sha = args[1];
    const cwd = new URL('../../../', import.meta.url);
    const git = (...params) =>
      execFileSync('git', params, { cwd, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 });
    if (!/^[a-f0-9]{40}$/u.test(sha) || git('rev-parse', 'HEAD').toString().trim() !== sha) throw Error();
    if (git('status', '--porcelain', '--untracked-files=normal').length) throw Error();
    const tree = git('ls-tree', '-rz', '--full-tree', sha);
    console.log(sha + '+sha256:' + createHash('sha256').update(tree).digest('hex'));
  } else {
    const { readRollout, loadRollout } = await import('../util/aiAssistant/evaluation/rollout.js');
    if (args.length && (args.length !== 2 || args[0] !== '--check' || !args[1])) throw Error();
    const proof = args.length ? loadRollout(pathToFileURL(resolve(args[1]) + '/')) : readRollout();
    if (!proof) throw Error();
    console.log(
      JSON.stringify({
        approvalRevision: proof.approvalRevision,
        approvalHash: proof.approvalHash,
        fingerprint: proof.fingerprint,
        validUntil: proof.validUntil,
      }),
    );
  }
} catch {
  console.error('助手构建或放量文件未通过核对。');
  process.exitCode = 1;
}
