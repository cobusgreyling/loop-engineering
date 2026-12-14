import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

async function withDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'loop-drill-cli-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const run = (args) => exec(process.execPath, [CLI, ...args]).catch((err) => err);

test('--only names a drill it cannot run instead of silently skipping it', async () => {
  await withDir(async (dir) => {
    // A typo in a list used to be dropped: the gate drills ran, the breaker
    // drill never fired, and the exit code still described the gate result.
    const r = await run([dir, '--only', 'gate,breakr']);
    assert.equal(r.code, 2, `stderr: ${r.stderr}`);
    assert.match(r.stderr, /Unknown drill in --only: breakr\./);
    assert.match(r.stderr, /Accepted: gate, breaker, verifier, injection/);
    assert.doesNotMatch(r.stdout, /Loop Drill/);
  });
});

test('--only lists every unknown token, not just the first', async () => {
  await withDir(async (dir) => {
    const r = await run([dir, '--only', 'gate,breakr,verifer']);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Unknown drill in --only: breakr, verifer\./);
  });
});

test('--only rejects an empty list', async () => {
  await withDir(async (dir) => {
    const r = await run([dir, '--only', ' ']);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /--only requires at least one of: gate, breaker, verifier, injection/);
  });
});

test('--only still runs the drills it is given', async () => {
  await withDir(async (dir) => {
    const r = await run([dir, '--only', 'breaker']);
    // 0 when every drill fires, 1 when one is skipped as unprovable here;
    // 2 would mean the flag itself was rejected.
    assert.notEqual(r.code, 2, `stderr: ${r.stderr}`);
    assert.match(r.stdout, /Infinite Fix Loop/);
    assert.doesNotMatch(r.stderr, /Unknown drill/);
  });
});
