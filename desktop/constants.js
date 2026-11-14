// Fixed addresses and names of the desktop app. Nothing here is configurable by a user.
//
// Test builds: the test hooks (LAWHA_UPDATE_API, LAWHA_PAGES_URL, LAWHA_TEST_AUTOCONFIRM, LAWHA_TEST_DOWNLOAD_DIR,
// LAWHA_TEST_SAVE_AS, LAWHA_TEST_SHIFT, LAWHA_TEST_HEALTH_SECONDS, LAWHA_TEST_BREAK_VERSION, the test signing key and
// the DevTools port) work only in a TEST build: `electron .` from the source tree, or an exe built by
// `node scripts/dist-exe.mjs --test-build` (package.json "lawhaTestBuild": true, only ever written under tests/tmp/).
// The release exe ignores every one of them. It honours only LAWHA_TEST_HIDDEN (windows never shown, every native
// dialog answered with its safe "cancel" answer, nothing handed to the browser), and LAWHA_USER_DATA together with it,
// so the shipped binary itself can be checked without a window ever appearing on the screen. Neither can install,
// download or send anything.
'use strict';

const OWNER = 'Ahmed-Al-Araimi';
const REPO = 'lawha';

let pkg = {};
try { pkg = require('../package.json'); } catch (_) { pkg = {}; }
let packaged = false;
try { const e = require('electron'); packaged = !!(e && e.app && e.app.isPackaged); } catch (_) { packaged = false; }

// Ed25519 public key (SPKI, DER, base64) of the release signing key. The private key never leaves the owner's PC
// (private/release-signing/, git-ignored); scripts/dist-exe.mjs signs latest.json and docs/pages.json with it.
const RELEASE_PUBLIC_KEY = 'MCowBQYDK2VwAyEAjfiNeKwPJg4FyadkOZFxMbQRXWQc92EyvvXP4vryNQ0=';

// -> true when this is a test build (see the top of this file). Pure, for the tests.
function isTestBuild(isPackaged, meta) {
  return !isPackaged || !!(meta && meta.lawhaTestBuild === true);
}
const TEST_BUILD = isTestBuild(packaged, pkg);

const TEST_VARS = ['LAWHA_UPDATE_API', 'LAWHA_PAGES_URL', 'LAWHA_TEST_AUTOCONFIRM', 'LAWHA_TEST_DOWNLOAD_DIR', 'LAWHA_TEST_SAVE_AS',
  'LAWHA_TEST_SHIFT', 'LAWHA_TEST_HEALTH_SECONDS', 'LAWHA_TEST_BREAK_VERSION'];
// A test variable's value, or null (always null in a release build).
function testEnv(name, env = process.env, testBuild = TEST_BUILD) {
  if (!testBuild) return null;
  const v = env[name];
  return v == null || v === '' ? null : String(v);
}
// Test variables that are set but ignored because this is a release build (logged at start).
function ignoredTestVars(env = process.env, testBuild = TEST_BUILD) {
  return testBuild ? [] : TEST_VARS.filter((k) => env[k]);
}

function isLoopback(value) {
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]');
  } catch (_) { return false; }
}
function override(name) {
  const v = testEnv(name);
  return v && isLoopback(v) ? v.replace(/\/+$/, '') : null;
}

const apiOverride = override('LAWHA_UPDATE_API');
const pagesOverride = override('LAWHA_PAGES_URL');
const testOrigins = [apiOverride, pagesOverride].filter(Boolean).map((u) => new URL(u).origin + '/');

const REPO_URL = `https://github.com/${OWNER}/${REPO}`;
const RELEASES_URL = `${REPO_URL}/releases/latest`;
const REPO_PATH = `/${OWNER}/${REPO}`;

// The only links Lawha ever hands to the system browser: the project page, its releases page and one release's
// page. Parsed and normalised first ('/../' cannot escape), no user name, port, query or fragment.
// -> the normalised href to open, or null.
function externalUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (_) { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port !== '' || u.username !== '' || u.password !== '') return null;
  if (u.search !== '' || u.hash !== '') return null;
  const p = u.pathname;
  const ok = p === REPO_PATH || p === REPO_PATH + '/releases' || p === REPO_PATH + '/releases/latest' ||
    /^\/Ahmed-Al-Araimi\/lawha\/releases\/tag\/v\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(p);
  return ok ? u.href : null;
}

module.exports = {
  OWNER,
  REPO,
  APP_SCHEME: 'lawha',
  APP_ORIGIN: 'lawha://app',
  APP_URL: 'lawha://app/index.html',
  PAGES_URL: (pagesOverride || 'https://ahmed-al-araimi.github.io/lawha') + '/',
  API_BASE: apiOverride || `https://api.github.com/repos/${OWNER}/${REPO}`,
  REPO_URL,
  RELEASES_URL,
  // Remote addresses the main process may reach in Online mode (the page itself never reaches the network).
  ONLINE_PREFIXES: [
    'https://ahmed-al-araimi.github.io/lawha/',
    `https://api.github.com/repos/${OWNER}/${REPO}/`,
    `https://github.com/${OWNER}/${REPO}/releases/download/`,
    'https://objects.githubusercontent.com/',
    'https://release-assets.githubusercontent.com/'
  ].concat(testOrigins),
  // Host names that may ever be resolved (desktop/policy.js host-resolver-rules); everything else is NOTFOUND.
  RESOLVABLE_HOSTS: ['ahmed-al-araimi.github.io', 'api.github.com', 'github.com', 'objects.githubusercontent.com',
    'release-assets.githubusercontent.com', 'localhost', '127.0.0.1'],
  externalUrl,
  EXE_RE: /^Lawha-(\d+\.\d+\.\d+)-portable\.exe$/,
  TEST_BUILD,
  TEST_MODE: TEST_BUILD && !!apiOverride,
  isTestBuild,
  testEnv,
  ignoredTestVars,
  TEST_VARS,
  // Ed25519 keys that may sign latest.json / pages.json: the release key, plus the throwaway test key in a test build.
  PUBLIC_KEYS: [RELEASE_PUBLIC_KEY].concat(TEST_BUILD && typeof pkg.lawhaTestPublicKey === 'string' ? [pkg.lawhaTestPublicKey] : []),
  RELEASE_PUBLIC_KEY,
  PAGES_TIMEOUT_MS: 6000,
  API_TIMEOUT_MS: 10000,
  DOWNLOAD_IDLE_MS: 30000,
  // Bounds for a published update (the exe is about 100 MB) and for any JSON read from GitHub.
  MIN_UPDATE_BYTES: 50 * 1024 * 1024,
  MAX_UPDATE_BYTES: 400 * 1024 * 1024,
  MAX_JSON_BYTES: 1024 * 1024,
  MAX_PAGE_BYTES: 32 * 1024 * 1024,
  USER_AGENT: 'Lawha-Updater',
  isLoopback
};
