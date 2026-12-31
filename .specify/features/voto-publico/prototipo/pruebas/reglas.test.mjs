import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { leer, para } from '../web/dominio/qr.js'; import { contenido, objeto } from '../billetera.mjs';
import { llavesNuevas, normalizar, plazo, red } from '../nucleo.mjs'; import { abrir } from '../db-local.mjs'; import { atar, base, POSTGRES } from './motor.mjs';

const H = s => new Date(`2027-03-${s}:00-05:00`); // '10T19:00'
async function mundo(x = {}) {
  let t = H('10T12:00');
  const m = atar(await base({ llaves: llavesNuevas(), ahora: () => t, ...x }), 'p');
  m.hora = s => { t = H(s); };
  await m.q(`insert into voto.festival values('p','P','America/Bogota',10,5,null,true)`);
  await m.q(`insert into voto.obra values('A','Obra A','a','p'),('B','Obra B','b','p')`);
  // f1 y f4 = obra A; f2 = obra B; f3 cruza la medianoche
  for (const [i, o, h, d] of [['f1', 'A', '10T19:00', 90], ['f2', 'B', '10T19:00', 90], ['f3', 'B', '10T23:30', 100], ['f4', 'A', '11T15:00', 90]])
    await m.q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$2,$3,$4,$5)', [i, o, 'S', H(h), d]);
  m.ana = await m.invitar('Ana', ['f1', 'f3', 'f4']);
  m.beto = await m.invitar('Beto', ['f2']);
  m.codigo = async c => (await m.q('select texto from voto.mensaje where correo=$1 and tipo=$2 order by id desc limit 1', [c, 'codigo']))[0].texto.match(/\d{6}/)[0];
  m.sacar = async c => { assert.deepEqual(await m.pedirCodigo(c), { ok: true }); const r = await m.entrar(c, await m.codigo(c)); assert.ok(r.sesion); return m.deSesion(r.sesion); };
  m.sesionDe = async p => { const [{ correo: c }] = await m.q('select correo from voto.pase where id=$1', [p]); assert.ok((await m.pedirCodigo(c)).ok); return (await m.entrar(c, await m.codigo(c))).sesion; };
  m.pases = async n => { const r = []; for (let i = 0; i < n; i++) r.push(await m.sacar(`p${i}@x.co`)); return r; };
  m.escanear = async (v, f, p, h) => (await m.subir(v.token, [{ qr: await m.qrDe(p), funcion: f, hora: +H(h) }])).resultados[0];
  m.voto = (p, f, n) => m.votar(m.boleta(p, f), n);
  return m;
}

test('el mismo correo recupera el mismo pase; alias y puntos no crean otro', async () => {
  const m = await mundo();
  const a = await m.sacar('Juana.Perez+cine@gmail.com');
  m.hora('10T12:05');
  assert.equal(await m.sacar('juanaperez@gmail.com'), a);
  assert.equal(normalizar('no-es-correo'), null);
});
test('cerrar sesión olvida solo ese teléfono; el pase y el voto siguen', async () => {
  const m = await mundo(), entrar = async () => { await m.pedirCodigo('a@x.co'); return (await m.entrar('a@x.co', await m.codigo('a@x.co'))).sesion; };
  const uno = await entrar(); m.hora('10T12:05'); const dos = await entrar(), p = await m.deSesion(uno);
  assert.deepEqual(await m.salir(uno), { ok: true }); assert.equal(await m.deSesion(uno), null); assert.equal(await m.deSesion(dos), p);
  assert.deepEqual(await m.salir(uno), { ok: true }); assert.deepEqual(await m.salir(), { ok: true }); assert.equal(await m.deSesion(dos), p);
  m.hora('10T12:10'); assert.equal(await m.deSesion(await entrar()), p);
});
test('código: espera de 60 s, cinco intentos, vence a los 10 min y sirve una vez', async () => {
  const m = await mundo();
  await m.pedirCodigo('a@x.co');
  assert.equal((await m.pedirCodigo('a@x.co')).error, 'espera');
  const c = await m.codigo('a@x.co'), malo = c === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await m.entrar('a@x.co', malo)).error, 'codigo');
  assert.equal((await m.entrar('a@x.co', c)).error, 'intentos', 'agotó intentos, y lo dice');
  m.hora('10T12:02'); await m.pedirCodigo('a@x.co'); const d = await m.codigo('a@x.co');
  assert.ok((await m.entrar('a@x.co', d)).sesion);
  m.hora('10T12:03'); assert.ok((await m.entrar('a@x.co', d)).sesion, 'si la respuesta se perdió, sirve dos minutos más'); m.hora('10T12:04'); assert.equal((await m.entrar('a@x.co', d)).error, 'codigo', 'después, no');
  await m.pedirCodigo('a@x.co'); const e = await m.codigo('a@x.co');
  m.hora('10T12:15'); assert.equal((await m.entrar('a@x.co', e)).error, 'codigo', 'vencido');
});
test('límites: por correo y por red en una hora, y en total por día', async () => {
  const pedir = (m, c, ip) => m.pedirCodigo(c, ip);
  let m = await mundo({ limites: { correoRed: 2 } });
  await pedir(m, 'a+1@x.co'); m.hora('10T12:02'); await pedir(m, 'a+2@x.co'); m.hora('10T12:04');
  assert.deepEqual(await pedir(m, 'a@x.co'), { error: 'limite', minutos: 56, vigente: true }, 'el alias no da más pedidos');
  assert.ok((await m.entrar('a@x.co', await m.codigo('a+2@x.co'))).sesion, 'el último código sigue sirviendo');
  m.hora('10T12:06'); assert.equal((await pedir(m, 'a@x.co')).vigente, false);
  assert.ok((await pedir(m, 'a@x.co', '9.9.9.9')).ok, 'desde otra red todavía puede'); m.hora('10T12:08'); await pedir(m, 'a@x.co', '9.9.9.9');
  for (let i = 0; i < 5; i++) await m.entrar('a@x.co', 'nada');
  m.hora('10T12:10'); assert.equal((await pedir(m, 'a@x.co', '9.9.9.9')).vigente, false, 'sin intentos, el código no sirve');
  m.hora('10T12:59'); assert.equal((await pedir(m, 'a@x.co')).minutos, 1); m.hora('10T13:00'); assert.ok((await pedir(m, 'a@x.co')).ok);
  m = await mundo({ limites: { red: 2 } });
  for (const c of ['a', 'b']) assert.ok((await pedir(m, `${c}@x.co`, '190.1.1.1')).ok);
  assert.deepEqual(await pedir(m, 'c@x.co', '::ffff:190.1.1.1'), { error: 'limite', minutos: 60, vigente: false });
  assert.ok((await pedir(m, 'c@x.co', '190.1.1.2')).ok); assert.ok((await pedir(m, 'd@x.co')).ok, 'sin dirección no hay tope por red');
  assert.equal((await m.q(`select 1 from voto.pedido where red like '%190%'`)).length, 0, 'la dirección no queda a la vista');
  m.hora('10T13:00'); assert.ok((await pedir(m, 'e@x.co', '190.1.1.1')).ok); assert.equal((await m.q('select 1 from voto.pedido')).length, 5, 'lo del día se conserva');
  m.hora('10T19:30'); assert.ok((await pedir(m, 'f@x.co')).ok); assert.equal((await m.q('select 1 from voto.pedido')).length, 1, 'lo viejo se borra');
  m.hora('11T19:30'); assert.equal(await m.avisar(), 0); assert.equal((await m.q('select 1 from voto.pedido')).length, 0, 'también lo borra la tarea de avisos');
  m = await mundo({ limites: { correo: 2 } });
  for (const i of [1, 2]) { m.hora(`10T12:0${i * 2}`); assert.ok((await pedir(m, 'a@x.co', `1.1.1.${i}`)).ok); }
  m.hora('10T12:06'); assert.equal((await pedir(m, 'a@x.co', '1.1.1.3')).error, 'limite', 'tope del email entre todas las redes');
  m = await mundo({ limites: { dia: 2 } });
  await pedir(m, 'a@x.co', '1.1.1.1'); await pedir(m, 'b@x.co', '2.2.2.2'); assert.equal((await pedir(m, 'c@x.co', '3.3.3.3')).error, 'limite');
  assert.equal((await m.q('select 1 from voto.mensaje')).length, 2, 'lo rechazado no manda nada');
  m.hora('10T18:59'); assert.deepEqual(await pedir(m, 'c@x.co'), { error: 'limite', minutos: 1, vigente: false }, 'pasada la hora, el día sigue lleno');
  m.hora('10T19:00'); assert.ok((await pedir(m, 'c@x.co')).ok, 'a las 7 p. m. de Colombia empieza otro día');
  // Con los topes de verdad: una sala de 50 por la misma red celular, y el día que se llena.
  m = await mundo(); const sala = async (a, b) => { let n = 0; for (let i = a; i < b; i++) n += (await pedir(m, `s${i}@x.co`, '181.1.1.1')).ok ? 1 : 0; return n; };
  assert.equal(await sala(0, 50), 50, 'una sala de 50 entra'); assert.equal(await sala(50, 100), 10, 'una sola red llega a 60');
  let otra = 0; for (let i = 0; i < 30; i++) otra += (await pedir(m, `o${i}@x.co`, '190.2.2.2')).ok ? 1 : 0; assert.equal(otra, 12, 'a las demás les quedan 12: los últimos 8 del día son para quien ya tiene su QR');
  await m.q(`insert into voto.pase(id,correo,correo_norm,creado) values('ya','ya@x.co','ya@x.co',now())`); assert.ok((await pedir(m, 'ya@x.co', '181.1.1.1')).ok, 'quien ya tiene su QR entra, aunque su red esté llena'); assert.equal((await pedir(m, 'nueva@x.co', '7.7.7.7')).error, 'limite');
  assert.ok((await pedir(m, 'x@ejemplo.test', '190.2.2.2')).ok, 'un email inventado no sale por correo: entra aunque el día esté lleno');
  m = await mundo({ limites: { dia: 2 } }); for (let i = 0; i < 5; i++) await pedir(m, `i${i}@ejemplo.test`); assert.ok((await pedir(m, 'a@x.co')).ok, 'los inventados no gastan el día');
  m = await mundo({ limites: { red: 2, inventados: 3 } }); for (let i = 0; i < 2; i++) assert.ok((await pedir(m, `i${i}@ejemplo.test`, '1.1.1.1')).ok); assert.ok((await pedir(m, 'a@x.co', '1.1.1.1')).ok, 'ni le quitan lugar a la gente de esa red');
  assert.ok((await pedir(m, 'i3@ejemplo.test', '2.2.2.2')).ok);
});
test('red: IPv4 entera, IPv6 por /56, lo demás nada', () => {
  assert.equal(red('190.1.1.1'), '190.1.1.1'); assert.equal(red('2800:E2:1:2:aaaa::1'), red('2800:e2:1:2:b:c:d:e')); assert.equal(red('2800:e2:1:2::1'), red('2800:e2:1:ff::1')); assert.notEqual(red('2800:e2:1:2::1'), red('2800:e2:1:102::1'));
  assert.equal(red('fe80::1%en0'), red('fe80::2')); assert.equal(red('::1'), '0:0:0:0'); for (const x of [null, '', 'hola', '1.1.1.1, 2.2.2.2']) assert.equal(red(x), null);
});
test('un QR inventado o alterado no entra', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), b = await m.sacar('b@x.co');
  m.hora('10T18:50');
  const cod = async x => (await m.qrDe(x)).split('|')[2], falso = (await m.qrDe(p)).replace(await cod(p), await cod(b));
  const r = await m.subir(m.ana.token, [{ qr: falso, funcion: 'f1', hora: +H('10T18:50') }, { qr: 'hola', funcion: 'f1', hora: 1 }, null]);
  assert.ok(r.resultados.every(x => x.estado === 'no'));
  assert.equal((await m.subir('otro', [])).error, 'invitación');
});
test('el QR no lleva festival, persona ni correo, y sirve en otro festival', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), qr = await m.qrDe(p); m.hora('10T18:50');
  assert.match(qr, /^OV2\|k1\|[0-9a-f]{32}\|[\w-]{86}$/); assert.ok(!qr.includes(p) && !qr.includes('x.co'));
  await m.q(`update voto.festival set nombre='Otro festival'`);
  assert.equal(await m.qrDe(p), qr); assert.equal((await m.escanear(m.ana, 'f1', p, '10T18:50')).estado, 'ok');
});
test('un QR entregado no cambia nunca', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), qr = await m.qrDe(p);
  await assert.rejects(m.q(`update voto.pase set qr='nuevo' where id=$1`, [p])); await assert.rejects(m.q(`update voto.pase set id='otro' where id=$1`, [p]));
  await m.q(`update voto.pase set correo='A@x.co' where id=$1`, [p]); assert.equal(await m.qrDe(p), qr);
});
test('todo QR que sale lo lee la puerta, y es el mismo en las dos billeteras', async () => {
  const m = await mundo(), vistos = new Set(); m.hora('10T18:50');
  for (let i = 0; i < 40; i++) {
    const p = await m.sacar(`q${i}@x.co`), qr = await m.qrDe(p), { codigo } = para(qr, 'uno'); vistos.add(codigo); assert.equal(para(qr, 'muestra'), null);
    assert.equal(contenido({ pase: p, qr, correo: 'x' }).barcodes[0].message, qr); assert.equal(objeto('1', { pase: p, qr }).barcode.value, qr);
    assert.equal((await m.subir(m.ana.token, [{ qr, funcion: 'f1', hora: +H('10T18:50') }])).resultados[0].estado, 'ok');
  }
  assert.equal(vistos.size, 40);
});
test('un QR que la puerta no leería no llega a existir', async () => {
  const m = await mundo(), meter = (id, qr) => m.q('insert into voto.pase(id,correo,correo_norm,creado,qr) values($1,$1,$1,now(),$2)', [id, qr]);
  // El del 24 dic: un pase de muestra con un código sin la marca. Y al revés, y uno que el lector no sabe leer.
  for (const [id, qr] of [['muestra-x', 'a'.repeat(32)], ['persona', 'muestra-1'], ['raro', 'con|barra'], ['largo', 'a'.repeat(65)]]) await assert.rejects(meter(id, qr), /qr_legible/);
  // Aunque la base lo dejara pasar, no se entrega. En la base real el servidor no tiene permiso ni para probarlo.
  if (POSTGRES) return assert.rejects(m.q('alter table voto.pase drop constraint qr_legible'), /must be owner/);
  await m.q('alter table voto.pase drop constraint qr_legible'); await meter('muestra-x', 'a'.repeat(32)); await assert.rejects(m.qrDe('muestra-x'), /no se entrega/);
});
test('los QR de hoy se siguen leyendo aunque cambie el programa', () => {
  // Uno de verdad, con su clave pública de prueba. Si esta prueba falla, las tarjetas ya guardadas dejarían de servir: no se cambia el dato, se arregla el lector.
  const x = leer('OV2|k1|f1b75cb9b78baa8c743ffc78c9302646|eRyDYgsZVT4s7a15ijieLy8J1xEwOss2qF6JTcq8CH6ZPp_O4LnZuhwZJCYHG-EKwohVqCv-Ea3k2hA1OhAkCA'), llave = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEABV96kji1y6/ROz631/BSPHxCt8DFuloLfFiqFLwO/eU=', 'base64'), format: 'der', type: 'spki' });
  assert.ok(x && crypto.verify(null, Buffer.from(x.base), llave, Buffer.from(x.firma, 'base64url')));
});
test('con otra clave no se entrega ni se rechaza ningún QR', { skip: POSTGRES && 'solo del computador' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), llaves = llavesNuevas();
  try {
    const a = await abrir({ dir, llaves }); await a.q(`insert into voto.pase values('1','a','a',now())`); const qr = await a.qrDe('1'); await a.db.close();
    const b = await abrir({ dir, llaves: llavesNuevas() }); await assert.rejects(b.qrDe('1'), /clave de los QR/); await assert.rejects(b.leerQr(qr), /clave de los QR/); await b.db.close();
    const c = await abrir({ dir, llaves }); assert.equal(await c.qrDe('1'), qr); await c.db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('escanear dos veces el mismo pase cuenta una', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T18:50');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T18:50')).estado, 'ok');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T18:51')).estado, 'repetido');
  assert.equal((await m.coordinador()).funciones.find(f => f.id === 'f1').escaneos, 1);
});
test('pase creado después de la entrada no sirve, ni con la hora falsificada', async () => {
  const m = await mundo(); m.hora('10T20:00');
  const p = await m.sacar('tarde@x.co');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:05')).estado, 'no');
  m.hora('10T21:30');
  assert.equal((await m.voto(p, 'f1', 5)).error, 'sin_entrada');
});
test('fuera de horario o en puerta ajena queda por revisar; sin ninguna entrada buena, la función no suma', async () => {
  const m = await mundo(), [p, r] = await m.pases(2); m.hora('10T20:00');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:45')).estado, 'revisar');
  assert.equal((await m.escanear(m.beto, 'f1', r, '10T19:00')).estado, 'revisar');
  const motivo = async () => (await m.coordinador()).funciones.find(f => f.id === 'f1').motivo;
  assert.equal(await motivo(), 'escaneos por revisar');
  await m.resolver(p, 'f1', true); assert.equal(await motivo(), null, 'con una buena, la otra duda ya no frena');
  await m.resolver(r, 'f1', false); assert.equal(await motivo(), null);
});
test('el voto abre 10 min antes del fin programado y cierra al mediodía siguiente', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T19:10');
  await m.escanear(m.ana, 'f1', p, '10T19:10'); // fin programado 20:30, abre 20:20 aunque haya entrado tarde
  m.hora('10T20:19'); assert.equal((await m.voto(p, 'f1', 4)).error, 'cerrado_aun');
  m.hora('10T20:20'); assert.deepEqual(await m.voto(p, 'f1', 4), { ok: true, pendiente: false });
  m.hora('11T11:59'); assert.ok((await m.voto(p, 'f1', 2)).ok);
  m.hora('11T12:00'); assert.equal((await m.voto(p, 'f1', 5)).error, 'cerrado');
  assert.deepEqual((await m.q('select puntaje from voto.voto')), [{ puntaje: 2 }]);
});
test('obra muy corta: el voto no abre antes de que cierre la entrada', async () => {
  const m = await mundo(); for (const [f, d] of [['c12', 12], ['c30', 30], ['c31', 31]]) await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,'A','S',$2,$3)`, [f, H('10T19:00'), d]);
  for (const [f, h] of [['c12', '10T19:20'], ['c30', '10T19:20'], ['c31', '10T19:21']]) assert.equal(+(await m.uno('select voto.abre($1) a', [f])).a, +H(h));
});
test('función que cruza la medianoche cierra al mediodía del día siguiente a su inicio', async () => {
  const m = await mundo();
  assert.equal(+(await m.uno(`select voto.cierra('f3') c`)).c, +H('11T12:00'));
});
test('voto pendiente: cuenta si el escaneo sin señal llega antes de las 18:00', async () => {
  const m = await mundo(), [p, r] = await m.pases(2);
  m.hora('10T22:00');
  assert.equal((await m.voto(p, 'f1', 5)).pendiente, true); await m.voto(r, 'f1', 5);
  m.hora('11T17:59'); assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:00')).estado, 'ok');
  m.hora('11T18:01'); assert.equal((await m.escanear(m.ana, 'f1', r, '10T19:00')).motivo, 'tarde');
});
test('misma obra dos veces: vale la primera función en que votó', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T19:00');
  await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('10T22:00'); await m.voto(p, 'f1', 3);
  m.hora('11T15:00'); await m.escanear(m.ana, 'f4', p, '11T15:00'); m.hora('11T18:00');
  assert.equal((await m.voto(p, 'f4', 5)).error, 'ya_voto_obra');
  assert.equal((await m.q('select * from voto.voto')).length, 1);
});
test('un enlace alterado no vota; puntajes raros tampoco', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), r = await m.sacar('b@x.co');
  m.hora('10T22:00');
  assert.equal((await m.votar(m.boleta(p, 'f1').replace(p, r), 5)).error, 'enlace');
  for (const n of [0, 6, 2.5, '5', null]) assert.equal((await m.voto(p, 'f1', n)).error, 'puntaje');
});
test('lector en la función equivocada: otra obra anula y reabre; misma obra conserva', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T19:00');
  await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('10T22:00'); await m.voto(p, 'f1', 5);
  m.hora('11T13:00');
  assert.deepEqual(await m.reasignar(m.ana.id, 'f1', 'f2'), { ok: true, escaneos: 1, votos_anulados: 1, votos_recuperados: 0 });
  assert.equal((await m.voto(p, 'f1', 5)).error, 'cerrado');
  assert.deepEqual(await m.voto(p, 'f2', 2), { ok: true, pendiente: false }, 'reabierto 24 h');
  const n = await mundo(), k = await n.sacar('a@x.co'); n.hora('10T19:00');
  await n.escanear(n.ana, 'f1', k, '10T19:00'); n.hora('10T22:00'); await n.voto(k, 'f1', 5);
  await n.q(`insert into voto.funcion values('f5','A','T',$1,90)`, [H('10T19:00')]);
  assert.equal((await n.reasignar(n.ana.id, 'f1', 'f5')).votos_anulados, 0);
  assert.equal((await n.q('select funcion from voto.voto'))[0].funcion, 'f5');
});
test('recordatorio: uno por persona con todo lo que falta, a las 9, solo a quien entró y no votó, nunca repetido', async () => {
  const v = [], m = await mundo({ recordatorios: true, pausa: 0, url: 'https://v.test', recordar: async (...x) => { v.push(x); return true; } }), [p, r, z] = await m.pases(3); m.hora('10T19:00');
  for (const x of [p, r]) { await m.escanear(m.ana, 'f1', x, '10T19:00'); await m.escanear(m.beto, 'f2', x, '10T19:00'); }
  m.hora('10T21:10'); assert.equal(await m.avisar(), 0, 'no escribe de noche'); await m.voto(p, 'f1', 4); await m.voto(p, 'f2', 4);
  m.hora('11T08:59'); assert.equal(await m.avisar(), 0);
  m.hora('11T09:00'); assert.equal(await m.avisar(), 1); assert.equal(await m.avisar(), 0);
  assert.equal(v.length, 1); const [para, obras, hasta] = v[0]; assert.equal(para, 'p1@x.co'); assert.equal(hasta, 'hoy al mediodía'); assert.deepEqual(obras.map(o => o.titulo), ['Obra A', 'Obra B']);
  assert.ok((await m.votar(obras[0].enlace.split('#')[1], 5)).ok, 'el enlace vota'); assert.ok(z);
  assert.equal((await m.q('select 1 from voto.mensaje where enlace is not null')).length, 0, 'el enlace de una persona real no queda en la base');
});
test('recordatorio: la misma obra vista dos veces va una vez, y tarde ya no sale', async () => {
  const v = [], m = await mundo({ recordatorios: true, pausa: 0, recordar: async (...x) => { v.push(x); return true; } }), [p, r] = await m.pases(2);
  await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) values('f5','A','T',$1,30)`, [H('10T21:00')]); const eva = await m.invitar('Eva', ['f5']);
  m.hora('10T19:00'); await m.escanear(m.ana, 'f1', p, '10T19:00'); await m.escanear(m.beto, 'f2', r, '10T19:00'); m.hora('10T21:00'); await m.escanear(eva, 'f5', p, '10T21:00');
  await m.q(`update voto.funcion set cancelada=true where id='f2'`); m.hora('11T09:30'); assert.equal(await m.avisar(), 1); assert.equal(v[0][1].length, 1);
  await m.q(`update voto.funcion set cancelada=false where id='f2'`); m.hora('11T11:46'); assert.equal(await m.avisar(), 0);
});
test('recordatorio: deja lugar para los códigos', async () => {
  const con = async limites => { const m = await mundo({ recordatorios: true, pausa: 0, limites, recordar: async () => true }), ps = await m.pases(4); m.hora('10T19:00'); for (const p of ps) await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('11T09:00'); return m; };
  const a = await con({ recordatorios: 3 }); assert.equal(await a.avisar(), 3); assert.equal(await a.avisar(), 0);
  const b = await con({ dia: 5 }); for (let i = 0; i < 3; i++) assert.ok((await b.pedirCodigo(`n${i}@x.co`)).ok); assert.equal(await b.avisar(), 2); assert.equal((await b.pedirCodigo('n9@x.co')).error, 'limite');
});
test('recordatorio: una dirección mala no se repite; con el envío caído, queda todo para después', async () => {
  let mal = x => x === 'p0@x.co'; const v = [], m = await mundo({ recordatorios: true, pausa: 0, recordar: async (...x) => { v.push(x); return !mal(x[0]); } }), ps = await m.pases(5); m.hora('10T19:00');
  for (const p of ps) await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('11T09:00');
  mal = () => true; assert.equal(await m.avisar(), 0); assert.equal(v.length, 3); assert.equal((await m.q(`select 1 from voto.mensaje where tipo='recordatorio'`)).length, 0);
  assert.equal((await m.q('select 1 from voto.pedido where hora>=$1', [H('11T00:00')])).length, 0, 'lo que no salió no gasta cupo');
  const marca = v[0][3]; mal = x => x === 'p0@x.co'; m.hora('11T09:05'); assert.equal(await m.avisar(), 4); assert.equal(await m.avisar(), 0); assert.equal(v.length, 8); assert.ok(v.slice(3).some(x => x[3] === marca), 'misma marca al repetir');
});
test('recordatorio: apagado no hace nada; los emails inventados quedan en el coordinador', async () => {
  for (const [recordatorios, n] of [[false, 0], [true, 1]]) { const m = await mundo({ recordatorios, recordar: async () => assert.fail('no sale') }), p = await m.sacar('a@ejemplo.test'); m.hora('10T19:00'); await m.escanear(m.ana, 'f1', p, '10T19:00');
    m.hora('11T09:00'); assert.equal(await m.avisar(), n); const x = await m.q(`select texto,enlace from voto.mensaje where tipo='recordatorio'`); assert.equal(x.length, n); if (n) assert.match(x[0].enlace, /votar\.html#/); }
});
test('hasta cuándo se vota, en palabras', () => {
  const p = (a, b) => plazo(H(a), H(b)).replace(/\s/g, ' '); assert.equal(p('11T12:00', '11T09:00'), 'hoy al mediodía'); assert.equal(p('12T12:00', '11T23:30'), 'mañana al mediodía');
  assert.equal(p('11T21:15', '11T09:00'), 'hoy a las 9:15 p. m.'); assert.equal(p('12T13:05', '11T09:00'), 'mañana a la 1:05 p. m.');
});
const enBogota = t => new Date(+t - 5 * 3600e3).toISOString().slice(8, 16);
test('acta: oculta hasta el final, y una entrada sin revisar deja afuera solo ese voto', async () => {
  const m = await mundo(), [duda, ...ps] = await m.pases(7);
  await m.q(`update voto.funcion set cancelada=true where id in('f3','f4')`);
  m.hora('10T19:00');
  for (const p of ps) { await m.escanear(m.ana, 'f1', p, '10T19:00'); await m.escanear(m.beto, 'f2', p, '10T19:00'); }
  m.hora('10T22:00');
  for (const p of ps) { await m.voto(p, 'f1', 4); await m.voto(p, 'f2', 5); }
  assert.equal((await m.acta()).listo, false);
  assert.ok(!JSON.stringify(await m.coordinador()).includes('promedio'));
  assert.equal((await m.escanear(m.ana, 'f2', duda, '10T19:00')).estado, 'revisar');
  assert.ok((await m.voto(duda, 'f2', 1)).pendiente);
  const c = +(await m.uno(`select voto.cierre_general('p') c`)).c; m.hora(enBogota(c - 6e4)); assert.equal((await m.acta()).listo, false, 'una hora más para revisar dudosos');
  m.hora(enBogota(c));
  const a = await m.acta(); assert.equal(a.listo, true);
  const [A, B] = ['Obra A', 'Obra B'].map(o => a.obras.find(x => x.obra === o));
  assert.equal(A.votos, 6); assert.equal(A.puesto, 2);
  assert.deepEqual([B.votos, B.promedio, B.puesto], [6, 5, 1], 'los seis votos buenos cuentan y el dudoso no');
  const f2 = a.funciones.find(f => f.funcion === 'f2'); assert.deepEqual([f2.no_suma, f2.escaneos, f2.por_revisar], [null, 6, 1]);
  assert.equal((await m.resolver(duda, 'f2', true)).error, 'acta cerrada', 'nadie cambia nada después de ver el acta');
});
test('acta: se guarda una sola vez, y todo cambio en los votos queda anotado', async () => {
  const m = await mundo(), ps = await m.pases(6); await m.q(`update voto.funcion set cancelada=true,inicio=(select inicio from voto.funcion where id='f1') where id in('f3','f4')`); m.hora('10T19:00');
  for (const p of ps) await m.escanear(m.ana, 'f1', p, '10T19:00');
  m.hora('10T22:00'); for (const p of ps) await m.voto(p, 'f1', 5); await m.voto(ps[0], 'f1', 4); await m.voto(ps[0], 'f1', 5);
  const anotado = await m.q(`select accion,antes->>'puntaje' de,despues->>'puntaje' a,quien from voto.historial where tabla='voto' and coalesce(despues,antes)->>'pase'=$1 order by id`, [ps[0]]);
  assert.deepEqual(anotado.map(x => [x.accion, x.de, x.a]), [['INSERT', null, '5'], ['UPDATE', '5', '4'], ['UPDATE', '4', '5']]); assert.ok(anotado[0].quien);
  assert.ok(!/x\.co/.test(JSON.stringify(await m.q('select * from voto.historial'))), 'sin emails');
  const intacta = async () => (await m.uno(`select voto.acta_intacta('p') r`)).r; assert.equal(await intacta(), null);
  m.hora('11T18:59'); await m.coordinador(); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 0, 'nada se guarda antes de cerrar');
  m.hora('11T19:00'); await m.coordinador(); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 1, 'se guarda al cerrar, aunque nadie la abra');
  const { intacta: bien, ...a } = await m.acta(), igual = async () => { const { intacta: i, ...x } = await m.acta(); assert.deepEqual(x, a, 'el acta no se mueve'); return i; }; assert.equal(bien, true); assert.match(a.huella, /^[0-9a-f]{64}$/); assert.equal(await intacta(), true);
  // Alguien con la base en la mano baja todos los votos después del cierre.
  await m.q(`update voto.voto set puntaje=1`); assert.equal(await igual(), false, 'y se nota');
  assert.equal((await m.q(`select 1 from voto.historial where tabla='voto' and accion='UPDATE' and despues->>'puntaje'='1'`)).length, 6);
  // Tampoco se borra ni se corrige lo guardado, ni corriendo la hora de la función.
  await m.q(`update voto.festival set prueba=false`); await m.q(`update voto.funcion set inicio=inicio+interval '5 days' where id='f1'`); await igual();
  for (const x of ['truncate voto.historial', 'delete from voto.acta_cerrada', `update voto.acta_cerrada set huella='x'`, 'delete from voto.historial', `update voto.historial set quien='x'`]) await assert.rejects(m.q(x), /no se cambia|permission denied/);
});
test('acta: guardada, ya no entra nada; un aviso la guarda sin que nadie abra el panel; reabrirla no borra la anterior', async () => {
  const m = await mundo(), [p, r] = await m.pases(2); m.hora('10T19:00'); for (const x of [p, r]) await m.escanear(m.ana, 'f1', x, '10T19:00');
  await m.escanear(m.beto, 'f1', r, '10T19:00'); m.hora('10T22:00'); await m.voto(p, 'f1', 4); m.hora('12T23:00'); await m.avisar(); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 1);
  // Pedidos que miraron su reloj antes del cierre y llegan después.
  m.hora('10T22:00'); assert.equal((await m.voto(r, 'f1', 5)).error, 'cerrado'); assert.equal((await m.escanear(m.ana, 'f2', r, '10T19:00')).motivo, 'tarde'); assert.equal((await m.resolver(r, 'f1', true)).error, 'acta cerrada'); assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).error, 'acta cerrada'); assert.equal((await m.deshacer(1)).error, 'acta cerrada');
  assert.equal((await m.acta()).intacta, true);
  if (POSTGRES) return; // reabrir es de quien administra la base
  await m.q(`insert into voto.acta_reabierta(festival,version,porque,hasta) values('p',1,'prueba',$1)`, [H('13T12:00')]); assert.ok((await m.voto(r, 'f1', 5)).ok);
  m.hora('13T11:59'); await m.avisar(); assert.equal((await m.acta()).listo, false, 'queda abierta hasta el plazo'); m.hora('13T12:00'); await m.avisar();
  assert.deepEqual(await m.q('select version from voto.acta_cerrada order by 1'), [{ version: 1 }, { version: 2 }]); assert.equal((await m.acta()).intacta, true);
});
test('acta: la tarea la guarda sola al cerrar, y un festival que falla no deja a los demás sin la suya', { skip: POSTGRES && 'solo del computador' }, async () => {
  const m = await mundo(), correr = async h => +(await m.q('select voto.guardar_actas($1) n', [H(h)]))[0].n, hay = async () => (await m.q('select festival from voto.acta_cerrada order by 1')).map(x => x.festival);
  await m.q(`insert into voto.festival(id,nombre,tz,m,minimo) values('a','Rota','America/Bogota',10,1)`); await m.q(`insert into voto.obra(id,titulo,direccion,festival) values('oa','O','D','a')`); await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) values('fa','oa','S',$1,90)`, [H('10T19:00')]);
  await m.q(`create function public.falla() returns trigger language plpgsql as $$ begin raise exception 'rota'; end $$`); await m.q(`create trigger falla before insert on voto.acta_cerrada for each row when (new.festival='a') execute function public.falla()`);
  const cierre = (await m.q(`select voto.cierre_general('p') c`))[0].c, [p] = await m.pases(1); assert.equal(+(await m.q('select voto.guardar_actas($1) n', [cierre]))[0].n, 0, 'sin votos no guarda un acta vacía');
  for (const [o, f] of [['oa', 'fa'], ...(await m.q(`select obra,id from voto.funcion where id='f1'`)).map(x => [x.obra, x.id])]) await m.q('insert into voto.voto values($1,$2,$3,4,$4)', [p, o, f, H('10T22:00')]);
  await m.q(`insert into voto.festival(id,nombre,tz,m,minimo) values('0','Sin zona','Nada/Nada',10,1)`); await m.q(`insert into voto.obra(id,titulo,direccion,festival) values('o0','O','D','0')`); await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) values('f0','o0','S',$1,90)`, [H('10T19:00')]); assert.equal(await correr('10T23:00'), 0, 'nada antes de cerrar'); assert.deepEqual(await hay(), []);
  assert.equal(+(await m.q('select voto.guardar_actas($1) n', [cierre]))[0].n, 1); assert.deepEqual(await hay(), ['p']);
  await m.q('drop trigger falla on voto.acta_cerrada'); assert.equal(+(await m.q('select voto.guardar_actas($1) n', [cierre]))[0].n, 1, 'la que falló entra en la vuelta siguiente'); assert.equal(+(await m.q('select voto.guardar_actas($1) n', [cierre]))[0].n, 0, 'ninguna se guarda dos veces'); assert.deepEqual(await hay(), ['a', 'p']);
});
test('acta: un programa malo que cancela lo que falta no la guarda antes de tiempo', async () => {
  const m = await mundo(); await m.q(`update voto.funcion set cancelada=true where id in('f3','f4')`); m.hora('11T19:00');
  assert.equal((await m.acta()).listo, false, 'espera también a las canceladas'); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 0);
  m.hora('12T23:00'); await m.acta(); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 0, 'sin ningún voto no se guarda, tampoco al abrirla');
  const [p] = await m.pases(1); await m.q(`insert into voto.voto values($1,'A','f1',4,$2)`, [p, H('10T22:00')]); await m.acta(); assert.equal((await m.q('select 1 from voto.acta_cerrada')).length, 1);
});
test('acta: con funciones a la misma hora, sigue intacta aunque la base cambie de camino', { skip: POSTGRES && 'solo del computador' }, async () => {
  const m = await mundo(); for (let i = 0; i < 64; i++) await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,'A',$1,$2,30)`, [`z${i * 37 % 64}`, H('10T21:00')]);
  const [p] = await m.pases(1); await m.q(`insert into voto.voto values($1,'A','f1',4,$2)`, [p, H('10T22:00')]); m.hora('12T23:00'); await m.acta(); await m.db.exec('analyze'); assert.equal((await m.acta()).intacta, true); await m.db.exec('set enable_seqscan=off'); assert.equal((await m.acta()).intacta, true);
});
test('acta: con menos de cinco votos no se muestra ninguna cifra', async () => {
  const m = await mundo(), ps = await m.pases(4);
  await m.q(`update voto.funcion set cancelada=true where id<>'f1'`); m.hora('10T19:00');
  for (const p of ps) await m.escanear(m.ana, 'f1', p, '10T19:00');
  m.hora('10T22:00'); for (const p of ps) await m.voto(p, 'f1', 5);
  m.hora(enBogota((await m.uno(`select voto.cierre_general('p') c`)).c));
  const x = (await m.acta()).obras.find(o => o.obra === 'Obra A');
  assert.deepEqual([x.votos, x.promedio, x.ajustado, x.puesto], [null, null, null, null]);
});
test('función cancelada: ni escaneo ni voto', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co');
  await m.q(`update voto.funcion set cancelada=true where id='f1'`); m.hora('10T19:00');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:00')).estado, 'no');
  m.hora('10T22:00'); assert.equal((await m.voto(p, 'f1', 5)).error, 'cancelada');
});
const escaneo = (m, p, f) => m.uno('select estado,motivo from voto.escaneo where pase=$1 and funcion=$2', [p, f]);
test('mover pases: lo que estaba por revisar sigue por revisar', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T20:00');
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:45')).estado, 'revisar');
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).escaneos, 1);
  assert.deepEqual(await escaneo(m, p, 'f2'), { estado: 'revisar', motivo: 'fuera de horario' });
  assert.equal((await m.coordinador()).funciones.find(f => f.id === 'f2').por_revisar, 1);
  assert.ok((await m.resolver(p, 'f2', true)).ok);
});
test('mover pases: no revive uno rechazado en la función de destino, ni lo mueve desde el origen', async () => {
  const m = await mundo(), [p, r] = await m.pases(2); m.hora('10T20:00');
  await m.escanear(m.ana, 'f1', p, '10T19:00'); await m.escanear(m.beto, 'f2', p, '10T19:45'); await m.resolver(p, 'f2', false);
  await m.escanear(m.ana, 'f1', r, '10T19:45'); await m.resolver(r, 'f1', false);
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).escaneos, 1);
  assert.equal((await escaneo(m, p, 'f2')).estado, 'no');
  assert.equal((await escaneo(m, r, 'f1')).estado, 'no'); assert.equal(await escaneo(m, r, 'f2'), undefined);
});
test('mover pases: uno dudoso no baja al que ya estaba bien en el destino', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T20:00');
  await m.escanear(m.ana, 'f1', p, '10T19:45'); await m.escanear(m.beto, 'f2', p, '10T19:00');
  await m.reasignar(m.ana.id, 'f1', 'f2');
  assert.equal((await escaneo(m, p, 'f2')).estado, 'ok');
});
test('mover pases de vuelta devuelve los votos, sin pisar uno más nuevo', async () => {
  const m = await mundo(), [p, r] = await m.pases(2), notas = () => m.q('select pase,obra,funcion,puntaje from voto.voto order by puntaje'); m.hora('10T19:00');
  for (const x of [p, r]) await m.escanear(m.ana, 'f1', x, '10T19:00');
  m.hora('10T22:00'); await m.voto(p, 'f1', 5); await m.voto(r, 'f1', 4);
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).votos_anulados, 2);
  assert.deepEqual(await notas(), []);
  await m.voto(p, 'f2', 1); assert.deepEqual(await m.voto(r, 'f1', 3), { error: 'corregida' }, 'con la pantalla de antes ya no se vota la obra equivocada');
  await m.q(`insert into voto.voto values($1,'A','f1',3,$2)`, [r, H('10T22:05')]); // r tiene un voto más nuevo de la obra A
  assert.deepEqual(await m.reasignar(m.ana.id, 'f2', 'f1'), { ok: true, escaneos: 2, votos_anulados: 1, votos_recuperados: 1 });
  assert.deepEqual(await notas(), [{ pase: r, obra: 'A', funcion: 'f1', puntaje: 3 }, { pase: p, obra: 'A', funcion: 'f1', puntaje: 5 }]);
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f2')).votos_recuperados, 1, 'el voto de la otra obra tampoco se perdió');
});
test('corregir: si el voluntario olvidó cambiar de función, los pases buenos de antes se quedan', async () => {
  const m = await mundo(), [p, r] = await m.pases(2);
  await m.q(`insert into voto.funcion values('f6','B','S',$1,90)`, [H('10T21:30')]); await m.q(`insert into voto.asignacion values($1,'f6')`, [m.ana.id]);
  m.hora('10T21:40'); await m.escanear(m.ana, 'f1', p, '10T19:00'); assert.equal((await m.escanear(m.ana, 'f1', r, '10T21:30')).estado, 'revisar');
  const x = (await m.coordinador({ vol: m.ana.id, de: 'f1' })).corregibles.find(y => y.de === 'f1' && y.a === 'f6'); assert.deepEqual([x.total, x.pases], [2, 1]);
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f6')).escaneos, 1);
  assert.equal((await escaneo(m, p, 'f1')).estado, 'ok');
  assert.deepEqual(await escaneo(m, r, 'f6'), { estado: 'ok', motivo: 'reasignado' }, 'a su hora y en su puerta ya no hay duda');
});
test('deshacer deja todo como estaba y no toca lo que el voluntario ya tenía bien', async () => {
  const m = await mundo(), [p, r, s] = await m.pases(3); await m.q(`insert into voto.asignacion values($1,'f2')`, [m.ana.id]); m.hora('10T19:05');
  await m.escanear(m.ana, 'f1', p, '10T19:00'); await m.escanear(m.ana, 'f1', r, '10T19:00');
  await m.escanear(m.ana, 'f2', s, '10T19:05'); await m.escanear(m.ana, 'f2', r, '10T19:05');
  m.hora('10T22:00'); await m.voto(p, 'f1', 5); await m.voto(s, 'f2', 2); await m.voto(r, 'f2', 3);
  const foto = async () => [await m.q('select * from voto.voto order by pase,obra'), await m.q('select pase,funcion,voluntario,hora,estado,motivo,decidido from voto.escaneo order by pase,funcion')];
  const antes = await foto(); await m.reasignar(m.ana.id, 'f1', 'f2'); await m.voto(p, 'f2', 1);
  const { id } = (await m.coordinador()).correccion; assert.equal((await m.deshacer(id + 1)).error, 'ya cambió');
  m.hora('10T22:30'); assert.deepEqual(await m.deshacer(id), { ok: true, escaneos: 2 }); assert.deepEqual(await foto(), antes);
  assert.equal((await m.deshacer(id)).error, 'ya cambió'); assert.equal((await m.coordinador()).correccion, null);
  m.hora('11T12:20'); assert.deepEqual(await m.voto(r, 'f1', 4), { ok: true, pendiente: false }, 'recupera la media hora del error');
  m.hora('11T12:31'); assert.equal((await m.voto(r, 'f1', 5)).error, 'cerrado');
  await m.reasignar(m.ana.id, 'f1', 'f2'); assert.equal((await m.q(`select puntaje from voto.voto where pase=$1 and funcion='f2'`, [p]))[0].puntaje, 1, 'lo votado en la otra obra quedó guardado');
});
test('deshacer no borra una entrada bien escaneada después de la corrección', async () => {
  // Escaneada fuera de hora en f1, movida por error a f2, y en f2 la escanean bien: al deshacer, sigue en f2 y puede votar.
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T17:00'); await m.escanear(m.ana, 'f1', p, '10T17:00');
  assert.equal((await escaneo(m, p, 'f1')).estado, 'revisar'); m.hora('10T17:30');
  assert.ok((await m.reasignar(m.ana.id, 'f1', 'f2')).ok); assert.equal((await escaneo(m, p, 'f2')).estado, 'revisar');
  m.hora('10T19:05'); assert.equal((await m.escanear(m.beto, 'f2', p, '10T19:05')).estado, 'ok');
  m.hora('10T20:20'); assert.ok((await m.voto(p, 'f2', 5)).ok);
  assert.ok((await m.deshacer((await m.coordinador()).correccion.id)).ok);
  assert.equal((await escaneo(m, p, 'f2')).estado, 'ok'); assert.deepEqual(await m.q('select funcion,puntaje from voto.voto'), [{ funcion: 'f2', puntaje: 5 }]);
});
test('deshacer en la misma obra conserva la nota más nueva', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); await m.q(`insert into voto.funcion values('f5','A','T',$1,90)`, [H('10T19:00')]); m.hora('10T19:00');
  await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('10T22:00'); await m.voto(p, 'f1', 5); await m.reasignar(m.ana.id, 'f1', 'f5'); await m.voto(p, 'f5', 2);
  await m.deshacer((await m.coordinador()).correccion.id);
  assert.deepEqual(await m.q('select funcion,puntaje from voto.voto'), [{ funcion: 'f1', puntaje: 2 }]);
});
test('un pase rechazado por la coordinación no vuelve a valer con otro escaneo', async () => {
  const m = await mundo(), [p, r] = await m.pases(2); m.hora('10T20:00');
  for (const x of [p, r]) await m.escanear(m.ana, 'f1', x, '10T19:45');
  await m.resolver(p, 'f1', false);
  assert.equal((await m.escanear(m.ana, 'f1', p, '10T19:00')).estado, 'repetido');
  assert.equal((await escaneo(m, p, 'f1')).estado, 'no');
  assert.equal((await m.escanear(m.ana, 'f1', r, '10T19:00')).estado, 'ok', 'sin decisión, el escaneo bueno sí lo arregla');
  m.hora('10T22:00'); assert.equal((await m.voto(p, 'f1', 5)).error, 'sin_entrada');
});
test('una base que ya existía recibe las reglas nuevas sin perder datos', { skip: POSTGRES && 'solo del computador' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), llaves = llavesNuevas();
  try {
    const a = await abrir({ dir, llaves });
    await a.q(`insert into voto.festival values('p','P','America/Bogota',10,5)`);
    await a.db.exec(`insert into voto.obra values('o','O','D','p'); alter table voto.obra drop column festival cascade; create unique index festival_unico on voto.festival((true)); alter table voto.pase drop column qr cascade; insert into voto.pase values('1','a','a',now()),('2','b','b',now()); drop table if exists voto.voto_anulado; alter table voto.escaneo drop column if exists decidido;
      create or replace function voto.escanear(p_vol text, p_funcion text, p_pase text, p_hora timestamptz, p_ahora timestamptz) returns jsonb language sql as $$ select '{"estado":"vieja"}'::jsonb $$;`);
    await a.db.close();
    const b = await abrir({ dir, llaves });
    assert.equal((await b.q('select * from voto.festival')).length, 1);
    assert.equal((await b.uno(`select voto.escanear('x','x','x',now(),now()) r`)).r.motivo, 'desconocido');
    assert.deepEqual(await b.q('select id,festival from voto.obra'), [{ id: 'o', festival: 'p' }]);
    assert.deepEqual(await b.q('select * from voto.voto_anulado'), []); await b.q('select decidido from voto.escaneo');
    assert.equal((await b.q('select distinct qr from voto.pase')).length, 2);
    await b.db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('corregir con horarios cruzados: solo se mueve el tramo elegido', async () => {
  const m = await mundo(), [p, r, s] = await m.pases(3); await m.q(`insert into voto.funcion values('f7','B','S',$1,90)`, [H('10T19:05')]); m.hora('10T19:10');
  await m.escanear(m.ana, 'f1', p, '10T18:55'); await m.escanear(m.ana, 'f1', r, '10T19:02'); await m.escanear(m.ana, 'f1', s, '10T19:08');
  const x = (await m.coordinador({ vol: m.ana.id, de: 'f1' })).corregibles.find(y => y.de === 'f1' && y.a === 'f7'); assert.equal(x.dudoso, true); assert.equal(x.horas.length, 3);
  assert.equal((await m.reasignar(m.ana.id, 'f1', 'f7', +H('10T19:02'), +H('10T19:02') + 59999)).escaneos, 1);
  assert.ok(await escaneo(m, r, 'f7')); assert.equal((await escaneo(m, p, 'f1')).estado, 'ok'); assert.equal((await escaneo(m, s, 'f1')).estado, 'ok');
  await m.deshacer((await m.coordinador()).correccion.id); assert.equal((await escaneo(m, r, 'f1')).estado, 'ok');
});
test('la obra ya votada en otra función lo dice en el pase y en la boleta', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T19:00'); await m.escanear(m.ana, 'f1', p, '10T19:00'); m.hora('10T22:00'); await m.voto(p, 'f1', 4);
  m.hora('11T15:00'); await m.escanear(m.ana, 'f4', p, '11T15:00'); m.hora('11T18:00');
  assert.deepEqual((await m.verPase(p)).funciones.map(f => [f.id, f.puntaje, f.en_otra]), [['f1', 4, false], ['f4', 4, true]]);
  const b = await m.verBoleta(m.boleta(p, 'f4')); assert.deepEqual([b.puntaje, b.en_otra, b.entrada], [4, true, 'ok']); assert.equal((await m.voto(p, 'f4', 1)).error, 'ya_voto_obra');
});
test('una entrada por revisar se ve en el QR, deja votar y cuenta al aceptarla; rechazada, lo dice', async () => {
  const m = await mundo(), [p, r, s] = await m.pases(3), ve = async x => (await m.verPase(x)).funciones.map(f => [f.id, f.estado, f.puntaje, f.entrada]);
  m.hora('10T19:30'); for (const x of [p, r]) assert.equal((await m.escanear(m.beto, 'f1', x, '10T19:00')).estado, 'revisar');
  assert.deepEqual(await ve(p), [['f1', 'espera', null, 'revisar']]); assert.deepEqual(await ve(s), [], 'sin escaneo no aparece nada');
  m.hora('10T21:30'); for (const x of [p, r]) assert.deepEqual(await m.votar((await m.verPase(x)).funciones[0].boleta, 4, await m.sesionDe(x)), { ok: true, pendiente: true });
  assert.deepEqual(await ve(p), [['f1', 'abierta', 4, 'revisar']]);
  await m.resolver(p, 'f1', true); await m.resolver(r, 'f1', false);
  assert.deepEqual(await ve(p), [['f1', 'abierta', 4, 'ok']]); assert.deepEqual(await ve(r), [['f1', 'abierta', 4, 'no']]); assert.equal((await m.voto(r, 'f1', 5)).error, 'sin_entrada');
  m.hora('12T23:00'); assert.equal((await m.acta()).funciones.find(f => f.funcion === 'f1').escaneos, 1, 'solo suma la aceptada');
});
test('un voto hecho en otra función sin entrada sí se puede mover: no se bloquea', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'); m.hora('10T22:00'); assert.equal((await m.voto(p, 'f1', 4)).pendiente, true);
  assert.deepEqual([(await m.verBoleta(m.boleta(p, 'f1'))).puntaje, (await m.verBoleta(m.boleta(p, 'f1'))).entrada], [4, null], 'lo que falta confirmar se sabe al recargar');
  m.hora('11T15:00'); await m.escanear(m.ana, 'f4', p, '11T15:00'); m.hora('11T18:00');
  assert.equal((await m.verPase(p)).funciones.find(f => f.id === 'f4').en_otra, false); assert.deepEqual(await m.voto(p, 'f4', 2), { ok: true, pendiente: false });
});
test('los emails con códigos solo se ven en modo prueba', async () => {
  const m = await mundo(); await m.sacar('a@x.co');
  assert.deepEqual((await m.coordinador()).mensajes, []); assert.ok((await m.coordinador({ prueba: true, controles: true })).mensajes.length > 0);
});
test('voluntario dado de baja: lo que suba queda por revisar y no suma solo', async () => {
  const m = await mundo(), [p, r] = await m.pases(2); m.hora('10T18:55'); assert.equal((await m.escanear(m.ana, 'f1', p, '10T18:55')).estado, 'ok');
  assert.ok((await m.baja(m.ana.id)).ok); assert.deepEqual(await m.escanear(m.ana, 'f1', r, '10T18:55'), { estado: 'revisar', motivo: 'voluntario dado de baja' });
  assert.equal((await m.escanear(m.ana, 'f2', r, '10T18:55')).estado, 'no'); assert.equal((await m.coordinador()).funciones.find(f => f.id === 'f2').por_revisar, 0, 'no frena una función que no era suya');
  m.hora('10T21:30'); assert.equal((await m.voto(p, 'f1', 4)).pendiente, false); assert.equal((await m.voto(r, 'f1', 5)).pendiente, true);
});
test('cada función con QR escaneados cuenta sola: nadie tiene que hacer nada más', async () => {
  const m = await mundo(), ps = await m.pases(6); m.hora('10T18:55'); for (const p of ps) await m.escanear(m.ana, 'f1', p, '10T18:55');
  m.hora('10T21:30'); for (const p of ps) assert.ok((await m.voto(p, 'f1', 4)).ok);
  m.hora('12T19:00'); const a = await m.acta(), o = a.obras.find(x => x.obra === 'Obra A'); assert.ok(a.listo); assert.deepEqual([o.votos, o.puesto], [6, 1]);
  const f = a.funciones.find(x => x.funcion === 'f1'); assert.deepEqual([f.escaneos, f.no_suma], [6, null]);
});
test('un email con caracteres raros no recibe el código de otra persona ni saca pases de más', async () => {
  const m = await mundo(); for (const c of ['ana+,malo@gmail.com', 'ana+x<malo@gmail.com', 'a<me@x.co>', '"a"<z@y.co>', 'a\0@x.co', 'an\u212A@gmail.com', 'a@x.co,b@x.co', 'a@@x.co', 'a@x..co']) assert.equal((await m.pedirCodigo(c)).error, 'correo', c);
  for (const [c, n] of [["O'Brien+cine@Mi-Cine.com.co", "o'brien@mi-cine.com.co"], ['a.b_c%d-1@x.co', 'a.b_c%d-1@x.co']]) assert.equal(normalizar(c), n);
});
