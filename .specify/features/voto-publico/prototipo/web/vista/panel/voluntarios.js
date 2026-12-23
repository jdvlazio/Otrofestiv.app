// Vista «Voluntarios»: cada uno cubre salas enteras; si el festival mueve o suma una función ahí, le llega sola.
import { el, vacio } from '../base.js';
import { alFinal, fila, listado, pill, primario } from '../piezas.js';
import { vencida } from '../../dominio/jornada.js';
import { funciones as cuantas, T } from '../../textos/coordinador.js';
import { loQueCubre, nombrar } from './nombres.js';

const ingreso = v => vencida(v) ? T.invitacionVencida : v.ingreso === 'espera' && T.todaviaNoEntro;

export function voluntarios({ d, j, conCuenta }, a) {
  const sola = x => fila({ titulo: x, metas: [cuantas(j.solas.filter(f => f.sala === x).length)], fin: alFinal(pill(T.invitar, () => a.invitarASala(x), { pide: true, nombre: T.invitarA(x) })) });
  const uno = v => { const activo = v.activo !== false;
    return fila({ titulo: v.nombre, metas: activo ? [loQueCubre(v, j), ingreso(v)] : [T.retirado], clase: activo ? '' : 'gone', alTocar: activo && !j.cerrada && (() => a.abrir({ t: 'voluntario', id: v.id })) }); };
  const c = d.correccion, equivocada = [
    d.corregibles.length > 0 && fila({ titulo: T.corregirUna, metas: [T.corregirUnaQue], alTocar: () => a.abrir({ t: 'corregir' }) }),
    c && fila({ titulo: T.ultima, metas: [T.ultimaQue(c.pases, c.nombre, nombrar(j.deId(c.a)))], fin: alFinal(pill(T.deshacer, () => a.deshacer(c.id))) })].filter(Boolean);
  return [
    !j.cerrada && (conCuenta || j.porVenir.length > 0) && el('div', { className: 'accion' }, primario(T.invitarVoluntario, () => a.abrir({ t: 'invitar' }))),
    !j.cerrada && j.salasSolas.length > 0 && j.activos.length > 0 && listado('alert', T.salasSin, j.salasSolas.length, 'amber', j.salasSolas.map(sola)),
    !j.cerrada && equivocada.length > 0 && listado('switch', T.equivocada, null, null, equivocada),
    d.voluntarios.length > 0 ? listado('user', T.voluntarios, j.activos.length, undefined, d.voluntarios.map(uno)) : vacio('user', T.sinVoluntarios)];
}
