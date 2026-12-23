// Cómo se escriben nombres, cantidades y listas. Puro.
export const mayus = t => t[0].toUpperCase() + t.slice(1);
// Un nombre de persona siempre se ve igual, se escriba como se escriba: «JUAN de la CRUZ» y «juan De La cruz» son «Juan de la Cruz».
const ENLACES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'das', 'do', 'dos', 'van', 'von', 'der', 'den']);
export const nombrePropio = t => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es').split(' ')
  .map((p, i) => i && ENLACES.has(p) ? p : p.replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, antes, l) => antes + l.toLocaleUpperCase('es'))).join(' ');
// Un nombre de sala no se corta después de una preposición, un artículo o una conjunción.
const CORTAS = /^(de|del|la|el|los|las|y|e|o|en|a)$/i;
export const pegar = t => t.split(' ').map((x, i, l) => i === l.length - 1 ? x : `${x}${CORTAS.test(x) ? '\u00a0' : ' '}`).join('');
export const varios = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
export const dosDecimales = n => Number(n).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const sinEmoji = t => (t ?? '').replace(/^[^\p{L}\p{N}(«]+/u, '');
export const porNombre = (x, y) => x.localeCompare(y, 'es', { numeric: true });
export const sinRepetir = (filas, campo) => [...new Map(filas.map(x => [x[campo], x])).values()];
// Como Map.groupBy, que en teléfonos de antes de 2024 no existe.
export const agrupar = (lista, de) => { const m = new Map(); for (const x of lista) { const k = de(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
// [valor, cuántas veces], de más a menos; a igual cantidad, por nombre.
export const contar = (lista, de) => [...agrupar(lista, de)].map(([v, l]) => [v, l.length]).sort((x, y) => y[1] - x[1] || porNombre(x[0], y[0]));
