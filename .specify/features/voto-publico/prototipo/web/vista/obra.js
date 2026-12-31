import { editorialFrame, posterAmbient } from '/src/view/helpers.js';
import { _posterForma, _sectionColor, makeMesaDeLuzSVG } from '/src/view/components.js';
import { el, icono, svg } from './base.js';
import { dia, hora } from '../dominio/tiempo.js';
import { mayus, pegar, sinEmoji } from '../dominio/palabras.js';
import { cambioDia, cambioHora, cambioSala } from '../dominio/jornada.js';
// La obra se dibuja como en la app: su afiche; un programa de cortos, con los afiches de sus obras; un fotograma, enmarcado; y sin nada de eso, la boleta con el título.
// Los dibujos se guardan: al refrescar la pantalla los afiches no parpadean.
const dibujos = new Map(), boletaDe = (f, clase, titulo) => el('img', { className: clase, alt: '', src: _posterForma({ forma: 'boleta', title: titulo, accent: _sectionColor(f.seccion) }) });
const foto = (src, alFallar, props) => el('img', { alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', ...props, onerror: alFallar, src });
export function cara(f, clase, titulo = f.titulo) {
  const k = JSON.stringify([f.id, clase, titulo, f.afiche, f.piezas?.length]); if (dibujos.has(k)) return dibujos.get(k);
  let n; const caer = () => { const b = boletaDe(f, clase, f.titulo); dibujos.set(k, b); n.replaceWith(b); };
  if (f.piezas?.length > 1) { n = el('div', { className: clase, 'aria-hidden': 'true' });
    n.innerHTML = makeMesaDeLuzSVG({ accent: _sectionColor(f.seccion), semilla: f.titulo, modules: f.piezas.map(p => ({ kind: !p.src ? 'nada' : p.foto ? 'foto' : 'afiche', src: p.src, title: p.t })) }); }
  else if (f.afiche && f.foto) { n = el('div', { className: `${clase} poster-ed`, 'aria-hidden': 'true' });
    n.innerHTML = editorialFrame({ src: f.afiche }); n.style.setProperty('--ed-accent', _sectionColor(f.seccion));
    for (const i of n.querySelectorAll('img')) { i.referrerPolicy = 'no-referrer'; i.onload = () => { i.style.opacity = i.className === 'ed-still' ? 1 : ''; }; i.onerror = caer; } }
  else n = f.afiche ? foto(f.afiche, caer, { className: clase }) : boletaDe(f, clase, titulo);
  dibujos.set(k, n); return n;
}
// Estrella de la hoja de calificar (sheets-controller.js, _pvStarSVG); la vacía usa opacity como atributo por la CSP.
export const estrella = llena => svg('pv-star', `<svg width="34" height="34" viewBox="0 0 24 24"${llena ? '' : ' opacity=".15"'}><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" fill="${llena ? 'var(--amber)' : 'none'}" stroke="var(--amber)" stroke-width="1.75" stroke-linejoin="round"/></svg>`);
// La calificación ya dada, siempre en estrellas: grandes en la hoja, chicas (las del Diario) en una lista.
const CINCO = [1, 2, 3, 4, 5], leida = (clase, n, hijos) => el('div', { className: clase, role: 'img', 'aria-label': n ? `Tu voto: ${n} de 5` : 'Sin votar' }, hijos);
export const nota = n => leida('pv-stars-row nota', n, CINCO.map(i => estrella(i <= n)));
// Como en la app: solo las estrellas dadas; sin votar, una en contorno que invita.
export const notaChica = n => leida('dw-stars', n, n ? CINCO.slice(0, n).map(() => icono('starFill', 'dw-star')) : icono('star', 'dw-star'));
// La obra con el orden de la ficha de la app (pel-sheet): qué vi, de quién, cuándo, dónde y en qué va; debajo, a todo el ancho, solo la acción.
// La luz sale del afiche, con el mismo muestreo de la ficha de la app.
const luz = c => `linear-gradient(180deg,rgba(${c},.34) 0,rgba(${c},.12) 160px,transparent 320px)`;
export const ambiente = (n, f) => { if (f.afiche) posterAmbient(f.afiche, _sectionColor(f.seccion), c => c && n.style.setProperty('--luz', luz(c))); return n; };
// Dónde y cuándo era una función movida: solo lo que cambió.
export const antesEra = f => [cambioHora(f) && `${cambioDia(f) ? `${dia(f.antes.inicio)}, ` : ''}${hora(f.antes.inicio)}`, cambioSala(f) && f.antes.sala].filter(Boolean).join(' · ');
// Lo que la app dice de la obra, para quien coordina y quien está en la puerta. En una función doble solo va lo que es de las dos: cuánto dura todo.
const unir = l => l.filter(Boolean).join('\u00a0· '), dura = f => f.dura && `${f.dura}\u00a0min`;
const lineas = f => 'propio' in f && f.propio !== f.titulo ? [['pel-sheet-flags-dur', dura(f)]]
  : [['pel-sheet-flags-dur', unir([f.datos?.banderas, dura(f)])], ['pel-sheet-metaline', unir([f.direccion, f.datos?.genero, f.datos?.anio])],
    ['pel-sheet-metaline', 'propio' in f && !f.titulo.startsWith(sinEmoji(f.seccion)) && sinEmoji(f.seccion)]];
export const ficha = (f, grande, estado, accion) => el('article', { className: `ficha${grande ? ' grande' : ''}` },
  // Regla de la ficha: si el título está al lado, el afiche generado no lo repite.
  cara(f, 'pel-sheet-poster', grande ? '' : f.titulo),
  el('div', { className: 'pel-sheet-meta' }, el('h3', { className: 'pel-sheet-title' }, f.titulo),
    lineas(f).map(([className, t]) => t && el('div', { className }, t)),
    el('div', { className: 'ficha-funcion' }, el('div', { className: 'ficha-hora' }, `${mayus(dia(f.inicio))} · ${hora(f.inicio)}`), el('div', { className: 'ficha-sala' }, icono('pin'), pegar(f.sala)),
      f.antes && el('p', { className: 'texto' }, `Antes: ${antesEra(f)}`)), [estado].flat().some(Boolean) && el('div', { className: 'ficha-estado' }, estado), !grande && accion),
  grande && accion && el('div', { className: 'ficha-accion' }, accion));
// Dicho igual en el QR y en la hoja de votar. El corte va antes del verbo.
export const SIN_CONFIRMAR = 'Tu voto cuenta cuando\nconfirmemos tu entrada.';
export const confirmado = t => el('div', { className: 'confirmado' }, icono('check'), t);
