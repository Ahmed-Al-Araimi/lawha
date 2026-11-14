// Ed25519 signatures of the two files Lawha trusts from GitHub: the release's latest.json (version, exe name, size,
// SHA-256 of the exe) and the Pages site's pages.json (version and SHA-256 of index.html). The signature covers a
// canonical form of every other field (keys sorted, no whitespace) after a fixed kind label, so one file's signature
// can never be passed off as the other's. The private key stays on the owner's PC; constants.PUBLIC_KEYS holds the
// public half. Used by desktop/updater.js, desktop/main.js and scripts/dist-exe.mjs (signing).
'use strict';
const crypto = require('crypto');

const KINDS = { latest: 'lawha-latest-v1', pages: 'lawha-pages-v1' };

function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
function payload(doc, kind) {
  if (!KINDS[kind]) throw new Error('unknown kind ' + kind);
  const rest = { ...doc };
  delete rest.sig;
  return Buffer.from(KINDS[kind] + '\n' + canonical(rest), 'utf8');
}
// -> the same document with a base64 "sig" field. privateKey: PEM text or a KeyObject.
function sign(doc, kind, privateKey) {
  const key = typeof privateKey === 'string' ? crypto.createPrivateKey(privateKey) : privateKey;
  return { ...doc, sig: crypto.sign(null, payload(doc, kind), key).toString('base64') };
}
function publicKeyFromBase64(b64) {
  return crypto.createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });
}
// SPKI DER base64 of the public half of a private key (PEM).
function publicKeyBase64(privatePem) {
  return crypto.createPublicKey(crypto.createPrivateKey(privatePem)).export({ type: 'spki', format: 'der' }).toString('base64');
}
// -> true when doc.sig is a valid signature by one of the keys (base64 SPKI).
function verify(doc, kind, keys) {
  if (!doc || typeof doc !== 'object' || typeof doc.sig !== 'string' || !/^[A-Za-z0-9+/]{80,100}={0,2}$/.test(doc.sig)) return false;
  let data;
  try { data = payload(doc, kind); } catch (_) { return false; }
  const sig = Buffer.from(doc.sig, 'base64');
  return (keys || []).some((k) => {
    try { return crypto.verify(null, data, publicKeyFromBase64(k), sig); } catch (_) { return false; }
  });
}

module.exports = { sign, verify, canonical, publicKeyBase64, KINDS };
