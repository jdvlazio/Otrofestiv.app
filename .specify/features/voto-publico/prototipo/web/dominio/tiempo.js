// Fechas y horas dichas en palabras. Puro: no mira el reloj ni la pantalla. La hora es la del festival, no la del aparato.
export const ZONA = 'America/Bogota', MINUTO = 60e3;
const decir = (d, opciones, idioma = 'es-CO') => new Date(d).toLocaleDateString(idioma, { ...opciones, timeZone: ZONA });
// 24 horas, como la app.
export const hora = d => new Date(d).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
export const alas = d => `${/^01:/.test(hora(d)) ? 'a la' : 'a las'} ${hora(d)}`;
export const desde = d => `desde ${alas(d).slice(2)}`;
export const dia = d => decir(d, { weekday: 'long', day: 'numeric' });
// Una fecha del programa se escribe 2027-04-14. alMedio la vuelve un momento de ese día, lejos de la medianoche.
export const fecha = d => decir(d, {}, 'en-CA');
export const alMedio = f => new Date(`${f}T12:00:00-05:00`);
export const numero = f => +f.slice(8);
export const diaCorto = f => decir(alMedio(f), { weekday: 'short' }).replace('.', '');
const mes = f => decir(alMedio(f), { month: 'short' }).replace('.', '');
// «14–19 abr»; entre dos meses, «30 abr–2 may».
export const rango = (a, b) => a === b ? `${numero(a)} ${mes(a)}` : `${numero(a)}${mes(a) === mes(b) ? '' : ` ${mes(a)}`}–${numero(b)} ${mes(b)}`;
