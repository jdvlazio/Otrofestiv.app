// Servidor privado del prototipo: corre en este computador y solo lo ve la misma red wifi.
// HTTPS con certificado propio porque el iPhone no da la cámara por http.
import dgram from 'node:dgram';
import https from 'node:https';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { llavesNuevas, sembrar } from './nucleo.mjs'; import { abrir } from './db-local.mjs';
import { publicas, coordinacion, generales, atender, TOPE } from './api.mjs'; import { paginas, CSP_ROBOTS } from './paginas.mjs'; import { robots } from './robots.mjs';
import { pasarela } from './wallet.mjs'; import { pasarelaGoogle } from './wallet-google.mjs';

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
if (!g.general) guardar('llaves.json', JSON.stringify(Object.assign(g, { general: crypto.randomBytes(18).toString('base64url') })));
const privada = crypto.createPrivateKey(g.privada), llaves = { privada, publica: crypto.createPublicKey(privada), secreto: g.secreto };
if (!fs.existsSync(de(`cert-${ip}.pem`))) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '90', '-subj', '/CN=Voto prueba',
  '-addext', `subjectAltName=IP:${ip},IP:127.0.0.1,DNS:localhost`, '-addext', 'extendedKeyUsage=serverAuth',
  '-keyout', de(`llave-${ip}.pem`).pathname, '-out', de(`cert-${ip}.pem`).pathname], { stdio: 'ignore' });
fs.chmodSync(de(`llave-${ip}.pem`), 0o600);

let desfase = PRUEBA && fs.existsSync(de('reloj')) ? +fs.readFileSync(de('reloj'), 'utf8') : 0;
const reloj = ms => { desfase = ms; guardar('reloj', String(ms)); };
const api = await abrir({ dir: de('db').pathname, llaves, ahora: () => new Date(Date.now() + desfase), url: URL_BASE });
// La clave del festival de prueba se guarda acá: el enlace del coordinador sigue igual al apagar y prender.
const claveDe = c => { g.coord = c; guardar('llaves.json', JSON.stringify(g)); };
if (!(await api.q('select 1 from voto.festival')).length) claveDe(await sembrar(api, api.ahora()));
await api.q(`update voto.festival set prueba=true where id='prueba'`); // bases locales de antes
if (await api.festivalDe(g.coord) !== 'prueba') claveDe((await api.nuevaClave('prueba')).clave);

const vaciar = () => api.db.exec('truncate voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.pedido,voto.sesion,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria');
async function reiniciar() {
  // La misma clave de antes: la página del coordinador queda abierta.
  const { clave_hash: antes } = await api.uno(`select clave_hash from voto.festival where id='prueba'`);
  await vaciar(); reloj(0); await sembrar(api, api.ahora());
  await api.q(`update voto.festival set clave_hash=$1 where id='prueba'`, [antes]); return { ok: true };
}
// Público ficticio, solo para que el acta tenga con qué probarse. Entra por fuera de las reglas a propósito.
async function relleno(f) {
  const x = await api.uno(`select * from voto.funcion where id=$1 and voto.festival_de(id)='prueba'`, [f]);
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
  const { correo, qr } = await api.verPase(pase);
  return { pase, qr, correo };
}
const paseWallet = async t => { const v = vales.get(t); return armar && v && v.vence > Date.now() ? armar(await datosWallet(v.pase)) : null; };
// Google Wallet: el enlace ya lleva el pase firmado y lo abre Google.
const enlaceGoogle = async p => armarGoogle ? { enlace: armarGoogle(await datosWallet(p)) } : { error: 'wallet' };
// Opcional en el computador: VOTO_ROBOTS_SITIO (clave pública) y VOTO_ROBOTS_SECRETA, siempre las dos.
const { VOTO_ROBOTS_SITIO: robotsSitio, VOTO_ROBOTS_SECRETA: robotsSecreta } = process.env;
if (!robotsSitio !== !robotsSecreta) throw new Error('Faltan VOTO_ROBOTS_SITIO o VOTO_ROBOTS_SECRETA');
const rutas = { ...publicas(api, robots({ clave: robotsSecreta, sitio: ip })), wallet: b => sesion(b, valeWallet), google: b => sesion(b, enlaceGoogle),
  pase: b => sesion(b, async p => ({ ...await api.verPase(p), wallet: !!armar, google: !!armarGoogle })) };
const coord = coordinacion(api, { prueba: PRUEBA, controles: PRUEBA, url: URL_BASE });
// Reloj, relleno y borrar tocan toda la base: solo desde el festival de prueba.
if (PRUEBA) Object.assign(coord, Object.fromEntries(Object.entries({
  reiniciar, relleno: b => relleno(b.funcion),
  reloj: async b => { const t = new Date(b.hora); if (isNaN(t)) return { error: 'hora' }; reloj(+t - Date.now()); await api.avisar(); return { ok: true }; },
}).map(([n, hacer]) => [n, (b, f) => f === 'prueba' ? hacer(b) : { error: 'clave' }])));
const responder = atender({ rutas, coord, general: generales(api, { url: URL_BASE }), clave: g.general, festivalDe: api.festivalDe }), sitio = paginas({ robots: robotsSitio });

https.createServer({ key: fs.readFileSync(de(`llave-${ip}.pem`)), cert: fs.readFileSync(de(`cert-${ip}.pem`)) }, async (req, res) => {
  const dar = (c, t, cuerpo) => res.writeHead(c, { 'content-type': t, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': `default-src 'self'; ${robotsSitio ? CSP_ROBOTS : ''}img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'` }).end(cuerpo);
  try {
    const ruta = req.url.split('?')[0];
    if (req.method === 'GET') {
      if (ruta === '/pase.pkpass') { const p = await paseWallet(new URL(req.url, URL_BASE).searchParams.get('v')); return p ? dar(200, 'application/vnd.apple.pkpass', p) : dar(404, 'text/plain; charset=utf-8', 'El enlace venció. Volvé a tu QR.'); }
      return Object.hasOwn(sitio, ruta) ? dar(200, sitio[ruta].tipo, sitio[ruta].leer()) : dar(404, 'text/plain', 'No está');
    }
    let txt = ''; for await (const t of req) { txt += t; if (txt.length > TOPE) return dar(413, 'text/plain', 'Demasiado'); }
    const b = JSON.parse(txt || '{}'), [, , uno, dos] = ruta.split('/');
    const r = await responder(uno, dos, b, req.socket.remoteAddress);
    dar(200, 'application/json', JSON.stringify(r));
  } catch (e) { console.error(e.message); if (!res.headersSent) dar(500, 'application/json', '{"error":"servidor"}'); }
}).listen(PUERTO, () => {
  const enlaces = `Coordinador (abrir en este computador): ${URL_BASE}/coordinador.html#${g.coord}\nPúblico: ${URL_BASE}/\n`;
  guardar("enlaces.txt", enlaces); console.log(`Listo. Control+C para apagar.\n\n${enlaces}`);
});
setInterval(() => api.avisar().catch(e => console.error(e.message)), 10000);
