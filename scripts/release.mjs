// Publishes the version in package.json: one command, run on the owner's Windows PC (the exe needs Windows, and the
// signing key never leaves that PC).
//   npm run release            checks, tests, builds and signs, shows what will be published, asks, then publishes
//   npm run release -- --quick skips the browser tests
//   npm run release -- --dry   stops before anything is published
// Publishing = commit docs/ + README, push main, create the GitHub release v<version> with the four files of release/.
// Installed copies in Online mode offer the update as soon as the release exists.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const tag = 'v' + version, REPO = 'Ahmed-Al-Araimi/lawha';
const stop = (msg) => { console.error('\nSTOP: ' + msg); process.exit(1); };
const out = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' }); return { ok: r.status === 0, text: String(r.stdout || '').trim() }; };
function run(cmd, args) {
  console.log('\n> ' + [cmd, ...args].join(' '));
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: cmd === 'npm' && process.platform === 'win32' });
  if (r.status !== 0) stop(`${cmd} ${args.join(' ')} failed. Nothing was published by this step.`);
}

/* ---------- is this the right moment? ---------- */
if (process.platform !== 'win32') stop('the Windows exe can only be built on Windows.');
const key = process.env.LAWHA_SIGNING_KEY || path.join(root, 'private', 'release-signing', 'lawha-update-ed25519.pem');
if (!fs.existsSync(key)) stop(`the signing key is not here: ${key}\nCopy your private/ folder into this folder, or set LAWHA_SIGNING_KEY to the .pem file.`);
if (!out('gh', ['auth', 'status']).ok) stop('GitHub CLI is not signed in. Run: gh auth login');
if (out('git', ['rev-parse', '--abbrev-ref', 'HEAD']).text !== 'main') stop('switch to the main branch first: git switch main');
if (out('git', ['status', '--porcelain']).text) stop('there are uncommitted changes. Commit or undo them first.');
run('git', ['pull', '--ff-only', 'origin', 'main']);
if (out('gh', ['release', 'view', tag, '-R', REPO]).ok) stop(`${tag} is already published. Raise "version" in package.json first.`);
const notes = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'release-notes.json'), 'utf8'))[version];
if (!notes) stop(`scripts/release-notes.json has no notes for ${version}.`);

/* ---------- build ---------- */
run('npm', ['install']);
run('npm', ['test']);
run('npm', ['run', 'build']);
if (!argv.includes('--quick')) { run('npm', ['run', 'e2e']); }
run('npm', ['run', 'dist:exe']);
if (!argv.includes('--quick')) run('npm', ['run', 'e2e:phone']);
const files = [`Lawha-${version}-portable.exe`, 'latest.json', `Lawha-${version}-portable.exe.sha256`, `Lawha-${version}.html`].map((f) => path.join('release', f));
for (const f of files) if (!fs.existsSync(path.join(root, f))) stop(`${f} was not built.`);
const body = path.join('release', 'RELEASE_NOTES.md');
fs.writeFileSync(path.join(root, body), `# Lawha ${version}\n\n${notes.en}\n\nPhone and tablet: open https://ahmed-al-araimi.github.io/lawha/app/ and add it to your home screen.\n\n---\n\n<div dir="rtl">\n\n${notes.ar}\n\nللهاتف والجهاز اللوحي: افتح https://ahmed-al-araimi.github.io/lawha/app/ وأضفه إلى الشاشة الرئيسية.\n\n</div>\n`);

/* ---------- publish ---------- */
console.log(`\nReady to publish ${tag}:\n  ` + files.join('\n  ') + '\n\nThis pushes docs/ and README.md to main and creates the public release. Installed copies will offer it.');
if (argv.includes('--dry')) { console.log('\n--dry: stopped here. Nothing was published.'); process.exit(0); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = (await rl.question(`Type ${version} to publish, anything else to stop: `)).trim();
rl.close();
if (answer !== version) stop('nothing was published.');
run('git', ['add', 'docs', 'README.md', 'dist', 'build/icon.ico', 'build/splash.bmp', 'tests/screens']);
if (out('git', ['status', '--porcelain', '--untracked-files=no']).text) run('git', ['commit', '-m', `Release ${version}: signed pages and downloads`]);
run('git', ['push', 'origin', 'main']);
run('gh', ['release', 'create', tag, ...files, '-R', REPO, '--target', 'main', '--title', `Lawha ${version}`, '--notes-file', body]);
console.log(`\nPublished: https://github.com/${REPO}/releases/tag/${tag}`);
