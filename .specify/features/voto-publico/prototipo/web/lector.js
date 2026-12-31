import { abrePuerta as abre, cierraPuerta as cierra, cierraTarde } from './dominio/puerta.js';
import { $, el, franja, icono, encabezado, vista, seccion, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { alas, dia, hora } from './dominio/tiempo.js';
import { agrupar, varios } from './dominio/palabras.js';
import { cajon } from './datos/cajon.js';
import { olvidarVuelta } from './dominio/muestra.js';
import { para } from './dominio/qr.js';
import { cara, ficha } from './vista/obra.js';
import { cajaDelLector, CON_CUENTA, credencial, FESTIVAL } from './datos/acceso.js';
import { prepararCuenta } from './cuenta.js';
import { C } from './textos/cuenta.js';
const app = $('#app'), K = cajaDelLector(), festival = prepararCuenta('voluntario', async () => { await subir(); return g.cola.length; }), cabeza = () => encabezado(festival);
// tarde: las funciones que empezaron tarde y se siguen escaneando. perdidas: las que subieron cuando ya no contaban.
const g = { cola: [], vistos: {}, tarde: {}, perdidas: null, ...JSON.parse(cajon.leer(K) || '{}') };
const guardar = () => cajon.poner(K, JSON.stringify(g));
// La misma invitación puede estar abierta en dos pestañas: antes de cambiar algo se toma lo guardado, para que una no pise lo de la otra.
const alCorriente = () => { const x = JSON.parse(cajon.leer(K) || 'null'); if (x) { g.cola = x.cola ?? []; g.vistos = x.vistos ?? {}; g.tarde = x.tarde ?? {}; g.perdidas = x.perdidas ?? null; } };
const ahora = () => Date.now() + (g.desfase || 0);
// «Empezó tarde» se guarda con la primera entrada: tocado por error, al salir no queda nada.
let atrasada = '';
const cierre = f => g.tarde[f.id] || atrasada === f.id ? cierraTarde(f) : cierra(f);
let apagar = null, llave = null, funcion = null, rota = false, nota = '';

async function cargar() {
  let falla = 'conexión';
  try { const t0 = Date.now(), d = await pedir('lector', { ...credencial('token'), quedan: g.cola.length }); rota = d.error ? d : false; if (rota) return d;
    alCorriente(); g.desfase = d.hora - (t0 + Date.now()) / 2; olvidarVuelta(g.vistos, g.datos?.funciones, d.funciones, FESTIVAL); g.datos = d; guardar(); } catch (e) { falla = e.servidor ? 'servidor' : 'conexión'; /* sigue lo guardado */ }
  await abrirLlave(); return g.datos || { error: falla };
}
async function abrirLlave() {
  if (g.datos && !llave) try { llave = await crypto.subtle.importKey('spki', Uint8Array.from(atob(g.datos.publica), c => c.charCodeAt(0)), 'Ed25519', false, ['verify']); }
    catch { llave = null; } // teléfono viejo: la firma la revisa el servidor al subir
}
async function valido(t) {
  const q = para(t, FESTIVAL); if (!q) return false;
  if (!llave) return true;
  try { return await crypto.subtle.verify('Ed25519', llave, Uint8Array.from(atob(q.firma.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)), new TextEncoder().encode(q.base)); } catch { return false; }
}
// Quien la llama espera a que termine, también si ya estaba subiendo.
let subida = null;
const subir = () => subida ??= subirCola().finally(() => { subida = null; });
async function subirCola() {
  if (!g.cola.length) return;
  // Lotes chicos y seguidos: con mala señal, cada uno que llega ya queda guardado.
  const clave = x => `${x.qr} ${x.funcion} ${x.hora}`;
  try { while (g.cola.length) { const lote = g.cola.slice(0, 20), r = await pedir('escaneos', { ...credencial('token'), lista: lote, quedan: g.cola.length - lote.length }); if (!r.resultados) break; const listos = new Set(lote.map(clave)); alCorriente(); g.cola = g.cola.filter(x => !listos.has(clave(x)));
    const n = r.resultados.filter(x => x.motivo === 'tarde').length; if (n) g.perdidas = { n: (g.perdidas?.n ?? 0) + n, t: Date.now() }; guardar(); estado(); } } catch { /* se queda en cola */ }
  estado(); if (rota) cortar(rota);
}
// Qué ve el voluntario en cada lectura: color, dibujo, resultado y qué hacer. Nunca el correo: el QR no lo lleva.
const AYUDA = 'Si no lee, que suba el brillo.', LECTURA = {
  ok: ['ok', 'check', 'Registrado', 'Su voto queda habilitado.'], ya: ['ya', 'checkDoble', 'Ya registrado', 'No hace falta otra vez.'],
  ajeno: ['raro', 'alert', 'Este QR no es para votar', 'Pedile el de «Voto del público».'], lleno: ['no', 'alert', 'No se guardó', 'Escanealo con otro teléfono.'] };
// Se dice durante un día: quien escaneó tiene que saberlo, y avisarle a quien coordina.
const perdidas = () => g.perdidas && Date.now() - g.perdidas.t < 864e5 && `${varios(g.perdidas.n, 'entrada llegó tarde y\u00a0no\u00a0cuenta', 'entradas llegaron tarde y\u00a0no\u00a0cuentan')}. Avisale a\u00a0quien coordina.`;
// Por qué no abre la cámara, y qué hacer.
const SIN_CAMARA = { NotAllowedError: ['Permití usar la cámara', 'Está en los ajustes del navegador.'], NotFoundError: ['No encontramos la cámara', 'Probá con otro teléfono.'],
  NotReadableError: ['La cámara está ocupada', 'Cerrá las otras apps que la usan.'], AbortError: ['La cámara está ocupada', 'Cerrá las otras apps que la usan.'],
  vieja: ['Acá no se puede usar la cámara', 'Abrí esta página en Safari o\u00a0Chrome.'], otra: ['La cámara no abrió', 'Cerrá la página y\u00a0volvé a abrirla.'] };
function estado() {
  const n = $('#cuenta'), p = $('#pendientes'); if (n && funcion) n.replaceChildren(el('strong', {}, Object.keys(g.vistos[funcion.id] || {}).length), ' Leídos acá');
  // Con la cámara abierta, lo que sube enseguida no se avisa: con cada persona aparecía y se iba.
  const demora = g.cola.length > 0 && (!funcion || ahora() - g.cola[0].hora > 8e3);
  if (p) p.replaceChildren(...[demora && franja('clock', `Sin subir: ${g.cola.length}`, 'No cerrés esta página.', 'amb'), perdidas() && franja('alert', ...perdidas().split('. '), 'red')].filter(Boolean));
}
// Igual que en la pantalla del público: lo que se puede escanear ahora va grande y primero; si no hay nada abierto, la próxima. El resto, en chico.
function elegir(d) {
  const t = ahora(), antes = f => t < abre(f), tarde = f => t > cierre(f), reciente = f => tarde(f) && t <= cierraTarde(f), abiertas = d.funciones.filter(f => !antes(f) && !tarde(f)), proximas = d.funciones.filter(antes);
  // Una función puede empezar tarde: recién cerrada sigue a la vista, por si todavía hay fila.
  const recientes = d.funciones.filter(reciente), grandes = [...abiertas, ...recientes].length ? [...abiertas, ...recientes] : proximas.slice(0, 1), resto = [...proximas, ...d.funciones.filter(tarde)].filter(f => !grandes.includes(f));
  const texto = f => (antes(f) || tarde(f) && !recientes.includes(f)) && el('p', { className: 'texto' }, antes(f) ? `Abre ${alas(abre(f))}` : 'Entrada cerrada');
  // Con muchas funciones, el resto va por día: primero hoy, después lo que sigue. Lo de días anteriores ya no se muestra.
  const porDia = [...agrupar(resto, f => dia(f.inicio))].filter(([, l]) => l.some(f => !tarde(f)) || l.some(f => dia(f.inicio) === dia(t))), unDia = new Set(d.funciones.map(f => dia(f.inicio))).size < 2;
  const seguir = f => { atrasada = f.id; escanear(f); };
  const accion = f => abiertas.includes(f) ? el('button', { className: 'auth-send-btn', onclick: () => escanear(f) }, 'Escanear') : reciente(f) && el('button', { className: 'pv-btn-later', onclick: () => seguir(f) }, 'Empezó tarde: seguir escaneando');
  const dicha = nota && el('p', { className: 'auth-msg', role: 'alert' }, nota), pendientes = (g.cola.length > 0 || perdidas()) && el('div', { id: 'pendientes' });
  if (!d.funciones.length) { app.replaceChildren(cabeza(), vacio('ticket', C.sinFunciones, C.sinFuncionesQue, ...[dicha, pendientes].filter(Boolean))); return estado(); }
  app.replaceChildren(cabeza(), vista(...[seccion('ticket', `Hola, ${d.nombre}`), dicha, el('p', { className: 'texto' }, abiertas.length ? 'Elegí tu función.' : recientes.length ? 'La entrada ya cerró.' : proximas.length ? 'Todavía no podés escanear.' : 'Ya no quedan funciones por escanear.'), pendientes,
    grandes.map(f => ficha(f, true, texto(f), accion(f))), unDia ? resto.map(f => ficha(f, false, texto(f))) : porDia.map(([n, l]) => [seccion('calendar', dia(t) === n ? 'Hoy' : n[0].toUpperCase() + n.slice(1)), l.map(f => ficha(f, false, texto(f)))])].flat(3).filter(Boolean))); estado();
}
async function escanear(f) {
  nota = ''; funcion = f; g.vistos[f.id] ??= {};
  const video = el('video', { playsInline: true, muted: true }), sello = el('div', { className: 'sello', 'aria-hidden': 'true' }), marco = el('div', { className: 'camara' }, video, el('i', { className: 'mira', 'aria-hidden': 'true' }), el('div', { id: 'pendientes' })), aviso = el('h2', { className: 'pv-question-text aviso', role: 'status' }, 'Apuntá al QR'), pista = el('p', { className: 'texto aviso' }, AYUDA);
  let viva = true, flujo, vigilia, prendiendo = false;
  const salir = async () => { viva = false; document.removeEventListener('visibilitychange', volver); vigilia?.release().catch(() => {}); flujo?.getTracks().forEach(t => t.stop()); funcion = null; atrasada = ''; elegir(g.datos); };
  app.replaceChildren(cabeza(), el('div', { className: 'puerta' }, el('div', { className: 'puerta-obra' }, cara(f, 'puerta-afiche'), el('div', {}, el('h1', { className: 'pv-film-title' }, f.titulo), el('div', { className: 'ficha-hora' }, hora(f.inicio)), el('div', { className: 'ficha-sala' }, f.sala)), el('p', { id: 'cuenta' })),
    marco, el('div', { className: 'lectura' }, sello, aviso, pista), el('button', { className: 'auth-signout-btn', onclick: salir }, 'Cambiar de función')));
  estado();
  const despierta = () => navigator.wakeLock?.request('screen').then(w => viva ? vigilia = w : w.release()).catch(() => {});
  const prender = async () => { const x = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); if (!viva) return x.getTracks().forEach(t => t.stop()); flujo = x; x.getTracks().forEach(t => t.addEventListener('ended', volver)); video.srcObject = x; await video.play(); };
  // Una llamada o cambiar de aplicación puede cortar la cámara y dejar que la pantalla se apague: al volver se piden otra vez.
  // Sin permiso no se queda ahí: se intenta otra vez al volver a la página, por ejemplo después de permitirla en los ajustes, o con el botón.
  const otraVez = el('button', { className: 'auth-send-btn', hidden: true, onclick: () => intentar() }, 'Reintentar'); aviso.parentNode.append(otraVez);
  const intentar = async () => { if (prendiendo) return; prendiendo = true;
    try { await prender(); if (viva && (!vigilia || vigilia.released)) despierta(); if (viva && !otraVez.hidden) { otraVez.hidden = true; aviso.textContent = 'Apuntá al QR'; pista.textContent = AYUDA; } }
    catch (e) { if (viva) { otraVez.hidden = false; [aviso.textContent, pista.textContent] = SIN_CAMARA[navigator.mediaDevices ? e?.name : 'vieja'] ?? SIN_CAMARA.otra; } } finally { prendiendo = false; } };
  const volver = async () => { if (!viva || document.hidden || prendiendo) return; if (flujo?.getTracks().some(t => t.readyState === 'live')) { if (!vigilia || vigilia.released) despierta(); return video.paused && video.play().catch(() => {}); } await intentar(); };
  apagar = salir; document.addEventListener('visibilitychange', volver); await intentar();
  const lienzo = document.createElement('canvas'), c = lienzo.getContext('2d', { willReadFrequently: true });
  // Mientras la cámara siga viendo el mismo QR, el resultado no cambia; otro QR lo reemplaza al instante.
  // Un solo plazo: si la pantalla ya volvió a «Apuntá al QR», la próxima lectura es nueva. Con dos plazos, un QR mostrado otra vez repetía «Registrado».
  const PULSO = 1500; let actual = ''; const ultima = new Map(), dicho = new Map();
  const mostrar = (t, r, cuando) => { const [cl, dibujo, titulo, sub] = LECTURA[r]; actual = t; dicho.set(t, [r, cuando]);
    marco.className = `camara ${cl}`; sello.replaceChildren(icono(dibujo)); aviso.textContent = titulo; pista.textContent = cuando ? `Registrado ${alas(cuando)}.` : sub; };
  while (viva) {
    await new Promise(r => setTimeout(r, 120));
    // Manda lo último que dijo el servidor: si le quitaron la función o le cambiaron la hora, la cámara se entera.
    const x = g.datos.funciones.find(y => y.id === f.id); if (!x) { nota = 'Esa función ya no está en\u00a0tu lista.'; salir(); break; }
    f = x; if (ahora() > cierre(f)) { salir(); break; }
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
    const leido = Math.round(ahora()); if (atrasada === f.id) g.tarde[f.id] = 1; g.vistos[f.id][pase] = leido; g.cola.push({ qr: r.data, funcion: f.id, hora: leido, ...(leido > cierra(f) && { demora: true }) });
    if (!guardar()) { delete g.vistos[f.id][pase]; g.cola.pop(); guardar(); mostrar(t, 'lleno'); continue; }
    mostrar(t, 'ok'); estado(); subir();
  }
}
// Con la lista guardada no se espera a la red: la fila no para.
if (g.datos) { await abrirLlave(); elegir(g.datos); } else app.replaceChildren(cabeza(), cargando());
const d = await cargar();
// Con cuenta, la puerta del equipo decide si hay que entrar de nuevo. Lo que falta subir queda guardado.
const sinSubir = () => g.cola.length > 0 && el('p', { className: 'empty-state-sub' }, `En este teléfono hay ${varios(g.cola.length, 'entrada', 'entradas')} sin subir. Decíselo a\u00a0quien coordina.`);
const perdidasAca = () => perdidas() && el('p', { className: 'empty-state-sub con-corte' }, perdidas()), boton = (texto, onclick) => el('button', { className: 'empty-state-cta', onclick }, texto);
// La invitación dejó de valer: se apaga la cámara antes de decirlo.
const cortar = x => { if (funcion) apagar?.(); sinServir(x); };
const sinServir = x => { const sinLlegar = { conexión: 'Sin conexión', servidor: 'Algo salió mal' }[x.error], que = sinLlegar ? ['alert', sinLlegar, 'Intentá de nuevo.', boton('Reintentar', () => location.reload())]
  : CON_CUENTA ? ['user', C.sinPermiso, C.sinPermisoQue, sinSubir(), perdidasAca(), boton(C.volverAEntrar, () => location.replace('/equipo/'))] : ['link', 'La invitación no funciona', 'Pedile otra a quien coordina.', sinSubir(), perdidasAca()];
  app.replaceChildren(cabeza(), vacio(...que.filter(Boolean))); };
if (rota) cortar(rota); else if (!funcion) d.error ? sinServir(d) : elegir(d);
setInterval(subir, 4000); addEventListener('online', subir);
// Las puertas abren y cierran por la hora del teléfono; al servidor se le pregunta cada minuto.
setInterval(() => { if (!funcion && !rota && g.datos) elegir(g.datos); }, 5000);
// Con la cámara abierta también: si dieron de baja la invitación, no se sigue diciendo «Registrado».
alDia(async () => { const x = await cargar(); if (rota) return cortar(rota); if (!funcion && !x.error) elegir(x); });
