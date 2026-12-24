// La clave que firma todos los QR. Sin ella dejan de servir todos, también los guardados en una billetera: vive en Supabase (VOTO_LLAVE_QR) y tiene copia.
// Uso: node llave-qr.mjs            Dice la huella de la copia guardada, para compararla con voto.llave. Nunca muestra la clave.
//      node llave-qr.mjs nueva      La crea una sola vez: si ya hay una, no la toca.
//      node llave-qr.mjs copiar     La deja lista para pegar.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
const archivo = process.env.VOTO_LLAVE_ARCHIVO ?? path.join(os.homedir(), '.otrofestiv/voto-llave-qr.txt'), que = process.argv[2];
if (que === 'nueva') fs.writeFileSync(archivo, Buffer.from(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64'), { mode: 0o600, flag: 'wx' });
const llave = fs.readFileSync(archivo, 'utf8').trim(), publica = crypto.createPublicKey(Buffer.from(llave, 'base64').toString());
if (que === 'copiar') execFileSync('pbcopy', { input: llave });
console.log(`huella ${crypto.createHash('sha256').update(publica.export({ format: 'der', type: 'spki' })).digest('hex')}`);
