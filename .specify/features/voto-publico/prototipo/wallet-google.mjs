// El pase en Google Wallet: el mismo diseño y el mismo QR que en Apple, en un enlace firmado que abre Google.
// Hacen falta dos archivos fuera del repositorio: la llave de la cuenta de servicio y el número de emisor. Sin ellos, pasarelaGoogle() da null y la página sigue igual.
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';

const DIR = process.env.VOTO_WALLET || path.join(os.homedir(), '.otrofestiv'), LLAVE = path.join(DIR, 'wallet-google.json'), EMISOR = path.join(DIR, 'wallet-google-emisor.txt');
const texto = value => ({ defaultValue: { language: 'es-419', value } }), b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const campo = id => ({ firstValue: { fields: [{ fieldPath: `object.textModulesData['${id}']` }] } });

// Lo que es igual para todos va en la plantilla, que se crea una sola vez (node wallet-google.mjs): el enlace entero no debería pasar de 1800 caracteres.
export const clase = emisor => ({ id: `${emisor}.voto`, classTemplateInfo: { cardTemplateOverride: { cardRowTemplateInfos: [{ oneItem: { item: campo('fechas') } }] } },
  textModulesData: [{ id: 'despues', header: 'Tu pase', body: 'Mostralo en la entrada. Al terminar la función, abrí tu pase en la web para calificar.' }] });
// El email no va: estos datos viajan dentro de la dirección del enlace.
export const objeto = (emisor, { pase, qr, festival, fechas }) => ({
  id: `${emisor}.${crypto.createHash('sha256').update(pase).digest('hex').slice(0, 32)}`, classId: `${emisor}.voto`, genericType: 'GENERIC_ENTRY_TICKET', state: 'ACTIVE',
  hexBackgroundColor: '#0B0A08', logo: { sourceUri: { uri: 'https://otrofestiv.app/icon-512.png' }, contentDescription: texto('Otrofestiv') },
  cardTitle: texto('Otrofestiv'), subheader: texto('Tu pase'), header: texto(festival), barcode: { type: 'QR_CODE', value: qr },
  textModulesData: [{ id: 'fechas', body: fechas }] });

const firmar = (datos, llave) => { const c = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(datos)}`; return `${c}.${crypto.sign('RSA-SHA256', Buffer.from(c), llave).toString('base64url')}`; };
function cuenta() {
  if (![LLAVE, EMISOR].every(f => fs.existsSync(f))) return null;
  const { client_email: iss, private_key: llave } = JSON.parse(fs.readFileSync(LLAVE)), emisor = fs.readFileSync(EMISOR, 'utf8').trim();
  if (!/^\d+$/.test(emisor)) throw new Error('El número de emisor de Google Wallet lleva solo cifras');
  return { iss, llave, emisor };
}
export function pasarelaGoogle(origen) {
  const c = cuenta();
  return c && (datos => `https://pay.google.com/gp/v/save/${firmar({ iss: c.iss, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), origins: [origen], payload: { genericObjects: [objeto(c.emisor, datos)] } }, c.llave)}`);
}

// Crea o actualiza la plantilla en la cuenta de Google.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const c = cuenta(); if (!c) throw new Error(`Faltan ${LLAVE} y ${EMISOR}`);
  const pedir = async (u, o) => { const r = await fetch(u, o); return { estado: r.status, cuerpo: await r.json() }; }, ahora = Math.floor(Date.now() / 1000), aud = 'https://oauth2.googleapis.com/token';
  const { cuerpo: { access_token: t, error_description } } = await pedir(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: firmar({ iss: c.iss, aud, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', iat: ahora, exp: ahora + 600 }, c.llave) }) });
  if (!t) throw new Error(error_description || 'Google no aceptó la llave');
  const base = 'https://walletobjects.googleapis.com/walletobjects/v1/genericClass', headers = { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body = JSON.stringify(clase(c.emisor));
  let r = await pedir(base, { method: 'POST', headers, body }); if (r.estado === 409) r = await pedir(`${base}/${c.emisor}.voto`, { method: 'PUT', headers, body });
  if (r.estado !== 200) throw new Error(r.cuerpo.error?.message || `Google respondió ${r.estado}`); console.log('Plantilla lista');
}
