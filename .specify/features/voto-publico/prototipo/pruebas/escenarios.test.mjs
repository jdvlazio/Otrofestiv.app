// Lo que pasa de verdad en un festival y antes nadie había previsto. Cada prueba lleva el número de su punto.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { llavesNuevas } from '../nucleo.mjs'; import { atar, base } from './motor.mjs'; import { parecido } from '../web/dominio/correo.js';

const H = s => new Date(`2027-03-${s}:00-05:00`);
async function mundo(x = {}) {
  let t = H('10T12:00'); const m = atar(await base({ llaves: llavesNuevas(), ahora: () => t, ...x }), 'p'); m.hora = s => { t = H(s); };
  await m.q(`insert into voto.festival values('p','P','America/Bogota',10,5,null,true)`); await m.q(`insert into voto.obra values('A','Obra A','a','p'),('B','Obra B','b','p')`);
  for (const [i, o, h] of [['f1', 'A', '10T19:00'], ['f2', 'B', '10T21:30']]) await m.q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$2,$3,$4,90)', [i, o, 'S', H(h)]);
  m.ana = await m.invitar('Ana', ['f1', 'f2']);
  m.pase = async (id, creado = '10T10:00') => { await m.q('insert into voto.pase(id,correo,correo_norm,creado) values($1,$2,$2,$3)', [id, `${id}@x.co`, H(creado)]); return id; };
  m.lee = async (p, f, h, mas = {}, token = m.ana.token) => { const r = await m.subir(token, [{ qr: await m.qrDe(p), funcion: f, hora: +H(h), ...mas }]); return r.resultados?.[0] ?? r; };
  m.codigo = async c => (await m.uno('select texto from voto.mensaje where correo=$1 order by id desc limit 1', [c])).texto.match(/\d{6}/)[0];
  m.estado = async (p, f) => m.uno('select estado,motivo from voto.escaneo where pase=$1 and funcion=$2', [p, f]);
  return m;
}
const cuenta = async (m, de) => (await m.uno(`select count(*)::int n from ${de}`)).n;

test('1: la función empieza tarde y se sigue escaneando hasta una hora después', async () => {
  const m = await mundo(); m.hora('10T19:40'); await m.pase('a'); await m.pase('fila', '10T19:35'); await m.pase('b'); await m.pase('c');
  assert.equal((await m.lee('b', 'f1', '10T19:38')).motivo, 'fuera de horario', 'sin avisar que empezó tarde, queda por revisar');
  assert.deepEqual(await m.lee('a', 'f1', '10T19:38', { demora: true }), { estado: 'ok', motivo: 'empezó tarde' });
  assert.equal((await m.lee('fila', 'f1', '10T19:39', { demora: true })).estado, 'ok', 'quien sacó su QR en la fila también entra');
  m.hora('10T20:05'); assert.equal((await m.lee('c', 'f1', '10T20:03', { demora: true })).estado, 'revisar', 'pasada la hora, lo mira la coordinación');
  await m.pase('d', '10T20:02'); assert.equal((await m.lee('d', 'f1', '10T20:03', { demora: true })).estado, 'no');
});
test('2: lo que sube tarde todavía puede votar, y el panel sabe qué teléfono tiene entradas sin subir', async () => {
  const m = await mundo(); await m.pase('a'); await m.pase('b'); m.hora('11T10:00'); assert.equal((await m.lee('a', 'f1', '10T19:00')).estado, 'ok');
  m.hora('11T14:00'); assert.ok((await m.votar(m.boleta('a', 'f1'), 5)).ok, 'subió dos horas antes del cierre: vota hasta las seis');
  m.hora('11T18:30'); assert.deepEqual(await m.lee('b', 'f1', '10T19:00'), { estado: 'no', motivo: 'tarde' });
  const n = await mundo(); n.hora('10T19:00'); await n.verLector(n.ana.token, 7); let v = (await n.coordinador()).voluntarios[0]; assert.deepEqual([v.sin_subir, v.visto], [7, null], 'recién visto: no se dice la última conexión');
  n.hora('10T19:15'); v = (await n.coordinador()).voluntarios[0]; assert.equal(+new Date(v.visto), +H('10T19:00')); await n.verLector(n.ana.token, 0); assert.equal((await n.coordinador()).voluntarios[0].sin_subir, 0);
  await n.verLector(n.ana.token, 'muchas'); await n.verLector(n.ana.token, -4); assert.ok((await n.coordinador()).voluntarios[0].sin_subir >= 0);
});
test('5: un email mal escrito se pregunta, y uno bueno no', () => {
  for (const [mal, bien] of [['ana@gmial.com', 'ana@gmail.com'], ['ana@gmail.co', 'ana@gmail.com'], ['Ana@GMAIL.CON', 'ana@gmail.com'], ['ana@hotmial.com', 'ana@hotmail.com'], ['ana@outlok.com', 'ana@outlook.com'], ['ana@iclod.com', 'ana@icloud.com']]) assert.equal(parecido(mal), bien);
  for (const x of ['ana@gmail.com', 'ana@mail.com', 'ana@ymail.com', 'ana@uniandes.edu.co', 'ana@une.net.co', 'ana@otrofestiv.app', 'ana@yahoo.com.co', 'ana@me.com', 'ana@gmx.com', 'ana', '@gmail.co', 'a@b@gmail.co', '', null]) assert.equal(parecido(x), null, `${x}`);
});
test('6: el enlace de votar de otra persona no abre ni muestra su email', async () => {
  const m = await mundo(); m.hora('10T18:55'); const entrar = async c => { assert.ok((await m.pedirCodigo(c)).ok); return (await m.entrar(c, await m.codigo(c))).sesion; };
  const ana = await entrar('ana@x.co'), beto = await entrar('beto@x.co'), p = await m.deSesion(ana); assert.equal((await m.lee(p, 'f1', '10T18:55')).estado, 'ok'); m.hora('10T21:00');
  const { funciones: [{ boleta }] } = await m.verPase(p);
  for (const s of [beto, undefined, 'x']) { const r = await m.verBoleta(boleta, s); assert.deepEqual(r, { error: 'sesion' }); assert.deepEqual(await m.votar(boleta, 1, s), { error: 'sesion' }); }
  assert.equal((await m.verBoleta(boleta, ana)).correo, 'ana@x.co'); assert.ok((await m.votar(boleta, 5, ana)).ok);
  const { funciones: [{ boleta: abierta }] } = await m.verPase(p, { abiertas: true }); assert.ok((await m.votar(abierta, 4)).ok, 'donde el teléfono no guarda la sesión, el enlace alcanza');
});
test('8: eliminar mis datos borra el email de todas partes, cierra las sesiones y deja los votos', async () => {
  const m = await mundo(); m.hora('10T18:55'); await m.pedirCodigo('ana@x.co'); const { sesion } = await m.entrar('ana@x.co', await m.codigo('ana@x.co')), p = await m.deSesion(sesion);
  await m.lee(p, 'f1', '10T18:55'); m.hora('10T21:00'); await m.votar(m.boleta(p, 'f1'), 5); assert.deepEqual(await m.olvidar(sesion), { ok: true });
  for (const [t, c] of [['voto.pase', 'correo'], ['voto.pase', 'correo_norm'], ['voto.mensaje', 'correo'], ['voto.codigo', 'correo_norm'], ['voto.pedido', 'correo_norm']]) assert.equal(await cuenta(m, `${t} where ${c} ilike '%ana%'`), 0, `${t}.${c}`);
  assert.equal(await m.deSesion(sesion), null); assert.equal(await cuenta(m, 'voto.voto'), 1); assert.deepEqual(await m.olvidar(sesion), { error: 'sesion' });
  m.hora('10T21:10'); await m.pedirCodigo('ana@x.co'); assert.notEqual(await m.deSesion((await m.entrar('ana@x.co', await m.codigo('ana@x.co'))).sesion), p, 'si vuelve, empieza de cero');
});
test('8: los emails de códigos viejos no se quedan guardados', async () => {
  const m = await mundo(); await m.pedirCodigo('ana@x.co'); m.hora('11T11:00'); await m.avisar(); assert.equal(await cuenta(m, 'voto.mensaje'), 1);
  m.hora('12T13:00'); await m.avisar(); assert.equal(await cuenta(m, 'voto.mensaje') + await cuenta(m, 'voto.codigo') + await cuenta(m, 'voto.pedido'), 0);
});
test('12: con el QR nuevo del colaborador, lo que tenía sin subir entra, y lo de después queda por revisar', async () => {
  const m = await mundo(); for (const p of ['a', 'b', 'c', 'd', 'e']) await m.pase(p); m.hora('10T19:00'); const { token } = await m.renovar('p', m.ana.id);
  m.hora('10T19:05'); assert.equal((await m.lee('a', 'f1', '10T18:55')).estado, 'ok'); assert.deepEqual(await m.lee('b', 'f1', '10T19:04'), { estado: 'revisar', motivo: 'enlace viejo' }); assert.equal((await m.lee('b', 'f1', '10T19:04', {}, token)).estado, 'ok');
  assert.ok((await m.verLector(m.ana.token)).error, 'con el viejo ya no se escanea'); await m.renovar('p', m.ana.id); assert.equal((await m.lee('d', 'f1', '10T18:57')).estado, 'ok', 'dos cambios seguidos: el primer teléfono no se traba');
  assert.equal((await m.lee('c', 'f1', '10T19:01', {}, token)).estado, 'ok', 'y el segundo tampoco'); m.hora('11T19:30'); assert.equal((await m.lee('e', 'f1', '10T18:56')).motivo, 'tarde', 'cerrada la votación, ya no');
});
test('14 y 18: corregida la función, el enlace de antes no guarda el voto en otra obra, y el QR dice que vote de nuevo', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set inicio=$1 where id='f2'`, [H('10T19:00')]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); m.hora('10T21:00');
  await m.votar(m.boleta('a', 'f1'), 5); const vieja = m.boleta('a', 'f1'); const c = await m.reasignar(m.ana.id, 'f1', 'f2'); assert.ok(c.ok, JSON.stringify(c)); assert.deepEqual(await m.votar(vieja, 4), { error: 'corregida' });
  const f = (await m.verPase('a')).funciones.find(x => x.id === 'f2'); assert.ok(f.corregida && !f.puntaje); assert.ok((await m.votar(f.boleta.startsWith('a.') ? m.boleta('a', 'f2') : '', 3)).ok);
});
test('16 y 29: cerrada el acta, la entrada sin revisar lo dice, y el acta dice cuántas quedaron', async () => {
  const m = await mundo(); for (const p of ['a', 'b', 'c', 'd', 'e', 'f']) await m.pase(p); m.hora('10T19:00'); for (const p of ['a', 'b', 'c', 'd', 'e']) await m.lee(p, 'f1', '10T19:00');
  m.hora('10T19:30'); await m.lee('f', 'f1', '10T19:25'); m.hora('10T21:00'); for (const p of ['a', 'b', 'c', 'd', 'e', 'f']) assert.ok((await m.votar(m.boleta(p, 'f1'), 4)).ok);
  m.hora('13T12:00'); await m.avisar(); const f = (await m.verPase('f')).funciones[0]; assert.deepEqual([f.acta, f.entrada, f.puntaje], [true, 'revisar', 4]);
  const acta = await m.acta('p'); assert.equal(acta.obras[0].votos, 5); assert.equal(acta.funciones.find(x => x.funcion === 'f1').por_revisar, 1);
});
test('17: cancelada con gente adentro, la persona lo ve', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); await m.q(`update voto.funcion set cancelada=true where id='f1'`); assert.deepEqual((await m.verPase('a')).funciones.map(f => f.estado), ['cancelada']);
});
test('26 y 27: aceptar todas acepta solo lo que se vio, y queda anotado', async () => {
  const m = await mundo(); m.hora('10T19:30'); for (const p of ['a', 'b', 'c', 'd']) await m.pase(p); for (const p of ['a', 'b', 'c']) await m.lee(p, 'f1', '10T19:25'); const vistas = (await m.coordinador()).revisar.map(x => x.pase);
  m.hora('10T19:31'); await m.lee('d', 'f1', '10T19:26'); assert.deepEqual(await m.aceptarTodas('p', 'f1', vistas), { ok: true, entradas: 3 }); assert.equal((await m.estado('d', 'f1')).estado, 'revisar', 'la que llegó mientras tanto espera');
  assert.equal(await cuenta(m, `voto.escaneo where estado='ok' and decidido`), 3); assert.ok((await m.aceptarTodas('p', 'f2', vistas)).error); assert.ok((await m.aceptarTodas('otro', 'f1', vistas)).error); assert.ok((await m.aceptarTodas('p', 'f1', 'ya')).error);
});
test('30: si entran más que las sillas, las de más quedan por revisar; al corregir el número, entran', async () => {
  const m = await mundo(); m.hora('10T19:00'); for (const p of ['a', 'b', 'c', 'd']) await m.pase(p); assert.deepEqual(await m.ponerSillas('p', 'S', 2), { ok: true });
  for (const p of ['a', 'b']) assert.equal((await m.lee(p, 'f1', '10T19:00')).estado, 'ok'); for (const p of ['c', 'd']) assert.deepEqual(await m.lee(p, 'f1', '10T19:01'), { estado: 'revisar', motivo: 'sala llena' });
  assert.equal((await m.coordinador()).funciones[0].sillas, 2); assert.deepEqual(await m.ponerSillas('p', 'S', 3), { ok: true }); assert.deepEqual([(await m.estado('c', 'f1')).estado, (await m.estado('d', 'f1')).estado], ['ok', 'revisar'], 'por orden de llegada');
  assert.deepEqual(await m.ponerSillas('p', 'S', null), { ok: true }); assert.equal((await m.estado('d', 'f1')).estado, 'ok'); for (const [s, n] of [['X', 5], ['S', 0], ['S', 1.5], ['S', '9'], ['S', 20001]]) assert.ok((await m.ponerSillas('p', s, n)).error, `${s} ${n}`);
  m.hora('13T12:00'); assert.equal((await m.ponerSillas('p', 'S', 9)).error, 'acta cerrada');
});
test('33: si la respuesta se pierde, el mismo código entra otra vez por dos minutos', async () => {
  const m = await mundo(); await m.pedirCodigo('a@x.co'); const c = await m.codigo('a@x.co'); assert.ok((await m.entrar('a@x.co', c)).sesion); m.hora('10T12:01'); assert.ok((await m.entrar('a@x.co', c)).sesion); m.hora('10T12:03'); assert.equal((await m.entrar('a@x.co', c)).error, 'codigo');
});
test('35: dos entradas dudosas de la misma obra: el voto queda en la última y se dice que falta confirmar', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set obra='A' where id='f2'`); await m.pase('a'); m.hora('10T19:30'); await m.lee('a', 'f1', '10T19:25'); m.hora('10T21:55'); await m.lee('a', 'f2', '10T21:55'); m.hora('10T23:30');
  const r = await m.votar(m.boleta('a', 'f2'), 4); assert.ok(r.ok && r.pendiente); assert.ok((await m.verPase('a')).funciones.some(f => f.puntaje === 4));
});

// Lo que encontraron los revisores del 25 dic 2026 en los arreglos de arriba.
const poner = async (m, funciones, { obras = [['A', 'Obra A'], ['B', 'Obra B']], forzar = false, ahora }) => { await m.q(`update voto.festival set fuente='{}' where fuente is null`); return (await m.uno('select voto.sincronizar($1,$2::text::jsonb,$3::text::jsonb,$4,$5) r', ['p',
  JSON.stringify({ obras: obras.map(([id, titulo]) => ({ id, titulo, direccion: 'd' })), funciones: funciones.map(([id, obra, h, sala = 'S']) => ({ id, obra, sala, inicio: `2027-03-${h}:00-05:00`, duracion: 90 })) }), '{}', forzar, H(ahora)])).r; };
test('rechazada por la hora de antes, si vuelve a la hora nueva entra; con la misma hora, no', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T19:05'); await m.lee('a', 'f1', '10T18:55'); await m.q(`update voto.funcion set inicio=$1 where id='f1'`, [H('11T19:00')]); await m.q(`update voto.escaneo set estado='revisar',motivo='cambió de hora'`);
  assert.ok((await m.resolver('a', 'f1', false)).ok); assert.equal((await m.lee('a', 'f1', '10T18:56')).estado, 'repetido'); m.hora('11T19:05'); assert.equal((await m.lee('a', 'f1', '11T18:55')).estado, 'ok'); assert.deepEqual(await m.estado('a', 'f1'), { estado: 'ok', motivo: null });
});
test('quien eliminó sus datos no entra ni vota con lo que haya quedado abierto', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); const b = m.boleta('a', 'f1'), qr = await m.qrDe('a'); await m.q(`select voto.olvidar('a')`); m.hora('10T21:00');
  assert.deepEqual(await m.votar(b, 5), { error: 'enlace' }); assert.deepEqual(await m.verBoleta(b), { error: 'enlace' }); m.hora('10T21:30'); assert.notEqual((await m.subir(m.ana.token, [{ qr, funcion: 'f2', hora: +H('10T21:29') }])).resultados[0].estado, 'ok');
});
test('8: el código pedido con otra forma del mismo email también se borra', async () => {
  const m = await mundo(); await m.pedirCodigo('ana.p@gmail.com'); const { sesion } = await m.entrar('ana.p@gmail.com', await m.codigo('ana.p@gmail.com')); m.hora('10T12:05'); await m.pedirCodigo('anap+cine@gmail.com'); assert.ok((await m.olvidar(sesion)).ok); assert.equal(await cuenta(m, 'voto.mensaje'), 0);
});
test('cinco códigos mal: se puede pedir otro enseguida', async () => {
  const m = await mundo(); await m.pedirCodigo('a@x.co'); const c = await m.codigo('a@x.co'), mal = c === '111111' ? '222222' : '111111'; await m.pedirCodigo('a@x.co'); assert.equal(await cuenta(m, 'voto.mensaje'), 1, 'antes del minuto no se repite');
  for (let i = 0; i < 5; i++) await m.entrar('a@x.co', mal); await m.pedirCodigo('a@x.co'); assert.equal(await cuenta(m, 'voto.mensaje'), 2); assert.ok((await m.entrar('a@x.co', await m.codigo('a@x.co'))).sesion);
});
test('la página de antes no borra lo que falta subir, y el nuevo QR tampoco', async () => {
  const m = await mundo(); m.hora('10T19:00'); await m.verLector(m.ana.token, 7); const faltan = async () => (await m.uno('select sin_subir n from voto.voluntario where id=$1', [m.ana.id])).n; m.hora('10T19:20'); await m.verLector(m.ana.token);
  assert.equal(await faltan(), 7); await m.renovar('p', m.ana.id); assert.equal(await faltan(), 7);
});
test('30: al subir las sillas, el voto que estaba en una entrada dudosa pasa a la buena', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set obra='A' where id='f2'`); for (const p of ['a', 'b']) await m.pase(p); m.hora('10T19:30'); await m.lee('a', 'f1', '10T19:25'); await m.votar(m.boleta('a', 'f1'), 3); m.hora('10T21:30'); await m.ponerSillas('p', 'S', 1);
  await m.lee('b', 'f2', '10T21:20'); assert.equal((await m.lee('a', 'f2', '10T21:21')).motivo, 'sala llena'); m.hora('10T23:30'); await m.q(`insert into voto.voto values('a','A','f1',3,$1) on conflict do nothing`, [H('10T23:00')]); await m.ponerSillas('p', 'S', 2);
  assert.equal((await m.uno(`select funcion from voto.voto where pase='a'`)).funcion, 'f2');
});
test('deshacer una corrección cuando a la función le pusieron otra obra no pasa el voto a esa', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set inicio=$1 where id='f2'`, [H('10T19:00')]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); m.hora('10T21:00'); await m.votar(m.boleta('a', 'f1'), 5); await m.reasignar(m.ana.id, 'f1', 'f2');
  await m.q(`insert into voto.obra values('Z','Obra Z','z','p')`); await m.q(`update voto.funcion set obra='Z' where id='f1'`);
  const r = await m.deshacer((await m.coordinador()).correccion.id); assert.ok(!r.error, JSON.stringify(r)); assert.equal(await cuenta(m, 'voto.voto'), 0); assert.equal((await m.uno('select obra from voto.voto_anulado')).obra, 'A');
});
test('deshacer con otra obra en la función: aunque la votación ya cerró, la persona tiene 24 horas para votar la que figura ahora', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set inicio=$1 where id='f2'`, [H('10T19:00')]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); m.hora('10T21:00'); await m.votar(m.boleta('a', 'f1'), 5); m.hora('11T12:30'); assert.ok((await m.reasignar(m.ana.id, 'f1', 'f2')).ok);
  await m.q(`insert into voto.obra values('Z','Obra Z','z','p')`); await m.q(`update voto.funcion set obra='Z' where id='f1'`); m.hora('11T13:00'); assert.ok((await m.deshacer((await m.coordinador()).correccion.id)).ok);
  m.hora('12T12:30'); assert.ok((await m.votar(m.boleta('a', 'f1'), 4)).ok); assert.deepEqual(await m.q('select obra,puntaje from voto.voto'), [{ obra: 'Z', puntaje: 4 }]); m.hora('12T13:01'); assert.equal((await m.votar(m.boleta('a', 'f1'), 1)).error, 'cerrado');
});
test('deshacer cuando la función correcta terminó con la misma obra: el voto guardado vuelve a contar', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set inicio=$1 where id='f2'`, [H('10T19:00')]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); m.hora('10T21:00'); await m.votar(m.boleta('a', 'f1'), 5); assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).votos_anulados, 1);
  await m.q(`update voto.funcion set obra='A' where id='f2'`); assert.ok((await m.deshacer((await m.coordinador()).correccion.id)).ok); assert.deepEqual(await m.q('select obra,funcion,puntaje from voto.voto'), [{ obra: 'A', funcion: 'f1', puntaje: 5 }]); assert.equal(await cuenta(m, 'voto.voto_anulado'), 0);
});
test('quien votó y eliminó sus datos antes de que subiera su entrada no pierde el voto', async () => {
  const m = await mundo(); await m.pase('a'); await m.pase('b'); const qr = await m.qrDe('a'), otro = await m.qrDe('b'); m.hora('10T21:00'); assert.ok((await m.votar(m.boleta('a', 'f1'), 5)).pendiente); await m.q(`select voto.olvidar('a'),voto.olvidar('b')`);
  const { resultados } = await m.subir(m.ana.token, [{ qr, funcion: 'f1', hora: +H('10T18:55') }, { qr: otro, funcion: 'f1', hora: +H('10T18:55') }]); assert.deepEqual(resultados.map(x => x.estado), ['ok', 'no']);
});
test('la rechazada que vuelve con la función empezada tarde también entra', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T19:05'); await m.lee('a', 'f1', '10T18:55'); await m.q(`update voto.funcion set inicio=$1 where id='f1'`, [H('11T19:00')]); await m.q(`update voto.escaneo set estado='no',motivo='cambió de hora',decidido=true`);
  m.hora('11T19:35'); assert.equal((await m.lee('a', 'f1', '11T19:30', { demora: true })).estado, 'ok');
});
test('con el enlace viejo y la función cancelada queda la duda', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T18:40'); await m.renovar('p', m.ana.id); await m.q(`update voto.funcion set cancelada=true where id='f1'`); m.hora('10T19:00'); assert.deepEqual(await m.lee('a', 'f1', '10T18:50'), { estado: 'revisar', motivo: 'enlace viejo' });
});
test('la entrada escaneada antes de cancelar y subida después también se ve', async () => {
  const m = await mundo(); await m.pase('a'); m.hora('10T18:55'); await m.q(`update voto.funcion set cancelada=true where id='f1'`); await m.lee('a', 'f1', '10T18:50'); assert.deepEqual((await m.verPase('a')).funciones.map(f => f.estado), ['cancelada']);
});
test('el enlace de la obra equivocada, después de corregir, no abre estrellas', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set inicio=$1 where id='f2'`, [H('10T19:00')]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'f1', '10T18:55'); m.hora('10T21:00'); await m.reasignar(m.ana.id, 'f1', 'f2'); assert.deepEqual(await m.verBoleta(m.boleta('a', 'f1')), { error: 'corregida' }); assert.equal((await m.verBoleta(m.boleta('a', 'f2'))).error, undefined);
});
test('el título de una obra es el mismo con tilde o sin ella', async () => {
  const m = await mundo(), igual = async (a, b) => (await m.uno('select voto.titulo_igual($1,$2) r', [a, b])).r; assert.ok(await igual('Todavía: el mar', 'TODAVIA EL MAR')); assert.ok(!await igual('Año nuevo', 'Año nuevo 2')); assert.ok(!await igual('東京物語', '東京暮色'));
});
// Un festival con el programa puesto por el almacén: los nombres internos llevan «p-» adelante.
async function conPrograma(funciones, x) {
  const m = await mundo(); await m.q('delete from voto.asignacion'); await m.q('delete from voto.funcion'); await m.q('delete from voto.obra'); assert.ok(!(await poner(m, funciones, { ahora: '10T12:00', forzar: true, ...x })).error);
  m.ana = await m.invitar('Bea', funciones.map(f => `p-${f[0]}`)); return m;
}
// Alguien votó la obra A en f1 y la entrada se corrigió a f2 (obra B): el voto quedó guardado. Z es la misma obra que A, con otra ficha.
const corregida = async () => { const m = await conPrograma([['f1', 'A', '10T19:00'], ['f2', 'B', '10T19:00', 'T'], ['f3', 'A', '12T19:00', 'U']]); await m.q(`insert into voto.obra values('p-Z','Obra A','d','p')`); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'p-f1', '10T18:55');
  m.hora('10T21:00'); assert.ok((await m.votar(m.boleta('a', 'p-f1'), 5)).ok); assert.equal((await m.reasignar(m.ana.id, 'p-f1', 'p-f2')).votos_anulados, 1); return m; };
test('deshacer una corrección después de juntar dos fichas devuelve el voto', async () => {
  const m = await corregida(); assert.ok((await m.verPase('a')).funciones[0].corregida); const p = await poner(m, [['f1', 'Z', '10T19:00'], ['f2', 'B', '10T19:00', 'T'], ['f3', 'Z', '12T19:00', 'U']], { obras: [['Z', 'Obra A'], ['B', 'Obra B']], forzar: true, ahora: '10T21:00' }); assert.ok(!p.error, JSON.stringify(p));
  assert.deepEqual(await m.q(`select id from voto.obra where id='p-A'`), []); assert.ok((await m.deshacer((await m.coordinador()).correccion.id)).ok); assert.deepEqual(await m.q('select obra,puntaje from voto.voto'), [{ obra: 'p-Z', puntaje: 5 }]);
});
test('deshacer cuando la obra se juntó con otra ficha y además la función tiene otra: el voto no pasa a la que no se vio', async () => {
  const m = await corregida(), p = await poner(m, [['f1', 'C', '10T19:00'], ['f2', 'B', '10T19:00', 'T'], ['f3', 'Z', '12T19:00', 'U']], { obras: [['Z', 'Obra A'], ['B', 'Obra B'], ['C', 'Obra C']], forzar: true, ahora: '10T21:00' }); assert.ok(!p.error, JSON.stringify(p));
  assert.deepEqual(await m.q(`select obra from voto.funcion where id in('p-f1','p-f3') order by id`), [{ obra: 'p-C' }, { obra: 'p-Z' }]); assert.deepEqual(await m.q(`select id from voto.obra where id='p-A'`), []);
  assert.ok((await m.deshacer((await m.coordinador()).correccion.id)).ok); assert.equal(await cuenta(m, 'voto.voto'), 0); assert.deepEqual(await m.q('select obra,puntaje from voto.voto_anulado'), [{ obra: 'p-Z', puntaje: 5 }]);
});
test('dos fichas que se juntan en una tercera no congelan el programa, y vale el voto con entrada', async () => {
  const de = c => [['f1', c[0], '10T17:00'], ['f2', c[1], '10T18:00'], ['f3', c[2], '10T21:30']], m = await conPrograma(de('ABC'), { obras: [['A', 'Obra'], ['B', 'Obra'], ['C', 'Obra']] }); await m.pase('a'); m.hora('10T18:00'); await m.lee('a', 'p-f2', '10T17:55');
  await m.q(`insert into voto.voto values('a','p-A','p-f1',1,$1),('a','p-B','p-f2',5,$2)`, [H('10T19:35'), H('10T19:40')]); const r = await poner(m, de('CCC'), { obras: [['C', 'Obra']], ahora: '10T20:00' }); assert.ok(!r.error, JSON.stringify(r));
  assert.deepEqual(await m.q('select obra,puntaje from voto.voto'), [{ obra: 'p-C', puntaje: 5 }]);
});
test('un festival de dos o tres funciones tampoco se cancela ni se corre entero por error', async () => {
  const tres = [['f1', 'A', '10T19:00'], ['f2', 'B', '10T21:30'], ['f3', 'B', '11T19:00']], x = { ahora: '10T12:30' };
  assert.ok(!(await poner(await conPrograma(tres.slice(0, 2)), tres.slice(0, 1), x)).error, 'una de dos puede caerse'); const m = await conPrograma(tres);
  assert.equal((await poner(m, tres.slice(0, 1), x)).error, 'cambio muy grande', 'faltan dos de tres'); assert.equal((await poner(m, [['f1', 'A', '12T19:00'], ['f2', 'B', '12T21:30'], tres[2]], x)).error, 'cambio muy grande', 'se mueven dos de tres');
});
test('lo que cambió en el programa y ya tenía gente se cuenta y se nombra: la hora, la sala o la obra', async () => {
  const m = await conPrograma([['f1', 'A', '10T19:00'], ['f2', 'B', '10T21:30']]); await m.pase('a'); m.hora('10T18:55'); await m.lee('a', 'p-f1', '10T18:55'); m.hora('10T21:00'); assert.ok((await m.votar(m.boleta('a', 'p-f1'), 5)).ok);
  const con = (f1, forzar) => poner(m, [f1, ['f2', 'B', '10T21:30']].filter(Boolean), { ahora: '10T21:05', forzar }); for (const f1 of [['f1', 'A', '10T19:00', 'Otra'], ['f1', 'B', '10T19:00'], ['f1', 'A', '10T19:30'], null]) { const r = await con(f1); assert.deepEqual([r.ignoradas, r.cuales], [1, ['Obra A']], String(f1)); }
  assert.equal((await con(['f1', 'A', '10T19:00'])).ignoradas, 0); assert.equal((await con(['f1', 'A', '10T19:00', 'Otra'], true)).ignoradas, 0, 'forzado, sí cambia'); assert.equal((await m.uno(`select sala from voto.funcion where id='p-f1'`)).sala, 'Otra'); assert.equal(await cuenta(m, 'voto.voto'), 1);
});
