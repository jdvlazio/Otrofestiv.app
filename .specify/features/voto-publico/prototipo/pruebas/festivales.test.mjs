// Dos festivales en la misma base: la persona es una sola; todo lo demás no se mezcla ni se alcanza desde el otro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { llavesNuevas } from '../nucleo.mjs'; import { atender, coordinacion, generales, publicas } from '../api.mjs'; import { base } from './motor.mjs';

const H = s => new Date(`2027-03-${s}:00-05:00`), GENERAL = 'clave-general';
const programa = (id, nombre, dia = '10') => ({ id, nombre, obras: [{ id: 'A', titulo: `Obra de ${nombre}`, direccion: 'D' }, { id: 'B', titulo: `Otra de ${nombre}`, direccion: 'D' }],
  funciones: [{ id: 'f1', obra: 'A', sala: 'S', inicio: `2027-03-${dia}T19:00:00-05:00`, duracion: 90 }, { id: 'f2', obra: 'B', sala: 'S', inicio: `2027-03-${dia}T19:00:00-05:00`, duracion: 90 }] });
async function mundo(x = {}, dia = '20') {
  let t = H('09T12:00'); const m = await base({ llaves: llavesNuevas(), ahora: () => t, ...x }); m.hora = s => { t = H(s); };
  const pedir = atender({ rutas: publicas(m), coord: coordinacion(m, { prueba: true, controles: false, url: 'https://x.test' }), general: generales(m, { url: 'https://x.test' }), clave: GENERAL, festivalDe: m.festivalDe });
  m.pedir = (ruta, b = {}) => { const [uno, dos] = ruta.split('/'); return pedir(uno, dos, b); };
  m.sumar = async p => { const r = await m.pedir('general/crear', { clave: GENERAL, festival: p }); assert.ok(r.enlace, JSON.stringify(r)); return r.enlace.split('#')[1]; };
  m.uno_ = await m.sumar(programa('uno', 'Uno')); m.dos_ = await m.sumar(programa('dos', 'Dos', dia));
  m.sacar = async c => { await m.pedirCodigo(c); const cod = (await m.q('select texto from voto.mensaje where correo=$1 order by id desc limit 1', [c]))[0].texto.match(/\d{6}/)[0]; return m.deSesion((await m.entrar(c, cod)).sesion); };
  m.puerta = async (clave, nombre, fs) => (await m.pedir('coord/invitar', { clave, nombre, funciones: fs })).enlace.split('#')[1];
  m.escanear = async (token, f, p, h) => (await m.pedir('escaneos', { token, lista: [{ qr: await m.qrDe(p), funcion: f, hora: +H(h) }] })).resultados[0];
  return m;
}

test('el mismo QR sirve en los dos festivales y cada obra dice de cuál es', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), qr = await m.qrDe(p);
  assert.equal((await m.verPase(p)).festival, null, 'sin entradas no hay festival');
  const a = await m.puerta(m.uno_, 'Ana', ['uno-f1']), b = await m.puerta(m.dos_, 'Ana', ['dos-f1']);
  m.hora('10T19:00'); assert.equal((await m.escanear(a, 'uno-f1', p, '10T19:00')).estado, 'ok'); assert.equal((await m.verPase(p)).festival, 'Uno');
  m.hora('10T22:00'); assert.ok((await m.votar(m.boleta(p, 'uno-f1'), 5)).ok);
  m.hora('20T19:00'); assert.equal((await m.escanear(b, 'dos-f1', p, '20T19:00')).estado, 'ok');
  m.hora('20T22:00'); assert.ok((await m.votar(m.boleta(p, 'dos-f1'), 2)).ok);
  const v = await m.verPase(p); assert.equal(v.qr, qr); assert.equal(v.festival, null); assert.deepEqual(v.funciones.map(f => [f.festival, f.puntaje]), [['Uno', 5], ['Dos', 2]]);
});
test('un voluntario no registra entradas del otro festival', async () => {
  const m = await mundo(), p = await m.sacar('a@x.co'), a = await m.puerta(m.uno_, 'Ana', ['uno-f1']); m.hora('20T19:00');
  assert.deepEqual(await m.escanear(a, 'dos-f1', p, '20T19:00'), { estado: 'no', motivo: 'desconocido' }); assert.equal((await m.q('select 1 from voto.escaneo')).length, 0);
  for (const fs of [['dos-f1'], ['uno-f1', 'dos-f1'], ['nada'], [], null, 'uno-f1']) assert.deepEqual(await m.pedir('coord/invitar', { clave: m.uno_, nombre: 'Beto', funciones: fs }), { error: 'función' });
  assert.equal((await m.q('select 1 from voto.voluntario')).length, 1, 'lo rechazado no deja a nadie a medias');
});
test('la clave de un festival no ve ni toca nada del otro', async () => {
  // El mismo día los dos: lo que se rechaza es por ser de otro festival, no por un acta cerrada.
  const m = await mundo({}, '10'), p = await m.sacar('a@x.co'), s = await m.sacar('b@x.co'), b = await m.puerta(m.dos_, 'Vera', ['dos-f1']); m.hora('10T19:50');
  await m.escanear(b, 'dos-f1', p, '10T19:00'); await m.escanear(b, 'dos-f1', s, '10T19:45');
  const foto = () => Promise.all(['escaneo', 'voluntario', 'funcion', 'correccion'].map(t => m.q(`select * from voto.${t} order by 1,2`))), antes = await foto(), vera = antes[1][0].id;
  const ve = await m.pedir('coord/ver', { clave: m.uno_ }); assert.ok(!/\bdos|Dos|Vera|x\.co/.test(JSON.stringify(ve)), JSON.stringify(ve)); assert.deepEqual([ve.revisar, ve.corregibles, ve.voluntarios], [[], [], []]);
  const suyo = await m.pedir('coord/ver', { clave: m.dos_ }); assert.deepEqual([suyo.revisar.length, suyo.voluntarios.length, suyo.corregibles.length], [1, 1, 1]); assert.ok(!/uno-/.test(JSON.stringify(suyo)));
  const con = (r, x) => m.pedir(`coord/${r}`, { clave: m.uno_, ...x });
  assert.deepEqual(await con('resolver', { pase: s, funcion: 'dos-f1', acepta: true }), { error: 'no hay nada por revisar' }); assert.deepEqual(await con('baja', { id: vera }), { error: 'voluntario' });
  for (const [de, a] of [['dos-f1', 'dos-f2'], ['dos-f1', 'uno-f1'], ['uno-f1', 'dos-f1']]) assert.deepEqual(await con('reasignar', { voluntario: vera, de, a }), { error: 'función' });
  assert.deepEqual(await foto(), antes);
  assert.ok((await m.pedir('coord/reasignar', { clave: m.dos_, voluntario: vera, de: 'dos-f1', a: 'uno-f1' })).error, 'tampoco se mueve gente de un festival a otro');
  assert.ok((await m.pedir('coord/reasignar', { clave: m.dos_, voluntario: vera, de: 'dos-f1', a: 'dos-f2' })).ok); const { correccion } = await m.pedir('coord/ver', { clave: m.dos_ });
  assert.equal((await m.pedir('coord/ver', { clave: m.uno_ })).correccion, null); assert.deepEqual(await con('deshacer', { id: correccion.id }), { error: 'ya cambió' }); assert.ok((await m.pedir('coord/deshacer', { clave: m.dos_, id: correccion.id })).ok);
  // Mandar el nombre del festival en el pedido no cambia nada: manda la clave.
  assert.equal((await con('ver', { festival: 'dos', fest: 'dos', f: 'dos' })).festival.id, 'uno');
});
test('cada acta cierra con su festival y lleva solo sus votos', async () => {
  const m = await mundo(), a = await m.puerta(m.uno_, 'Ana', ['uno-f1']), b = await m.puerta(m.dos_, 'Ana', ['dos-f1']), ps = []; for (let i = 0; i < 6; i++) ps.push(await m.sacar(`p${i}@x.co`));
  await m.q(`update voto.funcion set cancelada=true where id like '%-f2'`);
  for (const [dia, token, f, n] of [['10', a, 'uno-f1', 5], ['20', b, 'dos-f1', 1]]) {
    m.hora(`${dia}T19:00`); for (const p of ps) await m.escanear(token, f, p, `${dia}T19:00`);
    m.hora(`${dia}T22:00`); for (const p of ps) assert.ok((await m.votar(m.boleta(p, f), n)).ok);
    if (dia === '10') { m.hora('11T19:00'); assert.equal((await m.pedir('coord/acta', { clave: m.uno_ })).listo, true); assert.equal((await m.pedir('coord/acta', { clave: m.dos_ })).listo, false); }
  }
  m.hora('21T19:00'); const [x, y] = [await m.pedir('coord/acta', { clave: m.uno_ }), await m.pedir('coord/acta', { clave: m.dos_ })];
  assert.deepEqual(x.obras.map(o => [o.obra, o.votos, +o.promedio, +o.ajustado]).at(0), ['Obra de Uno', 6, 5, 5]); assert.deepEqual(y.obras.map(o => [o.obra, o.votos, +o.promedio, +o.ajustado]).at(0), ['Obra de Dos', 6, 1, 1]);
  assert.ok(!/Dos|dos-/.test(JSON.stringify(x)) && !/Uno|uno-/.test(JSON.stringify(y)));
});
test('claves: la general no coordina, la de un festival no suma otros, y renovarla anula la vieja', async () => {
  const m = await mundo();
  for (const clave of [GENERAL, '', null, undefined, 'x', {}, ['a']]) assert.deepEqual(await m.pedir('coord/ver', { clave }), { error: 'clave' });
  for (const clave of [m.uno_, '', null, undefined]) for (const r of ['ver', 'crear', 'clave']) assert.deepEqual(await m.pedir(`general/${r}`, { clave, id: 'dos' }), { error: 'clave' });
  assert.deepEqual((await m.pedir('general/ver', { clave: GENERAL })).festivales.map(f => [f.id, f.funciones]), [['dos', 2], ['uno', 2]]); assert.ok(!(await m.q('select clave_hash from voto.festival')).some(f => [m.uno_, m.dos_].includes(f.clave_hash)));
  const nueva = (await m.pedir('general/clave', { clave: GENERAL, id: 'uno' })).enlace.split('#')[1]; assert.deepEqual(await m.pedir('coord/ver', { clave: m.uno_ }), { error: 'clave' });
  assert.equal((await m.pedir('coord/ver', { clave: nueva })).festival.id, 'uno'); assert.equal((await m.pedir('coord/ver', { clave: m.dos_ })).festival.id, 'dos'); assert.deepEqual(await m.pedir('general/clave', { clave: GENERAL, id: 'nadie' }), { error: 'festival' });
  assert.ok(!JSON.stringify(await m.pedir('coord/ver', { clave: nueva })).includes('clave_hash'));
});
test('emails a la vista: solo en un festival de prueba, y solo los inventados, salgan o no correos de verdad', async () => {
  for (const x of [{ enviar: async () => true }, {}]) {
  const m = await mundo(x); await m.pedirCodigo('real@voto.co'); await m.pedirCodigo('ana@ejemplo.test');
  assert.deepEqual((await m.pedir('coord/ver', { clave: m.uno_ })).mensajes, []); await m.q(`update voto.festival set prueba=true where id='uno'`);
  assert.deepEqual((await m.pedir('coord/ver', { clave: m.uno_ })).mensajes.map(x => x.correo), ['ana@ejemplo.test']);
  }
});
test('un festival mal escrito o repetido no entra, ni a medias', async () => {
  const m = await mundo(), crear = f => m.pedir('general/crear', { clave: GENERAL, festival: f }), bien = () => programa('tres', 'Tres'), con = c => { const x = bien(); c(x); return x; };
  for (const x of [null, {}, con(x => { x.id = 'Con Espacio'; }), con(x => { x.nombre = ' '; }), con(x => { x.obras = []; }), con(x => { x.obras[0] = null; }), con(x => { x.obras[1].id = 'A'; }), con(x => { x.funciones[0].obra = 'Z'; }), con(x => { x.funciones[1].id = 'f1'; }),
    con(x => { x.funciones[0].inicio = '2027-03-10T19:00:00'; }), con(x => { x.funciones[0].inicio = '2027-13-10T19:00:00-05:00'; }), con(x => { x.funciones[0].inicio = '2027-02-31T19:00:00-05:00'; }), con(x => { x.nombre = 'a\0b'; }), con(x => { x.funciones[0].inicio = '2027-03-10T19:00:00+23:59'; }), con(x => { x.funciones[0].duracion = 0; }), con(x => { x.funciones[0].id = 'a.b'; })]) assert.equal((await crear(x)).error, 'datos', JSON.stringify(x));
  assert.deepEqual(await crear(programa('uno', 'Repetido')), { error: 'ya existe' }); assert.deepEqual(await crear({ ...bien(), nombre: 'UNO' }), { error: 'ya existe' }); assert.equal((await m.q('select 1 from voto.festival')).length, 2); assert.equal((await m.q('select 1 from voto.obra')).length, 4);
  assert.equal((await m.pedir('coord/ver', { clave: m.uno_ })).festival.nombre, 'Uno', 'el repetido no le cambió la clave');
});
test('el horario de un festival no mueve el de otro', async () => {
  const m = await mundo({}, '10'), c = async f => +(await m.uno('select voto.cierra($1) c', [f])).c, g = async f => +(await m.uno('select voto.cierre_general($1) c', [f])).c;
  const [u, d, gu, gd] = [await c('uno-f1'), await c('dos-f1'), await g('uno'), await g('dos')]; assert.equal(u, d);
  await m.q(`update voto.festival set tz='Asia/Tokyo' where id='dos'`); assert.equal(await c('uno-f1'), u); assert.notEqual(await c('dos-f1'), d); assert.equal(await g('uno'), gu); assert.notEqual(await g('dos'), gd);
  const p = await m.sacar('a@x.co'), b = await m.puerta(m.dos_, 'Vera', ['dos-f1']); m.hora('10T19:00'); await m.escanear(b, 'dos-f1', p, '10T19:00');
  await m.q(`update voto.escaneo set reabre_hasta=$1`, [H('30T12:00')]); assert.equal(await g('uno'), gu); assert.equal(await g('dos'), +H('30T12:00'));
});
test('ni un arreglo a mano en la base une a dos festivales', async () => {
  const m = await mundo({}, '10'), p = await m.sacar('a@x.co'); await m.puerta(m.uno_, 'Ana', ['uno-f1']); const [{ id: ana }] = await m.q('select id from voto.voluntario'), t = H('10T19:00');
  for (const [sql, d] of [['insert into voto.asignacion values($1,$2)', [ana, 'dos-f1']], [`insert into voto.escaneo values($1,'dos-f1',$2,$3,$3,'ok')`, [p, ana, t]], [`insert into voto.voto values($1,'uno-A','dos-f1',5,$2)`, [p, t]], [`insert into voto.voto values($1,'uno-B','uno-f1',5,$2)`, [p, t]],
    [`insert into voto.correccion(hora,voluntario,de,a,pases,escaneos,votos) values($1,$2,'uno-f1','dos-f1',0,'[]','[]')`, [t, ana]], [`update voto.obra set festival='dos' where id='uno-A'`, []], [`update voto.funcion set obra='dos-A' where id='uno-f1'`, []], [`update voto.voluntario set festival='dos'`, []]])
    await assert.rejects(m.q(sql, d), /festival|voto_funcion_obra/, sql);
});
test('un festival aplazado entero recibe sus fechas nuevas, aunque hayan pasado las viejas', async () => {
  const m = await mundo({}, '10'), f = (id, d) => ({ id, obra: 'A9', sala: 'S', inicio: H(d), duracion: 90 }), obras = [{ id: 'A9', titulo: 'Obra', direccion: 'x' }];
  await m.q(`insert into voto.festival(id,nombre,tz,m,minimo,fuente) values('z','Z','America/Bogota',10,1,'{"festival":"z","archivo":"1","dias":0}')`);
  const sinc = async funciones => (await m.uno(`select voto.sincronizar('z',$1::text::jsonb,'{"festival":"z","archivo":"2"}',true,$2) r`, [JSON.stringify({ obras, funciones }), m.ahora()])).r;
  assert.ok((await sinc([f('z1', '12T19:00')])).ok); assert.ok((await sinc([])).ok); m.hora('20T10:00'); await m.avisar(); assert.equal((await m.q('select 1 from voto.acta_cerrada where festival=$1', ['z'])).length, 0);
  const r = await sinc([f('z2', '25T19:00')]); assert.equal(r.ok, true, JSON.stringify(r));
});
test('una fecha mal cargada y corregida no deja el acta esperando', async () => {
  const m = await mundo({}, '10'); await m.q(`insert into voto.festival(id,nombre,tz,m,minimo) values('z','Z','America/Bogota',10,1)`); await m.q(`insert into voto.obra(id,titulo,direccion,festival) values('zo','O','D','z')`);
  await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion,cancelada) values('z1','zo','S',$1,90,false),('z2','zo','S',$1::timestamptz+interval '1 year',90,true)`, [H('12T19:00')]);
  assert.equal(+(await m.uno(`select voto.cierre_general('z') c`)).c - +(await m.uno(`select voto.cierra('z1') c`)).c, (15 * 24 + 7) * 3600e3);
});
