// La misma forma que PGlite, sobre Postgres.js: query(sql, parámetros) → { rows }, con un arreglo común.
// Si un visitante corta a mitad de una consulta, el siguiente puede heredar esa cancelación: llega al instante y no hizo nada, así que se repite.
// Una consulta que de verdad se pasó de tiempo no se repite, y una conexión cortada tampoco: ahí no se sabe si alcanzó a guardar.
const AJENA = 1500, sinHacer = (e, ms) => (e?.code === '57014' && ms < AJENA) || e?.code === 'CONNECT_TIMEOUT';
export const conexion = (sql, { veces = 3, pausa = ms => new Promise(r => setTimeout(r, ms)), reloj = Date.now } = {}) => ({ query: async (s, p = []) => {
  for (let n = 1; ; n++) {
    const desde = reloj();
    try { return { rows: [...await sql.unsafe(s, p.map(x => x === undefined ? null : x))] }; }
    catch (e) { if (n >= veces || !sinHacer(e, reloj() - desde)) throw e; await pausa(60 * n); }
  }
} });
