// Con qué entra cada página del equipo: en otrofestiv.app/equipo/, con la cuenta; en las páginas de antes, con la clave de su enlace.
import { cajon } from './cajon.js';
import { pedir, pedirCuenta } from './red.js';

// La misma llave que deja la app al abrir la Cuenta (src/controller/equipo.js): { sesion, roles, correo, app }.
const LLAVE = 'otrofestiv_equipo', CERRAR = 'otrofestiv_equipo_cerrar';
export const CON_CUENTA = location.pathname.startsWith('/equipo/');
export const FESTIVAL = new URLSearchParams(location.search).get('f') ?? '';
const enlace = location.hash.slice(1);

export function leerCuenta() { try { const c = JSON.parse(cajon.leer(LLAVE) || 'null'); return c?.sesion && Array.isArray(c.roles) ? c : null; } catch { return null; } }
// Sin sesión tampoco queda lo que se veía del festival. La app hace lo mismo al cerrar la suya (storage.setEquipo).
const PANEL = 'voto.coord.';
export const olvidarPaneles = () => cajon.olvidar(PANEL);
const guardarCuenta = c => { cajon.poner(LLAVE, c ? JSON.stringify(c) : ''); if (!c?.sesion) olvidarPaneles(); };
// Se lee en cada pedido: si la sesión se renovó en otra pestaña, sirve la nueva. Si ahí entró otra persona, esta página no actúa en su nombre: empieza de nuevo. Sin sesión no se recarga: el servidor contesta que no y la página lo dice.
const MIO = leerCuenta()?.correo;
export function credencial(nombre) {
  if (!CON_CUENTA) return { [nombre]: enlace };
  const c = leerCuenta(), otra = c && c.correo !== MIO; if (otra) location.reload();
  return { sesion: c && !otra ? c.sesion : '', festival: FESTIVAL };
}
// Lo escaneado se guarda por persona y festival, no por sesión: al volver a entrar, lo que faltaba subir sigue ahí.
export const cajaDelLector = () => CON_CUENTA ? `voto.lector.${FESTIVAL}.${MIO ?? ''}` : `voto.lector.${enlace}`;

// Lo último que vio quien coordina, por persona y festival. Solo con cuenta: ahí hay una sesión que lo borra al cerrarse.
export const cajaDelPanel = () => CON_CUENTA && MIO ? `${PANEL}${FESTIVAL}.${MIO}` : '';

const sinRed = e => ({ error: e.servidor ? 'servidor' : 'red' });
// Los permisos de ahora. Sin red quedan los últimos que se supieron; una sesión vencida se olvida.
export async function rolesDeAhora() {
  const c = leerCuenta(); if (!c) return null;
  const r = await pedir('equipo/roles', { sesion: c.sesion }).catch(sinRed);
  if (r.roles) { const nueva = { ...c, roles: r.roles }; guardarCuenta(nueva); return nueva; }
  if (r.error === 'red' || r.error === 'servidor') return c;
  guardarCuenta(c.app ? { app: true, correo: c.correo } : null); return null; // que venía de la app se recuerda, para cerrar también allá
}
const vinoDeLaApp = correo => { try { const c = JSON.parse(cajon.leer(LLAVE) || 'null'); return !!c?.app && c.correo === correo; } catch { return false; } };
export const mandarCodigo = correo => pedirCuenta('otp', { email: correo, create_user: true }).then(r => r.bien ? {} : { error: r.estado === 429 ? 'espera' : r.estado < 500 ? 'correo' : 'servidor' }, sinRed);
// La cuenta de Otrofestiv dice de quién es el email; de ahí sale la sesión del equipo, que solo sirve para esto. La otra se cierra: acá no hace falta.
export async function entrar(correo, codigo) {
  const v = await pedirCuenta('verify', { type: 'email', email: correo, token: codigo }, null, 30e3).catch(sinRed);
  if (v.error && !v.estado) return v;
  if (!v.access_token) return { error: v.estado >= 500 ? 'servidor' : v.estado === 429 ? 'espera' : 'codigo' };
  let r; try { r = await pedir('equipo/entrar', { token: v.access_token }, 15e3); } catch (e) { r = sinRed(e); }
  pedirCuenta('logout?scope=local', {}, v.access_token).catch(() => {});
  if (r.sesion) guardarCuenta({ sesion: r.sesion, roles: r.roles, correo, app: vinoDeLaApp(correo) });
  return r;
}
// Si se llegó desde la app, también se cierra ahí: la app ve la marca al abrir y termina de cerrar su sesión.
export async function cerrarSesion() {
  const c = leerCuenta(); if (!c) return '/equipo/';
  await pedir('equipo/salir', { sesion: c.sesion }).catch(() => {}); guardarCuenta(null);
  if (c.app) cajon.poner(CERRAR, '1');
  return c.app ? '/' : '/equipo/';
}
