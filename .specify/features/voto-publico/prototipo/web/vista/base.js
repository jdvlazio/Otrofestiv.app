// Las piezas mínimas de todas las páginas, con las clases y los dibujos de la app.
import { ICONS } from '/src/view/components.js';
export const $ = s => document.querySelector(s);
// Arma nodos con textContent: nada de lo que llega del servidor se interpreta como HTML.
export function el(etiqueta, props = {}, ...hijos) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') || k in n ? n[k] = v : n.setAttribute(k, v);
  n.append(...hijos.flat().filter(h => h != null && h !== false)); return n;
}
// El QR es lo único dibujado que se lee: lleva su nombre.
export const qrDibujado = (marca, nombre) => { const n = svg('qr', marca); n.removeAttribute('aria-hidden'); n.setAttribute('role', 'img'); n.setAttribute('aria-label', nombre); return n; };
export const svg = (clase, marca) => { const n = el('span', { className: clase, 'aria-hidden': 'true' }); n.innerHTML = marca; return n; };
// El doble check es de Lucide (check-check) y la app todavía no lo tiene.
// Los dos últimos son los de la barra de la app: la película de «Programa» y el embudo de «Sección».
const DIBUJOS = { ...ICONS, programa: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>', embudo: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 01-.659 1.591l-5.432 5.432a2.25 2.25 0 00-.659 1.591v2.927a2.25 2.25 0 01-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 00-.659-1.591L3.659 7.409A2.25 2.25 0 013 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0112 3z"/></svg>', checkDoble: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>' };
export const icono = (nombre, clase = 'icono') => svg(clase, DIBUJOS[nombre]);
// El dibujo suelto, como lo pone la app dentro de sus bandas, avisos y botones.
export const dibujo = (nombre, clase) => { const n = icono(nombre).firstElementChild; n.setAttribute('aria-hidden', 'true'); if (clase) n.classList.add(...clase.split(' ')); return n; };
// La inicial de la cuenta, arriba a la derecha como en la app. Solo en las páginas que se abren con cuenta.
let cuenta = null;
export const conCuenta = (correo, nombre, abrir) => { cuenta = { correo, nombre, abrir }; };
const botonCuenta = () => cuenta?.correo && el('button', { className: 'auth-btn signed-in', 'aria-label': cuenta.nombre, onclick: cuenta.abrir }, el('span', { className: 'auth-avatar' }, cuenta.correo[0].toUpperCase()));
export const encabezado = (festival, fechas) => el('header', { className: 'topbar' }, el('div', { className: 'hdr' },
  el('div', { className: 'hdr-top' }, el('div', { className: 'hdr-wordmark' }, 'Otro', el('span', {}, 'festiv')), botonCuenta()),
  festival && el('div', { className: 'hdr-fest-bar' }, el('div', { className: 'hdr-fest-selector' }, el('div', { className: 'hdr-fest-left' },
    el('div', { className: 'hdr-fest-namedate' }, el('span', { className: 'hdr-fest-name' }, festival)),
    fechas && el('span', { className: 'hdr-fest-dates' }, fechas))))));
export const franja = (ic, titulo, sub, tono = '') => el('div', { className: `franja ${tono}`, role: 'status' }, icono(ic), el('div', {}, el('strong', {}, titulo), sub && el('span', {}, sub)));
export const vista = (...n) => el('div', { className: 'ag-view visible' }, ...n);
export const seccion = (nombre, titulo, ...fin) => el('h2', { className: 'sec-hdr' }, dibujo(nombre), titulo, ...fin);
export const vacio = (arriba, titulo, sub, ...fin) => el('div', { className: 'empty-state-hero' }, typeof arriba === 'string' ? icono(arriba, 'empty-state-icon') : arriba,
  el('h1', { className: 'empty-state-title' }, titulo), sub && el('p', { className: 'empty-state-sub', role: 'status' }, sub), ...fin);
// Mientras llega la primera respuesta: aparece solo si tarda (estilo.css).
export const cargando = () => el('p', { className: 'texto cargando', role: 'status' }, 'Cargando…');
