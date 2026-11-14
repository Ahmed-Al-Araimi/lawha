// Every check in one go (npm run test:all), stopping at the first failure:
//   1. npm test              unit tests (core, engine, formatting)
//   2. npm run build         dist/Lawha.html + its self-check
//   3. npm run e2e           the web app in headless Edge, network off
//   4. npm run dist:exe      release/Lawha-<version>-portable.exe (+ signed latest.json, .sha256, Lawha-<version>.html,
//                            docs/index.html + signed docs/pages.json)
//   5. test exe              tests/tmp/build-test/Lawha-<version>-portable.exe: a TEST build (test hooks on, test key)
//   6. a "newer" test exe    tests/tmp/build-next/Lawha-<patch+1>-portable.exe, for the update tests
//   7. desktop e2e           tests/desktop.e2e.mjs against the test exes and the release exe (hidden windows, mock
//                            GitHub on 127.0.0.1)
// Launch from PowerShell or cmd (headless Edge exits at once under Git Bash). LAWHA_TEST_HIDDEN=1 is set for every
// step, so no Lawha window ever appears on the screen.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const [ma, mi, pa] = pkg.version.split('.').map(Number);
const next = `${ma}.${mi}.${pa + 1}`;
process.env.LAWHA_TEST_HIDDEN = '1';
process.env.NEXT_VERSION = next;

// A headless Edge left over from an interrupted e2e keeps its profile folder locked (EBUSY): stop only those.
function freeEdgeProfiles() {
  if (process.platform !== 'win32') return;
  try {
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*tests*tmp*edge-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"],
    { stdio: 'ignore', windowsHide: true });
  } catch (_) { /* nothing to stop */ }
  for (const d of ['edge-profile-e2e', 'edge-profile-icon']) {
    try { fs.rmSync(path.join(root, 'tests', 'tmp', d), { recursive: true, force: true }); } catch (_) { /* reported by the step */ }
  }
}

const steps = [
  ['unit tests', 'npm', ['test']],
  ['build', 'npm', ['run', 'build']],
  ['web e2e', 'npm', ['run', 'e2e']],
  ['exe', 'npm', ['run', 'dist:exe']],
  ['test exe', process.execPath, ['scripts/dist-exe.mjs', '--skip-web', '--test-build', '--out', 'tests/tmp/build-test']],
  [`newer test exe ${next}`, process.execPath, ['scripts/dist-exe.mjs', '--skip-web', '--test-build', '--version', next, '--out', 'tests/tmp/build-next']],
  ['desktop e2e', process.execPath, ['tests/desktop.e2e.mjs']]
];
const results = [];
for (const [name, cmd, args] of steps) {
  if (name === 'web e2e' || name === 'exe') freeEdgeProfiles();
  console.log(`\n===== ${name}: ${[cmd === process.execPath ? 'node' : cmd, ...args].join(' ')} =====`);
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env: process.env, shell: cmd === 'npm' && process.platform === 'win32' });
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  results.push(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${name}  (${secs} s)`);
  if (r.status !== 0) break;
}
console.log('\n===== test:all =====\n' + results.join('\n'));
const allPassed = results.length === steps.length && results.every((l) => l.startsWith('PASS'));
console.log(allPassed ? 'all steps passed' : 'stopped at the first failure');
process.exit(allPassed ? 0 : 1);
