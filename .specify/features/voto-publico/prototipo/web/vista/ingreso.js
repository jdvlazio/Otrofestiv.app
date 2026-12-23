// Hoja de entrada de la app (.auth-sheet): se abre sobre la vista. Un solo campo y un solo botón; mientras espera, no se puede tocar dos veces.
import { el } from './base.js';
// Un email: teclado con @, sin mayúsculas ni corrector. No es type=email: en ese tipo el teléfono no deja corregir dónde va la barrita de escritura.
export const EMAIL = { type: 'text', inputMode: 'email', autocapitalize: 'none', autocorrect: 'off', spellcheck: false };
export const hojaDeIngreso = (titulo, sub, alEnviar, campo, error, boton, ...fin) => {
  const enviar = async e => { e.preventDefault(); const b = e.target.querySelector('.auth-send-btn'); if (b.disabled) return; b.disabled = true; b.textContent = 'Enviando…'; await alEnviar(); };
  return el('div', { className: 'auth-sheet open', style: 'display:flex' }, el('form', { className: 'auth-sheet-inner', onsubmit: enviar },
    el('h1', { className: 'auth-sheet-title' }, titulo), el('p', { className: 'auth-sheet-sub' }, sub), ...[campo].flat(),
    el('button', { className: 'auth-send-btn' }, boton), error && el('p', { className: 'auth-msg', role: 'alert' }, error), ...fin));
};
