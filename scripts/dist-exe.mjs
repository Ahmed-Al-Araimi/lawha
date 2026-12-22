// Builds the Windows desktop app: ONE portable exe in release/, plus release/latest.json (signed) and <exe>.sha256
// (the files the in-app updater reads from the GitHub release) and release/Lawha-<version>.html (the same app for
// macOS / Linux browsers). Also copies the page to docs/index.html with a signed docs/pages.json (+ docs/.nojekyll):
// the GitHub Pages site that Online mode loads.
// Steps: npm run build (fresh dist/Lawha.html + self-check) -> desktop-prepare -> desktop-icon -> electron-builder.
//
// Usage: node scripts/dist-exe.mjs [--version 1.2.3] [--out <dir>] [--skip-web] [--icon] [--test-build]
//   --icon        redraw build/icon.ico and build/splash.bmp even when they look current
//   --version     builds with that version without touching package.json (the e2e uses it for a "newer" exe)
//   --out         output folder instead of release/
//   --skip-web    reuse the current dist/Lawha.html (still must exist)
//   --test-build  an exe for the desktop tests: its test hooks work (desktop/constants.js) and it trusts the throwaway
//                 test signing key in tests/tmp/test-signing/. Only allowed with --out under tests/tmp/; never
//                 touches docs/. A release build (no --test-build) ignores every test hook.
//
// Signing: release builds sign latest.json and docs/pages.json with the Ed25519 release key, read from
// LAWHA_SIGNING_KEY (a PEM file path) or private/release-signing/lawha-update-ed25519.pem (git-ignored). Its public
// half must equal RELEASE_PUBLIC_KEY in desktop/constants.js. Keep the key offline and backed up: without it no
// future update can be published (installed copies refuse unsigned updates).
// Launch from PowerShell or cmd (the icon step drives headless Edge).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = arg('--version') || pkg.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) { console.error('bad version ' + version); process.exit(1); }
const outDir = path.resolve(root, arg('--out') || 'release');
const testBuild = argv.includes('--test-build');
const tmpRoot = path.join(root, 'tests', 'tmp');
if (testBuild && !outDir.toLowerCase().startsWith(tmpRoot.toLowerCase() + path.sep)) {
  console.error('--test-build only writes under tests/tmp/ (use --out tests/tmp/<folder>)'); process.exit(1);
}
const signing = require('../desktop/signing.js');
const constants = require('../desktop/constants.js');

function run(cmd, args) {
  console.log('> ' + [cmd, ...args].join(' '));
  // npm is a .cmd shim on Windows and needs a shell; node itself must not go through one (spaces in its path).
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: cmd === 'npm' && process.platform === 'win32' });
  if (r.status !== 0) { console.error(`${cmd} failed (${r.status})`); process.exit(r.status || 1); }
}

/* ---------- the signing key ---------- */
// Release: the owner's key (must match desktop/constants.js). Test build: a throwaway key under tests/tmp/.
function signingKey() {
  if (testBuild) {
    const dir = path.join(tmpRoot, 'test-signing');
    const file = path.join(dir, 'test-key.pem');
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dir, { recursive: true });
      const { privateKey } = crypto.generateKeyPairSync('ed25519');
      fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }));
    }
    return fs.readFileSync(file, 'utf8');
  }
  const file = process.env.LAWHA_SIGNING_KEY || path.join(root, 'private', 'release-signing', 'lawha-update-ed25519.pem');
  if (!fs.existsSync(file)) {
    console.error(`The release signing key is missing (${file}). Set LAWHA_SIGNING_KEY to the PEM file. Never commit it.`);
    process.exit(1);
  }
  const pem = fs.readFileSync(file, 'utf8');
  if (signing.publicKeyBase64(pem) !== constants.RELEASE_PUBLIC_KEY) {
    console.error('The signing key does not match RELEASE_PUBLIC_KEY in desktop/constants.js.'); process.exit(1);
  }
  return pem;
}
const keyPem = signingKey();
const keyPub = signing.publicKeyBase64(keyPem);

if (!argv.includes('--skip-web')) run('npm', ['run', 'build']);
if (!fs.existsSync(path.join(root, 'dist', 'Lawha.html'))) { console.error('dist/Lawha.html is missing'); process.exit(1); }
// Stage the page the exe carries (build/stage/Lawha.html), so a browser or test holding dist/ open cannot break packaging.
const stage = path.join(root, 'build', 'stage');
fs.mkdirSync(stage, { recursive: true });
for (let i = 0; ; i++) {
  try { fs.writeFileSync(path.join(stage, 'Lawha.html'), fs.readFileSync(path.join(root, 'dist', 'Lawha.html'))); break; }
  catch (err) { if (i >= 20) throw err; await new Promise((r) => setTimeout(r, 500)); }
}
const page = fs.readFileSync(path.join(stage, 'Lawha.html'));
const pageVersion = (/<meta name="lawha-build" content="(\d+\.\d+\.\d+)">/.exec(page.subarray(0, 8192).toString('utf8')) || [])[1];
if (!pageVersion) { console.error('dist/Lawha.html has no <meta name="lawha-build"> (rebuild with npm run build)'); process.exit(1); }
if (!testBuild) {
  // GitHub Pages (what Online mode loads) serves docs/index.html: keep it the very build the exe carries, and vouch
  // for it with a signed pages.json (version + SHA-256), which Online mode checks before it uses the page.
  const docs = path.join(root, 'docs');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, 'index.html'), page);
  const pagesDoc = signing.sign({ version: pageVersion, sha256: crypto.createHash('sha256').update(page).digest('hex'), size: page.length }, 'pages', keyPem);
  fs.writeFileSync(path.join(docs, 'pages.json'), JSON.stringify(pagesDoc, null, 2) + '\n');
  fs.writeFileSync(path.join(docs, '.nojekyll'), ''); // serve the files as they are, no Jekyll pass
  console.log(`docs/index.html synced with dist/Lawha.html; docs/pages.json signed (version ${pageVersion})`);
  run(process.execPath, ['scripts/build-app.mjs']); // docs/app/: the installable phone app, from the same page
  // The README's download links and file names name the exact files of this release.
  if (version === pkg.version) {
    const readme = path.join(root, 'README.md');
    const before = fs.readFileSync(readme, 'utf8');
    const after = before.replace(/Lawha-\d+\.\d+\.\d+-portable\.exe/g, `Lawha-${version}-portable.exe`).replace(/Lawha-\d+\.\d+\.\d+\.html/g, `Lawha-${version}.html`);
    if (after !== before) { fs.writeFileSync(readme, after); console.log(`README.md now links to version ${version}`); }
  }
}
run(process.execPath, ['scripts/desktop-prepare.mjs']);
const icon = path.join(root, 'build', 'icon.ico');
const splash = path.join(root, 'build', 'splash.bmp');
const newest = Math.max(...['icon.svg', 'icon-small.svg'].map((f) => fs.statSync(path.join(root, 'assets', f)).mtimeMs), fs.statSync(path.join(root, 'scripts', 'desktop-icon.mjs')).mtimeMs);
if (argv.includes('--icon') || !fs.existsSync(icon) || !fs.existsSync(splash) || !fs.existsSync(path.join(root, 'build', 'icon.png')) ||
    newest > fs.statSync(icon).mtimeMs) {
  run(process.execPath, ['scripts/desktop-icon.mjs']);
}

const exeName = `Lawha-${version}-portable.exe`;
const htmlName = `Lawha-${version}.html`;
for (const f of [exeName, exeName + '.sha256', 'latest.json', htmlName, 'Lawha.html']) fs.rmSync(path.join(outDir, f), { force: true });
fs.rmSync(path.join(outDir, 'win-unpacked'), { recursive: true, force: true });

/* ---------- the portable launcher (electron-builder's NSIS template, patched for this build only) ---------- */
// 1. LAWHA_TEST_HIDDEN=1: no splash (nothing may appear on the screen during tests).
// 2. LAWHA_LAUNCH_CWD: the folder Lawha was started from (the launcher moves into its unpack folder), so a relative
//    file path on the command line still opens (desktop/main.js).
// 3. File properties: OriginalFilename and InternalName (electron-builder leaves them empty).
const template = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis', 'portable.nsi');
const templateBackup = template + '.lawha-orig';
if (fs.existsSync(templateBackup)) fs.copyFileSync(templateBackup, template); // an interrupted earlier build
const original = fs.readFileSync(template, 'utf8');
function patchTemplate() {
  let s = original;
  const swapIn = (anchor, replacement) => {
    if (!s.includes(anchor)) throw new Error('portable.nsi changed: cannot find ' + JSON.stringify(anchor));
    s = s.replace(anchor, replacement);
  };
  swapIn('Function .onInit\n', [
    `VIAddVersionKey /LANG=1033 "OriginalFilename" "${exeName}"`,
    'VIAddVersionKey /LANG=1033 "InternalName" "Lawha"',
    '',
    'Function .onInit',
    '  ReadEnvStr $0 LAWHA_TEST_HIDDEN',
    '  StrCmp $0 "1" 0 lawha_visible',
    '    SetSilent silent',
    '  lawha_visible:',
    ''
  ].join('\n'));
  swapIn('  RMDir /r $INSTDIR\n  SetOutPath $INSTDIR\n', [
    "  System::Call 'Kernel32::GetCurrentDirectory(i ${NSIS_MAX_STRLEN}, t .r9)'",
    "  System::Call 'Kernel32::SetEnvironmentVariable(t, t)i (\"LAWHA_LAUNCH_CWD\", \"$9\").r0'",
    '  RMDir /r $INSTDIR',
    '  SetOutPath $INSTDIR',
    ''
  ].join('\n'));
  fs.copyFileSync(template, templateBackup);
  fs.writeFileSync(template, s);
}

const builder = require('electron-builder');
const extraMetadata = { ...(pkg.build.extraMetadata || {}), version };
if (testBuild) { extraMetadata.lawhaTestBuild = true; extraMetadata.lawhaTestPublicKey = keyPub; }
const keepUnpacked = path.join(outDir, 'win-unpacked');
try {
  patchTemplate();
  await builder.build({
    targets: builder.Platform.WINDOWS.createTarget('portable', builder.Arch.x64),
    // Merged by electron-builder into the "build" field of package.json (arrays there would be doubled if repeated here).
    config: {
      extraMetadata,
      directories: { ...(pkg.build.directories || {}), output: outDir }
    },
    publish: 'never'
  });
} finally {
  fs.writeFileSync(template, original);
  fs.rmSync(templateBackup, { force: true });
}

// The fuses of the packaged app (no ELECTRON_RUN_AS_NODE, no NODE_OPTIONS / --inspect, asar integrity, asar only).
const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses');
const FuseState = { ENABLE: 49, DISABLE: 48 }; // the wire's ASCII '1' / '0'
const wire = await getCurrentFuseWire(path.join(keepUnpacked, 'Lawha.exe'));
const want = { RunAsNode: false, EnableCookieEncryption: true, EnableNodeOptionsEnvironmentVariable: false, EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true, OnlyLoadAppFromAsar: true };
const fuseProblems = Object.entries(want).filter(([k, on]) => wire[FuseV1Options[k]] !== (on ? FuseState.ENABLE : FuseState.DISABLE)).map(([k]) => k);
if (fuseProblems.length) { console.error('fuses not set as required: ' + fuseProblems.join(', ')); process.exit(1); }
console.log('fuses: ' + Object.entries(want).map(([k, on]) => `${k}=${on ? 'on' : 'off'}`).join(' '));

const exe = path.join(outDir, exeName);
if (!fs.existsSync(exe)) { console.error('expected ' + exe); process.exit(1); }
const bytes = fs.readFileSync(exe);
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
const notesAll = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'release-notes.json'), 'utf8'));
const notes = notesAll[version] || {
  en: `Lawha ${version} for Windows.`,
  ar: `«لوحة» ${version} لنظام Windows.`
};
const manifest = signing.sign({ version, exe: exeName, sha256, size: bytes.length, notes_en: notes.en, notes_ar: notes.ar }, 'latest', keyPem);
if (!signing.verify(manifest, 'latest', [keyPub])) { console.error('latest.json signature does not verify'); process.exit(1); }
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(exe + '.sha256', `${sha256}  ${exeName}\n`);
// The same page as a release asset, for macOS / Linux (or any browser): double-click Lawha-<version>.html.
fs.copyFileSync(path.join(stage, 'Lawha.html'), path.join(outDir, htmlName));
// Leftovers electron-builder writes next to the artifact; only the exe and its files are published.
for (const f of fs.readdirSync(outDir)) {
  if (f === 'win-unpacked' || f.endsWith('.blockmap') || f === 'builder-debug.yml' || f === 'builder-effective-config.yaml') {
    fs.rmSync(path.join(outDir, f), { recursive: true, force: true });
  }
}
console.log(`\n${path.relative(root, exe)}  ${(bytes.length / 1048576).toFixed(1)} MB  sha256 ${sha256}${testBuild ? '  (TEST BUILD: test hooks on)' : ''}`);
