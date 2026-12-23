import { editorialFrame } from '/src/view/helpers.js';
import { ICONS, _posterForma, _sectionColor, makeMesaDeLuzSVG } from '/src/view/components.js';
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
export const hora = d => new Date(d).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }); // 24 horas, como la app
export const alas = d => `${/^01:/.test(hora(d)) ? 'a la' : 'a las'} ${hora(d)}`, desde = d => `desde ${alas(d).slice(2)}`;
export const dia = d => new Date(d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', timeZone: tz });
// Si el teléfono no deja guardar, queda en memoria mientras la página siga abierta; poner avisa con false.
const memoria = new Map();
export const cajon = { leer(k) { if (memoria.has(k)) return memoria.get(k); try { return localStorage.getItem(k); } catch { return null; } }, poner(k, v) { try { localStorage.setItem(k, v); memoria.delete(k); return true; } catch { memoria.set(k, v); return false; } } };

// ── Piezas de la app: mismas clases y mismos dibujos que index.html y src/view ──
const svg = (clase, marca) => { const n = el('span', { className: clase, 'aria-hidden': 'true' }); n.innerHTML = marca; return n; };
// El doble check es de Lucide (check-check) y la app todavía no lo tiene.
// Los dos últimos son los de la barra de la app: la película de «Programa» y el embudo de «Sección».
const DIBUJOS = { ...ICONS, programa: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>', embudo: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 01-.659 1.591l-5.432 5.432a2.25 2.25 0 00-.659 1.591v2.927a2.25 2.25 0 01-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 00-.659-1.591L3.659 7.409A2.25 2.25 0 013 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0112 3z"/></svg>', checkDoble: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>' };
export const icono = (nombre, clase = 'icono') => svg(clase, DIBUJOS[nombre]);
// El dibujo suelto, como lo pone la app dentro de sus bandas, avisos y botones.
export const dibujo = (nombre, clase) => { const n = icono(nombre).firstElementChild; n.setAttribute('aria-hidden', 'true'); if (clase) n.classList.add(...clase.split(' ')); return n; };
export const encabezado = (festival, fechas) => el('header', { className: 'topbar' }, el('div', { className: 'hdr' },
  el('div', { className: 'hdr-top' }, el('div', { className: 'hdr-wordmark' }, 'Otro', el('span', {}, 'festiv'))),
  festival && el('div', { className: 'hdr-fest-bar' }, el('div', { className: 'hdr-fest-selector' }, el('div', { className: 'hdr-fest-left' },
    el('div', { className: 'hdr-fest-dot' }), el('div', { className: 'hdr-fest-namedate' }, el('span', { className: 'hdr-fest-name' }, festival)),
    fechas && el('span', { className: 'hdr-fest-dates' }, fechas))))));
export const vista = (...n) => el('div', { className: 'ag-view visible' }, ...n);
export const seccion = (nombre, titulo, ...fin) => el('h2', { className: 'sec-hdr' }, dibujo(nombre), titulo, ...fin);
// La obra se dibuja como en la app: su afiche; un programa de cortos, con los afiches de sus obras; un fotograma, enmarcado; y sin nada de eso, la boleta con el título.
// Los dibujos se guardan: al refrescar la pantalla los afiches no parpadean.
const dibujos = new Map(), boletaDe = (f, clase, titulo) => el('img', { className: clase, alt: '', src: _posterForma({ forma: 'boleta', title: titulo, accent: _sectionColor(f.seccion) }) });
const foto = (src, alFallar, props) => el('img', { alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', ...props, onerror: alFallar, src });
export function cara(f, clase, titulo = f.titulo) {
  const k = JSON.stringify([f.id, clase, titulo, f.afiche, f.piezas?.length]); if (dibujos.has(k)) return dibujos.get(k);
  let n; const caer = () => { const b = boletaDe(f, clase, f.titulo); dibujos.set(k, b); n.replaceWith(b); };
  if (f.piezas?.length > 1) { n = el('div', { className: clase, 'aria-hidden': 'true' }); n.innerHTML = makeMesaDeLuzSVG({ accent: _sectionColor(f.seccion), semilla: f.titulo, modules: f.piezas.map(p => ({ kind: !p.src ? 'nada' : p.foto ? 'foto' : 'afiche', src: p.src, title: p.t })) }); }
  else if (f.afiche && f.foto) { n = el('div', { className: `${clase} poster-ed`, 'aria-hidden': 'true' }); n.innerHTML = editorialFrame({ src: f.afiche }); n.style.setProperty('--ed-accent', _sectionColor(f.seccion)); for (const i of n.querySelectorAll('img')) { i.referrerPolicy = 'no-referrer'; i.onload = () => { i.style.opacity = i.className === 'ed-still' ? 1 : ''; }; i.onerror = caer; } }
  else n = f.afiche ? foto(f.afiche, caer, { className: clase }) : boletaDe(f, clase, titulo);
  dibujos.set(k, n); return n;
}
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
  cara(f, 'pel-sheet-poster', grande ? '' : f.titulo),
  el('div', { className: 'pel-sheet-meta' }, el('h3', { className: 'pel-sheet-title' }, f.titulo), f.direccion && el('div', { className: 'pel-sheet-metaline' }, f.direccion),
    el('div', { className: 'ficha-funcion' }, el('div', { className: 'ficha-hora' }, `${mayus(dia(f.inicio))} · ${hora(f.inicio)}`), el('div', { className: 'ficha-sala' }, icono('pin'), f.sala), f.antes && el('p', { className: 'texto' }, `Antes: ${[+new Date(f.antes.inicio) !== +new Date(f.inicio) && `${dia(f.antes.inicio) === dia(f.inicio) ? '' : `${dia(f.antes.inicio)}, `}${hora(f.antes.inicio)}`, f.antes.sala !== f.sala && f.antes.sala].filter(Boolean).join(' · ')}`)), estado && el('div', { className: 'ficha-estado' }, estado), !grande && accion),
  grande && accion && el('div', { className: 'ficha-accion' }, accion));
// Mientras llega la primera respuesta: aparece solo si tarda (estilo.css).
export const cargando = () => el('p', { className: 'texto cargando', role: 'status' }, 'Cargando…');
// Dicho igual en el QR y en la hoja de votar. El corte va antes del verbo.
export const SIN_CONFIRMAR = 'Tu voto cuenta cuando\nconfirmemos tu entrada.';
export const porConfirmar = () => el('div', { className: 'confirmado por-confirmar' }, icono('clock'), 'Entrada por confirmar');
export const confirmado = t => el('div', { className: 'confirmado' }, icono('check'), t);
