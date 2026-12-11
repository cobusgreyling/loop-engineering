import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

function run(args) {
  try {
    return { status: 0, stdout: execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' }), stderr: '' };
  } catch (err) {
    return { status: err.status, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

// A value flag took whatever followed it: "--pattern --json" read "--json" as the
// pattern id and lost the output flag, while "--cadence" at the end of the line
// printed a full estimate using the registry cadence as if the override applied.
test('a value flag refuses a missing value or another flag', () => {
  const swallowed = run(['--pattern', '--json']);
  assert.equal(swallowed.status, 1);
  assert.match(swallowed.stderr, /--pattern requires a value/);
  assert.doesNotMatch(swallowed.stdout, /Unknown pattern/);

  const dangling = run(['--pattern', 'ci-sweeper', '--cadence']);
  assert.equal(dangling.status, 1, 'a dangling --cadence must not fall back to the registry cadence');
  assert.match(dangling.stderr, /--cadence requires a value/);
  assert.equal(dangling.stdout.trim(), '');
});

test('an unknown flag is refused instead of ignored', () => {
  const typo = run(['--pattern', 'ci-sweeper', '--levle', 'L2']);
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /Unknown flag "--levle"/);
});

test('valid flags keep working, including --json', () => {
  const ok = run(['--pattern', 'ci-sweeper', '--cadence', '15m', '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.patternId, 'ci-sweeper');
  assert.equal(parsed.runsPerDay, 96); // 15m
});
