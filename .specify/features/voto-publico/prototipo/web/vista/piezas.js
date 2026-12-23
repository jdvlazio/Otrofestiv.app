// Las piezas que comparten las vistas de quien coordina. Reciben qué mostrar y qué hacer al tocar; no saben de datos ni de servidor.
import qrcode from '/qrcode.js';
import { el, dibujo, seccion } from './base.js';
import { mayus } from '../dominio/palabras.js';
import { T } from '../textos/coordinador.js';

export const badge = (n, tono = 'neutral') => el('span', { className: `count-badge cb-${tono}` }, n);
export const sec = (ic, t, ...n) => el('section', {}, seccion(ic, t), ...n);
export const listado = (ic, t, cuantas, tono, filas) => el('section', {}, seccion(ic, t, cuantas != null && badge(cuantas, tono)), el('div', { className: 'filas' }, filas));
export const bloque = (...n) => el('div', { className: 'bloque' }, ...n);
export const parrafo = (...n) => el('p', { className: 'texto' }, ...n);
export const primario = (t, onclick) => el('button', { className: 'auth-send-btn', onclick }, t);
export const secundario = (t, onclick) => el('button', { className: 'pv-btn-later', onclick }, t);
export const peligro = (t, onclick) => el('button', { className: 'auth-delete-btn', onclick }, t);
export const discreto = (t, onclick) => el('button', { className: 'auth-cancel', onclick }, t);
export const pill = (t, onclick, { pide, nombre } = {}) => el('button', { className: `suggestion-add${pide ? ' pide' : ''}`, onclick, 'aria-label': nombre ?? t }, t);
export const alFinal = (...n) => el('div', { className: 'int-item-actions' }, ...n);
export const aviso = (ic, t, tono = 'amb') => el('div', { className: `ctx-aviso ${tono}` }, dibujo(ic), mayus(t));
export const punto = (nombre, clase = '') => el('span', { className: `live-dot row-dot ${clase}`.trim(), role: 'img', 'aria-label': nombre });
export const opcion = (t, n, si, onclick) => el('button', { className: `lugar-opt${si ? ' on' : ''}`, 'aria-pressed': String(!!si), onclick },
  el('span', {}, t), si && dibujo('check', 'txt-amber-ml'), n != null && el('span', { className: 'lugar-cnt' }, n));

// La fila de lista de la app (.int-item): afiche, hora en ámbar, título, dato y, a la derecha, lo que se puede hacer.
export function fila({ antes, cuando, titulo, sello, vivo, metas = [], pie, fin, alTocar, clase = '', alAbrir }) {
  const cabeza = el('div', { className: 'int-item-title' }, sello && el('span', { className: 'notice-badge' }, sello), el('span', { className: 'int-item-name' }, titulo), vivo && punto(T.enCurso));
  // Con un botón adentro, la fila entera no puede ser otro botón: se abre desde el afiche y el texto.
  if (alAbrir) return el('div', { className: `int-item ${clase}` }, 
    el('button', { className: 'abrir', onclick: alAbrir }, antes, el('div', { className: 'int-item-info' },
      cuando && el('div', { className: 'int-item-when' }, cuando), cabeza, metas.filter(Boolean).map(m => el('div', { className: 'int-item-meta' }, m)), pie)),
    fin || dibujo('chevronR', 'int-item-actions'));
  return el(alTocar ? 'button' : 'div', { className: `int-item ${clase}`, ...(alTocar && { onclick: alTocar }) }, antes,
    el('div', { className: 'int-item-info' }, cuando && el('div', { className: 'int-item-when' }, cuando), cabeza, metas.filter(Boolean).map(m => el('div', { className: 'int-item-meta' }, m)), pie),
    fin ?? (alTocar && dibujo('chevronR', 'int-item-actions')));
}

export function qr(texto, nombre) {
  const q = qrcode(0, 'M'); q.addData(texto); q.make();
  const n = el('div', { className: 'qr', role: 'img', 'aria-label': nombre }); n.innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); return n;
}
