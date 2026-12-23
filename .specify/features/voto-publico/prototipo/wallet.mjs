// Apple Wallet en el computador: lee las llaves de ~/.otrofestiv y arma la tarjeta con billetera.mjs. El certificado de Otrofestiv vence el 15 ene 2028.
// Las llaves viven fuera del repositorio. Sin ellas, pasarela() da null y la página sigue igual.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { IMAGENES, tarjetaApple } from './billetera.mjs';

const DIR = process.env.VOTO_WALLET || path.join(os.homedir(), '.otrofestiv'), ARCHIVOS = { cert: 'wallet-voto.pem', llave: 'wallet-voto.key', intermedio: 'wwdrg4.pem' };
export function clavesApple() {
  const r = Object.entries(ARCHIVOS).map(([n, f]) => [n, path.join(DIR, f)]);
  return r.every(([, f]) => fs.existsSync(f)) ? Object.fromEntries(r.map(([n, f]) => [n, fs.readFileSync(f, 'utf8')])) : null;
}
export const imagenes = () => Object.fromEntries(IMAGENES.map(n => [n, fs.readFileSync(new URL(`./wallet/${n}`, import.meta.url))]));
export function pasarela() { const c = clavesApple(); return c && tarjetaApple(c, imagenes()); }
