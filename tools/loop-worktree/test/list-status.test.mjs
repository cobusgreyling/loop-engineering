import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

// `list --status bogus` used to filter everything out and print "no worktrees
// tracked" at exit 0 -- an unknown flag value read as an empty repository.
test('cli list rejects an unknown --status instead of reporting an empty list', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-worktree-list-'));
  const bad = spawnSync(process.execPath, [cli, 'list', '--status', 'bogus', '--root', dir], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Invalid status "bogus"/);
  assert.equal(bad.stdout.trim(), '');

  const known = spawnSync(process.execPath, [cli, 'list', '--status', 'active', '--root', dir], { encoding: 'utf8' });
  assert.equal(known.status, 0);
  assert.match(known.stdout, /no worktrees tracked/);

  // The flag takes one value, like mark and cleanup -- a comma list is a typo, not a filter.
  const csv = spawnSync(process.execPath, [cli, 'list', '--status', 'active,merged', '--root', dir], { encoding: 'utf8' });
  assert.equal(csv.status, 1);
  assert.match(csv.stderr, /list takes one --status/);
});
