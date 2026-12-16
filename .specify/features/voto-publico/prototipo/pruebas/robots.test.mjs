// La comprobación contra robots, con un Cloudflare simulado: ante cualquier duda, no sale ningún código.
import test from 'node:test'; import assert from 'node:assert/strict';
import { robots } from '../robots.mjs'; import { publicas } from '../api.mjs';
const real = { success: true, hostname: 'voto.test', action: 'codigo' }, pide = (r, vistos = []) => async (u, o) => { vistos.push([u, JSON.parse(o.body)]); if (r instanceof Error) throw r; return { json: async () => r }; };
const con = (r, clave = '0xreal', v) => robots({ clave, sitio: 'voto.test', pedir: pide(r, v) });
test('sin clave no hay control', () => assert.equal(robots({ sitio: 'x' }), null));
test('solo pasa una prueba buena, de esta página y para pedir un código', async () => {
  const v = []; assert.equal(await con(real, '0xreal', v)('abc'), true); assert.deepEqual(v, [['https://challenges.cloudflare.com/turnstile/v0/siteverify', { secret: '0xreal', response: 'abc' }]]);
  for (const r of [{ ...real, success: false }, { ...real, success: 'true' }, { ...real, hostname: 'otra.test' }, { ...real, action: 'otra' }, { success: true }, {}, { success: false, 'error-codes': ['timeout-or-duplicate'] }, new Error('caída')]) assert.equal(await con(r)('abc'), false, JSON.stringify(r));
});
test('sin prueba o con algo raro ni se pregunta', async () => { const v = []; for (const p of [undefined, null, '', 5, {}, ['a'], 'x'.repeat(2049)]) assert.equal(await con(real, '0xreal', v)(p), false); assert.equal(v.length, 0); });
test('una prueba rechazada no llega a pedir el código; un email mal escrito no la gasta', async () => {
  let pedidos = 0, preguntas = 0; const api = { pedirCodigo: async c => { pedidos++; return c.includes('@') ? { ok: true } : { error: 'correo' }; } }, r = si => publicas(api, async () => { preguntas++; return si; });
  assert.deepEqual(await r(false).codigo({ correo: 'a@b.co' }), { error: 'robot' }); assert.equal(pedidos, 0);
  assert.deepEqual(await r(true).codigo({ correo: 'a@b.co' }), { ok: true }); assert.deepEqual(await r(true).codigo({ correo: 'a' }), { error: 'correo' }); assert.equal(preguntas, 2);
  assert.deepEqual(await publicas(api, null).codigo({ correo: 'a@b.co' }), { ok: true });
});
