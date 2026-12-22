import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const release = fileURLToPath(new URL('./lib/release-annual-report-hold.sh', import.meta.url));
const original = `# Light Note: temporary 2026 annual report discovery hold, 2026-12-15.
# Remove this file and validate/reload nginx when the report is ready.
location = /api/growth/annual-report/status {
    default_type application/json;
    add_header Cache-Control "private, no-store" always;
    add_header X-LightNote-Annual-Entry "paused-2026" always;
    return 200 '{"status":200,"msg":"ok","data":{"year":2026,"available":false,"eligible":false,"entryActive":false}}';
}
`;

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'ln-annual-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const hold = join(cwd, 'annual-report-2026-hold.conf');
  const backup = hold + '.released';
  writeFileSync(hold, original);
  mkdirSync(join(cwd, 'node_modules/@lightnote'), { recursive: true });
  symlinkSync(fileURLToPath(new URL('../packages/shared', import.meta.url)), join(cwd, 'node_modules/@lightnote/shared'));
  const stub = (cmd, body) => writeFileSync(join(cwd, cmd), '#!/bin/bash\n' + body, { mode: 0o755 });
  stub('sleep', 'exit 0');
  stub('nginx', `
    echo "$*" >> calls
    if [[ ! -f annual-report-2026-hold.conf && "$1" == "$FAIL_AT" ]]; then exit 1; fi
  `);
  stub('curl', `
    if [[ "$FAIL_AT" == offline ]]; then exit 7; fi
    if [[ "$FAIL_AT" == redirect ]]; then printf 'HTTP/2 302\\r\\n'; else printf 'HTTP/2 200\\r\\n'; fi
    if [[ -f annual-report-2026-hold.conf || "$FAIL_AT" == paused ]]; then
      printf 'X-LightNote-Annual-Entry: paused-2026\\r\\n'
    fi
    printf '\\r\\n'
    if [[ "$FAIL_AT" == html ]]; then echo '<html></html>'; exit; fi
    if [[ "$FAIL_AT" == error ]]; then echo '{"status":500}'; exit; fi
    echo '{"data":{"year":2026,"available":false,"eligible":false,"entryActive":false},"status":200}'
  `);
  const run = (fail = '', node = process.execPath) => spawnSync('bash', ['-s', '--', cwd, node], {
    input: readFileSync(release),
    cwd,
    encoding: 'utf8',
    env: { PATH: cwd + ':' + process.env.PATH, FAIL_AT: fail },
  });
  return { hold, backup, run, calls: join(cwd, 'calls') };
}

test('releases only the known hold once and keeps its backup outside *.conf', t => {
  const { hold, backup, run, calls } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(hold), false);
  assert.equal(readFileSync(backup, 'utf8'), original);
  assert.equal(run().status, 0);
  assert.equal(readFileSync(calls, 'utf8'), '-t\n-t\n-s reload\n');
});

test('missing file still requires a reachable anonymous API without a hold header', t => {
  const { hold, run, calls } = fixture(t);
  rmSync(hold);
  for (const fail of ['paused', 'error', 'html', 'offline', 'redirect']) {
    assert.notEqual(run(fail).status, 0, fail);
  }
  assert.notEqual(run('', '/usr/bin/false').status, 0);
  assert.equal(run().status, 0);
  assert.equal(existsSync(calls), false);
});

test('refuses a changed hold or failed API package verification before reloading', t => {
  const { hold, backup, run, calls } = fixture(t);
  assert.notEqual(run('', '/usr/bin/false').status, 0);
  writeFileSync(hold, original + '# separate hold\n');
  assert.notEqual(run().status, 0);
  assert.equal(existsSync(backup), false);
  assert.equal(existsSync(calls), false);
});

for (const fail of ['-t', '-s', 'paused', 'error', 'html']) {
  test(`restores the hold and fails deployment on ${fail}`, t => {
    const { hold, backup, run, calls } = fixture(t);
    assert.notEqual(run(fail).status, 0);
    assert.equal(readFileSync(hold, 'utf8'), original);
    assert.equal(existsSync(backup), false);
    assert.match(readFileSync(calls, 'utf8'), /-t\n-s reload\n$/);
  });
}
