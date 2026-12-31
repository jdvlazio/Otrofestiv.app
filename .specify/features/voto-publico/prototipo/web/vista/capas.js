// Lo que va por encima de la pantalla, como en la app: aviso (feedback.js), confirmación, hoja y desplegable (overlays.js).
import { el, dibujo } from './base.js';
import { abrirCapa, cerrarCapa } from './teclado.js';

const telon = el('div', { className: 'av-sheet-overlay' }), aviso = el('div', { className: 'prio-toast', role: 'status', hidden: true });
document.body.append(telon, aviso);
const pagina = () => document.querySelector('#app');
export const hayHoja = () => telon.classList.contains('open');

// ── Aviso ── Fijo en pantalla: se ve desde donde se tocó. Con una hoja abierta va arriba, para no tapar sus botones.
let reloj, fijo = '';
const poner = (t, mal) => { clearTimeout(reloj); aviso.className = `prio-toast${mal ? ' warn' : ''}${hayHoja() ? ' arriba' : ''}`; aviso.textContent = t; aviso.hidden = !t; };
export function avisar(t, mal) { poner(t || fijo, t ? mal : true); if (t) reloj = setTimeout(() => poner(fijo, true), 2800); }
// Uno que se queda mientras dure el problema; vacío, se va. Si hay otro aviso en pantalla, espera su turno.
export function fijar(t) { const estaba = fijo; fijo = t; if (aviso.hidden || aviso.textContent === estaba) poner(t, true); }

// ── Foco ── La pantalla se dibuja de nuevo sola: el foco vuelve a lo que decía lo mismo.
const senas = n => n?.getAttribute?.('aria-label') || n?.textContent;
export const conFoco = raiz => raiz.contains(document.activeElement) && senas(document.activeElement);
export const enfocar = (raiz, t) => t && [...raiz.querySelectorAll('button,input')].find(n => senas(n) === t)?.focus({ preventScroll: true });

// ── Confirmación ── Para lo que borra algo que no vuelve.
export function confirmar({ titulo, sujeto, textos, accion, cancelar, si }) {
  const antes = document.activeElement;
  const cerrar = () => { fondo.remove(); pagina().inert = hayHoja(); telon.inert = false; if (antes?.isConnected) antes.focus(); };
  const no = el('button', { className: 'conflict-modal-btn cancel', onclick: cerrar }, cancelar);
  const fondo = el('div', { className: 'conflict-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': titulo,
    onkeydown: e => { if (e.key === 'Escape') cerrar(); }, onclick: e => e.target === fondo && cerrar() },
  el('div', { className: 'conflict-modal-box' }, el('div', { className: 'conflict-modal-hdr' }, titulo),
    el('div', { className: 'conflict-modal-body' }, el('div', { className: 'cm-subject' }, sujeto), textos.map(t => el('div', {}, t))),
    el('div', { className: 'conflict-modal-btns' }, el('button', { className: 'conflict-modal-btn confirm', onclick: () => { cerrar(); si(); } }, accion), no)));
  // Un doble toque no contesta la pregunta sin leerla: el segundo cae en nada.
  fondo.style.pointerEvents = 'none'; setTimeout(() => { fondo.style.pointerEvents = ''; }, 500);
  document.body.append(fondo); pagina().inert = telon.inert = true; no.focus();
}

// ── Hoja ── Sube desde abajo con una sola tarea. Se dibuja junto con la pantalla: si es la misma, conserva dónde iba.
let volverA = '', alCerrar = () => {};
telon.onclick = e => { if (e.target === telon) alCerrar(); };
telon.onkeydown = e => { if (e.key === 'Escape') alCerrar(); };
export const recordarFoco = () => { volverA = senas(document.activeElement); };
export function ponerHoja({ cual, titulo, sub, cerrar, conFicha }, ...n) {
  const marca = cual + titulo, nueva = telon.dataset.hoja !== marca, sube = nueva ? 0 : telon.firstChild?.scrollTop ?? 0, tenia = conFoco(telon);
  const cuerpo = el('div', { className: 'auth-sheet-body', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo, tabIndex: -1 },
    el('div', { className: 'sheet-handle-bar' }), !conFicha && el('div', { className: 'sheet-title' }, titulo), sub && el('div', { className: 'sheet-subtitle' }, sub), ...n);
  alCerrar = cerrar; telon.dataset.hoja = marca; telon.replaceChildren(cuerpo); telon.classList.add('open'); pagina().inert = true; abrirCapa(telon);
  // El teclado se abre cuando la persona toca el campo: abrirlo solo, con la hoja recién puesta, corre la barrita de escritura.
  cuerpo.scrollTop = sube; if (nueva) cuerpo.focus({ preventScroll: true }); else enfocar(telon, tenia);
}
export function quitarHoja() {
  telon.classList.remove('open'); telon.replaceChildren(); delete telon.dataset.hoja; pagina().inert = false; cerrarCapa(telon); enfocar(pagina(), volverA);
}

// ── Desplegable de filtro ── Bajo el botón, alineado a su derecha; se cierra al tocar afuera o al mover la página.
let lista = null;
export const hayLista = () => !!lista;
const cerrarLista = () => { if (!lista) return; lista.remove(); lista = null; document.querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded', 'false'); };
// opciones: { valor, texto, cuantas, ic }
export function desplegar(boton, opciones, elegido, alElegir) {
  if (lista) return cerrarLista();
  const q = boton.getBoundingClientRect();
  lista = el('div', { className: 'filter-drop', role: 'listbox', onkeydown: e => {
    const va = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[e.key]; if (va) { e.preventDefault(); document.activeElement[va]?.focus(); }
    if (e.key === 'Escape') { cerrarLista(); boton.focus(); } } },
  opciones.map(o => { const si = o.valor === elegido;
    return el('button', { className: `lugar-opt${si ? ' on' : ''}`, role: 'option', 'aria-selected': String(si), onclick: () => { cerrarLista(); alElegir(o.valor); } },
      o.ic && dibujo(o.ic), el('span', {}, o.texto), si && dibujo('check', 'txt-amber-ml'), o.cuantas != null && el('span', { className: 'lugar-cnt' }, o.cuantas)); }));
  lista.style.top = `${q.bottom + 4}px`; lista.style.right = `${Math.max(8, document.documentElement.clientWidth - q.right)}px`; document.body.append(lista);
  const mas = () => lista?.classList.toggle('hay-mas', lista.scrollTop + lista.clientHeight < lista.scrollHeight - 4); lista.addEventListener('scroll', mas); mas();
  boton.setAttribute('aria-expanded', 'true'); (lista.querySelector('.on') ?? lista.firstChild).focus({ preventScroll: true });
}
addEventListener('pointerdown', e => { if (lista && !lista.contains(e.target) && !e.target.closest?.('[aria-expanded=true]')) cerrarLista(); }, true);
addEventListener('scroll', cerrarLista, { passive: true });
addEventListener('resize', cerrarLista);
