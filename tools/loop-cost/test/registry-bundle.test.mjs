import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'yaml';

// registry.json is the copy this package ships and reads before it looks at the
// monorepo's patterns/registry.yaml (see src/cli.ts loadRegistry). It is generated
// by scripts/bundle-registry.mjs, so a committed copy can lag the source registry
// — which is how "thin-loop" ended up documented, scaffolded and costed in
// patterns/registry.yaml while `loop-cost --pattern thin-loop` answered
// "Unknown pattern" from a checkout, and `--list` printed 7 of 8 ids.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED = path.resolve(HERE, '../registry.json');
const SOURCE = path.resolve(HERE, '../../../patterns/registry.yaml');

async function readSourceRegistry() {
  try {
    return yaml.parse(await readFile(SOURCE, 'utf8'));
  } catch {
    return null; // installed package: no monorepo registry to compare against
  }
}

test('packaged registry.json carries every pattern in patterns/registry.yaml', async () => {
  const source = await readSourceRegistry();
  if (source === null) return; // published package has no sibling registry.yaml
  const bundled = JSON.parse(await readFile(BUNDLED, 'utf8'));

  const sourceIds = source.patterns.map((p) => p.id).sort();
  const bundledIds = bundled.patterns.map((p) => p.id).sort();
  assert.deepEqual(bundledIds, sourceIds, 'registry.json is stale: run `npm run bundle`');

  // Same guard for the fields that decide an estimate, so a re-worded cadence or
  // a changed cost block cannot ship a bundle that disagrees with the source.
  const bundledById = new Map(bundled.patterns.map((p) => [p.id, p]));
  for (const pattern of source.patterns) {
    const shipped = bundledById.get(pattern.id);
    assert.ok(shipped, `registry.json is missing ${pattern.id}`);
    assert.equal(shipped.cadence, pattern.cadence, `${pattern.id}: cadence drift`);
    assert.deepEqual(shipped.cost, pattern.cost, `${pattern.id}: cost drift`);
  }
});
