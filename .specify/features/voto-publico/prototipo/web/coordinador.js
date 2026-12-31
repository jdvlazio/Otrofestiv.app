// Página de quien coordina: junta datos, vista y acciones. Las reglas están en dominio/, los textos en textos/ y las pantallas en vista/panel/.
import { $, cargando, el, encabezado, vacio, vista } from './vista/base.js';
import { conFoco, enfocar, fijar, hayLista } from './vista/capas.js';
import { barraDeVistas, cabeza } from './vista/panel/marco.js';
import { funciones } from './vista/panel/funciones.js';
import { voluntarios } from './vista/panel/voluntarios.js';
import { publico } from './vista/panel/publico.js';
import { acta } from './vista/panel/acta.js';
import { ponerLaHoja } from './vista/panel/hojas.js';
import { alDia } from './datos/red.js';
import { CON_CUENTA, olvidarPaneles } from './datos/acceso.js';
import { prepararCuenta } from './cuenta.js';
import { jornada } from './dominio/jornada.js';
import { contar, sinEmoji } from './dominio/palabras.js';
import { MINUTO } from './dominio/tiempo.js';
import { T } from './textos/coordinador.js';
import { E } from './panel/estado.js';
import { loUltimo, recordar, traer, traerActa, traerAfiches } from './panel/traer.js';
import { acciones } from './panel/acciones.js';

const app = $('#app'), VISTAS = { funciones, voluntarios, publico, acta }, ancha = matchMedia('(min-width:768px)');
const redibujar = () => E.ult && pintar(E.ult), a = acciones({ jornada: () => jornada(E.ult, E), ver, redibujar });
let huella = '';

function pintar(d) {
  // Con cuenta, el festival puede estar antes que su programa: se ve entero y ya se puede invitar.
  if (!d.funciones.length && !E.conCuenta) return app.replaceChildren(encabezado(d.festival?.nombre), vista(vacio('film', T.sinFunciones)));
  const j = jornada(d, E); E.sala = j.sala; if (E.acta && !j.cerrada) E.acta = null;
  const partes = E.donde === 'acta' && E.acta ? contar(E.acta.obras.filter(o => sinEmoji(o.seccion)), o => sinEmoji(o.seccion)) : [];
  if (E.acta && !partes.some(x => x[0] === E.apartado)) E.apartado = '';
  if (E.donde === 'acta' && j.cerrada && !E.acta) traerActa(() => E.donde === 'acta' && redibujar());
  const m = { ...E, d, j, partes }, barra = barraDeVistas(E.donde, j.cerrada ? 0 : d.revisar.length, a), tenia = conFoco(app), corrida = app.querySelector('.nav-tabs')?.scrollLeft;
  document.body.classList.add('con-barra');
  app.replaceChildren(cabeza(m, a, ancha.matches && barra), vista(...VISTAS[E.donde](m, a).filter(Boolean)), ...(ancha.matches ? [] : [barra]));
  enfocar(app, tenia); diaALaVista(corrida); if (E.hoja) ponerLaHoja(m, a);
}
// El día abierto queda a la vista; al refrescar, la fila de días no se mueve.
function diaALaVista(corrida = 0) {
  const tira = app.querySelector('.nav-tabs'), on = tira?.querySelector('.on'); if (!on) return;
  tira.style.scrollBehavior = 'auto'; tira.scrollLeft = corrida; const r = on.getBoundingClientRect(), t = tira.getBoundingClientRect();
  if (r.left < t.left || r.right > t.right) tira.scrollLeft += r.left - t.left - (t.width - r.width) / 2;
}

function sinDatos(error) {
  huella = '';
  if (error === 'clave' && CON_CUENTA) { olvidarPaneles(); return location.replace('/equipo/'); } // la puerta decide: entrar de nuevo, otro modo o ninguno
  if (error === 'clave') { E.ult = null; if (E.hoja) a.cerrar(); document.body.classList.remove('con-barra'); return app.replaceChildren(encabezado(), vacio('link', T.enlaceMalo, T.enlaceMaloQue)); }
  // Lo que ya estaba en pantalla se queda; solo se avisa.
  if (app.querySelector('.ag-view')) return error === 'red' && fijar(T.sinConexion);
  app.replaceChildren(encabezado(), vacio('alert', error === 'red' ? T.sinConexion : T.salioMal, null, el('button', { className: 'empty-state-cta', onclick: () => ver(true) }, T.reintentar)));
}
const escribiendo = () => hayLista() || document.activeElement?.tagName === 'INPUT';
async function ver(forzar) {
  if (!forzar && (escribiendo() || E.ocupado)) return;
  const d = await traer(); if (!d || (!forzar && escribiendo())) return;
  if (d.error) return sinDatos(d.error);
  E.ult = d; fijar(''); recordar(d); traerAfiches(() => ver(true));
  const h = JSON.stringify({ ...d, ahora: 0 }) + Math.floor(d.ahora / MINUTO); if (!forzar && h === huella) return;
  huella = h;
  // Si no se puede dibujar, se dice y se ofrece reintentar: nunca un «Cargando…» para siempre.
  try { pintar(d); } catch (e) { olvidarPaneles(); sinDatos('servidor'); throw e; }
}
// Lo guardado puede ser de una versión anterior: si no se deja dibujar, se empieza de cero.
function abrirConLoUltimo() {
  const x = loUltimo(); if (!x) return false;
  try { E.obras = x.obras ?? {}; E.ult = { ...x.d, ahora: Date.now() }; pintar(E.ult); return true; } catch { E.ult = null; E.obras = {}; olvidarPaneles(); return false; }
}

E.conCuenta = CON_CUENTA; const festival = prepararCuenta('coordinador');
ancha.addEventListener('change', redibujar);
if (!abrirConLoUltimo()) app.replaceChildren(encabezado(festival), cargando());
ver(true); alDia(() => ver(), 10e3);
