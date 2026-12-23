// La consulta que hereda la cancelación de otro se repite; la que pudo haber guardado algo, no.
import test from 'node:test'; import assert from 'node:assert/strict'; import { conexion } from '../db-postgres.mjs';
const falla = code => Object.assign(Error(code), { code });
const armar = (fallas, tarda = 1) => { let t = 0; const pedidos = []; return { pedidos, db: conexion({ unsafe: async (s, p) => { pedidos.push(p); t += tarda; const f = fallas.shift(); if (f) throw falla(f); return [{ ok: 1 }]; } }, { pausa: async () => {}, reloj: () => t }) }; };
test('una cancelación ajena no llega a la persona', async () => { const x = armar(['57014', '57014']); assert.deepEqual(await x.db.query('select 1', [undefined, 2]), { rows: [{ ok: 1 }] }); assert.deepEqual(x.pedidos, [[null, 2], [null, 2], [null, 2]]); });
test('no insiste sin fin', async () => { const x = armar(Array(9).fill('57014')); await assert.rejects(x.db.query('select 1'), { code: '57014' }); assert.equal(x.pedidos.length, 3); });
test('la consulta lenta de verdad no se repite', async () => { const x = armar(['57014'], 8000); await assert.rejects(x.db.query('select 1'), { code: '57014' }); assert.equal(x.pedidos.length, 1); });
for (const c of ['CONNECTION_CLOSED', 'ECONNRESET', '23505', 'P0001']) test(`${c} no se repite: pudo haber guardado o es una respuesta`, async () => { const x = armar([c]); await assert.rejects(x.db.query('select 1'), { code: c }); assert.equal(x.pedidos.length, 1); });
