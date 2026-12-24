// Lo que el splash dice y cuáles festivales entran (src/view/splash.js).
const { test, before } = require('node:test');
const assert = require('node:assert');

let S, CFG;
before(async () => {
  globalThis._lang = 'es';
  S = await import('../../src/view/splash.js');
  CFG = (await import('../../src/config.js')).FESTIVAL_CONFIG;
});

test('partirFrase no corta tras palabra débil ni dentro del lugar', () => {
  assert.deepEqual(S.partirFrase('Festival Internacional de Cine de Cartagena de Indias', 'Cartagena'),
    ['Festival Internacional de Cine', 'de Cartagena de Indias']);
  assert.deepEqual(S.partirFrase('Corta'), ['Corta']);
  for (const c of Object.values(CFG)) for (const r of S.partirFrase(S.nombreCorto(c), c.city, 20).slice(0, -1))
    assert.ok(!S.DEBIL.test(r.split(' ').at(-1)), r);
});

test('el lugar: departamento solo si se repite, país solo fuera de Colombia', () => {
  const linea = id => S.textosSplash(CFG[id]).linea;
  assert.match(linea('provinciadevelez2026'), /^Barbosa, Santander · /);
  assert.match(linea('mambe2026'), /^Florencia, Caquetá · /);
  assert.match(linea('leviza2026'), /^[^,]+ · |^\d/);
  assert.match(linea('tribeca2026'), /Estados Unidos · /);
});

test('mesesDe: un festival que cruza de mes o de año está en los dos', () => {
  assert.deepEqual(S.mesesDe({ dates_en: 'NOV 30–DEC 6', festivalStartStr: '2026-11-30T00:00:00' }), ['2026-11', '2026-12']);
  assert.deepEqual(S.mesesDe({ dates_en: 'DEC 28–JAN 3', festivalStartStr: '2026-12-28T00:00:00' }), ['2026-12', '2027-01']);
  assert.deepEqual(S.mesesDe({ dates_en: 'JUL 1–5', festivalStartStr: '2026-06-30T00:00:00' }), ['2026-07']);
});

test('idsDelRiel: corto, y el elegido entra siempre', () => {
  const ids = S.idsDelRiel('ficci65');
  assert.ok(ids.has('ficci65'));
  assert.ok(S.idsDelRiel().size >= 5);
});

test('en español la fecha siempre es día y después mes', () => {
  for (const [id, c] of Object.entries(CFG)) if (c.name && c.group !== 'test' && !c.status)
    assert.match(S.textosSplash(c).linea, /\d+( [a-z]{3})?–\d+ [a-z]{3}( \d{4})?$|^(.* · )?\d+ [a-z]{3}( \d{4})?$/, id);
});
