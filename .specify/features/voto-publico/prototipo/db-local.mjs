// La base del prototipo en este computador: PGlite, con el esquema al día cada vez que abre.
// La función de internet no usa este archivo: allá el esquema lo pone una migración y el rol no puede cambiarlo.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import { crear } from './nucleo.mjs';

export async function abrir({ dir, alAbrir, ...resto } = {}) {
  const db = new PGlite(dir); alAbrir?.(db);
  for (const f of ['esquema', 'limites']) await db.transaction(tx => tx.exec(fs.readFileSync(new URL(`./${f}.sql`, import.meta.url), 'utf8')));
  return crear({ db, ...resto });
}
