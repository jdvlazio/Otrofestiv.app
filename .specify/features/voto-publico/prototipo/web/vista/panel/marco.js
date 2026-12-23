// El marco: encabezado, vistas, filtros y días, en el orden de la app.
import { dibujo, el, encabezado, icono } from '../base.js';
import { desplegar } from '../capas.js';
import { punto } from '../piezas.js';
import { alMedio, dia, diaCorto, fecha, numero, rango } from '../../dominio/tiempo.js';
import { contar, mayus } from '../../dominio/palabras.js';
import { T, VISTAS } from '../../textos/coordinador.js';

const ICONOS = { funciones: 'programa', voluntarios: 'user', publico: 'ticket', acta: 'award' };

const pestana = (t, si, onclick, n) => el('button', { className: `pmode-tab${si ? ' on' : ''}`, 'aria-pressed': String(si), onclick }, t, n > 0 && el('span', { className: 'count-badge cb-amber' }, n));
const barraDe = (izquierda, ...derecha) => el('div', { className: 'programa-mode-bar' }, izquierda, el('div', { className: 'pmode-spacer' }), el('div', { className: 'pmode-controls' }, derecha));
// Un filtro es un botón de la barra de modos, como Lugar y Sección en la app; el elegido queda escrito debajo.
const filtro = ({ clase, ic, t, todas, lista, conIcono, valor, poner }) => {
  const opciones = [{ valor: '', texto: todas }, ...lista.map(([v, n]) => ({ valor: v, texto: v, cuantas: n, ic: conIcono && ic }))];
  return el('button', { className: `${clase}${valor ? ' on' : ''}`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', onclick: e => desplegar(e.currentTarget, opciones, valor, poner) }, dibujo(ic), el('span', {}, t));
};
const activo = (t, quitar) => t && el('div', { className: 'programa-active-filter visible' },
  el('button', { className: 'paf-pill', 'aria-label': T.quitarFiltro(t), onclick: quitar }, t, el('span', { className: 'paf-pill-x', 'aria-hidden': 'true' }, '×')));

function diasDe(j, a) {
  const uno = x => {
    const debe = j.pendientes.some(f => fecha(f.inicio) === x), si = x === j.esteDia, clase = `dtab${si ? ' on' : ''}${x < j.hoy && !debe ? ' past' : ''}${debe ? ' falta' : ''}`;
    const nombre = `${mayus(dia(alMedio(x)))}${x === j.hoy ? T.hoy : ''}${debe ? T.faltaContar : ''}`;
    return el('button', { className: clase, 'aria-label': nombre, 'aria-current': si ? 'date' : 'false', onclick: () => a.irA('funciones', { dia: x }) },
      el('span', { className: 'dtab-date' }, diaCorto(x)), el('span', { className: 'dtab-name' }, numero(x)));
  };
  return el('div', { className: 'nav-row' }, el('div', { className: 'nav-tabs' }, j.dias.map(uno)));
}

export const barraDeVistas = (donde, porRevisar, a) => el('nav', { className: 'main-nav', 'aria-label': T.vistas }, Object.entries(VISTAS).map(([v, t]) => {
  const n = v === 'funciones' ? porRevisar : 0;
  return el('button', { className: `main-nav-tab${v === donde ? ' on' : ''}`, 'aria-current': v === donde ? 'page' : 'false', onclick: () => a.irA(v) },
    icono(ICONOS[v], 'main-nav-ico'), el('span', { className: 'main-nav-lbl' }, t), n > 0 && punto(T.porRevisarN(n), 'postponed-dot'));
}));

export function cabeza({ d, j, donde, partes, apartado }, a, barra) {
  const cab = encabezado(d.festival.nombre, `${d.prueba ? T.prueba : ''}${j.dias.length ? rango(j.dias[0], j.dias.at(-1)) : ''}`), sumar = (...n) => cab.append(...n.filter(Boolean));
  sumar(barra);
  if (donde === 'funciones' && j.dias.length) {
    const modos = [pestana(T.programa, j.modo === 'programa', () => a.irA('funciones', { modo: 'programa' })),
      !j.cerrada && pestana(T.porContar, j.modo === 'contar', () => a.irA('funciones', { modo: 'contar' }), j.pendientes.length)];
    const salas = j.salas.length > 1 && filtro({ clase: 'lugar-btn', ic: 'pin', conIcono: true, t: T.sala, todas: T.todasLasSalas, lista: contar(j.lasDe, f => f.sala), valor: j.sala, poner: a.verSala });
    sumar(barraDe(modos, salas), activo(j.sala, () => a.verSala('', true)), j.modo === 'programa' && j.dias.length > 1 && diasDe(j, a));
  }
  if (partes.length > 1) sumar(
    barraDe(null, filtro({ clase: 'seccion-btn', ic: 'embudo', t: T.seccion, todas: T.todasLasSecciones, lista: partes, valor: apartado, poner: a.verSeccion })), activo(apartado, () => a.verSeccion('', true)));
  return cab;
}
