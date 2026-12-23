// Vista «Acta»: antes del cierre, qué falta para que cuente; después, los puestos.
import { el, seccion, vacio } from '../base.js';
import { cara } from '../obra.js';
import { aviso, bloque, fila, listado, parrafo, primario, sec } from '../piezas.js';
import { alas, dia, fecha } from '../../dominio/tiempo.js';
import { dosDecimales } from '../../dominio/palabras.js';
import { paso, viva } from '../../dominio/jornada.js';
import { puestos } from '../../dominio/acta.js';
import { dicho, T } from '../../textos/coordinador.js';
import { cuandoDonde, diaEntero } from './nombres.js';

function antesDelCierre({ d, j }, a) {
  const vivas = d.funciones.filter(viva), cuentan = vivas.filter(f => f.escaneos > 0 && !f.motivo).length, otras = vivas.filter(f => paso(f, j.ahora) && f.escaneos > 0 && f.motivo && !j.falta(f));
  const irAlDia = x => () => a.irA('funciones', { modo: 'programa', dia: x, sala: '' }), porDia = j.dias.map(x => [x, j.pendientes.filter(f => fecha(f.inicio) === x).length]).filter(x => x[1]);
  return [sec('award', T.acta, bloque(parrafo(T.disponible(dia(d.cierre), alas(d.cierre))), parrafo(T.cuentan(cuentan)))),
    j.pendientes.length + otras.length > 0 && listado('alert', T.todaviaNo, j.pendientes.length + otras.length, 'amber', [
      ...porDia.map(([x, n]) => fila({ titulo: diaEntero(x), metas: [T.porContarN(n)], alTocar: irAlDia(x) })),
      ...otras.map(f => fila({ titulo: f.titulo, metas: [cuandoDonde(f)], pie: aviso('alert', dicho(f.motivo)), alTocar: irAlDia(fecha(f.inicio)) }))])];
}

export function acta(m, a) {
  const { j, obras, acta: hecha, apartado } = m;
  if (!j.dias.length) return [vacio('award', T.sinFunciones)];
  if (!j.cerrada) return antesDelCierre(m, a);
  if (!hecha) return [sec('award', T.acta, parrafo(T.cargando))];
  const { lista, pocas } = puestos(hecha.obras, apartado), fuera = (hecha.funciones ?? []).filter(x => x.no_suma && !['sin escaneos', 'cancelada'].includes(x.no_suma) && j.deId(x.funcion));
  const puesto = o => fila({ antes: [el('span', { className: 'mplan-prog-num' }, o.puesto), cara({ id: o.id, titulo: o.obra, ...obras[o.id] }, 'int-item-poster', o.obra)], titulo: o.obra,
    metas: [o.direccion, T.promedio(o.votos, dosDecimales(o.promedio))], fin: el('div', { className: 'puntaje', role: 'img', 'aria-label': T.puntajeDe(dosDecimales(o.ajustado)) }, dosDecimales(o.ajustado)) });
  return [lista.length > 0 && el('div', { className: 'accion' }, primario(T.guardarActa, () => a.guardarActa(lista))),
    el('section', {}, seccion('award', T.acta, el('span', { className: 'hdr-end sec-hdr-opt' }, T.puntaje)),
      lista.length ? el('div', { className: 'filas acta' }, lista.map(puesto)) : bloque(parrafo(T.sinVotos)), pocas > 0 && bloque(parrafo(T.pocosVotos(pocas, hecha.minimo)))),
    fuera.length > 0 && listado('alert', T.noCuentan, fuera.length, undefined, fuera.map(x => fila({ titulo: j.deId(x.funcion).titulo, metas: [cuandoDonde(j.deId(x.funcion))], pie: aviso('alert', dicho(x.no_suma)) })))];
}
