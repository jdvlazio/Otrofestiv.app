// Qué le falta a la programación de un festival, en palabras; null si está bien. Es la puerta de entrada a la base: vale igual
// para lo que llega del almacén y para lo que se carga a mano. Las horas van con su zona: 2027-03-10T19:00:00-05:00.
// Por ahora solo hora de Colombia: las páginas muestran esa.
const corto = x => typeof x === 'string' && /^\w{1,30}$/.test(x), corta = (x, n) => typeof x === 'string' && x.length <= n && !x.includes('\0'), texto = (x, n) => corta(x, n) && !!x.trim();
const falta = x => x === undefined || x === null, repetido = l => new Set(l.map(x => x.id)).size !== l.length;
const imagen = x => falta(x) || (typeof x === 'string' && (/^https:\/\/\S{1,600}$/.test(x) || (/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(x) && x.length < 60e3)));
const pieza = x => corta(x?.t, 80) && imagen(x.src) && !String(x.src ?? '').startsWith('data:');
const entero = (x, a, b) => falta(x) || (Number.isInteger(x) && x >= a && x <= b);
const datosBien = x => falta(x) || (typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every(k => ['banderas', 'duracion', 'genero', 'anio'].includes(k))
  && (falta(x.banderas) || corta(x.banderas, 200)) && (falta(x.genero) || corta(x.genero, 80)) && entero(x.duracion, 1, 1440) && entero(x.anio, 1801, 2199));
const hora = x => /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|-05:00)$/.test(x) && !isNaN(new Date(x)) && !isNaN(new Date(x.slice(0, 10))) && new Date(x.slice(0, 10)).toISOString().slice(0, 10) === x.slice(0, 10);

const obraBien = x => corto(x?.id) && texto(x.titulo, 200) && corta(x.direccion, 200) && (falta(x.seccion) || corta(x.seccion, 100)) && imagen(x.afiche)
  && (falta(x.foto) || typeof x.foto === 'boolean') && (falta(x.piezas) || (Array.isArray(x.piezas) && x.piezas.length > 0 && x.piezas.length <= 16 && x.piezas.every(pieza))) && datosBien(x.datos);
const funcionBien = (x, obras) => corto(x?.id) && obras.has(x.obra) && texto(x.sala, 100) && Number.isInteger(x.duracion) && x.duracion >= 1 && x.duracion <= 1440 && hora(x.inicio);
// Una función doble apunta a la primera, que está en la misma sala y a la misma hora y no apunta a otra.
const dobleBien = (x, por) => { if (falta(x.con)) return true; const y = por.get(x.con); return !!y && y !== x && falta(y.con) && y.sala === x.sala && +new Date(y.inicio) === +new Date(x.inicio); };

// Una obra de un programa apunta a su programa, y las dos se escanean en el mismo lugar.
const parteBien = (x, por) => {
  if (falta(x.programa)) return falta(x.orden); const p = por.get(x.programa);
  return !!p && p !== x && falta(p.programa) && Number.isInteger(x.orden) && x.orden >= 0 && x.con === (p.con ?? p.id);
};

export function revisarFestival(d, vacio = false) {
  if (!d || typeof d.id !== 'string' || !/^[a-z0-9]{1,30}$/.test(d.id)) return 'id: solo minúsculas y números';
  if (!texto(d.nombre, 80)) return 'nombre';
  if (vacio) return null;
  if (!Array.isArray(d.obras) || !d.obras.length || !Array.isArray(d.funciones) || !d.funciones.length) return 'obras y funciones';
  const o = d.obras.findIndex(x => !obraBien(x)); if (o >= 0) return `obra ${d.obras[o]?.id}`;
  if (repetido(d.obras)) return 'obra repetida';
  const ids = new Set(d.obras.map(x => x.id)), f = d.funciones.findIndex(x => !funcionBien(x, ids)); if (f >= 0) return `función ${d.funciones[f]?.id}`;
  if (repetido(d.funciones)) return 'función repetida';
  const por = new Map(d.funciones.map(x => [x.id, x])), c = d.funciones.find(x => !dobleBien(x, por) || !parteBien(x, por)); return c ? `función doble ${c.id}` : null;
}
