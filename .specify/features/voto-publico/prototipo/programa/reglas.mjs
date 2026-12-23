// Las reglas del programa son las de la app. Se traen de src/, nunca se copian. Es la única puerta del servidor hacia la app.
import { explodeScreenings } from '../../../../../src/domain/film.js';
import { durEstimada, minToStr, parseDur, toMin } from '../../../../../src/domain/time.js';
import { conPosters, getFilmPoster, _isEditorialPoster } from '../../../../../src/view/helpers.js';

// La app pone el idioma al arrancar. Acá no arranca: sin esto, el dibujo de una obra sin afiche no encuentra sus palabras.
globalThis._lang ??= 'es';

export { explodeScreenings };
export const minutos = d => durEstimada(d) ? 0 : parseDur(d);
// La app acepta 24 horas o AM/PM. Lo que no se entiende queda en null: acá una hora inventada abriría mal la puerta.
export const reloj = h => { const t = String(h ?? '').trim(), m = /^(\d{1,2}):[0-5]\d( [AP]M)?$/i.exec(t); return m && +m[1] < 24 ? minToStr(toMin(t)) : null; };

// Qué cara lleva la obra, con el orden de la app. Si la app la dibujaría (boleta), queda en null y la dibuja la página. Dos diferencias a propósito:
// un programa combinado se vota entero, así que muestra todas sus obras y no solo el afiche de la primera; y una foto pegada en el archivo
// se usa tal cual (la app le antepone la dirección de TMDB y no se ve).
export function caraDe(f, datos) {
  const x = { ...f, is_programa: false }, con = fn => conPosters(datos.posters, datos.customPosters, fn), src = con(() => getFilmPoster(x));
  if (!src || src.startsWith('data:image/svg')) return null;
  return { src: src.endsWith(f.poster) && f.poster.startsWith('data:') ? f.poster : src, foto: con(() => _isEditorialPoster(x)) };
}
export const fotoDe = x => _isEditorialPoster(x);

// El aviso que le toca a una función: el primero que coincide, por ciudad o por título y fecha. En la app esto vive en
// controller/loader.js, que arma pantallas y no se puede traer: el guardián [voto-paridad-app] vigila que siga igual.
export function avisoDe(f, datos) {
  const ciudad = datos.venues?.[f.venue]?.city ?? '';
  return (Array.isArray(datos.avisos) ? datos.avisos : []).find(x => x?.type !== 'info' && (Array.isArray(x?.cities) ? !!ciudad && x.cities.includes(ciudad) : x?.title === f.title && (!x.date || x.date === f.day)));
}
