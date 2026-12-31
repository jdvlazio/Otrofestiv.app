// ¿Las pruebas se darían cuenta? Rompe una regla por vez, en una copia, y exige que alguna prueba falle.
// Uso: node pruebas/mutaciones.mjs [parte del nombre, o 1/3 para la primera de tres tandas]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process'; import { roturas as todas } from './roturas.mjs';
// Límite del computador: sin esto, tres tandas abrieron 188 procesos (~70 GB en un Mac de 36) y macOS se colgó dos veces (25 dic 2026). No subirlo.
const A_LA_VEZ = 2, LIBRE_MINIMO = 40, espera = ms => new Promise(r => setTimeout(r, ms)), vivos = new Set();
const libre = () => { try { return +/(\d+)%/.exec(execFileSync('/usr/bin/memory_pressure', ['-Q'], { encoding: 'utf8' }))[1]; } catch { return 100 * os.freemem() / os.totalmem(); } };
// Una sola tanda en todo el computador, venga de la sesión o la carpeta que venga: las demás esperan su turno.
const TURNO = path.join(os.tmpdir(), 'voto-mutaciones.turno'), vive = p => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const soltar = () => { try { if (+fs.readFileSync(TURNO, 'utf8') === process.pid) fs.rmSync(TURNO); } catch {} };
for (let aviso = false; ;) {
  try { fs.writeFileSync(TURNO, `${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  let de = 0; try { de = +fs.readFileSync(TURNO, 'utf8'); } catch { continue; }
  if (de && !vive(de)) { fs.rmSync(TURNO, { force: true }); continue; }
  if (!aviso) { aviso = true; console.log('esperando: ya hay otra tanda corriendo'); } await espera(2000);
}
// Al cortarla no quedan pruebas sueltas: cada una va en su propio grupo.
process.on('exit', () => { for (const p of vivos) try { process.kill(-p, 'SIGKILL'); } catch {} try { fs.rmSync(T, { recursive: true, force: true }); } catch {} soltar(); });
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(1));
const raiz = new URL('..', import.meta.url).pathname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-mut-'));
const roturas = todas.filter((r, i) => { const [, n, de] = /^(\d)\/(\d)$/.exec(process.argv[2] ?? '') ?? []; return n ? i % de === n - 1 : r[0].includes(process.argv[2] ?? ''); });
// Primero, sin romper nada: si algo ya falla, cualquier rotura parecería detectada.
roturas.unshift(['sin romper nada', 'esquema.sql', '', '', 'a-la-vez']);
const correr = async ([nombre, archivo, de, a, otra], i) => {
  const d = path.join(T, `${i}`, 'a', 'b', 'c', 'prototipo'); fs.mkdirSync(d, { recursive: true });
  for (const x of ['src', 'festivals', 'package.json']) fs.symlinkSync(path.join(raiz, '../../../..', x), path.join(T, `${i}`, x)); // las reglas y los datos de la app
  for (const f of fs.readdirSync(raiz)) if (!['node_modules', '.local', 'salida'].includes(f)) fs.cpSync(path.join(raiz, f), path.join(d, f), { recursive: true });
  fs.symlinkSync(path.join(raiz, 'node_modules'), path.join(d, 'node_modules'));
  const t = fs.readFileSync(path.join(d, archivo), 'utf8'); if (de && t.split(de).length !== 2) return [nombre, 'NO SE PUDO ROMPER: el texto cambió'];
  fs.writeFileSync(path.join(d, archivo), t.replace(de, () => a));
  // Alcanza con la primera que falle.
  for (let v = 0; libre() < LIBRE_MINIMO; v++) { if (v === 60) throw Error('no hay memoria libre suficiente: cerrá algo y volvé a correrla'); await espera(5000); }
  const quien = await new Promise(r => { const env = { ...process.env, NOCHES: '40' }; delete env.NODE_TEST_CONTEXT; const h = spawn('node', ['--test', '--test-concurrency=1', '--test-reporter=tap', ...[...(otra ? [otra] : []), 'dominio', 'confirmar', 'escenarios', 'almacen', 'reglas', 'festivales', 'equipo', 'azar'].map(x => `pruebas/${x}.test.mjs`).filter(x => fs.existsSync(path.join(d, x)))], { cwd: d, env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] }); vivos.add(h.pid); let s = '';
    h.stdout.on('data', x => { s += x; const m = /^\s*not ok \d+ - (.*)\n/m.exec(s); if (m) { r(m[1]); try { process.kill(-h.pid); } catch {} } }); h.on('exit', () => { vivos.delete(h.pid); r(null); }); });
  if (!de) return [nombre, quien && `ya falla «${quien}»`, 'nada'];
  return [nombre, quien ? null : 'NINGUNA PRUEBA LO NOTÓ', quien];
};
const r = []; let i = 0; try { await Promise.all(Array.from({ length: A_LA_VEZ }, async () => { while (i < roturas.length) { const n = i++, x = await correr(roturas[n], n); r.push(x); console.log(x[1] ? `MAL   ${x[0]}: ${x[1]}` : `bien  ${x[0]} → la nota «${x[2]}»`); } })); }
finally { fs.rmSync(T, { recursive: true, force: true }); }
const mal = r.filter(x => x[1]).length; console.log(mal ? `${mal} mal` : `${r.length - 1} de ${r.length - 1} roturas detectadas`); process.exitCode = mal ? 1 : 0;
