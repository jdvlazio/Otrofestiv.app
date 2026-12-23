// La puerta del equipo: con sesión, derecho a su modo; sin sesión, email y código, como en la app.
import { $, cargando, el, encabezado, vacio, vista } from './vista/base.js';
import { EMAIL, hojaDeIngreso } from './vista/ingreso.js';
import { entrar, mandarCodigo, rolesDeAhora } from './datos/acceso.js';
import { abrirCuenta, direccion } from './cuenta.js';
import { C, falla } from './textos/cuenta.js';

const app = $('#app'), pintar = (...n) => app.replaceChildren(encabezado(), ...n);
let correo = '';
const cancelar = () => el('button', { type: 'button', className: 'auth-cancel', onclick: () => { location.href = '/'; } }, C.cancelar);

function pedirEmail(error) {
  const campo = el('input', { className: 'auth-email-inp', ...EMAIL, autocomplete: 'email', placeholder: C.email, required: true, value: correo, 'aria-label': C.tuEmail });
  pintar(hojaDeIngreso(C.entrar, C.entrarQue, async () => { correo = campo.value.trim().toLowerCase(); const r = await mandarCodigo(correo); r.error ? pedirEmail(falla(r.error)) : pedirCodigo(); }, campo, error, C.enviar, cancelar()));
}
function pedirCodigo(error) {
  const campo = el('input', { className: 'pin-display auth-email-inp', inputMode: 'numeric', autocomplete: 'one-time-code', required: true, 'aria-label': C.codigo,
    oninput: () => { campo.value = campo.value.replace(/\D/g, '').slice(0, 8); } });
  const confirmar = async () => { const r = await entrar(correo, campo.value); if (r.error) return pedirCodigo(falla(r.error)); r.roles.length ? elegir({ correo, roles: r.roles }) : sinEquipo(correo); };
  pintar(hojaDeIngreso(C.revisa, C.revisaQue(correo), confirmar, campo, error, C.confirmar, el('button', { type: 'button', className: 'auth-cancel', onclick: () => pedirEmail() }, C.cancelar)));
  campo.focus();
}
const sinEquipo = quien => pintar(vista(vacio('user', C.sinEquipo, C.sinEquipoQue(quien), el('button', { className: 'empty-state-cta', onclick: () => { correo = ''; pedirEmail(); } }, C.otroEmail))));
// Con un solo modo no se pregunta. replace: «atrás» no vuelve a esta puerta.
function elegir(c) { if (!c.roles.length) return sinEquipo(c.correo); if (c.roles.length === 1) return location.replace(direccion(c.roles[0])); pintar(); abrirCuenta(null); }

pintar(cargando());
const c = await rolesDeAhora(); c ? elegir(c) : pedirEmail();
