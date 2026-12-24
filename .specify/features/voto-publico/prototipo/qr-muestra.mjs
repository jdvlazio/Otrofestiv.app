// Comprueba en internet que los QR sirven, y guarda los de muestra que se adjuntan en las tiendas. Correrlo después de cada publicación del servidor.
// Uso: node qr-muestra.mjs <carpeta para las imágenes>
// Pide los tres del festival de muestra, exige que lleven la firma de la clave que tiene copia, los dibuja y los lee con el lector de la app.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { qrcode } from './librerias/qrcode.mjs'; import { para } from './web/dominio/qr.js'; import { MUESTRA } from './muestra.mjs';
const API = process.env.VOTO_API ?? 'https://isyvfjjnlgyewkpufcjs.supabase.co/functions/v1/voto', CASA = path.join(os.homedir(), '.otrofestiv'), carpeta = process.argv[2];
if (!carpeta) { console.error('Uso: node qr-muestra.mjs <carpeta>'); process.exit(1); }
const m = { exports: {} }; new Function('module', 'exports', fs.readFileSync(new URL('librerias/jsQR.js', import.meta.url), 'utf8'))(m, m.exports); const lee = m.exports.default ?? m.exports;
const publica = crypto.createPublicKey(Buffer.from(fs.readFileSync(path.join(CASA, 'voto-llave-qr.txt'), 'utf8').trim(), 'base64').toString());
const r = await fetch(`${API}/general/muestra`, { method: 'POST', headers: { origin: 'https://voto.otrofestiv.app' }, body: JSON.stringify({ clave: fs.readFileSync(path.join(CASA, 'voto-general.txt'), 'utf8').trim() }) }), x = await r.json();
if (!x.ok || x.qr?.length !== 3) { console.error(`MAL   el servidor no entregó los QR: ${x.error ?? r.status}`); process.exit(1); }
const PUNTO = 12, MARGEN = 5;
function dibujar(texto) {
  const q = qrcode(0, 'M'); q.addData(texto); q.make(); const n = q.getModuleCount(), lado = (n + MARGEN * 2) * PUNTO, gris = Buffer.alloc(lado * lado, 255);
  for (let y = 0; y < lado; y++) for (let k = 0; k < lado; k++) { const f = Math.floor(y / PUNTO) - MARGEN, c = Math.floor(k / PUNTO) - MARGEN; if (f >= 0 && c >= 0 && f < n && c < n && q.isDark(f, c)) gris[y * lado + k] = 0; }
  return { lado, gris };
}
const trozo = (tipo, d) => { const b = Buffer.concat([Buffer.from(tipo), d]), t = Buffer.alloc(4), c = Buffer.alloc(4); t.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([t, b, c]); };
function png({ lado, gris }) {
  const cab = Buffer.alloc(13); cab.writeUInt32BE(lado, 0); cab.writeUInt32BE(lado, 4); cab[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: lado }, (_, y) => Buffer.concat([Buffer.from([0]), gris.subarray(y * lado, (y + 1) * lado)]))))), trozo('IEND', Buffer.alloc(0))]);
}
let mal = 0;
for (const [i, t] of x.qr.entries()) {
  const leido = para(t, MUESTRA), imagen = dibujar(t), rgba = new Uint8ClampedArray(imagen.gris.length * 4); imagen.gris.forEach((v, k) => rgba.set([v, v, v, 255], k * 4));
  const falla = !leido ? 'el lector no lo acepta' : !crypto.verify(null, Buffer.from(leido.base), publica, Buffer.from(leido.firma, 'base64url')) ? 'no lleva la firma de la clave con copia' : lee(rgba, imagen.lado, imagen.lado)?.data !== t ? 'la cámara no lo lee' : null;
  if (falla) mal++; else fs.writeFileSync(path.join(carpeta, `qr-muestra-${i + 1}.png`), png(imagen));
  console.log(falla ? `MAL   QR ${i + 1}: ${falla}` : `bien  QR ${i + 1}`);
}
console.log(mal ? `${mal} mal` : 'QR EN INTERNET OK'); process.exitCode = mal ? 1 : 0;
