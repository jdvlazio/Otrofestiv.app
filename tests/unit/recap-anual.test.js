// recapAnual — «Tu 2026 en festivales». Nada que no se pueda afirmar, y la suma
// coincide con «Tu festival» descontando las obras repetidas entre festivales.
const test = require('node:test');
const assert = require('node:assert');
const { loadDomain } = require('../lib/load-domain.js');

let M;
test.before(async () => {
  globalThis._simTime = null; globalThis.FESTIVAL_DATES = {}; globalThis.TZ_OFFSET = '-05:00';
  M = await import('../../src/domain/recap-anual.js');
});
const { recuentoDe, vistasDe } = loadDomain({
  functions: ['toMin', 'minToStr', 'parseDur', 'durEstimada', '_cutSalida', 'blockDuration', 'effectiveDuration', '_festDate', 'simNow',
    'screeningEndDate', 'vistasDe', '_resolveVenue', 'seCalifica', 'obrasDe', 'recuentoDe'],
  globals: { FESTIVAL_DATES: {}, TZ_OFFSET: '-05:00', DEFAULT_DURATION_MIN: 90, _simTime: '2027-01-05T10:00:00-05:00' },
});
const F = (title, x = {}) => ({ title, day: 'd1', time: '18:00', venue: 'S1', duration: '90 min', country: 'Colombia', director: 'Ana Ruiz', ...x });
function fest(id, films, vistas, { ratings = {}, meta, inicio = '2026-03-01' } = {}) {
  const m = meta || Object.fromEntries(vistas.map(t => { const f = films.find(x => x.title === t); return [t, { day: f.day, time: f.time, venue: f.venue }]; }));
  return { id, nombre: id.toUpperCase(), inicio, dates: { d1: inicio, d2: inicio.slice(0, 8) + '02' },
    rec: recuentoDe({ films, vistas: new Set(vistas), schedule: null, meta: m, ratings, venues: {} }) };
}

test('sin nada: ninguna pantalla', () => {
  const r = M.recapAnual([fest('a', [F('X')], [])]);
  assert.deepStrictEqual([r.n, r.eventos, r.festivales.length, M.pantallasDe(r)], [0, 0, 0, []]);
});
test('la misma obra en dos festivales: una vez en el total, una en cada fila, nota más alta', () => {
  const r = M.recapAnual([
    fest('a', [F('Queimada', { work_id: 'w1' }), F('Otra')], ['Queimada', 'Otra'], { ratings: { Queimada: 3 } }),
    fest('b', [F('Queimada!', { work_id: 'w1', country: 'Italia' })], ['Queimada!'], { ratings: { 'Queimada!': 4.5 }, inicio: '2026-09-01' })]);
  assert.strictEqual(r.n, 2);
  assert.deepStrictEqual(r.festivales.map(f => f.n), [2, 1]);
  assert.strictEqual(r.mejores[0].rating, 4.5); assert.strictEqual(r.mejores[0].festNombre, 'B');
  assert.strictEqual(r.paises, 2);
  assert.strictEqual(r.horas, 5, 'el tiempo en sala cuenta las dos veces: 4,5 h → 5');
});
test('mismo título con directores distintos son dos obras; sin director, la misma', () => {
  assert.strictEqual(M.mismaObra(F('Luz'), F('Luz', { director: 'Pedro Gil' })), false);
  assert.strictEqual(M.mismaObra(F('Luz'), F('LUZ', { director: '' })), true);
  assert.strictEqual(M.mismaObra(F('Luz', { tmdb_id: 1 }), F('Luz', { tmdb_id: 2 })), false);
});
test('programa de cortos suma sus cortos; el taller es actividad', () => {
  const films = [F('Prog', { is_cortos: true, film_list: [{ title: 'c1' }, { title: 'c2' }] }), F('Taller', { type: 'event' })];
  const r = M.recapAnual([fest('a', films, ['Prog', 'Taller'])]);
  assert.deepStrictEqual([r.n, r.eventos], [2, 1]);
  assert.deepStrictEqual(M.pantallasDe(r), ['portada', 'obras', 'compartir']);
});
test('solo actividades', () => {
  const r = M.recapAnual([fest('a', [F('Taller', { type: 'event' })], ['Taller'])]);
  assert.deepStrictEqual(M.pantallasDe(r), ['portada', 'actividades', 'compartir']);
  assert.strictEqual(r.horas, null);
});
test('horas: menos del 80 % con duración real en el año → no se dicen', () => {
  const r = M.recapAnual([fest('a', [F('A')], ['A']), fest('b', [F('B', { duration: '' })], ['B'])]);
  assert.strictEqual(r.horas, null);
});
test('día más largo: de la primera función al final de la última, mínimo dos', () => {
  const films = [F('A', { time: '10:00' }), F('B', { time: '20:00' }), F('C', { day: 'd2' }), F('Abierta', { time: '06:00', info: true, type: 'event' })];
  const r = M.recapAnual([fest('a', films, ['A', 'B', 'C', 'Abierta'])]);
  assert.deepStrictEqual([r.dia.fecha, r.dia.minutos, r.dia.obras.map(o => o.title)], ['2026-03-01', 690, ['A', 'B']]);
  assert.deepStrictEqual(M.pantallasDe(r), ['portada', 'obras', 'festival', 'dia', 'calificar', 'compartir']);
  assert.strictEqual(M.recapAnual([fest('a', films, ['A', 'C'])]).dia, null);
});
test('vistasDe usa las fechas y la zona del festival que recibe', () => {
  const st = d => ({ watched: new Set(['M']), notWatched: new Set(['N']), savedAgenda: { schedule: [{ _title: 'P', day: d, time: '18:00', duration: '90 min' }, { _title: 'N', day: 'x', time: '18:00' }] } });
  assert.deepStrictEqual([...vistasDe(st('x'), { x: '2026-09-01' }, '-04:00')], ['M', 'P']);
  assert.deepStrictEqual([...vistasDe(st('x'), { x: '2027-09-01' }, '-04:00')], ['M']);
});
test('festivales del año y vigencia de la entrada', () => {
  const c = (s, x = {}) => ({ name: 'n', storageKey: 'k', festivalStartStr: s, ...x });
  assert.deepStrictEqual(M.festivalesDelAnio({ a: c('2026-03-01'), b: c('2026-09-01'), c: c('2025-09-01'), d: c('2026-05-01', { group: 'test' }), e: c('2026-05-01', { review: true }) }), ['b', 'a']);
  const v = s => M.recapVigente(new Date(s));
  assert.deepStrictEqual([v('2026-12-21T23:59:00-05:00'), v('2026-12-22T00:00:00-05:00'), v('2027-01-31T23:59:00-05:00'), v('2027-02-01T00:00:00-05:00')], [false, true, true, false]);
});
test('teléfono y cuenta: se suman la primera vez, manda lo más nuevo después, y lo no subido gana', () => {
  const e = (w, x = {}) => ({ watched: new Set(w), notWatched: new Set(), watchedMeta: {}, ratings: {}, savedAgenda: null, ...x });
  const local = e(['A'], { notWatched: new Set(['B']), ratings: { A: 3 } });
  const nube = e(['B'], { ratings: { A: 4 }, updated_at: '2026-09-02', savedAgenda: { schedule: [{ _title: 'P' }] } });
  const c = (o) => M.combinarEstado(local, nube, o);
  const suma = c({});
  assert.deepStrictEqual([[...suma.watched], [...suma.notWatched], suma.ratings.A, suma.savedAgenda.schedule.length], [['A', 'B'], [], 4, 1]);
  assert.deepStrictEqual([...c({ sincronizado: '2026-09-01' }).watched], ['B']);
  assert.strictEqual(c({ sincronizado: '2026-09-02' }), local);
  assert.strictEqual(c({ dirty: true, sincronizado: '2026-09-01' }), local);
  assert.strictEqual(M.combinarEstado(local, null), local);
  const vacia = M.combinarEstado(local, e([], { updated_at: '2026-09-02' }), { sincronizado: '2026-09-01' });
  assert.deepStrictEqual([...vacia.watched], ['A'], 'una fila vacía no borra lo del teléfono');
});
test('los festivales van en el orden en que fuiste, no por cantidad de obras', () => {
  const F2 = (t) => F(t, { day: 'd2' });
  const orden = (...l) => M.recapAnual(l).festivales.map(f => f.id);
  assert.deepStrictEqual(orden(fest('muchas', [F('A'), F('B')], ['A', 'B'], { inicio: '2026-09-01' }), fest('una', [F('C')], ['C'])), ['una', 'muchas']);
  // empiezan el mismo día: decide la primera función a la que fuiste
  assert.deepStrictEqual(orden(fest('despues', [F2('A'), F2('B')], ['A', 'B']), fest('antes', [F('C')], ['C'])), ['antes', 'despues']);
  // sin función conocida, el inicio del festival
  assert.deepStrictEqual(orden(fest('b', [F('A')], ['A'], { inicio: '2026-05-01' }), fest('a', [F('C')], ['C'], { meta: {} })), ['a', 'b']);
});
test('una función cancelada del plan no cuenta como vista', () => {
  const e = { watched: new Set(), notWatched: new Set(), savedAgenda: { schedule: [{ ...F('Sí'), _title: 'Sí' }, { ...F('No'), _title: 'No', _cancelled: true }] } };
  assert.deepStrictEqual([...vistasDe(e, { d1: '2026-03-01' }, '-05:00')], ['Sí']);
});
test('si la función agendada se canceló, el recuento toma la que sí viste', () => {
  const X = F('X'), Y = F('X', { day: 'd2', venue: 'S2' });
  const r = recuentoDe({ films: [X, Y], vistas: new Set(['X']), schedule: [{ ...X, _title: 'X', _cancelled: true }], meta: { X: { day: 'd2', time: '18:00', venue: 'S2' } }, ratings: {}, venues: {} });
  assert.strictEqual(r.obras[0].day, 'd2');
});
