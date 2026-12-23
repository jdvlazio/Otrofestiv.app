// El programa que llega solo del almacén, con el FICCI 65 de verdad: 168 funciones, 14 salas, 6 días.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import crypto from 'node:crypto';
import { base } from './motor.mjs'; import { llavesNuevas } from '../nucleo.mjs'; import { almacen } from '../programa/almacen.mjs'; import { convertir, afiche } from '../programa/convertir.mjs'; import { revisarFestival } from '../programa/revisar.mjs'; import { coordinacion, generales } from '../api.mjs';
const FICCI = JSON.parse(fs.readFileSync(new URL('../../../../../festivals/ficci-65.json', import.meta.url))), llaves = llavesNuevas(), copia = x => structuredClone(x), MIN = 60e3, F = 'ficci65';
// Un almacén de mentira que se puede editar: el índice y el archivo de cada versión, con su resumen.
async function armar(datos = FICCI, ahora = '2026-04-10T12:00:00Z') {
  let t = +new Date(ahora), roto = false, bajadas = 0; const version = d => { const x = JSON.stringify(d), sha256 = crypto.createHash('sha256').update(x).digest('hex'); return { x, sha256, archivo: `festivales/ficci-65/${sha256.slice(0, 12)}.json` }; };
  let v = version(datos); const buscar = async u => { if (roto) throw new Error('sin red'); if (u.includes('/indice.json')) return new Response(JSON.stringify({ festivales: { 'ficci-65': { archivo: v.archivo, sha256: v.sha256, ficha: { name: 'FICCI 65' } } } })); bajadas++; assert.ok(u.endsWith(v.archivo)); return new Response(v.x); };
  const alm = almacen({ buscar }), api = await base({ llaves, ahora: () => new Date(t), url: 'https://x.test', almacen: { ...alm, indice: () => alm.indice(true) } });
  return { api, hora: h => { t = +new Date(h); }, mas: m => { t += m * MIN; }, publicar: d => { v = version(d); }, romper: si => { roto = si; }, bajadas: () => bajadas,
    coord: coordinacion(api, { prueba: false, controles: false, url: 'https://x.test' }), fun: id => api.uno('select * from voto.funcion where id=$1', [`${F}-${id}`]) };
}
const persona = async (api, n, hora) => { await api.q('insert into voto.pase values($1,$2,$2,$3)', [n, `${n}@x.test`, hora]); return n; };
const escanear = async (s, vol, f, pase, hora) => (await s.api.uno('select voto.escanear($1,$2,$3,$4,$4) r', [vol, `${F}-${f}`, pase, hora])).r;
const uno = FICCI.films.find(f => f.title === 'Feito Pipa'), doble = FICCI.films.filter(f => ['Planas, testimonio de un etnocidio', 'Campesinos'].includes(f.title) && f.day === 'Viernes');

test('FICCI entero: nada se pierde y todo trae afiche', async () => {
  const s = await armar(), r = await s.api.crearDelAlmacen('ficci-65'); assert.equal(r.funciones, 168); assert.equal(r.obras, 100); assert.equal(r.nombre, 'FICCI 65'); assert.equal(r.id, F); assert.ok(r.clave);
  const d = await s.coord.ver({}, F); assert.equal(d.funciones.length, 167, 'la función doble se ve una sola vez');
  for (const f of FICCI.films) { const x = await s.fun(f.id); assert.equal(+x.inicio, +new Date(`${FICCI.festivalDates[f.day]}T${f.time}:00-05:00`)); assert.equal(x.sala, f.venue); }
  const { obras } = await s.api.afiches(F); assert.equal(Object.keys(obras).length, 100); for (const o of Object.values(obras)) assert.ok(o.afiche || o.piezas?.length > 1); assert.ok(Object.values(obras).every(o => !o.afiche || /^(https:|data:image)/.test(o.afiche)));
  assert.equal(r.avisos.filter(a => a.startsWith('misma sala')).length, 2);
});
test('Todos los festivales publicados se convierten, o dicen por qué no', () => {
  const dir = new URL('../../../../../festivals/', import.meta.url); let bien = 0;
  for (const n of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) { const d = JSON.parse(fs.readFileSync(new URL(n, dir))); if (!d.films) continue; const r = convertir(d, { id: 'x', nombre: 'x' });
    if (d.timezoneOffset !== '-05:00') { assert.ok(r.error, n); continue; }
    const ids = r.festival.funciones.map(f => f.id); assert.equal(new Set(ids).size, ids.length, `${n}: función repetida`); assert.ok(r.festival.funciones.every(f => f.duracion > 0 && f.duracion <= 1440 && f.sala), n); bien++; }
  assert.ok(bien > 40);
});
test('La ficha lleva banderas, duración, género y año, y en una función doble cuánto dura todo', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const { obras } = await s.api.afiches(F), o = Object.values(obras); assert.ok(o.every(x => x.datos.banderas && x.datos.duracion > 0));
  const v = await s.api.invitar(F, 'Ana', { salas: [...new Set(FICCI.films.map(f => f.venue))].slice(0, 200) }), l = (await s.api.verLector(v.token)).funciones, suya = l.find(f => f.id === `${F}-${uno.id}`);
  assert.ok(suya.datos.banderas); assert.equal(suya.dura, suya.datos.duracion); assert.equal(suya.propio, suya.titulo); assert.equal(typeof suya.direccion, 'string');
  const dobles = await s.api.q('select con,array_agg((o.datos->>\'duracion\')::int) d from voto.funcion f join voto.obra o on o.id=f.obra where con is not null group by con'); assert.ok(dobles.length);
  for (const { con, d } of dobles) { const f = l.find(x => x.id === con); assert.notEqual(f.propio, f.titulo); assert.equal(f.dura, f.datos.duracion + d.reduce((a, b) => a + b, 0)); }
  await s.api.q('update voto.obra set datos=null where id=(select obra from voto.funcion where con=$1 limit 1)', [dobles[0].con]); assert.equal((await s.api.verLector(v.token)).funciones.find(x => x.id === dobles[0].con).dura, null, 'si falta una no se inventa');
});
test('Afiches: dirección completa y segura', () => {
  assert.equal(afiche('/assets/a/b.jpg'), 'https://otrofestiv.app/assets/a/b.jpg'); assert.equal(afiche('/abc.jpg'), 'https://image.tmdb.org/t/p/w342/abc.jpg'); assert.equal(afiche('https://image.tmdb.org/t/p/w185/a.jpg'), 'https://image.tmdb.org/t/p/w342/a.jpg');
  for (const x of ['javascript:alert(1)', 'data:text/html,x', 'data:image/svg+xml;base64,AAAA', '//x', null, '']) assert.ok(!afiche(x) || afiche(x).startsWith('https://'), x);
});
test('Cambia hora y sala: se pone al día solo y se recuerda lo anterior', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const d = copia(FICCI), f = d.films.find(x => x.id === uno.id); f.time = '20:30'; f.venue = 'Teatro Adolfo Mejía'; s.publicar(d);
  await s.coord.ver({}, F); assert.equal((await s.fun(uno.id)).sala, uno.venue, 'antes de dos minutos no pregunta'); s.mas(3); await s.coord.ver({}, F);
  const x = await s.fun(uno.id); assert.equal(x.sala, 'Teatro Adolfo Mejía'); assert.equal(x.antes.sala, uno.venue); assert.equal(+x.inicio - +new Date(x.antes.inicio), 90 * MIN);
  s.publicar(FICCI); s.mas(3); await s.coord.ver({}, F); assert.equal((await s.fun(uno.id)).antes, null, 'volvió a como estaba'); assert.equal(s.bajadas(), 3); s.mas(3); await s.coord.ver({}, F); assert.equal(s.bajadas(), 3, 'sin cambios no baja nada');
});
test('Una función que desaparece queda cancelada, y si vuelve, vuelve con sus entradas', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const v = await s.api.invitar(F, 'Ana', { salas: [uno.venue], dias: [] }), ini = +new Date('2026-04-14T19:00:00-05:00'); await persona(s.api, 'p1', new Date(ini - 60 * MIN)); s.hora(ini - 10 * MIN);
  assert.equal((await escanear(s, v.id, uno.id, 'p1', new Date(ini - 10 * MIN))).estado, 'ok'); const d = copia(FICCI); d.films = d.films.filter(x => x.id !== uno.id); s.publicar(d); s.mas(3); await s.coord.ver({}, F);
  assert.equal((await s.fun(uno.id)).cancelada, true); s.publicar(FICCI); s.mas(3); await s.coord.ver({}, F); assert.equal((await s.fun(uno.id)).cancelada, false); assert.equal((await s.api.verPase('p1')).funciones.length, 1);
});
test('Un aviso de cancelación del festival también cancela', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const d = copia(FICCI); d.avisos = [{ type: 'cancelled', title: uno.title, date: uno.day }]; s.publicar(d); s.mas(3); await s.coord.ver({}, F); assert.equal((await s.fun(uno.id)).cancelada, true);
});
test('Lo que ya abrió su votación no se toca', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const x = await s.fun(uno.id); s.hora(+x.inicio + 90 * MIN); const d = copia(FICCI), f = d.films.find(y => y.id === uno.id); f.time = '21:00'; f.venue = 'aecid'; f.duration = '10 min'; s.publicar(d); s.mas(3); await s.coord.ver({}, F);
  const y = await s.fun(uno.id); assert.deepEqual([+y.inicio, y.sala, y.duracion], [+x.inicio, x.sala, x.duracion]); d.films = d.films.filter(z => z.id !== uno.id); s.publicar(d); s.mas(3); await s.coord.ver({}, F); assert.equal((await s.fun(uno.id)).cancelada, false);
});
test('Con gente adentro se acepta un atraso, no otro día', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const v = await s.api.invitar(F, 'Ana', { salas: [uno.venue] }), x = await s.fun(uno.id); await persona(s.api, 'p1', new Date(+x.inicio - 60 * MIN)); s.hora(+x.inicio - 5 * MIN); await escanear(s, v.id, uno.id, 'p1', new Date(+x.inicio - 5 * MIN));
  const d = copia(FICCI), f = d.films.find(y => y.id === uno.id); f.day = 'Jueves'; s.publicar(d); s.mas(3); await s.coord.ver({}, F); assert.equal(+(await s.fun(uno.id)).inicio, +x.inicio); f.day = 'Martes'; f.time = '19:40'; s.publicar(d); s.mas(3); await s.coord.ver({}, F); assert.equal(+(await s.fun(uno.id)).inicio, +x.inicio + 40 * MIN);
});
test('Si falta medio programa no cambia nada, se avisa, y Otrofestiv puede aceptarlo', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const d = copia(FICCI); d.films = d.films.slice(0, 60); s.publicar(d); s.mas(3); let r = await s.coord.ver({}, F); assert.equal(r.pendiente, true); assert.equal((await s.api.uno('select count(*)::int n from voto.funcion where cancelada')).n, 0);
  const antes = s.bajadas(); s.mas(3); await s.coord.ver({}, F); assert.equal(s.bajadas(), antes, 'no insiste con la misma versión'); const g = generales(s.api, { url: '' }); r = await g.programa({ id: F, forzar: true }); assert.equal(r.canceladas, 108); assert.equal((await s.coord.ver({}, F)).pendiente, false);
  const v = await armar(); await v.api.crearDelAlmacen('ficci-65'); v.publicar({ ...copia(FICCI), films: [] }); v.mas(3); await v.coord.ver({}, F); assert.equal((await v.api.uno('select count(*)::int n from voto.funcion where cancelada')).n, 0, 'un archivo vacío no cancela nada');
});
test('El almacén caído o un archivo dañado no frenan a nadie', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const v = await s.api.invitar(F, 'Ana', { salas: [uno.venue] }); s.romper(true); s.mas(3); assert.equal((await s.coord.ver({}, F)).funciones.length, 167); s.mas(3); assert.equal((await s.api.verLector(v.token)).funciones.length, 1);
  const malo = almacen({ buscar: async () => new Response('{}') }); await assert.rejects(malo.version({ archivo: 'festivales/a/000000000000.json', sha256: 'x' })); await assert.rejects(malo.version({ archivo: '../otra.json' }));
});
test('Voluntarios por sala y día: lo nuevo y lo movido les llega solo', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const T = 'Teatro Adolfo Mejía', a = await s.api.invitar(F, 'Ana', { salas: [T], dias: ['2026-04-14', '2026-04-15'] }), b = await s.api.invitar(F, 'Beto', { salas: [T] }), n = async x => (await s.api.verLector(x.token)).funciones;
  const mie = FICCI.films.filter(f => f.venue === T && f.day === 'Miércoles').length; assert.equal((await n(a)).length, mie); assert.equal((await n(b)).length, 23, '24 con la doble en una');
  const d = copia(FICCI); d.films.find(x => x.id === uno.id).venue = T; d.films.push({ ...copia(uno), id: 'f_nueva00001', title: 'Sorpresa', work_id: undefined, day: 'Miércoles', time: '23:00', venue: T }); s.publicar(d); s.mas(3); await s.coord.ver({}, F);
  assert.equal((await n(a)).length, mie + 2); assert.equal((await n(b)).length, 25); const e = copia(d); for (const f of e.films) if (f.venue === T) f.venue = 'Teatro Mejía'; s.publicar(e); s.mas(3); await s.coord.ver({}, F); assert.equal((await n(b)).length, 25, 'la sala cambió de nombre');
  assert.ok((await s.api.invitar(F, 'Caro', { salas: ['No existe'] })).error); assert.equal((await s.api.q('select 1 from voto.voluntario')).length, 2); const v = await s.api.renovar(F, b.id); assert.ok((await s.api.verLector(b.token)).error); assert.equal((await s.api.verLector(v.token)).nombre, 'Beto'); await s.api.baja(F, b.id); assert.ok((await s.api.renovar(F, b.id)).error);
});
test('Función doble: una entrada, dos votos, y una corrección mueve las dos', async () => {
  const s = await armar(), [p, c] = doble; await s.api.crearDelAlmacen('ficci-65'); const con = (await s.fun(c.id)).con; assert.equal(con, `${F}-${p.id}`);
  const v = await s.api.invitar(F, 'Ana', { salas: [p.venue] }), ini = +(await s.fun(p.id)).inicio; for (let i = 0; i < 6; i++) await persona(s.api, `p${i}`, new Date(ini - 60 * MIN)); s.hora(ini);
  for (let i = 0; i < 6; i++) assert.equal((await escanear(s, v.id, i % 2 ? c.id : p.id, `p${i}`, new Date(ini))).estado, 'ok'); assert.equal((await escanear(s, v.id, c.id, 'p0', new Date(ini))).estado, 'repetido');
  let y = await s.api.verPase('p0'); assert.equal(y.funciones.length, 2); assert.equal(+y.funciones[0].abre, ini + 27 * MIN); assert.equal(+y.funciones[1].abre, ini + 78 * MIN); s.hora(ini + 90 * MIN); for (let i = 0; i < 6; i++) for (const x of (await s.api.verPase(`p${i}`)).funciones) assert.ok((await s.api.votar(x.boleta, 4)).ok);
  const m = await s.api.q('select motivo from voto.por_que_no_suma where id=any($1::text[])', [[`${F}-${p.id}`, `${F}-${c.id}`]]); assert.deepEqual(m.map(x => x.motivo), [null, null]);
  const otra = (await s.coord.ver({}, F)).funciones.find(f => f.sala === p.venue && +new Date(f.inicio) > ini + 60 * MIN), r = await s.api.reasignar(F, v.id, `${F}-${c.id}`, otra.id); assert.equal(r.escaneos, 6); y = await s.api.verPase('p0'); assert.deepEqual(y.funciones.map(f => f.id), [otra.id]);
  const k = (await s.coord.ver({}, F)).correccion; assert.ok((await s.api.deshacer(F, k.id)).ok); assert.equal((await s.api.verPase('p0')).funciones.length, 2); assert.deepEqual((await s.api.verPase('p0')).funciones.map(f => f.puntaje), [4, 4]);
});
test('Ensayo: las fechas se corren y queda marcado como prueba', async () => {
  const s = await armar(FICCI, '2027-01-15T12:00:00Z'), r = await s.api.crearDelAlmacen('ficci-65', 276); assert.equal(r.id, 'ensayoficci65'); const x = await s.api.uno('select inicio from voto.funcion where id=$1', [`ensayoficci65-${uno.id}`]); assert.equal(x.inicio.toISOString(), '2027-01-16T00:00:00.000Z'); assert.equal((await s.api.uno('select prueba from voto.festival')).prueba, true);
});
test('Lo que viaja cada 10 segundos es poco', async () => {
  const s = await armar(); await s.api.crearDelAlmacen('ficci-65'); const v = await s.api.invitar(F, 'Ana', { salas: [uno.venue] }), id = `${F}-${uno.id}`, ini = (await s.fun(uno.id)).inicio; await persona(s.api, 'p', new Date(+ini - 60 * MIN)); s.hora(ini); const a = await s.coord.ver({}, F), igual = await s.coord.ver({ huella: a.huella }, F); assert.equal(igual.igual, true); assert.equal((await escanear(s, v.id, uno.id, 'p', ini)).estado, 'ok');
  const b = await s.coord.ver({ huella: a.huella, programa: a.programa }, F); assert.equal(b.funciones, undefined); assert.deepEqual(b.cuentas[id], [1, 0, null]); assert.ok(JSON.stringify(b).length < 1500); assert.ok(JSON.stringify(a).length < 90e3, `${JSON.stringify(a).length}`);
});

test('Los avisos se leen como en la app: el primero que coincide, por ciudad o por título y fecha', () => {
  const f = { title: 'Una', day: 'Lunes', time: '19:00', venue: 'Sala', duration: '90 min' }, datos = (avisos, x = {}) => ({ timezoneOffset: '-05:00', festivalDates: { Lunes: '2027-04-12' }, venues: { Sala: { city: 'Cartagena' } }, films: [{ ...f, ...x }], avisos }), hay = (...x) => convertir(datos(...x), { id: 'x', nombre: 'x' }).festival.funciones;
  assert.equal(hay([{ type: 'info', title: 'Una' }]).length, 1, 'uno informativo no cancela'); assert.equal(hay([{ type: 'info', title: 'Una' }, { type: 'cancelled', title: 'Una' }]).length, 0, 'uno informativo no tapa al siguiente'); assert.equal(hay([{ type: 'cancelled', cities: ['Cartagena'] }]).length, 0); assert.equal(hay([{ type: 'cancelled', cities: ['Bogotá'], title: 'Una' }]).length, 1);
  assert.equal(hay([{ type: 'cancelled', title: 'Una', date: 'Martes' }]).length, 1); const [m] = hay([{ type: 'rescheduled', title: 'Una', newTime: '21:00' }, { type: 'cancelled', title: 'Una' }]); assert.equal(m.inicio, '2027-04-13T02:00:00.000Z');
  for (const time of ['25:00', '19h', '', null]) assert.equal(hay([], { time }).length, 0, `hora ${time}`); assert.equal(hay([], { time: '7:00 PM' })[0].inicio, '2027-04-13T00:00:00.000Z');
});
test('La programación se revisa entera antes de entrar', () => {
  const base = () => ({ id: 'x', nombre: 'X', obras: [{ id: 'a', titulo: 'A', direccion: '' }, { id: 'b', titulo: 'B', direccion: '' }], funciones: [{ id: 'f', obra: 'a', sala: 'Uno', inicio: '2027-04-14T19:00:00-05:00', duracion: 90 }, { id: 'g', obra: 'b', sala: 'Uno', inicio: '2027-04-14T19:00:00-05:00', duracion: 90, con: 'f' }] });
  const con = cambio => { const d = base(); cambio(d); return revisarFestival(d); }; assert.equal(con(() => {}), null);
  for (const cambio of [d => { d.funciones[1].con = 'nada'; }, d => { d.funciones[1].con = 'g'; }, d => { d.funciones[1].sala = 'Dos'; }, d => { d.funciones[0].con = 'g'; }, d => { d.obras[0].afiche = 'javascript:alert(1)'; }, d => { d.obras[0].piezas = [{ t: 1 }]; }, d => { d.obras[0].seccion = 5; }]) assert.ok(con(cambio), String(cambio));
});
test('Si el programa nuevo no se puede leer, Otrofestiv lo ve y no se repite', async () => {
  const s = await armar(), g = generales(s.api, { url: '' }), como = async () => (await g.ver()).festivales[0].programa; await s.api.crearDelAlmacen('ficci-65'); assert.ok(!(await como()).falla); assert.equal((await como()).avisos.length, 2);
  s.publicar({ ...copia(FICCI), timezoneOffset: '-03:00' }); for (let i = 0; i < 3; i++) { s.mas(3); await s.coord.ver({}, F); } assert.equal((await como()).falla, 'zona horaria');
  assert.equal((await s.api.uno(`select count(*)::int n from voto.auditoria where accion='programa'`)).n, 2, 'una falla igual se anota una vez'); s.romper(true); s.mas(3); await s.coord.ver({}, F); assert.match((await como()).falla, /almacén/);
  s.romper(false); s.publicar({ ...copia(FICCI), nota: 'otra' }); s.mas(3); await s.coord.ver({}, F); assert.ok(!(await como()).falla, 'cuando se arregla, deja de avisar');
});
