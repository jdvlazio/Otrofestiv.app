// Junta las llaves de Apple y Google en un solo valor para el secreto VOTO_WALLET de Supabase. Nunca lo muestra: va directo al portapapeles.
// Uso: node empacar-wallet.mjs
import { execFileSync } from 'node:child_process'; import { clavesApple } from './wallet.mjs'; import { cuenta } from './wallet-google.mjs';
const apple = clavesApple(), google = cuenta(); if (!apple || !google) { console.error(`Faltan las llaves de ${apple ? 'Google' : 'Apple'}`); process.exit(1); }
execFileSync('pbcopy', { input: Buffer.from(JSON.stringify({ apple, google })).toString('base64') }); console.log('Copiado. Pegalo en Supabase, en el secreto VOTO_WALLET.');
