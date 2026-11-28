// Genera THIRD_PARTY_LICENSES_HUB.txt: el aviso de copyright y el texto de la
// licencia de cada paquete de npm que viaja dentro del programa de escritorio
// (solo dependencias de producción, según package-lock.json). Las licencias
// MIT, ISC, BSD y Apache exigen incluir ese texto al distribuir el programa.
//
// Se corre solo antes de cada `npm run dist*`. Uso manual:
//   node scripts/licencias.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'THIRD_PARTY_LICENSES_HUB.txt');
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));

// Texto estándar para los pocos paquetes MIT/ISC que no traen archivo LICENSE.
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
const ISC = `Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.`;

function licenseName(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && pkg.license.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type || l).join(' OR ');
  return 'desconocida';
}

function author(pkg) {
  const a = pkg.author;
  if (!a) return null;
  return typeof a === 'string' ? a : [a.name, a.email && `<${a.email}>`].filter(Boolean).join(' ');
}

function licenseText(dir, pkg, name) {
  const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|-|$)/i.test(f) && !f.startsWith('._'));
  if (file) return fs.readFileSync(path.join(dir, file), 'utf8').trim();
  const who = author(pkg) || `los autores de ${name}`;
  if (/^MIT$/i.test(name)) return `Copyright (c) ${who}\n\n${MIT}`;
  if (/^ISC$/i.test(name)) return `Copyright (c) ${who}\n\n${ISC}`;
  return `Licencia: ${name}. Copyright (c) ${who}. Ver ${pkg.homepage || pkg.repository?.url || 'el paquete'}.`;
}

const entries = [];
for (const [key, info] of Object.entries(lock.packages)) {
  if (!key || info.dev || info.devOptional) continue;
  const dir = path.join(ROOT, key);
  const pjPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pjPath)) continue; // dependencia opcional de otra plataforma
  const pkg = JSON.parse(fs.readFileSync(pjPath, 'utf8'));
  const name = licenseName(pkg);
  entries.push({ id: `${pkg.name}@${pkg.version}`, name, text: licenseText(dir, pkg, name) });
}
entries.sort((a, b) => a.id.localeCompare(b.id));

const header = `LanCast Hub — avisos de software de terceros
=============================================

LanCast Hub es software libre bajo la licencia MIT (ver LICENSE.txt).
Incluye los siguientes paquetes de código abierto, cada uno con su licencia.
Electron, Chromium y Node.js traen sus propios avisos en LICENSE.electron.txt
y LICENSES.chromium.html, en la carpeta del programa.

Paquetes incluidos: ${entries.length}
`;
const body = entries
  .map((e) => `\n${'-'.repeat(78)}\n${e.id} — ${e.name}\n${'-'.repeat(78)}\n\n${e.text}\n`)
  .join('');
fs.writeFileSync(OUT, header + body);
console.log(`  • ${entries.length} paquetes en ${path.basename(OUT)}`);
