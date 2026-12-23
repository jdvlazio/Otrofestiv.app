import { $, el, encabezado, vista, seccion, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { alas, desde, dia } from './dominio/tiempo.js';
import { cajon } from './datos/cajon.js';
import { ficha, confirmado, porConfirmar, notaChica, SIN_CONFIRMAR } from './vista/obra.js';
import { control } from './robots.js';
import qrcode from '/qrcode.js';
const app = $('#app'); let correo = '', ultimo = '', pidiendo = false;
const enviar = (r, b, plazo) => pedir(r, b, plazo).catch(() => ({ error: 'red' })), SIN_RED = 'Sin conexión. Intentá de nuevo.', NO_SE_PUDO = 'No se pudo. Intentá de nuevo.';
const falta = m => m > 60 ? `${Math.ceil(m / 60)} h` : `${m} min`;
const pintar = (...n) => app.replaceChildren(...n);

// Hoja de entrada de la app: se abre sobre la vista.
const hoja = (titulo, sub, alEnviar, campo, error, boton, ...fin) => el('div', { className: 'auth-sheet open', style: 'display:flex' }, el('form', { className: 'auth-sheet-inner', onsubmit: async e => { e.preventDefault(); const b = e.target.querySelector('.auth-send-btn'); if (b.disabled) return; b.disabled = true; b.textContent = 'Enviando…'; await alEnviar(); } },
  el('h1', { className: 'auth-sheet-title' }, titulo), el('p', { className: 'auth-sheet-sub' }, sub), ...[campo].flat(), el('button', { className: 'auth-send-btn' }, boton), error && el('p', { className: 'auth-msg', role: 'alert' }, error), ...fin));
function inscripcion(error) {
  const humano = control(si => { const b = $('.auth-send-btn'); if (b) b.disabled = si; });
  const campo = el('input', { className: 'auth-email-inp', type: 'email', autocomplete: 'email', placeholder: 'Tu email', required: true, value: correo, 'aria-label': 'Tu email' });
  pintar(encabezado(), hoja('Tu voto cuenta.', 'Un solo QR para todos los festivales.', async () => { correo = campo.value; const robots = await humano.prueba();
    const r = robots === null ? { error: navigator.onLine ? 'robot' : 'red' } : await enviar('codigo', { correo, robots }); humano.quitar();
    r.ok ? codigo() : r.error === 'espera' ? codigo(`Ya te enviamos un código. Podés pedir otro en ${r.segundos} s.`) : r.error === 'limite' ? r.vigente ? codigo(`Usá el último código enviado. Podés pedir otro en ${falta(r.minutos)}.`) : inscripcion(`No podemos enviarte un código ahora. Probá en ${falta(r.minutos)}.`) : inscripcion(r.error === 'red' ? SIN_RED : ['robot', 'envio'].includes(r.error) ? NO_SE_PUDO : 'Revisá tu email.'); }, [campo, humano.caja], error, 'Enviar código'));
}
function codigo(error) {
  const campo = el('input', { className: 'pin-display auth-email-inp', inputMode: 'numeric', autocomplete: 'one-time-code', oninput: () => { campo.value = campo.value.replace(/\D/g, '').slice(0, 6); }, required: true, 'aria-label': 'Código' });
  // Con señal lenta se espera más: el código sirve una sola vez, y soltarlo antes de la respuesta lo gastaba.
  pintar(encabezado(), hoja('Ingresá el código', `Lo enviamos a ${correo}.`, async () => { const r = await enviar('entrar', { correo, codigo: campo.value }, 30e3);
    if (!r.sesion) return codigo(r.error === 'red' ? SIN_RED : 'Código incorrecto o expirado. Intentá de nuevo.'); cajon.poner('voto.pase', ''); ultimo = ''; cajon.poner('voto.sesion', r.sesion); pase(r.sesion); }, campo, error, 'Entrar',
  el('button', { type: 'button', className: 'auth-cancel', onclick: () => inscripcion() }, 'Volver')));
  campo.focus();
}
const olvidar = () => { ultimo = ''; correo = ''; cajon.poner('voto.pase', ''); cajon.poner('voto.sesion', ''); inscripcion(); scrollTo(0, 0); };
async function pase(sesion) {
  // Primero el pase guardado, sin esperar a la red; después, lo nuevo si llega.
  const guardado = JSON.parse(cajon.leer('voto.pase') || 'null'), hay = guardado?.qr; hay ? mostrar(guardado) : pintar(encabezado(), cargando());
  let d; pidiendo = true; try { d = await pedir('pase', { sesion }); } catch { /* sin red: queda el guardado */ } finally { pidiendo = false; }
  // Se cerró la sesión mientras llegaba la respuesta: no se vuelve a guardar nada.
  if (cajon.leer('voto.sesion') !== sesion) return;
  if (!d) return hay || pintar(encabezado(), vacio('alert', 'Sin conexión', null, el('button', { className: 'empty-state-cta', onclick: () => pase(sesion) }, 'Reintentar')));
  // Solo una sesión que el servidor ya no reconoce vuelve a pedir el email.
  if (d.error) return olvidar();
  cajon.poner('voto.pase', JSON.stringify(d)); mostrar(d);
}
// Apple en iPhone, Google en Android. Las insignias son los archivos originales (español de Latinoamérica): no se redibujan, no se recolorean ni se atenúan.
const APPLE = ['wallet', '/agregar-a-apple-wallet.svg', 'Agregar a Apple Wallet', 151], GOOGLE = ['google', '/agregar-a-google-wallet.svg', 'Agregar a la Billetera de Google', 209];
const aWallet = ([ruta, src, alt, width]) => { const aviso = el('p', { className: 'auth-msg', role: 'alert' }); return [el('button', { className: 'insignia', onclick: async e => { const b = e.currentTarget; b.disabled = true; aviso.textContent = '';
  const r = await enviar(ruta, { sesion: cajon.leer('voto.sesion') }); b.disabled = false; r.enlace ? location.href = r.enlace : aviso.textContent = r.error === 'red' ? SIN_RED : NO_SE_PUDO; } }, el('img', { src, alt, width, height: 48 })), aviso]; };
// Dos toques, como «Eliminar cuenta» en la app. Sin red no se cierra: en la puerta, la persona quedaría sin pase y sin forma de volver a entrar.
let armado = 0;
function cerrar() {
  const aviso = el('p', { className: 'auth-msg', role: 'alert' }), b = el('button', { className: 'auth-signout-btn', onclick: async () => {
    const t = Date.now() - armado; if (t < 600) return; aviso.textContent = '';
    if (t > 4000) { armado = Date.now(); pintarlo(); return; }
    armado = 0; b.disabled = true; const r = await enviar('salir', { sesion: cajon.leer('voto.sesion') }); b.disabled = false;
    if (r.ok) return olvidar(); pintarlo(); aviso.textContent = r.error === 'red' ? SIN_RED : NO_SE_PUDO; } });
  const pintarlo = () => { const falta = armado + 4000 - Date.now(); b.textContent = falta > 0 ? 'Tocá de nuevo para confirmar' : 'Cerrar sesión'; if (falta > 0) setTimeout(pintarlo, falta + 20); };
  pintarlo(); return el('div', { className: 'salida' }, b, aviso);
}
function mostrar(d) {
  const huella = JSON.stringify(d); if (huella === ultimo) return; ultimo = huella;
  const q = qrcode(0, 'M'); q.addData(d.qr); q.make();
  const marco = el('div', { className: 'qr', role: 'img', 'aria-label': 'Tu QR para votar' }); marco.innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
  // Lo pendiente va grande y primero; si no hay nada pendiente, la última obra. El resto, en chico.
  const pendiente = f => !f.en_otra && f.entrada !== 'no' && (f.estado === 'espera' || (f.estado === 'abierta' && !f.puntaje)), obras = [...d.funciones].reverse();
  const grandes = obras.some(pendiente) ? obras.filter(pendiente).sort((x, y) => (y.estado === 'abierta') - (x.estado === 'abierta')) : obras.slice(0, 1);
  const enOrden = [...grandes, ...obras.filter(f => !grandes.includes(f))];
  const linea = t => el('p', { className: 'texto' }, t), boton = (f, clase, t) => el('button', { className: clase, onclick: () => { location.href = `/votar.html#${f.boleta}`; } }, t);
  // Entrada por revisar: se vota igual, y el voto cuenta si la coordinación la acepta.
  const cuenta = () => el('p', { className: 'texto con-corte' }, SIN_CONFIRMAR);
  const estado = f => f.entrada === 'no' ? [linea('No registramos tu entrada.')]
    : f.entrada === 'revisar' && !f.en_otra && (f.puntaje || f.estado !== 'cerrada') ? [f.puntaje ? notaChica(f.puntaje) : porConfirmar(), f.estado === 'espera' ? linea(`Votá ${desde(f.abre)}`) : cuenta()]
    : f.en_otra ? [notaChica(f.puntaje), linea('Ya votaste por esta obra.')]
    : f.estado === 'espera' ? [confirmado('Entrada registrada'), linea(`Votá ${desde(f.abre)}`)]
    : f.estado === 'cerrada' ? [f.puntaje && notaChica(f.puntaje), linea('Votación cerrada')] : f.puntaje && [notaChica(f.puntaje)];
  const accion = f => !f.en_otra && f.entrada !== 'no' && f.estado === 'abierta' && (f.puntaje ? [boton(f, 'pv-btn-later', 'Cambiar')]
    : [boton(f, 'auth-send-btn', 'Votar'), linea(`Hasta el ${dia(f.cierra)} ${alas(f.cierra)}`)]);
  pintar(encabezado(d.festival), vista(seccion('star', 'Voto del público'), el('div', { className: 'bloque pase' }, el('p', { className: 'texto' }, d.correo), marco,
    el('p', { className: 'texto' }, 'Mostralo en la entrada. Al terminar la función, votá desde acá.'), d.wallet && /iPhone/.test(navigator.userAgent) && aWallet(APPLE), d.google && /Android/.test(navigator.userAgent) && aWallet(GOOGLE)),
    // Con obras de varios festivales, cada grupo lleva el nombre del suyo; con uno solo, ya está arriba.
    [...new Set(enOrden.map(f => f.festival))].map(t => [!d.festival && t && seccion('film', t), enOrden.filter(f => f.festival === t).map(f => ficha(f, grandes.includes(f), estado(f), accion(f)))]).flat(2), cerrar()));
}
const s = cajon.leer('voto.sesion');
s ? pase(s) : inscripcion();
// Un pedido viejo no pisa al que está en curso.
alDia(() => { const x = cajon.leer('voto.sesion'); if (x && ultimo && !pidiendo) pase(x); });
