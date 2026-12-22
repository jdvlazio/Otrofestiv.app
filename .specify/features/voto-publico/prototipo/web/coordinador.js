import { $, pedir, el, hora, alas, desde, dia, encabezado, vista, seccion, vacio, ficha, confirmado, alDia } from '/comun.js';
import qrcode from '/qrcode.js';
const app = $('#app'), clave = location.hash.slice(1); let invitacion = null, acta = null, huella = '', turno = 0, ocupado = false, quieto = 0, armado = 0, sinRed = false;
// Lo escrito y sin guardar vive acá, no en la pantalla: redibujar no lo borra.
const limpio = () => ({ conteo: {}, cambiar: {}, quien: '', sin: {}, vol: '', de: '', a: '', desde: '', hasta: '' }); let borrador = limpio();
// Los códigos del servidor no salen a pantalla: acá se dicen en palabras simples.
const DICHO = { red: 'Sin conexión. Intentá de nuevo.', cancelada: 'función cancelada', 'número': 'Ingresá un número.', 'función': 'Elegí otra función.', 'acta cerrada': 'El acta ya cerró.', 'sin pases': 'No hay entradas para corregir.', 'ya cambió': 'Eso ya cambió. Revisá de nuevo.', 'no hay nada por revisar': 'Ya estaba revisado.',
  'primero invita a un voluntario': 'Primero invitá a alguien.', 'pase creado después de la entrada': 'QR creado tarde', 'voluntario dado de baja': 'voluntario retirado', 'puerta no asignada': 'no era su función', 'fuera de horario': 'fuera de hora',
  'sin escaneos': 'ningún QR escaneado', 'escaneos por revisar': 'hay entradas por revisar', 'falta el conteo de asistentes': 'falta contar asistentes', 'más escaneos que asistentes': 'hay más QR que asistentes' };
const c = (r, b = {}) => pedir(`coord/${r}`, { ...b, clave }).catch(e => ({ error: e.servidor ? 'servidor' : 'red' }));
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
  const fondo = el('div', { className: 'conflict-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': titulo, onkeydown: e => { if (e.key === 'Escape') cerrar(); }, onclick: e => e.target === fondo && cerrar() }, el('div', { className: 'conflict-modal-box' }, el('div', { className: 'conflict-modal-hdr' }, titulo),
    el('div', { className: 'conflict-modal-body' }, el('div', { className: 'cm-subject' }, sujeto), ...textos.map(t => el('div', {}, t))), el('div', { className: 'conflict-modal-btns' }, el('button', { className: 'conflict-modal-btn confirm', onclick: () => { cerrar(); si(); } }, accion), no)));
  document.body.append(fondo); app.inert = true; no.focus();
};
const qr = (t, nombre) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = el('div', { className: 'qr', role: 'img', 'aria-label': nombre }); n.innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); return n; };
const num = n => n == null ? '–' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const escribiendo = () => app.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
async function ver(forzar) {
  if (!forzar && (escribiendo() || ocupado)) return;
  const mio = ++turno, d = await c('ver', { vol: borrador.vol, de: borrador.de }); if (mio !== turno || (!forzar && escribiendo())) return;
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
  // Los selectores arrancan vacíos: nadie corrige por dejar lo que venía puesto.
  const elegir = (rotulo, campo, filas) => { const s = el('select', { className: 'sheet-input', 'aria-label': rotulo, onchange: e => { B[campo] = e.target.value; if (['vol', 'de', 'a'].includes(campo)) B.desde = B.hasta = ''; ver(true); } }, el('option', { value: '' }, 'Elegí'), ...filas.map(([v, t]) => el('option', { value: v }, t))); s.value = B[campo]; if (!s.value) B[campo] = s.value = ''; return el('label', { className: 'campo' }, rotulo, s); };
  const lista = d.funciones.map(f => [f.id, nombre(f.id)]);
  const quien = el('input', { className: 'sheet-input', value: B.quien, maxLength: 60, oninput: e => { B.quien = e.target.value; } });
  const marcas = d.funciones.map(f => el('input', { type: 'checkbox', value: f.id, checked: !B.sin[f.id], onchange: e => { B.sin[f.id] = !e.target.checked; } }));
  const invitar = async () => {
    const n = B.quien.trim(), fs = d.funciones.filter(f => !B.sin[f.id]).map(f => f.id);
    if (!n) return avisar('Escribí el nombre.', true); if (d.voluntarios.some(v => v.nombre.toLowerCase() === n.toLowerCase())) return avisar('Ese nombre ya está. Usá otro.', true); if (!fs.length) return avisar('Elegí una función.', true);
    await hacer('invitar', { nombre: n, funciones: fs }, r => { invitacion = { nombre: n, enlace: r.enlace }; B.quien = ''; B.sin = {}; });
  };
  // Función equivocada: cada pregunta ofrece solo lo posible según la anterior.
  const pases = n => `${n} ${n === 1 ? 'entrada' : 'entradas'}`, deQuien = d.corregibles.filter(x => x.voluntario === B.vol), opciones = deQuien.filter(x => x.de === B.de && x.a);
  const sinRepetir = (filas, campo) => [...new Map(filas.map(x => [x[campo], x])).values()];
  // Si las dos funciones se cruzan, la hora del escaneo no dice cuál pase está mal: se pregunta el tramo.
  // Se calcula también al tocar «Corregir»: una respuesta recién cambiada no puede usar el tramo anterior.
  const MIN = 60e3, tramo = () => { const par = opciones.find(y => y.a === B.a), horas = (par?.horas ?? []).map(h => Math.floor(+new Date(h) / MIN) * MIN), minutos = [...new Set(horas)];
    return { minutos, cruce: !!par?.dudoso && minutos.length > 1, entre: (x, y) => horas.filter(h => h >= x && h <= y).length }; };
  const { minutos, cruce, entre } = tramo();
  const corregir = () => {
    const { minutos, cruce, entre } = tramo();
    const v = d.voluntarios.find(x => x.id === B.vol), x = opciones.find(y => y.a === B.a); if (!v || !x || (cruce && (!B.desde || !B.hasta))) return avisar('Respondé todas las preguntas.', true);
    const t0 = cruce ? +B.desde : minutos[0], t1 = cruce ? +B.hasta : minutos.at(-1), van = entre(t0, t1), de = deId(x.de), a = deId(x.a), quedan = x.total - van;
    confirmar('Corregir función', `${pases(van)} de ${v.nombre}`, [`Tenía abierta: ${nombre(de.id)}`, `La gente entró a: ${nombre(a.id)}`,
      quedan > 0 && `Por la hora, ${quedan === 1 ? 'otra entrada se queda' : `otras ${quedan} entradas se quedan`} en ${de.titulo}.`,
      de.obra !== a.obra && `Esas personas van a votar por\u00a0${a.titulo}. Si ya votaron por\u00a0${de.titulo}, ese voto no cuenta.`].filter(Boolean), 'Corregir',
      () => hacer('reasignar', { voluntario: v.id, de: de.id, a: a.id, desde: t0, hasta: t1 + MIN - 1 }, r => { B.vol = B.de = B.a = B.desde = B.hasta = ''; return `Corregido: ${pases(r.escaneos)} en ${a.titulo}`; }));
  };
  // Grande y primero, solo una: la primera que ya empezó y falta contar; si no hay, la próxima. El resto, en chico.
  const viva = f => !f.cancelada, abre = f => +new Date(f.inicio) - 30 * 60e3, empezo = f => d.ahora >= +new Date(f.inicio);
  const falta = f => viva(f) && empezo(f) && f.conteo == null && !cerrada, faltan = d.funciones.filter(falta), proxima = d.funciones.filter(f => viva(f) && !empezo(f));
  const grande = faltan[0] ?? proxima[0], orden = [...new Set([...faltan, ...(grande ? [grande] : []), ...d.funciones])];
  const tarjeta = f => {
    const g = f === grande; if (!viva(f)) return ficha(f, g, parr('Función cancelada')); if (d.ahora < abre(f)) return ficha(f, g, parr(`Abre ${alas(abre(f))}`));
    const contada = f.conteo != null, campo = !cerrada && empezo(f) && (!contada || B.cambiar[f.id]);
    const estado = [empezo(f) && (f.motivo ? parr(`No cuenta: ${DICHO[f.motivo] ?? f.motivo}`) : confirmado('Cuenta para el resultado')), parr(`QR escaneados: ${f.escaneos}`), contada && parr(`Asistentes: ${f.conteo}`), d.ahora < +new Date(f.abre) && parr(`Votos ${desde(f.abre)}`)];
    const t = ficha(f, g, estado, contada && !campo && !cerrada && boton('Cambiar', () => { B.cambiar[f.id] = true; ver(true); })); if (!campo) return t;
    const n = el('input', { className: 'sheet-input', type: 'number', min: 0, inputMode: 'numeric', value: B.conteo[f.id] ?? f.conteo ?? '', 'aria-label': `Asistentes en ${nombre(f.id)}`, oninput: e => { B.conteo[f.id] = e.target.value; } });
    const guardar = () => { const x = Number(n.value); if (n.value === '' || !Number.isInteger(x) || x < 0 || x > 99999) return avisar('Ingresá un número.', true);
      hacer('conteo', { funcion: f.id, conteo: x }, () => { delete B.conteo[f.id]; delete B.cambiar[f.id]; return `Guardado: ${x} en ${f.titulo}`; }); };
    t.append(el('div', { className: 'ficha-accion conteo' }, parr('¿Cuántos entraron?'), n, g ? cta('Guardar', guardar) : boton('Guardar', guardar))); return t;
  };
  const resolver = (r, acepta) => boton(acepta ? 'Aceptar' : 'Rechazar', () => hacer('resolver', { pase: r.pase, funcion: r.funcion, acepta }, () => acepta ? 'Entrada aceptada' : 'Entrada rechazada'));
  // Igual que «Eliminar cuenta» en la app: el mismo botón pide un segundo toque y a los 4 segundos se arrepiente solo.
  const borrar = el('button', { className: 'auth-delete-btn', onclick: () => { const t = Date.now() - armado; if (t < 600) return; if (t > 4000) { armado = Date.now(); pintar(); return setTimeout(pintar, 4050); } armado = 0; pintar(); invitacion = null; borrador = limpio(); hacer('reiniciar', {}, () => 'Se borró todo'); } });
  const pintar = () => { const si = Date.now() - armado < 4000; borrar.textContent = si ? 'Tocá de nuevo para confirmar' : 'Borrar y empezar de nuevo'; borrar.classList.toggle('armado', si); }; pintar(); if (armado) setTimeout(pintar, Math.max(0, armado + 4050 - Date.now()));
  const fuera = acta?.listo ? (acta.funciones ?? []).filter(x => x.no_suma) : [];
  app.replaceChildren(encabezado(d.festival.nombre, `${d.prueba ? 'Prueba · ' : ''}${dia(d.ahora)}, ${hora(d.ahora)}`),
    vista(
      d.revisar.length > 0 && sec('alert', 'Por revisar', ...d.revisar.map(r => el('div', { className: 'bloque' }, parr(el('b', {}, r.titulo), el('br'), `${hora(r.hora)} · ${r.nombre} · ${DICHO[r.motivo] ?? r.motivo}`),
        cerrada ? parr('El acta ya cerró.') : botones(resolver(r, true), resolver(r, false))))),
      el('section', {}, seccion('film', 'Funciones', el('span', { className: 'count-badge cb-neutral' }, d.funciones.length)), el('div', { className: 'funciones' }, orden.map(tarjeta))),
      sec('user', 'Invitar voluntario', el('label', { className: 'campo' }, 'Nombre del voluntario', quien), el('div', {}, ...marcas.map(m => el('label', { className: 'marca' }, m, nombre(m.value)))), boton('Crear invitación', invitar),
        invitacion && parr(el('b', {}, invitacion.nombre), el('br'), 'Que la escanee con su cámara.'), invitacion && qr(invitacion.enlace, `Invitación de ${invitacion.nombre}`)),
      sec('ticket', 'Página del público', parr('Escanealo con el otro teléfono.'), qr(`${location.origin}/`, 'Página del público')),
      !cerrada && (d.corregibles.length > 0 || d.correccion) && sec('switch', 'Función equivocada', parr('Usalo si alguien escaneó con otra función abierta.'),
        d.corregibles.length > 0 && elegir('¿Quién escaneó?', 'vol', d.voluntarios.filter(v => d.corregibles.some(x => x.voluntario === v.id)).map(v => [v.id, v.nombre])),
        B.vol && elegir('¿Qué función tenía abierta?', 'de', sinRepetir(deQuien, 'de').map(x => [x.de, `${nombre(x.de)} · ${pases(x.total)}`])),
        B.vol && B.de && elegir('¿A qué función entró la gente?', 'a', opciones.map(x => [x.a, nombre(x.a)])),
        cruce && elegir('¿Desde qué hora?', 'desde', minutos.map(h => [h, hora(h)])),
        cruce && B.desde && elegir('¿Hasta qué hora?', 'hasta', minutos.filter(h => h >= +B.desde).map(h => [h, `${hora(h)} · ${pases(entre(+B.desde, h))}`])),
        B.vol && B.de && B.a && boton('Corregir', corregir),
        d.correccion && parr(el('b', {}, 'Última corrección'), el('br'), `${pases(d.correccion.pases)} de ${d.correccion.nombre}, ahora en ${nombre(d.correccion.a)}`),
        d.correccion && boton('Deshacer', () => hacer('deshacer', { id: d.correccion.id }, () => 'Corrección deshecha'))),
      sec('award', 'Acta', (cerrada && !acta ? cta : boton)('Ver acta', async () => { const x = await c('acta'); if (x.error) return avisar(DICHO[x.error] ?? 'Algo salió mal. Intentá de nuevo.', true); acta = x; ver(true); }), acta && !acta.listo && parr(`Disponible el ${dia(acta.desde)} ${alas(acta.desde)}`),
        acta?.listo && el('table', {}, el('tr', {}, ['Obra', 'Votos', 'Promedio', 'Puntaje'].map(t => el('th', {}, t))), ...acta.obras.map(o => el('tr', {}, el('td', {}, `${o.puesto ? `${o.puesto}. ` : ''}${o.obra}`), el('td', {}, o.votos ?? `Menos de ${acta.minimo}`), el('td', {}, num(o.promedio)), el('td', {}, num(o.ajustado))))),
        ...fuera.map(x => parr(el('b', {}, nombre(x.funcion)), el('br'), `No cuenta: ${DICHO[x.no_suma] ?? x.no_suma}`))),
      // Todo lo que no existirá en el producto va junto y al final.
      d.prueba && sec('clock', 'Solo para la prueba', d.controles && botones(salto('Abrir votación', f1.abre), salto('Mañana, 9 a. m.', medio - 3 * 36e5), salto('Mañana, mediodía', medio), salto('Cerrar acta', d.cierre), salto('Ahora', Date.now())),
        ...(cerrada || !d.controles ? [] : d.funciones.filter(f => viva(f) && empezo(f)).flatMap(f => [parr(nombre(f.id)), boton('Sumar 12 de prueba', () => hacer('relleno', { funcion: f.id }, () => 'Listo'))])),
        parr('En la prueba, los emails llegan acá.'), ...d.mensajes.map(m => parr(`${hora(m.creado)} · ${m.correo} · `, m.enlace ? el('a', { href: m.enlace, target: '_blank', rel: 'noreferrer' }, m.texto) : m.texto)), d.controles && borrar)));
}
ver(true); alDia(() => ver(), 10e3);
