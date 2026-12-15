import { $, pedir, el, hora, alas, cajon, encabezado, vista, seccion, vacio, fila, filas } from '/comun.js';
const app = $('#app'), token = location.hash.slice(1), K = `voto.lector.${token}`;
const g = { cola: [], vistos: {}, ...JSON.parse(cajon.leer(K) || '{}') };
const guardar = () => cajon.poner(K, JSON.stringify(g));
const ahora = () => Date.now() + (g.desfase || 0);
let llave = null, subiendo = false, funcion = null;

async function cargar() {
  try { const t0 = Date.now(), d = await pedir('lector', { token }); if (d.error) return d;
    g.desfase = d.hora - (t0 + Date.now()) / 2; g.datos = d; guardar(); } catch { /* sin señal: lo guardado */ }
  if (g.datos && !llave) try { llave = await crypto.subtle.importKey('spki', Uint8Array.from(atob(g.datos.publica), c => c.charCodeAt(0)), 'Ed25519', false, ['verify']); }
    catch { llave = null; } // teléfono viejo: la firma la revisa el servidor al subir
  return g.datos || { error: 'conexión' };
}
async function valido(t) {
  const p = t.split('|'); if (p.length !== 5 || p[0] !== 'OV1' || p[2] !== g.datos.festival) return false;
  if (!llave) return true;
  try { return await crypto.subtle.verify('Ed25519', llave, Uint8Array.from(atob(p[4].replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)), new TextEncoder().encode(p.slice(0, 4).join('|'))); } catch { return false; }
}
async function subir() {
  if (subiendo || !g.cola.length) return; subiendo = true;
  const lote = g.cola.slice(0, 100);
  try { const r = await pedir('escaneos', { token, lista: lote }); if (r.resultados) { g.cola.splice(0, lote.length); guardar(); } } catch { /* se queda en cola */ }
  subiendo = false; estado();
}
const abre = f => +new Date(f.inicio) - 30 * 60e3, cierra = f => +new Date(f.inicio) + 20 * 60e3;
function estado() {
  const n = $('#cuenta'); if (!n || !funcion) return;
  n.textContent = `Entraron: ${Object.keys(g.vistos[funcion.id] || {}).length}${g.cola.length ? ` · Sin subir: ${g.cola.length}. No cerrés esta página.` : ''}`;
}
function elegir(d) {
  app.replaceChildren(encabezado(), vista(seccion('ticket', `Hola, ${d.nombre}`), el('p', { className: 'texto' }, 'Elegí tu función.'),
    filas(d.funciones.map(f => { const antes = ahora() < abre(f), tarde = ahora() > cierra(f);
      return fila(f, antes ? `Abre ${alas(abre(f))}` : tarde && 'Entrada cerrada', !antes && !tarde && el('button', { className: 'auth-send-btn', onclick: () => escanear(f) }, 'Escanear'), tarde); }))));
}
async function escanear(f) {
  funcion = f; g.vistos[f.id] ??= {};
  const video = el('video', { playsInline: true, muted: true }), marco = el('div', { className: 'camara' }, video), aviso = el('h2', { className: 'pv-question-text aviso', role: 'status' }, 'Apuntá al pase');
  let viva = true, flujo;
  const salir = async () => { viva = false; flujo?.getTracks().forEach(t => t.stop()); funcion = null; elegir(await cargar()); };
  app.replaceChildren(encabezado(), vista(el('div', { className: 'bloque' }, filas([fila(f)]), marco, aviso, el('p', { id: 'cuenta', className: 'texto aviso' }),
    el('button', { className: 'auth-signout-btn', onclick: salir }, 'Cambiar de función'))));
  estado();
  try { flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); if (!viva) return flujo.getTracks().forEach(t => t.stop()); video.srcObject = flujo; await video.play(); }
  catch { aviso.textContent = 'Permití usar la cámara'; return; }
  const lienzo = document.createElement('canvas'), c = lienzo.getContext('2d', { willReadFrequently: true });
  let previo = '', hasta = 0;
  const mostrar = (cl, t) => { marco.className = `camara ${cl}`; aviso.textContent = t; hasta = Date.now() + 1500; };
  while (viva) {
    await new Promise(r => setTimeout(r, 120));
    if (ahora() > cierra(f)) { salir(); break; }
    if (hasta && Date.now() > hasta) { marco.className = 'camara'; aviso.textContent = 'Apuntá al pase'; hasta = 0; previo = ''; }
    if (!video.videoWidth) continue;
    const e = Math.min(1, 640 / video.videoWidth); lienzo.width = video.videoWidth * e; lienzo.height = video.videoHeight * e;
    c.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    const r = window.jsQR(c.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height, { inversionAttempts: 'dontInvert' });
    if (!r?.data || r.data === previo) continue;
    previo = r.data;
    if (!await valido(r.data)) { mostrar('no', 'Pase no válido'); continue; }
    const pase = r.data.split('|')[3];
    if (g.vistos[f.id][pase]) { mostrar('ya', 'Ya entró'); continue; }
    g.vistos[f.id][pase] = 1; g.cola.push({ qr: r.data, funcion: f.id, hora: Math.round(ahora()) });
    if (!guardar()) { mostrar('no', 'Sin espacio en el teléfono'); continue; }
    mostrar('ok', 'Listo'); estado(); subir();
  }
}
const d = await cargar();
d.error ? app.replaceChildren(encabezado(), vacio(d.error === 'conexión' ? 'alert' : 'link', d.error === 'conexión' ? 'Sin conexión' : 'La invitación no funciona', d.error === 'conexión' ? 'Intentá de nuevo.' : 'Pedile otra a quien coordina.')) : elegir(d);
setInterval(subir, 4000); addEventListener('online', subir);
setInterval(async () => { if (!funcion) { const x = await cargar(); if (!funcion && !x.error) elegir(x); } }, 5000);
