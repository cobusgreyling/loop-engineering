import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.join(__dirname, '../dist/cli.js');
const goodFixture = path.join(__dirname, 'fixtures', 'good-goal-project');

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

test('rejects an unknown option instead of falling back to human output', () => {
  // --jsn is --json with a typo; the report used to be printed as human text
  // and the caller's parser then saw a score of 2 (score < 40) instead of a
  // usage error.
  const result = runCli([goodFixture, '--jsn']);
  assert.equal(result.status, 1, `expected exit 1, got ${result.status}: ${result.stdout}`);
  assert.match(result.stderr, /unknown option --jsn/);
  assert.equal(result.stdout, '');
});

test('rejects --json together with --md instead of picking one', () => {
  const result = runCli([goodFixture, '--json', '--md']);
  assert.equal(result.status, 1, `expected exit 1, got ${result.status}: ${result.stdout}`);
  assert.match(result.stderr, /mutually exclusive/);
  assert.equal(result.stdout, '');
});

test('keeps the score exit code for a single output format', () => {
  const json = runCli([goodFixture, '--json']);
  assert.equal(json.status, 0);
  assert.equal(JSON.parse(json.stdout).level, 'G3');

  const human = runCli([goodFixture]);
  assert.equal(human.status, 0);
  assert.match(human.stdout, /Goal Readiness Score/);
});
