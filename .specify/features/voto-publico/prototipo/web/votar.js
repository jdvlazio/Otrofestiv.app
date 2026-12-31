import { $, el, dibujo, encabezado, icono, vacio, cargando } from './vista/base.js';
import { pedir, alDia } from './datos/red.js';
import { conEmail, enEspera, rescatar } from './email.js';
import { cajon } from './datos/cajon.js';
import { alas, desde, dia } from './dominio/tiempo.js';
import { ambiente, cara, estrella, nota, notaChica, SIN_CONFIRMAR } from './vista/obra.js';
// El enlace solo sirve en el teléfono de su dueño: la sesión va con cada pedido.
const conSesion = datos => ({ ...datos, sesion: cajon.leer('voto.sesion') || undefined });
const app = $('#app'), boleta = location.hash.slice(1); let elegido = 0, ultima = null, obra = null, confirmando = false; // obra: la que se está votando dentro de un programa
// Lo que ya no se puede votar desde este enlace, y a dónde ir.
const AJENAS = { sesion: ['Este enlace es de otra persona', 'Votá con tu propio QR.'], corregida: ['Corregimos tu función', 'Votá la obra que viste desde tu QR.'], enlace: ['El enlace no funciona', 'Votá desde tu QR.'] };
// Sin sesión no se sabe de quién es: puede ser la dueña, en otro navegador.
const ajena = e => { const entra = e === 'sesion' && !cajon.leer('voto.sesion'), [t, sub] = entra ? ['Entrá para votar', 'Usá el email de tu QR.'] : AJENAS[e] ?? AJENAS.enlace; pintar(vacio('link', t, sub, el('button', { className: 'empty-state-cta', onclick: () => location.assign(entra ? '/#entrar' : '/') }, entra ? 'Entrar' : 'Ver mi QR'))); };
const pintar = (...n) => app.replaceChildren(encabezado(), ...n.filter(Boolean));
// La misma hoja de calificar de la app, con estrellas enteras.
function hoja(d, cerrar) {
  const pista = el('div', { className: 'pv-question-hint' }), estrellas = el('div', { className: 'pv-stars-row', 'aria-hidden': 'true' });
  const guardar = el('button', { className: 'pv-btn-save', onclick: () => { guardar.textContent = 'Guardando…'; votar(elegido); } }, 'Guardar'), despues = el('button', { className: 'pv-btn-later', onclick: cerrar }, 'Después');
  const rango = el('input', { type: 'range', className: 'pv-range', min: 0, max: 5, step: 1, value: elegido, 'aria-label': 'Tu voto', oninput: () => { elegido = Number(rango.value); marcar(); } });
  const marcar = () => { estrellas.replaceChildren(...[1, 2, 3, 4, 5].map(n => estrella(n <= elegido)));
    pista.textContent = elegido ? `${elegido} de 5` : 'Deslizá sobre las estrellas'; pista.style.color = elegido ? 'var(--amber)' : 'var(--gray)';
    rango.setAttribute('aria-valuetext', pista.textContent); guardar.disabled = !elegido; };
  marcar();
  // El dedo elige la estrella que toca. El control de rango queda para el teclado y el lector de pantalla:
  // ocupa todo el ancho y, tocándolo, la quinta estrella daba 4.
  const tocar = e => { if (rango.disabled) return; const r = estrellas.getBoundingClientRect(); elegido = Math.min(5, Math.max(1, Math.ceil((e.clientX - r.left) / (r.width / 5)))); rango.value = elegido; marcar(); };
  const zona = el('div', { className: 'pv-stars-area', onpointerdown: e => { if (e.button) return; zona.setPointerCapture(e.pointerId); tocar(e); }, onpointermove: e => zona.hasPointerCapture(e.pointerId) && tocar(e) }, estrellas, rango);
  return [el('div', { className: 'pv-rating-overlay open', onclick: cerrar }), ambiente(el('div', { className: 'pv-rating-sheet open', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Votar', tabIndex: -1, onkeydown: e => { if (e.key === 'Escape' && !guardar.textContent.endsWith('…')) cerrar(); } }, el('div', { className: 'pv-handle' }),
    el('div', { className: 'pv-header' }, el('div', { className: 'pv-poster-wrap' }, cara(d, 'pv-poster-img')),
      el('div', { className: 'mplan-ri' }, el('div', { className: 'ctx-eyebrow' }, icono('eye'), 'Vista'), el('h1', { className: 'pv-film-title' }, d.titulo),
        el('div', { className: 'pv-context' }, d.direccion), d.correo && el('div', { className: 'pv-context' }, d.correo))),
    el('div', { className: 'pv-question' }, el('div', { className: 'pv-question-text' }, '¿Cuánto te gustó?'), pista),
    zona, el('div', { className: 'pv-actions' }, guardar, despues)), d)];
}
const hasta = d => `hasta el ${dia(d.cierra)} ${alas(d.cierra)}`, aVotar = d => `Votá cada obra por separado,\n${hasta(d)}`;
// Un programa se escanea una vez y acá se vota obra por obra, las que la persona quiera.
function programa(d, abierta, mensaje, guardada) {
  const filas = d.obras.map(o => { const si = abierta && !o.en_otra;
    return el(si ? 'button' : 'div', { className: 'int-item', ...(si && { onclick: () => abrirla(o) }) }, cara(o, 'int-item-poster', ''), el('div', { className: 'int-item-info' },
      el('div', { className: 'int-item-title' }, el('span', { className: 'int-item-name' }, o.titulo)), o.direccion && el('div', { className: 'int-item-meta' }, o.direccion),
      (o.puntaje || si) && notaChica(o.puntaje ?? 0), o.en_otra && el('div', { className: 'int-item-meta' }, 'Ya votaste por esta obra.')), si && dibujo('chevronR', 'int-item-actions')); });
  const enfocar = o => filas[d.obras.indexOf(o)]?.focus({ preventScroll: true });
  const abrirla = o => { obra = o; elegido = o.puntaje || 0; for (const n of app.children) n.inert = true;
    app.append(...hoja({ ...o, correo: d.correo }, () => { obra = null; document.querySelectorAll('.pv-rating-overlay,.pv-rating-sheet').forEach(n => n.remove()); for (const n of app.children) n.inert = false; enfocar(o); }));
    const h = $('.pv-rating-sheet'); h.style.outline = 'none'; h.focus({ preventScroll: true }); };
  const y = scrollY; pintar(el('div', { className: 'ag-view visible programa' }, el('div', { className: 'bloque' }, el('h1', { className: 'pel-sheet-title' }, d.titulo),
    // Dos renglones siempre, para que la lista no salte al guardar.
    el('p', { className: 'texto estado', role: 'status' }, guardada && mensaje === aVotar(d) ? `Voto guardado. Podés cambiarlo\n${hasta(d)}` : mensaje), d.correo && el('p', { className: 'texto' }, d.correo)), el('div', { className: 'filas' }, filas),
    d.obras.some(o => o.puntaje) && el('div', { className: 'ficha-accion' }, el('button', { className: 'empty-state-cta-sec', onclick: () => location.assign('/') }, 'Ver mi QR'))));
  scrollTo(0, y); if (obra) { const o = obra; obra = null; enfocar(o); }
}
async function ver(aviso, abrir, guardada, conocida) {
  let d = conocida, falla = 'Sin conexión'; if (!d) try { if (!ultima) pintar(cargando()); d = await pedir('boleta', conSesion({ boleta })); } catch (e) { d = ultima; if (e.servidor) falla = 'Algo salió mal'; } // sin red: lo último que se supo
  const sinSenal = falla => pintar(vacio('alert', falla, null, el('button', { className: 'empty-state-cta', onclick: () => ver(null, abrir) }, 'Reintentar')));
  if (!d) return sinSenal(falla);
  if (d.error === 'sesion') { const otra = await rescatar(); if (otra) return ver(aviso, abrir); if (otra === null) return sinSenal('Sin conexión'); }
  if (d.error) return ajena(d.error);
  ultima = d; const sinEntrada = d.entrada === 'no', falta = (d.obras ? d.obras.some(o => o.puntaje) : d.puntaje) && d.entrada !== 'ok', abierta = d.estado === 'abierta' && !d.en_otra && !sinEntrada; elegido ||= d.puntaje || 0;
  const mensaje = aviso ?? (d.estado === 'cancelada' ? 'Función cancelada' : d.en_otra ? 'Ya votaste por esta obra.' : sinEntrada ? 'No registramos tu entrada.'
    : d.acta && d.entrada !== 'ok' ? falta ? 'No confirmamos tu entrada:\ntu voto no contó.' : 'No confirmamos tu entrada.'
    : d.estado === 'espera' ? `Votá ${desde(d.abre)}` : falta ? SIN_CONFIRMAR : !abierta ? 'Votación cerrada'
    : d.obras ? aVotar(d)
    : d.puntaje ? `Podés cambiar tu voto\nhasta el ${dia(d.cierra)} ${alas(d.cierra)}` : `Hasta el ${dia(d.cierra)} ${alas(d.cierra)}`);
  if (d.obras) return programa(d, abierta, mensaje, guardada);
  const hecho = () => ambiente(el('div', { className: 'hecho' }, cara(d, 'hecho-afiche'), el('h1', { className: 'pv-film-title' }, d.titulo), el('div', { className: 'pv-context' }, d.direccion),
    el('p', { className: 'pv-question-text', role: 'status' }, guardada ? 'Voto guardado' : 'Tu voto'), nota(d.puntaje), el('p', { className: 'pv-context con-corte', role: 'status' }, mensaje),
    el('div', { className: 'pv-actions' }, el('button', { className: 'empty-state-cta-sec', onclick: () => location.assign('/') }, 'Ver mi QR'), abierta && el('button', { className: 'pv-btn-later', onclick: mostrar }, 'Cambiar'))), d);
  const fondo = () => pintar(d.puntaje ? hecho() : vacio('star', d.titulo, mensaje, d.correo && el('p', { className: 'empty-state-sub' }, d.correo),
    abierta && el('button', { className: 'empty-state-cta', onclick: mostrar }, 'Votar')));
  const mostrar = () => { elegido ||= d.puntaje || 0; fondo(); for (const n of app.children) n.inert = true;
    app.append(...hoja(d, () => { elegido = d.puntaje || 0; fondo(); enfocar(); })); const h = $('.pv-rating-sheet'); h.style.outline = 'none'; h.focus({ preventScroll: true }); };
  const enfocar = () => ($('.hecho .pv-btn-later') ?? $('.hecho .empty-state-cta-sec,.empty-state-cta'))?.focus({ preventScroll: true }), estaba = $('.pv-rating-sheet');
  abierta && abrir && !falta ? mostrar() : fondo(); if (estaba) enfocar();
}
// La primera vez, antes de guardar: el email. Las estrellas elegidas esperan, también si la página se recarga mientras busca el código.
function confirmar(n, suya, antes) {
  confirmando = true; const salir = () => { confirmando = false; obra = null; elegido = suya === boleta ? n : 0; };
  const { id, titulo, afiche, foto, piezas, seccion } = obra ?? ultima ?? antes ?? {}, o = titulo && { id, titulo, afiche, foto, piezas, seccion }, arriba = o && (() => el('div', { className: 'en-curso' }, cara(o, 'en-curso-afiche'), el('div', {}, el('h2', { className: 'pv-film-title' }, o.titulo), notaChica(n))));
  conEmail({ arriba, color: x => o && ambiente(x, o), titulo: 'Falta confirmar tu email', sub: 'Tu voto todavía no se guardó.\nEs\u00a0solo la primera vez.', boton: 'Confirmar', guardar: { boleta, suya, n, obra: o || undefined },
    volver: ['Volver', () => { salir(); ver(null, true); }],
    alEntrar: async sesion => {
      // El QR guardado se renueva ya: en la próxima puerta puede no haber señal. Si no llega, el de antes sigue sirviendo.
      pedir('pase', { sesion }).then(d => d.qr && cajon.poner('voto.pase', JSON.stringify(d)), () => {});
      let r; try { r = await pedir('votar', conSesion({ boleta: suya, puntaje: n })); } catch (e) { r = { error: e.servidor ? 'servidor' : 'red' }; }
      const no = r.error === 'red' ? 'Sin conexión. Votá de nuevo.' : r.error && !(r.error in CAMBIOS) && r.error !== 'cerrado_aun' && !(r.error in AJENAS) ? 'No se guardó. Votá de nuevo.' : undefined;
      salir(); await ver(no, false, !!r.ok); } });
}
// Cómo queda la función cuando el voto no entró por algo que cambió.
const CAMBIOS = { cerrado: { estado: 'cerrada' }, cancelada: { estado: 'cancelada' }, ya_voto_obra: { en_otra: true }, sin_entrada: { entrada: 'no' } };
async function votar(n) {
  document.querySelectorAll('.pv-rating-sheet button,.pv-range').forEach(b => { b.disabled = true; });
  let r; try { r = await pedir('votar', conSesion({ boleta: obra?.boleta ?? boleta, puntaje: n })); } catch (e) { return ver(e.servidor ? 'No se guardó. Intentá de nuevo.' : 'Sin conexión. Intentá de nuevo.', false, false, ultima); }
  if (r.ok && obra) { obra.puntaje = n; ultima.entrada = r.pendiente ? 'revisar' : 'ok'; return ver(undefined, false, true, ultima); }
  if (r.ok) { ultima = { ...ultima, puntaje: n, entrada: r.pendiente ? 'revisar' : 'ok' }; return ver(undefined, false, true, ultima); }
  // Algo cambió con la hoja abierta: la pantalla dice en qué quedó, sin invitar a reintentar lo que ya no se puede.
  if (r.error === 'confirmar') return confirmar(n, obra?.boleta ?? boleta);
  if (r.error in AJENAS) { ultima = null; return ajena(r.error); }
  const cambio = CAMBIOS[r.error];
  if (obra && r.error === 'ya_voto_obra') { obra.en_otra = true; return ver(undefined, false, false, ultima); }
  ultima = { ...ultima, ...cambio }; elegido = ultima.puntaje || 0;
  ver(r.error === 'sin_entrada' ? 'No registramos tu entrada.' : cambio || r.error === 'cerrado_aun' ? undefined : 'No se guardó. Intentá de nuevo.', false, false, obra ? ultima : undefined);
}
const x = enEspera(); if (x?.boleta === boleta) confirmar(x.n, x.suya, x.obra); else ver(null, true);
// Quien espera con la página abierta puede votar al llegar la hora, sin recargar.
alDia(() => { if (!confirmando && ultima?.estado === 'espera') ver(null, true); });
