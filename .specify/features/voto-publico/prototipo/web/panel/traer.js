// Pide los datos y los deja en el estado. Quien arranca decide qué se dibuja.
import { pedir } from '../datos/red.js';
import { credencial } from '../datos/acceso.js';
import { juntar } from '../dominio/jornada.js';
import { E } from './estado.js';

export const llamar = (ruta, datos = {}) => pedir(`coord/${ruta}`, { ...datos, ...credencial('clave') }).catch(e => ({ error: e.servidor ? 'servidor' : 'red' }));

let turno = 0, pidio = 0, pidiendoActa = false;
// Devuelve null si mientras tanto se pidió algo más nuevo.
export async function traer() {
  const mio = ++turno, r = await llamar('ver', { vol: E.borrador.vol, de: E.borrador.de, huella: E.ult?.huella, programa: E.ult?.programa });
  return mio === turno ? juntar(E.ult, r) : null;
}
// Los afiches viajan una sola vez; si aparece una obra nueva, se piden de nuevo. Sin ellos queda la boleta con el título.
export async function traerAfiches(alLlegar) {
  if (Date.now() - pidio < 60e3 || E.ult.funciones.every(f => E.obras[f.obra])) return;
  pidio = Date.now(); const r = await llamar('afiches'); if (r.obras) { E.obras = r.obras; alLlegar(); }
}
export async function traerActa(alLlegar) {
  if (pidiendoActa) return; pidiendoActa = true;
  try { const x = await llamar('acta'); if (x.listo) { E.acta = x; alLlegar(); } } finally { pidiendoActa = false; }
}
