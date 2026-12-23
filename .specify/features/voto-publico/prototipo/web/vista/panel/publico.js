// Vista «Público»: el código para que la gente entre a su página. Todo lo que no existirá en el producto va junto y al final.
import { el } from '../base.js';
import { bloque, parrafo, peligro, qr, sec, secundario } from '../piezas.js';
import { dia, hora } from '../../dominio/tiempo.js';
import { mayus } from '../../dominio/palabras.js';
import { empezo, viva } from '../../dominio/jornada.js';
import { T } from '../../textos/coordinador.js';
import { nombrar } from './nombres.js';

// Igual que «Eliminar cuenta» en la app: el mismo botón pide un segundo toque y a los 4 segundos se arrepiente solo.
function borrarTodo(armado, a) {
  const b = peligro('', () => a.borrarTodo()), rotular = () => { const si = Date.now() - armado < 4000; b.textContent = si ? T.borrarOtra : T.borrar; b.classList.toggle('armado', si); };
  rotular(); if (armado) setTimeout(rotular, Math.max(0, armado + 4050 - Date.now())); return b;
}

function soloPrueba({ d, j, armado }, a) {
  const salto = (t, x) => secundario(t, () => a.mover(x)), f1 = d.funciones[0], medio = +new Date(f1.cierra), rellenables = j.cerrada || !d.controles ? [] : d.funciones.filter(f => viva(f) && empezo(f, j.ahora));
  const mensaje = m => parrafo(`${hora(m.creado)} · ${m.correo} · `, m.enlace ? el('a', { href: m.enlace, target: '_blank', rel: 'noreferrer' }, m.texto) : m.texto);
  return sec('clock', T.soloPrueba, bloque(parrafo(`${mayus(dia(d.ahora))}, ${hora(d.ahora)}`),
    d.controles && el('div', { className: 'botones' }, salto(T.abrirVotacion, f1.abre), salto(T.manana9, medio - 3 * 36e5), salto(T.mananaMedio, medio), salto(T.cerrarActa, d.cierre), salto(T.ahora, Date.now())),
    rellenables.flatMap(f => [parrafo(nombrar(f)), secundario(T.sumar12, () => a.rellenar(f.id))]), parrafo(T.emailsAca), d.mensajes.map(mensaje), d.controles && borrarTodo(armado, a)));
}

export const publico = (m, a) => [
  sec('ticket', T.paginaPublico, el('div', { className: 'bloque centro' }, qr(m.d.publico ?? `${location.origin}/`, T.paginaPublico), parrafo(T.paginaPublicoQue))),
  m.d.prueba && m.j.dias.length > 0 && soloPrueba(m, a)];
