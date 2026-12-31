// El QR sin email y el email que se confirma al votar: que la entrada no se pierda y que nadie vote dos veces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { llavesNuevas } from '../nucleo.mjs'; import { inventado } from '../correo.mjs'; import { atar, base } from './motor.mjs';
const H = s => new Date(`2027-03-${s}:00-05:00`);
async function mundo(x = {}) {
  let t = H('10T18:00'); const m = atar(await base({ llaves: llavesNuevas(), ahora: () => t, ...x }), 'p'); m.hora = s => { t = H(s); };
  await m.q(`insert into voto.festival(id,nombre,tz,m,minimo,prueba) values('p','P','America/Bogota',10,1,true)`); await m.q(`insert into voto.obra(id,titulo,direccion,festival) values('A','A','a','p'),('B','B','b','p'),('C','C','c','p')`);
  // f1 y f3 = obra A; f2 = obra B; «con» va con f1.
  for (const [i, o, h, con] of [['f1', 'A', '10T19:00'], ['con', 'C', '10T19:00', 'f1'], ['f2', 'B', '10T19:00'], ['f3', 'A', '10T21:30']]) await m.q('insert into voto.funcion(id,obra,sala,inicio,duracion,con) values($1,$2,$3,$4,90,$5)', [i, o, 'S', H(h), con ?? null]);
  m.v = await m.invitar('Ana', ['f1', 'f2', 'f3']);
  m.persona = async () => { const { sesion } = await m.nuevo('181.1.1.1'), pase = await m.deSesion(sesion); return { sesion, pase, qr: await m.qrDe(pase) }; };
  m.codigo = async c => { await m.q('delete from voto.codigo'); assert.ok((await m.pedirCodigo(c, '181.1.1.1')).ok); return (await m.q(`select texto from voto.mensaje where tipo='codigo' order by id desc limit 1`))[0].texto.match(/\d{6}/)[0]; };
  m.confirma = async (p, c) => { const r = await m.entrar(c, await m.codigo(c), p.sesion); if (r.sesion) p.sesion = r.sesion; return r; };
  m.lee = async (qr, f, h) => (await m.subir(m.v.token, [{ qr, funcion: f, hora: +H(h) }])).resultados[0].estado;
  m.vota = (p, f, n) => m.votar(m.boleta(p.pase, f, true), n, p.sesion);
  m.votos = async () => (await m.q('select obra,funcion,puntaje from voto.voto order by obra,pase'));
  return m;
}
// Lo que cuenta es el acta: cuántos votos y qué promedio.
const enActa = async (m, obra) => { m.hora('20T10:00'); const o = (await m.acta('p')).obras.find(x => x.id === obra); return [o.votos, +o.promedio]; };
test('sin escribir nada hay QR y entrada; el voto espera al email y después cuenta, con el mismo QR', async () => {
  const m = await mundo(), p = await m.persona(); m.hora('10T19:01'); assert.equal(await m.lee(p.qr, 'f1', '10T19:00'), 'ok'); m.hora('10T20:25');
  assert.equal((await m.verPase(p.pase)).correo, ''); assert.deepEqual(await m.vota(p, 'f1', 5), { error: 'confirmar' }); assert.equal((await m.votos()).length, 0);
  assert.deepEqual(await m.votar(m.boleta(p.pase, 'f1'), 5), { error: 'confirmar' }, 'tampoco con un enlace abierto');
  assert.equal((await m.entrar('a@x.co', '000000', p.sesion)).error, 'codigo'); const vieja = p.sesion; await m.confirma(p, 'a@x.co'); assert.notEqual(p.sesion, vieja); assert.equal(await m.deSesion(vieja), null, 'la sesión de antes, copiada por alguien, no abre la cuenta');
  assert.equal(await m.deSesion(p.sesion), p.pase); assert.equal(await m.qrDe(p.pase), p.qr); assert.ok((await m.vota(p, 'f1', 5)).ok); assert.equal((await m.verPase(p.pase)).correo, 'a@x.co');
});
test('trampa: tres QR y un solo email son un solo voto y una sola entrada', async () => {
  const m = await mundo(), ps = [await m.persona(), await m.persona(), await m.persona()]; m.hora('10T19:01'); for (const p of ps) assert.equal(await m.lee(p.qr, 'f1', '10T19:00'), 'ok'); m.hora('10T20:25');
  for (const [i, p] of ps.entries()) { await m.confirma(p, ['a@x.co', 'A+otro@x.co', ' a@x.co'][i]); assert.ok((await m.vota(p, 'f1', i + 3)).ok); assert.ok((await m.vota(p, 'con', 2)).ok); }
  assert.deepEqual(await m.votos(), [{ obra: 'A', funcion: 'f1', puntaje: 5 }, { obra: 'C', funcion: 'con', puntaje: 2 }]);
  assert.deepEqual(await m.q('select funcion,count(*)::int n from voto.escaneo group by 1 order by 1'), [{ funcion: 'con', n: 1 }, { funcion: 'f1', n: 1 }]);
  assert.equal(await m.lee(ps[2].qr, 'f1', '10T19:05'), 'repetido', 'cualquiera de sus QR es la misma persona');
});
test('otro teléfono: las entradas se juntan, el QR de antes sigue sirviendo y lo que se escaneó sin señal llega', async () => {
  const m = await mundo(), a = await m.persona(); await m.confirma(a, 'a@x.co'); m.hora('10T18:30'); const b = await m.persona(); m.hora('10T19:01'); await m.lee(a.qr, 'f1', '10T19:00'); await m.lee(b.qr, 'f2', '10T19:00');
  m.hora('10T20:25'); const vieja = m.boleta(b.pase, 'f2', true); await m.confirma(b, 'a@x.co');
  assert.equal(await m.deSesion(b.sesion), a.pase); assert.ok((await m.votar(vieja, 4, b.sesion)).ok, 'el enlace abierto antes de juntarse sigue siendo suyo');
  assert.deepEqual((await m.verPase(a.pase)).funciones.map(f => f.id).sort(), ['con', 'f1', 'f2']); m.hora('10T21:35'); assert.equal(await m.lee(b.qr, 'f3', '10T21:30'), 'ok'); assert.equal((await m.q('select 1 from voto.escaneo where pase=$1', [b.pase])).length, 0);
  await m.confirma(b, 'a@x.co'); assert.equal(await m.deSesion(b.sesion), a.pase, 'repetir no rompe nada');
});
test('el mismo email no vota dos veces una obra vista en dos funciones con dos QR', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); m.hora('10T19:01'); await m.lee(a.qr, 'f1', '10T19:00'); m.hora('10T21:31'); await m.lee(b.qr, 'f3', '10T21:30'); m.hora('10T22:55');
  await m.confirma(a, 'a@x.co'); assert.ok((await m.vota(a, 'f1', 5)).ok); await m.confirma(b, 'a@x.co'); assert.deepEqual(await m.vota(b, 'f3', 1), { error: 'ya_voto_obra' }); assert.equal((await m.votos()).length, 1);
});
test('juntar después de una corrección, y deshacerla: la entrada vuelve a la persona', async () => {
  for (const los of [['b'], ['a', 'b']]) {
    const m = await mundo(), a = await m.persona(), b = await m.persona(), p = { a, b }; await m.confirma(a, 'a@x.co'); m.hora('10T19:05'); for (const x of los) await m.lee(p[x].qr, 'f2', '10T19:00');
    assert.ok((await m.reasignar(m.v.id, 'f2', 'f1')).ok); await m.confirma(b, 'a@x.co'); const [{ id }] = await m.q('select id::int from voto.correccion'); assert.ok((await m.deshacer(id)).ok);
    assert.deepEqual(await m.q('select pase,funcion from voto.escaneo'), [{ pase: a.pase, funcion: 'f2' }]);
  }
});
test('con el acta guardada, juntar no la cambia', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); m.hora('10T19:01'); await m.lee(a.qr, 'f1', '10T19:00'); await m.lee(b.qr, 'f1', '10T19:00'); m.hora('10T20:25'); await m.confirma(a, 'a@x.co'); await m.vota(a, 'f1', 5);
  m.hora('20T10:00'); assert.ok((await m.acta('p')).listo); await m.confirma(b, 'a@x.co'); assert.equal((await m.q(`select voto.acta_intacta('p') si`))[0].si, true);
});
test('eliminar los datos apaga también los QR que se habían juntado', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); await m.confirma(a, 'a@x.co'); await m.confirma(b, 'a@x.co'); assert.ok((await m.olvidar(b.sesion)).ok); m.hora('10T19:01');
  assert.equal(await m.lee(b.qr, 'f1', '10T19:00'), 'no'); assert.equal(await m.deSesion(a.sesion), null);
});
test('una sesión con email no cambia de dueño con otro código', async () => {
  const m = await mundo(), a = await m.persona(); await m.confirma(a, 'a@x.co'); await m.confirma(a, 'b@x.co'); assert.notEqual(await m.deSesion(a.sesion), a.pase); assert.equal((await m.verPase(a.pase)).correo, 'a@x.co');
});
test('el QR sacado con la función empezada no sirve, y pasado el tope de una red se pide el email', async () => {
  const m = await mundo({ limites: { qrRed: 2, qrRedDia: 3, qrDia: 5 } }); m.hora('10T19:30'); const p = await m.persona(); assert.equal(await m.lee(p.qr, 'f1', '10T19:10'), 'no');
  await m.nuevo('181.1.1.1'); assert.deepEqual(await m.nuevo('181.1.1.1'), { error: 'limite' }); assert.ok((await m.nuevo('181.1.1.2')).sesion); m.hora('10T20:30'); assert.ok((await m.nuevo('181.1.1.1')).sesion); assert.deepEqual(await m.nuevo('181.1.1.1'), { error: 'limite' }, 'una red no gasta el día de las demás'); assert.ok((await m.nuevo('9.9.9.9')).sesion); assert.deepEqual(await m.nuevo('8.8.8.8'), { error: 'limite' }, 'el tope del día es de todas');
});
test('al año se borra solo el QR que nadie usó', async () => {
  const m = await mundo(), solo = await m.persona(), entro = await m.persona(), con = await m.persona(), junto = await m.persona(); await m.confirma(con, 'a@x.co'); await m.confirma(junto, 'a@x.co'); m.hora('10T19:01'); await m.lee(entro.qr, 'f1', '10T19:00');
  await m.q('select voto.limpiar($1)', [new Date('2028-03-09')]); assert.equal((await m.q('select 1 from voto.pase')).length, 4);
  await m.q('select voto.limpiar($1)', [new Date('2028-03-12')]); assert.deepEqual((await m.q('select id from voto.pase')).map(x => x.id).sort(), [entro.pase, con.pase, junto.pase].sort()); assert.equal(await m.deSesion(solo.sesion), null);
});
test('el QR se junta justo mientras lo escanean: la entrada queda en el email', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); await m.confirma(a, 'a@x.co'); await m.confirma(b, 'a@x.co'); m.hora('10T19:01');
  // La puerta ya había leído el QR como de «b»; la base lo registra después de juntarlo.
  await m.q('select voto.escanear($1,$2,$3,$4,$4)', [m.v.id, 'f1', b.pase, H('10T19:00')]); assert.deepEqual(await m.q(`select pase from voto.escaneo where funcion='f1'`), [{ pase: a.pase }]);
});
test('trampa: votar, eliminar los datos y volver con otro QR es un solo voto; la marca se borra con el acta', async () => {
  const m = await mundo(), ps = [await m.persona(), await m.persona(), await m.persona()]; m.hora('10T19:01'); for (const p of ps) await m.lee(p.qr, 'f1', '10T19:00'); m.hora('10T20:25');
  for (const [i, p] of ps.entries()) { await m.confirma(p, 'a@x.co'); const r = await m.vota(p, 'f1', 5); i ? assert.deepEqual(r, { error: 'ya_voto_obra' }) : assert.ok(r.ok); assert.ok((await m.olvidar(p.sesion)).ok); }
  assert.equal((await m.votos()).length, 1); assert.ok(!JSON.stringify(await m.q('select * from voto.borrado')).includes('a@x')); await m.q('select voto.limpiar($1)', [H('10T21:00')]); assert.ok((await m.q('select 1 from voto.borrado')).length);
  m.hora('20T10:00'); const x = await m.acta('p'); assert.equal(x.obras.find(o => o.id === 'A').votos, 1); await m.q('select voto.limpiar($1)', [H('20T10:00')]); assert.ok((await m.q('select 1 from voto.borrado')).length, 'si el acta se reabre, sigue contando uno'); await m.q('select voto.limpiar($1)', [new Date(+H('20T10:00') + 40 * 864e5)]); assert.equal((await m.q('select 1 from voto.borrado')).length, 0);
});
test('una entrada propia con el otro QR sigue aunque se deshaga la corrección', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(), otro = await m.invitar('Beto', ['f1']); await m.confirma(a, 'a@x.co'); m.hora('10T19:05'); await m.lee(a.qr, 'f2', '10T19:00'); assert.ok((await m.reasignar(m.v.id, 'f2', 'f1')).ok);
  await m.subir(otro.token, [{ qr: b.qr, funcion: 'f1', hora: +H('10T19:04') }]); await m.confirma(b, 'a@x.co'); m.hora('10T20:25'); assert.ok((await m.vota(a, 'f1', 5)).ok); const [{ id }] = await m.q('select id::int from voto.correccion'); assert.ok((await m.deshacer(id)).ok);
  assert.deepEqual((await m.verPase(a.pase)).funciones.map(f => f.id).sort(), ['con', 'f1', 'f2']); assert.equal((await m.votos()).length, 1);
});
test('la silla que se libera al juntar es de quien esperaba', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(), c = await m.persona(); await m.q('select voto.poner_sillas($1,$2,2,$3)', ['p', 'S', H('10T18:10')]); m.hora('10T19:01');
  assert.equal(await m.lee(a.qr, 'f1', '10T19:00'), 'ok'); assert.equal(await m.lee(b.qr, 'f1', '10T19:00'), 'ok'); assert.equal(await m.lee(c.qr, 'f1', '10T19:01'), 'revisar'); await m.confirma(a, 'a@x.co'); await m.confirma(b, 'a@x.co');
  assert.deepEqual((await m.q(`select pase,estado from voto.escaneo where funcion='f1' order by estado`)).map(x => x.estado), ['ok', 'ok']);
});
test('el mismo email desde varios teléfonos a la vez, con y sin QR: nadie falla y es una sola persona', async () => {
  const m = await mundo(); for (let i = 0; i < (process.env.MOTOR === 'postgres' ? 25 : 3); i++) { const c = `a${i}@x.co`, p = await m.persona(), q = await m.persona(), k = await m.codigo(c);
    const r = await Promise.all([m.entrar(c, k, p.sesion), m.entrar(c, k), m.entrar(c, k, q.sesion)]), de = await Promise.all(r.map(x => m.deSesion(x.sesion))); assert.ok(de[0]); assert.equal(new Set(de).size, 1); }
});
test('dos QR en la misma función: una entrada buena vale siempre, y sin buena manda el rechazo; en cualquier orden', async () => {
  for (const [hora, queda] of [['10T19:05', 'ok'], ['10T19:41', 'no']]) for (const primero of ['a', 'b']) {
    const m = await mundo(), a = await m.persona(), b = await m.persona(), p = { a, b }; m.hora('10T19:45'); assert.equal(await m.lee(a.qr, 'f1', '10T19:40'), 'revisar'); await m.lee(b.qr, 'f1', hora); assert.ok((await m.resolver(a.pase, 'f1', false)).ok);
    m.hora('10T20:25'); await m.confirma(p[primero], 'a@x.co'); if (queda === 'ok' && primero === 'b') assert.ok((await m.vota(b, 'f1', 4)).ok); await m.confirma(p[primero === 'a' ? 'b' : 'a'], 'a@x.co');
    assert.deepEqual((await m.q(`select estado from voto.escaneo where funcion in('f1','con')`)).map(x => x.estado), [queda, queda], `${hora} ${primero}`);
  }
});
test('trampa: votar y eliminar los datos a la vez no deja un segundo voto', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); m.hora('10T19:01'); for (const p of [a, b]) await m.lee(p.qr, 'f1', '10T19:00'); m.hora('10T20:25'); await m.confirma(a, 'a@x.co');
  await m.q('select voto.olvidar($1,$2)', [a.pase, 'h']); assert.deepEqual((await m.q(`select voto.votar($1,'f1',5,$2) r`, [a.pase, H('10T20:25')]))[0].r, { error: 'enlace' });
  for (let i = 0; i < (process.env.MOTOR === 'postgres' ? 20 : 2); i++) { const c = `z${i}@x.co`, x = await m.persona(), y = await m.persona(); await m.q(`update voto.pase set creado=$1 where id=any($2)`, [H('10T18:00'), [x.pase, y.pase]]); await m.lee(x.qr, 'f1', '10T19:00'); await m.lee(y.qr, 'f1', '10T19:00');
    await m.confirma(x, c); await Promise.all([m.vota(x, 'f1', 5), m.olvidar(x.sesion)]); await m.confirma(y, c); await m.vota(y, 'f1', 5); assert.equal((await m.q('select 1 from voto.voto where pase=any($1)', [[x.pase, y.pase]])).length, 1); }
});
test('se pierde la respuesta al confirmar: el teléfono entra con la sesión que había propuesto', async () => {
  const m = await mundo(), a = await m.persona(), nueva = 'n'.repeat(32); await m.entrar('a@x.co', await m.codigo('a@x.co'), a.sesion, nueva); assert.equal(await m.deSesion(a.sesion), null); assert.equal(await m.deSesion(nueva), a.pase);
  const b = await m.persona(), r = await m.entrar('b@x.co', await m.codigo('b@x.co'), b.sesion, 'corta'); assert.equal(r.sesion.length, 32);
});
test('eliminó sus datos con una entrada que después se rechazó: con otra buena vota', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(); m.hora('10T19:45'); assert.equal(await m.lee(a.qr, 'f1', '10T19:40'), 'revisar'); m.hora('10T20:25'); await m.confirma(a, 'a@x.co'); assert.ok((await m.vota(a, 'f1', 1)).ok); await m.olvidar(a.sesion);
  assert.ok((await m.resolver(a.pase, 'f1', false)).ok); m.hora('10T21:31'); await m.lee(b.qr, 'f3', '10T21:30'); m.hora('10T22:55'); await m.confirma(b, 'a@x.co'); assert.ok((await m.vota(b, 'f3', 5)).ok);
});
test('un voto anulado de quien eliminó sus datos no vuelve si ya votó esa obra con otro QR', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(), otro = await m.invitar('Beto', ['f2']); await m.confirma(a, 'a@x.co'); m.hora('10T19:05'); await m.lee(a.qr, 'f2', '10T19:00'); await m.subir(otro.token, [{ qr: b.qr, funcion: 'f2', hora: +H('10T19:00') }]);
  m.hora('10T20:25'); assert.ok((await m.vota(a, 'f2', 5)).ok); assert.ok((await m.reasignar(m.v.id, 'f2', 'f1')).ok); await m.olvidar(a.sesion); await m.confirma(b, 'a@x.co'); assert.ok((await m.vota(b, 'f2', 3)).ok);
  const [{ id }] = await m.q('select id::int from voto.correccion'); assert.ok((await m.deshacer(id)).ok); assert.deepEqual(await enActa(m, 'B'), [1, 3]);
});
test('eliminó sus datos y votó otra vez: ni corregir de vuelta ni deshacer deja dos votos, tampoco en un programa', async () => {
  let m = await mundo(), a = await m.persona(), b = await m.persona(), otro = await m.invitar('Beto', ['f2']); await m.confirma(a, 'a@x.co'); m.hora('10T19:05'); await m.lee(a.qr, 'f2', '10T19:00'); await m.subir(otro.token, [{ qr: b.qr, funcion: 'f2', hora: +H('10T19:00') }]);
  m.hora('10T20:25'); assert.ok((await m.vota(a, 'f2', 5)).ok); assert.ok((await m.reasignar(m.v.id, 'f2', 'f1')).ok); await m.olvidar(a.sesion); await m.confirma(b, 'a@x.co'); assert.ok((await m.vota(b, 'f2', 3)).ok);
  assert.ok((await m.reasignar(m.v.id, 'f1', 'f2')).ok); assert.deepEqual(await enActa(m, 'B'), [1, 3]);
  m = await mundo(); a = await m.persona(); b = await m.persona(); otro = await m.invitar('Beto', ['f1']); await m.confirma(a, 'a@x.co'); m.hora('10T19:05'); await m.lee(a.qr, 'f1', '10T19:00'); await m.subir(otro.token, [{ qr: b.qr, funcion: 'f1', hora: +H('10T19:00') }]);
  m.hora('10T20:25'); assert.ok((await m.vota(a, 'con', 5)).ok); assert.ok((await m.reasignar(m.v.id, 'f1', 'f2')).ok); await m.olvidar(a.sesion); await m.confirma(b, 'a@x.co'); assert.ok((await m.vota(b, 'con', 3)).ok);
  const [{ id }] = await m.q('select id::int from voto.correccion'); assert.ok((await m.deshacer(id)).ok); const [{ obra }] = await m.q(`select obra from voto.funcion where id='con'`); assert.deepEqual(await enActa(m, obra), [1, 3]);
});
test('eliminó sus datos y votó otra vez: ni aceptar una entrada vieja ni juntar dos fichas suma dos; y si el nuevo se cae, cuenta el viejo', async () => {
  let m = await mundo(), a = await m.persona(), b = await m.persona(); await m.confirma(a, 'a@x.co'); m.hora('10T19:45'); assert.equal(await m.lee(a.qr, 'f1', '10T19:40'), 'revisar'); m.hora('10T20:25'); assert.ok((await m.vota(a, 'f1', 3)).ok);
  m.hora('10T21:31'); await m.lee(b.qr, 'f3', '10T21:30'); await m.q(`insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado,motivo) values($1,'f3',$2,$3,$3,'revisar','fuera de horario')`, [a.pase, m.v.id, H('10T21:31')]);
  await m.olvidar(a.sesion); assert.ok((await m.resolver(a.pase, 'f1', false)).ok); m.hora('10T22:55'); await m.confirma(b, 'a@x.co'); assert.ok((await m.vota(b, 'f3', 5)).ok); assert.ok((await m.resolver(a.pase, 'f3', true)).ok); assert.deepEqual(await enActa(m, 'A'), [1, 5]);
  for (const cae of [false, true]) {
    m = await mundo(); a = await m.persona(); b = await m.persona(); await m.confirma(a, 'a@x.co'); m.hora('10T19:01'); await m.lee(a.qr, 'f1', '10T19:00'); await m.lee(b.qr, 'f1', '10T19:00'); m.hora('10T20:25'); assert.ok((await m.vota(a, 'f1', 2)).ok); await m.olvidar(a.sesion); await m.confirma(b, 'a@x.co');
    await m.q(`insert into voto.voto values($1,'A','f1',4,$2)`, [b.pase, H('10T20:26')]); if (cae) await m.q(`update voto.escaneo set estado='no' where pase=$1`, [b.pase]); assert.deepEqual(await enActa(m, 'A'), cae ? [1, 2] : [1, 4]);
  }
});
test('trampa: un QR confirmado con un email inventado, de ensayo, no entra ni vota en un festival de verdad', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(), c = await m.persona(); await m.confirma(a, 'a@ejemplo.test'); await m.q(`update voto.festival set prueba=false`); m.hora('10T19:01');
  assert.equal(await m.lee(a.qr, 'f1', '10T19:00'), 'no'); for (const p of [b, c]) assert.equal(await m.lee(p.qr, 'f1', '10T19:00'), 'ok'); m.hora('10T20:25'); await m.confirma(b, 'b@example.com'); await m.confirma(c, 'c@x.co');
  assert.deepEqual(await m.vota(b, 'f1', 5), { error: 'sin_entrada' }); assert.deepEqual(await m.vota(a, 'f1', 5), { error: 'sin_entrada' }); assert.ok((await m.vota(c, 'f1', 4)).ok); assert.deepEqual(await enActa(m, 'A'), [1, 4]);
});
test('la base y el programa reconocen los mismos emails inventados', async () => {
  const m = await mundo(); for (const c of ['a@ejemplo.test', 'a@x.example', 'a@example.com', 'a@z.example.org', 'a@test', 'A@X.TEST', 'a@gmail.com', 'a@test.co', 'a@miexample.com', 'test@x.co', '', '-']) assert.equal((await m.q('select voto.inventado($1) x', [c]))[0].x, inventado(c), c);
});
test('quien coordina ve cuántas entradas son de alguien que confirmó su email; las sillas cuentan a todos', async () => {
  const m = await mundo(), a = await m.persona(), b = await m.persona(), c = await m.persona(); m.hora('10T19:01'); for (const p of [a, b, c]) await m.lee(p.qr, 'f1', '10T19:00'); const ver = async () => { const f = (await m.coordinador()).funciones.find(x => x.id === 'f1'); return [f.escaneos, f.confirmados]; };
  assert.deepEqual(await ver(), [3, 0]); await m.confirma(a, 'a@x.co'); await m.confirma(b, 'b@ejemplo.test'); assert.deepEqual(await ver(), [3, 1], 'un email inventado no es una persona');
});
