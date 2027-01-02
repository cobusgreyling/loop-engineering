import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const files = await import(pathToFileURL(path.resolve(__dirname, '../dist/files.js')).href);

test('parseRunLog extracts trailing JSON lines newest first', () => {
  const content = `
# Log
{"run_id":"a","pattern":"daily-triage","outcome":"report-only"}
not json
{"run_id":"b","pattern":"ci-sweeper","outcome":"fix-proposed"}
`;
  const entries = files.parseRunLog(content, 5);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].run_id, 'b');
  assert.equal(entries[1].run_id, 'a');
});

test('extractPatternsFromLoop finds known pattern names', () => {
  const loop = `
### Daily Triage (L1)
### PR Babysitter
Something about changelog-drafter in prose
`;
  const p = files.extractPatternsFromLoop(loop);
  assert.ok(p.includes('daily-triage'));
  assert.ok(p.includes('pr-babysitter'));
  assert.ok(p.includes('changelog-drafter'));
});

test('extractPatternsFromLoop reports a thin-loop LOOP.md as thin-loop only', () => {
  // Shape of the LOOP.md loop-init writes for --pattern thin-loop.
  const loop = `# LOOP.md — Thin loop

- **Pattern:** thin-loop
- **Level:** L1 report-only

When a queue must survive across runs (attempt counts, budgets, watch lists), graduate to Daily Triage and add \`STATE.md\`.
`;
  assert.deepEqual(files.extractPatternsFromLoop(loop), ['thin-loop']);
});

test('extractPatternsFromLoop prefers the declared Pattern line over prose', () => {
  const loop = `# LOOP.md — CI Sweeper

- **Pattern:** ci-sweeper
- **Level:** L2

Prose mentions pr-babysitter and daily triage as alternatives.
`;
  assert.deepEqual(files.extractPatternsFromLoop(loop), ['ci-sweeper']);
});

test('parseLedger handles missing and valid', () => {
  assert.equal(files.parseLedger(null).present, false);
  const L = files.parseLedger(
    JSON.stringify({ pattern: 'ci-sweeper', level: 'L2', attempts: [{}, {}] }),
  );
  assert.equal(L.present, true);
  assert.equal(L.pattern, 'ci-sweeper');
  assert.equal(L.attempts, 2);
});
