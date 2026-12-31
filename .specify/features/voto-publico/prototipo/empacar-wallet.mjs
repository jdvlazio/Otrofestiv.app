// Junta las llaves de la tarjeta en un solo valor para el secreto VOTO_WALLET de Supabase. Nunca lo muestra: va directo al portapapeles.
// Uso: node empacar-wallet.mjs            solo Apple
//      node empacar-wallet.mjs --google   también Google, recién cuando Google dé el acceso de publicación
//      --revisar                          comprueba todo sin copiar nada
import { execFileSync } from 'node:child_process'; import crypto from 'node:crypto'; import { clavesApple, imagenes } from './wallet.mjs'; import { tarjetaApple } from './billetera.mjs'; import { cuenta } from './wallet-google.mjs';
const conGoogle = process.argv.includes('--google'), salir = m => { console.error(m); process.exit(1); };
const apple = clavesApple(), google = conGoogle ? cuenta() : null;
if (!apple) salir('Faltan las llaves de Apple'); if (conGoogle && !google) salir('Faltan las llaves de Google');
// Antes de copiar: el certificado está vigente, la llave es la suya y con lo empacado se firma una tarjeta.
const c = new crypto.X509Certificate(apple.cert); if (new Date(c.validTo) < new Date()) salir('El certificado de Apple venció');
if (!c.checkPrivateKey(crypto.createPrivateKey(apple.llave))) salir('La llave no es la de ese certificado');
const valor = Buffer.from(JSON.stringify(google ? { apple, google } : { apple })).toString('base64');
if (tarjetaApple(JSON.parse(atob(valor)).apple, imagenes())({ pase: 'x', qr: 'x', correo: 'persona@ejemplo.test' }).length < 10000) salir('La tarjeta de prueba salió vacía');
const que = google ? 'Apple y Google' : 'solo Apple';
if (process.argv.includes('--revisar')) console.log(`Todo bien (${que}). No se copió nada.`);
else { execFileSync('pbcopy', { input: valor }); console.log(`Copiado (${que}). Pegalo en Supabase, en el secreto VOTO_WALLET.`); }
