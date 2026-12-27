// La hora es una sola: 24 horas, convertida al entrar (Juan, 27 dic 2026).
const { test, before } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
let T, F;
before(async () => { T = await import('../../src/domain/time.js'); F = await import('../../src/domain/film.js'); });

test('hora24 convierte 12h y deja intacto lo demás', () => {
  for (const [a, b] of [['8:00 PM', '20:00'], ['12:00 AM', '00:00'], ['12:15 pm', '12:15'], ['9:05AM', '09:05'], ['20:00', '20:00'], ['TBD', 'TBD'], ['', ''], [undefined, undefined]])
    assert.strictEqual(T.hora24(a), b);
});

test('horas24 convierte el Plan, las boletas y las listas sin tocar títulos', () => {
  const plan = { scenarioIdx: 0, schedule: [{ _title: 'Live at 8:00 PM', day: '2026-06-04', time: '7:00 PM' }] };
  const v = T.horas24(plan);
  assert.deepStrictEqual(v.schedule[0], { _title: 'Live at 8:00 PM', day: '2026-06-04', time: '19:00' });
  assert.strictEqual(plan.schedule[0].time, '7:00 PM');
  assert.deepStrictEqual([...T.horas24(new Set(['Obra|2026-06-04|7:00 PM', 'Obra|2026-06-04|19:30']))], ['Obra|2026-06-04|19:00', 'Obra|2026-06-04|19:30']);
  assert.strictEqual(T.horas24(null), null);
});

test('ningún festival publicado llega a la app con hora de 12h', () => {
  const dir = path.join(__dirname, '../../festivals');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const x of F.explodeScreenings(d.films)) assert.ok(!/[AP]M/i.test(x.time || ''), `${f}: ${x.title} ${x.time}`);
  }
});

test('porHora ordena por el reloj', () => {
  assert.deepStrictEqual([{ time: '8:00 PM' }, { time: '10:00 AM' }, { time: '09:30' }].sort(T.porHora).map(x => x.time), ['09:30', '10:00 AM', '8:00 PM']);
});
