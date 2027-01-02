import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanLogFile, parseLogFile } from '../dist/metrics.js';

const RUN = '{"run_id":"2026-12-10T10:00:00Z","pattern":"daily-triage","duration_s":12,"items_found":1,"actions_taken":1,"escalations":0,"tokens_estimate":100,"outcome":"success"}';

function logFile(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'loop-metrics-'));
  const file = join(dir, 'loop-run-log.md');
  writeFileSync(file, contents);
  return file;
}

test('scanLogFile reads only the appended section and counts lines stranded before the marker', async () => {
  const missingMarker = await scanLogFile(logFile(`${RUN}\n${RUN}\n`));
  assert.deepStrictEqual(missingMarker.entries, []);
  assert.strictEqual(missingMarker.sawAppendMarker, false);
  // The dashboard must not look empty by accident: two runs are in the file.
  assert.strictEqual(missingMarker.entriesBeforeMarker, 2);

  const withMarker = await scanLogFile(logFile(`| Run | Outcome |\n| --- | --- |\n<!-- Loop appends below this line -->\n${RUN}\n`));
  assert.strictEqual(withMarker.entries.length, 1);
  assert.strictEqual(withMarker.sawAppendMarker, true);
  assert.strictEqual(withMarker.entriesBeforeMarker, 0);
});

test('scanLogFile ignores prose, table rows and malformed JSON before the marker', async () => {
  const scan = await scanLogFile(logFile(`# Loop Run Log\n\n| 2026-12-10 | ok |\n{"run_id": "x"}\n{not json}\n${RUN}\n`));
  assert.strictEqual(scan.entriesBeforeMarker, 1, 'only full run lines are counted as stranded runs; the table row and the partial object are not');
});

test('parseLogFile keeps returning the entries alone', async () => {
  const entries = await parseLogFile(logFile(`<!-- Loop appends below this line -->\n${RUN}\n`));
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].pattern, 'daily-triage');
});
