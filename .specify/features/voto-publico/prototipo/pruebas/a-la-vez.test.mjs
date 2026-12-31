// Varias conexiones a la vez contra un Postgres real: lo que PGlite (una sola conexión) no puede probar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { crear, llavesNuevas } from '../nucleo.mjs'; import { conexion } from '../db-postgres.mjs'; import { atar, prender } from './motor.mjs';

const H = s => new Date(`2027-03-${s}:00-05:00`), N = 60; let pg;
before(async () => { pg = await prender(); }); after(() => pg.apagar(), { timeout: 60000 });

// Cuatro servidores distintos sobre la misma base, tres conexiones cada uno: 12 de las 15 que el rol permite. Se cierran antes de la siguiente.
let abiertas = [];
async function mundo(x = {}) {
  await Promise.all(abiertas.map(x => x.end({ timeout: 2 }))); abiertas = [];
  let t = H('10T18:00'); const b = await pg.nueva(), llaves = llavesNuevas();
  const s = await Promise.all([0, 1, 2, 3].map(() => { const c = pg.como(b, 'voto_servidor', { max: 3 }); abiertas.push(c); return crear({ db: conexion(c), llaves, ahora: () => t, ...x }).then(x => atar(x, 'p')); })), m = s[0];
  await m.q(`insert into voto.festival values('p','P','America/Bogota',10,5,null,true)`); await m.q(`insert into voto.obra values('A','Obra A','a','p'),('B','Obra B','b','p')`);
  for (const [f, o] of [['f1', 'A'], ['f2', 'B']]) await m.q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$2,$3,$4,90)', [f, o, 'S', H('10T19:00')]);
  await m.q(`insert into voto.pase select 'p'||i,'p'||i||'@x.co','p'||i||'@x.co',$1 from generate_series(1,${N}) i`, [t]);
  const v = await m.invitar('Ana', ['f1', 'f2']), w = await m.invitar('Beto', ['f1', 'f2']), pases = Array.from({ length: N }, (_, i) => `p${i + 1}`);
  const lote = async (f, ps = pases) => Promise.all(ps.map(async p => ({ qr: await m.qrDe(p), funcion: f, hora: +H('10T18:55') })));
  return { b, s, m, v, w, pases, lote, hora: x => { t = H(x); } };
}
const cuenta = async (m, sql) => (await m.uno(`select count(*)::int n from ${sql}`)).n;

test('dos puertas suben los mismos pases en orden contrario: nadie se traba y cada pase cuenta una vez', async () => {
  const { s, m, v, w, lote, hora } = await mundo(); hora('10T18:56'); const ida = await lote('f1'), vuelta = [...ida].reverse();
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => s[i % 4].subir((i % 2 ? w : v).token, i % 2 ? vuelta : ida)));
  const e = r.flatMap(x => x.resultados.map(y => y.estado)); assert.equal(e.filter(x => x === 'ok').length, N); assert.equal(e.filter(x => x === 'repetido').length, N * 11);
  assert.equal(await cuenta(m, `voto.escaneo where estado='ok'`), N);
});
test('dos puertas de una sala con sillas suben a la vez personas distintas: no se pasa ni una', async () => {
  const { b, s, m, v, w, pases, lote, hora } = await mundo(); hora('10T18:56'); await m.q(`insert into voto.sala values('p','S',10)`); const par = await lote('f1', pases.filter((_, i) => i % 2)), impar = await lote('f1', pases.filter((_, i) => !(i % 2)));
  // Se frena a cada una en su última persona: sin la fila por sala, ninguna vería las sillas que ya ocupó la otra.
  const jefe = pg.como(b, 'postgres', { max: 2 }); abiertas.push(jefe); let r;
  await jefe.begin(async x => { await x.unsafe(`select 1 from voto.pase where id in('p8','p9') for update`); r = Promise.all([s[0].subir(v.token, par), s[1].subir(w.token, impar)]); r.catch(() => {});
    for (let i = 0, n = 0; n < 2; i++) { assert.ok(i < 200, 'las dos puertas tienen que quedar esperando'); await new Promise(z => setTimeout(z, 20)); n = (await jefe.unsafe(`select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'`))[0].n; } });
  await r; assert.equal(await cuenta(m, `voto.escaneo where estado='ok'`), 10); assert.equal(await cuenta(m, `voto.escaneo where motivo='sala llena'`), N - 10);
});
test('dos lotes cruzados, frenados a propósito en el mismo pase del medio, terminan los dos', async () => {
  const { b, s, m, v, w, lote, hora } = await mundo(); hora('10T18:56'); const ida = await lote('f1'), jefe = pg.como(b, 'postgres', { max: 2 }); abiertas.push(jefe); let r;
  await jefe.begin(async x => { await x.unsafe(`select 1 from voto.pase where id='p30' for update`); r = Promise.all([s[0].subir(v.token, ida), s[1].subir(w.token, [...ida].reverse())]); r.catch(() => {});
    for (let i = 0, n = 0; n < 2; i++) { assert.ok(i < 200, 'los dos lotes tienen que quedar esperando'); await new Promise(z => setTimeout(z, 20)); n = (await jefe.unsafe(`select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'`))[0].n; } });
  await r; assert.equal(await cuenta(m, `voto.escaneo where estado='ok'`), N);
});
test('la misma persona guarda muchas veces a la vez: queda un solo voto', async () => {
  const { s, m, v, lote, hora } = await mundo(); hora('10T18:56'); await m.subir(v.token, await lote('f1')); hora('10T21:30');
  const r = await Promise.all(Array.from({ length: 40 }, (_, i) => s[i % 4].votar(m.boleta('p1', 'f1'), 1 + i % 5)));
  assert.ok(r.every(x => x.ok && !x.pendiente)); assert.equal(await cuenta(m, 'voto.voto'), 1);
});
test('corregir y deshacer mientras entran escaneos y votos: no se pierde ni se duplica nada', async () => {
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    const { s, m, v, w, pases, lote, hora } = await mundo(); hora('10T18:56'); const primera = pases.slice(0, N / 2), resto = pases.slice(N / 2);
    await m.subir(v.token, await lote('f1', primera)); hora('10T21:30');
    const tarde = await lote('f1', resto);
    const [c, , ...votos] = await Promise.all([s[1].reasignar(v.id, 'f1', 'f2', null, null), s[2].subir(w.token, tarde), ...primera.map((p, i) => s[i % 4].votar(m.boleta(p, 'f1'), 4))]);
    assert.ok(c.ok, JSON.stringify(c)); assert.equal(c.escaneos, N / 2);
    assert.ok(votos.every(x => x.ok || x.error), 'todo voto recibe respuesta');
    assert.equal(await cuenta(m, 'voto.escaneo'), N); assert.equal(await cuenta(m, `voto.escaneo where funcion='f2'`), N / 2); assert.equal(await cuenta(m, `voto.escaneo where funcion='f1' and voluntario='${w.id}'`), N / 2);
    const { correccion } = await m.coordinador(), d = await Promise.all(s.map(x => x.deshacer(correccion.id)));
    assert.equal(d.filter(x => x.ok).length, 1, 'deshacer cuatro veces a la vez deshace una'); assert.equal(await cuenta(m, `voto.escaneo where funcion='f1'`), N);
    assert.equal(await cuenta(m, '(select pase,obra from voto.voto group by 1,2 having count(*)>1) x'), 0);
    const buenos = votos.filter(x => x.ok).length; assert.equal(await cuenta(m, 'voto.voto'), buenos, 'queda cada voto aceptado, y solo esos');
  }
});
test('veinte intentos de código a la vez gastan cinco, y un código usado a la vez deja un solo pase', async () => {
  const { s, m, hora } = await mundo(), codigo = async c => (await m.uno('select texto from voto.mensaje where correo=$1 order by id desc limit 1', [c])).texto.match(/\d{6}/)[0];
  await m.pedirCodigo('a@x.co'); const c = await codigo('a@x.co'), malo = c === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 20 }, (_, i) => s[i % 4].entrar('a@x.co', malo))); assert.equal((await m.uno('select intentos from voto.codigo')).intentos, 5); assert.equal((await m.entrar('a@x.co', c)).error, 'intentos');
  hora('10T18:05'); await m.pedirCodigo('a@x.co'); const d = await codigo('a@x.co'), r = await Promise.all(s.map(x => x.entrar('a@x.co', d)));
  assert.ok(r.filter(x => x.sesion).length >= 1); hora('10T18:08'); assert.equal((await m.entrar('a@x.co', d)).error, 'codigo', 'a los dos minutos de usado deja de servir'); assert.equal(await cuenta(m, `voto.pase where correo_norm='a@x.co'`), 1);
});
test('pedidos de código a la vez: ninguno pasa la espera ni los topes', async () => {
  const { s, m } = await mundo({ limites: { red: 10, dia: 25 } }), ok = r => r.filter(x => x.ok).length;
  assert.equal(ok(await Promise.all(Array.from({ length: 20 }, (_, i) => s[i % 4].pedirCodigo('a@x.co', '9.9.9.9')))), 1);
  assert.equal(ok(await Promise.all(Array.from({ length: 40 }, (_, i) => s[i % 4].pedirCodigo(`b${i}@x.co`, '1.1.1.1')))), 10);
  assert.equal(ok(await Promise.all(Array.from({ length: 40 }, (_, i) => s[i % 4].pedirCodigo(`c${i}@x.co`, `2.2.2.${i}`)))), 12, 'los últimos dos del día son para quien ya tiene su QR');
  assert.equal(await cuenta(m, 'voto.mensaje'), 23); assert.equal(await cuenta(m, 'voto.pedido'), 23);
});
test('una corrección que entra justo al cerrar corre el cierre, y el acta la espera', async () => {
  const { b, m, v, pases, lote, hora } = await mundo(); hora('10T18:56'); await m.subir(v.token, await lote('f1')); hora('10T21:30'); await m.votar(m.boleta(pases[0], 'f1'), 4);
  const jefe = pg.como(b, 'postgres', { max: 2 }); abiertas.push(jefe); const cierre = (await m.uno(`select voto.cierre_general('p') c`)).c; let r;
  await jefe.begin(async x => { await x.unsafe(`select pg_advisory_xact_lock(hashtext('voto'))`); r = jefe.unsafe('select voto.guardar_actas($1) n', [cierre]).then(x => x[0].n); r.catch(() => {});
    for (let i = 0, n = 0; n < 1; i++) { assert.ok(i < 200, 'la tarea tiene que quedar esperando'); await new Promise(z => setTimeout(z, 20)); n = (await m.uno(`select count(*)::int n from pg_locks where locktype='advisory' and not granted and database=(select oid from pg_database where datname=current_database())`)).n; }
    await x.unsafe(`update voto.escaneo set reabre_hasta=$1 where pase='p1'`, [new Date(+new Date(cierre) + 864e5)]); });
  assert.equal(await r, 0); assert.equal(await cuenta(m, 'voto.acta_cerrada'), 0, 'no se guarda antes de tiempo');
});
test('dos tareas de avisos a la vez no mandan dos veces el mismo', async () => {
  const { s, m, v, lote, hora } = await mundo({ recordatorios: true }); hora('10T18:56'); await m.subir(v.token, await lote('f1')); hora('11T09:00');
  const r = await Promise.all(s.map(x => x.avisar())), van = Math.min(N, 40); assert.equal(r.reduce((a, b) => a + b, 0), van); assert.equal(await cuenta(m, `voto.mensaje where tipo='recordatorio'`), van);
});
