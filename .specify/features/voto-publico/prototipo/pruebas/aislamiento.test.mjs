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
    await no(db, 'select * from voto.pase'); await no(db, `select voto.cierre_general('a')`); await no(db, 'select * from voto.pedido');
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

test('sin funciones no hay acta, y toda obra es de un festival', async () => {
  const db = await base();
  const j = async q => (await db.query(`select ${q} r`)).rows[0].r;
  assert.equal((await j("voto.acta('a',now())")).listo, false);
  await assert.rejects(db.exec("insert into voto.obra values('o','O','D')"), /null value/);
  await db.exec("insert into voto.festival values('a','A','America/Bogota',10,5),('b','B','America/Bogota',10,5)");
  assert.equal((await j("voto.acta('a',now())")).listo, false);
});

// Lo que se corrió en internet, tal cual: no se toca aunque cambie migracion.mjs.
const viejo = f => fs.readFileSync(new URL(`./publicado/${f}`, import.meta.url), 'utf8');

// La base de internet, con sus datos: recibe varios festivales sin perder nada, sin abrir puertas y sin quedar a medias.
test('la migración de varios festivales entra sobre lo ya publicado', async () => {
  const nueva = execFileSync('node', [new URL('../migracion.mjs', import.meta.url).pathname, 'festivales'], { encoding: 'utf8' });
  assert.equal(fs.readFileSync(new URL('../migracion-festivales.sql', import.meta.url), 'utf8'), nueva);
  const db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['migracion-propuesta.sql', 'migracion-limites.sql']) await db.transaction(tx => tx.exec(viejo(f)));
  await db.exec(`insert into voto.festival values('prueba','P','America/Bogota',10,5); insert into voto.obra values('o','O','D'); insert into voto.funcion values('f','o','S',now(),90);
    insert into voto.voluntario values('v','V','h'); insert into voto.pase values('p','a','a',now()-interval '1 day'); insert into voto.escaneo values('p','f','v',now(),now(),'ok'); insert into voto.voto values('p','o','f',4,now())`);
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva));
  const uno = async s => (await db.query(s)).rows[0];
  assert.deepEqual(await uno(`select o.festival a,v.festival b,t.prueba from voto.obra o,voto.voluntario v,voto.festival t`), { a: 'prueba', b: 'prueba', prueba: true });
  assert.equal((await uno('select puntaje from voto.voto')).puntaje, 4); assert.ok((await uno(`select voto.cierre_general('prueba') c`)).c);
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or not has_function_privilege('voto_servidor',p.oid,'execute'))`)).rows, []);
  assert.deepEqual((await db.query(`select proname from pg_proc where pronamespace='voto'::regnamespace group by 1 having count(*)>1`)).rows, [], 'no queda una versión vieja de ninguna regla');
  await db.exec('set role anon'); await no(db, 'select * from voto.festival');
});

// Lo que está hoy en internet (varios festivales, la hora de abrir, el programa que llega solo el equipo por email y la ficha de cada obra) recibe el voto por cada obra de un programa, sin perder nada y dos veces seguidas.
test('la migración de los cortos entra sobre lo ya publicado', async () => {
  const nueva = viejo('migracion-cortos.sql');
  const db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['migracion-propuesta.sql', 'migracion-limites.sql']) await db.transaction(tx => tx.exec(viejo(f)));
  for (const f of ['migracion-festivales.sql', 'migracion-abre.sql']) await db.transaction(tx => tx.exec(viejo(f)));
  for (const f of ['migracion-almacen.sql', 'migracion-equipo.sql', 'migracion-funciones.sql', 'migracion-ficha.sql', 'migracion-escaneados.sql']) await db.transaction(tx => tx.exec(viejo(f)));
  await db.exec(`insert into voto.festival(id,nombre,tz,m,minimo) values('prueba','P','America/Bogota',10,5); insert into voto.obra(id,titulo,direccion,festival) values('o','O','D','prueba'); insert into voto.funcion(id,obra,sala,inicio,duracion) values('f','o','S',now(),90);
    insert into voto.voluntario(id,nombre,token_hash,festival) values('v','V','h','prueba'); insert into voto.pase(id,correo,correo_norm,creado) values('p','a','a',now()-interval '1 day'); insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado) values('p','f','v',now(),now(),'ok'); insert into voto.voto values('p','o','f',4,now())`);
  await db.exec(`insert into voto.voluntario(id,nombre,festival,cubre) values('w','W','prueba','{"salas":["S"],"dias":[]}'); select voto.repartir('prueba',now())`);
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva));
  assert.deepEqual((await db.query(`select cambios,cubre,(select count(*)::int from voto.asignacion where voluntario='w') n from voto.voluntario where id='w'`)).rows[0], { cambios: {}, cubre: { salas: ['S'], dias: [] }, n: 1 });
  await db.exec(`delete from voto.asignacion where voluntario='w'; delete from voto.voluntario where id='w'`);
  assert.equal((await db.query(`select column_name from information_schema.columns where table_schema='voto' and column_name in('programa','orden')`)).rows.length, 2);
  assert.deepEqual((await db.query(`select escaneos,motivo from voto.estado_funcion join voto.por_que_no_suma using(id)`)).rows, [{ escaneos: 1, motivo: null }]);
  const cuantos = async t => +(await db.query(`select count(*) n from voto.${t}`)).rows[0].n; for (const t of ['festival', 'obra', 'funcion', 'voluntario', 'pase', 'escaneo', 'voto']) assert.equal(await cuantos(t), 1, t);
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or not has_function_privilege('voto_servidor',p.oid,'execute'))`)).rows, []);
  assert.deepEqual((await db.query(`select proname from pg_proc where pronamespace='voto'::regnamespace group by 1 having count(*)>1`)).rows, []);
});

// Lo de hoy en internet recibe el QR fijo: mismos QR, dos veces seguidas, y desde ahí nadie los cambia.
test('la migración del QR fijo entra sobre lo ya publicado', async () => {
  const nueva = fs.readFileSync(new URL('../migracion-qr-fijo.sql', import.meta.url), 'utf8'), db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['propuesta', 'limites', 'festivales', 'abre', 'almacen', 'equipo', 'funciones', 'ficha', 'escaneados', 'cortos']) await db.transaction(tx => tx.exec(viejo(`migracion-${f}.sql`)));
  await db.exec(`insert into voto.pase(id,correo,correo_norm,creado) values('p','a','a',now()); insert into voto.pase(id,correo,correo_norm,creado,qr) values('muestra-a','b','b',now(),'muestra-1')`);
  const ver = async () => (await db.query('select id,qr from voto.pase order by id')).rows, antes = await ver();
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva)); assert.deepEqual(await ver(), antes);
  await db.exec(`insert into voto.pase(id,correo,correo_norm,creado) values('n','n','n',now()); set role voto_servidor; insert into voto.llave(id,huella) values('k1','h')`);
  for (const x of [`update voto.pase set qr='otro' where id='p'`, `update voto.llave set huella='x'`, 'delete from voto.llave', `insert into voto.pase(id,correo,correo_norm,creado,qr) values('muestra-z','z','z',now(),'z')`]) await assert.rejects(db.exec(x), /no cambia|permission denied|qr_legible/);
  await db.exec('reset role'); assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute'))`)).rows, []);
  assert.equal((await db.query(`select has_table_privilege('anon','voto.llave','select') x`)).rows[0].x, false);
});
