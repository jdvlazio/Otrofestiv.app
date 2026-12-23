// Del archivo del festival, el mismo que lee la app, a obras y funciones para votar. Lo que no se puede votar queda en «avisos».
import crypto from 'node:crypto';
import { avisoDe, caraDe, explodeScreenings, fotoDe, minutos, reloj } from './reglas.mjs';

const SITIO = 'https://otrofestiv.app', JUNTAS_MAX = 150;
const corto = (t, letra) => `${letra}_${crypto.createHash('sha256').update(t).digest('hex').slice(0, 12)}`;
const sirve = x => typeof x === 'string' && /^\w{1,30}$/.test(x), limpio = x => String(x ?? '').replaceAll('\0', '').trim();

// La dirección completa del afiche. Los de TMDB se piden al tamaño que hace falta; uno pegado en el archivo se acepta si es una foto y es liviano.
export function afiche(p, ancho = 342) {
  p = limpio(p); if (/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(p)) return p.length < 60e3 ? p : null;
  if (p.startsWith('/assets/')) return new URL(p, SITIO).href;
  if (/^\/[\w-]+\.(jpg|png|webp)$/i.test(p)) return `https://image.tmdb.org/t/p/w${ancho}${p}`;
  try {
    const u = new URL(p); if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol !== 'https:' || u.href.length > 600 ? null : u.href.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+\//, `$1w${ancho}/`);
  } catch { return null; }
}

const pieza = x => { const src = afiche(x.poster, 185); return { t: limpio(x.title).slice(0, 80), ...(src && !src.startsWith('data:') && { src }), ...(fotoDe(x) && { foto: true }) }; };

// Una obra es la misma en todas sus funciones, sola o adentro de un programa.
const idDe = (f, titulo) => sirve(f.work_id) ? f.work_id : f.work_id ? corto(String(f.work_id), 'w') : corto(titulo.toLowerCase(), 'p');
// Lo que la ficha de la app dice de la obra además de su dirección. Un programa lleva las banderas de todas sus obras. Lo que no se sabe no va.
function datosDe(f, partes, duracion) {
  const banderas = limpio(f.flags) || [...new Set(partes.flatMap(x => limpio(x.flags).match(/\p{RI}{2}/gu) ?? []))].join(''), anio = +f.year || null, genero = limpio(f.genre).slice(0, 80);
  const x = { ...(banderas && { banderas: banderas.slice(0, 200) }), ...(duracion && { duracion }), ...(genero && { genero }), ...(anio > 1800 && anio < 2200 && { anio }) };
  return Object.keys(x).length ? x : null;
}
function obraDe(f, id, titulo, partes, datos, duracion) {
  const de = [...new Set(partes.map(x => limpio(x.director)))], cara = caraDe(f, datos) ?? (partes.length === 1 && partes[0].poster ? { src: partes[0].poster, foto: fotoDe(partes[0]) } : null);
  const direccion = limpio(f.director) || (de.length === 1 && de[0]) || (partes.length > 1 ? `${partes.length} obras` : '');
  return { id, titulo, direccion: direccion.slice(0, 200), seccion: limpio(f.section).slice(0, 100) || null, afiche: afiche(cara?.src), foto: !!cara?.foto,
    piezas: !cara && partes.length > 1 ? partes.slice(0, 16).map(pieza) : null, datos: datosDe(f, partes, duracion) };
}

// Dos obras en la misma sala y a la misma hora: si van juntas, una entrada vale para las dos, y cada una se vota cuando termina.
function unirDobles(funciones, obras, declaradas, avisos) {
  for (const l of Map.groupBy(funciones, f => `${f.inicio}|${f.sala}`).values()) if (l.length > 1) {
    const total = l.reduce((n, f) => n + f.duracion, 0), juntas = declaradas || (total <= JUNTAS_MAX && new Set(l.map(f => obras.get(f.obra).seccion)).size === 1);
    if (!juntas || new Set(l.map(f => f.obra)).size !== l.length) { avisos.push(`misma sala y hora: ${l.map(f => f.titulo).join(' y ')}`); continue; }
    let va = 0; for (const f of l) { va += f.duracion; f.duracion = Math.min(va, 1440); if (f !== l[0]) f.con = l[0].id; }
  }
}

// Un programa se escanea una vez y no se vota: se vota cada una de sus obras, todas desde que está por terminar.
function abrirProgramas(funciones, partesDe) {
  return funciones.flatMap(f => [f, ...partesDe.get(f.id).map((obra, orden) =>
    ({ id: corto(`${f.id}|${obra}`, 'o'), obra, sala: f.sala, inicio: f.inicio, duracion: f.duracion, con: f.con ?? f.id, programa: f.id, orden }))]);
}

// dias: corre todas las fechas. Con eso un festival que ya pasó sirve de ensayo.
export function convertir(datos, { id, nombre, dias = 0 }) {
  if (datos.timezoneOffset !== '-05:00') return { error: 'zona horaria' };
  const avisos = [], obras = new Map(), partesDe = new Map(), sueltas = new Map(), funciones = [], fechaDe = d => datos.festivalDates?.[d] ?? (/^\d{4}-\d\d-\d\d$/.test(d) ? d : null);
  for (const f of explodeScreenings(Array.isArray(datos.films) ? datos.films.filter(Boolean) : [])) {
    const titulo = limpio(f.title).slice(0, 200), avisar = que => avisos.push(`${que}: ${titulo}`); if (!titulo || f.type === 'event' || f.info) continue; // charlas y talleres no se votan
    const a = avisoDe(f, datos); if (a?.type === 'cancelled') continue;
    const c = a?.type === 'rescheduled' ? a : {}, hora = reloj(c.newTime || f.time), sede = c.newVenue || f.venue, fecha = fechaDe(c.newDay || f.day);
    if (f.unscheduled || f.online || !hora || !sede || !fecha) { avisar('sin hora, fecha o sala'); continue; }
    const t = new Date(`${fecha}T${hora}:00-05:00`); t.setUTCDate(t.getUTCDate() + dias); if (isNaN(t)) { avisar('fecha'); continue; }
    const partes = Array.isArray(f.film_list) ? f.film_list.filter(x => limpio(x?.title)) : [], obra = idDe(f, titulo);
    let duracion = minutos(f.duration) || partes.reduce((n, x) => n + minutos(x.duration), 0); if (!obras.has(obra)) obras.set(obra, obraDe(f, obra, titulo, partes, datos, duracion <= 1440 && duracion));
    const suyas = partes.map(x => [idDe(x, `${limpio(x.title)}|${limpio(x.director)}`), { ...x, section: f.section }]);
    for (const [id, x] of suyas) if (!sueltas.has(id)) sueltas.set(id, obraDe(x, id, limpio(x.title).slice(0, 200), [], datos, minutos(x.duration) <= 1440 && minutos(x.duration)));
    if (!duracion || duracion > 1440) { avisar('sin duración, se tomó 90 min'); duracion = 90; }
    const suId = sirve(f.id) ? f.id : corto(`${titulo}|${fecha}|${hora}|${sede}`, 'f');
    partesDe.set(suId, [...new Set(suyas.map(([x]) => x))]); // por función: un programa que se repite puede cambiar de obras
    funciones.push({ id: suId, obra, sala: [sede, limpio(f.sala)].filter(Boolean).join(' ‒ ').slice(0, 100), inicio: t.toISOString(), duracion, titulo });
  }
  unirDobles(funciones, obras, datos.sharedSlotIsOneScreening === true, avisos);
  // La que además se da sola conserva la ficha de esa función, que es la completa.
  for (const [id, x] of sueltas) if (!obras.has(id)) obras.set(id, x);
  return { festival: { id, nombre, obras: [...obras.values()], funciones: abrirProgramas(funciones, partesDe).map(({ titulo, ...f }) => f) }, avisos };
}
