import { $, pedir, el, hora, alas, desde, dia, encabezado, vista, seccion, vacio, ficha, confirmado } from '/comun.js';
import qrcode from '/qrcode.js';
const app = $('#app'), clave = location.hash.slice(1); let invitacion = null, acta = null, nota = '', huella = '';
// Los códigos del servidor no salen a pantalla: acá se dicen en palabras simples.
const DICHO = { 'número': 'Ingresá un número.', 'función': 'Elegí otra función.', 'acta cerrada': 'El acta ya cerró.', 'no hay nada por revisar': 'Ya estaba revisado.',
  'primero invita a un voluntario': 'Primero invitá a alguien.', 'pase creado después de la entrada': 'pase creado tarde', 'voluntario dado de baja': 'voluntario retirado', 'puerta no asignada': 'no era su función', 'fuera de horario': 'fuera de hora',
  cancelada: 'función cancelada', 'sin escaneos': 'ningún pase escaneado', 'escaneos por revisar': 'hay pases por revisar', 'falta el conteo de asistentes': 'falta contar asistentes', 'más escaneos que asistentes': 'hay más pases que asistentes' };
const c = (r, b = {}) => pedir(`coord/${r}`, { ...b, clave });
const hacer = async (r, b) => { const x = await c(r, b); nota = x.error ? (x.error === 'cancelada' ? 'Función cancelada' : DICHO[x.error] ?? 'Algo salió mal. Intentá de nuevo.') : ''; await ver(true); return x; };
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = el('div', { className: 'qr' }); n.innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); return n; };
const num = n => n == null ? '–' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
async function ver(forzar) {
  if (!forzar && (app.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName))) return;
  const d = await c('ver'); if (d.error) return app.replaceChildren(encabezado(), vacio('link', 'El enlace no funciona'));
  const h = JSON.stringify({ ...d, ahora: 0 }) + Math.floor(d.ahora / 60000) + nota; if (!forzar && h === huella) return; huella = h;
  const nombre = id => { const f = d.funciones.find(x => x.id === id); return `${f.titulo}, ${f.sala}, ${hora(f.inicio)}`; };
  const opciones = () => d.funciones.map(f => el('option', { value: f.id }, nombre(f.id)));
  const quien = el('input', { className: 'sheet-input', placeholder: 'Nombre', 'aria-label': 'Nombre del voluntario' }), marcas = d.funciones.map(f => el('input', { type: 'checkbox', value: f.id, checked: true }));
  const vol = el('select', { className: 'sheet-input', 'aria-label': 'Voluntario' }, d.voluntarios.map(v => el('option', { value: v.id }, v.nombre))), de = el('select', { className: 'sheet-input', 'aria-label': 'Función equivocada' }, opciones()), a = el('select', { className: 'sheet-input', 'aria-label': 'Función correcta' }, opciones());
  const salto = (t, x) => el('button', { className: 'pv-btn-later', onclick: () => hacer('reloj', { hora: x }) }, t), f1 = d.funciones[0], medio = +new Date(f1.cierra);
  const sec = (ic, t, ...n) => el('section', {}, seccion(ic, t), el('div', { className: 'bloque' }, ...n)), parr = (...n) => el('p', { className: 'texto' }, ...n);
  const boton = (t, onclick) => el('button', { className: 'pv-btn-later', onclick }, t), cta = (t, onclick) => el('button', { className: 'auth-send-btn', onclick }, t), botones = (...n) => el('div', { className: 'botones' }, ...n);
  // Igual que en el pase: grande y primero lo que espera algo de quien coordina (ya abrió y falta contar); si no hay nada, la próxima. El resto, en chico.
  const abre = f => +new Date(f.inicio) - 30 * 60e3, porAbrir = f => d.ahora < abre(f), faltan = d.funciones.filter(f => !porAbrir(f) && f.conteo == null);
  const grandes = faltan.length ? faltan : d.funciones.filter(porAbrir).slice(0, 1), resto = d.funciones.filter(f => !grandes.includes(f));
  const tarjeta = f => {
    const grande = grandes.includes(f); if (porAbrir(f)) return ficha(f, grande, parr(`Abre ${alas(abre(f))}`));
    const n = el('input', { className: 'sheet-input', type: 'number', min: 0, inputMode: 'numeric', value: f.conteo ?? '', 'aria-label': `Asistentes en ${nombre(f.id)}` });
    const guardar = () => hacer('conteo', { funcion: f.id, conteo: n.value === '' ? null : Number(n.value) }), sumar = boton('Sumar 12 de prueba', () => hacer('relleno', { funcion: f.id }));
    const t = ficha(f, grande, [f.motivo ? parr(`No cuenta: ${DICHO[f.motivo] ?? f.motivo}`) : confirmado('Cuenta para el premio'), parr(`Pases: ${f.escaneos}`), parr(`Votos ${desde(f.abre)}`)]);
    t.append(el('div', { className: 'ficha-accion conteo' }, parr('¿Cuántos entraron?'), n, ...(grande ? [cta('Guardar', guardar), sumar] : [botones(boton('Guardar', guardar), sumar)]))); return t;
  };
  app.replaceChildren(encabezado(d.festival.nombre, `Prueba · ${dia(d.ahora)}, ${hora(d.ahora)}`),
    nota ? el('div', { className: 'notice-banner', role: 'alert' }, el('div', { className: 'notice-banner-dot' }), el('div', { className: 'notice-banner-body' }, el('div', { className: 'notice-banner-text' }, nota))) : '',
    vista(
      d.revisar.length > 0 && sec('alert', 'Por revisar', ...d.revisar.map(r => el('div', { className: 'bloque' }, parr(`${r.titulo} · ${hora(r.hora)} · ${r.nombre} · ${DICHO[r.motivo] ?? r.motivo}`),
        botones(boton('Aceptar', () => hacer('resolver', { ...r, acepta: true })), boton('Rechazar', () => hacer('resolver', { ...r, acepta: false })))))),
      el('section', {}, seccion('film', 'Funciones', el('span', { className: 'count-badge cb-neutral' }, d.funciones.length)), el('div', { className: 'funciones' }, [...grandes, ...resto].map(tarjeta))),
      sec('user', 'Invitar voluntario', quien, el('div', {}, ...marcas.map(m => el('label', { className: 'marca' }, m, nombre(m.value)))),
        cta('Crear invitación', async () => { const r = await hacer('invitar', { nombre: quien.value, funciones: marcas.filter(m => m.checked).map(m => m.value) }); if (r.enlace) { invitacion = r.enlace; ver(true); } }),
        invitacion && parr('Que la escanee con su cámara.'), invitacion && qr(invitacion)),
      sec('ticket', 'Pase del público', parr('Escanealo con el otro teléfono.'), qr(`${location.origin}/`)),
      d.voluntarios.length > 0 && sec('switch', 'Corregir función', vol, de, a, boton('Mover pases', async () => { const r = await hacer('reasignar', { voluntario: vol.value, de: de.value, a: a.value }); if (r.ok) { nota = `Pases movidos: ${r.escaneos}. Votos anulados: ${r.votos_anulados}.`; ver(true); } })),
      sec('award', 'Acta', cta('Ver acta', async () => { acta = await c('acta'); ver(true); }), acta && !acta.listo && parr(`Disponible el ${dia(acta.desde)} ${alas(acta.desde)}`),
        acta?.listo && el('table', {}, el('tr', {}, ['Obra', 'Votos', 'Promedio', 'Puntaje'].map(t => el('th', {}, t))), ...acta.obras.map(o => el('tr', {}, el('td', {}, `${o.puesto ? `${o.puesto}. ` : ''}${o.obra}`), el('td', {}, o.votos ?? `Menos de ${acta.minimo}`), el('td', {}, num(o.promedio)), el('td', {}, num(o.ajustado)))))),
      sec('clock', 'Cambiar la hora', botones(salto('Abrir votación', f1.abre), salto('Mañana, 9 a. m.', medio - 3 * 36e5), salto('Mañana, mediodía', medio), salto('Cerrar acta', d.cierre), salto('Ahora', Date.now()))),
      sec('text', 'Mensajes', parr('En la prueba, los emails llegan acá.'), ...d.mensajes.map(m => parr(`${hora(m.creado)} · ${m.correo} · `, m.enlace ? el('a', { href: m.enlace, target: '_blank', rel: 'noreferrer' }, m.texto) : m.texto))),
      el('button', { className: 'auth-signout-btn', onclick: () => { acta = invitacion = null; hacer('reiniciar'); } }, 'Borrar y empezar de nuevo')));
}
ver(true); setInterval(() => ver(), 3000);
