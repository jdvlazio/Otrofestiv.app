// Función equivocada: qué se puede corregir según lo ya elegido. Puro.
import { MINUTO } from './tiempo.js';
export const PASOS = ['vol', 'de', 'a', 'desde', 'hasta'];
export function correccion(corregibles, elegido) {
  const deQuien = corregibles.filter(x => x.voluntario === elegido.vol), opciones = deQuien.filter(x => x.de === elegido.de && x.a), par = opciones.find(x => x.a === elegido.a);
  // Si las dos funciones se cruzan, la hora del escaneo no dice cuál pase está mal: se pregunta el tramo.
  const horas = (par?.horas ?? []).map(h => Math.floor(+new Date(h) / MINUTO) * MINUTO), minutos = [...new Set(horas)], cruce = !!par?.dudoso && minutos.length > 1;
  const entre = (x, y) => horas.filter(h => h >= x && h <= y).length;
  const t0 = cruce ? +elegido.desde : minutos[0], t1 = cruce ? +elegido.hasta : minutos.at(-1);
  return { deQuien, opciones, par, minutos, cruce, entre, t0, t1, hasta: t1 + MINUTO - 1 };
}
