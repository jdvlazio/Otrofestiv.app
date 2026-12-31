// Las tarjetas de Apple y Google, sin archivos ni programas externos: anda igual en el computador y en la función de internet.
import { Buffer } from 'node:buffer'; import crypto from 'node:crypto'; import zlib from 'node:zlib';

export const IMAGENES = ['icon', 'logo', 'strip'].flatMap(n => ['', '@2x', '@3x'].map(e => `${n}${e}.png`));
// Formato «tarjeta de tienda», el de Starbucks y Dunkin': cabecera, banda, un dato y el QR. El tamaño del QR y del pase los fija el iPhone.
export const contenido = ({ pase, qr, correo }) => ({
  formatVersion: 1, passTypeIdentifier: 'pass.app.otrofestiv.voto', teamIdentifier: 'SA6AP6G8L7', organizationName: 'Otrofestiv', description: 'Voto del público',
  // El identificador interno nunca va en claro.
  serialNumber: crypto.createHash('sha256').update(pase).digest('hex').slice(0, 32), sharingProhibited: true,
  backgroundColor: 'rgb(11,10,8)', foregroundColor: 'rgb(240,237,232)', labelColor: 'rgb(245,158,11)',
  barcodes: [{ format: 'PKBarcodeFormatQR', message: qr, messageEncoding: 'iso-8859-1' }],
  storeCard: { secondaryFields: [{ key: 'voto', value: 'Voto del público' }],
    backFields: [{ key: 'despues', label: 'Tu QR', value: 'Mostralo en la entrada. Al terminar la función, votá en la web.' }, { key: 'email', label: 'Email', value: correo }] } });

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

// La firma que pide Apple (CMS, separada del contenido). Es lo que antes hacía openssl.
const der = (t, ...x) => { const c = Buffer.concat(x), n = c.length; return Buffer.concat([Buffer.from(n < 128 ? [t, n] : n < 256 ? [t, 0x81, n] : [t, 0x82, n >> 8, n & 255]), c]); };
const oid = s => { const [a, b, ...r] = s.split('.').map(Number), o = [a * 40 + b]; for (const n of r) { const p = [n & 127]; for (let m = Math.floor(n / 128); m; m = Math.floor(m / 128)) p.unshift(m & 127 | 128); o.push(...p); } return der(6, Buffer.from(o)); };
const sec = (...x) => der(0x30, ...x), NADA = Buffer.from([5, 0]), SHA256 = sec(oid('2.16.840.1.101.3.4.2.1'), NADA), DATOS = oid('1.2.840.113549.1.7.1');
// Un elemento DER: sus bytes enteros y dónde empieza lo de adentro.
const pieza = (b, i) => { let n = b[i + 1], h = 2; if (n & 128) { const k = n & 127; n = 0; for (let j = 0; j < k; j++) n = n * 256 + b[i + 2 + j]; h += k; } return { adentro: i + h, fin: i + h + n, todo: b.subarray(i, i + h + n) }; };
export function firmarApple(datos, { cert, llave, intermedio }, ahora = new Date()) {
  const [c, medio] = [cert, intermedio].map(x => new crypto.X509Certificate(x).raw);
  let p = pieza(c, pieza(c, pieza(c, 0).adentro).adentro); if (c[p.adentro - 2] === 0xa0) p = pieza(c, p.fin); // la versión
  const base = p.todo.byteOffset - c.byteOffset, serie = p.todo, emisor = pieza(c, pieza(c, base + serie.length).fin).todo;
  const atributos = [[oid('1.2.840.113549.1.9.3'), DATOS], [oid('1.2.840.113549.1.9.5'), der(0x17, Buffer.from(`${ahora.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`))],
    [oid('1.2.840.113549.1.9.4'), der(4, crypto.createHash('sha256').update(datos).digest())]].map(([o, v]) => sec(o, der(0x31, v))).sort(Buffer.compare);
  const firma = crypto.sign('RSA-SHA256', der(0x31, ...atributos), llave), uno = Buffer.from([2, 1, 1]);
  const quien = sec(uno, sec(emisor, serie), SHA256, der(0xa0, ...atributos), sec(oid('1.2.840.113549.1.1.1'), NADA), der(4, firma));
  return sec(oid('1.2.840.113549.1.7.2'), der(0xa0, sec(uno, der(0x31, SHA256), sec(DATOS), der(0xa0, c, medio), der(0x31, quien))));
}
export const tarjetaApple = (claves, imagenes) => datos => {
  const a = { 'pass.json': Buffer.from(JSON.stringify(contenido(datos))), ...imagenes };
  a['manifest.json'] = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(a).map(([n, d]) => [n, crypto.createHash('sha1').update(d).digest('hex')]))));
  a.signature = firmarApple(a['manifest.json'], claves); return zip(a);
};

// ---- Google: el mismo diseño y el mismo QR, en un enlace firmado que abre Google.
const texto = value => ({ defaultValue: { language: 'es-419', value } }), b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

// Lo que es igual para todos va en la plantilla, que se crea una sola vez (node wallet-google.mjs): el enlace entero no debería pasar de 1800 caracteres.
export const clase = emisor => ({ id: `${emisor}.voto`, textModulesData: [{ id: 'despues', header: 'Tu QR', body: 'Mostralo en la entrada. Al terminar la función, votá en la web.' }] });
// El email no va: estos datos viajan dentro de la dirección del enlace.
export const objeto = (emisor, { pase, qr }) => ({
  id: `${emisor}.${crypto.createHash('sha256').update(pase).digest('hex').slice(0, 32)}`, classId: `${emisor}.voto`, genericType: 'GENERIC_ENTRY_TICKET', state: 'ACTIVE',
  hexBackgroundColor: '#0B0A08', logo: { sourceUri: { uri: 'https://otrofestiv.app/icon-512.png' }, contentDescription: texto('Otrofestiv') },
  cardTitle: texto('Otrofestiv'), header: texto('Voto del público'), barcode: { type: 'QR_CODE', value: qr, alternateText: '\u00a0' } }); // sin él, Google escribe el código entero bajo el QR

export const firmar = (datos, llave) => { const c = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(datos)}`; return `${c}.${crypto.sign('RSA-SHA256', Buffer.from(c), llave).toString('base64url')}`; };
export const tarjetaGoogle = ({ iss, llave, emisor }, origen) => datos =>
  `https://pay.google.com/gp/v/save/${firmar({ iss, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), origins: [origen], payload: { genericObjects: [objeto(emisor, datos)] } }, llave)}`;

// Las rutas. El iPhone abre una dirección aparte: lleva un vale cifrado que vence en dos minutos, nunca la sesión ni el pase a la vista.
export function billetera({ api, secreto, apple, google, base = '' }) {
  const k = crypto.createHash('sha256').update(`billetera|${secreto}`).digest(), sesion = async (b, f) => { const p = await api.deSesion(b.sesion); return p ? f(p) : { error: 'sesion' }; };
  // La tarjeta se guarda por años: solo con el email confirmado.
  const conEmail = async (p, f) => (await datos(p)).correo ? f() : { error: 'confirmar' };
  const datos = async pase => { const { correo, qr } = await api.verPase(pase); return { pase, qr, correo }; };
  const vale = pase => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv), x = Buffer.concat([c.update(`${Date.now() + 120000}|${pase}`), c.final()]); return Buffer.concat([iv, c.getAuthTag(), x]).toString('base64url'); };
  const abrir = v => { try { const b = Buffer.from(String(v), 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12), { authTagLength: 16 }); d.setAuthTag(b.subarray(12, 28));
    const t = Buffer.concat([d.update(b.subarray(28)), d.final()]).toString(), i = t.indexOf('|'); return +t.slice(0, i) > Date.now() ? t.slice(i + 1) : null; } catch { return null; } };
  return {
    rutas: { pase: b => sesion(b, async p => ({ ...await api.verPase(p, { abiertas: b.abiertas === true }), wallet: !!apple, google: !!google })),
      wallet: b => sesion(b, p => apple ? conEmail(p, () => ({ enlace: `${base}/pase.pkpass?v=${vale(p)}` })) : { error: 'wallet' }), google: b => sesion(b, p => google ? conEmail(p, async () => ({ enlace: await google(await datos(p)) })) : { error: 'wallet' }) },
    archivo: async v => { const p = apple && abrir(v); return p ? apple(await datos(p)) : null; },
  };
}
