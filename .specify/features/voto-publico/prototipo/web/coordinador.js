import { $, pedir, el, icono, dibujo, hora, alas, desde, dia, encabezado, vista, seccion, vacio, cargando, cara, alDia } from '/comun.js';
import qrcode from '/qrcode.js';
// Cuatro vistas con las piezas de la app: filas de lista, bandas, desplegable de filtro y hojas. El programa y los afiches llegan solos.
const app = $('#app'), clave = location.hash.slice(1); let hoja = null, modo = 'programa', lista = null, donde = 'funciones', elDia = null, sala = '', apartado = '', ult = null, obras = {}, pidio = 0, acta = null, huella = '', turno = 0, ocupado = false, quieto = 0, armado = 0, sinRed = false;
// Lo escrito y sin guardar vive acá, no en la pantalla: redibujar no lo borra.
const limpio = () => ({ conteo: {}, quien: '', salas: {}, sinDia: {}, vol: '', de: '', a: '', desde: '', hasta: '' }); let borrador = limpio();
// Los códigos del servidor no salen a pantalla: acá se dicen en palabras simples.
const DICHO = { red: 'Sin conexión. Intentá de nuevo.', cancelada: 'función cancelada', 'número': 'Ingresá un número.', 'función': 'Elegí otra función.', 'acta cerrada': 'El acta ya cerró.', 'sin pases': 'No hay entradas para corregir.', 'ya cambió': 'Eso ya cambió. Revisá de nuevo.', 'no hay nada por revisar': 'Ya estaba revisado.',
  'primero invita a un voluntario': 'Primero invitá a alguien.', 'pase creado después de la entrada': 'QR creado tarde', 'voluntario dado de baja': 'voluntario retirado', 'puerta no asignada': 'no era su función', 'fuera de horario': 'fuera de hora',
  'sin escaneos': 'ningún QR escaneado', 'escaneos por revisar': 'hay entradas por revisar', 'falta el conteo de asistentes': 'falta contar asistentes', 'más escaneos que asistentes': 'hay más QR que asistentes' };
const c = (r, b = {}) => pedir(`coord/${r}`, { ...b, clave }).catch(e => ({ error: e.servidor ? 'servidor' : 'red' }));
// El aviso de la app, fijo en pantalla: se ve desde donde se tocó.
const toast = el('div', { className: 'prio-toast', role: 'status', hidden: true }); document.body.append(toast); let reloj;
const avisar = (t, mal, queda) => { clearTimeout(reloj); toast.className = `prio-toast${mal ? ' warn' : ''}${hoja ? ' arriba' : ''}`; toast.textContent = t; toast.hidden = !t; if (t && !queda) reloj = setTimeout(() => { toast.hidden = true; if (sinRed) avisar('Sin conexión', true, true); }, 2800); };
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
  const antes = document.activeElement, cerrar = () => { fondo.remove(); app.inert = !!hoja; telon.inert = false; antes?.isConnected && antes.focus(); }, no = el('button', { className: 'conflict-modal-btn cancel', onclick: cerrar }, 'Cancelar');
  const fondo = el('div', { className: 'conflict-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': titulo, onkeydown: e => { if (e.key === 'Escape') cerrar(); }, onclick: e => e.target === fondo && cerrar() }, el('div', { className: 'conflict-modal-box' }, el('div', { className: 'conflict-modal-hdr' }, titulo),
    el('div', { className: 'conflict-modal-body' }, el('div', { className: 'cm-subject' }, sujeto), ...textos.map(t => el('div', {}, t))), el('div', { className: 'conflict-modal-btns' }, el('button', { className: 'conflict-modal-btn confirm', onclick: () => { cerrar(); si(); } }, accion), no)));
  document.body.append(fondo); app.inert = telon.inert = true; no.focus();
};
// La hoja de la app: sube desde abajo con una sola tarea. Qué hoja está abierta vive en «hoja»; se dibuja junto con la pantalla.
const telon = el('div', { className: 'av-sheet-overlay', onclick: e => e.target === telon && cerrarHoja(), onkeydown: e => { if (e.key === 'Escape') cerrarHoja(); } }); document.body.append(telon); let volverA = '';
const senas = n => n?.getAttribute?.('aria-label') || n?.textContent, enfocar = (raiz, t) => t && [...raiz.querySelectorAll('button,input')].find(n => senas(n) === t)?.focus({ preventScroll: true });
const abrirHoja = h => { if (Date.now() < quieto) return; volverA = senas(document.activeElement); hoja = h; avisar(''); redibujar(); };
const cerrarHoja = () => { hoja = null; Object.assign(borrador, { vol: '', de: '', a: '', desde: '', hasta: '' }); telon.classList.remove('open'); telon.replaceChildren(); app.inert = false; document.body.style.overflow = ''; enfocar(app, volverA); };
const ponerHoja = (titulo, sub, ...n) => { const nueva = telon.dataset.hoja !== hoja.t + (hoja.id ?? '') + titulo, sube = nueva ? 0 : telon.firstChild?.scrollTop ?? 0, tenia = telon.contains(document.activeElement) && senas(document.activeElement);
  telon.dataset.hoja = hoja.t + (hoja.id ?? '') + titulo; telon.replaceChildren(el('div', { className: 'auth-sheet-body', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo, tabIndex: -1 }, el('div', { className: 'sheet-handle-bar' }), el('div', { className: 'sheet-title' }, titulo), sub && el('div', { className: 'sheet-subtitle' }, sub), ...n.flat().filter(Boolean)));
  telon.classList.add('open'); app.inert = true; document.body.style.overflow = 'hidden'; telon.firstChild.scrollTop = sube; if (nueva) (telon.querySelector('input') ?? telon.firstChild).focus({ preventScroll: true }); else enfocar(telon, tenia); };
// El desplegable de filtro de la app (overlays.js, lugarOpen): bajo el botón, alineado a su derecha; se cierra al tocar afuera o al mover la página.
const cerrarLista = () => { lista?.remove(); lista = null; document.querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded', 'false'); };
const desplegar = (b, opciones, valor, poner) => { if (lista) return cerrarLista(); const q = b.getBoundingClientRect(), elegir = v => { cerrarLista(); poner(v); redibujar(); scrollTo(0, 0); };
  lista = el('div', { className: 'filter-drop', role: 'listbox', onkeydown: e => { const x = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[e.key]; if (x) { e.preventDefault(); document.activeElement[x]?.focus(); } if (e.key === 'Escape') { cerrarLista(); b.focus(); } } }, opciones.map(([v, t, n, ic]) => el('button', { className: `lugar-opt${v === valor ? ' on' : ''}`, role: 'option', 'aria-selected': String(v === valor), onclick: () => elegir(v) }, ic && dibujo(ic), el('span', {}, t), v === valor && dibujo('check', 'txt-amber-ml'), n != null && el('span', { className: 'lugar-cnt' }, n))));
  lista.style.top = `${q.bottom + 4}px`; lista.style.right = `${Math.max(8, document.documentElement.clientWidth - q.right)}px`; document.body.append(lista); const mas = () => lista?.classList.toggle('hay-mas', lista.scrollTop + lista.clientHeight < lista.scrollHeight - 4); lista.addEventListener('scroll', mas); mas(); b.setAttribute('aria-expanded', 'true'); (lista.querySelector('.on') ?? lista.firstChild).focus({ preventScroll: true }); };
addEventListener('pointerdown', e => { if (lista && !lista.contains(e.target) && !e.target.closest?.('[aria-expanded=true]')) cerrarLista(); }, true); addEventListener('scroll', () => lista && cerrarLista(), { passive: true }); addEventListener('resize', () => lista && cerrarLista());
const ancha = matchMedia('(min-width:768px)'); ancha.addEventListener('change', () => redibujar());
const qr = (t, nombre) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = el('div', { className: 'qr', role: 'img', 'aria-label': nombre }); n.innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); return n; };
const num = n => n == null ? '–' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 }), dos = n => Number(n).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), sinEmoji = t => (t ?? '').replace(/^[^\p{L}\p{N}(«]+/u, '');
const fecha = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), alMedio = f => new Date(`${f}T12:00:00-05:00`), mayus = t => t[0].toUpperCase() + t.slice(1);
const diaCorto = f => alMedio(f).toLocaleDateString('es-CO', { weekday: 'short', timeZone: 'America/Bogota' }).replace('.', ''), varios = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
// Los afiches viajan una sola vez; si aparece una obra nueva, se piden de nuevo. Sin ellos queda la boleta con el título.
async function traerAfiches(d) { if (Date.now() - pidio < 60e3 || d.funciones.every(f => obras[f.obra])) return; pidio = Date.now(); const r = await c('afiches'); if (r.obras) { obras = r.obras; ver(true); } }
// El programa no se repite en cada respuesta: si solo cambiaron las cuentas, se ponen sobre lo que ya estaba.
const juntar = r => r.error ? r : r.igual ? { ...ult, ahora: r.ahora } : r.cuentas ? { ...r, funciones: ult.funciones.map(f => { const [escaneos, por_revisar, conteo, motivo] = r.cuentas[f.id] ?? [0, 0, null, f.cancelada ? 'cancelada' : 'sin escaneos']; return { ...f, escaneos, por_revisar, conteo, motivo }; }) } : r;
// El acta en un archivo que abre Excel. Un título que empieza como fórmula se guarda como texto.
const guardarActa = async (nombre, filas) => { const celda = x => { const t = String(x ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`; }, a = new File([`\ufeff${filas.map(f => f.map(celda).join(';')).join('\r\n')}`], `${nombre}.csv`, { type: 'text/csv' });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [a] })) return navigator.share({ files: [a] }).catch(() => {}); const u = URL.createObjectURL(a); el('a', { href: u, download: a.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 10e3); };
const escribiendo = () => lista || document.activeElement?.tagName === 'INPUT';
const redibujar = () => ult && pintar(ult);
async function ver(forzar) {
  if (!forzar && (escribiendo() || ocupado)) return;
  const mio = ++turno, r = await c('ver', { vol: borrador.vol, de: borrador.de, huella: ult?.huella, programa: ult?.programa }); if (mio !== turno || (!forzar && escribiendo())) return;
  const d = juntar(r); if (!d.error) { ult = d; traerAfiches(d); }
  if (d.error) {
    huella = ''; if (d.error === 'clave') { ult = null; if (hoja) cerrarHoja(); document.body.classList.remove('con-barra'); return app.replaceChildren(encabezado(), vacio('link', 'El enlace no funciona', 'Pedí uno nuevo a Otrofestiv.')); }
    // Lo que ya estaba en pantalla se queda; solo se avisa.
    if (app.querySelector('.ag-view')) { if (d.error === 'red') { sinRed = true; if (toast.hidden) avisar('Sin conexión', true, true); } return; }
    return app.replaceChildren(encabezado(), vacio('alert', d.error === 'red' ? 'Sin conexión' : 'Algo salió mal', null, el('button', { className: 'empty-state-cta', onclick: () => ver(true) }, 'Reintentar')));
  }
  if (sinRed) { sinRed = false; if (toast.textContent === 'Sin conexión') avisar(''); }
  const h = JSON.stringify({ ...d, ahora: 0 }) + Math.floor(d.ahora / 60000); if (!forzar && h === huella) return; huella = h; pintar(d);
}
function pintar(d) {
  const cerrada = d.ahora >= +new Date(d.cierre); if (acta && acta.listo !== cerrada) acta = null;
  if (!d.funciones.length) return app.replaceChildren(encabezado(d.festival?.nombre), vista(vacio('film', 'Todavía no hay funciones')));
  const B = borrador, deId = id => d.funciones.find(x => x.id === id), nombre = id => { const f = deId(id); return `${f.titulo}, ${f.sala}, ${hora(f.inicio)}`; };
  const hoy = fecha(d.ahora), cuando = f => `${mayus(dia(f.inicio))} · ${hora(f.inicio)} · ${f.sala}`;
  // ── Piezas ──
  const badge = (n, tono = 'neutral') => el('span', { className: `count-badge cb-${tono}` }, n);
  const sec = (ic, t, ...n) => el('section', {}, seccion(ic, t), ...n), bloque = (...n) => el('div', { className: 'bloque' }, ...n), parr = (...n) => el('p', { className: 'texto' }, ...n);
  const boton = (t, onclick) => el('button', { className: 'pv-btn-later', onclick }, t), cta = (t, onclick) => el('button', { className: 'auth-send-btn', onclick }, t), botones = (...n) => el('div', { className: 'botones' }, ...n);
  const pill = (t, onclick, pide, nombre) => el('button', { className: `suggestion-add${pide ? ' pide' : ''}`, onclick, 'aria-label': nombre ?? t }, t);
  const aviso = (ic, t, tono = 'amb') => el('div', { className: `ctx-aviso ${tono}` }, dibujo(ic), mayus(t));
  // La fila de lista de la app (.int-item): afiche, hora en ámbar, título, dato y, a la derecha, lo que se puede hacer.
  const fila = ({ antes, cuando, titulo, sello, punto, metas = [], pie, fin, alTocar, clase = '' }) => el(alTocar ? 'button' : 'div', { className: `int-item ${clase}`, ...(alTocar && { onclick: alTocar }) }, antes,
    el('div', { className: 'int-item-info' }, cuando && el('div', { className: 'int-item-when' }, cuando), el('div', { className: 'int-item-title' }, sello && el('span', { className: 'notice-badge' }, sello), el('span', { className: 'int-item-name' }, titulo), punto && el('span', { className: 'live-dot row-dot', role: 'img', 'aria-label': 'En curso' })),
      ...metas.filter(Boolean).map(m => el('div', { className: 'int-item-meta' }, m)), pie), fin ?? (alTocar && dibujo('chevronR', 'int-item-actions')));
  const hojaCta = (t, onclick) => el('button', { className: 'auth-send-btn', onclick }, t), cancelar = (t = 'Cancelar') => el('button', { className: 'auth-cancel', onclick: cerrarHoja }, t), rotulo = t => el('div', { className: 'av-sheet-lbl' }, t);
  const opcion = (t, n, si, onclick) => el('button', { className: `lugar-opt${si ? ' on' : ''}`, 'aria-pressed': String(!!si), onclick }, el('span', {}, t), si && dibujo('check', 'txt-amber-ml'), n != null && el('span', { className: 'lugar-cnt' }, n));
  // ── El festival por días y salas: sale del programa, nadie lo ordena a mano ──
  const porNombre = (x, y) => x.localeCompare(y, 'es', { numeric: true }), dias = [...new Set(d.funciones.map(f => fecha(f.inicio)))].sort(), salas = [...new Set(d.funciones.map(f => f.sala))].sort(porNombre), deEntrada = dias.find(x => x >= hoy) ?? dias.at(-1);
  const esteDia = dias.includes(elDia) ? elDia : deEntrada, enDia = f => fecha(f.inicio) === esteDia; if (!salas.includes(sala)) sala = '';
  const irA = (v, x = {}) => { donde = v; if ('modo' in x) modo = x.modo; if ('dia' in x) elDia = x.dia === deEntrada ? null : x.dia; if ('sala' in x) sala = x.sala; avisar(''); redibujar(); scrollTo(0, 0); ver(true); };
  const viva = f => !f.cancelada, abre = f => +new Date(f.inicio) - 30 * 60e3, cierra = f => +new Date(f.inicio) + 20 * 60e3, empezo = f => d.ahora >= +new Date(f.inicio);
  // Se cuenta donde se escaneó algún QR, y al cerrar la entrada: sin escaneos no hay votos, y pedir el número sería trabajo de más.
  const falta = f => viva(f) && d.ahora > cierra(f) && f.escaneos > 0 && f.conteo == null && !cerrada, pendientes = d.funciones.filter(falta); if (cerrada) modo = 'programa';
  const lasDe = modo === 'contar' ? pendientes : d.funciones.filter(enDia), delDia = lasDe.filter(f => !sala || f.sala === sala);
  // El día en orden de lo que hay que hacer: la gente que está entrando, contar, lo que viene y lo que ya pasó.
  const entrando = f => viva(f) && d.ahora >= abre(f) && d.ahora <= cierra(f), viene = f => viva(f) && d.ahora < abre(f);
  const grupos = modo === 'contar' ? dias.map(x => ['calendar', mayus(dia(alMedio(x))), delDia.filter(f => fecha(f.inicio) === x)]) : [['ticket', 'Entrando ahora', delDia.filter(entrando)], ['alert', esteDia === hoy ? 'Por contar hoy' : 'Por contar', delDia.filter(falta), 'amber'], ['clock', 'Próximas', delDia.filter(viene)],
    ['film', 'Terminadas', delDia.filter(f => viva(f) && !entrando(f) && !falta(f) && !viene(f))], ['x', 'Canceladas', delDia.filter(f => !viva(f))]];
  const funcion = f0 => {
    const f = { ...f0, ...obras[f0.obra] }, antes = cara(f, 'int-item-poster', f.titulo), base = { antes, cuando: hora(f.inicio), titulo: f.titulo };
    if (!viva(f)) return fila({ ...base, sello: 'CANCELADA', metas: [f.sala], clase: 'is-cancelled' });
    const movida = f.antes && [+new Date(f.antes.inicio) !== +new Date(f.inicio) && `${dia(f.antes.inicio) === dia(f.inicio) ? '' : `${dia(f.antes.inicio)}, `}${hora(f.antes.inicio)}`, f.antes.sala !== f.sala && f.antes.sala].filter(Boolean).join(' · ');
    const contada = f.conteo != null, ya = d.ahora > cierra(f), puede = !cerrada && ya, contar = () => abrirHoja({ t: 'contar', id: f.id });
    const nadie = entrando(f) && empezo(f) && !f.escaneos, n = fila({ ...base, sello: movida && 'REPROG.', punto: entrando(f), metas: [f.sala, movida && `Antes: ${movida}`, viene(f) ? `Abre ${alas(abre(f))}` : [f.escaneos ? varios(f.escaneos, 'QR escaneado', 'QR escaneados') : !nadie && 'Ningún QR escaneado', contada && varios(f.conteo, 'asistente', 'asistentes')].filter(Boolean).join(' · ')],
      pie: nadie ? aviso('alert', 'Ningún QR escaneado') : ya && !falta(f) && f.motivo !== 'sin escaneos' && (f.motivo ? aviso('alert', `No cuenta: ${DICHO[f.motivo] ?? f.motivo}`) : aviso('check', 'Cuenta para el resultado', 'grn')),
      fin: puede && el('div', { className: 'int-item-actions' }, pill(contada ? 'Cambiar' : 'Contar', contar, falta(f), `${contada ? 'Cambiar' : 'Contar'} asistentes en ${nombre(f.id)}`)) });
    return n;
  };
  // ── Voluntarios: cada uno cubre salas enteras; si el festival mueve o suma una función ahí, le llega sola ──
  const porVenir = d.funciones.filter(f => !f.cancelada && d.ahora <= cierra(f)), salasVivas = salas.filter(x => porVenir.some(f => f.sala === x)), diasVivos = dias.filter(x => porVenir.some(f => fecha(f.inicio) === x));
  const elegidas = () => salasVivas.length === 1 ? salasVivas : salasVivas.filter(x => B.salas[x]), losDias = () => diasVivos.filter(x => !B.sinDia[x]), corto = x => `${mayus(diaCorto(x))} ${+x.slice(8)}`;
  const invitar = async () => {
    const n = B.quien.trim(), ss = elegidas(), ds = losDias();
    if (!n) return avisar('Escribí el nombre.', true); if (d.voluntarios.some(v => v.activo !== false && v.nombre.toLowerCase() === n.toLowerCase())) return avisar('Ese nombre ya está. Usá otro.', true); if (!ss.length) return avisar('Elegí una sala.', true); if (!ds.length) return avisar('Elegí un día.', true);
    if (!porVenir.some(f => ss.includes(f.sala) && ds.includes(fecha(f.inicio)))) return avisar('Esas salas no tienen funciones esos días.', true);
    await hacer('invitar', { nombre: n, salas: ss, dias: ds.length === diasVivos.length ? [] : ds }, r => { hoja = { t: 'qr', id: n, enlace: r.enlace }; B.quien = ''; B.salas = {}; B.sinDia = {}; });
  };
  const cubre = v => v.cubre ? [v.cubre.salas.join(', '), v.cubre.dias.length ? v.cubre.dias.map(corto).join(', ') : dias.length > 1 && 'Todos los días'].filter(Boolean).join(' · ') : (v.funciones ?? []).map(id => deId(id) && nombre(id)).filter(Boolean).join(' · ');
  const activos = d.voluntarios.filter(v => v.activo !== false), cubierta = f => activos.some(v => v.cubre ? v.cubre.salas.includes(f.sala) && (!v.cubre.dias.length || v.cubre.dias.includes(fecha(f.inicio))) : v.funciones?.includes(f.id)), solas = salasVivas.filter(x => porVenir.some(f => f.sala === x && !cubierta(f)));
  // ── Función equivocada: una pregunta por vez, y cada una ofrece solo lo posible según la anterior ──
  const pases = n => `${n} ${n === 1 ? 'entrada' : 'entradas'}`, deQuien = d.corregibles.filter(x => x.voluntario === B.vol), opciones = deQuien.filter(x => x.de === B.de && x.a), sinRepetir = (filas, campo) => [...new Map(filas.map(x => [x[campo], x])).values()];
  // Si las dos funciones se cruzan, la hora del escaneo no dice cuál pase está mal: se pregunta el tramo.
  const MIN = 60e3, par = opciones.find(y => y.a === B.a), horas = (par?.horas ?? []).map(h => Math.floor(+new Date(h) / MIN) * MIN), minutos = [...new Set(horas)], cruce = !!par?.dudoso && minutos.length > 1, entre = (x, y) => horas.filter(h => h >= x && h <= y).length;
  const corregir = () => {
    const paso = (titulo, campo, filas) => ponerHoja(titulo, null, el('div', { className: 'opciones' }, campo !== 'vol' && el('button', { className: 'lugar-opt lugar-back', onclick: () => { const orden = ['vol', 'de', 'a', 'desde', 'hasta'], i = orden.indexOf(campo); for (const c of orden.slice(i - 1)) B[c] = ''; ver(true); } }, dibujo('chevronL'), el('span', {}, 'Volver')),
      filas.map(([v, t, n]) => el('button', { className: 'lugar-opt', onclick: () => { if (Date.now() < quieto) return; quieto = Date.now() + 350; B[campo] = v; ver(true); } }, el('span', {}, el('b', {}, t), n && el('small', {}, n))))), cancelar());
    const deFuncion = (id, ...mas) => { const f = deId(id); return [id, f.titulo, [`${enDia(f) ? '' : `${corto(fecha(f.inicio))} · `}${hora(f.inicio)}`, f.sala, ...mas].join(' · ')]; };
    if (!B.vol) return paso('¿Quién escaneó?', 'vol', d.voluntarios.filter(v => d.corregibles.some(x => x.voluntario === v.id)).map(v => [v.id, v.nombre, cubre(v)]));
    if (!B.de) return paso('¿Qué función tenía abierta?', 'de', sinRepetir(deQuien, 'de').map(x => deFuncion(x.de, pases(x.total))));
    if (!B.a) return paso('¿A qué función entró la gente?', 'a', opciones.map(x => deFuncion(x.a)));
    if (cruce && !B.desde) return paso('¿Desde qué hora?', 'desde', minutos.map(h => [h, hora(h)]));
    if (cruce && !B.hasta) return paso('¿Hasta qué hora?', 'hasta', minutos.filter(h => h >= +B.desde).map(h => [h, hora(h), pases(entre(+B.desde, h))]));
    const v = d.voluntarios.find(x => x.id === B.vol); if (!v || !par) { B.a = ''; return corregir(); }
    const t0 = cruce ? +B.desde : minutos[0], t1 = cruce ? +B.hasta : minutos.at(-1), van = entre(t0, t1), de = deId(par.de), a = deId(par.a), quedan = par.total - van;
    ponerHoja('Corregir función', `${pases(van)} de ${v.nombre}`, bloque(fila({ cuando: 'Tenía abierta', titulo: de.titulo, metas: [`${hora(de.inicio)} · ${de.sala}`] }), fila({ cuando: 'La gente entró a', titulo: a.titulo, metas: [`${hora(a.inicio)} · ${a.sala}`] }),
      quedan > 0 && parr(`Por la hora, ${quedan === 1 ? 'otra entrada se queda' : `otras ${quedan} entradas se quedan`} en ${de.titulo}.`), de.obra !== a.obra && parr(`Esas personas van a votar por\u00a0${a.titulo}. Si ya votaron por\u00a0${de.titulo}, ese voto no cuenta.`)),
      hojaCta('Corregir', () => hacer('reasignar', { voluntario: v.id, de: de.id, a: a.id, desde: t0, hasta: t1 + MIN - 1 }, r => { cerrarHoja(); return `Corregido: ${pases(r.escaneos)} en ${a.titulo}`; })), cancelar());
  };
  // ── Las hojas ──
  const HOJAS = {
    contar: () => {
      const f = deId(hoja.id); if (!f || cerrada || !viva(f)) return cerrarHoja();
      const guardar = () => { const x = Number(n.value); if (n.value === '' || !Number.isInteger(x) || x < 0 || x > 99999) return avisar('Ingresá un número.', true);
        hacer('conteo', { funcion: f.id, conteo: x }, () => { delete B.conteo[f.id]; cerrarHoja(); return `Guardado: ${x} en ${f.titulo}`; }); };
      const n = el('input', { className: 'sheet-input', type: 'number', min: 0, inputMode: 'numeric', enterKeyHint: 'done', value: B.conteo[f.id] ?? f.conteo ?? '', 'aria-label': `Asistentes en ${nombre(f.id)}`, oninput: e => { B.conteo[f.id] = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') guardar(); } });
      ponerHoja('¿Cuántos entraron?', `${f.titulo} · ${hora(f.inicio)} · ${f.sala}`, parr(`Todas las personas de la sala, con QR o sin\u00a0QR.\n${f.escaneos ? varios(f.escaneos, 'QR escaneado', 'QR escaneados') : 'Ningún QR escaneado'}.`), n, hojaCta('Guardar', guardar), cancelar());
    },
    invitar: () => {
      if (cerrada || !porVenir.length) return cerrarHoja();
      const prende = (b, si) => { b.classList.toggle('on', si); b.setAttribute('aria-pressed', String(si)); };
      ponerHoja('Invitar voluntario', null, rotulo('Nombre'), el('input', { className: 'sheet-input', value: B.quien, maxLength: 60, 'aria-label': 'Nombre del voluntario', oninput: e => { B.quien = e.target.value; } }),
        diasVivos.length > 1 && [rotulo('¿Qué días?'), el('div', { className: 'av-day-chips' }, diasVivos.map(x => { const b = el('button', { className: 'av-day-chip', 'aria-label': mayus(dia(alMedio(x))), onclick: () => { B.sinDia[x] = !B.sinDia[x]; prende(b, !B.sinDia[x]); } }, corto(x)); prende(b, !B.sinDia[x]); return b; }))],
        salasVivas.length > 1 && [rotulo('¿En qué salas?'), el('div', { className: 'opciones' }, salasVivas.map(x => opcion(x, porVenir.filter(f => f.sala === x).length, B.salas[x], () => { B.salas[x] = !B.salas[x]; redibujar(); })))],
        el('div', { className: 'pie' }, hojaCta('Crear invitación', invitar), cancelar()));
    },
    qr: () => ponerHoja(`Invitación de ${hoja.id}`, 'Que la escanee con su cámara.', qr(hoja.enlace, `Invitación de ${hoja.id}`), hojaCta('Listo', cerrarHoja)),
    voluntario: () => {
      const v = activos.find(x => x.id === hoja.id); if (!v || cerrada) return cerrarHoja();
      ponerHoja(v.nombre, cubre(v), bloque(boton('Nuevo QR', () => confirmar('Nuevo QR', v.nombre, ['El QR anterior deja de funcionar.'], 'Crear', () => hacer('renovar', { id: v.id }, r => { hoja = { t: 'qr', id: v.nombre, enlace: r.enlace }; }))),
        el('button', { className: 'auth-delete-btn', onclick: () => confirmar('Retirar voluntario', v.nombre, ['No va a poder escanear más. Lo que ya escaneó sigue contando.'], 'Retirar', () => hacer('baja', { id: v.id }, () => { cerrarHoja(); return `${v.nombre} ya no puede escanear`; })) }, 'Retirar')), cancelar('Cerrar'));
    },
    corregir: () => cerrada || !d.corregibles.length ? cerrarHoja() : corregir() };
  // Igual que «Eliminar cuenta» en la app: el mismo botón pide un segundo toque y a los 4 segundos se arrepiente solo.
  const borrar = el('button', { className: 'auth-delete-btn', onclick: () => { const t = Date.now() - armado; if (t < 600) return; if (t > 4000) { armado = Date.now(); rotular(); return setTimeout(rotular, 4050); } armado = 0; rotular(); borrador = limpio(); hacer('reiniciar', {}, () => 'Se borró todo'); } });
  const rotular = () => { const si = Date.now() - armado < 4000; borrar.textContent = si ? 'Tocá de nuevo para confirmar' : 'Borrar y empezar de nuevo'; borrar.classList.toggle('armado', si); }; rotular(); if (armado) setTimeout(rotular, Math.max(0, armado + 4050 - Date.now()));
  const salto = (t, x) => boton(t, () => hacer('reloj', { hora: x })), f1 = d.funciones[0], medio = +new Date(f1.cierra);
  const resolver = (r, acepta) => pill(acepta ? 'Aceptar' : 'Rechazar', () => hacer('resolver', { pase: r.pase, funcion: r.funcion, acepta }, () => acepta ? 'Entrada aceptada' : 'Entrada rechazada'), acepta);
  const revision = d.revisar.length > 0 && el('section', {}, seccion('alert', 'Por revisar', badge(d.revisar.length, 'amber')), el('div', { className: 'filas' }, d.revisar.map(r => fila({ cuando: `${fecha(r.hora) === hoy ? '' : `${mayus(dia(r.hora))} · `}${hora(r.hora)}`, titulo: r.titulo, metas: [`${r.nombre} · ${DICHO[r.motivo] ?? r.motivo}`],
    pie: cerrada ? parr('El acta ya cerró.') : el('div', { className: 'acciones' }, resolver(r, true), resolver(r, false)) }))));
  // Un filtro es un botón de la barra de modos, como Lugar y Sección en la app; el elegido queda escrito debajo.
  const filtro = (clase, ic, t, opciones, valor, poner) => el('button', { className: `${clase}${valor ? ' on' : ''}`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', onclick: e => desplegar(e.currentTarget, opciones, valor, poner) }, ic && dibujo(ic), el('span', {}, t)), pestana = (t, si, onclick, n) => el('button', { className: `pmode-tab${si ? ' on' : ''}`, 'aria-pressed': String(si), onclick }, t, n > 0 && el('span', { className: 'count-badge cb-amber' }, n));
  const barraDe = (izq, ...der) => el('div', { className: 'programa-mode-bar' }, izq, el('div', { className: 'pmode-spacer' }), el('div', { className: 'pmode-controls' }, der)), activo = (t, quitar) => t && el('div', { className: 'programa-active-filter visible' }, el('button', { className: 'paf-pill', 'aria-label': `Quitar filtro ${t}`, onclick: () => { quitar(); redibujar(); } }, t, el('span', { className: 'paf-pill-x', 'aria-hidden': 'true' }, '×')));
  const contadas = (xs, de) => [...Map.groupBy(xs, de)].map(([v, l]) => [v, v, l.length]).sort((x, y) => y[2] - x[2] || porNombre(x[0], y[0]));
  const partes = donde === 'acta' && acta?.listo ? contadas(acta.obras.filter(o => sinEmoji(o.seccion)), o => sinEmoji(o.seccion)) : []; if (acta?.listo && !partes.some(x => x[0] === apartado)) apartado = '';
  const fuera = acta?.listo ? (acta.funciones ?? []).filter(x => x.no_suma && !['sin escaneos', 'cancelada'].includes(x.no_suma) && deId(x.funcion)) : [];
  const VISTAS = {
    funciones: () => [
      d.pendiente && sec('alert', 'El programa cambió mucho', bloque(parr('No lo actualizamos solos, para no borrar funciones por error. Hablá con Otrofestiv para\u00a0revisarlo.'))), revision,
      ...grupos.filter(g => g[2].length).map(([ic, t, l, tono]) => el('section', {}, seccion(ic, t, badge(l.length, tono)), el('div', { className: 'filas' }, l.map(funcion)))),
      !delDia.length && vacio(modo === 'contar' ? 'check' : 'film', modo === 'contar' ? 'Nada por contar' : 'Sin funciones ese día', sala)],
    voluntarios: () => [
      !cerrada && porVenir.length > 0 && el('div', { className: 'accion' }, cta('Invitar voluntario', () => abrirHoja({ t: 'invitar' }))),
      !cerrada && solas.length > 0 && activos.length > 0 && el('section', {}, seccion('alert', 'Salas sin voluntario', badge(solas.length, 'amber')), el('div', { className: 'filas' }, solas.map(x => fila({ titulo: x, metas: [varios(porVenir.filter(f => f.sala === x && !cubierta(f)).length, 'función', 'funciones')], fin: el('div', { className: 'int-item-actions' }, pill('Invitar', () => { B.salas = { [x]: true }; abrirHoja({ t: 'invitar' }); }, true, `Invitar a ${x}`)) })))),
      !cerrada && (d.corregibles.length > 0 || d.correccion) && sec('switch', 'Función equivocada', el('div', { className: 'filas' }, d.corregibles.length > 0 && fila({ titulo: 'Corregir una función', metas: ['Alguien escaneó con otra función abierta'], alTocar: () => abrirHoja({ t: 'corregir' }) }),
        d.correccion && fila({ titulo: 'Última corrección', metas: [`${pases(d.correccion.pases)} de ${d.correccion.nombre}, ahora en ${nombre(d.correccion.a)}`], fin: el('div', { className: 'int-item-actions' }, pill('Deshacer', () => hacer('deshacer', { id: d.correccion.id }, () => 'Corrección deshecha'))) }))),
      d.voluntarios.length > 0 ? el('section', {}, seccion('user', 'Voluntarios', badge(activos.length)), el('div', { className: 'filas' }, d.voluntarios.map(v => fila({ titulo: v.nombre, metas: [v.activo === false ? 'Retirado' : cubre(v)], clase: v.activo === false ? 'gone' : '', alTocar: v.activo !== false && !cerrada && (() => abrirHoja({ t: 'voluntario', id: v.id })) })))) : vacio('user', 'Todavía no hay voluntarios')],
    publico: () => [
      sec('ticket', 'Página del público', el('div', { className: 'bloque centro' }, qr(`${location.origin}/`, 'Página del público'), parr('Mostrá este código.\nCada persona saca ahí su QR para votar.'))),
      // Todo lo que no existirá en el producto va junto y al final.
      d.prueba && sec('clock', 'Solo para la prueba', bloque(parr(`${mayus(dia(d.ahora))}, ${hora(d.ahora)}`), d.controles && botones(salto('Abrir votación', f1.abre), salto('Mañana, 9:00', medio - 3 * 36e5), salto('Mañana, mediodía', medio), salto('Cerrar acta', d.cierre), salto('Ahora', Date.now())),
        ...(cerrada || !d.controles ? [] : d.funciones.filter(f => viva(f) && empezo(f)).flatMap(f => [parr(nombre(f.id)), boton('Sumar 12 de prueba', () => hacer('relleno', { funcion: f.id }, () => 'Listo'))])),
        parr('En la prueba, los emails llegan acá.'), ...d.mensajes.map(m => parr(`${hora(m.creado)} · ${m.correo} · `, m.enlace ? el('a', { href: m.enlace, target: '_blank', rel: 'noreferrer' }, m.texto) : m.texto)), d.controles && borrar))],
    acta: () => {
      if (!cerrada) { const cuentan = d.funciones.filter(f => viva(f) && f.escaneos > 0 && !f.motivo).length, otras = d.funciones.filter(f => viva(f) && d.ahora > cierra(f) && f.escaneos > 0 && f.motivo && !falta(f));
        return [sec('award', 'Acta', bloque(parr(`Disponible el ${dia(d.cierre)} ${alas(d.cierre)}`), parr(cuentan ? `${varios(cuentan, 'función cuenta', 'funciones cuentan')} hasta ahora.` : 'Todavía no cuenta ninguna función.'))),
          pendientes.length + otras.length > 0 && el('section', {}, seccion('alert', 'Todavía no cuentan', badge(pendientes.length + otras.length, 'amber')), el('div', { className: 'filas' }, dias.map(x => [x, pendientes.filter(f => fecha(f.inicio) === x).length]).filter(x => x[1]).map(([x, n]) => fila({ titulo: mayus(dia(alMedio(x))), metas: [varios(n, 'función por contar', 'funciones por contar')], alTocar: () => irA('funciones', { modo: 'programa', dia: x, sala: '' }) })),
            otras.map(f => fila({ titulo: f.titulo, metas: [cuando(f)], pie: aviso('alert', DICHO[f.motivo] ?? f.motivo), alTocar: () => irA('funciones', { modo: 'programa', dia: fecha(f.inicio), sala: '' }) }))))]; }
      if (!acta) return [sec('award', 'Acta', parr('Cargando…'))];
      // Al mirar una sección, los puestos son los de esa sección.
      const suyas = acta.obras.filter(o => !apartado || sinEmoji(o.seccion) === apartado), conPuesto = suyas.filter(o => o.puesto).map(o => ({ ...o, puesto: 1 + suyas.filter(x => x.puesto && x.puesto < o.puesto).length })), pocas = suyas.length - conPuesto.length;
      const filas = [['Puesto', 'Obra', 'Dirección', 'Sección', 'Votos', 'Promedio', 'Puntaje'], ...conPuesto.map(o => [o.puesto, o.obra, o.direccion, sinEmoji(o.seccion), o.votos, dos(o.promedio), dos(o.ajustado)])];
      return [conPuesto.length > 0 && el('div', { className: 'accion' }, cta('Guardar acta', () => guardarActa(`Acta ${d.festival.nombre}${apartado ? ` ${apartado}` : ''}`, filas))),
        el('section', {}, seccion('award', 'Acta', el('span', { className: 'hdr-end sec-hdr-opt' }, 'Puntaje')), conPuesto.length ? el('div', { className: 'filas acta' }, conPuesto.map(o => fila({ antes: [el('span', { className: 'mplan-prog-num' }, o.puesto), cara({ id: o.id, titulo: o.obra, ...obras[o.id] }, 'int-item-poster', o.obra)], titulo: o.obra, metas: [o.direccion, `${varios(o.votos, 'voto', 'votos')} · promedio ${dos(o.promedio)}`], fin: el('div', { className: 'puntaje', role: 'img', 'aria-label': `Puntaje ${dos(o.ajustado)}` }, dos(o.ajustado)) }))) : bloque(parr('Ninguna obra tiene votos suficientes.')),
          pocas > 0 && bloque(parr(`${varios(pocas, 'obra', 'obras')} con menos de ${acta.minimo} votos.`))),
        fuera.length > 0 && el('section', {}, seccion('alert', 'No cuentan', badge(fuera.length)), el('div', { className: 'filas' }, fuera.map(x => fila({ titulo: deId(x.funcion).titulo, metas: [cuando(deId(x.funcion))], pie: aviso('alert', DICHO[x.no_suma] ?? x.no_suma) }))))]; } };
  if (donde === 'acta' && cerrada && !acta) c('acta').then(x => { if (x.listo) { acta = x; if (donde === 'acta') redibujar(); } });
  // ── El marco: encabezado, vistas, filtros y días, en el orden de la app ──
  const mes = x => alMedio(x).toLocaleDateString('es-CO', { month: 'short', timeZone: 'America/Bogota' }).replace('.', ''), [x0, x1] = [dias[0], dias.at(-1)], rango = x0 === x1 ? `${+x0.slice(8)} ${mes(x0)}` : `${+x0.slice(8)}${mes(x0) === mes(x1) ? '' : ` ${mes(x0)}`}–${+x1.slice(8)} ${mes(x1)}`;
  const cab = encabezado(d.festival.nombre, `${d.prueba ? 'Prueba · ' : ''}${rango}`), NAV = [['funciones', 'programa', 'Funciones', d.revisar.length], ['voluntarios', 'user', 'Voluntarios'], ['publico', 'ticket', 'Público'], ['acta', 'award', 'Acta']];
  const barra = el('nav', { className: 'main-nav', 'aria-label': 'Vistas' }, NAV.map(([v, ic, t, n]) => el('button', { className: `main-nav-tab${v === donde ? ' on' : ''}`, 'aria-current': v === donde ? 'page' : 'false', onclick: () => irA(v) }, icono(ic, 'main-nav-ico'), el('span', { className: 'main-nav-lbl' }, t), n > 0 && el('span', { className: 'live-dot row-dot postponed-dot', role: 'img', 'aria-label': `${n} por revisar` }))));
  if (ancha.matches) cab.append(barra);
  if (donde === 'funciones') { const xs = contadas(lasDe, f => f.sala);
    cab.append(barraDe([pestana('Programa', modo === 'programa', () => irA('funciones', { modo: 'programa' })), !cerrada && pestana('Por contar', modo === 'contar', () => irA('funciones', { modo: 'contar' }), pendientes.length)], salas.length > 1 && filtro('lugar-btn', 'pin', 'Sala', [['', 'Todas las salas'], ...xs.map(x => [...x, 'pin'])], sala, x => { sala = x; })), activo(sala, () => { sala = ''; }) || '');
    if (modo === 'programa' && dias.length > 1) cab.append(el('div', { className: 'nav-row' }, el('div', { className: 'nav-tabs' }, dias.map(x => { const debe = pendientes.some(f => fecha(f.inicio) === x); return el('button', { className: `dtab${x === esteDia ? ' on' : ''}${x < hoy && !debe ? ' past' : ''}${debe ? ' falta' : ''}`, 'aria-label': `${mayus(dia(alMedio(x)))}${x === hoy ? ', hoy' : ''}${debe ? ', falta contar' : ''}`, 'aria-current': x === esteDia ? 'date' : 'false', onclick: () => irA('funciones', { dia: x }) },
      el('span', { className: 'dtab-date' }, diaCorto(x)), el('span', { className: 'dtab-name' }, +x.slice(8))); })))); }
  if (partes.length > 1) cab.append(barraDe(null, filtro('seccion-btn', 'embudo', 'Sección', [['', 'Todas las secciones'], ...partes], apartado, x => { apartado = x; })), activo(apartado, () => { apartado = ''; }) || '');
  const antes = app.querySelector('.nav-tabs')?.scrollLeft, tenia = app.contains(document.activeElement) && senas(document.activeElement); document.body.classList.add('con-barra');
  app.replaceChildren(cab, vista(...VISTAS[donde]().filter(Boolean)), ...(ancha.matches ? [] : [barra])); enfocar(app, tenia);
  // El día abierto queda a la vista; al refrescar, la fila de días no se mueve.
  const tira = app.querySelector('.nav-tabs'), on = tira?.querySelector('.on'); if (on) { tira.style.scrollBehavior = 'auto'; tira.scrollLeft = antes ?? 0; const r = on.getBoundingClientRect(), t = tira.getBoundingClientRect(); if (r.left < t.left || r.right > t.right) tira.scrollLeft += r.left - t.left - (t.width - r.width) / 2; }
  if (hoja) HOJAS[hoja.t]();
}

app.replaceChildren(encabezado(), cargando()); ver(true); alDia(() => ver(), 10e3);
