// Las hojas de quien coordina. Cada una hace una sola tarea; si lo que mostraba ya no existe, se cierra.
import { dibujo, el } from '../base.js';
import { ponerHoja } from '../capas.js';
import { bloque, discreto, fila, opcion, parrafo, peligro, primario, qr, secundario } from '../piezas.js';
import { fecha, hora } from '../../dominio/tiempo.js';
import { sinRepetir } from '../../dominio/palabras.js';
import { viva } from '../../dominio/jornada.js';
import { correccion } from '../../dominio/correccion.js';
import { entradas, T } from '../../textos/coordinador.js';
import { diaChico, diaEntero, loQueCubre, nombrar } from './nombres.js';

const rotulo = t => el('div', { className: 'av-sheet-lbl' }, t), opciones = (...n) => el('div', { className: 'opciones' }, ...n);

function contar({ j, hoja, borrador: b }, a, poner) {
  const f = j.deId(hoja.id); if (!f || j.cerrada || !viva(f)) return a.cerrar();
  const guardar = () => a.contar(f, campo.value);
  const campo = el('input', { className: 'sheet-input', type: 'number', min: 0, inputMode: 'numeric', enterKeyHint: 'done', value: b.conteo[f.id] ?? f.conteo ?? '', 'aria-label': T.asistentesEn(nombrar(f)),
    oninput: e => a.anotar('conteo', f.id, e.target.value), onkeydown: e => { if (e.key === 'Enter') guardar(); } });
  poner(T.cuantos, `${f.titulo} · ${hora(f.inicio)} · ${f.sala}`, parrafo(T.cuantosQue(f.escaneos)), campo, primario(T.guardar, guardar), discreto(T.cancelar, a.cerrar));
}

function invitar({ j, borrador: b }, a, poner) {
  if (j.cerrada || !j.porVenir.length) return a.cerrar();
  const prende = (n, si) => { n.classList.toggle('on', si); n.setAttribute('aria-pressed', String(si)); };
  const unDia = x => { const n = el('button', { className: 'av-day-chip', 'aria-label': diaEntero(x), onclick: () => { a.anotar('sinDia', x, !b.sinDia[x]); prende(n, !b.sinDia[x]); } }, diaChico(x)); prende(n, !b.sinDia[x]); return n; };
  const unaSala = x => opcion(x, j.porVenir.filter(f => f.sala === x).length, b.salas[x], () => { a.anotar('salas', x, !b.salas[x]); a.redibujar(); });
  poner(T.invitarVoluntario, null, rotulo(T.nombre), el('input', { className: 'sheet-input', value: b.quien, maxLength: 60, 'aria-label': T.nombreDe, oninput: e => a.anotar('quien', null, e.target.value) }),
    j.diasVivos.length > 1 && [rotulo(T.queDias), el('div', { className: 'av-day-chips' }, j.diasVivos.map(unDia))],
    j.salasVivas.length > 1 && [rotulo(T.queSalas), opciones(j.salasVivas.map(unaSala))],
    el('div', { className: 'pie' }, primario(T.crearInvitacion, a.invitar), discreto(T.cancelar, a.cerrar)));
}

const invitacion = ({ hoja }, a, poner) => poner(T.invitacionDe(hoja.id), T.queEscanee, qr(hoja.enlace, T.invitacionDe(hoja.id)), primario(T.listo, a.cerrar));

function voluntario({ j, hoja }, a, poner) {
  const v = j.activos.find(x => x.id === hoja.id); if (!v || j.cerrada) return a.cerrar();
  poner(v.nombre, loQueCubre(v, j), bloque(secundario(T.nuevoQr, () => a.renovar(v)), peligro(T.retirar, () => a.retirar(v))), discreto(T.cerrar, a.cerrar));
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

const HOJAS = { contar, invitar, qr: invitacion, voluntario, corregir };
export const ponerLaHoja = (m, a) => HOJAS[m.hoja.t](m, a, (titulo, sub, ...n) => ponerHoja({ cual: m.hoja.t + (m.hoja.id ?? ''), titulo, sub, cerrar: a.cerrar }, ...n.flat().filter(Boolean)));
