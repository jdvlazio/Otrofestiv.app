// Servidor privado del prototipo: corre en este computador y solo lo ve la misma red wifi.
// HTTPS con certificado propio porque el iPhone no da la cámara por http.
import dgram from 'node:dgram';
import https from 'node:https';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { crear, llavesNuevas, sembrar } from './nucleo.mjs';
import { pasarela, rango } from './wallet.mjs'; import { pasarelaGoogle } from './wallet-google.mjs';

const aca = r => new URL(r, import.meta.url);
const LOCAL = new URL(process.env.VOTO_DATOS ? `file://${process.env.VOTO_DATOS}/` : './.local/', import.meta.url);
const de = n => new URL(n, LOCAL), PUERTO = +(process.env.PORT || 8443);
fs.mkdirSync(LOCAL, { recursive: true, mode: 0o700 });
// La red con salida a internet (no la primera de la lista: puede ser un cable o un puente). Conectar un UDP no envía nada.
const ipDeSalida = () => new Promise(r => {
  const u = dgram.createSocket('udp4');
  u.on('error', () => { u.close(); r('127.0.0.1'); });
  u.connect(9, '192.0.2.1', () => { const { address } = u.address(); u.close(); r(address); });
});
const ip = process.env.VOTO_IP || await ipDeSalida();
const URL_BASE = `https://${ip}:${PUERTO}`;

// Reloj, relleno, emails a la vista y borrar todo: solo existen si se pide el modo prueba al arrancar.
const PRUEBA = process.env.VOTO_PRUEBA === '1';

const guardar = (n, t) => fs.writeFileSync(de(n), t, { mode: 0o600 });
if (!fs.existsSync(de('llaves.json'))) {
  const l = llavesNuevas();
  guardar('llaves.json', JSON.stringify({ privada: l.privada.export({ type: 'pkcs8', format: 'pem' }), secreto: l.secreto, coord: crypto.randomBytes(18).toString('base64url') }));
}
const g = JSON.parse(fs.readFileSync(de('llaves.json')));
const privada = crypto.createPrivateKey(g.privada), llaves = { privada, publica: crypto.createPublicKey(privada), secreto: g.secreto };
if (!fs.existsSync(de(`cert-${ip}.pem`))) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '90', '-subj', '/CN=Voto prueba',
  '-addext', `subjectAltName=IP:${ip},IP:127.0.0.1,DNS:localhost`, '-addext', 'extendedKeyUsage=serverAuth',
  '-keyout', de(`llave-${ip}.pem`).pathname, '-out', de(`cert-${ip}.pem`).pathname], { stdio: 'ignore' });
fs.chmodSync(de(`llave-${ip}.pem`), 0o600);

let desfase = PRUEBA && fs.existsSync(de('reloj')) ? +fs.readFileSync(de('reloj'), 'utf8') : 0;
const reloj = ms => { desfase = ms; guardar('reloj', String(ms)); };
const api = await crear({ dir: de('db').pathname, llaves, ahora: () => new Date(Date.now() + desfase), url: URL_BASE });
if (!(await api.q('select 1 from voto.festival')).length) await sembrar(api, api.ahora());

async function reiniciar() {
  await api.db.exec('truncate voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.sesion,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria');
  reloj(0); await sembrar(api, api.ahora()); return { ok: true };
}
// Público ficticio, solo para que el acta tenga con qué probarse. Entra por fuera de las reglas a propósito.
async function relleno(f) {
  const x = await api.uno('select * from voto.funcion where id=$1', [f]);
  const v = await api.uno('select voluntario id from voto.asignacion where funcion=$1 limit 1', [f]);
  if (!x || !v) return { error: 'primero invita a un voluntario' };
  for (let i = 0; i < 12; i++) {
    const c = `${f}-${i}@relleno.test`;
    await api.q(`insert into voto.pase values($1,$2,$2,$3) on conflict do nothing`, [`r-${f}-${i}`, c, new Date(+x.inicio - 36e5)]);
    await api.q(`insert into voto.escaneo values($1,$2,$3,$4,$5,'ok',null,null) on conflict do nothing`, [`r-${f}-${i}`, f, v.id, x.inicio, api.ahora()]);
    await api.q(`insert into voto.voto values($1,$2,$3,$4,$5) on conflict do nothing`, [`r-${f}-${i}`, x.obra, f, 2 + crypto.randomInt(4), api.ahora()]);
  }
  return { ok: true };
}
const sesion = async (b, f) => { const p = await api.deSesion(b.sesion); return p ? f(p) : { error: 'sesion' }; };
// Apple Wallet: la página pide un enlace que vence en dos minutos y el iPhone lo abre. La sesión nunca va en la dirección.
const armar = pasarela(), armarGoogle = pasarelaGoogle(URL_BASE), vales = new Map();
const valeWallet = p => {
  if (!armar) return { error: 'wallet' };
  for (const [k, v] of vales) if (v.vence < Date.now()) vales.delete(k);
  const t = crypto.randomBytes(18).toString('base64url'); vales.set(t, { pase: p, vence: Date.now() + 120000 }); return { enlace: `/pase.pkpass?v=${t}` };
};
async function datosWallet(pase) {
  const { correo, qr, festival } = await api.verPase(pase), f = await api.uno('select min(f.inicio) a,max(f.inicio) b,(select tz from voto.festival) tz from voto.funcion f where not cancelada');
  return { pase, qr, correo, festival, fechas: rango(f.a, f.b, f.tz) };
}
const paseWallet = async t => { const v = vales.get(t); return armar && v && v.vence > Date.now() ? armar(await datosWallet(v.pase)) : null; };
// Google Wallet: el enlace ya lleva el pase firmado y lo abre Google.
const enlaceGoogle = async p => armarGoogle ? { enlace: armarGoogle(await datosWallet(p)) } : { error: 'wallet' };
const rutas = {
  codigo: b => api.pedirCodigo(b.correo), entrar: b => api.entrar(b.correo, b.codigo),
  pase: b => sesion(b, async p => ({ ...await api.verPase(p), wallet: !!armar, google: !!armarGoogle })), wallet: b => sesion(b, valeWallet), google: b => sesion(b, enlaceGoogle),
  boleta: b => api.verBoleta(b.boleta), votar: b => api.votar(b.boleta, b.puntaje),
  lector: b => api.verLector(b.token), escaneos: b => Array.isArray(b.lista) ? api.subir(b.token, b.lista) : { error: 'lista' },
};
const coord = {
  ver: () => api.coordinador({ prueba: PRUEBA }), acta: () => api.acta(),
  invitar: async b => { const v = await api.invitar(String(b.nombre || 'Voluntario').slice(0, 60), b.funciones); return { enlace: `${URL_BASE}/lector.html#${v.token}` }; },
  baja: async b => { await api.q('update voto.voluntario set activo=false where id=$1', [b.id]); return { ok: true }; },
  conteo: b => api.conteo(b.funcion, b.conteo), reasignar: b => api.reasignar(b.voluntario, b.de, b.a, b.desde, b.hasta), deshacer: b => api.deshacer(b.id),
  resolver: b => api.resolver(b.pase, b.funcion, b.acepta === true),
};
if (PRUEBA) Object.assign(coord, {
  reiniciar, relleno: b => relleno(b.funcion),
  reloj: async b => { const t = new Date(b.hora); if (isNaN(t)) return { error: 'hora' }; reloj(+t - Date.now()); await api.avisar(); return { ok: true }; },
});
const igual = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

const raizRepo = '../../../../', MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml' };
const archivos = { '/jsqr.js': 'node_modules/jsqr/dist/jsQR.js', '/qrcode.js': 'node_modules/qrcode-generator/dist/qrcode.mjs' };
for (const f of fs.readdirSync(aca('./web'))) archivos[`/${f}`] = `web/${f}`;
// Fuentes, módulos y estilo salen de la app misma, en lista cerrada: nunca una copia.
for (const p of [400, 500, 600, 700, 800]) archivos[`/fonts/plus-jakarta-sans-latin-${p}-normal.woff2`] = `${raizRepo}fonts/plus-jakarta-sans-latin-${p}-normal.woff2`;
for (const m of ['view/components', 'config', 'fichas', 'storage/storage', 'domain/time', 'domain/film', 'i18n/i18n', 'state/state']) archivos[`/src/${m}.js`] = `${raizRepo}src/${m}.js`;
const cssApp = () => [...fs.readFileSync(aca(`${raizRepo}index.html`), 'utf8').matchAll(/^<style[^>]*>([\s\S]*?)<\/style>/gm)].slice(0, 2).map(m => m[1]).join('\n');
archivos['/'] = 'web/index.html';
const guardadas = ['/app.css', ...Object.keys(archivos).filter(r => r !== '/sw.js')];
const sw = () => { const h = crypto.createHash('sha256').update(cssApp()); for (const r of guardadas.slice(1)) h.update(r).update(fs.readFileSync(aca(archivos[r])));
  return fs.readFileSync(aca('web/sw.js'), 'utf8').replace('VERSION', h.digest('hex').slice(0, 12)).replace('LISTA = []', `LISTA = ${JSON.stringify(guardadas)}`); };

https.createServer({ key: fs.readFileSync(de(`llave-${ip}.pem`)), cert: fs.readFileSync(de(`cert-${ip}.pem`)) }, async (req, res) => {
  const dar = (c, t, cuerpo) => res.writeHead(c, { 'content-type': t, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'" }).end(cuerpo);
  try {
    const ruta = req.url.split('?')[0];
    if (req.method === 'GET') {
      if (ruta === '/app.css') return dar(200, MIME.css, cssApp());
      if (ruta === '/sw.js') return dar(200, MIME.js, sw());
      if (ruta === '/pase.pkpass') { const p = await paseWallet(new URL(req.url, URL_BASE).searchParams.get('v')); return p ? dar(200, 'application/vnd.apple.pkpass', p) : dar(404, 'text/plain; charset=utf-8', 'El enlace venció. Volvé a tu pase.'); }
      const a = Object.hasOwn(archivos, ruta) && archivos[ruta];
      return a ? dar(200, MIME[a.split('.').pop()] ?? MIME.js, fs.readFileSync(aca(a))) : dar(404, 'text/plain', 'No está');
    }
    let txt = ''; for await (const t of req) { txt += t; if (txt.length > 200000) return dar(413, 'text/plain', 'Demasiado'); }
    const b = JSON.parse(txt || '{}'), [, , uno, dos] = ruta.split('/');
    let r;
    if (uno === 'coord') r = igual(b.clave, g.coord) && Object.hasOwn(coord, dos) ? await coord[dos](b) : { error: 'clave' };
    else r = Object.hasOwn(rutas, uno) ? await rutas[uno](b) : { error: 'ruta' };
    dar(200, 'application/json', JSON.stringify(r));
  } catch (e) { console.error(e.message); if (!res.headersSent) dar(500, 'application/json', '{"error":"servidor"}'); }
}).listen(PUERTO, () => {
  const enlaces = `Coordinador (abrir en este computador): ${URL_BASE}/coordinador.html#${g.coord}\nPúblico: ${URL_BASE}/\n`;
  guardar("enlaces.txt", enlaces); console.log(`Listo. Control+C para apagar.\n\n${enlaces}`);
});
setInterval(() => api.avisar().catch(e => console.error(e.message)), 10000);
