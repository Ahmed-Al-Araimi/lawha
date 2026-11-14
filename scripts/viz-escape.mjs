// Re-escapes invisible / non-letter Unicode characters in src/viz sources so the
// files stay robust in any editor and encoding (bidi controls, NUL, dashes, range
// endpoints in regexes). Arabic letters, marks and digits in string literals stay readable.
// Usage: node scripts/viz-escape.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'viz');
const BS = String.fromCharCode(92);
const keep = (c) => (c >= 0x0621 && c <= 0x0652) || (c >= 0x0660 && c <= 0x0669);
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  const p = path.join(dir, f);
  const src = fs.readFileSync(p, 'utf8');
  let out = '';
  let n = 0;
  for (const ch of src) {
    const c = ch.codePointAt(0);
    const plain = c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || keep(c);
    if (plain) { out += ch; continue; }
    // A raw character that was already preceded by a lone backslash: reuse that backslash.
    let slashes = 0;
    while (out[out.length - 1 - slashes] === BS) slashes++;
    if (slashes % 2 === 1) out = out.slice(0, -1);
    out += c > 0xffff ? BS + 'u{' + c.toString(16) + '}' : BS + 'u' + c.toString(16).toUpperCase().padStart(4, '0');
    n++;
  }
  if (n) fs.writeFileSync(p, out);
  console.log(f, 'escaped', n);
}
