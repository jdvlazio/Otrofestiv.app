// El equipo por email: quién entra, a qué festival, y qué pasa cuando deja de estar. Y un festival que empieza sin programa.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { llavesNuevas } from '../nucleo.mjs'; import { cuenta, DEMO } from '../equipo.mjs'; import { identidad } from '../identidad.mjs'; import { deAca } from '../web/dominio/muestra.js';
import { atender, coordinacion, cuentas, generales, publicas } from '../api.mjs'; import { base } from './motor.mjs';

const H = s => new Date(`2027-03-${s}:00-05:00`), GENERAL = 'clave-general', DIA = 864e5;
const programa = (id, nombre) => ({ id, nombre, obras: [{ id: 'A', titulo: `Obra de ${nombre}`, direccion: 'D' }], funciones: [{ id: 'f1', obra: 'A', sala: 'S1', inicio: '2027-03-10T19:00:00-05:00', duracion: 90 }, { id: 'f2', obra: 'A', sala: 'S2', inicio: '2027-03-11T19:00:00-05:00', duracion: 90 }] });
async function mundo(x = {}) {
  let t = H('09T12:00'); const m = await base({ llaves: llavesNuevas(), ahora: () => t, identidad: async s => s === 'caída' ? { error: 'servidor' } : s.includes('@') ? { correo: s } : { error: 'cuenta' }, ...x });
  const pedir = atender({ rutas: publicas(m), coord: coordinacion(m, { prueba: true, controles: false, url: 'https://x.test' }), general: generales(m, { url: 'https://x.test' }), clave: GENERAL, festivalDe: m.festivalDe, coordina: m.coordina, cuentas: cuentas(m) });
  return Object.assign(m, { hora: s => { t = H(s); }, pasar: ms => { t = new Date(+t + ms); }, pedir: (ruta, b = {}) => pedir(...ruta.split('/').concat(undefined).slice(0, 2), b), general: (ruta, b) => m.pedir(`general/${ruta}`, { clave: GENERAL, ...b }),
    entrar: async c => (await m.pedir('equipo/entrar', { token: c })).sesion,
    pase: async c => { await m.q('insert into voto.pase(id,correo,correo_norm,creado) values($1,$1,$1,$2)', [c, t]); return m.qrDe(c); } });
}
async function dos(x) {
  const m = await mundo(x); for (const [id, n] of [['uno', 'Uno'], ['dos', 'Dos']]) assert.ok((await m.general('crear', { festival: programa(id, n) })).enlace);
  assert.deepEqual(await m.general('sumar', { id: 'uno', correo: ' Ana@Festival.co ' }), { ok: true }); m.ana = await m.entrar('ana@festival.co');
  m.con = (r, b = {}) => m.pedir(`coord/${r}`, { sesion: m.ana, festival: 'uno', ...b });
  m.escanear = async (sesion, qr, f = 'uno-f1', h = '10T19:00', festival = 'uno') => { const r = await m.pedir('escaneos', { sesion, festival, lista: [{ qr, funcion: f, hora: +H(h) }] }); return r.resultados?.[0] ?? r; };
  return m;
}

test('dos cuentas distintas nunca son la misma', () => {
  assert.equal(cuenta('A.na+x@GoogleMail.com'), 'ana@gmail.com'); assert.equal(cuenta('a.na+x@festival.co'), 'a.na+x@festival.co'); assert.notEqual(cuenta('ana+1@festival.co'), cuenta('ana@festival.co'));
  for (const x of ['', null, 'ana', 'a@b', 'a,b@c.co', '<a@b.co>', 'a@b.co\nx@y.co', '+x@gmail.com']) assert.equal(cuenta(x), null, x);
});
test('solo vale una cuenta con email confirmado', async () => {
  const con = (cuerpo, status = 200) => identidad({ url: 'https://c.test', clave: 'k', pedir: async (u, o) => { assert.equal(o.headers.authorization, 'Bearer a.b.c'); return new Response(JSON.stringify(cuerpo), { status }); } })('a.b.c'), bien = { email: 'a@b.co', email_confirmed_at: 'x' };
  assert.deepEqual(await con(bien), { correo: 'a@b.co' });
  for (const [c, s, e] of [[{ ...bien, is_anonymous: true }, 200, 'cuenta'], [{ email: 'a@b.co' }, 200, 'cuenta'], [{ email_confirmed_at: 'x' }, 200, 'cuenta'], [null, 200, 'cuenta'], [bien, 401, 'cuenta'], [bien, 503, 'servidor'], [bien, 429, 'servidor']]) assert.deepEqual(await con(c, s), { error: e });
  assert.deepEqual(await identidad({ url: 'x', clave: 'k', pedir: async () => { throw Error('red'); } })('a.b.c'), { error: 'servidor' });
  assert.deepEqual(await identidad({ url: 'x', clave: 'k', pedir: () => assert.fail('no se pregunta') })('cualquier cosa'), { error: 'cuenta' });
});
test('quien no está en un equipo no recibe sesión ni se entera de nada', async () => {
  const m = await dos(); assert.deepEqual(await m.pedir('equipo/entrar', { token: 'otra@x.co' }), { roles: [] });
  for (const token of ['mala', '', null, 5, {}, 'x'.repeat(5000)]) assert.deepEqual(await m.pedir('equipo/entrar', { token }), { error: 'cuenta' });
  assert.deepEqual(await m.pedir('equipo/entrar', { token: 'caída' }), { error: 'servidor' });
  assert.equal((await m.q('select 1 from voto.equipo_sesion')).length, 1); assert.deepEqual(await m.pedir('equipo/roles', { sesion: 'inventada' }), { error: 'sesión' }); assert.deepEqual(await m.pedir('equipo/otra', {}), { error: 'ruta' });
});
test('la cuenta de demostración nunca tiene un permiso', async () => {
  const m = await dos(); assert.deepEqual(await m.general('sumar', { id: 'uno', correo: DEMO }), { error: 'correo' }); assert.deepEqual(await m.con('invitar', { nombre: 'X', correo: DEMO, salas: ['S1'] }), { error: 'correo' });
  await m.q(`insert into voto.equipo(festival,correo,correo_norm,rol,desde) values('uno',$1,$1,'coordinador',$2)`, [DEMO, H('09T12:00')]); assert.deepEqual(await m.pedir('equipo/entrar', { token: DEMO }), { roles: [] });
});
test('los revisores de las tiendas escanean en el festival de muestra, cualquier día, y en ningún otro', async () => {
  const m = await dos(), { qr } = await m.general('muestra'), sesion = await m.entrar(DEMO), t = () => +m.ahora();
  // Lo mismo que mira el celular antes de aceptarlo: con el QR de verdad, no con un nombre inventado (24 dic: el lector rechazaba los tres).
  for (const x of qr) assert.ok(deAca(x.split('|')[2], 'muestra') && !deAca(x.split('|')[2], 'uno'));
  assert.deepEqual((await m.pedir('equipo/roles', { sesion })).roles, [{ festival: 'muestra', nombre: 'Festival de muestra', rol: 'voluntario' }]);
  // Un año de días salteados, a horas distintas: siempre hay dos funciones abiertas, con tiempo, y los mismos QR sirven.
  for (let i = 0; i < 25; i++) {
    m.pasar(15 * DIA + 5 * 3600e3 + 7 * 60e3); const s = await m.entrar(DEMO); assert.ok(s); const { funciones } = await m.pedir('lector', { sesion: s, festival: 'muestra' }); assert.equal(funciones.length, 2);
    for (const f of funciones) assert.ok(+new Date(f.inicio) - 30 * 60e3 <= t() && +new Date(f.inicio) + 20 * 60e3 >= t() + 15 * 60e3);
    const r = await m.pedir('escaneos', { sesion: s, festival: 'muestra', lista: [{ qr: qr[0], funcion: 'muestra-a', hora: t() }] }); assert.equal(r.resultados[0].estado, 'ok');
  }
  const s2 = await m.entrar(DEMO), otra = async (q, f = 'muestra-a') => (await m.pedir('escaneos', { sesion: s2, festival: 'muestra', lista: [{ qr: q, funcion: f, hora: t() }] })).resultados[0].estado;
  assert.equal(await otra(qr[0]), 'repetido'); assert.equal(await otra(qr[1]), 'ok'); await m.pedir('lector', { sesion: s2, festival: 'muestra' }); assert.equal(await otra(qr[1]), 'repetido', 'recargar no borra lo recién escaneado');
  assert.deepEqual((await m.general('muestra')).qr, qr, 'se puede repetir'); assert.equal((await m.q(`select 1 from voto.equipo where correo_norm=$1`, [DEMO])).length, 1);
  // Aunque alguien le diera un permiso a mano, no entra: ni a escanear, ni a coordinar, tampoco el de muestra.
  await m.q(`insert into voto.voluntario(id,nombre,festival) values('malo','M','uno')`); await m.q(`insert into voto.equipo(festival,correo,correo_norm,rol,voluntario,desde,entro) values('uno',$1,$1,'voluntario','malo',$2,$2),('uno',$1,$1,'coordinador',null,$2,$2),('muestra',$1,$1,'coordinador',null,$2,$2)`, [DEMO, m.ahora()]);
  assert.equal((await m.pedir('equipo/roles', { sesion: s2 })).roles.length, 1); assert.deepEqual(await m.pedir('lector', { sesion: s2, festival: 'uno' }), { error: 'invitación' });
  for (const festival of ['uno', 'muestra']) assert.deepEqual(await m.pedir('coord/ver', { sesion: s2, festival }), { error: 'clave' });
  // Un QR de una persona de verdad no entra al de muestra, ni uno de muestra a un festival de verdad.
  const real = await m.pase('real1');
  assert.equal(await otra(real), 'no'); assert.equal((await m.q(`select 1 from voto.escaneo where pase='real1'`)).length, 0);
  // Elimina la cuenta, como prueba Apple: el próximo revisor entra igual, y el que está probando a la vez sigue adentro.
  const s3 = await m.entrar(DEMO);
  assert.deepEqual(await m.pedir('equipo/olvidar', { sesion: s2 }), { ok: true }); assert.deepEqual(await m.pedir('lector', { sesion: s2, festival: 'muestra' }), { error: 'invitación' }); assert.equal((await m.pedir('lector', { sesion: s3, festival: 'muestra' })).funciones.length, 2); assert.equal((await m.pedir('equipo/entrar', { token: DEMO })).roles.length, 1);
  assert.deepEqual(await m.pedir('general/muestra', { clave: 'otra' }), { error: 'clave' });
});
test('un QR de muestra no sirve en un festival de verdad, y nadie puede ocupar el nombre del de muestra', async () => {
  const m = await dos(), { qr } = await m.general('muestra'), real = await m.pase('real1'); await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }); const beto = await m.entrar('beto@x.co'); m.hora('10T19:00');
  assert.equal((await m.escanear(beto, real)).estado, 'ok'); assert.deepEqual(await m.escanear(beto, qr[0]), { estado: 'no', motivo: 'código inválido' });
  assert.equal((await m.general('crear', { festival: programa('muestra', 'Otro') })).error, 'datos');
});
test('coordina el suyo y ningún otro', async () => {
  const m = await dos(); assert.deepEqual((await m.pedir('equipo/roles', { sesion: m.ana })).roles, [{ festival: 'uno', nombre: 'Uno', rol: 'coordinador' }]); assert.equal((await m.con('ver')).festival.id, 'uno');
  for (const festival of ['dos', '', null, undefined, ['uno', 'dos'], { a: 1 }]) assert.deepEqual(await m.con('ver', { festival }), { error: 'clave' });
  for (const sesion of ['x', { a: 1 }, 7]) assert.deepEqual(await m.pedir('coord/ver', { sesion, festival: 'uno' }), { error: 'clave' });
  assert.deepEqual(await m.pedir('general/sumar', { sesion: m.ana, id: 'uno', correo: 'a@b.co' }), { error: 'clave' }); assert.deepEqual(await m.general('sumar', { id: 'nada', correo: 'a@b.co' }), { error: 'festival' });
});
test('un voluntario no coordina, y quien coordina no escanea por serlo', async () => {
  const m = await dos(); assert.ok((await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] })).ok); const beto = await m.entrar('beto@x.co');
  assert.deepEqual(await m.pedir('coord/ver', { sesion: beto, festival: 'uno' }), { error: 'clave' }); assert.deepEqual(await m.pedir('lector', { sesion: m.ana, festival: 'uno' }), { error: 'invitación' });
  const v = await m.pedir('lector', { sesion: beto, festival: 'uno' }); assert.deepEqual([v.nombre, v.funciones.map(f => f.id)], ['Beto', ['uno-f1']]); assert.deepEqual(await m.pedir('lector', { sesion: beto, festival: 'dos' }), { error: 'invitación' });
});
test('una persona puede tener varios permisos en varios festivales', async () => {
  const m = await dos(); await m.general('sumar', { id: 'dos', correo: 'ana@festival.co' }); await m.con('invitar', { nombre: 'Ana', correo: 'ana@festival.co', salas: ['S1'] });
  assert.deepEqual((await m.pedir('equipo/roles', { sesion: m.ana })).roles.map(r => [r.festival, r.rol]), [['dos', 'coordinador'], ['uno', 'coordinador'], ['uno', 'voluntario']]);
});
test('quitar el permiso corta al instante y cierra la sesión: si vuelve, entra de nuevo', async () => {
  const m = await dos(); assert.deepEqual(await m.general('quitar', { id: 'uno', correo: 'ANA@festival.co' }), { ok: true }); assert.deepEqual(await m.con('ver'), { error: 'clave' }); assert.deepEqual(await m.pedir('equipo/roles', { sesion: m.ana }), { error: 'sesión' });
  assert.deepEqual(await m.general('quitar', { id: 'uno', correo: 'ana@festival.co' }), { error: 'correo' }); await m.general('sumar', { id: 'uno', correo: 'ana@festival.co' }); assert.deepEqual(await m.con('ver'), { error: 'clave' });
  assert.equal((await m.pedir('coord/ver', { sesion: await m.entrar('ana@festival.co'), festival: 'uno' })).festival.id, 'uno');
});
test('quitar a quien coordina deja sin efecto el enlace con clave, y la lista dice quién está', async () => {
  const m = await mundo(), { enlace } = await m.general('crear', { vacio: { id: 'z', nombre: 'Z', almacen: 'z' } }), clave = enlace.split('#')[1], lista = async () => (await m.general('ver')).festivales.find(f => f.id === 'z').coordinadores;
  await m.general('sumar', { id: 'z', correo: 'Eva@x.co' }); assert.deepEqual(await lista(), [{ correo: 'Eva@x.co', estado: 'todavía no entró' }]);
  await m.entrar('eva@x.co'); assert.equal((await lista())[0].estado, 'entró'); assert.equal((await m.pedir('coord/ver', { clave })).festival.id, 'z');
  assert.deepEqual(await m.general('quitar', { id: 'z', correo: 'eva@x.co' }), { ok: true }); assert.deepEqual(await m.pedir('coord/ver', { clave }), { error: 'clave' }); assert.deepEqual(await lista(), []);
  await m.general('sumar', { id: 'z', correo: 'fe@x.co' }); m.pasar(15 * DIA); assert.equal((await lista())[0].estado, 'venció');
});
test('eliminar la cuenta borra el email y el nombre, y lo escaneado queda', async () => {
  const m = await dos(), a = await m.pase('p1@x.co'); await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }); const beto = await m.entrar('beto@x.co'); m.hora('10T19:00'); assert.equal((await m.escanear(beto, a)).estado, 'ok');
  assert.deepEqual(await m.pedir('equipo/olvidar', { sesion: beto }), { ok: true }); assert.deepEqual(await m.pedir('equipo/olvidar', { sesion: beto }), { error: 'sesión' }); assert.ok((await m.pedir('lector', { sesion: beto, festival: 'uno' })).error);
  const v = JSON.stringify(await m.con('ver')); assert.ok(!/beto/i.test(v)); assert.ok(/"escaneos":1/.test(v));
});
test('cerrar sesión y el vencimiento dejan afuera', async () => {
  const m = await dos(), otra = await m.entrar('ana@festival.co'); await m.pedir('equipo/salir', { sesion: m.ana }); assert.deepEqual(await m.con('ver'), { error: 'clave' }); assert.ok((await m.pedir('equipo/roles', { sesion: otra })).roles.length);
  m.pasar(61 * DIA); assert.deepEqual(await m.pedir('equipo/roles', { sesion: otra }), { error: 'sesión' }); assert.deepEqual(await m.pedir('equipo/salir', {}), { ok: true });
});
test('la invitación sin usar vence, y se puede volver a mandar', async () => {
  const m = await dos(), ver = async () => (await m.con('ver')).voluntarios.map(v => [v.nombre, v.correo, v.ingreso]); await m.con('invitar', { nombre: 'Beto', correo: 'Beto@x.co', salas: ['S1'] });
  assert.deepEqual(await ver(), [['Beto', 'Beto@x.co', 'espera']]); assert.deepEqual(await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), { error: 'ya está' });
  m.pasar(14 * DIA); assert.deepEqual(await ver(), [['Beto', 'Beto@x.co', 'venció']]); assert.deepEqual(await m.pedir('equipo/entrar', { token: 'beto@x.co' }), { roles: [] });
  assert.ok((await m.con('invitar', { nombre: 'Beto B.', correo: 'beto@x.co', salas: ['S2'] })).ok); assert.ok(await m.entrar('beto@x.co')); assert.deepEqual(await ver(), [['Beto B.', 'beto@x.co', 'entró']]);
  m.pasar(30 * DIA); assert.ok(await m.entrar('beto@x.co'), 'quien ya entró no vence');
});
test('lo escaneado después de la baja llega y va a revisión; si vuelve, es la misma persona', async () => {
  const m = await dos(), a = await m.pase('p1@x.co'), b = await m.pase('p2@x.co'), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), beto = await m.entrar('beto@x.co'); m.hora('10T19:00');
  assert.equal((await m.escanear(beto, a)).estado, 'ok'); assert.ok((await m.con('baja', { id })).ok); assert.deepEqual(await m.pedir('lector', { sesion: beto, festival: 'uno' }), { error: 'invitación' });
  assert.equal((await m.escanear(beto, b)).estado, 'revisar'); assert.deepEqual((await m.pedir('equipo/roles', { sesion: beto })).roles, []);
  assert.equal((await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] })).id, id); assert.ok((await m.pedir('lector', { sesion: beto, festival: 'uno' })).error);
  assert.equal((await m.pedir('lector', { sesion: await m.entrar('beto@x.co'), festival: 'uno' })).funciones.length, 1);
});
test('lo de un festival no se toca desde otro', async () => {
  const m = await dos(); await m.general('sumar', { id: 'dos', correo: 'eva@x.co' }); const eva = await m.entrar('eva@x.co'), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), beto = await m.entrar('beto@x.co'), suyo = { sesion: eva, festival: 'dos' };
  assert.deepEqual(await m.pedir('coord/baja', { ...suyo, id }), { error: 'voluntario' }); assert.deepEqual(await m.pedir('coord/cubrir', { ...suyo, id, salas: ['S1'] }), { error: 'voluntario' }); assert.deepEqual((await m.pedir('coord/ver', suyo)).voluntarios, []);
  assert.deepEqual(await m.escanear(beto, await m.pase('p@x.co'), 'dos-f1', '10T19:00', 'dos'), { error: 'invitación' });
  await assert.rejects(m.q(`insert into voto.equipo(festival,correo,correo_norm,rol,voluntario,desde) values('dos','x@x.co','x@x.co','voluntario',$1,now())`, [id]));
});
test('las salas se cambian después, sin perder lo registrado', async () => {
  const m = await dos(), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), beto = await m.entrar('beto@x.co'), suyas = async () => (await m.pedir('lector', { sesion: beto, festival: 'uno' })).funciones.map(f => f.id);
  assert.deepEqual(await m.con('cubrir', { id, salas: ['S2'] }), { ok: true }); assert.deepEqual(await suyas(), ['uno-f2']); assert.deepEqual(await m.con('cubrir', { id, salas: ['S1', 'S2'], dias: ['2027-03-10'] }), { ok: true }); assert.deepEqual(await suyas(), ['uno-f1']);
  for (const b of [{ salas: [] }, { salas: ['otra'] }, { salas: 'S1' }, { salas: ['S1'], dias: ['2027-03-20'] }, {}]) assert.deepEqual(await m.con('cubrir', { id, ...b }), { error: 'función' });
  m.hora('10T19:00'); await m.escanear(beto, await m.pase('p@x.co')); await m.con('cubrir', { id, salas: ['S2'] }); assert.deepEqual(await suyas(), ['uno-f1', 'uno-f2']);
});
test('una función se suma o se quita sin tocar las salas', async () => {
  const m = await dos(), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), beto = await m.entrar('beto@x.co'), asignar = (funcion, si) => m.con('asignar', { id, funcion, si });
  const suyas = async () => (await m.pedir('lector', { sesion: beto, festival: 'uno' })).funciones.map(f => f.id).sort(), el = async () => (await m.con('ver')).voluntarios[0];
  assert.deepEqual(await asignar('uno-f2', true), { ok: true }); assert.deepEqual(await suyas(), ['uno-f1', 'uno-f2']); assert.deepEqual((await el()).cambios, { 'uno-f2': true }); assert.deepEqual((await el()).cubre.salas, ['S1']);
  assert.deepEqual(await asignar('uno-f1', false), { ok: true }); assert.deepEqual(await suyas(), ['uno-f2']);
  await m.q(`select voto.repartir('uno',$1)`, [H('09T12:00')]); assert.deepEqual(await suyas(), ['uno-f2'], 'repartir de nuevo no deshace lo decidido');
  assert.deepEqual(await m.con('cubrir', { id, salas: [] }), { ok: true }, 'le queda una función suelta'); assert.deepEqual((await el()).cambios, { 'uno-f2': true });
  assert.deepEqual(await asignar('uno-f2', false), { ok: true }); assert.deepEqual((await el()).cambios, {}); assert.deepEqual(await suyas(), []);
  assert.deepEqual(await asignar('dos-f1', true), { error: 'función' }); assert.deepEqual(await asignar('no', true), { error: 'función' }); assert.deepEqual(await m.con('asignar', { id: 'no', funcion: 'uno-f1', si: true }), { error: 'voluntario' });
  await asignar('uno-f1', true); m.hora('10T19:00'); assert.equal((await m.escanear(beto, await m.pase('p@x.co'))).estado, 'ok'); assert.deepEqual(await asignar('uno-f1', false), { error: 'ya escaneó' }); assert.deepEqual(await suyas(), ['uno-f1']);
  await m.q(`update voto.funcion set cancelada=true where id='uno-f2'`); assert.deepEqual(await asignar('uno-f2', true), { error: 'función' });
});
test('lo sumado va con la función si le cambian la sala y la hora; lo quitado no vuelve solo', async () => {
  const m = await dos(), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: ['S1'] }), suyas = async () => (await m.q('select funcion from voto.asignacion where voluntario=$1 order by 1', [id])).map(x => x.funcion);
  await m.con('asignar', { id, funcion: 'uno-f2', si: true }); await m.con('asignar', { id, funcion: 'uno-f1', si: false });
  await m.q(`update voto.funcion set sala='S9',inicio=inicio+interval '1 day' where id like 'uno-%'`); await m.q(`select voto.repartir('uno',$1)`, [H('09T12:00')]); assert.deepEqual(await suyas(), ['uno-f2']);
});
test('se invita desde una función: entra con esa y nada más, y la conserva si la invitación vence', async () => {
  const m = await dos(), b = { nombre: 'Beto', correo: 'beto@x.co', salas: [], dias: [] }; assert.deepEqual(await m.con('invitar', { ...b, funcion: 'dos-f1' }), { error: 'función' }); assert.deepEqual(await m.con('invitar', { ...b, funcion: 'no' }), { error: 'función' });
  const { id } = await m.con('invitar', { ...b, funcion: 'uno-f2' }), suyas = async () => (await m.q('select funcion from voto.asignacion where voluntario=$1', [id])).map(x => x.funcion); assert.deepEqual(await suyas(), ['uno-f2']); assert.deepEqual((await m.con('ver')).voluntarios[0].cubre, { salas: [], dias: [] });
  await m.q(`update voto.equipo set desde=desde-interval '30 days' where voluntario=$1`, [id]); assert.equal((await m.con('invitar', b)).id, id); assert.deepEqual(await suyas(), ['uno-f2']);
  await m.con('baja', { id }); assert.deepEqual(await m.con('invitar', b), { error: 'función' }, 'si se retiró, hay que volver a elegir'); assert.ok((await m.con('invitar', { ...b, funcion: 'uno-f1' })).ok); assert.deepEqual(await suyas(), ['uno-f1']);
  const qr = await m.invitar('uno', 'Caro', { funcion: 'uno-f1' }); assert.ok(qr.token); assert.equal((await m.invitar('uno', 'Dani', { funcion: 'dos-f1' })).error, 'función');
});
test('si dos funciones pasan a ser una, quien estaba en la segunda queda en la primera', async () => {
  const m = await dos(), { id } = await m.con('invitar', { nombre: 'Beto', correo: 'beto@x.co', salas: [], funcion: 'uno-f2' }); await m.q(`update voto.festival set fuente='{}' where id='uno'`);
  const p = programa('uno', 'Uno'); p.funciones[1] = { ...p.funciones[1], con: 'f1' }; const r = (await m.q(`select voto.sincronizar('uno',$1::text::jsonb,'{}',true,$2) r`, [JSON.stringify(p), H('09T12:00')]))[0].r; assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual((await m.q('select funcion from voto.asignacion where voluntario=$1', [id])).map(x => x.funcion), ['uno-f1']); assert.deepEqual((await m.con('ver')).voluntarios[0].cambios, { 'uno-f1': true });
});
test('invitar desde una función a quien se le venció la invitación no le quita sus salas; una cancelada no cuenta como trabajo', async () => {
  const m = await dos(), b = { nombre: 'Beto', correo: 'beto@x.co' }, { id } = await m.con('invitar', { ...b, salas: ['S1'] }); await m.q(`update voto.equipo set desde=desde-interval '30 days' where voluntario=$1`, [id]);
  await m.con('invitar', { ...b, funcion: 'uno-f2' }); const v = (await m.con('ver')).voluntarios[0]; assert.deepEqual([v.cubre.salas, v.cambios, v.total], [['S1'], { 'uno-f2': true }, 2]);
  await m.q(`update voto.funcion set cancelada=true where id='uno-f2'`); assert.deepEqual(await m.con('cubrir', { id, salas: [] }), { error: 'función' });
});
test('la invitación con datos malos no deja nada a medias', async () => {
  const m = await dos(); for (const [b, error] of [[{ correo: 'mal', salas: ['S1'] }, 'correo'], [{ correo: '', salas: ['S1'] }, 'correo'], [{ correo: 'b@x.co', salas: [] }, 'función'], [{ correo: 'b@x.co', salas: ['no'] }, 'función'], [{ correo: 'b@x.co', salas: [1] }, 'función']]) assert.deepEqual(await m.con('invitar', { nombre: 'B', ...b }), { error });
  assert.equal((await m.q('select 1 from voto.voluntario')).length, 0);
});
test('un festival empieza sin programa: entra el equipo, y las funciones llegan solas', async () => {
  // Con el FICCI 65 de verdad, un mes antes de su fecha.
  const FICCI = JSON.parse(fs.readFileSync(new URL('../../../../../festivals/ficci-65.json', import.meta.url))); let indice = {}, t = new Date('2026-03-01T12:00:00Z');
  const m = await mundo({ ahora: () => t, almacen: { indice: async () => indice, version: async () => FICCI } });
  assert.deepEqual(await m.general('crear', { vacio: { id: 'nuevo', nombre: 'Festival Nuevo' } }), { error: 'datos', detalle: 'almacen' }); assert.ok((await m.general('crear', { vacio: { id: 'nuevo', nombre: 'Festival Nuevo', almacen: 'nuevo-2026' } })).enlace);
  await m.general('sumar', { id: 'nuevo', correo: 'ana@x.co' }); const s = { sesion: await m.entrar('ana@x.co'), festival: 'nuevo' }, ve = await m.pedir('coord/ver', s); assert.deepEqual([ve.funciones, ve.cierre, ve.festival.nombre, ve.pendiente], [[], null, 'Festival Nuevo', false]);
  assert.deepEqual(await m.pedir('coord/resolver', { ...s, pase: 'x', funcion: 'x', acepta: true }), { error: 'no hay nada por revisar' }); assert.equal((await m.pedir('coord/acta', s)).final ?? false, false);
  const v = await m.pedir('coord/invitar', { ...s, nombre: 'Beto', correo: 'beto@x.co' }); assert.ok(v.ok, JSON.stringify(v)); const beto = { sesion: await m.entrar('beto@x.co'), festival: 'nuevo' }; assert.deepEqual((await m.pedir('lector', beto)).funciones, []);
  indice = { 'nuevo-2026': { archivo: 'v1.json', ficha: { name: 'Festival Nuevo' } } }; t = new Date(+t + 3 * 60e3); const con = await m.pedir('coord/ver', s); assert.equal(con.funciones.length, 167); assert.ok(con.cierre);
  assert.deepEqual((await m.pedir('lector', beto)).funciones, [], 'nadie eligió sus salas todavía'); const sala = con.funciones[0].sala; assert.ok((await m.pedir('coord/cubrir', { ...s, id: v.id, salas: [sala] })).ok);
  assert.equal((await m.pedir('lector', beto)).funciones.filter(f => f.sala === sala).length, con.funciones.filter(f => f.sala === sala).length);
  assert.deepEqual(await m.pedir('coord/invitar', { ...s, nombre: 'Caro', correo: 'caro@x.co' }), { error: 'función' }, 'con programa ya hay que elegir');
});
test('lo que se guarda no deja ver ninguna sesión', async () => { const m = await dos(); assert.ok(!JSON.stringify(await m.q('select * from voto.equipo_sesion')).includes(m.ana)); const a = await m.q('select detalle from voto.auditoria'); assert.ok(!/@/.test(JSON.stringify(a)), 'el registro no guarda emails'); });
