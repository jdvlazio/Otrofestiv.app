import { ICONS, _posterForma } from '/src/view/components.js';
// Sin certificado de confianza el navegador no lo permite: la página funciona igual, pero sin internet no vuelve a abrir.
navigator.serviceWorker?.register('/sw.js').catch(() => {});
// Al publicar las páginas aparte, compilar.mjs pone acá la dirección de la función.
const API = '/api';
export const $ = s => document.querySelector(s);
export async function pedir(ruta, datos = {}, plazo = 8000) {
  // Una red que no responde cuenta como sin red: a los 8 segundos se suelta. Un error del servidor también falla acá:
  // no es una respuesta, y nadie debe leerlo como «tu QR no sirve».
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), plazo);
  try {
    const r = await fetch(`${API}/${ruta}`, { method: 'POST', body: JSON.stringify(datos), signal: corte.signal });
    if (!r.ok) throw Object.assign(new Error('servidor'), { servidor: true });
    return await r.json();
  } finally { clearTimeout(reloj); }
}
// Pregunta al volver a la página, al recuperar la red y cada tanto. Escondida, nunca: un teléfono en el bolsillo no gasta consultas.
export function alDia(f, cada = 60e3) {
  const si = () => { if (!document.hidden) f(); };
  setInterval(si, cada); addEventListener('online', si); document.addEventListener('visibilitychange', si);
}
// Arma nodos con textContent: nada de lo que llega del servidor se interpreta como HTML.
export function el(etiqueta, props = {}, ...hijos) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') || k in n ? n[k] = v : n.setAttribute(k, v);
  n.append(...hijos.flat().filter(h => h != null && h !== false)); return n;
}
const tz = 'America/Bogota';
export const hora = d => new Date(d).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: tz }).replace(/\s/g, '\u00a0'); // la hora nunca se parte en dos renglones
export const alas = d => `${/^1:/.test(hora(d)) ? 'a la' : 'a las'} ${hora(d)}`, desde = d => `desde ${alas(d).slice(2)}`;
export const dia = d => new Date(d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', timeZone: tz });
// Si el teléfono no deja guardar, queda en memoria mientras la página siga abierta; poner avisa con false.
const memoria = new Map();
export const cajon = { leer(k) { if (memoria.has(k)) return memoria.get(k); try { return localStorage.getItem(k); } catch { return null; } }, poner(k, v) { try { localStorage.setItem(k, v); memoria.delete(k); return true; } catch { memoria.set(k, v); return false; } } };

// ── Piezas de la app: mismas clases y mismos dibujos que index.html y src/view ──
const svg = (clase, marca) => { const n = el('span', { className: clase, 'aria-hidden': 'true' }); n.innerHTML = marca; return n; };
// El doble check es de Lucide (check-check) y la app todavía no lo tiene.
const DIBUJOS = { ...ICONS, checkDoble: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>' };
export const icono = (nombre, clase = 'icono') => svg(clase, DIBUJOS[nombre]);
export const encabezado = (festival, fechas) => el('header', { className: 'topbar' }, el('div', { className: 'hdr' },
  el('div', { className: 'hdr-top' }, el('div', { className: 'hdr-wordmark' }, 'Otro', el('span', {}, 'festiv'))),
  festival && el('div', { className: 'hdr-fest-bar' }, el('div', { className: 'hdr-fest-selector' }, el('div', { className: 'hdr-fest-left' },
    el('div', { className: 'hdr-fest-dot' }), el('div', { className: 'hdr-fest-namedate' }, el('span', { className: 'hdr-fest-name' }, festival)),
    fechas && el('span', { className: 'hdr-fest-dates' }, fechas))))));
export const vista = (...n) => el('div', { className: 'ag-view visible' }, ...n);
export const seccion = (nombre, titulo, ...fin) => el('h2', { className: 'sec-hdr' }, icono(nombre), titulo, ...fin);
export const boletaPoster = (titulo, clase = 'lb-poster') => el('img', { className: clase, alt: '', src: _posterForma({ forma: 'boleta', title: titulo }) });
// Estrella de la hoja de calificar (sheets-controller.js, _pvStarSVG); la vacía usa opacity como atributo por la CSP.
export const estrella = llena => svg('pv-star', `<svg width="34" height="34" viewBox="0 0 24 24"${llena ? '' : ' opacity=".15"'}><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" fill="${llena ? 'var(--amber)' : 'none'}" stroke="var(--amber)" stroke-width="1.75" stroke-linejoin="round"/></svg>`);
// La calificación ya dada, siempre en estrellas: grandes en la hoja, chicas (las del Diario) en una lista.
const CINCO = [1, 2, 3, 4, 5], leida = (clase, n, hijos) => el('div', { className: clase, role: 'img', 'aria-label': `Tu voto: ${n} de 5` }, hijos);
export const nota = n => leida('pv-stars-row nota', n, CINCO.map(i => estrella(i <= n)));
export const notaChica = n => leida('dw-stars', n, CINCO.map(i => icono('starFill', `dw-star${i <= n ? ' on' : ''}`)));
export const vacio = (arriba, titulo, sub, ...fin) => el('div', { className: 'empty-state-hero' }, typeof arriba === 'string' ? icono(arriba, 'empty-state-icon') : arriba,
  el('h1', { className: 'empty-state-title' }, titulo), sub && el('p', { className: 'empty-state-sub', role: 'status' }, sub), ...fin);
// La obra con el orden de la ficha de la app (pel-sheet): qué vi, de quién, cuándo, dónde y en qué va; debajo, a todo el ancho, solo la acción.
const mayus = t => t[0].toUpperCase() + t.slice(1);
export const ficha = (f, grande, estado, accion) => el('article', { className: `ficha${grande ? ' grande' : ''}` },
  // Regla de la ficha: si el título está al lado, el afiche generado no lo repite.
  boletaPoster(grande ? '' : f.titulo, 'pel-sheet-poster'),
  el('div', { className: 'pel-sheet-meta' }, el('h3', { className: 'pel-sheet-title' }, f.titulo), f.direccion && el('div', { className: 'pel-sheet-metaline' }, f.direccion),
    el('div', { className: 'ficha-funcion' }, el('div', { className: 'ficha-hora' }, `${mayus(dia(f.inicio))} · ${hora(f.inicio)}`), el('div', { className: 'ficha-sala' }, icono('pin'), f.sala)), estado && el('div', { className: 'ficha-estado' }, estado), !grande && accion),
  grande && accion && el('div', { className: 'ficha-accion' }, accion));
// Mientras llega la primera respuesta: aparece solo si tarda (estilo.css).
export const cargando = () => el('p', { className: 'texto cargando', role: 'status' }, 'Cargando…');
// Dicho igual en el QR y en la hoja de votar. El corte va antes del verbo.
export const SIN_CONFIRMAR = 'Tu voto cuenta cuando\nconfirmemos tu entrada.';
export const porConfirmar = () => el('div', { className: 'confirmado por-confirmar' }, icono('clock'), 'Entrada por confirmar');
export const confirmado = t => el('div', { className: 'confirmado' }, icono('check'), t);
