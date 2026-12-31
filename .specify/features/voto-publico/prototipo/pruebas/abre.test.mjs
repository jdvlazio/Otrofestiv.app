// La migración «abre» sobre la base ya instalada (la regla vieja): cambia la hora y conserva permisos y search_path.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const leer = f => fs.readFileSync(new URL('./publicado/' + f, import.meta.url), 'utf8');
test('migración «abre»: hora nueva, mismos permisos', async () => {
  const db = new PGlite(); for (const r of ['anon', 'authenticated', 'service_role']) await db.exec(`create role ${r}`);
  for (const f of ['propuesta', 'limites', 'festivales']) await db.transaction(tx => tx.exec(leer(`migracion-${f}.sql`).replaceAll('greatest(x.duracion-10,20)', 'x.duracion+30')));
  await db.exec(`insert into voto.festival(id,nombre,tz,m,minimo) values('p','P','America/Bogota',30,5); insert into voto.obra(id,titulo,direccion,festival) values('A','A','D','p');
    insert into voto.funcion(id,obra,sala,inicio,duracion) values('f1','A','S','2027-03-10T19:00:00-05:00',90)`);
  const ver = async () => (await db.query(`select voto.abre('f1') a, proacl::text acl, proconfig::text conf from pg_proc where oid='voto.abre(text)'::regprocedure`)).rows[0];
  const permisos = async () => (await db.query(`select proname,proacl::text,proconfig::text,prosecdef from pg_proc where pronamespace='voto'::regnamespace order by oid::regprocedure::text`)).rows; const todos = await permisos();
  const antes = await ver(); assert.equal(+antes.a, +new Date('2027-03-10T21:00:00-05:00'));
  await db.exec(leer('migracion-abre.sql')); const ya = await ver();
  assert.equal(+ya.a, +new Date('2027-03-10T20:20:00-05:00')); assert.equal(ya.acl, antes.acl); assert.ok(antes.conf); assert.equal(ya.conf, antes.conf); assert.deepEqual(await permisos(), todos);
});
