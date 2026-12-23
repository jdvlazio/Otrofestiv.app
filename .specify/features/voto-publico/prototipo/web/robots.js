// Control antirobots de la inscripción (Cloudflare Turnstile). Casi nadie lo ve: solo aparece si hace falta tocar una casilla.
// Ninguna otra página lo carga. El programa de Cloudflare no se copia: tiene que venir de su dirección.
import { el } from './vista/base.js';
// La clave pública la pone el servidor o compilar.mjs. Vacía: sin control.
const CLAVE = '';
let carga, quitar = () => {};
const cargar = () => carga ??= new Promise((bien, mal) => { const s = el('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', onload: bien, onerror: () => { carga = null; s.remove(); mal(); } }); document.head.append(s); });

// caja: dónde aparece la casilla. prueba(): la espera, o null si no se pudo. quitar(): al dejar la pantalla.
// alTocar(sí/no): mientras falte tocar la casilla, para que el botón no diga que está enviando.
export function control(alTocar) {
  quitar(); if (!CLAVE) return { caja: null, prueba: async () => undefined, quitar };
  const caja = el('div', { className: 'control' }); const casilla = si => { tocar = si; if (si) caja.classList.add('a-la-vista'); if (!esperando) alTocar(si); };
  let esperando = false, valor = null, tocar = false, muerta = false, id, avisar = () => {};
  const llega = v => { valor = v; avisar(); };
  const poner = () => cargar().then(() => { if (muerta) return; id = window.turnstile.render(caja, { sitekey: CLAVE, action: 'codigo', theme: 'dark', size: 'flexible', language: 'es', appearance: 'interaction-only',
    callback: llega, 'expired-callback': () => { valor = null; }, 'error-callback': () => { llega(null); return true; },
    'before-interactive-callback': () => casilla(true), 'after-interactive-callback': () => casilla(false) }); }).catch(() => llega(null));
  poner();
  quitar = () => { muerta = true; if (id) window.turnstile.remove(id); id = null; };
  return { caja, quitar, prueba: () => valor ? Promise.resolve(valor) : new Promise(r => {
    esperando = true;
    // Con la casilla a la vista se espera a la persona; si no, 10 segundos.
    const reloj = setInterval(() => { if (!tocar && Date.now() > fin) avisar(); }, 250), fin = Date.now() + 10000;
    avisar = () => { clearInterval(reloj); avisar = () => {}; r(valor); };
  }) };
}
