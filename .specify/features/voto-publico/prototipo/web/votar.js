import { $, el, dibujo, encabezado, icono, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { alas, desde, dia } from './dominio/tiempo.js';
import { cara, estrella, nota, notaChica, SIN_CONFIRMAR } from './vista/obra.js';
const app = $('#app'), boleta = location.hash.slice(1); let elegido = 0, ultima = null, obra = null; // obra: la que se está votando dentro de un programa
const pintar = (...n) => app.replaceChildren(encabezado(), ...n.filter(Boolean));
// La misma hoja de calificar de la app, con estrellas enteras.
function hoja(d, cerrar) {
  const pista = el('div', { className: 'pv-question-hint' }), estrellas = el('div', { className: 'pv-stars-row', 'aria-hidden': 'true' });
  const guardar = el('button', { className: 'pv-btn-save', onclick: () => { guardar.textContent = 'Guardando…'; votar(elegido); } }, 'Guardar'), despues = el('button', { className: 'pv-btn-later', onclick: cerrar }, 'Después');
  const rango = el('input', { type: 'range', className: 'pv-range', min: 0, max: 5, step: 1, value: elegido, 'aria-label': 'Tu voto', oninput: () => { elegido = Number(rango.value); marcar(); } });
  const marcar = () => { estrellas.replaceChildren(...[1, 2, 3, 4, 5].map(n => estrella(n <= elegido)));
    pista.textContent = elegido ? `${elegido} de 5` : 'Deslizá sobre las estrellas'; pista.style.color = elegido ? 'var(--amber)' : 'var(--gray)';
    rango.setAttribute('aria-valuetext', pista.textContent); guardar.disabled = !elegido; };
  marcar();
  // El dedo elige la estrella que toca. El control de rango queda para el teclado y el lector de pantalla:
  // ocupa todo el ancho y, tocándolo, la quinta estrella daba 4.
  const tocar = e => { if (rango.disabled) return; const r = estrellas.getBoundingClientRect(); elegido = Math.min(5, Math.max(1, Math.ceil((e.clientX - r.left) / (r.width / 5)))); rango.value = elegido; marcar(); };
  const zona = el('div', { className: 'pv-stars-area', onpointerdown: e => { if (e.button) return; zona.setPointerCapture(e.pointerId); tocar(e); }, onpointermove: e => zona.hasPointerCapture(e.pointerId) && tocar(e) }, estrellas, rango);
  const ojo = icono('check', 'pv-poster-check'); ojo.firstElementChild.setAttribute('width', 9); ojo.firstElementChild.setAttribute('height', 9); ojo.firstElementChild.setAttribute('stroke', 'var(--white)');
  return [el('div', { className: 'pv-rating-overlay open', onclick: cerrar }), el('div', { className: 'pv-rating-sheet open', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Votar', tabIndex: -1, onkeydown: e => { if (e.key === 'Escape' && !guardar.textContent.endsWith('…')) cerrar(); } }, el('div', { className: 'pv-handle' }),
    el('div', { className: 'pv-header' }, el('div', { className: 'pv-poster-wrap' }, cara(d, 'pv-poster-img'), ojo),
      el('div', { className: 'mplan-ri' }, el('div', { className: 'ctx-eyebrow' }, icono('eye'), 'Vista'), el('h1', { className: 'pv-film-title' }, d.titulo),
        el('div', { className: 'pv-context' }, d.direccion), el('div', { className: 'pv-context' }, d.correo))),
    el('div', { className: 'pv-question' }, el('div', { className: 'pv-question-text' }, '¿Cuánto te gustó?'), pista),
    zona, el('div', { className: 'pv-actions' }, guardar, despues))];
}
const hasta = d => `hasta el ${dia(d.cierra)} ${alas(d.cierra)}`, aVotar = d => `Votá cada obra por separado,\n${hasta(d)}`;
// Un programa se escanea una vez y acá se vota obra por obra, las que la persona quiera.
function programa(d, abierta, mensaje, guardada) {
  const filas = d.obras.map(o => { const si = abierta && !o.en_otra;
    return el(si ? 'button' : 'div', { className: 'int-item', ...(si && { onclick: () => abrirla(o) }) }, cara(o, 'int-item-poster', ''), el('div', { className: 'int-item-info' },
      el('div', { className: 'int-item-title' }, el('span', { className: 'int-item-name' }, o.titulo)), o.direccion && el('div', { className: 'int-item-meta' }, o.direccion),
      (o.puntaje || si) && notaChica(o.puntaje ?? 0), o.en_otra && el('div', { className: 'int-item-meta' }, 'Ya votaste por esta obra.')), si && dibujo('chevronR', 'int-item-actions')); });
  const enfocar = o => filas[d.obras.indexOf(o)]?.focus({ preventScroll: true });
  const abrirla = o => { obra = o; elegido = o.puntaje || 0; for (const n of app.children) n.inert = true;
    app.append(...hoja({ ...o, correo: d.correo }, () => { obra = null; document.querySelectorAll('.pv-rating-overlay,.pv-rating-sheet').forEach(n => n.remove()); for (const n of app.children) n.inert = false; enfocar(o); }));
    const h = $('.pv-rating-sheet'); h.style.outline = 'none'; h.focus({ preventScroll: true }); };
  const y = scrollY; pintar(el('div', { className: 'ag-view visible programa' }, el('div', { className: 'bloque' }, el('h1', { className: 'pel-sheet-title' }, d.titulo),
    // Dos renglones siempre, para que la lista no salte al guardar.
    el('p', { className: 'texto estado', role: 'status' }, guardada && mensaje === aVotar(d) ? `Voto guardado. Podés cambiarlo\n${hasta(d)}` : mensaje), el('p', { className: 'texto' }, d.correo)), el('div', { className: 'filas' }, filas)));
  scrollTo(0, y); if (obra) { const o = obra; obra = null; enfocar(o); }
}
async function ver(aviso, abrir, guardada, conocida) {
  let d = conocida; if (!d) try { if (!ultima) pintar(cargando()); d = await pedir('boleta', { boleta }); } catch { d = ultima; } // sin red: lo último que se supo
  if (!d) return pintar(vacio('alert', 'Sin conexión', null, el('button', { className: 'empty-state-cta', onclick: () => ver(null, abrir) }, 'Reintentar')));
  if (d.error) return pintar(vacio('link', 'El enlace no funciona', 'Abrilo desde el mensaje que te enviamos.'));
  ultima = d; const sinEntrada = d.entrada === 'no', falta = (d.obras ? d.obras.some(o => o.puntaje) : d.puntaje) && d.entrada !== 'ok', abierta = d.estado === 'abierta' && !d.en_otra && !sinEntrada; elegido ||= d.puntaje || 0;
  const mensaje = aviso ?? (d.estado === 'cancelada' ? 'Función cancelada' : d.en_otra ? 'Ya votaste por esta obra.' : sinEntrada ? 'No registramos tu entrada.'
    : d.estado === 'espera' ? `Votá ${desde(d.abre)}` : falta ? SIN_CONFIRMAR : !abierta ? 'Votación cerrada'
    : d.obras ? aVotar(d)
    : d.puntaje ? `Podés cambiar tu voto\nhasta el ${dia(d.cierra)} ${alas(d.cierra)}` : `Hasta el ${dia(d.cierra)} ${alas(d.cierra)}`);
  if (d.obras) return programa(d, abierta, mensaje, guardada);
  const fondo = () => pintar(vacio(d.puntaje ? nota(d.puntaje) : 'star', d.titulo, mensaje, guardada && el('p', { className: 'empty-state-sub guardada', role: 'status' }, 'Voto guardado'), el('p', { className: 'empty-state-sub' }, d.correo),
    abierta && el('button', { className: d.puntaje ? 'empty-state-cta-sec' : 'empty-state-cta', onclick: mostrar }, d.puntaje ? 'Cambiar' : 'Votar')));
  const mostrar = () => { elegido ||= d.puntaje || 0; fondo(); for (const n of app.children) n.inert = true;
    app.append(...hoja(d, () => { elegido = d.puntaje || 0; fondo(); enfocar(); })); const h = $('.pv-rating-sheet'); h.style.outline = 'none'; h.focus({ preventScroll: true }); };
  const enfocar = () => $('.empty-state-cta,.empty-state-cta-sec')?.focus({ preventScroll: true }), estaba = $('.pv-rating-sheet');
  abierta && abrir && !falta ? mostrar() : fondo(); if (estaba) enfocar();
}
async function votar(n) {
  document.querySelectorAll('.pv-rating-sheet button,.pv-range').forEach(b => { b.disabled = true; });
  let r; try { r = await pedir('votar', { boleta: obra?.boleta ?? boleta, puntaje: n }); } catch { return ver('Sin conexión. Intentá de nuevo.', false, false, ultima); }
  if (r.ok && obra) { obra.puntaje = n; ultima.entrada = r.pendiente ? 'revisar' : 'ok'; return ver(undefined, false, true, ultima); }
  if (r.ok) { ultima = { ...ultima, puntaje: n, entrada: r.pendiente ? 'revisar' : 'ok' }; return ver(undefined, false, true); }
  // Algo cambió con la hoja abierta: la pantalla dice en qué quedó, sin invitar a reintentar lo que ya no se puede.
  const cambio = { cerrado: { estado: 'cerrada' }, cancelada: { estado: 'cancelada' }, ya_voto_obra: { en_otra: true }, sin_entrada: { entrada: 'no' } }[r.error];
  if (obra && r.error === 'ya_voto_obra') { obra.en_otra = true; return ver(undefined, false, false, ultima); }
  ultima = { ...ultima, ...cambio }; elegido = ultima.puntaje || 0;
  ver(r.error === 'sin_entrada' ? 'No registramos tu entrada.' : cambio || r.error === 'cerrado_aun' ? undefined : 'No se guardó. Intentá de nuevo.', false, false, obra ? ultima : undefined);
}
ver(null, true);
// Quien espera con la página abierta puede votar al llegar la hora, sin recargar.
alDia(() => { if (ultima?.estado === 'espera') ver(null, true); });
