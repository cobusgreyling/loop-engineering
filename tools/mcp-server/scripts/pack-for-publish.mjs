import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const original = readFileSync('package.json', 'utf8');
const manifest = JSON.parse(original);
Object.assign(manifest.dependencies, {
  '@cobusgreyling/loop-audit': '^1.9.0',
  '@cobusgreyling/loop-context': '^1.5.0',
  '@cobusgreyling/loop-cost': '^1.2.0',
  '@cobusgreyling/loop-gate': '^1.0.0',
});

// `spawnSync('npm', ...)` only resolves on POSIX: Windows ships npm as
// `npm.cmd`, and Node refuses to spawn a .cmd shim without a shell. Prefer the
// npm CLI entry point that npm injects into the script environment and run it
// through the current Node binary, which works on every platform without
// shell quoting or a `.cmd` spawn.
const npmCli = process.env.npm_execpath;
const packArgs = ['pack', '--json', ...process.argv.slice(2)];

try {
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\n');
  const result = npmCli
    ? spawnSync(process.execPath, [npmCli, ...packArgs], { stdio: 'inherit' })
    : spawnSync('npm', packArgs, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  writeFileSync('package.json', original);
}
