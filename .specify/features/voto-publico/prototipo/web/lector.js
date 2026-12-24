import { abrePuerta as abre, cierraPuerta as cierra } from './dominio/puerta.js';
import { $, el, icono, encabezado, vista, seccion, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { alas, dia } from './dominio/tiempo.js';
import { agrupar } from './dominio/palabras.js';
import { cajon } from './datos/cajon.js';
import { deAca, olvidarVuelta } from './dominio/muestra.js';
import { ficha } from './vista/obra.js';
import { cajaDelLector, CON_CUENTA, credencial, FESTIVAL } from './datos/acceso.js';
import { prepararCuenta } from './cuenta.js';
import { C } from './textos/cuenta.js';
const app = $('#app'), K = cajaDelLector(), festival = prepararCuenta('voluntario', async () => { await subir(); return g.cola.length; }), cabeza = () => encabezado(festival);
const g = { cola: [], vistos: {}, ...JSON.parse(cajon.leer(K) || '{}') };
const guardar = () => cajon.poner(K, JSON.stringify(g));
// La misma invitación puede estar abierta en dos pestañas: antes de cambiar algo se toma lo guardado, para que una no pise lo de la otra.
const alCorriente = () => { const x = JSON.parse(cajon.leer(K) || 'null'); if (x) { g.cola = x.cola ?? []; g.vistos = x.vistos ?? {}; } };
const ahora = () => Date.now() + (g.desfase || 0);
let apagar = null, llave = null, funcion = null, rota = false;

async function cargar() {
  try { const t0 = Date.now(), d = await pedir('lector', credencial('token')); rota = !!d.error; if (rota) return d;
    alCorriente(); g.desfase = d.hora - (t0 + Date.now()) / 2; olvidarVuelta(g.vistos, g.datos?.funciones, d.funciones, FESTIVAL); g.datos = d; guardar(); } catch { /* sin señal: lo guardado */ }
  await abrirLlave(); return g.datos || { error: 'conexión' };
}
async function abrirLlave() {
  if (g.datos && !llave) try { llave = await crypto.subtle.importKey('spki', Uint8Array.from(atob(g.datos.publica), c => c.charCodeAt(0)), 'Ed25519', false, ['verify']); }
    catch { llave = null; } // teléfono viejo: la firma la revisa el servidor al subir
}
async function valido(t) {
  // Largo fijo: en un teléfono que no puede revisar la firma, un QR enorme trababa lo que faltaba subir.
  const p = t.split('|'); if (!/^OV2\|k1\|[\w-]{1,64}\|[\w-]{86}$/.test(t) || !deAca(p[2], FESTIVAL)) return false;
  if (!llave) return true;
  try { return await crypto.subtle.verify('Ed25519', llave, Uint8Array.from(atob(p[3].replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)), new TextEncoder().encode(p.slice(0, 3).join('|'))); } catch { return false; }
}
// Quien la llama espera a que termine, también si ya estaba subiendo.
let subida = null;
const subir = () => subida ??= subirCola().finally(() => { subida = null; });
async function subirCola() {
  if (!g.cola.length) return;
  // Lotes chicos y seguidos: con mala señal, cada uno que llega ya queda guardado.
  const clave = x => `${x.qr} ${x.funcion} ${x.hora}`;
  try { while (g.cola.length) { const lote = g.cola.slice(0, 20), r = await pedir('escaneos', { ...credencial('token'), lista: lote }); if (!r.resultados) break; const listos = new Set(lote.map(clave)); alCorriente(); g.cola = g.cola.filter(x => !listos.has(clave(x))); guardar(); estado(); } } catch { /* se queda en cola */ }
  estado();
}
// Qué ve el voluntario en cada lectura: color, dibujo, resultado y qué hacer. Nunca el correo: el QR no lo lleva.
const AYUDA = 'Si no lee, que suba el brillo.', LECTURA = {
  ok: ['ok', 'check', 'Registrado', 'Puede entrar.'], ya: ['ya', 'checkDoble', 'Ya registrado', 'Puede entrar.'],
  ajeno: ['raro', 'alert', 'Este QR no es para votar', 'Puede entrar, pero no vota.'], lleno: ['no', 'alert', 'No se guardó', 'Escanealo con otro teléfono.'] };
function estado() {
  const n = $('#cuenta'), p = $('#pendientes'); if (n && funcion) n.textContent = `Entraron: ${Object.keys(g.vistos[funcion.id] || {}).length}`;
  if (p) p.textContent = g.cola.length ? `Sin subir: ${g.cola.length}. No cerrés esta página.` : '';
}
// Igual que en la pantalla del público: lo que se puede escanear ahora va grande y primero; si no hay nada abierto, la próxima. El resto, en chico.
function elegir(d) {
  const t = ahora(), antes = f => t < abre(f), tarde = f => t > cierra(f), abiertas = d.funciones.filter(f => !antes(f) && !tarde(f)), proximas = d.funciones.filter(antes);
  const grandes = abiertas.length ? abiertas : proximas.slice(0, 1), resto = [...proximas, ...d.funciones.filter(tarde)].filter(f => !grandes.includes(f));
  const texto = f => (antes(f) || tarde(f)) && el('p', { className: 'texto' }, antes(f) ? `Abre ${alas(abre(f))}` : 'Entrada cerrada');
  // Con muchas funciones, el resto va por día: primero hoy, después lo que sigue. Lo de días anteriores ya no se muestra.
  const porDia = [...agrupar(resto, f => dia(f.inicio))].filter(([, l]) => l.some(f => !tarde(f)) || l.some(f => dia(f.inicio) === dia(t))), unDia = new Set(d.funciones.map(f => dia(f.inicio))).size < 2;
  const accion = f => abiertas.includes(f) && el('button', { className: 'auth-send-btn', onclick: () => escanear(f) }, 'Escanear');
  if (!d.funciones.length) return app.replaceChildren(cabeza(), vacio('ticket', C.sinFunciones, C.sinFuncionesQue));
  app.replaceChildren(cabeza(), vista(...[seccion('ticket', `Hola, ${d.nombre}`), el('p', { className: 'texto' }, abiertas.length ? 'Elegí tu función.' : proximas.length ? 'Todavía no podés escanear.' : 'Ya no quedan funciones por escanear.'), g.cola.length > 0 && el('p', { id: 'pendientes', className: 'texto' }),
    grandes.map(f => ficha(f, true, texto(f), accion(f))), unDia ? resto.map(f => ficha(f, false, texto(f))) : porDia.map(([n, l]) => [seccion('calendar', dia(t) === n ? 'Hoy' : n[0].toUpperCase() + n.slice(1)), l.map(f => ficha(f, false, texto(f)))])].flat(3).filter(Boolean))); estado();
}
async function escanear(f) {
  funcion = f; g.vistos[f.id] ??= {};
  const video = el('video', { playsInline: true, muted: true }), sello = el('div', { className: 'sello', 'aria-hidden': 'true' }), marco = el('div', { className: 'camara' }, video, sello), aviso = el('h2', { className: 'pv-question-text aviso', role: 'status' }, 'Apuntá al QR'), pista = el('p', { className: 'texto aviso' }, AYUDA);
  let viva = true, flujo, vigilia, prendiendo = false;
  const salir = async () => { viva = false; document.removeEventListener('visibilitychange', volver); vigilia?.release().catch(() => {}); flujo?.getTracks().forEach(t => t.stop()); funcion = null; elegir(g.datos); };
  app.replaceChildren(cabeza(), vista(el('div', { className: 'bloque' }, ficha(f, false, el('p', { id: 'cuenta', className: 'texto' })), marco, el('div', { className: 'lectura' }, aviso, pista), el('p', { id: 'pendientes', className: 'texto aviso' }),
    el('button', { className: 'auth-signout-btn', onclick: salir }, 'Cambiar de función'))));
  estado();
  const despierta = () => navigator.wakeLock?.request('screen').then(w => viva ? vigilia = w : w.release()).catch(() => {});
  const prender = async () => { const x = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); if (!viva) return x.getTracks().forEach(t => t.stop()); flujo = x; x.getTracks().forEach(t => t.addEventListener('ended', volver)); video.srcObject = x; await video.play(); };
  // Una llamada o cambiar de aplicación puede cortar la cámara y dejar que la pantalla se apague: al volver se piden otra vez.
  // Sin permiso no se queda ahí: se intenta otra vez al volver a la página, por ejemplo después de permitirla en los ajustes, o con el botón.
  const otraVez = el('button', { className: 'auth-send-btn', hidden: true, onclick: () => intentar() }, 'Reintentar'); aviso.parentNode.append(otraVez);
  const intentar = async () => { if (prendiendo) return; prendiendo = true;
    try { await prender(); if (viva && (!vigilia || vigilia.released)) despierta(); if (viva && !otraVez.hidden) { otraVez.hidden = true; aviso.textContent = 'Apuntá al QR'; pista.textContent = AYUDA; } }
    catch { if (viva) { otraVez.hidden = false; aviso.textContent = 'Permití usar la cámara'; pista.textContent = ''; } } finally { prendiendo = false; } };
  const volver = async () => { if (!viva || document.hidden || prendiendo) return; if (flujo?.getTracks().some(t => t.readyState === 'live')) { if (!vigilia || vigilia.released) despierta(); return video.paused && video.play().catch(() => {}); } await intentar(); };
  apagar = salir; document.addEventListener('visibilitychange', volver); await intentar();
  const lienzo = document.createElement('canvas'), c = lienzo.getContext('2d', { willReadFrequently: true });
  // Mientras la cámara siga viendo el mismo QR, el resultado no cambia; otro QR lo reemplaza al instante.
  // Un solo plazo: si la pantalla ya volvió a «Apuntá al QR», la próxima lectura es nueva. Con dos plazos, un QR mostrado otra vez repetía «Registrado».
  const PULSO = 1500; let actual = ''; const ultima = new Map(), dicho = new Map();
  const mostrar = (t, r, cuando) => { const [cl, dibujo, titulo, sub] = LECTURA[r]; actual = t; dicho.set(t, [r, cuando]);
    marco.className = `camara ${cl}`; sello.replaceChildren(icono(dibujo)); aviso.textContent = titulo; pista.textContent = cuando ? `Registrado ${alas(cuando)}. ${sub}` : sub; };
  while (viva) {
    await new Promise(r => setTimeout(r, 120));
    if (ahora() > cierra(f)) { salir(); break; }
    if (actual && Date.now() - ultima.get(actual) >= PULSO) { marco.className = 'camara'; sello.replaceChildren(); aviso.textContent = 'Apuntá al QR'; pista.textContent = AYUDA; actual = ''; }
    if (!video.videoWidth) continue;
    const e = Math.min(1, 640 / video.videoWidth); lienzo.width = video.videoWidth * e; lienzo.height = video.videoHeight * e;
    c.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    const r = window.jsQR(c.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height, { inversionAttempts: 'dontInvert' });
    if (!r?.data) continue;
    const t = r.data, antes = ultima.get(t) || 0; ultima.set(t, Date.now());
    if (t === actual) continue;
    if (Date.now() - antes < PULSO) { mostrar(t, ...dicho.get(t)); continue; } // el pulso tembló: es la misma lectura
    if (!await valido(t)) { mostrar(t, 'ajeno'); continue; }
    const pase = r.data.split('|')[2];
    alCorriente(); g.vistos[f.id] ??= {}; const previa = g.vistos[f.id][pase]; // la hora de la primera lectura en este aparato; las guardadas antes solo tienen un 1
    if (previa) { mostrar(t, 'ya', previa > 1 && previa); continue; }
    const leido = Math.round(ahora()); g.vistos[f.id][pase] = leido; g.cola.push({ qr: r.data, funcion: f.id, hora: leido });
    if (!guardar()) { delete g.vistos[f.id][pase]; g.cola.pop(); guardar(); mostrar(t, 'lleno'); continue; }
    mostrar(t, 'ok'); estado(); subir();
  }
}
// Con la lista guardada no se espera a la red: la fila no para.
if (g.datos) { await abrirLlave(); elegir(g.datos); } else app.replaceChildren(cabeza(), cargando());
const d = await cargar();
// Con cuenta, la puerta del equipo decide si hay que entrar de nuevo. Lo que falta subir queda guardado.
const sinServir = x => CON_CUENTA && x.error !== 'conexión' ? app.replaceChildren(cabeza(), vacio('user', C.sinPermiso, C.sinPermisoQue, el('button', { className: 'empty-state-cta', onclick: () => location.replace('/equipo/') }, C.volverAEntrar))) : app.replaceChildren(cabeza(), vacio(x.error === 'conexión' ? 'alert' : 'link', x.error === 'conexión' ? 'Sin conexión' : 'La invitación no funciona', x.error === 'conexión' ? 'Intentá de nuevo.' : 'Pedile otra a quien coordina.'));
if (!funcion) d.error ? sinServir(d) : elegir(d);
setInterval(subir, 4000); addEventListener('online', subir);
// Las puertas abren y cierran por la hora del teléfono; al servidor se le pregunta cada minuto.
setInterval(() => { if (!funcion && !rota && g.datos) elegir(g.datos); }, 5000);
// Con la cámara abierta también: si dieron de baja la invitación, no se sigue diciendo «Registrado».
alDia(async () => { const x = await cargar(); if (rota) { if (funcion) apagar?.(); return sinServir(x); } if (!funcion && !x.error) elegir(x); });
