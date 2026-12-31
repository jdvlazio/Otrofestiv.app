// Un email mal escrito se acepta, pero su código no llega nunca. Si se parece mucho a uno conocido, se pregunta una vez. Puro.
const CONOCIDOS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'hotmail.es', 'outlook.es', 'yahoo.es'];
// Existen, aunque se parezcan a los de arriba.
const REALES = new Set([...CONOCIDOS, 'mail.com', 'ymail.com', 'email.com', 'yahoo.ca', 'yahoo.fr', 'yahoo.it', 'yahoo.de',
  'hotmail.fr', 'hotmail.it', 'outlook.fr', 'outlook.it', 'outlook.de', 'live.ca', 'live.cl', 'live.fr', 'live.nl', 'aol.com']);
// Letras que cambian, sobran, faltan o van al revés.
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); d[0] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// El email corregido, o nada si no hay duda.
export function parecido(correo) {
  const [quien, sitio, mas] = String(correo ?? '').trim().toLowerCase().split('@'); if (!quien || !sitio || mas != null || REALES.has(sitio)) return null;
  const [cerca, letras] = CONOCIDOS.map(c => [c, distancia(sitio, c)]).sort((x, y) => x[1] - y[1])[0];
  return letras <= (cerca.length > 8 ? 2 : 1) ? `${quien}@${cerca}` : null;
}
