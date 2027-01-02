import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'dist', 'cli.js');

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function withEmptyProject(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-audit-cli-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('rejects a misspelled option instead of printing the human report', async () => {
  await withEmptyProject(async (dir) => {
    const r = run(['.', '--jsn'], dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unknown option --jsn/);
    assert.match(r.stderr, /Known options:/);
    assert.equal(r.stdout, '');
  });
});

test('rejects --json and --md together instead of picking one', async () => {
  await withEmptyProject(async (dir) => {
    const r = run(['.', '--json', '--md'], dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--json and --md select different outputs/);
    assert.equal(r.stdout, '');
  });
});

test('rejects --badge combined with --json', async () => {
  await withEmptyProject(async (dir) => {
    const r = run(['.', '--json', '--badge'], dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--json and --badge select different outputs/);
    assert.equal(r.stdout, '');
  });
});

test('rejects a second target path instead of silently ignoring it', async () => {
  await withEmptyProject(async (dir) => {
    const r = run(['.', 'other-dir'], dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unexpected extra argument "other-dir"/);
    assert.equal(r.stdout, '');
  });
});

test('still audits a single target with a valid output flag', async () => {
  await withEmptyProject(async (dir) => {
    const r = run(['.', '--json'], dir);
    assert.equal(r.stderr, '');
    assert.ok([0, 2].includes(r.status), `unexpected status ${r.status}`);
    const parsed = JSON.parse(r.stdout);
    assert.equal(typeof parsed.score, 'number');
    assert.equal(typeof parsed.level, 'string');
  });
});
