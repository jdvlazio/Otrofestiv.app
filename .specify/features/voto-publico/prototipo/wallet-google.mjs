// El QR en Google Wallet: el mismo diseño y el mismo QR que en Apple, en un enlace firmado que abre Google.
// Hacen falta dos archivos fuera del repositorio: la llave de la cuenta de servicio y el número de emisor. Sin ellos, pasarelaGoogle() da null y la página sigue igual.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { clase, firmar, tarjetaGoogle } from './billetera.mjs';

const DIR = process.env.VOTO_WALLET || path.join(os.homedir(), '.otrofestiv'), LLAVE = path.join(DIR, 'wallet-google.json'), EMISOR = path.join(DIR, 'wallet-google-emisor.txt');
export function cuenta() {
  if (![LLAVE, EMISOR].every(f => fs.existsSync(f))) return null;
  const { client_email: iss, private_key: llave } = JSON.parse(fs.readFileSync(LLAVE)), emisor = fs.readFileSync(EMISOR, 'utf8').trim();
  if (!/^\d+$/.test(emisor)) throw new Error('El número de emisor de Google Wallet lleva solo cifras');
  return { iss, llave, emisor };
}
export function pasarelaGoogle(origen) { const c = cuenta(); return c && tarjetaGoogle(c, origen); }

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
