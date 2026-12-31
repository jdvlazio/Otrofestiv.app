import { conCuenta, qrDibujado, franja, icono, $, el, encabezado, vista, seccion, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { conEmail, enEspera, enviar, noSalio, olvidarNueva, rescatar } from './email.js';
import { alas, desde, dia } from './dominio/tiempo.js';
import { cajon } from './datos/cajon.js';
import { ficha, ambiente, confirmado, notaChica, SIN_CONFIRMAR } from './vista/obra.js';
import qrcode from '/qrcode.js';
const app = $('#app'); let ultimo = '', pidiendo = false, luego = null; // luego: lo que llegó con la hoja «Tu QR» abierta
// Si el teléfono no deja guardar, al cerrar la página se pierde el QR: se pide el email antes, y los enlaces de votar no piden la sesión.
const guarda = cajon.poner('voto.guarda', '1');
const pintar = (...n) => app.replaceChildren(...n);
const sinRed = (falla, otra) => pintar(encabezado(), vacio('alert', falla, null, el('button', { className: 'empty-state-cta', onclick: otra }, 'Reintentar')));

// Con el email, para quien ya tenía un QR o acaba de cerrar sesión. Desde ahí se vuelve al de este teléfono, o se saca uno.
const inscripcion = () => conEmail({ titulo: 'Tu voto cuenta.', sub: 'Un solo QR para todos los festivales.', boton: 'Entrar', alEntrar: async x => { ultimo = ''; const d = await enviar('pase', { sesion: x, abiertas: !guarda }); if (d.qr) cajon.poner('voto.pase', JSON.stringify(d)); return pase(x); },
  volver: guarda && [cajon.leer('voto.sesion') ? 'Volver a mi QR' : 'Sacar un QR nuevo', () => { ultimo = ''; entrar(); }] });
// La primera vez no se pide nada: la página se abre con su QR. El email se confirma al votar.
async function nuevo() {
  pintar(encabezado(), cargando());
  // Con dos pestañas abiertas a la vez, las dos muestran el mismo; y si mientras tanto se entró con el email, vale esa sesión.
  const sacar = async () => { const ya = cajon.leer('voto.sesion'); if (ya) return { sesion: ya }; const r = await enviar('nuevo', {}), otra = cajon.leer('voto.sesion'); if (otra) return { sesion: otra }; if (r.sesion) cajon.poner('voto.sesion', r.sesion); return r; };
  const r = await (navigator.locks ? navigator.locks.request('voto.nuevo', sacar) : sacar());
  if (r.sesion) return pase(r.sesion);
  // Si el servidor no puede entregarlo así (demasiados desde una misma red), queda el camino con email.
  r.error === 'red' ? sinRed('Sin conexión', nuevo) : r.error === 'servidor' ? sinRed('Algo salió mal', nuevo) : inscripcion();
}
const entrar = () => { const x = cajon.leer('voto.sesion'); x ? pase(x) : guarda ? nuevo() : inscripcion(); };
const olvidar = () => { ultimo = ''; luego = null; conCuenta(''); olvidarNueva(); cajon.poner('voto.pase', ''); cajon.poner('voto.sesion', ''); inscripcion(); scrollTo(0, 0); };
// Sin señal, lo guardado se lee con la hora de ahora: lo que ya abrió se puede votar, y lo que cerró no.
const alaHora = d => ({ ...d, funciones: d.funciones.map(f => f.estado !== 'espera' && f.estado !== 'abierta' ? f : { ...f, estado: Date.now() < +new Date(f.abre) ? 'espera' : Date.now() < +new Date(f.cierra) ? 'abierta' : 'cerrada' }) });
async function pase(sesion) {
  // Primero el pase guardado, sin esperar a la red; después, lo nuevo si llega.
  const guardado = JSON.parse(cajon.leer('voto.pase') || 'null'), hay = guardado?.qr; hay ? !ultimo && mostrar(alaHora(guardado)) : pintar(encabezado(), cargando());
  let d, falla; pidiendo = true; try { d = await pedir('pase', { sesion, abiertas: !guarda }); } catch (e) { falla = e.servidor ? 'Algo salió mal' : 'Sin conexión'; } finally { pidiendo = false; }
  // Se cerró la sesión mientras llegaba la respuesta: no se vuelve a guardar nada.
  if (cajon.leer('voto.sesion') !== sesion) return;
  if (!d) return hay ? mostrar(alaHora(guardado), falla) : sinRed(falla, () => pase(sesion));
  // Solo una sesión que el servidor ya no reconoce vuelve a empezar: con el email si lo tenía, con otro QR si no.
  if (d.error) {
    const otra = await rescatar(); if (otra) return pase(otra); if (otra === null) return hay ? mostrar(alaHora(guardado), 'Sin conexión') : sinRed('Sin conexión', () => pase(sesion));
    if (guardado?.correo !== '') return olvidar(); ultimo = ''; cajon.poner('voto.pase', ''); cajon.poner('voto.sesion', ''); return nuevo();
  }
  cajon.poner('voto.pase', JSON.stringify(d)); mostrar(d);
}
// Apple en iPhone, Google en Android. Las insignias son los archivos originales (español de Latinoamérica): no se redibujan, no se recolorean ni se atenúan.
const APPLE = ['wallet', '/agregar-a-apple-wallet.svg', 'Agregar a Apple Wallet', 151], GOOGLE = ['google', '/agregar-a-google-wallet.svg', 'Agregar a la Billetera de Google', 209];
const aWallet = ([ruta, src, alt, width]) => { const aviso = el('p', { className: 'auth-msg', role: 'alert' }); return [el('button', { className: 'insignia', onclick: async e => { const b = e.currentTarget; b.disabled = true; aviso.textContent = '';
  const r = await enviar(ruta, { sesion: cajon.leer('voto.sesion') }); b.disabled = false; r.enlace ? location.href = r.enlace : aviso.textContent = noSalio(r.error); } }, el('img', { src, alt, width, height: 48 })), aviso]; };
// Dos toques, como «Eliminar cuenta» en la app. Sin red no se cierra: en la puerta, la persona quedaría sin pase y sin forma de volver a entrar.
const armado = {};
function dosToques(ruta, className, nombre, seguroQue) {
  const aviso = el('p', { className: 'auth-msg', role: 'alert' }), b = el('button', { className, onclick: async () => {
    const t = Date.now() - (armado[ruta] || 0); if (t < 600) return; aviso.textContent = '';
    if (t > 4000) { armado[ruta] = Date.now(); pintarlo(); return; }
    armado[ruta] = 0; b.disabled = true; const r = await enviar(ruta, { sesion: cajon.leer('voto.sesion') }); b.disabled = false;
    if (r.ok) return olvidar(); pintarlo(); aviso.textContent = noSalio(r.error); } });
  const pintarlo = () => { const falta = (armado[ruta] || 0) + 4000 - Date.now(); b.textContent = falta > 0 ? 'Tocá de nuevo para confirmar' : nombre; if (seguroQue) aviso.textContent = falta > 0 ? seguroQue : ''; if (falta > 0) setTimeout(pintarlo, falta + 20); };
  pintarlo(); return [b, aviso];
}
// Las hojas de esta página. Mientras una está abierta, lo que llega se pinta al cerrarla: no se cierra sola en la puerta.
function hoja(clase, titulo, vuelve, armar) {
  const atras = [...app.children], cerrar = () => { h.remove(); for (const n of atras) n.inert = false; if (luego) mostrar(...luego); $(vuelve)?.focus({ preventScroll: true }); };
  const h = el('div', { className: 'auth-sheet open', style: 'display:flex', onclick: e => e.target === h && cerrar(), onkeydown: e => e.key === 'Escape' && cerrar() },
    el('div', { className: `auth-sheet-inner ${clase}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo, tabIndex: -1 }, el('h2', { className: 'auth-sheet-title' }, titulo), armar(cerrar)));
  for (const n of atras) n.inert = true; app.append(h); h.firstElementChild.focus({ preventScroll: true });
}
// La Cuenta de la app: se abre con la inicial de arriba.
const verCuenta = correo => hoja('mi-cuenta', 'Cuenta', '.topbar .auth-btn', cerrar => [el('div', { className: 'auth-sheet-sub quien' }, correo), dosToques('salir', 'auth-signout-btn', 'Cerrar sesión'),
  dosToques('olvidar', 'auth-delete-btn', 'Eliminar mis datos', 'Tu QR deja de servir. Tus votos quedan sin\u00a0tu\u00a0email.'), el('button', { className: 'auth-cancel', onclick: cerrar }, 'Cancelar')].flat());
function mostrar(d, falla) {
  if ($('.qr-grande,.mi-cuenta')) { luego = [d, falla]; return; } luego = null;
  const huella = JSON.stringify([d, falla]); if (huella === ultimo) return; ultimo = huella;
  const q = qrcode(0, 'M'); q.addData(d.qr); q.make();
  const marco = qrDibujado(q.createSvgTag({ scalable: true, margin: 0 }), 'Tu QR para votar');
  // De un programa se vota cada obra: va una sola tarjeta, con cuántas lleva. Queda pendiente mientras falte alguna.
  const votada = f => f.programa ? f.programa.votadas > 0 : f.puntaje, completa = f => f.programa ? f.programa.votadas >= f.programa.obras : f.puntaje;
  // Lo pendiente va grande y primero; si no hay nada pendiente, la última obra. El resto, en chico.
  const pendiente = f => !f.en_otra && f.entrada !== 'no' && (f.estado === 'espera' || (f.estado === 'abierta' && !completa(f))), obras = [...d.funciones].reverse();
  const grandes = obras.some(pendiente) ? obras.filter(pendiente).sort((x, y) => (y.estado === 'abierta') - (x.estado === 'abierta')) : obras.slice(0, 1);
  const enOrden = [...grandes, ...obras.filter(f => !grandes.includes(f))];
  const linea = t => el('p', { className: 'texto' }, t), boton = (f, clase, t) => el('button', { className: clase, onclick: () => { location.href = `/votar.html#${f.boleta}`; } }, t);
  // Entrada por revisar: se vota igual, y el voto cuenta si la coordinación la acepta.
  const suya = f => f.programa ? linea(`Votaste ${f.programa.votadas} de ${f.programa.obras} obras`) : notaChica(f.puntaje);
  const dudosa = f => f.entrada === 'revisar' && !f.en_otra, anulado = f => f.corregida && !votada(f) && f.estado !== 'cerrada';
  const estado = f => f.estado === 'cancelada' ? []
    // Cerrada el acta, una entrada que nadie revisó ya no se va a confirmar.
    : f.acta && dudosa(f) ? [el('p', { className: 'texto con-corte' }, votada(f) ? 'No confirmamos tu entrada:\ntu voto no contó.' : 'No confirmamos tu entrada.')]
    : anulado(f) ? []
    : f.entrada === 'no' ? [linea('No registramos tu entrada.')]
    : dudosa(f) && (votada(f) || f.estado !== 'cerrada') ? [votada(f) && suya(f)]
    : f.en_otra ? [suya(f), linea(f.programa ? 'Ya votaste por estas obras.' : 'Ya votaste por esta obra.')]
    : f.estado === 'espera' ? [confirmado('Entrada registrada'), linea(`Votá ${desde(f.abre)}`)]
    : f.estado === 'cerrada' ? [votada(f) && suya(f), linea('Votación cerrada')] : votada(f) && [suya(f)];
  const aviso = f => f.estado === 'cancelada' ? franja('x', 'Función cancelada') : f.acta ? null
    : anulado(f) ? franja('alert', 'Corregimos tu función', f.estado === 'espera' ? `Votá de nuevo ${desde(f.abre)}` : 'Votá de nuevo', 'amb')
    : dudosa(f) && (votada(f) || f.estado !== 'cerrada') ? franja('clock', 'Entrada por confirmar', f.estado === 'espera' ? `Votá ${desde(f.abre)}` : SIN_CONFIRMAR.replace('\n', ' '), 'amb') : null;
  const accion = f => { const l = [aviso(f), ...(hacer(f) || [])].filter(Boolean); return l.length ? l : null; };
  const hacer = f => !f.en_otra && f.entrada !== 'no' && f.estado === 'abierta' && (completa(f) ? [boton(f, 'pv-btn-later', 'Cambiar')]
    : [boton(f, 'auth-send-btn', 'Votar'), linea(`Hasta el ${dia(f.cierra)} ${alas(f.cierra)}`)]);
  const votando = grandes[0]?.estado === 'abierta' && pendiente(grandes[0]);
  // Va con el QR, esté en la página o en su hoja.
  const extras = [d.correo && d.wallet && /iPhone/.test(navigator.userAgent) && aWallet(APPLE), d.correo && d.google && /Android/.test(navigator.userAgent) && aWallet(GOOGLE)].flat();
  const verQR = () => hoja('qr-grande', 'Tu QR', '.mi-qr', cerrar => [el('p', { className: 'auth-sheet-sub' }, 'Mostralo en la entrada.'), marco.cloneNode(true), ...extras, el('button', { className: 'pv-btn-later', onclick: cerrar }, 'Cerrar')].filter(Boolean));
  const miQR = votando && el('button', { className: 'mi-qr', onclick: verQR }, marco.cloneNode(true), el('span', {}, el('strong', {}, 'Tu QR'), el('span', {}, 'Mostralo en la entrada.')), icono('chevronR'));
  // Al pie, lejos del QR: la billetera o, sin email, el camino para quien ya tenía un QR.
  const pie = !d.correo ? [el('button', { className: 'auth-signout-btn', onclick: () => { inscripcion(); scrollTo(0, 0); } }, 'Ya tengo un QR')] : votando ? [] : extras.filter(Boolean);
  conCuenta(d.correo, 'Cuenta', () => verCuenta(d.correo));
  pintar(encabezado(d.festival), miQR || '', vista(seccion('star', 'Voto del público'), el('div', { className: `bloque${votando ? ' votando' : ' con-qr'}` }, !votando && marco,
    !votando && !(falla && d.funciones.length) && el('p', { className: 'texto con-corte guia' }, !d.correo ? 'Es tu QR para votar, no\u00a0tu\u00a0boleta.\nMostralo en la puerta y\u00a0votá después, acá.' : d.funciones.length ? 'Mostralo en la entrada.\nAl terminar la función, votá desde acá.' : 'Mostralo en la entrada. Tu\u00a0obra aparece acá después.'),
    falla && franja('alert', falla, 'Mostramos lo último que se guardó.', 'amb'),
    !guarda && franja('alert', 'Tu teléfono no guarda esta página', 'Sacale una captura a\u00a0tu\u00a0QR.', 'amb')),
    // Con obras de varios festivales, cada grupo lleva el nombre del suyo; con uno solo, ya está arriba.
    [...new Set(enOrden.map(f => f.festival))].map(t => [!d.festival && t && seccion('film', t), enOrden.filter(f => f.festival === t).map(f => { const n = ficha(f, grandes.includes(f), estado(f), accion(f)); return votando && f === grandes[0] ? (n.classList.add('heroe'), ambiente(n, f)) : n; })]).flat(2), pie.length > 0 && el('div', { className: 'pie-pase' }, pie)));
}
// Un código pedido al votar se termina en la página de votar: acá siempre va el QR.
const x = enEspera(); (x && !x.boleta) || (location.hash === '#entrar' && !cajon.leer('voto.sesion')) ? inscripcion() : entrar();
// Un pedido viejo no pisa al que está en curso.
alDia(() => { const x = cajon.leer('voto.sesion'); if (x && ultimo && !pidiendo && !$('.auth-sheet')) pase(x); });
