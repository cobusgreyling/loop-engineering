import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');
const ledger = JSON.stringify({ goal: 'g', attempts: [{ iteration: 1, action: 'a', outcome: 'success', tokensUsed: 5 }] });

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', input: ledger });
}

// The budget flags are only read when a pattern is given, so an invalid value or a
// flag with nothing to tune used to look accepted while the default budget stayed.
test('an invalid --budget-level is rejected whether or not a pattern is used', () => {
  const r = run(['--check', '--budget-level', 'L9']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--budget-level must be one of L1, L2, L3; got "L9"/);
});

test('an invalid --budget-scenario is rejected before any pattern resolution', () => {
  const r = run(['--check', '--budget-scenario', 'optimistic']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Invalid --budget-scenario: optimistic/);
});

test('a budget tuning flag without a pattern says which flag it needs', () => {
  for (const [args, flag] of [
    [['--budget-level', 'L2'], '--budget-level'],
    [['--budget-scenario', 'action'], '--budget-scenario'],
    [['--budget-cadence', '15m'], '--budget-cadence'],
    [['--budget-conservative'], '--budget-conservative'],
  ]) {
    const r = run(['--check', ...args]);
    assert.equal(r.status, 1, `${args.join(' ')} must not run silently`);
    assert.match(r.stderr, new RegExp(`${flag} only applies to a budget resolved from a pattern`));
  }

  // The same flags are fine once a pattern names what they tune (resolution itself
  // may still fail without loop-cost installed; the flag check must not be the reason).
  const withPattern = run(['--check', '--budget-from-pattern', 'ci-sweeper', '--budget-level', 'L2']);
  assert.doesNotMatch(withPattern.stderr, /only applies to a budget resolved from a pattern/);
});
