// ¿Las pruebas se darían cuenta? Rompe una regla por vez, en una copia, y exige que alguna prueba falle.
// Uso: node pruebas/mutaciones.mjs [parte del nombre, o 1/3 para la primera de tres tandas]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { roturas as todas } from './roturas.mjs';
const raiz = new URL('..', import.meta.url).pathname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-mut-'));
const roturas = todas.filter((r, i) => { const [, n, de] = /^(\d)\/(\d)$/.exec(process.argv[2] ?? '') ?? []; return n ? i % de === n - 1 : r[0].includes(process.argv[2] ?? ''); });
// Primero, sin romper nada: si algo ya falla, cualquier rotura parecería detectada.
roturas.unshift(['sin romper nada', 'esquema.sql', '', '']);
const correr = async ([nombre, archivo, de, a], i) => {
  const d = path.join(T, `${i}`, 'a', 'b', 'c', 'prototipo'); fs.mkdirSync(d, { recursive: true });
  for (const x of ['src', 'festivals', 'package.json']) fs.symlinkSync(path.join(raiz, '../../../..', x), path.join(T, `${i}`, x)); // las reglas y los datos de la app
  for (const f of fs.readdirSync(raiz)) if (!['node_modules', '.local', 'salida'].includes(f)) fs.cpSync(path.join(raiz, f), path.join(d, f), { recursive: true });
  fs.symlinkSync(path.join(raiz, 'node_modules'), path.join(d, 'node_modules'));
  const t = fs.readFileSync(path.join(d, archivo), 'utf8'); if (de && t.split(de).length !== 2) return [nombre, 'NO SE PUDO ROMPER: el texto cambió'];
  fs.writeFileSync(path.join(d, archivo), t.replace(de, () => a));
  // Alcanza con la primera que falle.
  const quien = await new Promise(r => { const env = { ...process.env, NOCHES: '40' }; delete env.NODE_TEST_CONTEXT; const h = spawn('node', ['--test', '--test-reporter=tap', ...['dominio', 'almacen', 'reglas', 'festivales', 'equipo', 'azar'].map(x => `pruebas/${x}.test.mjs`).filter(x => fs.existsSync(path.join(d, x)))], { cwd: d, env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] }); let s = '';
    h.stdout.on('data', x => { s += x; const m = /^\s*not ok \d+ - (.*)\n/m.exec(s); if (m) { r(m[1]); try { process.kill(-h.pid); } catch {} } }); h.on('exit', () => r(null)); });
  if (!de) return [nombre, quien && `ya falla «${quien}»`, 'nada'];
  return [nombre, quien ? null : 'NINGUNA PRUEBA LO NOTÓ', quien];
};
const r = []; let i = 0; try { await Promise.all(Array.from({ length: Math.min(6, os.cpus().length >> 1) }, async () => { while (i < roturas.length) { const n = i++, x = await correr(roturas[n], n); r.push(x); console.log(x[1] ? `MAL   ${x[0]}: ${x[1]}` : `bien  ${x[0]} → la nota «${x[2]}»`); } })); }
finally { fs.rmSync(T, { recursive: true, force: true }); }
const mal = r.filter(x => x[1]).length; console.log(mal ? `${mal} mal` : `${r.length - 1} de ${r.length - 1} roturas detectadas`); process.exitCode = mal ? 1 : 0;
