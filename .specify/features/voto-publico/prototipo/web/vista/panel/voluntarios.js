// Vista «Voluntarios»: cada uno cubre salas enteras; si el festival mueve o suma una función ahí, le llega sola.
import { el, vacio } from '../base.js';
import { alFinal, aviso, fila, listado, pill, primario } from '../piezas.js';
import { funciones as cuantas, T } from '../../textos/coordinador.js';
import { incomunicado } from '../../dominio/jornada.js';
import { cuando, ingreso, loQueCubre, nombrar } from './nombres.js';

export function voluntarios({ d, j, conCuenta }, a) {
  const sola = x => fila({ titulo: x, metas: [cuantas(j.solas.filter(f => f.sala === x).length)], fin: alFinal(pill(T.invitar, () => a.invitarASala(x), { pide: true, nombre: T.invitarA(x) })) });
  const uno = v => { const activo = v.activo !== false, solo = activo && incomunicado(v, j);
    return fila({ titulo: v.nombre, metas: activo ? [loQueCubre(v, j), ingreso(v), solo && v.sin_subir > 0 && T.sinSubir(v.sin_subir)] : [T.retirado], clase: activo ? '' : 'gone',
      pie: solo
        ? aviso('alert', T.sinConexionDesde(cuando(v.visto, j))) : v.sin_subir > 0 && aviso('alert', T.sinSubir(v.sin_subir)), alTocar: activo && !j.cerrada && (() => a.abrir({ t: 'voluntario', id: v.id })) }); };
  const c = d.correccion, equivocada = [
    d.corregibles.length > 0 && fila({ titulo: T.corregirUna, metas: [T.corregirUnaQue], alTocar: () => a.abrir({ t: 'corregir' }) }),
    c && fila({ titulo: T.ultima, metas: [T.ultimaQue(c.pases, c.nombre, nombrar(j.deId(c.a)))], fin: alFinal(pill(T.deshacer, () => a.deshacer(c.id))) })].filter(Boolean);
  return [
    !j.cerrada && (conCuenta || j.porVenir.length > 0) && el('div', { className: 'accion' }, primario(T.invitarVoluntario, () => a.abrir({ t: 'invitar' }))),
    !j.cerrada && j.salasSolas.length > 0 && j.activos.length > 0 && listado('alert', T.salasSin, j.salasSolas.length, 'amber', j.salasSolas.map(sola)),
    !j.cerrada && equivocada.length > 0 && listado('switch', T.equivocada, null, null, equivocada),
    d.voluntarios.length > 0 ? listado('user', T.voluntarios, j.activos.length, undefined, d.voluntarios.map(uno)) : vacio('user', T.sinVoluntarios)];
}
