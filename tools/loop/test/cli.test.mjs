import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { access } from 'node:fs/promises';

const exec = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, '../dist/cli.js');
const REPO_ROOT = path.resolve(__dirname, '../../..');

async function run(args, opts = {}) {
  try {
    const r = await exec(process.execPath, [CLI, ...args], {
      cwd: opts.cwd || REPO_ROOT,
      maxBuffer: 10 * 1024 * 1024,
      env: { ...process.env, ...opts.env },
    });
    return { ...r, code: 0 };
  } catch (e) {
    if (opts.allowNonZero && e.stdout != null) {
      return { stdout: e.stdout, stderr: e.stderr || '', code: e.code ?? 1 };
    }
    throw e;
  }
}

test('loop --help exits 0 and documents doctor', async () => {
  const { stdout } = await run(['--help']);
  assert.match(stdout, /loop doctor/);
  assert.match(stdout, /loop-init/);
  assert.match(stdout, /Week-one/);
});

test('loop --version prints semver', async () => {
  const { stdout } = await run(['--version']);
  assert.match(stdout.trim(), /^\d+\.\d+\.\d+/);
});

test('loop with no args prints week-one path', async () => {
  const { stdout } = await run([]);
  assert.match(stdout, /loop init/);
  assert.match(stdout, /loop doctor/);
  assert.match(stdout, /loop-init/);
});

test('loop audit --help pass-through works when monorepo dist exists', async () => {
  await access(path.join(REPO_ROOT, 'tools/loop-audit/dist/cli.js'));
  const { stdout } = await run(['audit', '--help']);
  assert.match(stdout, /loop-audit|Loop Readiness/i);
});

test('loop doctor --json on repo root returns ready score', async () => {
  await access(path.join(REPO_ROOT, 'tools/loop-audit/dist/cli.js'));
  await access(path.join(REPO_ROOT, 'tools/loop-sync/dist/cli.js'));
  // doctor may exit 1 (warnings) on drift; still emits JSON
  const { stdout, code } = await run(['doctor', REPO_ROOT, '--json'], { allowNonZero: true });
  const report = JSON.parse(stdout);
  assert.equal(typeof report.ready.score, 'number');
  assert.ok(report.ready.score >= 40, `expected dogfood score >= 40, got ${report.ready.score}`);
  assert.ok(['healthy', 'warning', 'blocked'].includes(report.severity));
  assert.ok(Array.isArray(report.actions));
  assert.ok(report.actions.length <= 3);
  assert.ok(code < 2, `reference repo must not be blocked, exit ${code}`);
});

test('loop status --json includes recentRuns array', async () => {
  await access(path.join(REPO_ROOT, 'tools/loop-audit/dist/cli.js'));
  const { stdout } = await run(['status', REPO_ROOT, '--json']);
  const report = JSON.parse(stdout);
  assert.ok(Array.isArray(report.recentRuns));
  assert.ok(report.stateFile === 'STATE.md' || report.stateFile === null);
  assert.equal(typeof report.nextHint, 'string');
});

test('loop --interactive with closed (non-TTY) stdin prints help instead of scaffolding', async () => {
  const { mkdtemp, rm, readdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-interactive-nontty-'));
  try {
    // execFileSync's input: '' pipes an empty stdin and closes it, the same
    // shape as `loop --interactive < /dev/null` in CI -- readline's
    // question() resolves immediately with '' instead of waiting on a
    // human. Before the TTY guard, this ran the wizard's default plan
    // (loop init . --pattern daily-triage --tool grok) against cwd.
    const stdout = execFileSync(process.execPath, [CLI, '--interactive'], {
      cwd: dir,
      input: '',
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    assert.match(stdout, /Week-one path/);
    // "→ loop init" only appears when executePlan() actually runs init;
    // printNonInteractiveHelp()'s own copy-paste suggestions don't use the arrow.
    assert.doesNotMatch(stdout, /→ loop init/);

    const entries = await readdir(dir);
    assert.deepEqual(entries, [], 'must not scaffold files from a non-TTY --interactive run');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('loop doctor on empty temp dir is blocked', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-doctor-empty-'));
  try {
    const { stdout, code } = await run(['doctor', dir, '--json'], { allowNonZero: true });
    const report = JSON.parse(stdout);
    assert.equal(report.severity, 'blocked');
    assert.equal(report.exitCode, 2);
    assert.equal(code, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

async function runWizardInEmptyDir(args) {
  const { mkdtemp, rm, readdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(path.join(tmpdir(), 'loop-wizard-flags-'));
  try {
    const result = await run(['wizard', ...args], { cwd: dir, allowNonZero: true });
    const entries = await readdir(dir);
    return { ...result, entries };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('loop wizard rejects a missing option value without scaffolding', async () => {
  for (const flag of ['--pattern', '-p', '--tool', '-t']) {
    const { stderr, code, entries } = await runWizardInEmptyDir([flag]);
    assert.notEqual(code, 0, `${flag} without a value must fail`);
    assert.match(stderr, new RegExp(`${flag} requires a value`));
    assert.deepEqual(entries, [], `${flag} without a value must not scaffold`);
  }
});

test('loop wizard does not swallow the next option as a value', async () => {
  // Before: --pattern took "--tool" as its pattern id (it matches [a-z0-9-]+),
  // then "claude" became the target, so a typo scaffolded a directory named claude.
  const { stderr, code, entries } = await runWizardInEmptyDir(['--pattern', '--tool', 'claude']);
  assert.equal(code, 1);
  assert.match(stderr, /loop wizard: Option --pattern requires a value/);
  assert.deepEqual(entries, []);
});

test('loop wizard rejects an unknown option', async () => {
  const { stderr, code, entries } = await runWizardInEmptyDir(['--yes', '--patern', 'daily-triage']);
  assert.equal(code, 1);
  assert.match(stderr, /Unknown option: --patern/);
  assert.deepEqual(entries, [], 'a misspelled option must not fall back to the default plan');
});

test('loop wizard rejects an unknown tool instead of silently using claude', async () => {
  const { stderr, code, entries } = await runWizardInEmptyDir(['--pattern', 'daily-triage', '--tool', 'claud']);
  assert.equal(code, 1);
  assert.match(stderr, /Invalid tool: claud \(expected one of grok, claude, codex, opencode\)/);
  assert.deepEqual(entries, [], 'an invalid tool must not scaffold with the claude fallback');
});

test('loop wizard rejects a malformed pattern instead of falling back to daily-triage', async () => {
  const { stderr, code, entries } = await runWizardInEmptyDir(['--pattern', 'daily triage!']);
  assert.equal(code, 1);
  assert.match(stderr, /Invalid pattern: daily triage!/);
  assert.deepEqual(entries, []);
});

test('loop wizard --help prints wizard usage and exits 0', async () => {
  const { stdout, code, entries } = await runWizardInEmptyDir(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /loop wizard \[target\]/);
  assert.match(stdout, /--pattern <id>/);
  assert.deepEqual(entries, []);
});

test('loop wizard --yes still scaffolds with valid options', async () => {
  const { stdout, code, entries } = await runWizardInEmptyDir(['--yes', '--pattern', 'daily-triage', '--tool', 'claude']);
  assert.ok(code === 0 || code === 1 || code === 2, `unexpected exit ${code}`);
  assert.match(stdout, /→ loop init \. --pattern daily-triage --tool claude/);
  assert.ok(entries.length > 0, 'valid options must still run loop-init');
});
