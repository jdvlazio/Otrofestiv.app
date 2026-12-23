// Vista «Funciones»: el programa por lo que hay que hacer.
import { el, vacio } from '../base.js';
import { antesEra, cara } from '../obra.js';
import { alFinal, aviso, bloque, fila, listado, parrafo, pill, sec } from '../piezas.js';
import { alas, alMedio, dia, fecha, hora } from '../../dominio/tiempo.js';
import { mayus } from '../../dominio/palabras.js';
import { abrePuerta } from '../../dominio/puerta.js';
import { empezo, equipoDe, entrando, grupos, paso, viene, viva } from '../../dominio/jornada.js';
import { asistentes, dicho, escaneados, GRUPOS, T } from '../../textos/coordinador.js';
import { nombrar } from './nombres.js';

function pieDe(f, j) {
  if (entrando(f, j.ahora)) return empezo(f, j.ahora) && !f.escaneos && aviso('alert', escaneados(0));
  if (!paso(f, j.ahora) || j.falta(f) || f.motivo === 'sin escaneos') return null;
  return f.motivo ? aviso('alert', T.noCuenta(dicho(f.motivo))) : aviso('check', T.cuenta, 'grn');
}

function funcion(f0, j, obras, a) {
  const f = { ...f0, ...obras[f0.obra] }, base = { antes: cara(f, 'int-item-poster', f.titulo), cuando: hora(f.inicio), titulo: f.titulo };
  if (!viva(f)) return fila({ ...base, sello: T.selloCancelada, metas: [f.sala], clase: 'is-cancelled' });
  const contada = f.conteo != null, movida = f.antes && antesEra(f), pie = pieDe(f, j), boton = contada ? T.cambiar : T.contar;
  // Si el aviso ya dice que nadie escaneó, el dato no lo repite.
  const cuentas = viene(f, j.ahora) ? T.abre(alas(abrePuerta(f))) : [(f.escaneos || !entrando(f, j.ahora) || !pie) && escaneados(f.escaneos), contada && asistentes(f.conteo)].filter(Boolean).join(' · ');
  const quienes = equipoDe(f, j.activos).estan.map(v => v.nombre).join(', '), equipo = !paso(f, j.ahora) && (quienes || T.sinVoluntario);
  return fila({ ...base, alAbrir: () => a.abrir({ t: 'funcion', id: f.id }), sello: movida && T.selloMovida, vivo: entrando(f, j.ahora), metas: [f.sala, movida && T.antes(movida), [cuentas, equipo].filter(Boolean).join(' · ')], pie,
    fin: !j.cerrada && paso(f, j.ahora) && alFinal(pill(boton, () => a.abrir({ t: 'contar', id: f.id }), { pide: j.falta(f), nombre: T.contarEn(boton, nombrar(f)) })) });
}

function porRevisar(r, j, a) {
  const resolver = (t, acepta) => pill(t, () => a.resolver(r, acepta), { pide: acepta });
  return fila({ cuando: `${fecha(r.hora) === j.hoy ? '' : `${mayus(dia(r.hora))} · `}${hora(r.hora)}`, titulo: r.titulo, metas: [`${r.nombre} · ${dicho(r.motivo)}`],
    pie: j.cerrada ? parrafo(T.actaCerro) : el('div', { className: 'acciones' }, resolver(T.aceptar, true), resolver(T.rechazar, false)) });
}

export function funciones({ d, j, obras }, a) {
  if (!j.dias.length) return [vacio('film', T.sinFunciones, T.sinFuncionesQue)];
  const filas = lista => lista.map(f => funcion(f, j, obras, a)), g = grupos(j), hoy = j.esteDia === j.hoy;
  const partes = j.modo === 'contar' ? j.dias.map(x => ['calendar', mayus(dia(alMedio(x))), j.delDia.filter(f => fecha(f.inicio) === x)])
    : [['ticket', GRUPOS.entrando, g.entrando], ['alert', hoy ? GRUPOS.contarHoy : GRUPOS.contar, g.contar, 'amber'],
      ['clock', GRUPOS.proximas, g.proximas], ['film', GRUPOS.terminadas, g.terminadas], ['x', GRUPOS.canceladas, g.canceladas]];
  return [
    d.pendiente && sec('alert', T.cambioMucho, bloque(parrafo(T.cambioMuchoQue))),
    d.revisar.length > 0 && listado('alert', T.porRevisar, d.revisar.length, 'amber', d.revisar.map(r => porRevisar(r, j, a))),
    ...partes.filter(([, , l]) => l.length).map(([ic, t, l, tono]) => listado(ic, t, l.length, tono, filas(l))),
    !j.delDia.length && (j.modo === 'contar' ? vacio('check', T.nadaPorContar, j.sala) : vacio('film', T.sinFuncionesEseDia, j.sala))];
}
