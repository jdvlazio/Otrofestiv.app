// El envío del código, con un Resend simulado: acá no sale ningún correo.
import test from 'node:test'; import assert from 'node:assert/strict';
import { correo, carta, inventado } from '../correo.mjs'; import { llavesNuevas } from '../nucleo.mjs'; import { base } from './motor.mjs';
const bien = { ok: true, status: 200 }, mal = (status, name) => ({ ok: false, status, json: async () => ({ name }) });
const con = (...rs) => { const v = []; return { v, enviar: correo({ clave: 're_x', pausa: 1, plazo: 200, pedir: async (u, o) => { v.push({ u, ...o, b: JSON.parse(o.body) }); const r = rs[v.length - 1]; if (r instanceof Error) throw r; return r; } }) }; };
test('sin clave no hay envío', () => assert.equal(correo({}), null));
test('la carta lleva el código y ningún link', () => { const c = carta('012345'); const visible = c.html.replace(/<[^>]+>/g, ' '); for (const t of [c.subject, c.text, visible]) { assert.match(t, /\b012345\b/); assert.doesNotMatch(t, /https?:|www\.|\.app/i); }
  assert.doesNotMatch(c.html, /href/i); assert.deepEqual(c.html.match(/https?:[^"]+/g), ['https://voto.otrofestiv.app/correo-logo.png', 'https://voto.otrofestiv.app/correo-franja.png']); });
test('sale a una sola persona, con todo lo que pide Resend', async () => { const { v, enviar } = con(bien); assert.equal(await enviar('a@b.co', '012345'), true); assert.equal(v.length, 1);
  assert.equal(v[0].u, 'https://api.resend.com/emails'); assert.deepEqual(v[0].b.to, ['a@b.co']); assert.equal(v[0].b.from, 'Otrofestiv <codigo@send.otrofestiv.app>'); assert.equal(v[0].headers.authorization, 'Bearer re_x'); assert.ok(v[0].headers['user-agent'] && v[0].headers['idempotency-key']); });
test('reintenta una vez lo pasajero, con la misma marca', async () => {
  for (const r of [mal(429, 'rate_limit_exceeded'), mal(500, 'application_error')]) { const { v, enviar } = con(r, bien); assert.equal(await enviar('a@b.co', '1'), true); assert.equal(v[0].headers['idempotency-key'], v[1].headers['idempotency-key']); }
  const { v, enviar } = con(mal(503), mal(503)); assert.equal(await enviar('a@b.co', '1'), false); assert.equal(v.length, 2); });
test('una cuota llena, una clave mala o la red caída no se reintentan', async () => { for (const r of [mal(429, 'daily_quota_exceeded'), mal(401, 'validation_error'), new Error('red')]) { const { v, enviar } = con(r); assert.equal(await enviar('a@b.co', '1'), false); assert.equal(v.length, 1); } });
test('si Resend no contesta, se corta', async () => { const e = correo({ clave: 'x', plazo: 30, pedir: (u, o) => new Promise((_, x) => o.signal.addEventListener('abort', () => x(o.signal.reason))) }), vivo = setTimeout(() => {}, 5000); assert.equal(await e('a@b.co', '1'), false); clearTimeout(vivo); });
test('emails inventados', () => { for (const c of ['a@ejemplo.test', 'a@x.example', 'a@example.com', 'a@test']) assert.ok(inventado(c), c); for (const c of ['a@gmail.com', 'a@test.co', 'a@miexample.com', 'test@x.co']) assert.ok(!inventado(c), c); });
test('el código que sale por correo no queda en la base; si falla, se borra y se puede reintentar', async () => {
  const v = []; let va = true; const m = await base({ llaves: llavesNuevas(), ahora: () => new Date('2027-03-10T12:00:00-05:00'), enviar: async (...x) => { v.push(x); return va; } });
  const textos = async c => (await m.q('select texto from voto.mensaje where correo=$1 order by id', [c])).map(x => x.texto);
  assert.deepEqual(await m.pedirCodigo('a@ejemplo.test'), { ok: true }); assert.equal(v.length, 0); assert.match((await textos('a@ejemplo.test'))[0], /\d{6}/);
  va = false; assert.deepEqual(await m.pedirCodigo(' a@b.co '), { error: 'envio' }); assert.deepEqual(await m.entrar('a@b.co', v[0][1]), { error: 'codigo' });
  va = true; assert.deepEqual(await m.pedirCodigo('a@b.co'), { ok: true }); assert.equal(v[1][0], 'a@b.co'); assert.deepEqual(await textos('a@b.co'), ['Código por correo', 'Código por correo']);
  assert.equal((await m.pedirCodigo('a@b.co')).error, 'espera'); assert.equal(v.length, 2, 'un pedido rechazado no envía'); assert.ok((await m.entrar('a@b.co', v[1][1])).sesion);
});
