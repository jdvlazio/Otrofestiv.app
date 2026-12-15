import { $, pedir, el, hora, alas, desde, dia, encabezado, vista, seccion, vacio, ficha, confirmado } from '/comun.js';
import qrcode from '/qrcode.js';
const app = $('#app'), clave = location.hash.slice(1); let invitacion = null, acta = null, huella = '', turno = 0, ocupado = false, quieto = 0, armado = 0, sinRed = false;
// Lo escrito y sin guardar vive acá, no en la pantalla: redibujar no lo borra.
const limpio = () => ({ conteo: {}, cambiar: {}, quien: '', sin: {}, vol: '', de: '', a: '' }); let borrador = limpio();
// Los códigos del servidor no salen a pantalla: acá se dicen en palabras simples.
const DICHO = { red: 'Sin conexión. Intentá de nuevo.', cancelada: 'función cancelada', 'número': 'Ingresá un número.', 'función': 'Elegí otra función.', 'acta cerrada': 'El acta ya cerró.', 'no hay nada por revisar': 'Ya estaba revisado.',
  'primero invita a un voluntario': 'Primero invitá a alguien.', 'pase creado después de la entrada': 'pase creado tarde', 'voluntario dado de baja': 'voluntario retirado', 'puerta no asignada': 'no era su función', 'fuera de horario': 'fuera de hora',
  'sin escaneos': 'ningún pase escaneado', 'escaneos por revisar': 'hay pases por revisar', 'falta el conteo de asistentes': 'falta contar asistentes', 'más escaneos que asistentes': 'hay más pases que asistentes' };
const c = (r, b = {}) => pedir(`coord/${r}`, { ...b, clave }).catch(() => ({ error: 'red' }));
// El aviso de la app, fijo en pantalla: se ve desde donde se tocó.
const toast = el('div', { className: 'prio-toast', role: 'status', hidden: true }); document.body.append(toast); let reloj;
const avisar = (t, mal, queda) => { clearTimeout(reloj); toast.className = `prio-toast${mal ? ' warn' : ''}`; toast.textContent = t; toast.hidden = !t; if (t && !queda) reloj = setTimeout(() => { toast.hidden = true; if (sinRed) avisar('Sin conexión', true, true); }, 5000); };
// Un toque por vez, y un respiro al terminar: lo que sube a ese lugar no recibe el segundo toque.
const hacer = async (r, b, bien) => {
  if (ocupado || Date.now() < quieto) return { error: 'ocupado' }; ocupado = true;
  try {
    const x = await c(r, b); if (x.error) { const t = DICHO[x.error] ?? 'Algo salió mal. Intentá de nuevo.'; avisar(t[0].toUpperCase() + t.slice(1), true); return x; }
    if (bien) { const t = bien(x); if (t) avisar(t); } acta = null; await ver(true); return x;
  } finally { ocupado = false; quieto = Date.now() + 600; }
};
// La ventana de confirmación de la app (view/feedback.js), para lo que borra algo que no vuelve.
const confirmar = (titulo, sujeto, textos, accion, si) => {
  const antes = document.activeElement, cerrar = () => { fondo.remove(); app.inert = false; antes?.isConnected && antes.focus(); }, no = el('button', { className: 'conflict-modal-btn cancel', onclick: cerrar }, 'Cancelar');
  const fondo = el('div', { className: 'conflict-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': titulo, onkeydown: e => e.key === 'Escape' && cerrar(), onclick: e => e.target === fondo && cerrar() }, el('div', { className: 'conflict-modal-box' }, el('div', { className: 'conflict-modal-hdr' }, titulo),
    el('div', { className: 'conflict-modal-body' }, el('div', { className: 'cm-subject' }, sujeto), ...textos.map(t => el('div', {}, t))), el('div', { className: 'conflict-modal-btns' }, el('button', { className: 'conflict-modal-btn confirm', onclick: () => { cerrar(); si(); } }, accion), no)));
  document.body.append(fondo); app.inert = true; no.focus();
};
const qr = (t, nombre) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = el('div', { className: 'qr', role: 'img', 'aria-label': nombre }); n.innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); return n; };
const num = n => n == null ? '–' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const escribiendo = () => app.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
async function ver(forzar) {
  if (!forzar && (escribiendo() || ocupado)) return;
  const mio = ++turno, d = await c('ver'); if (mio !== turno || (!forzar && escribiendo())) return;
  if (d.error) {
    huella = ''; if (d.error === 'clave') return app.replaceChildren(encabezado(), vacio('link', 'El enlace no funciona'));
    // Lo que ya estaba en pantalla se queda; solo se avisa.
    sinRed = true; if (app.querySelector('.ag-view')) { if (toast.hidden) avisar('Sin conexión', true, true); return; } return app.replaceChildren(encabezado(), vacio('alert', 'Sin conexión'));
  }
  if (sinRed) { sinRed = false; if (toast.textContent === 'Sin conexión') avisar(''); }
  const cerrada = d.ahora >= +new Date(d.cierre); if (acta && acta.listo !== cerrada) acta = null;
  const h = JSON.stringify({ ...d, ahora: 0 }) + Math.floor(d.ahora / 60000); if (!forzar && h === huella) return; huella = h;
  if (!d.funciones.length) return app.replaceChildren(encabezado(d.festival?.nombre), vista(vacio('film', 'Todavía no hay funciones')));
  const B = borrador, deId = id => d.funciones.find(x => x.id === id), nombre = id => { const f = deId(id); return `${f.titulo}, ${f.sala}, ${hora(f.inicio)}`; };
  const sec = (ic, t, ...n) => el('section', {}, seccion(ic, t), el('div', { className: 'bloque' }, ...n)), parr = (...n) => el('p', { className: 'texto' }, ...n);
  const boton = (t, onclick) => el('button', { className: 'pv-btn-later', onclick }, t), cta = (t, onclick) => el('button', { className: 'auth-send-btn', onclick }, t), botones = (...n) => el('div', { className: 'botones' }, ...n);
  const salto = (t, x) => boton(t, () => hacer('reloj', { hora: x })), f1 = d.funciones[0], medio = +new Date(f1.cierra);
  // Los selectores arrancan vacíos: nadie mueve pases por dejar lo que venía puesto.
  const elegir = (rotulo, campo, filas) => { const s = el('select', { className: 'sheet-input', 'aria-label': rotulo, onchange: e => { B[campo] = e.target.value; } }, el('option', { value: '' }, 'Elegí'), ...filas.map(([v, t]) => el('option', { value: v }, t))); s.value = B[campo]; return el('label', { className: 'campo' }, rotulo, s); };
  const lista = d.funciones.map(f => [f.id, nombre(f.id)]);
  const quien = el('input', { className: 'sheet-input', value: B.quien, maxLength: 60, oninput: e => { B.quien = e.target.value; } });
  const marcas = d.funciones.map(f => el('input', { type: 'checkbox', value: f.id, checked: !B.sin[f.id], onchange: e => { B.sin[f.id] = !e.target.checked; } }));
  const invitar = async () => {
    const n = B.quien.trim(), fs = d.funciones.filter(f => !B.sin[f.id]).map(f => f.id);
    if (!n) return avisar('Escribí el nombre.', true); if (d.voluntarios.some(v => v.nombre.toLowerCase() === n.toLowerCase())) return avisar('Ese nombre ya está. Usá otro.', true); if (!fs.length) return avisar('Elegí una función.', true);
    await hacer('invitar', { nombre: n, funciones: fs }, r => { invitacion = { nombre: n, enlace: r.enlace }; B.quien = ''; B.sin = {}; });
  };
  const mover = () => {
    const v = d.voluntarios.find(x => x.id === B.vol), de = deId(B.de), a = deId(B.a); if (!v) return avisar('Elegí un voluntario.', true); if (!de || !a) return avisar('Elegí las dos funciones.', true); if (de === a) return avisar('Elegí otra función.', true);
    confirmar('Corregir función', v.nombre, [`De: ${nombre(de.id)}`, `A: ${nombre(a.id)}`, ...(de.obra !== a.obra ? ['Los votos de esos pases dejan de contar.', 'Si los movés de vuelta, se recuperan.'] : [])], 'Mover pases',
      () => hacer('reasignar', { voluntario: v.id, de: de.id, a: a.id }, r => { B.vol = B.de = B.a = ''; return `Pases movidos: ${r.escaneos}. Votos anulados: ${r.votos_anulados}.${r.votos_recuperados ? ` Votos recuperados: ${r.votos_recuperados}.` : ''}`; }));
  };
  // Grande y primero, solo una: la primera que ya empezó y falta contar; si no hay, la próxima. El resto, en chico.
  const viva = f => !f.cancelada, abre = f => +new Date(f.inicio) - 30 * 60e3, empezo = f => d.ahora >= +new Date(f.inicio);
  const falta = f => viva(f) && empezo(f) && f.conteo == null && !cerrada, faltan = d.funciones.filter(falta), proxima = d.funciones.filter(f => viva(f) && !empezo(f));
  const grande = faltan[0] ?? proxima[0], orden = [...new Set([...faltan, ...(grande ? [grande] : []), ...d.funciones])];
  const tarjeta = f => {
    const g = f === grande; if (!viva(f)) return ficha(f, g, parr('Función cancelada')); if (d.ahora < abre(f)) return ficha(f, g, parr(`Abre ${alas(abre(f))}`));
    const contada = f.conteo != null, campo = !cerrada && empezo(f) && (!contada || B.cambiar[f.id]);
    const estado = [empezo(f) && (f.motivo ? parr(`No cuenta: ${DICHO[f.motivo] ?? f.motivo}`) : confirmado('Cuenta para el premio')), parr(`Pases: ${f.escaneos}`), contada && parr(`Asistentes: ${f.conteo}`), d.ahora < +new Date(f.abre) && parr(`Votos ${desde(f.abre)}`)];
    const t = ficha(f, g, estado, contada && !campo && !cerrada && boton('Cambiar', () => { B.cambiar[f.id] = true; ver(true); })); if (!campo) return t;
    const n = el('input', { className: 'sheet-input', type: 'number', min: 0, inputMode: 'numeric', value: B.conteo[f.id] ?? f.conteo ?? '', 'aria-label': `Asistentes en ${nombre(f.id)}`, oninput: e => { B.conteo[f.id] = e.target.value; } });
    const guardar = () => { const x = Number(n.value); if (n.value === '' || !Number.isInteger(x) || x < 0 || x > 99999) return avisar('Ingresá un número.', true);
      hacer('conteo', { funcion: f.id, conteo: x }, () => { delete B.conteo[f.id]; delete B.cambiar[f.id]; return `Guardado: ${x} en ${f.titulo}`; }); };
    t.append(el('div', { className: 'ficha-accion conteo' }, parr('¿Cuántos entraron?'), n, g ? cta('Guardar', guardar) : boton('Guardar', guardar))); return t;
  };
  const resolver = (r, acepta) => boton(acepta ? 'Aceptar' : 'Rechazar', () => hacer('resolver', { pase: r.pase, funcion: r.funcion, acepta }, () => acepta ? 'Pase aceptado' : 'Pase rechazado'));
  // Igual que «Eliminar cuenta» en la app: el mismo botón pide un segundo toque y a los 4 segundos se arrepiente solo.
  const borrar = el('button', { className: 'auth-delete-btn', onclick: () => { const t = Date.now() - armado; if (t < 600) return; if (t > 4000) { armado = Date.now(); pintar(); return setTimeout(pintar, 4050); } armado = 0; pintar(); invitacion = null; borrador = limpio(); hacer('reiniciar', {}, () => 'Se borró todo'); } });
  const pintar = () => { const si = Date.now() - armado < 4000; borrar.textContent = si ? 'Tocá de nuevo para confirmar' : 'Borrar y empezar de nuevo'; borrar.classList.toggle('armado', si); }; pintar(); if (armado) setTimeout(pintar, Math.max(0, armado + 4050 - Date.now()));
  const fuera = acta?.listo ? (acta.funciones ?? []).filter(x => x.no_suma) : [];
  app.replaceChildren(encabezado(d.festival.nombre, `Prueba · ${dia(d.ahora)}, ${hora(d.ahora)}`),
    vista(
      d.revisar.length > 0 && sec('alert', 'Por revisar', ...d.revisar.map(r => el('div', { className: 'bloque' }, parr(el('b', {}, r.titulo), el('br'), `${hora(r.hora)} · ${r.nombre} · ${DICHO[r.motivo] ?? r.motivo}`),
        cerrada ? parr('El acta ya cerró.') : botones(resolver(r, true), resolver(r, false))))),
      el('section', {}, seccion('film', 'Funciones', el('span', { className: 'count-badge cb-neutral' }, d.funciones.length)), el('div', { className: 'funciones' }, orden.map(tarjeta))),
      sec('user', 'Invitar voluntario', el('label', { className: 'campo' }, 'Nombre del voluntario', quien), el('div', {}, ...marcas.map(m => el('label', { className: 'marca' }, m, nombre(m.value)))), boton('Crear invitación', invitar),
        invitacion && parr(el('b', {}, invitacion.nombre), el('br'), 'Que la escanee con su cámara.'), invitacion && qr(invitacion.enlace, `Invitación de ${invitacion.nombre}`)),
      sec('ticket', 'Pase del público', parr('Escanealo con el otro teléfono.'), qr(`${location.origin}/`, 'Pase del público')),
      d.voluntarios.length > 0 && !cerrada && sec('switch', 'Corregir función', elegir('Voluntario', 'vol', d.voluntarios.map(v => [v.id, v.nombre])), elegir('Función equivocada', 'de', lista), elegir('Función correcta', 'a', lista), boton('Mover pases', mover)),
      sec('award', 'Acta', (cerrada && !acta ? cta : boton)('Ver acta', async () => { const x = await c('acta'); if (x.error) return avisar(DICHO[x.error] ?? 'Algo salió mal. Intentá de nuevo.', true); acta = x; ver(true); }), acta && !acta.listo && parr(`Disponible el ${dia(acta.desde)} ${alas(acta.desde)}`),
        acta?.listo && el('table', {}, el('tr', {}, ['Obra', 'Votos', 'Promedio', 'Puntaje'].map(t => el('th', {}, t))), ...acta.obras.map(o => el('tr', {}, el('td', {}, `${o.puesto ? `${o.puesto}. ` : ''}${o.obra}`), el('td', {}, o.votos ?? `Menos de ${acta.minimo}`), el('td', {}, num(o.promedio)), el('td', {}, num(o.ajustado))))),
        ...fuera.map(x => parr(el('b', {}, nombre(x.funcion)), el('br'), `No cuenta: ${DICHO[x.no_suma] ?? x.no_suma}`))),
      // Todo lo que no existirá en el producto va junto y al final.
      sec('clock', 'Solo para la prueba', botones(salto('Abrir votación', f1.abre), salto('Mañana, 9 a. m.', medio - 3 * 36e5), salto('Mañana, mediodía', medio), salto('Cerrar acta', d.cierre), salto('Ahora', Date.now())),
        ...(cerrada ? [] : d.funciones.filter(f => viva(f) && empezo(f)).flatMap(f => [parr(nombre(f.id)), boton('Sumar 12 de prueba', () => hacer('relleno', { funcion: f.id }, () => 'Listo'))])),
        parr('En la prueba, los emails llegan acá.'), ...d.mensajes.map(m => parr(`${hora(m.creado)} · ${m.correo} · `, m.enlace ? el('a', { href: m.enlace, target: '_blank', rel: 'noreferrer' }, m.texto) : m.texto)), borrar)));
}
ver(true); setInterval(() => ver(), 3000);
