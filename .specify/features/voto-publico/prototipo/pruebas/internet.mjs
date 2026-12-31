// Como quedaría en internet, pero en este computador: páginas compiladas en una dirección, la función (Deno) en otra y un Postgres real.
// No cubre lo que solo existe en Supabase: el pooler, el certificado de la base y la puerta de entrada de las funciones.
import { coordina, yaTengo } from './ayuda.mjs'; import { chromium } from 'playwright'; import http from 'node:http'; import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import assert from 'node:assert/strict';
import { crear, llavesNuevas, sembrar } from '../nucleo.mjs'; import { conexion } from '../db-postgres.mjs'; import { prender } from './motor.mjs';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), raiz = new URL('..', import.meta.url), WEB = 'http://127.0.0.1:8561', API = 'http://127.0.0.1:8562/voto', COORD = crypto.randomBytes(12).toString('hex'), AVISOS = crypto.randomBytes(12).toString('hex');
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const pg = await prender(); let fn, sitio, buzon, b, registro = '';
try {
  // Datos inventados, puestos con el mismo rol que usa la función.
  const base = await pg.nueva(), llaves = llavesNuevas(), sql = pg.como(base, 'voto_servidor', { max: 1 }), jefe = pg.como(base, 'postgres', { max: 1 }); await sembrar(await crear({ db: conexion(sql), llaves }), new Date()); const DESIEMPRE = 'clave-de-siempre', CLAVE = DESIEMPRE; await jefe.unsafe('update voto.festival set clave_hash=null');
  execFileSync('node', ['compilar.mjs', API, WEB, `${T}/sitio`], { cwd: raiz, env: { ...process.env, VOTO_ROBOTS_SITIO: '1x00000000000000000000AA' } });
  // Como GitHub Pages: archivos tal cual, sin cabeceras de protección propias.
  sitio = http.createServer((q, r) => { const a = path.join(`${T}/sitio`, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.existsSync(a) ? r.writeHead(200, { 'content-type': MIME[a.split('.').pop()] ?? 'text/plain' }).end(fs.readFileSync(a)) : r.writeHead(404).end(); }).listen(8561, '127.0.0.1');
  // Resend simulado: ningún correo sale de este computador.
  const cartas = []; let resend = 200; buzon = http.createServer((q, r) => { let t = ''; q.on('data', d => { t += d; }).on('end', () => { cartas.push({ ...JSON.parse(t), clave: q.headers.authorization }); if (q.url === '/no') return r.writeHead(400).end('{"code":"not_enough_credits"}'); r.writeHead(resend, { 'content-type': 'application/json' }).end(JSON.stringify(resend === 200 ? { id: 'x' } : { name: 'daily_quota_exceeded' })); }); }).listen(8563, '127.0.0.1');
  // Tarjetas con llaves inventadas: que Apple reconozca las de verdad se comprueba en wallet.mjs.
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${T}/k.pem`, '-out', `${T}/c.pem`, '-days', '2', '-subj', '/CN=Prueba/O=Otrofestiv'], { stdio: 'ignore' }); const lee = n => fs.readFileSync(`${T}/${n}.pem`, 'utf8');
  const VOTO_WALLET = btoa(JSON.stringify({ apple: { cert: lee('c'), llave: lee('k'), intermedio: lee('c') }, google: { iss: 'prueba@ejemplo.test', llave: lee('k'), emisor: '33880000' } }));
  const env = { VOTO_WALLET, VOTO_API: API, VOTO_RESEND_CLAVE: 're_inventada', VOTO_RESEND_URL: 'http://127.0.0.1:8563', PATH: process.env.PATH, HOME: process.env.HOME, PORT: '8562', VOTO_DB_URL: `postgres://voto_servidor:local@127.0.0.1:${pg.port}/${base}`, VOTO_ORIGEN: WEB, VOTO_LLAVE_QR: btoa(llaves.privada.export({ type: 'pkcs8', format: 'pem' })), VOTO_SECRETO: llaves.secreto, VOTO_CLAVE_AVISOS: AVISOS, VOTO_CLAVE_COORD: DESIEMPRE, VOTO_CLAVE_GENERAL: COORD, VOTO_CONFIG: btoa(JSON.stringify({ VOTO_CLAVE_COORD: 'vieja' })), VOTO_PRUEBA: '1', VOTO_ROBOTS_SECRETA: '1x0000000000000000000000000000000AA', VOTO_LIMITES: '{"red":2}' };
  // En Supabase Buffer no existe si el programa no lo importa (los paquetes sí lo tienen): acá igual, para que un olvido se note antes de publicar.
  const ARRANQUE = `${T}/arranque.mjs`; fs.writeFileSync(ARRANQUE, `const B = globalThis.Buffer, NUESTRO = ${JSON.stringify(raiz.href)};
Object.defineProperty(globalThis, 'Buffer', { configurable: true, get() { if ((new Error().stack.split('\\n')[2] ?? '').includes(NUESTRO)) throw new ReferenceError('Buffer is not defined'); return B; } });
await import(${JSON.stringify(new URL('funcion/index.ts', raiz).href)});`);
  const deno = e => spawn('deno', ['run', '--no-check', '--allow-env', '--allow-net', '--allow-read', '--allow-sys', ARRANQUE], { cwd: raiz, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
  // Con cualquier otro usuario de la base, no arranca.
  const mala = deno({ ...env, VOTO_DB_URL: env.VOTO_DB_URL.replace('voto_servidor', 'postgres') }); let dijo = ''; mala.stderr.on('data', d => { dijo += d; }); assert.notEqual(await new Promise(r => mala.on('exit', r)), 0); assert.match(dijo, /tiene que entrar como voto_servidor/);
  // Con una clave antirobots de prueba y una base que no es de este computador, tampoco.
  const floja = deno({ ...env, VOTO_DB_URL: env.VOTO_DB_URL.replace('127.0.0.1', 'base.test') }); let dice = ''; floja.stderr.on('data', d => { dice += d; }); assert.notEqual(await new Promise(r => floja.on('exit', r)), 0); assert.match(dice, /es una clave de prueba/);
  fn = deno(env); await new Promise((r, x) => { for (const s of [fn.stdout, fn.stderr]) s.on('data', d => { registro += d; if (/Listening/.test(registro)) r(); }); fn.on('exit', () => x(new Error(registro))); });

  // Puertas cerradas.
  const llamar = (ruta, c = {}, o = {}) => fetch(`${API}/${ruta}`, { method: 'POST', body: JSON.stringify(c), headers: { origin: WEB }, ...o }), json = async (...a) => (await llamar(...a)).json();
  const ajeno = await llamar('coord/ver', { clave: CLAVE }, { headers: { origin: 'https://otra.test' } }); assert.equal(ajeno.status, 403); assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
  assert.equal((await llamar('pase')).headers.get('access-control-allow-origin'), WEB);
  assert.deepEqual(await json('coord/ver', { clave: 'no' }), { error: 'clave' }); assert.deepEqual(await json('coord/ver'), { error: 'clave' });
  // La clave de siempre abre su festival; la que quedó en VOTO_CONFIG, nada. Y la general no coordina.
  assert.deepEqual(await json('general/ver', { clave: 'vieja' }), { error: 'clave' }); assert.equal((await json('general/ver', { clave: COORD })).festivales.length, 1);
  assert.deepEqual(await json('coord/ver', { clave: COORD }), { error: 'clave' }); assert.deepEqual(await json('general/ver', { clave: CLAVE }), { error: 'clave' });
  assert.deepEqual((await json('coord/ver', { clave: CLAVE })).festival, { id: 'prueba', nombre: 'Festival de prueba' });
  // Un festival nuevo, desde internet, con su propio enlace; ahí no se ven emails.
  const nuevo = await json('general/crear', { clave: COORD, festival: { id: 'otro', nombre: 'Otro festival', obras: [{ id: 'o1', titulo: 'Obra C', direccion: 'D' }], funciones: [{ id: 'f1', obra: 'o1', sala: 'S', inicio: new Date().toISOString(), duracion: 90 }] } });
  assert.ok(nuevo.enlace?.startsWith(`${WEB}/coordinador.html#`), JSON.stringify(nuevo) + registro); const OTRA = nuevo.enlace.split('#')[1], suyo2 = await json('coord/ver', { clave: OTRA });
  assert.deepEqual([suyo2.festival.id, suyo2.prueba, suyo2.funciones.map(x => x.id)], ['otro', false, ['otro-f1']]);
  assert.deepEqual(await json('coord/resolver', { clave: OTRA, pase: 'x', funcion: 'f1', acepta: true }), { error: 'no hay nada por revisar' });
  for (const r of ['reiniciar', 'relleno', 'reloj', 'constructor']) assert.deepEqual(await json(`coord/${r}`, { clave: CLAVE }), { error: 'clave' }, r);
  for (const r of ['wallet', 'google']) assert.deepEqual(await json(r), { error: 'sesion' }, r); assert.equal((await fetch(`${API}/pase.pkpass?v=x`)).status, 404);
  for (const r of ['constructor', '']) assert.deepEqual(await json(r), { error: 'ruta' }, r);
  assert.deepEqual(await json('avisar', { clave: CLAVE }), { error: 'clave' }); assert.deepEqual(await json('avisar', { clave: AVISOS }), { avisos: 0 });
  assert.equal((await llamar('pase', {}, { method: 'GET', body: undefined })).status, 405); assert.equal((await llamar('pase', {}, { body: '{' })).status, 400); assert.equal((await llamar('pase', {}, { body: `"${'x'.repeat(200001)}"` })).status, 413); assert.equal((await llamar('pase', {}, { method: 'OPTIONS', body: undefined })).status, 204);

  // Sin la prueba antirobots no sale ningún código.
  assert.deepEqual(await json('codigo', { correo: 't1@ejemplo.test' }), { error: 'robot' });
  // El tope por red usa la dirección de Cloudflare; la que inventa el visitante no cuenta.
  const desde = (correo, ip, otra) => json('codigo', { correo, ip: otra, robots: 'XXXX.DUMMY.TOKEN.XXXX' }, { headers: { origin: WEB, 'cf-connecting-ip': ip, 'x-forwarded-for': otra } });
  assert.ok((await desde('t1@ejemplo.test', '190.1.1.1', '5.5.5.1')).ok); assert.ok((await desde('t2@ejemplo.test', '190.1.1.1', '5.5.5.2')).ok);
  assert.equal((await desde('t3@ejemplo.test', '190.1.1.1', '5.5.5.3')).error, 'limite'); assert.ok((await desde('t3@ejemplo.test', '190.1.1.2', '5.5.5.3')).ok);

  // Las tres páginas en el navegador, con la protección que llevan adentro.
  b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const errores = [];
  const movil = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-CO', permissions: ['camera'] }), p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); p.on('console', m => m.type() === 'error' && errores.push(m.text())); return p; };
  const alDia = p => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const a = await movil(), c = await movil(), l = await movil(); await c.goto(`${WEB}/coordinador.html#${CLAVE}`); await a.goto(`${WEB}/`); await yaTengo(a);
  await a.getByLabel('Tu email').fill('prueba@ejemplo.test'); await a.getByRole('button', { name: 'Enviar código' }).click(); await a.getByLabel('Código').waitFor();
  const k = coordina(c); await k.ir('Público'); const cod = (await c.getByText(/prueba@ejemplo\.test/).filter({ hasText: /\d{6}/ }).first().textContent({ timeout: 15000 })).match(/\b\d{6}\b/)[0]; await a.getByLabel('Código').fill(cod); await a.getByRole('button', { name: 'Entrar' }).click(); await a.locator('.qr svg').waitFor();
  for (const t of ['Abrir votación', 'Sumar 12 de prueba', 'Borrar y empezar de nuevo']) assert.equal(await c.getByRole('button', { name: t }).count(), 0, t);
  await k.invitar('Ana');
  const { enlace } = await json('coord/invitar', { clave: CLAVE, nombre: 'Beto', funciones: ['f1', 'f2', 'f3'] }); assert.ok(enlace.startsWith(`${WEB}/lector.html#`));
  await l.goto(enlace); await l.getByRole('button', { name: 'Escanear' }).first().click(); await l.locator('.camara').waitFor();
  // La cámara ya se prueba en recorrido.mjs; acá el escaneo llega por la misma puerta que usa el lector.
  const qr = JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr, subida = await json('escaneos', { token: enlace.split('#')[1], lista: [{ qr, funcion: 'f1', hora: Date.now() }] }); assert.equal(subida.resultados[0].estado, 'ok');
  await alDia(a); await a.getByText('Entrada registrada', { exact: true }).waitFor();
  // La tarjeta de Apple sale de la función, con el QR de la página, firma válida y un vale que no sirve cambiado. La de Google, por su enlace.
  const ses = await a.evaluate(() => localStorage.getItem('voto.sesion')), va = await json('wallet', { sesion: ses }); assert.ok(va.enlace.startsWith(`${API}/pase.pkpass?v=`) && !va.enlace.includes(ses));
  const tarjeta = await fetch(va.enlace); assert.equal(tarjeta.headers.get('content-type'), 'application/vnd.apple.pkpass', registro); fs.writeFileSync(`${T}/p.zip`, Buffer.from(await tarjeta.arrayBuffer())); execFileSync('unzip', ['-q', `${T}/p.zip`, '-d', `${T}/p`]);
  assert.equal(JSON.parse(fs.readFileSync(`${T}/p/pass.json`)).barcodes[0].message, JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr); assert.equal(fs.readdirSync(`${T}/p`).length, 12);
  execFileSync('openssl', ['smime', '-verify', '-noverify', '-binary', '-inform', 'DER', '-in', `${T}/p/signature`, '-content', `${T}/p/manifest.json`], { stdio: 'ignore' });
  const malo = va.enlace.slice(0, -6) + (va.enlace.endsWith('AAAAAA') ? 'BBBBBB' : 'AAAAAA'); assert.equal((await fetch(malo)).status, 404);
  assert.match((await json('google', { sesion: ses })).enlace, /^https:\/\/pay\.google\.com\/gp\/v\/save\/[\w-]+\.[\w-]+\.[\w-]+$/); assert.ok(!registro.includes('pkpass'));
  for (const [ua, nombre] of [['iPhone', 'Agregar a Apple Wallet'], ['Android', 'Agregar a la Billetera de Google']]) { const c2 = await b.newContext({ userAgent: `Mozilla/5.0 (${ua})`, viewport: { width: 390, height: 844 } }), p2 = await c2.newPage(); await p2.goto(WEB); await p2.evaluate(x => localStorage.setItem('voto.sesion', x), ses); await p2.reload(); await p2.getByRole('button', { name: nombre }).waitFor();
    if (ua === 'iPhone') { const [d] = await Promise.all([p2.waitForEvent('download'), p2.getByRole('button', { name: nombre }).click()]); assert.equal(d.suggestedFilename(), 'otrofestiv.pkpass'); } await c2.close(); }
  // La función no tiene reloj de prueba: se corre la obra dos horas y media atrás, como si ya hubiera terminado.
  await jefe.unsafe(`update voto.funcion set inicio=inicio-interval '150 min' where id not like 'otro-%'; update voto.escaneo set hora=hora-interval '150 min'; update voto.pase set creado=creado-interval '1 day'`);
  // Cerca de la medianoche el plazo (mediodía siguiente) sigue abierto, porque la obra empezó hace menos de tres horas.
  assert.deepEqual(await json('avisar', { clave: AVISOS }), { avisos: 0 }); assert.deepEqual((await json('coord/ver', { clave: CLAVE })).mensajes.filter(x => /votar\.html/.test(x.enlace) || x.tipo !== 'codigo'), [], 'el único correo es el código');
  await alDia(a); await a.getByRole('button', { name: 'Votar', exact: true }).click(); await a.getByRole('slider', { name: 'Tu voto' }).fill('4'); await a.getByRole('button', { name: 'Guardar', exact: true }).click(); await a.getByRole('img', { name: 'Tu voto: 4 de 5' }).waitFor();
  assert.deepEqual((await sql.unsafe('select puntaje,funcion from voto.voto')).map(x => ({ ...x })), [{ puntaje: 4, funcion: 'f1' }]);
  // Los emails inventados no salen. Uno que podría ser real sí, una vez, y su código no queda en la base; con él se entra.
  assert.equal(cartas.length, 0); const e = await movil(); await e.goto(`${WEB}/`); await yaTengo(e); const pide = async () => { await e.getByLabel('Tu email').fill('ana@voto.co'); await e.getByRole('button', { name: 'Enviar código' }).click(); };
  // Resend lo rechaza: avisa, y se puede reintentar enseguida.
  resend = 429; await pide(); await e.getByText('No se pudo. Intentá de nuevo.').waitFor(); assert.equal(cartas.length, 1);
  resend = 200; await pide(); await e.getByLabel('Código').waitFor(); assert.equal(cartas.length, 2); assert.deepEqual(cartas[1].to, ['ana@voto.co']); assert.equal(cartas[1].clave, 'Bearer re_inventada');
  const suyo = cartas[1].subject.match(/^\d{6}/)[0]; assert.deepEqual((await sql.unsafe(`select distinct texto from voto.mensaje where correo='ana@voto.co'`)).map(x => x.texto), ['Código por correo']);
  // Con varios servicios: el primero no puede, y el código sale por el segundo. Otra función, con la misma base.
  const dos = deno({ ...env, PORT: '8564', VOTO_BREVO_CLAVE: 'kb', VOTO_CORREOS: JSON.stringify([{ tipo: 'brevo', dia: 50, url: 'http://127.0.0.1:8563/no' }, { tipo: 'amazon', clave: 'AK:sk', dia: 50, url: 'http://127.0.0.1:8563/v2' }]) });
  try { await new Promise((r, x) => { let s2 = ''; for (const s of [dos.stdout, dos.stderr]) s.on('data', d => { s2 += d; if (/Listening/.test(s2)) r(); }); dos.on('exit', () => x(new Error(s2))); }); const n = cartas.length;
    const r = await (await fetch('http://127.0.0.1:8564/voto/codigo', { method: 'POST', headers: { origin: WEB }, body: JSON.stringify({ correo: 'eva@voto.co', robots: 'x' }) })).json(); assert.ok(r.ok, JSON.stringify(r)); assert.ok(!('pedido' in r));
    assert.equal(cartas.length, n + 2); assert.equal(cartas[n].sender.email, 'codigo@send.otrofestiv.app'); assert.match(cartas[n + 1].clave, /^AWS4-HMAC-SHA256/); assert.deepEqual(cartas[n + 1].Destination.ToAddresses, ['eva@voto.co']); cartas.length = n;
    assert.equal((await sql.unsafe(`select via from voto.pedido where correo_norm='eva@voto.co'`))[0].via.join(), 'brevo,amazon'); } finally { dos.kill(); }
  await e.getByLabel('Código').fill(suyo); await e.getByRole('button', { name: 'Entrar' }).click(); await e.locator('.qr svg').waitFor(); assert.ok(!registro.includes('ana@voto.co') && !registro.includes(suyo) && !registro.includes('re_inventada')); assert.match(registro, /Correo sin enviar por resend: 429 daily_quota_exceeded/);
  // Sin internet vuelve a abrir con lo guardado.
  await a.goto(`${WEB}/`); await a.locator('.qr svg').waitFor(); await a.waitForFunction(() => navigator.serviceWorker.controller); assert.deepEqual(errores, []);
  await a.context().setOffline(true); await a.reload(); await a.locator('.qr svg').waitFor();
  assert.ok(!registro.includes('prueba@ejemplo.test') && !registro.includes(COORD) && !registro.includes(CLAVE) && !registro.includes(OTRA), 'el registro no lleva emails ni claves');
  console.log('INTERNET OK');
} finally { await b?.close(); if (fn) { fn.removeAllListeners('exit'); fn.kill(); } sitio?.closeAllConnections(); sitio?.close(); buzon?.close(); await pg.apagar(); fs.rmSync(T, { recursive: true, force: true }); }
