// El programa sale del almacén de Otrofestiv: el mismo archivo que lee la app. Nadie copia funciones ni afiches a mano.
// «convertir» pasa ese archivo a obras y funciones para votar; lo que no se puede votar queda en «avisos».
import crypto from 'node:crypto';

export const ALMACEN = 'https://eytxrvbnwzxuedbmnnqr.supabase.co/storage/v1/object/public/datos', SITIO = 'https://otrofestiv.app';
const resumen = t => crypto.createHash('sha256').update(t).digest('hex'), corto = (t, letra) => `${letra}_${resumen(t).slice(0, 12)}`;
const sirve = x => typeof x === 'string' && /^\w{1,30}$/.test(x), limpio = x => String(x ?? '').replaceAll('\0', '').trim();

// La dirección completa del afiche. Los de TMDB se piden al tamaño que hace falta; uno pegado en el archivo se acepta si es una foto y es liviano.
export function afiche(p, ancho = 342) {
  p = limpio(p); if (/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(p)) return p.length < 60e3 ? p : null;
  if (p.startsWith('/assets/')) return new URL(p, SITIO).href;
  if (/^\/[\w-]+\.(jpg|png|webp)$/i.test(p)) return `https://image.tmdb.org/t/p/w${ancho}${p}`;
  try { const u = new URL(p); if (u.protocol === 'http:') u.protocol = 'https:'; return u.protocol !== 'https:' || u.href.length > 600 ? null : u.href.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+\//, `$1w${ancho}/`); } catch { return null; }
}
// Como en la app: un fotograma apaisado no es un afiche y se dibuja distinto.
const esFoto = o => o.posterSource === 'editorial' || (!['tmdb', 'custom'].includes(o.posterSource) && /cloudfront\.net|supabase\.co/.test(o.poster ?? ''));
const minutos = d => Number(/\d+/.exec(d ?? '')?.[0]) || 0;
function reloj(h) { const m = /^(\d{1,2}):(\d\d)\s*([ap])?\.?\s*m?\.?$/i.exec(limpio(h)); if (!m) return null; const x = m[3] ? +m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0) : +m[1]; return x < 24 && +m[2] < 60 ? `${String(x).padStart(2, '0')}:${m[2]}` : null; }

// dias: corre todas las fechas. Con eso un festival que ya pasó sirve de ensayo.
export function convertir(datos, { id, nombre, dias = 0 }) {
  const avisos = [], aviso = (que, f) => avisos.push(`${que}: ${limpio(f?.title)}`);
  if (datos.timezoneOffset !== '-05:00') return { error: 'zona horaria' };
  const obras = new Map(), funciones = [], canceladas = (Array.isArray(datos.avisos) ? datos.avisos : []).filter(a => a?.type === 'cancelled'), cambios = (Array.isArray(datos.avisos) ? datos.avisos : []).filter(a => a?.type === 'rescheduled');
  for (const f of Array.isArray(datos.films) ? datos.films : []) {
    const titulo = limpio(f?.title).slice(0, 200); if (!titulo || f.type === 'event' || f.info) continue; // charlas y talleres no se votan
    // Los avisos del festival, igual que los lee la app (loader.js): por ciudad, o por título y fecha.
    const ciudad = datos.venues?.[f.venue]?.city, dice = a => Array.isArray(a.cities) ? !!ciudad && a.cities.includes(ciudad) : a.title === f.title && (!a.date || a.date === f.day || a.date === datos.festivalDates?.[f.day]);
    if (canceladas.some(dice)) continue;
    const c = cambios.find(dice), dia = c?.newDay || f.day, hora = reloj(c?.newTime || f.time), sede = c?.newVenue || f.venue, fecha = datos.festivalDates?.[dia] ?? (/^\d{4}-\d\d-\d\d$/.test(dia) ? dia : null);
    if (f.unscheduled || f.online || !hora || !sede || !fecha) { aviso('sin hora, fecha o sala', f); continue; }
    const partes = Array.isArray(f.film_list) ? f.film_list.filter(x => limpio(x?.title)) : [], de = [...new Set(partes.map(x => limpio(x.director)))];
    // Una obra es la misma en todas sus funciones. Un programa de cortos se vota entero, como una sola obra.
    const obra = sirve(f.work_id) ? f.work_id : f.work_id ? corto(String(f.work_id), 'w') : corto(titulo.toLowerCase(), 'p'), propio = f.poster || datos.customPosters?.[f.title] || datos.posters?.[f.title];
    if (!obras.has(obra)) obras.set(obra, { id: obra, titulo, direccion: (limpio(f.director) || (de.length === 1 && de[0]) || (partes.length > 1 ? `${partes.length} obras` : '')).slice(0, 200), seccion: limpio(f.section).slice(0, 100) || null,
      afiche: afiche(propio || (partes.length === 1 ? partes[0].poster : null)), foto: esFoto(propio ? { ...f, poster: propio } : partes[0] ?? {}),
      piezas: !propio && partes.length > 1 ? partes.slice(0, 16).map(x => { const src = afiche(x.poster, 185); return { t: limpio(x.title).slice(0, 80), ...(src && !src.startsWith('data:') && { src }), ...(esFoto(x) && { foto: true }) }; }) : null });
    const t = new Date(`${fecha}T${hora}:00-05:00`); t.setUTCDate(t.getUTCDate() + dias); if (isNaN(t)) { aviso('fecha', f); continue; }
    let duracion = minutos(f.duration) || partes.reduce((n, x) => n + minutos(x.duration), 0); if (!duracion || duracion > 1440) { aviso('sin duración, se tomó 90 min', f); duracion = 90; }
    funciones.push({ id: sirve(f.id) ? f.id : corto(`${titulo}|${fecha}|${hora}|${sede}`, 'f'), obra, sala: [sede, limpio(f.sala)].filter(Boolean).join(' ‒ ').slice(0, 100), inicio: t.toISOString(), duracion, titulo });
  }
  // Dos obras en la misma sala y a la misma hora: si van juntas, una entrada vale para las dos, y cada una se vota cuando termina.
  const lugar = Map.groupBy(funciones, f => `${f.inicio}|${f.sala}`);
  for (const l of lugar.values()) if (l.length > 1) {
    const total = l.reduce((n, f) => n + f.duracion, 0), juntas = datos.sharedSlotIsOneScreening === true || (total <= 150 && new Set(l.map(f => obras.get(f.obra).seccion)).size === 1);
    if (!juntas || new Set(l.map(f => f.obra)).size !== l.length) { avisos.push(`misma sala y hora: ${l.map(f => f.titulo).join(' y ')}`); continue; }
    let va = 0; for (const f of l) { va += f.duracion; f.duracion = Math.min(va, 1440); if (f !== l[0]) f.con = l[0].id; }
  }
  const usadas = new Set(funciones.map(f => f.obra));
  return { festival: { id, nombre, obras: [...obras.values()].filter(o => usadas.has(o.id)), funciones: funciones.map(({ titulo, ...f }) => f) }, avisos };
}

// indice(): qué versión de cada festival está publicada. version(): ese archivo, revisado contra su resumen.
export function almacen({ base = ALMACEN, buscar = fetch, plazo = 5000 } = {}) {
  let guardado = null, hasta = 0;
  const traer = async u => { const r = await buscar(u, { signal: AbortSignal.timeout(plazo) }); if (!r.ok) throw new Error(`almacén: ${r.status}`); return r.text(); };
  return {
    async indice(nuevo) {
      if (nuevo || Date.now() > hasta) { guardado = JSON.parse(await traer(`${base}/indice.json?m=${Math.floor(Date.now() / 6e4)}`)).festivales; hasta = Date.now() + 60e3; }
      return guardado;
    },
    async version(entrada) {
      if (!/^festivales\/[a-z0-9_-]+\/[0-9a-f]{12}\.json$/.test(entrada?.archivo)) throw new Error('almacén: archivo');
      const t = await traer(`${base}/${entrada.archivo}`); if (entrada.sha256 && resumen(t) !== entrada.sha256) throw new Error('almacén: el archivo llegó mal');
      return JSON.parse(t);
    },
  };
}
