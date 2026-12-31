// Email y código del público: lo usan el QR (para entrar con un email que ya tenía QR) y la hoja de votar (para confirmarlo la primera vez).
import { $, el, encabezado } from './vista/base.js';
import { pedir } from './datos/red.js';
import { parecido } from './dominio/correo.js';
import { cajon } from './datos/cajon.js';
import { EMAIL, hojaDeIngreso as hoja } from './vista/ingreso.js';
import { control } from './robots.js';
export const enviar = (r, b, plazo) => pedir(r, b, plazo).catch(e => ({ error: e.servidor ? 'servidor' : 'red' }));
export const SIN_RED = 'Sin conexión. Intentá de nuevo.', NO_SE_PUDO = 'No se pudo. Intentá de nuevo.';
export const noSalio = e => e === 'red' ? SIN_RED : NO_SE_PUDO;
// La página se recarga sola mientras la persona busca el código en su email: por diez minutos vuelve a la misma pantalla.
const ESPERA = 'voto.codigo';
export const enEspera = () => { try { const x = JSON.parse(cajon.leer(ESPERA) || 'null'); return Date.now() - x?.t < 6e5 && x.correo ? x : null; } catch { return null; } };
// La sesión nueva se elige acá y se guarda antes de pedirla: si la respuesta se pierde, la de antes ya no abre y esta sí.
const NUEVA = 'voto.nueva', proponer = () => { let x = cajon.leer(NUEVA); if (!x) { x = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_'); cajon.poner(NUEVA, x); } return x; };
// El servidor no reconoce la sesión: si la propuesta quedó viva, es esa. Se pregunta antes de reemplazar nada. Devuelve la sesión, '' si no sirve, o null si no hubo cómo saberlo.
export const olvidarNueva = () => cajon.poner(NUEVA, '');
export async function rescatar() {
  const x = cajon.leer(NUEVA); if (!x) return ''; const s = cajon.leer('voto.sesion'), hoy = s ? await enviar('pase', { sesion: s }) : {};
  if (hoy.qr) return ''; if (hoy.error === 'red' || hoy.error === 'servidor') return null; // La de este teléfono sirve, o no hay cómo saberlo: no se toca.
  const d = await enviar('pase', { sesion: x });
  if (d.qr) { cajon.poner('voto.sesion', x); cajon.poner('voto.pase', JSON.stringify(d)); } else if (d.error === 'red' || d.error === 'servidor') return null;
  olvidarNueva(); return d.qr ? x : '';
}
const falta = m => m > 60 ? `${Math.ceil(m / 60)} h` : `${m} min`, chico = (t, onclick) => el('button', { type: 'button', className: 'auth-cancel', onclick }, t);

// titulo, sub: qué dice arriba. boton: el que termina. volver: [texto, qué hace], si hay a dónde. guardar: lo que hay que recordar si la página se recarga.
// alEntrar(sesión): el email ya es de esta persona.
export function conEmail({ titulo, sub, boton, volver, guardar, alEntrar, arriba, color }) {
  let correo = '', seguro = '';
  const pintar = x => {
    const h = x.firstElementChild; if (arriba) { x.classList.add('hilo'); h.prepend(arriba()); color(h); }
    $('#app').replaceChildren(encabezado(), x); };
  const salida = () => volver && chico(volver[0], () => { cajon.poner(ESPERA, ''); volver[1](); });
  function pedirEmail(error, ...mas) {
    cajon.poner(ESPERA, '');
    const humano = control(si => { const b = $('.auth-send-btn'); if (b) b.disabled = si; });
    const campo = el('input', { className: 'auth-email-inp', ...EMAIL, autocomplete: 'email', placeholder: 'Tu email', required: true, value: correo, 'aria-label': 'Tu email' });
    const alEnviar = async () => {
      correo = campo.value;
      // Un email parecido a uno conocido se pregunta una vez; si está bien así, el segundo toque lo envía.
      const quiso = seguro !== correo && parecido(correo); seguro = correo;
      if (quiso) return pedirEmail(`¿Quisiste decir ${quiso}?`, chico('Sí, corregir', () => { correo = quiso; pedirEmail(); }));
      const robots = await humano.prueba();
      const r = robots === null ? { error: navigator.onLine ? 'robot' : 'red' } : await enviar('codigo', { correo, robots }); humano.quitar();
      if (r.ok) return pedirCodigo();
      if (r.error === 'espera') return pedirCodigo(`Ya te enviamos un código. Podés pedir otro en ${r.segundos} s.`);
      if (r.error === 'limite') return r.vigente ? pedirCodigo(`Usá el último código enviado. Podés pedir otro en ${falta(r.minutos)}.`) : pedirEmail(`No podemos enviarte un código ahora. Probá en ${falta(r.minutos)}.`);
      pedirEmail(['red', 'servidor', 'robot', 'envio'].includes(r.error) ? noSalio(r.error) : 'Revisá tu email.');
    };
    pintar(hoja(titulo, sub, alEnviar, [campo, humano.caja], error, 'Enviar código', ...mas, salida(), el('p', { className: 'texto' }, 'Solo usamos tu email para\u00a0tu voto.')));
  }
  function pedirCodigo(error) {
    cajon.poner(ESPERA, JSON.stringify({ ...guardar, correo, t: Date.now() }));
    const campo = el('input', { className: 'pin-display auth-email-inp', inputMode: 'numeric', autocomplete: 'one-time-code', required: true, 'aria-label': 'Código',
      oninput: () => { campo.value = campo.value.replace(/\D/g, '').slice(0, 6); } });
    const alEnviar = async () => {
      // Con señal lenta se espera más: soltarlo antes de la respuesta obligaba a escribirlo otra vez.
      const r = await enviar('entrar', { correo, codigo: campo.value, sesion: cajon.leer('voto.sesion') || undefined, nueva: proponer() }, 30e3);
      if (r.error === 'intentos') return pedirEmail('Demasiados intentos. Pedí otro código.');
      if (!r.sesion) return pedirCodigo(r.error === 'codigo' ? 'Código incorrecto o expirado. Intentá de nuevo.' : noSalio(r.error));
      cajon.poner(ESPERA, ''); cajon.poner(NUEVA, ''); cajon.poner('voto.sesion', r.sesion); await alEntrar(r.sesion);
    };
    pintar(hoja('Ingresá el código', `Lo enviamos a\u00a0${correo}. Si no lo ves, buscalo en\u00a0spam.`, alEnviar, campo, error, boton, chico('No me llegó', () => pedirEmail('Revisá que tu email esté bien escrito.'))));
    campo.focus();
  }
  const x = enEspera(); if (x && x.boleta === guardar?.boleta) { correo = x.correo; pedirCodigo(); } else pedirEmail();
}
