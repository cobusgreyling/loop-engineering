import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: repoRoot, encoding: 'utf8' });
}

// Every value flag used to take the next token whatever it was: "--action --paths
// a.js" read "--paths" as the action and then blamed "a.js" as an unknown flag,
// and "--gate-file --json" loaded a policy file literally named "--json" while
// dropping the output flag. The --paths branch already refused that shape.
test('a flag value is required and is never another flag', () => {
  const action = run(['check', '--action', '--paths', 'a.js']);
  assert.equal(action.status, 1);
  assert.match(action.stderr, /--action requires a value/);
  assert.doesNotMatch(action.stderr, /Unknown flag "a\.js"/);

  const gateFile = run(['check', '--action', 'commit', '--paths', 'a.js', '--gate-file', '--json']);
  assert.equal(gateFile.status, 1);
  assert.match(gateFile.stderr, /--gate-file requires a value/);
  assert.doesNotMatch(gateFile.stderr, /Gate config not found: --json/);

  const paths = run(['check', '--action', 'commit', '--paths', '--json']);
  assert.equal(paths.status, 1);
  assert.match(paths.stderr, /--paths requires a value/);
});

test('a real value still works for the same flags', () => {
  const ok = run(['check', '--action', 'commit', '--paths', 'a.js', '--gate-file', 'gate.yaml']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /ALLOWED \[ok\]/);
});
