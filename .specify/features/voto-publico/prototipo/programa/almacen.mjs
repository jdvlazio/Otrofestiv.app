// El programa sale del almacén de Otrofestiv: el mismo archivo que lee la app. Nadie copia funciones ni afiches a mano.
import crypto from 'node:crypto';
export const ALMACEN = 'https://eytxrvbnwzxuedbmnnqr.supabase.co/storage/v1/object/public/datos';
const resumen = t => crypto.createHash('sha256').update(t).digest('hex');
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
