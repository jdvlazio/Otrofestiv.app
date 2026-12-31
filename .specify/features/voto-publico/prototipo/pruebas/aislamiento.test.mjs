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
const HASTA_HOY = ['propuesta', 'limites', 'festivales', 'abre', 'almacen', 'equipo', 'funciones', 'ficha', 'escaneados', 'cortos', 'qr-fijo', 'firme', 'sola'];
const viejo = f => fs.readFileSync(new URL(`./publicado/${f}`, import.meta.url), 'utf8');

// La base de internet, con sus datos: recibe varios festivales sin perder nada, sin abrir puertas y sin quedar a medias.
test('la migración de varios festivales entra sobre lo ya publicado', async () => {
  const nueva = viejo('migracion-festivales.sql');
  const db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['migracion-propuesta.sql', 'migracion-limites.sql']) await db.transaction(tx => tx.exec(viejo(f)));
  await db.exec(`insert into voto.festival values('prueba','P','America/Bogota',10,5); insert into voto.obra values('o','O','D'); insert into voto.funcion values('f','o','S',now(),90);
    insert into voto.voluntario values('v','V','h'); insert into voto.pase values('p','a','a',now()-interval '1 day'); insert into voto.escaneo values('p','f','v',now(),now(),'ok'); insert into voto.voto values('p','o','f',4,now())`);
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva));
  const uno = async s => (await db.query(s)).rows[0];
  assert.deepEqual(await uno(`select o.festival a,v.festival b,t.prueba from voto.obra o,voto.voluntario v,voto.festival t`), { a: 'prueba', b: 'prueba', prueba: true });
  assert.equal((await uno('select puntaje from voto.voto')).puntaje, 4); assert.ok((await uno(`select voto.cierre_general('prueba') c`)).c);
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or (p.proname not in('anotar') and not has_function_privilege('voto_servidor',p.oid,'execute')))`)).rows, []);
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
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or (p.proname<>'anotar' and not has_function_privilege('voto_servidor',p.oid,'execute')))`)).rows, []);
  assert.deepEqual((await db.query(`select proname from pg_proc where pronamespace='voto'::regnamespace group by 1 having count(*)>1`)).rows, []);
});

// Lo de hoy en internet recibe el QR fijo: mismos QR, dos veces seguidas, y desde ahí nadie los cambia.
test('la migración del QR fijo entra sobre lo ya publicado', async () => {
  const nueva = viejo('migracion-qr-fijo.sql'), db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['propuesta', 'limites', 'festivales', 'abre', 'almacen', 'equipo', 'funciones', 'ficha', 'escaneados', 'cortos']) await db.transaction(tx => tx.exec(viejo(`migracion-${f}.sql`)));
  await db.exec(`insert into voto.pase(id,correo,correo_norm,creado) values('p','a','a',now()); insert into voto.pase(id,correo,correo_norm,creado,qr) values('muestra-a','b','b',now(),'muestra-1')`);
  const ver = async () => (await db.query('select id,qr from voto.pase order by id')).rows, antes = await ver();
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva)); assert.deepEqual(await ver(), antes);
  await db.exec(`insert into voto.pase(id,correo,correo_norm,creado) values('n','n','n',now()); set role voto_servidor; insert into voto.llave(id,huella) values('k1','h')`);
  for (const x of [`update voto.pase set qr='otro' where id='p'`, `update voto.llave set huella='x'`, 'delete from voto.llave', `insert into voto.pase(id,correo,correo_norm,creado,qr) values('muestra-z','z','z',now(),'z')`]) await assert.rejects(db.exec(x), /no cambia|permission denied|qr_legible/);
  await db.exec('reset role'); assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute'))`)).rows, []);
  assert.equal((await db.query(`select has_table_privilege('anon','voto.llave','select') x`)).rows[0].x, false);
});

// Lo de hoy en internet recibe el conteo firme: nada se pierde, y el servidor de antes sigue andando mientras se cambia.
test('la migración del conteo firme entra sobre lo ya publicado', async () => {
  const nueva = viejo('migracion-firme.sql'), db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of ['propuesta', 'limites', 'festivales', 'abre', 'almacen', 'equipo', 'funciones', 'ficha', 'escaneados', 'cortos', 'qr-fijo']) await db.transaction(tx => tx.exec(viejo(`migracion-${f}.sql`)));
  await db.exec(`insert into voto.festival(id,nombre,tz,m,minimo) values('a','A','America/Bogota',10,1); insert into voto.obra(id,titulo,direccion,festival) values('o','O','D','a'); insert into voto.funcion(id,obra,sala,inicio,duracion) values('f','o','S',now()-interval '5 days',90);
    insert into voto.voluntario(id,nombre,token_hash,festival) values('v','V','h','a'); insert into voto.pase(id,correo,correo_norm,creado) values('p','a@b.co','a@b.co',now()-interval '6 days'),('r','r@b.co','r@b.co',now()-interval '6 days');
    insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado) values('p','f','v',now(),now(),'ok'),('r','f','v',now(),now(),'revisar'); insert into voto.voto values('p','o','f',4,now()); insert into voto.pedido(correo_norm,hora) values('a@b.co',now())`);
  await db.transaction(tx => tx.exec(nueva));
  const cuantos = async t => +(await db.query(`select count(*) n from voto.${t}`)).rows[0].n; assert.deepEqual([await cuantos('voto'), await cuantos('escaneo'), await cuantos('pedido')], [1, 2, 1]);
  await db.exec('set session authorization voto_servidor');
  assert.ok((await db.query(`select voto.pedir_codigo('n@b.co','n@b.co','h','t',null,now(),20,5,300,80) r`)).rows[0].r.ok, 'el servidor de antes sigue andando');
  const a = (await db.query(`select voto.acta('a',now()) r`)).rows[0].r; assert.equal(a.obras[0].votos, 1); assert.ok(a.huella); await db.query('update voto.voto set puntaje=2'); await db.exec('create temp table voto(pase text)');
  for (const x of ['delete from voto.acta_cerrada', 'delete from voto.historial', `update voto.historial set quien='x'`, `insert into voto.historial(tabla,accion) values('voto','x')`, `insert into voto.acta_cerrada values('a',9,now(),'{}','x')`, `insert into voto.acta_reabierta(festival,version,porque,hasta) values('a',1,'x',now())`, 'create trigger t after insert on pg_temp.voto for each row execute function voto.anotar()', 'truncate voto.historial']) await no(db, x);
  assert.deepEqual((await db.query('select quien,accion from voto.historial')).rows, [{ quien: 'voto_servidor', accion: 'UPDATE' }]);
  await db.exec('set session authorization postgres'); await assert.rejects(db.query('delete from voto.historial'), /no se cambia/);
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or (p.proname<>'anotar' and not has_function_privilege('voto_servidor',p.oid,'execute')))`)).rows, []);
  assert.deepEqual((await db.query(`select proname from pg_proc where pronamespace='voto'::regnamespace group by 1 having count(*)>1`)).rows, []);
  assert.deepEqual((await db.query(`select relname from pg_class where relnamespace='voto'::regnamespace and relkind='r' and not relrowsecurity`)).rows, []);
  await db.exec('set role anon'); await no(db, 'select * from voto.historial'); await no(db, 'select * from voto.acta_cerrada');
});

// Lo de hoy en internet recibe los arreglos de los escenarios: dos veces seguidas, nada se pierde, y el servidor de antes sigue andando mientras se cambia.
test('la migración de los escenarios entra sobre lo ya publicado', async () => {
  const nueva = fs.readFileSync(new URL('../migracion-escenarios.sql', import.meta.url), 'utf8'), db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of HASTA_HOY) await db.transaction(tx => tx.exec(viejo(`migracion-${f}.sql`)));
  await db.exec(`insert into voto.festival(id,nombre,tz,m,minimo) values('a','A','America/Bogota',10,1); insert into voto.obra(id,titulo,direccion,festival) values('o','O','D','a'); insert into voto.funcion(id,obra,sala,inicio,duracion) values('f','o','S',now()-interval '2 hours',90);
    insert into voto.voluntario(id,nombre,token_hash,festival) values('v','V','h','a'); insert into voto.asignacion values('v','f'); insert into voto.pase(id,correo,correo_norm,creado) values('p','a@b.co','a@b.co',now()-interval '6 days'),('r','r@b.co','r@b.co',now()-interval '6 days');
    insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado) values('p','f','v',now()-interval '2 hours',now(),'ok'); insert into voto.voto values('p','o','f',4,now()); insert into voto.sesion values('s','p'); insert into voto.pedido(correo_norm,hora) values('a@b.co',now())`);
  const tablas = ['festival', 'obra', 'funcion', 'voluntario', 'asignacion', 'pase', 'sesion', 'escaneo', 'voto', 'pedido'], todo = async () => { const r = {}; for (const t of tablas) r[t] = (await db.query(`select to_jsonb(x)-'visto'-'sin_subir'-'antes'-'va_a'-'via' x from voto.${t} x`)).rows; return r; }, antes = await todo();
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva)); assert.deepEqual(await todo(), antes);
  await db.exec('set role voto_servidor'); const r = async s => (await db.query(`select ${s} r`)).rows[0].r;
  assert.equal((await r(`voto.escanear('v','f','r',now()-interval '2 hours',now())`)).estado, 'ok', 'el servidor de antes escanea'); assert.ok((await r(`voto.votar('p','f',5,now())`)).ok);
  assert.ok((await r(`voto.pedir_codigo('n@b.co','n@b.co','h','t',null,now(),20,5,300,80)`)).ok); assert.ok('listo' in await r(`voto.acta('a',now())`)); await r('voto.limpiar(now())'); assert.equal(await r(`voto.olvidar('r')`) || 'ok', 'ok', 'y elimina datos'); assert.equal((await db.query(`select correo from voto.pase where id='r'`)).rows[0].correo, '-');
  for (const x of ['select voto.guardar_actas(now())', 'delete from voto.historial', 'delete from voto.auditoria', `update voto.llave set huella='x'`]) await no(db, x);
  await db.exec('reset role'); assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute') or (p.proname not in('anotar','guardar_actas') and not has_function_privilege('voto_servidor',p.oid,'execute')))`)).rows, []);
  assert.deepEqual((await db.query(`select proname from pg_proc where pronamespace='voto'::regnamespace group by 1 having count(*)>1`)).rows, [], 'no queda una versión vieja de ninguna regla');
  assert.deepEqual((await db.query(`select relname from pg_class where relnamespace='voto'::regnamespace and ((relkind='r' and not relrowsecurity) or (relkind='v' and not coalesce(reloptions::text like '%security_invoker=true%',false)))`)).rows, []);
  await db.exec('set role anon'); await no(db, 'select * from voto.sala');
});

// La tarea que guarda las actas: entra dos veces sobre lo publicado, no guarda antes de tiempo ni dos veces, y un festival que falla no deja a los demás sin la suya.
test('la migración del acta sola entra sobre lo ya publicado', async () => {
  const nueva = fs.readFileSync(new URL('../migracion-escenarios.sql', import.meta.url), 'utf8'), db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role');
  for (const f of HASTA_HOY) await db.transaction(tx => tx.exec(viejo(`migracion-${f}.sql`)));
  for (const _ of [1, 2]) await db.transaction(tx => tx.exec(nueva));
  for (const [f, dias] of [['a', 5], ['b', 5], ['c', 5], ['d', 0], ['muestra', 5]]) await db.exec(`insert into voto.festival(id,nombre,tz,m,minimo) values('${f}','F ${f}','America/Bogota',10,1); insert into voto.obra(id,titulo,direccion,festival) values('o${f}','O','D','${f}'); insert into voto.funcion(id,obra,sala,inicio,duracion) values('f${f}','o${f}','S',now()-interval '${dias} days',90); insert into voto.pase(id,correo,correo_norm,creado) values('p${f}','${f}','${f}',now()); insert into voto.voto values('p${f}','o${f}','f${f}',4,now())`);
  const correr = async () => (await db.query('select voto.guardar_actas(now()) n')).rows[0].n, hay = async () => (await db.query('select festival from voto.acta_cerrada order by 1')).rows.map(x => x.festival);
  await db.exec(`create function public.falla() returns trigger language plpgsql as $$ begin raise exception 'rota'; end $$; create trigger falla before insert on voto.acta_cerrada for each row when (new.festival='a') execute function public.falla()`);
  assert.equal(await correr(), 2); assert.deepEqual(await hay(), ['b', 'c'], 'ni el que falla, ni el que no cerró, ni el de muestra');
  await db.exec('drop trigger falla on voto.acta_cerrada'); assert.equal(await correr(), 1); assert.equal(await correr(), 0); assert.deepEqual(await hay(), ['a', 'b', 'c']);
  assert.equal((await db.query(`select has_function_privilege('voto_servidor','voto.guardar_actas(timestamptz)','execute') x`)).rows[0].x, false, 'el servidor no la usa');
  assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace='voto'::regnamespace and (proconfig is null or has_function_privilege('anon',p.oid,'execute'))`)).rows, []);
});
