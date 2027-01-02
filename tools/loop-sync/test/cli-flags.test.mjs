import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
}

// A mistyped flag used to be dropped by the positional fallback: the run printed a
// normal report and scaffolded nothing, which is the one outcome --auto-fix exists
// to prevent. loop-gate and loop-context already refuse unknown flags.
test('an unknown flag is refused instead of silently ignored', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-sync-flags-'));
  const r = run(['.', '--auto-fx'], dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Unknown flag "--auto-fx"/);
  assert.match(r.stderr, /loop-sync --help/);
  assert.equal((await readdir(dir)).length, 0, 'nothing may be scaffolded by a rejected invocation');
});

// --dry-run is documented as "with --auto-fix". On its own it wrote nothing either
// way, so accepting it silently reads as a successful preview.
test('--dry-run without --auto-fix is refused, and with it still writes nothing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-sync-dry-'));

  const alone = run(['.', '--dry-run'], dir);
  assert.equal(alone.status, 1);
  assert.match(alone.stderr, /--dry-run only applies with --auto-fix/);

  const preview = run(['.', '--auto-fix', '--dry-run', '--json'], dir);
  // The exit code follows the report (an empty directory has missing required
  // files), so the assertion here is that the preview ran and wrote nothing.
  assert.doesNotMatch(preview.stderr, /loop-sync failed/);
  assert.match(preview.stdout, /--dry-run, no changes made/);
  assert.equal((await readdir(dir)).length, 0, 'a dry run must not write');
});
