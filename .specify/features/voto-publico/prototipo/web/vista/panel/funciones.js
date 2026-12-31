// Vista «Funciones»: el programa por lo que hay que hacer.
import { dibujo, el, vacio } from '../base.js';
import { antesEra, cara } from '../obra.js';
import { aviso, bloque, fila, listado, parrafo, pill, sec } from '../piezas.js';
import { alas, dia, fecha, hora } from '../../dominio/tiempo.js';
import { agrupar, contar, mayus } from '../../dominio/palabras.js';
import { abrePuerta } from '../../dominio/puerta.js';
import { empezo, equipoDe, entrando, grupos, paso, viene, viva } from '../../dominio/jornada.js';
import { dicho, escaneados, GRUPOS, T } from '../../textos/coordinador.js';

function pieDe(f, j) {
  if (entrando(f, j.ahora)) return empezo(f, j.ahora) && !f.escaneos && !f.por_revisar && aviso('alert', escaneados(0));
  if (!paso(f, j.ahora) || f.motivo === 'sin escaneos') return null;
  return f.motivo ? aviso('alert', T.noCuenta(j.cerrada && f.por_revisar > 0 && !f.escaneos ? T.haySinRevisar : dicho(f.motivo))) : aviso('check', T.cuenta, 'grn');
}

function funcion(f0, j, obras, a) {
  const f = { ...f0, ...obras[f0.obra] }, base = { antes: cara(f, 'int-item-poster', f.titulo), cuando: hora(f.inicio), titulo: f.titulo };
  if (!viva(f)) return fila({ ...base, sello: T.selloCancelada, metas: [f.sala], clase: 'is-cancelled' });
  const movida = f.antes && antesEra(f), pie = pieDe(f, j);
  // Si el aviso ya dice que nadie escaneó, el dato no lo repite.
  const dudosas = j.cerrada ? T.sinRevisarN : T.porRevisarN;
  const cuentas = viene(f, j.ahora) ? T.abre(alas(abrePuerta(f))) : (f.escaneos || !entrando(f, j.ahora) || !pie) && (!f.escaneos && f.por_revisar ? dudosas(f.por_revisar) : escaneados(f.escaneos, f.sillas));
  const quienes = equipoDe(f, j.activos).estan.map(v => v.nombre).join(', '), equipo = !paso(f, j.ahora) && (quienes || T.sinVoluntario);
  const yendo = entrando(f, j.ahora), dato = String(escaneados(f.escaneos, f.sillas)), lleno = f.sillas && Math.min(100, f.escaneos / f.sillas * 100);
  const barra = () => { const n = el('i', {}); n.style.width = `${lleno}%`; return el('div', { className: 'aforo' }, n); };
  const abrir = { alAbrir: () => a.abrir({ t: 'funcion', id: f.id }), sello: movida && T.selloMovida };
  if (f.escaneos > 0 && yendo) return fila({ ...base, ...abrir, clase: 'ahora', vivo: true, metas: [f.sala, movida && T.antes(movida), equipo],
    pie: [el('div', { className: 'cifra' }, el('strong', {}, f.escaneos), dato.slice(String(f.escaneos).length + 1)), f.sillas && barra(), pie] });
  if (f.escaneos > 0 && paso(f, j.ahora)) return fila({ ...base, ...abrir, metas: [f.sala, movida && T.antes(movida)], pie,
    fin: [el('div', { className: 'cifra fin', role: 'img', 'aria-label': dato }, el('strong', {}, f.escaneos), f.sillas && `de ${f.sillas}`), dibujo('chevronR', 'int-item-actions')] });
  return fila({ ...base, ...abrir, vivo: yendo, metas: [f.sala, movida && T.antes(movida), [cuentas, equipo].filter(Boolean).join(' · ')], pie });
}

function porRevisar(r, j, a) {
  return fila({ cuando: `${fecha(r.hora) === j.hoy ? '' : `${mayus(dia(r.hora))} · `}${hora(r.hora)}`, titulo: r.titulo, metas: [`${r.nombre} · ${dicho(r.motivo)}`],
    pie: el('div', { className: 'acciones' }, pill(T.aceptar, () => a.resolver(r, true), { pide: true }), pill(T.rechazar, () => a.rechazar(r, mayus(dicho(r.motivo))))) });
}

// Con muchas de una misma función se decide de una vez, o se abren para verlas.
const JUNTAS = 3;
const deUnaVez = (l, j, a) => {
  const { funcion: id, titulo } = l[0], motivos = contar(l, r => dicho(r.motivo)).map(([m, n]) => T.motivoN(m, n));
  const todas = pill(T.aceptarTodas, () => a.aceptarTodas({ id, titulo, cuantas: l.length, motivos, vistas: l.map(r => r.pase) }), { pide: true, nombre: T.aceptarTodasDe(titulo) });
  return fila({ cuando: hora(j.deId(id)?.inicio ?? l[0].hora), titulo, metas: [T.porRevisarN(l.length), ...motivos],
    pie: el('div', { className: 'acciones' }, todas, pill(T.unaPorUna, () => a.verUnaPorUna(id), { nombre: T.unaPorUnaDe(titulo) })) });
};
const lasDudosas = (revisar, unaPorUna, j, a) => [...agrupar(revisar, r => r.funcion)].flatMap(([id, l]) => l.length < JUNTAS || unaPorUna[id] ? l.map(r => porRevisar(r, j, a)) : [deUnaVez(l, j, a)]);

export function funciones({ d, j, obras, unaPorUna }, a) {
  if (!j.dias.length) return [vacio('film', T.sinFunciones, T.sinFuncionesQue)];
  const filas = lista => lista.map(f => funcion(f, j, obras, a)), g = grupos(j);
  const partes = [['ticket', GRUPOS.entrando, g.entrando], ['clock', GRUPOS.proximas, g.proximas], ['film', GRUPOS.terminadas, g.terminadas], ['x', GRUPOS.canceladas, g.canceladas]];
  return [
    d.pendiente && sec('alert', T.cambioMucho, bloque(parrafo(T.cambioMuchoQue))),
    d.ignoradas > 0 && sec('alert', T.sinAplicar(d.ignoradas), bloque(parrafo(T.sinAplicarQue))),
    !j.cerrada && d.revisar.length > 0 && listado('alert', T.porRevisar, d.revisar.length, 'amber', lasDudosas(d.revisar, unaPorUna, j, a)),
    ...partes.filter(([, , l]) => l.length).map(([ic, t, l, tono]) => listado(ic, t, l.length, tono, filas(l))),
    !j.delDia.length && vacio('film', T.sinFuncionesEseDia, j.sala)];
}
