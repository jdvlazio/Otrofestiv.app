// La migración tal como se aplicaría: quién entra, quién no, y lo que encontró la revisión del 16 dic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';

const sql = execFileSync('node', [new URL('../migracion.mjs', import.meta.url).pathname], { encoding: 'utf8' });
const limites = execFileSync('node', [new URL('../migracion.mjs', import.meta.url).pathname, 'limites'], { encoding: 'utf8' });
async function base() {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role; create table public.de_la_app(x int)');
  await db.transaction(tx => tx.exec(sql));
  await db.transaction(tx => tx.exec(limites));
  return db;
}
const no = (db, q) => assert.rejects(db.query(q), /permission denied/);

test('la migración guardada es la que sale de los dos archivos', () =>
  assert.equal(fs.readFileSync(new URL('../migracion-propuesta.sql', import.meta.url), 'utf8'), sql));
test('la de los límites también', () =>
  assert.equal(fs.readFileSync(new URL('../migracion-limites.sql', import.meta.url), 'utf8'), limites));

test('solo voto_servidor entra a voto, y no lee la app ni borra el registro', async () => {
  const db = await base();
  for (const r of ['anon', 'authenticated', 'service_role']) {
    await db.exec('reset role; set role ' + r);
    await no(db, 'select * from voto.pase'); await no(db, 'select voto.cierre_general()'); await no(db, 'select * from voto.pedido');
  }
  await db.exec('reset role; set role voto_servidor');
  await db.query('select * from voto.pase');
  await no(db, 'select * from public.de_la_app'); await no(db, 'delete from voto.auditoria');
  await db.exec('reset role; drop schema voto cascade; drop role voto_servidor');
  await db.query('select * from public.de_la_app');
});

test('si el rol ya existe, la migración falla entera', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role; create role voto_servidor');
  await assert.rejects(db.transaction(tx => tx.exec(sql)), /already exists/);
  assert.equal((await db.query("select to_regnamespace('voto') n")).rows[0].n, null);
});

test('sin funciones o sin festival no hay acta ni se vota', async () => {
  const db = await base();
  const j = async q => (await db.query(`select ${q} r`)).rows[0].r;
  assert.equal((await j('voto.acta(now())')).listo, false);
  await db.exec(`insert into voto.obra values('o','O','D'); insert into voto.funcion values('f','o','S',now()-interval '5 hours',90);
    insert into voto.pase values('p','a@x.test','a@x.test',now()-interval '1 day')`);
  assert.equal((await j("voto.votar('p','f',5,now())")).error, 'cerrado');
  await db.exec("insert into voto.festival values('a','A','America/Bogota',10,5)");
  await assert.rejects(db.exec("insert into voto.festival values('b','B','America/Bogota',10,5)"), /festival_unico/);
});
