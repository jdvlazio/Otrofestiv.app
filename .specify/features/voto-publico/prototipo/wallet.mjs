// El pase en Apple Wallet: el mismo QR de la página, firmado con el certificado de Otrofestiv (vence el 15 ene 2028).
// La llave vive fuera del repositorio. Sin ella, pasarela() da null y la página sigue igual.
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const DIR = process.env.VOTO_WALLET || path.join(os.homedir(), '.otrofestiv');
const CERT = path.join(DIR, 'wallet-voto.pem'), LLAVE = path.join(DIR, 'wallet-voto.key'), INTERMEDIO = path.join(DIR, 'wwdrg4.pem');
const IMAGENES = ['icon', 'logo', 'strip'].flatMap(n => ['', '@2x', '@3x'].map(e => `${n}${e}.png`));

// Formato «tarjeta de tienda», el de Starbucks y Dunkin': cabecera, banda, un dato y el QR. El tamaño del QR y del pase los fija el iPhone.
export const contenido = ({ pase, qr, correo, festival, fechas }) => ({
  formatVersion: 1, passTypeIdentifier: 'pass.app.otrofestiv.voto', teamIdentifier: 'SA6AP6G8L7', organizationName: 'Otrofestiv', description: 'Tu pase',
  // El identificador interno no se repite en claro: ya va dentro del QR.
  serialNumber: crypto.createHash('sha256').update(pase).digest('hex').slice(0, 32), sharingProhibited: true,
  backgroundColor: 'rgb(11,10,8)', foregroundColor: 'rgb(240,237,232)', labelColor: 'rgb(245,158,11)',
  barcodes: [{ format: 'PKBarcodeFormatQR', message: qr, messageEncoding: 'iso-8859-1' }],
  storeCard: { headerFields: [{ key: 'fechas', value: fechas }], secondaryFields: [{ key: 'festival', label: 'Tu pase', value: festival }],
    backFields: [{ key: 'despues', label: 'Tu pase', value: 'Mostralo en la entrada. Al terminar la función, abrí tu pase en la web para calificar.' }, { key: 'email', label: 'Email', value: correo }] } });

// «15–20 dic», «30 nov–4 dic» o «15 dic», en la hora del festival.
export function rango(desde, hasta, tz) {
  const [a, b] = [desde, hasta].map(d => { const p = Object.fromEntries(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: tz }).formatToParts(new Date(d)).map(x => [x.type, x.value])); return [p.day, p.month.replace('.', '').slice(0, 3)]; });
  return a.join() === b.join() ? a.join(' ') : a[1] === b[1] ? `${a[0]}–${b.join(' ')}` : `${a.join(' ')}–${b.join(' ')}`;
}

// Zip sin comprimir: son pocos archivos chicos.
export function zip(archivos) {
  const partes = [], indice = []; let pos = 0;
  for (const [nombre, d] of Object.entries(archivos)) {
    const n = Buffer.from(nombre), c = Buffer.alloc(26); c.writeUInt16LE(20, 0); c.writeUInt16LE(0x21, 8); c.writeUInt32LE(zlib.crc32(d), 10); c.writeUInt32LE(d.length, 14); c.writeUInt32LE(d.length, 18); c.writeUInt16LE(n.length, 22);
    const i = Buffer.alloc(16); i.writeUInt32LE(pos, 12); const v = Buffer.alloc(2); v.writeUInt16LE(20);
    partes.push(Buffer.from('PK\x03\x04'), c, n, d); indice.push(Buffer.from('PK\x01\x02'), v, c, i.subarray(2), n); pos += 30 + n.length + d.length;
  }
  const ind = Buffer.concat(indice), fin = Buffer.alloc(22), k = Object.keys(archivos).length; fin.write('PK\x05\x06'); fin.writeUInt16LE(k, 8); fin.writeUInt16LE(k, 10); fin.writeUInt32LE(ind.length, 12); fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, ind, fin]);
}

export function pasarela() {
  if (![CERT, LLAVE, INTERMEDIO].every(f => fs.existsSync(f))) return null;
  const fijas = Object.fromEntries(IMAGENES.map(n => [n, fs.readFileSync(new URL(`./wallet/${n}`, import.meta.url))]));
  return datos => {
    const a = { 'pass.json': Buffer.from(JSON.stringify(contenido(datos))), ...fijas };
    a['manifest.json'] = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(a).map(([n, d]) => [n, crypto.createHash('sha1').update(d).digest('hex')]))));
    a.signature = execFileSync('openssl', ['smime', '-sign', '-binary', '-signer', CERT, '-inkey', LLAVE, '-certfile', INTERMEDIO, '-outform', 'DER'], { input: a['manifest.json'], stdio: ['pipe', 'pipe', 'ignore'] });
    return zip(a);
  };
}
