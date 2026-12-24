// Pide los datos y los deja en el estado. Quien arranca decide qué se dibuja.
import { pedir } from '../datos/red.js';
import { cajaDelPanel, credencial } from '../datos/acceso.js';
import { cajon } from '../datos/cajon.js';
import { juntar } from '../dominio/jornada.js';
import { E } from './estado.js';

export const llamar = (ruta, datos = {}) => pedir(`coord/${ruta}`, { ...datos, ...credencial('clave') }).catch(e => ({ error: e.servidor ? 'servidor' : 'red' }));

let turno = 0, pidio = 0, pidiendoActa = false;
// Devuelve null si mientras tanto se pidió algo más nuevo.
export async function traer() {
  const mio = ++turno, r = await llamar('ver', { vol: E.borrador.vol, de: E.borrador.de, huella: E.ult?.huella, programa: E.ult?.programa });
  return mio === turno ? juntar(E.ult, r) : null;
}
// Como la app: abre con lo último que se vio y lo pone al día por detrás. Sin la huella, el servidor manda todo otra vez; los mensajes de prueba no se guardan.
let guardado = '';
export function recordar({ huella, programa, ...d }) {
  const caja = cajaDelPanel(), va = `${huella} ${programa} ${Object.keys(E.obras).length}`; if (!caja || va === guardado) return;
  guardado = va; cajon.poner(caja, JSON.stringify({ d: { ...d, mensajes: [] }, obras: E.obras }));
}
export function loUltimo() {
  try { const x = JSON.parse(cajon.leer(cajaDelPanel()) || 'null'); return Array.isArray(x?.d?.funciones) ? x : null; } catch { return null; }
}
// Los afiches viajan una vez por visita; si aparece una obra nueva, se piden de nuevo. Sin ellos queda la boleta con el título.
export async function traerAfiches(alLlegar) {
  if (Date.now() - pidio < 60e3 || pidio && E.ult.funciones.every(f => E.obras[f.obra])) return;
  pidio = Date.now(); const r = await llamar('afiches'); if (r.obras) { E.obras = r.obras; alLlegar(); }
}
export async function traerActa(alLlegar) {
  if (pidiendoActa) return; pidiendoActa = true;
  try { const x = await llamar('acta'); if (x.listo) { E.acta = x; alLlegar(); } } finally { pidiendoActa = false; }
}
