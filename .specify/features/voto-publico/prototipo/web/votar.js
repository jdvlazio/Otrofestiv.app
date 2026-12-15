import { $, pedir, el, alas, desde, dia, encabezado, icono, boletaPoster, estrella, nota, vacio } from '/comun.js';
const app = $('#app'), boleta = location.hash.slice(1); let elegido = 0;
const pintar = (...n) => app.replaceChildren(encabezado(), ...n.filter(Boolean));
// La misma hoja de calificar de la app, con estrellas enteras.
function hoja(d, cerrar) {
  const pista = el('div', { className: 'pv-question-hint' }), estrellas = el('div', { className: 'pv-stars-row', 'aria-hidden': 'true' });
  const guardar = el('button', { className: 'pv-btn-save', onclick: () => votar(elegido) }, 'Guardar'), despues = el('button', { className: 'pv-btn-later', onclick: cerrar }, 'Después');
  const rango = el('input', { type: 'range', className: 'pv-range', min: 0, max: 5, step: 1, value: elegido, 'aria-label': 'Calificación', oninput: () => { elegido = Number(rango.value); marcar(); } });
  const marcar = () => { estrellas.replaceChildren(...[1, 2, 3, 4, 5].map(n => estrella(n <= elegido)));
    pista.textContent = elegido ? `${elegido} de 5` : 'Deslizá sobre las estrellas'; pista.style.color = elegido ? 'var(--amber)' : 'var(--gray)';
    rango.setAttribute('aria-valuetext', pista.textContent); guardar.disabled = !elegido; };
  marcar();
  const ojo = icono('check', 'pv-poster-check'); ojo.firstElementChild.setAttribute('width', 9); ojo.firstElementChild.setAttribute('height', 9); ojo.firstElementChild.setAttribute('stroke', 'var(--white)');
  return [el('div', { className: 'pv-rating-overlay open', onclick: cerrar }), el('div', { className: 'pv-rating-sheet open', role: 'dialog', 'aria-label': 'Calificar' }, el('div', { className: 'pv-handle' }),
    el('div', { className: 'pv-header' }, el('div', { className: 'pv-poster-wrap' }, boletaPoster(d.titulo, 'pv-poster-img'), ojo),
      el('div', { className: 'mplan-ri' }, el('div', { className: 'ctx-eyebrow' }, icono('eye'), 'Vista'), el('h1', { className: 'pv-film-title' }, d.titulo),
        el('div', { className: 'pv-context' }, d.direccion), el('div', { className: 'pv-context' }, `Pase de ${d.correo}`))),
    el('div', { className: 'pv-question' }, el('div', { className: 'pv-question-text' }, '¿La calificás?'), pista),
    el('div', { className: 'pv-stars-area' }, estrellas, rango), el('div', { className: 'pv-actions' }, guardar, despues))];
}
async function ver(aviso, abrir, guardada) {
  let d; try { d = await pedir('boleta', { boleta }); } catch { return pintar(vacio('alert', 'Sin conexión', null, el('button', { className: 'empty-state-cta', onclick: () => ver(null, abrir) }, 'Reintentar'))); }
  if (d.error) return pintar(vacio('link', 'El enlace no funciona', 'Abrilo desde el mensaje que te enviamos.'));
  const abierta = d.estado === 'abierta'; elegido ||= d.puntaje || 0;
  const mensaje = aviso ?? (d.estado === 'espera' ? `Calificá ${desde(d.abre)}` : d.estado === 'cancelada' ? 'Función cancelada' : !abierta ? 'Votación cerrada'
    : d.puntaje ? `Podés cambiar tu calificación\nhasta el ${dia(d.cierra)} ${alas(d.cierra)}` : `Hasta el ${dia(d.cierra)} ${alas(d.cierra)}`);
  const fondo = () => pintar(vacio(d.puntaje ? nota(d.puntaje) : 'star', d.titulo, mensaje, guardada && el('p', { className: 'empty-state-sub guardada', role: 'status' }, 'Calificación guardada'), el('p', { className: 'empty-state-sub' }, `Pase de ${d.correo}`),
    abierta && el('button', { className: d.puntaje ? 'empty-state-cta-sec' : 'empty-state-cta', onclick: mostrar }, d.puntaje ? 'Cambiar' : 'Calificar')));
  const mostrar = () => { elegido ||= d.puntaje || 0; fondo(); app.append(...hoja(d, () => { elegido = d.puntaje || 0; fondo(); })); };
  abierta && abrir ? mostrar() : fondo();
}
async function votar(n) {
  document.querySelectorAll('.pv-rating-sheet button,.pv-range').forEach(b => { b.disabled = true; });
  let r; try { r = await pedir('votar', { boleta, puntaje: n }); } catch { return ver('Sin conexión. Intentá de nuevo.'); }
  ver(r.ok ? (r.pendiente ? 'Falta confirmar tu entrada.' : undefined)
    : r.error === 'ya_voto_obra' ? 'Ya calificaste esta obra.' : r.error === 'sin_entrada' ? 'No registramos tu entrada.' : 'No se guardó. Intentá de nuevo.', false, r.ok && !r.pendiente);
}
ver(null, true);
