import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, existsSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
const installer = fileURLToPath(new URL('./lib/install-web-release.sh', import.meta.url));
const releaseId = '20261025000100';
const checksumFile = '.lightnote-release-checksums';
const digest = (value) => createHash('sha256').update(value).digest('hex');

function fixture(t, { changed = false, revision = 'r1', transfer = 'incremental', sync } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ln-manor-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, value) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), value);
  };
  write('dist/index.html', 'old');
  write('dist/assets/old-hash.js', 'previous lazy chunk');
  write('dist/assets/retired-hash.js', 'inherited from two releases ago');
  write('dist/.lightnote-release-assets', 'assets/old-hash.js\n');
  write('dist/manor/scene-r1.webp', 'same art');
  write('dist/manor/sprite.webp', 'stable sprite');
  const old = new Date('2026-01-01T00:00:00Z');
  for (const name of ['scene-r1.webp', 'sprite.webp']) utimesSync(join(root, 'dist/manor', name), old, old);
  const files = {
    'index.html': 'new',
    '.lightnote-release-assets': 'assets/new-hash.js\n',
    'assets/new-hash.js': 'new lazy chunk',
    ['manor/scene-' + revision + '.webp']: changed ? 'new art' : 'same art',
    'manor/sprite.webp': 'stable sprite',
  };
  if (sync) {
    mkdirSync(join(root, 'light-note-back'));
    files['manor/index.html'] = 'manor';
    files['.lightnote-static-sync.mjs'] = sync;
  }
  const checksums = Object.entries(files).map(([path, content]) => `${digest(content)}  ./${path}\n`).join('');
  for (const [path, content] of Object.entries(files)) write(`package/dist/${path}`, content);
  write(`package/dist/${checksumFile}`, checksums);

  const stage = join(root, `dist_stage_${releaseId}`);
  const backup = join(root, `dist_bak_${releaseId}`);
  const args = [installer, root, releaseId, digest(checksums)];
  if (transfer === 'archive') {
    const archive = join(root, 'release.tgz');
    execFileSync('tar', ['czf', archive, '-C', join(root, 'package'), 'dist'], {
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    args.push(archive);
  } else {
    mkdirSync(stage);
    execFileSync('rsync', ['-rtzc', `--copy-dest=${join(root, 'dist')}`, `${join(root, 'package/dist')}/`, `${stage}/`]);
  }
  const run = (env = process.env) => spawnSync('bash', args, { encoding: 'utf8', env });
  return { root, stage, backup, run, old };
}

for (const transfer of ['incremental', 'archive']) {
  test(`${transfer}: retains validators and only the previous release's own lazy assets`, t => {
    const { root, run, old, backup } = fixture(t, { transfer });
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'new');
    for (const name of ['scene-r1.webp', 'sprite.webp']) {
      const liveFile = statSync(join(root, 'dist/manor', name));
      assert.equal(liveFile.mtimeMs, old.getTime());
      assert.notEqual(liveFile.ino, statSync(join(backup, 'manor', name)).ino);
    }
    assert.equal(readFileSync(join(root, 'dist/assets/old-hash.js'), 'utf8'), 'previous lazy chunk');
    assert.equal(readFileSync(join(root, 'dist/.lightnote-release-assets'), 'utf8'), 'assets/new-hash.js\n');
    assert.equal(existsSync(join(root, 'dist/assets/retired-hash.js')), false);
    assert.equal(existsSync(join(root, 'dist', checksumFile)), false);
    assert.equal(readFileSync(join(backup, 'index.html'), 'utf8'), 'old');
  });
}

test('changed immutable revision fails before live replacement', t => {
  const { root, run, backup } = fixture(t, { changed: true });
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /scene-r1.webp/);
  assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'old');
  assert.equal(existsSync(backup), false);
});
test('new revision can ship without replacing already cached art', t => {
  const { root, run } = fixture(t, { changed: true, revision: 'r2' });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(root, 'dist/manor/scene-r2.webp'), 'utf8'), 'new art');
});

for (const damage of ['missing file', 'corrupt file', 'changed checksum list']) {
  test(`${damage} stops deployment before the switch`, t => {
    const { root, run, stage, backup } = fixture(t);
    const candidateFile = join(stage, 'assets/new-hash.js');
    if (damage === 'missing file') rmSync(candidateFile);
    if (damage === 'corrupt file') writeFileSync(candidateFile, 'bad lazy chunk');
    if (damage === 'changed checksum list') writeFileSync(join(stage, checksumFile), `${digest('new')}  ./index.html\n`);

    const result = run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /完整性校验失败/);
    assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'old');
    assert.equal(existsSync(backup), false);
    assert.equal(existsSync(stage), false);
  });
}

test('the archive installer leaves a pre-existing staging directory alone', t => {
  const { root, stage, run } = fixture(t, { transfer: 'archive' });
  mkdirSync(stage);
  writeFileSync(join(stage, 'owner'), 'other release');
  assert.notEqual(run().status, 0);
  assert.equal(readFileSync(join(stage, 'owner'), 'utf8'), 'other release');
  assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'old');
});

test('an active switch lock leaves the current release and lock in place', t => {
  const { root, stage, run } = fixture(t);
  const lock = join(root, '.lightnote-web-release-lock');
  mkdirSync(lock);
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /切换锁不可用/);
  assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'old');
  assert.equal(existsSync(lock), true);
  assert.equal(existsSync(stage), false);
});

test('a failed final rename restores the previous release', t => {
  const { root, backup, stage, run } = fixture(t);
  const commands = join(root, 'commands');
  mkdirSync(commands);
  writeFileSync(join(commands, 'mv'), [
    '#!/usr/bin/env bash',
    'case "$2" in */dist_stage_*) exit 1 ;; esac',
    'exec /bin/mv "$@"',
  ].join('\n') + '\n', { mode: 0o755 });

  const result = run({ ...process.env, PATH: `${commands}:${process.env.PATH}` });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /切换 Web 暂存目录失败/);
  assert.equal(readFileSync(join(root, 'dist/index.html'), 'utf8'), 'old');
  assert.equal(existsSync(backup), false);
  assert.equal(existsSync(stage), false);
  assert.equal(existsSync(join(root, '.lightnote-web-release-lock')), false);
});

for (const transfer of ['incremental', 'archive']) {
  test(transfer + ': OBS failure keeps old dist, success removes the sync helper', t => {
    const failed = fixture(t, { transfer, sync: 'process.exit(21)' });
    assert.equal(failed.run().status, 21);
    assert.equal(readFileSync(join(failed.root,'dist/index.html'),'utf8'),'old');
    const ok = fixture(t, { transfer, sync: `
      import {writeFileSync} from 'node:fs';
      if (process.argv[2] !== '--sync') process.exit(1);
      writeFileSync(process.argv[3]+'/light-note-sw.js','verified');
    ` });
    const result = ok.run();
    assert.equal(result.status,0,result.stderr);
    assert.equal(readFileSync(join(ok.root,'dist/light-note-sw.js'),'utf8'),'verified');
    assert.equal(existsSync(join(ok.root,'dist/.lightnote-static-sync.mjs')),false);
  });
}
