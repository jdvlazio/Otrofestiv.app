// La Cuenta de la app (.auth-sheet), con los modos de esa persona. Es la misma hoja en la app y en las páginas del equipo.
import { dibujo, el } from './base.js';
import { C } from '../textos/cuenta.js';

const ICONO = { asistente: 'user', coordinador: 'list', voluntario: 'scanLine' };
const fila = ({ rol, nombre }, activo, alTocar) => el('button', { className: `modo${activo ? ' on' : ''}`, 'aria-current': activo ? 'true' : 'false', onclick: alTocar },
  dibujo(ICONO[rol]), el('span', { className: 'modo-rol' }, C.modos[rol]), nombre && el('span', { className: 'modo-festival' }, nombre), activo && dibujo('check', 'modo-si'));

// activo: el { rol, festival } de esta página, o null si todavía no eligió.
export function abrirHojaDeCuenta({ correo, roles, activo, ir, salir }) {
  const app = document.querySelector('#app'), antes = document.activeElement, esta = r => activo?.rol === r.rol && activo.festival === r.festival;
  const cerrar = () => { fondo.remove(); app.inert = false; if (antes?.isConnected) antes.focus(); };
  const nota = el('p', { className: 'auth-msg', role: 'alert' }), avisar = n => { if (n) nota.textContent = C.sinSubir(n); return n; };
  const tocar = r => async () => esta(r) ? cerrar() : avisar(await ir(r)), asistente = { rol: 'asistente' };
  const alSalir = async () => { boton.disabled = true; boton.textContent = C.cerrando; if (avisar(await salir())) { boton.disabled = false; boton.textContent = C.salirIgual; } };
  const boton = el('button', { className: 'auth-signout-btn', onclick: alSalir }, C.cerrarSesion);
  const cuerpo = el('div', { className: 'auth-sheet-inner', tabIndex: -1 }, el('h2', { className: 'auth-sheet-title' }, C.cuenta), el('div', { className: 'auth-sheet-sub quien' }, correo),
    el('div', { className: 'modos' }, fila(asistente, false, tocar(asistente)), roles.map(r => fila(r, esta(r), tocar(r)))),
    nota, boton, el('button', { className: 'auth-cancel', onclick: () => activo ? cerrar() : ir(asistente) }, C.cancelar));
  const fondo = el('div', { className: 'auth-sheet open', style: 'display:flex', role: 'dialog', 'aria-modal': 'true', 'aria-label': C.cuenta,
    onclick: e => activo && e.target === fondo && cerrar(), onkeydown: e => activo && e.key === 'Escape' && cerrar() }, cuerpo);
  document.body.append(fondo); app.inert = true; cuerpo.focus({ preventScroll: true });
}
