// Las hojas de quien coordina. Cada una hace una sola tarea; si lo que mostraba ya no existe, se cierra.
import { dibujo, el } from '../base.js';
import { ponerHoja } from '../capas.js';
import { EMAIL } from '../ingreso.js';
import { ficha } from '../obra.js';
import { alFinal, bloque, discreto, fila, listado, opcion, parrafo, peligro, pill, primario, qr, secundario } from '../piezas.js';
import { fecha, hora } from '../../dominio/tiempo.js';
import { nombrePropio, sinRepetir } from '../../dominio/palabras.js';
import { cubre, equipoDe, otraAEsaHora, paso, vencida, viva } from '../../dominio/jornada.js';
import { correccion } from '../../dominio/correccion.js';
import { confirmaron, entradas, escaneados, T } from '../../textos/coordinador.js';
import { cuando, cuandoDonde, diaChico, diaEntero, ingreso, loQueCubre } from './nombres.js';

const rotulo = t => el('div', { className: 'av-sheet-lbl' }, t), opciones = (...n) => el('div', { className: 'opciones' }, ...n);

// Días y salas, iguales al invitar y al cambiarlas. Sin programa no hay nada que elegir.
function dondeYCuando({ j, borrador: b }, a, siempre) {
  const prende = (n, si) => { n.classList.toggle('on', si); n.setAttribute('aria-pressed', String(si)); };
  const unDia = x => { const n = el('button', { className: 'av-day-chip', 'aria-label': diaEntero(x), onclick: () => { a.anotar('sinDia', x, !b.sinDia[x]); prende(n, !b.sinDia[x]); } }, diaChico(x)); prende(n, !b.sinDia[x]); return n; };
  // Se cambia solo la fila tocada: volver a dibujar la hoja soltaría el campo que se está escribiendo.
  const unaSala = x => {
    const tocar = () => { a.anotar('salas', x, !b.salas[x]); const otra = unaSala(x); n.replaceWith(otra); if (document.activeElement?.tagName !== 'INPUT') otra.focus({ preventScroll: true }); };
    const n = opcion(x, j.porVenir.filter(f => f.sala === x).length, b.salas[x], tocar); return n;
  };
  return [j.diasVivos.length > 1 && [rotulo(T.queDias), el('div', { className: 'av-day-chips' }, j.diasVivos.map(unDia))],
    j.salasVivas.length > (siempre ? 0 : 1) && [rotulo(T.queSalas), opciones(j.salasVivas.map(unaSala))]].flat().filter(Boolean);
}
const pie = (t, hacer, a) => el('div', { className: 'pie' }, primario(t, hacer), discreto(T.cancelar, a.cerrar));

function invitar(m, a, poner) {
  const { j, borrador: b, conCuenta } = m; if (j.cerrada || (!j.porVenir.length && !conCuenta)) return a.cerrar();
  const f = m.hoja.funcion && j.deId(m.hoja.funcion); if (f && (!viva(f) || paso(f, j.ahora))) return a.cerrar();
  const campo = (llave, nombre, mas) => el('input', { className: 'sheet-input', value: b[llave], 'aria-label': nombre, oninput: e => a.anotar(llave, null, e.target.value), ...mas });
  poner(T.invitarVoluntario, f && `${f.titulo}\n${cuandoDonde(f)}`, rotulo(T.nombre), campo('quien', T.nombreDe, { maxLength: 60, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: false, enterKeyHint: 'next',
      onblur: e => { e.target.value = nombrePropio(e.target.value); a.anotar('quien', null, e.target.value); } }),
    conCuenta && [rotulo(T.email), campo('correo', T.emailDe, { ...EMAIL, autocomplete: 'off', maxLength: 200 })],
    !f && dondeYCuando(m, a), pie(conCuenta ? T.invitar : T.crearInvitacion, a.invitar, a));
}
// Quien coordina avisa por su cuenta: Otrofestiv no le escribe a nadie.
const avisarle = ({ hoja }, a, poner) => poner(T.yaPuedeEntrar(hoja.id), null, parrafo(T.avisale(hoja.correo)), parrafo(T.sinApp), primario(T.listo, a.cerrar));
function salas(m, a, poner) {
  const { j, hoja } = m, v = j.activos.find(x => x.id === hoja.id); if (!v?.cubre || j.cerrada || !j.porVenir.length) return a.cerrar();
  poner(T.elegirSalas, v.nombre, dondeYCuando(m, a, true), pie(T.guardar, () => a.cubrir(v), a));
}

const invitacion = ({ hoja }, a, poner) => poner(T.invitacionDe(hoja.id), T.queEscanee, qr(hoja.enlace, T.invitacionDe(hoja.id)), primario(T.listo, a.cerrar));

function voluntario({ j, hoja }, a, poner) {
  const v = j.activos.find(x => x.id === hoja.id); if (!v || j.cerrada) return a.cerrar();
  const suyas = j.porVenir.filter(f => cubre(v, f));
  // Con email no hay QR que renovar: se cambian sus salas, o se invita otra vez si la invitación venció.
  const suyo = !v.correo ? secundario(T.nuevoQr, () => a.renovar(v))
    : vencida(v) && (suyas.length || !j.porVenir.length) ? secundario(T.invitarDeNuevo, () => a.invitarDeNuevo(v))
    : j.porVenir.length > 0 && secundario(T.elegirSalas, () => a.elegirSalas(v));
  poner(v.nombre, [v.correo, (!v.correo || v.cubre?.salas.length || !suyas.length) && loQueCubre(v, j)].filter(Boolean).join('\n'),
    v.sin_subir > 0 && bloque(parrafo(T.sinSubir(v.sin_subir)), parrafo(T.sinSubirQue)), v.visto && bloque(parrafo(T.ultimaConexion(cuando(v.visto, j)))), suyo && bloque(suyo),
    suyas.length > 0 && listado('film', T.susFunciones, suyas.length, null, suyas.map(f => fila({
      cuando: `${diaChico(fecha(f.inicio))} · ${hora(f.inicio)}`, titulo: f.titulo, metas: [f.sala], alTocar: () => a.abrir({ t: 'funcion', id: f.id, de: hoja }) }))),
    bloque(peligro(T.retirar, () => a.retirar(v))), el('div', { className: 'pie' }, discreto(T.cerrar, a.cerrar)));
}

// Una pregunta por vez, y cada una ofrece solo lo posible según la anterior.
function corregir({ d, j, borrador: b }, a, poner) {
  if (j.cerrada || !d.corregibles.length) return a.cerrar();
  const c = correccion(d.corregibles, b), v = d.voluntarios.find(x => x.id === b.vol);
  const preguntar = (titulo, campo, filas) => poner(titulo, null, opciones(
    campo !== 'vol' && el('button', { className: 'lugar-opt lugar-back', onclick: () => a.volverA(campo) }, dibujo('chevronL'), el('span', {}, T.volver)),
    filas.map(([valor, t, n]) => el('button', { className: 'lugar-opt', onclick: () => a.responder(campo, valor) }, el('span', {}, el('b', {}, t), n && el('small', {}, n))))), discreto(T.cancelar, a.cerrar));
  const deFuncion = (id, ...mas) => { const f = j.deId(id), x = fecha(f.inicio); return [id, f.titulo, [`${x === j.esteDia ? '' : `${diaChico(x)} · `}${hora(f.inicio)}`, f.sala, ...mas].join(' · ')]; };
  if (!b.vol) return preguntar(T.quienEscaneo, 'vol', d.voluntarios.filter(x => d.corregibles.some(y => y.voluntario === x.id)).map(x => [x.id, x.nombre, loQueCubre(x, j)]));
  if (!b.de) return preguntar(T.queAbierta, 'de', sinRepetir(c.deQuien, 'de').map(x => deFuncion(x.de, entradas(x.total))));
  if (!b.a) return preguntar(T.aCualEntro, 'a', c.opciones.map(x => deFuncion(x.a)));
  if (c.cruce && !b.desde) return preguntar(T.desdeQueHora, 'desde', c.minutos.map(h => [h, hora(h)]));
  if (c.cruce && !b.hasta) return preguntar(T.hastaQueHora, 'hasta', c.minutos.filter(h => h >= +b.desde).map(h => [h, hora(h), entradas(c.entre(+b.desde, h))]));
  if (!v || !c.par) return a.volverA('desde');
  const van = c.entre(c.t0, c.t1), quedan = c.par.total - van, de = j.deId(c.par.de), hacia = j.deId(c.par.a), una = (cuando, f) => fila({ cuando, titulo: f.titulo, metas: [`${hora(f.inicio)} · ${f.sala}`] });
  poner(T.corregirFuncion, T.deQuien(van, v.nombre), bloque(una(T.teniaAbierta, de), una(T.genteEntroA, hacia), quedan > 0 && parrafo(T.quedan(quedan, de.titulo)), de.obra !== hacia.obra && parrafo(T.vanAVotar(hacia.titulo, de.titulo))),
    primario(T.corregir, () => a.corregir({ voluntario: v.id, de: de.id, a: hacia.id, desde: c.t0, hasta: c.hasta }, hacia)), discreto(T.cancelar, a.cerrar));
}

// La ficha de la app, con lo que necesita quien coordina: qué función es, quién la cuida y a quién sumar.
function funcion({ j, hoja, obras }, a, poner) {
  const f0 = j.deId(hoja.id); if (!f0) return a.cerrar();
  const f = { ...f0, ...obras[f0.obra] }, { estan, pueden } = equipoDe(f0, j.activos), abierta = !j.cerrada && viva(f0) && !paso(f0, j.ahora);
  const uno = (v, si) => { const otra = !si && otraAEsaHora(v, f0, j.porVenir);
    return fila({ titulo: v.nombre, metas: [otra && T.seCruza(hora(otra.inicio), otra.sala), ingreso(v)],
      fin: abierta && alFinal(pill(si ? T.quitar : T.asignar, () => a.asignar(f0, v, !si), { pide: !si && !otra, nombre: si ? T.quitarA(v.nombre) : T.asignarA(v.nombre) })) }); };
  poner(f.titulo, null, ficha({ ...f, id: f0.id }, true),
    viva(f0) && bloque(parrafo(escaneados(f0.escaneos, f0.sillas)),
      f0.escaneos > 0 && Number.isInteger(f0.confirmados) && parrafo(confirmaron(f0.confirmados)), !j.cerrada && secundario(f0.sillas ? T.cambiarSillas : T.ponerSillas, () => a.abrirSillas(f0))),
    listado('user', T.voluntarios, estan.length || null, undefined, estan.length ? estan.map(v => uno(v, true)) : [parrafo(T.sinVoluntario)]),
    abierta && pueden.length > 0 && listado('plus', T.masVoluntarios, null, null, [...pueden].sort((x, y) => !!otraAEsaHora(x, f0, j.porVenir) - !!otraAEsaHora(y, f0, j.porVenir)).map(v => uno(v, false))),
    el('div', { className: 'pie' }, abierta && bloque(secundario(T.invitarVoluntario, () => a.abrir({ t: 'invitar', funcion: f0.id, de: hoja }))), discreto(T.cerrar, a.cerrar)));
}

// Cuántas sillas tiene la sala: si entran más, las de más quedan por revisar. Vacío, sin límite.
function sillas({ j, hoja, borrador: b }, a, poner) {
  if (j.cerrada || !j.salas.includes(hoja.id)) return a.cerrar();
  const escribir = e => { e.target.value = e.target.value.replace(/\D/g, ''); a.anotar('sillas', null, e.target.value); };
  const campo = el('input', { className: 'sheet-input', inputMode: 'numeric', autocomplete: 'off', maxLength: 5, value: b.sillas, 'aria-label': T.cuantasSillas, oninput: escribir });
  poner(T.sillas, hoja.id, rotulo(T.cuantasSillas), campo, parrafo(T.sillasQue), pie(T.guardar, () => a.ponerSillas(hoja.id), a));
}

const HOJAS = { funcion, invitar, avisar: avisarle, salas, qr: invitacion, voluntario, corregir, sillas };
export const ponerLaHoja = (m, a) => HOJAS[m.hoja.t](m, a, (titulo, sub, ...n) => ponerHoja({ cual: m.hoja.t + (m.hoja.id ?? ''), titulo, sub, cerrar: a.cerrar, conFicha: m.hoja.t === 'funcion' }, ...n.flat().filter(Boolean)));
