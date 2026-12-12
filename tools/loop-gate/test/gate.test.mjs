import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkGate, loadGateConfig, assertValidAction, normalizePolicyPath } from '../dist/gate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_GATE_YAML = path.resolve(__dirname, '../../../gate.yaml');

const baseConfig = {
  version: 1,
  denylist: ['.env', '**/secrets/**', 'auth/**'],
  maxFiles: 3,
  autoMergeAllowlist: ['docs/**', '**/*.md'],
};

async function freshGateFile(contents) {
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-gate-'));
  const file = path.join(dir, 'gate.yaml');
  await writeFile(file, contents);
  return file;
}

test('assertValidAction accepts the three known actions', () => {
  for (const a of ['commit', 'merge', 'auto-merge']) {
    assert.doesNotThrow(() => assertValidAction(a));
  }
});

test('assertValidAction rejects an unknown action', () => {
  assert.throws(() => assertValidAction('deploy'), /Invalid --action: deploy/);
});

test('checkGate allows a clean, in-policy change', () => {
  const decision = checkGate({ config: baseConfig, action: 'commit', paths: ['src/index.ts'] });
  assert.equal(decision.allowed, true);
  assert.equal(decision.trigger, 'ok');
});

test('checkGate escalates on a denylist hit', () => {
  const decision = checkGate({ config: baseConfig, action: 'commit', paths: ['auth/login.ts'] });
  assert.equal(decision.allowed, false);
  assert.equal(decision.trigger, 'denylist');
  assert.deepEqual(decision.matchedPaths, ['auth/login.ts']);
});

test('checkGate escalates on a nested secrets path via **', () => {
  const decision = checkGate({ config: baseConfig, action: 'commit', paths: ['config/secrets/prod.json'] });
  assert.equal(decision.trigger, 'denylist');
});

test('checkGate escalates when file count exceeds maxFiles', () => {
  const decision = checkGate({
    config: baseConfig,
    action: 'commit',
    paths: ['a.ts', 'b.ts', 'c.ts', 'd.ts'],
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.trigger, 'file-count');
});

test('checkGate denylist takes priority over file-count', () => {
  const decision = checkGate({
    config: baseConfig,
    action: 'commit',
    paths: ['.env', 'a.ts', 'b.ts', 'c.ts', 'd.ts'],
  });
  assert.equal(decision.trigger, 'denylist');
});

test('checkGate auto-merge allows only allowlisted paths', () => {
  const ok = checkGate({ config: baseConfig, action: 'auto-merge', paths: ['docs/guide.md'] });
  assert.equal(ok.allowed, true);

  const blocked = checkGate({ config: baseConfig, action: 'auto-merge', paths: ['src/index.ts'] });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.trigger, 'not-allowlisted');
  assert.deepEqual(blocked.matchedPaths, ['src/index.ts']);
});

test('checkGate auto-merge allowlist is not enforced for commit/merge actions', () => {
  const decision = checkGate({ config: baseConfig, action: 'commit', paths: ['src/index.ts'] });
  assert.equal(decision.allowed, true);
});

test('checkGate with no maxFiles configured never trips file-count', () => {
  const config = { version: 1, denylist: [] };
  const decision = checkGate({ config, action: 'commit', paths: Array.from({ length: 50 }, (_, i) => `f${i}.ts`) });
  assert.equal(decision.allowed, true);
});

test('checkGate denylist globs match dotfile leaves (dot: true)', () => {
  const config = { version: 1, denylist: ['**/*_key*', '**/*_secret*'] };
  for (const p of ['.aws_key', 'config/.ssh_secret_token']) {
    const decision = checkGate({ config, action: 'commit', paths: [p] });
    assert.equal(decision.trigger, 'denylist', `expected "${p}" to hit the denylist`);
  }
});

test('checkGate denylist ** traverses into a hidden (dot) directory (dot: true)', () => {
  const config = { version: 1, denylist: ['**/secrets/**'] };
  const decision = checkGate({ config, action: 'commit', paths: ['.config/secrets/prod.json'] });
  assert.equal(decision.trigger, 'denylist');
});

test('loadGateConfig rejects a non-string denylist element', async () => {
  const file = await freshGateFile('version: 1\ndenylist:\n  - 42\n');
  await assert.rejects(() => loadGateConfig(file), /"denylist" must be an array of strings/);
});

test('loadGateConfig rejects a non-numeric maxFiles instead of silently disabling the check', async () => {
  const file = await freshGateFile('version: 1\ndenylist: []\nmaxFiles: "ten"\n');
  await assert.rejects(() => loadGateConfig(file), /"maxFiles" must be a number/);
});

test('loadGateConfig rejects a malformed (non-array) autoMergeAllowlist', async () => {
  const file = await freshGateFile('version: 1\ndenylist: []\nautoMergeAllowlist: "docs/**"\n');
  await assert.rejects(() => loadGateConfig(file), /"autoMergeAllowlist" must be an array of strings/);
});

test('loadGateConfig parses a valid file', async () => {
  const file = await freshGateFile('version: 1\ndenylist:\n  - ".env"\nmaxFiles: 5\n');
  const config = await loadGateConfig(file);
  assert.equal(config.version, 1);
  assert.deepEqual(config.denylist, ['.env']);
  assert.equal(config.maxFiles, 5);
});

test('loadGateConfig rejects a missing file with a clear message', async () => {
  await assert.rejects(() => loadGateConfig('/no/such/gate.yaml'), /Gate config not found/);
});

test('loadGateConfig rejects invalid YAML', async () => {
  const file = await freshGateFile('version: 1\ndenylist: [\n');
  await assert.rejects(() => loadGateConfig(file), /Invalid YAML/);
});

test('loadGateConfig rejects a config missing required fields', async () => {
  const file = await freshGateFile('version: 1\n');
  await assert.rejects(() => loadGateConfig(file), /Invalid gate config/);
});

test('loadGateConfig rejects the wrong version', async () => {
  const file = await freshGateFile('version: 2\ndenylist: []\n');
  await assert.rejects(() => loadGateConfig(file), /Invalid gate config/);
});

// Dogfoods the actual policy this repo ships at gate.yaml, not just the
// matching mechanism -- a bare (unanchored) pattern like ".env" or "auth/**"
// only matches that exact root-level path and silently misses the same
// file/dir nested anywhere else, which a schema-validity check alone would
// never catch.
test("this repo's own gate.yaml denylist catches sensitive paths nested in a subdirectory, not just at repo root", async () => {
  const config = await loadGateConfig(REPO_GATE_YAML);
  const nestedSensitivePaths = [
    'services/api/.env',
    'services/api/.env.production',
    'infra/.terraform/state.tfstate',
    'apps/backend/k8s/production/deploy.yaml',
    'apps/backend/auth/session.ts',
    'apps/checkout/payments/charge.ts',
    'apps/checkout/billing/invoice.ts',
  ];
  for (const p of nestedSensitivePaths) {
    const decision = checkGate({ config, action: 'commit', paths: [p] });
    assert.equal(decision.allowed, false, `${p} should be denylisted, got: ${decision.reason}`);
    assert.equal(decision.trigger, 'denylist');
  }
});

// A safety gate is only as strong as the string it matches. `./secrets/prod.json`,
// `docs/../secrets/prod.json` and `secrets\prod.json` all name the file git reports
// as `secrets/prod.json`; before normalization only the last spelling hit the
// denylist, so an agent that spelled the path differently cleared the gate.
test('checkGate normalizes path spellings before matching the denylist', () => {
  const spellings = [
    './secrets/prod.json',
    'docs/../secrets/prod.json',
    'secrets\\prod.json',
    'secrets//prod.json',
    'secrets/prod.json/',
  ];
  for (const spelled of spellings) {
    const decision = checkGate({ config: baseConfig, action: 'commit', paths: [spelled] });
    assert.equal(decision.allowed, false, `${spelled} must hit the denylist, got: ${decision.reason}`);
    assert.equal(decision.trigger, 'denylist');
    assert.deepEqual(decision.matchedPaths, ['secrets/prod.json'], 'the report names the git-shaped path');
  }
});

test('normalizePolicyPath keeps a path that leaves the repository visibly outside it', () => {
  assert.equal(normalizePolicyPath('docs/../../etc/passwd'), '../etc/passwd');
  assert.equal(normalizePolicyPath('.\\src\\index.ts'), 'src/index.ts');
  assert.equal(normalizePolicyPath('././docs/x.md'), 'docs/x.md');
  assert.equal(normalizePolicyPath('/'), '');
});

test('checkGate counts one file once when the same path is listed twice', () => {
  const config = { version: 1, denylist: ['**/secrets/**'], maxFiles: 3 };
  const repeated = checkGate({ config, action: 'commit', paths: ['a.js', 'a.js', 'a.js', 'a.js'] });
  assert.equal(repeated.allowed, true, repeated.reason);
  // Equivalent spellings of one file must not inflate the count either.
  const spelledTwice = checkGate({ config, action: 'commit', paths: ['./a.js', 'a.js', 'docs/../a.js'] });
  assert.equal(spelledTwice.allowed, true, spelledTwice.reason);
  const fourRealFiles = checkGate({ config, action: 'commit', paths: ['a.js', 'b.js', 'c.js', 'd.js'] });
  assert.equal(fourRealFiles.allowed, false);
  assert.equal(fourRealFiles.trigger, 'file-count');
});
