// La base de las pruebas: PGlite, o un Postgres real en este computador con MOTOR=postgres.
// En Postgres se entra como voto_servidor, con la migración y el ingreso tal como se aplicarían.
import { after, afterEach, beforeEach } from 'node:test';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net';
import { abrir } from '../db-local.mjs'; import { crear } from '../nucleo.mjs'; import { conexion } from '../db-postgres.mjs';
// Las pruebas de un solo festival no lo repiten en cada llamada: quedan atadas a ese.
export const atar = (api, f) => Object.assign(api, Object.fromEntries(['invitar', 'baja', 'coordinador', 'reasignar', 'deshacer', 'resolver', 'acta'].map(k => [k, api[k].bind(null, f)])));
export const POSTGRES = process.env.MOTOR === 'postgres';
const leer = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

export async function prender() {
  const { default: Embebido } = await import('embedded-postgres'), { default: postgres } = await import('postgres');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-pg-')), port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const pg = new Embebido({ databaseDir: dir, user: 'postgres', password: 'local', port, persistent: false, onLog() {}, onError() {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await pg.initialise(); await pg.start();
  const entrar = (base, o = {}, quien = 'postgres') => postgres(`postgres://${quien}:local@127.0.0.1:${port}/${base}`, { prepare: false, max: 3, onnotice() {}, ...o }), jefe = entrar('postgres', { max: 1 });
  await jefe.unsafe('create role anon; create role authenticated; create role service_role'); await jefe.unsafe('create database plantilla');
  const p = entrar('plantilla', { max: 1 }); await p.begin(t => t.unsafe(leer('../migracion-propuesta.sql'))); await p.begin(t => t.unsafe(leer('../migracion-limites.sql'))); await p.unsafe(leer('../funcion/ingreso.sql')); await p.unsafe(`alter role voto_servidor password 'local'`); await p.end();
  let n = 0; const abiertas = [];
  return { port, jefe,
    nueva: async () => { const b = `b${++n}`; await jefe.unsafe(`create database ${b} template plantilla`); return b; },
    como: (b, quien = 'voto_servidor', o) => { const s = entrar(b, o, quien); abiertas.push(s); return s; },
    apagar: async () => { await Promise.all(abiertas.map(s => s.end({ timeout: 1 }))); await jefe.end({ timeout: 1 }); await pg.stop(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
let pg; if (POSTGRES) { pg = await prender(); after(() => pg.apagar()); }
// Cada base ocupa cientos de MB: sin cerrarlas al terminar su prueba, un solo archivo pasaba los 6 GB y el Mac se quedó sin memoria (25 dic 2026). Las que se abren fuera de una prueba las comparten todas.
let dentro = false; const deEstaPrueba = [];
beforeEach(() => { dentro = true; }); afterEach(async () => { dentro = false; for (const db of deEstaPrueba.splice(0)) await db.close().catch(() => {}); });
export async function base(o) {
  if (!pg) return abrir({ ...o, alAbrir: db => dentro && deEstaPrueba.push(db) });
  const sql = pg.como(await pg.nueva(), 'voto_servidor', { max: 2, idle_timeout: 1 });
  return crear({ db: conexion(sql), ...o });
}
