// El envío del código, con un Resend simulado: acá no sale ningún correo.
import test from 'node:test'; import assert from 'node:assert/strict';
import { correo, carta, recordatorio, cartaRecordatorio, inventado, firmar, servicios } from '../correo.mjs'; import { llavesNuevas } from '../nucleo.mjs'; import { base } from './motor.mjs';
const bien = { ok: true, status: 200 }, mal = (status, name) => ({ ok: false, status, json: async () => ({ name }) });
const con = (...rs) => { const v = []; return { v, enviar: correo({ clave: 're_x', pausa: 1, plazo: 200, pedir: async (u, o) => { v.push({ u, ...o, b: JSON.parse(o.body) }); const r = rs[v.length - 1]; if (r instanceof Error) throw r; return r; } }) }; };
test('sin clave no hay envío', () => assert.equal(correo({}), null));
test('la carta lleva el código y ningún link', () => { const c = carta('012345'); const visible = c.html.replace(/<[^>]+>/g, ' '); for (const t of [c.subject, c.text, visible]) { assert.match(t, /\b012345\b/); assert.doesNotMatch(t, /https?:|www\.|\.app/i); }
  assert.doesNotMatch(c.html, /href/i); assert.deepEqual(c.html.match(/https?:[^"]+/g), ['https://voto.otrofestiv.app/logo-correo.png']); });
test('el recordatorio: cada link va dentro de su botón, nunca escrito, y un título raro no rompe nada', () => {
  const L = n => `https://voto.otrofestiv.app/votar.html#${n}`, una = cartaRecordatorio([{ titulo: 'A <b>&"\n x', enlace: L(1) }], 'hoy al mediodía'), dos = cartaRecordatorio([{ titulo: 'A', enlace: L(1) }, { titulo: 'B', enlace: L(2) }], 'hoy al mediodía');
  assert.equal(una.subject, '¿Cuánto te gustó A <b>&" x?'); assert.equal(dos.subject, 'Te faltan 2 obras por votar'); assert.doesNotMatch(una.html, /A <b>/);
  assert.deepEqual([...dos.html.matchAll(/<a href="([^"]+)"/g)].map(x => x[1]), [L(1), L(2)]);
  for (const c of [una, dos]) for (const t of [c.subject, c.text, c.html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ')]) assert.doesNotMatch(t, /https?:|www\.|\.app/i);
});
test('el recordatorio usa la marca que recibe', async () => { const v = [], e = recordatorio({ clave: 'x', pedir: async (u, o) => { v.push(o); return bien; } }); assert.equal(await e('a@b.co', [{ titulo: 'A', enlace: 'https://x.co' }], 'hoy al mediodía', 'm1'), true); assert.equal(v[0].headers['idempotency-key'], 'm1'); assert.ok(!('marca' in JSON.parse(v[0].body))); assert.equal(recordatorio({}), null); });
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

// Varios servicios. Ninguno es de verdad: se mira qué se les pediría.
const LISTA = servicios([{ tipo: 'brevo', clave: 'kb', dia: 2 }, { tipo: 'zepto', clave: 'kz', dia: 2 }, { tipo: 'amazon', clave: 'AK:sk', dia: 2 }, { tipo: 'resend', clave: 'kr', dia: 2 }]);
const DE_QUIEN = u => ({ 'api.brevo.com': 'brevo', 'cpaas.zoho.com': 'zepto', 'email.us-east-1.amazonaws.com': 'amazon', 'api.resend.com': 'resend' })[new URL(u).host];
const varios = (contesta, x = {}) => { const v = []; return { v, enviar: correo({ lista: LISTA, pausa: 1, plazo: 200, pedir: async (u, o) => { const s = DE_QUIEN(u); v.push({ s, h: o.headers, b: JSON.parse(o.body) }); return contesta(s); }, ...x }) }; };
test('a cada servicio se le pide como él lo entiende, con la misma carta', async () => {
  const { v, enviar } = varios(() => bien); for (const via of ['brevo', 'zepto', 'amazon', 'resend']) assert.equal(await enviar('a@b.co', '012345', async () => via), true); const [b, z, a, r] = v, c = carta('012345'), NOMBRE = 'Otrofestiv', DESDE = 'codigo@send.otrofestiv.app';
  assert.equal(b.h['api-key'], 'kb'); assert.deepEqual(b.b, { sender: { name: NOMBRE, email: DESDE }, to: [{ email: 'a@b.co' }], subject: c.subject, htmlContent: c.html, textContent: c.text });
  assert.equal(z.h.authorization, 'Zoho-enczapikey kz'); assert.deepEqual(z.b, { from: { address: DESDE, name: NOMBRE }, to: [{ email_address: { address: 'a@b.co' } }], subject: c.subject, htmlbody: c.html, textbody: c.text });
  assert.match(a.h.authorization, /^AWS4-HMAC-SHA256 Credential=AK\/\d{8}\/us-east-1\/ses\/aws4_request, SignedHeaders=host;x-amz-date, Signature=[0-9a-f]{64}$/); assert.deepEqual(a.b.Destination, { ToAddresses: ['a@b.co'] }); assert.equal(a.b.Content.Simple.Body.Text.Data, c.text);
  assert.equal(r.h.authorization, 'Bearer kr'); assert.ok(r.h['idempotency-key']);
});
test('la firma de Amazon da lo mismo que el ejemplo publicado por Amazon', () => {
  const f = firmar({ id: 'AKIDEXAMPLE', secreto: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'us-east-1', servicio: 'service', url: 'https://example.amazonaws.com/', metodo: 'GET', ahora: new Date('2015-08-30T12:36:00Z') });
  assert.match(f.authorization, /Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/);
});
test('un servicio mal escrito no arranca', () => { for (const l of [[], [{ tipo: 'otro', clave: 'x', dia: 1 }], [{ tipo: 'brevo', dia: 1 }], [{ tipo: 'brevo', clave: 'x' }], [{ tipo: 'amazon', clave: 'sin', dia: 1 }], [{ tipo: 'brevo', clave: 'x', dia: 1 }, { tipo: 'brevo', clave: 'y', dia: 1 }]]) assert.throws(() => servicios(l)); });
const conCupos = async (enviar, x = {}, tope = null) => { let t = new Date('2027-03-10T12:00:00-05:00'); const m = await base({ llaves: llavesNuevas(), ahora: () => t, enviar, cupos: LISTA.map(({ via, dia }) => ({ via, dia: tope ?? dia })), limites: { redDia: 99, ...x } }); m.poner = s => { t = new Date(s); }; m.vias = async () => (await m.q('select via from voto.pedido order by id')).map(p => p.via); return m; };
test('cada servicio llega a su tope del día y sigue el próximo; al otro día vuelve a empezar', async () => {
  const { v, enviar } = varios(() => bien), m = await conCupos(enviar); for (let i = 0; i < 8; i++) assert.deepEqual(await m.pedirCodigo(`p${i}@b.co`), { ok: true }, `pedido ${i}`);
  assert.deepEqual(v.map(x => x.s), ['brevo', 'brevo', 'zepto', 'zepto', 'amazon', 'amazon', 'resend', 'resend']); assert.equal((await m.pedirCodigo('uno@mas.co')).error, 'limite'); assert.equal(v.length, 8, 'pasado el total no sale ninguno');
  m.poner('2027-03-10T19:01:00-05:00'); assert.ok((await m.pedirCodigo('uno@mas.co')).ok); assert.equal(v.at(-1).s, 'brevo');
});
test('si uno falla sale por el siguiente, y el que falló descansa; si solo queda ese, se prueba igual', async () => {
  let t = 1e6, malos = ['brevo']; const { v, enviar } = varios(s => malos.includes(s) ? mal(400, 'not_enough_credits') : bien, { reloj: () => t }), m = await conCupos(enviar, {}, 9);
  assert.ok((await m.pedirCodigo('a@b.co')).ok); assert.deepEqual(v.map(x => x.s), ['brevo', 'zepto']); assert.equal(v[0].b.subject, v[1].b.subject, 'el mismo código'); assert.deepEqual(await m.vias(), [['brevo', 'zepto']]);
  assert.ok((await m.pedirCodigo('b@b.co')).ok); assert.deepEqual(v.slice(2).map(x => x.s), ['zepto']); malos = []; t += 3e5; assert.ok((await m.pedirCodigo('c@b.co')).ok); assert.equal(v.at(-1).s, 'brevo');
  malos = ['brevo', 'zepto', 'amazon', 'resend']; const n = v.length; assert.deepEqual(await m.pedirCodigo('d@b.co'), { error: 'envio' }); assert.equal(v.length - n, 2, 'dos como mucho: nadie espera de más'); await m.pedirCodigo('e@b.co'); malos = []; assert.ok((await m.pedirCodigo('f@b.co')).ok, 'con todos descansando se prueba igual');
});
test('lo que ya salió hoy por Resend cuenta para Resend, aunque todavía no hubiera varios servicios', async () => {
  const { enviar } = varios(() => bien), m = await conCupos(enviar); await m.q(`insert into voto.pedido(correo_norm,hora,sale) select 'x'||n||'@b.co','2027-03-10T11:00:00-05:00',n<3 from generate_series(1,4) n`);
  const elige = async dia => (await m.q(`select voto.elegir_via(0,$1::text::jsonb,'{}','2027-03-10T12:00:00-05:00') x`, [JSON.stringify([{ via: 'resend', dia }, { via: 'brevo', dia: 9 }])]))[0].x;
  assert.equal(await elige(2), 'brevo', 'los dos que salieron ya llenan a Resend; los que no salen no cuentan'); assert.equal(await elige(3), 'resend');
});
test('una dirección que rechazan no pone a descansar al servicio; una respuesta que no llega cuenta igual', async () => {
  let como = () => mal(400, 'invalid_parameter'); const { v, enviar } = varios(s => como(s)), m = await conCupos(enviar, {}, 9); assert.equal((await m.pedirCodigo('a@b.co')).error, 'envio'); como = () => bien; assert.ok((await m.pedirCodigo('b@b.co')).ok); assert.equal(v.at(-1).s, 'brevo');
  como = s => { if (s === 'brevo') throw new DOMException('x', 'TimeoutError'); return bien; }; assert.ok((await m.pedirCodigo('c@b.co')).ok); assert.deepEqual((await m.vias()).at(-1), ['brevo', 'zepto']);
});
test('si la base falla al elegir servicio, no queda un código que nunca salió', async () => {
  const { v, enviar } = varios(() => bien), m = await conCupos(enviar); await m.q('alter function voto.elegir_via(bigint,jsonb,text[],timestamptz) rename to otra'); assert.deepEqual(await m.pedirCodigo('a@b.co'), { error: 'envio' }); assert.equal(v.length, 0); assert.deepEqual(await m.q('select 1 from voto.codigo'), []);
});
test('dos servicios caídos no pasan de lo que espera la página', async () => {
  const { enviar } = varios(async () => { await new Promise(r => setTimeout(r, 150)); return mal(500); }, { pausa: 700, plazo: 200 }), t = Date.now(); assert.equal(await enviar('a@b.co', '012345', async sin => ['brevo', 'zepto'].find(x => !sin.includes(x)) ?? null), false); assert.ok(Date.now() - t < 600, String(Date.now() - t));
});
