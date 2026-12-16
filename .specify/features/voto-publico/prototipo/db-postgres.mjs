// La misma forma que PGlite, sobre Postgres.js: query(sql, parámetros) → { rows }, con un arreglo común.
export const conexion = sql => ({ query: async (s, p = []) => ({ rows: [...await sql.unsafe(s, p.map(x => x === undefined ? null : x))] }) });
