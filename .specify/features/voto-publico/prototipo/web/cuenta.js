// Lo que comparten las páginas del equipo: a qué dirección va cada modo y qué hace la inicial de arriba.
import { conCuenta } from './vista/base.js';
import { abrirHojaDeCuenta } from './vista/cuenta.js';
import { cerrarSesion, CON_CUENTA, FESTIVAL, leerCuenta, rolesDeAhora } from './datos/acceso.js';
import { C } from './textos/cuenta.js';

const PAGINA = { coordinador: 'coordinador.html', voluntario: 'lector.html' };
export const direccion = ({ rol, festival }) => PAGINA[rol] ? `/equipo/${PAGINA[rol]}?f=${encodeURIComponent(festival)}` : '/';
// Quien escanea puede tener lecturas sin subir: antes de irse se suben, y si no se puede, se avisa una vez. Devuelve cuántas faltan, o nada si ya se va.
let faltan = null, avisado = false;
const siNoFalta = irse => async r => { const n = !avisado && faltan ? await faltan() : 0; if (n) { avisado = true; return n; } irse(r); };
const ir = siNoFalta(r => { location.href = direccion(r); }), salir = siNoFalta(async () => location.replace(await cerrarSesion()));
export function abrirCuenta(activo) {
  const c = leerCuenta(); if (!c) return location.replace('/equipo/');
  abrirHojaDeCuenta({ correo: c.correo, roles: c.roles, activo, ir, salir });
}
// Prepara la inicial y devuelve el nombre del festival. Sin sesión, a entrar.
export function prepararCuenta(rol, pendientes) {
  faltan = pendientes;
  if (!CON_CUENTA) return null;
  const c = leerCuenta(); if (!c) { location.replace('/equipo/'); return null; }
  conCuenta(c.correo, C.cuenta, () => abrirCuenta({ rol, festival: FESTIVAL })); rolesDeAhora();
  return c.roles.find(r => r.rol === rol && r.festival === FESTIVAL)?.nombre;
}
