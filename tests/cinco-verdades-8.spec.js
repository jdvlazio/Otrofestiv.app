// Octava tanda (27 dic 2026): palmarés, horas de hoy, choque de horario, orden del buscador y títulos partidos.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const entra = async (page, id, t) => { await enterFestival(page, id, t); await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' }); };
const accion = (page, a, d = {}) => page.evaluate(([a, d]) => { const b = document.createElement('button'); b.dataset.action = a; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, [a, d]);
const horas = page => page.evaluate(() => ['from', 'to'].map(k => document.getElementById('av-sheet-' + k).value));

test('CV8-1 — palmarés: quien dirige no pesa más que el título, y todo arranca en el mismo margen', async ({ page }) => {
  await entra(page, 'biff2026', '2026-10-20T12:00:00-05:00');
  await accion(page, 'openPalmares');
  const r = await page.evaluate(() => { const q = s => document.querySelector('#palm-sheet ' + s), px = s => parseFloat(getComputedStyle(q(s)).fontSize), x = s => q(s).getBoundingClientRect().left;
    return { t: px('.palm-wt'), d: px('.palm-autoria'), x: ['.hdr-wordmark', '#palm-keyart', '.palm-cat', '.palm-g .palm-po'].map(x) }; });
  expect(r.d).toBeLessThan(r.t); expect(r.x).toEqual([16, 16, 16, 16]);
});

test('CV8-2 — hoy no ofrece bloquear horas que ya pasaron', async ({ page }) => {
  await entra(page, 'biff2026', '2026-10-09T15:40:00-05:00');
  await accion(page, 'openAvSheet');
  expect(await horas(page)).toEqual(['15:30', '18:30']);
  expect(await page.locator('#av-sheet-from option').first().getAttribute('value')).toBe('15:30');
  await page.locator('.av-day-chip[data-day="2026-10-10"]').click();
  expect(await horas(page)).toEqual(['09:00', '12:00']);
  await page.locator('#av-sheet-from').selectOption('19:00'); await page.locator('#av-sheet-to').selectOption('21:00');
  await page.locator('.av-day-chip[data-day="2026-10-09"]').click();
  expect(await horas(page)).toEqual(['19:00', '21:00']);   // lo elegido se respeta
});

test('CV8-2b — tarde en la noche, hasta el fin del día', async ({ page }) => {
  await entra(page, 'biff2026', '2026-10-09T22:10:00-05:00');
  await accion(page, 'openAvSheet');
  expect(await horas(page)).toEqual(['22:00', '23:59']);
});

for (const l of ['es', 'en']) test(`CV8-3 — choque de horario: rótulo chico, con aire, y sin repetirse (${l})`, async ({ page }) => {
  await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), l);
  await entra(page, 'biff2026', '2026-10-09T15:00:00-05:00');
  const b = await page.evaluate(() => { const V = FILMS.filter(f => !f.info && f.time && !screeningPassed(f)); const a = V[0]; state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...a, _title: a.title }] }); const b = V.find(f => f.title !== a.title && f.day === a.day && screensConflict(a, f)); return { title: b.title, day: b.day, time: b.time }; });
  await accion(page, 'addSuggestion', b);
  const r = await page.evaluate(() => { const e = document.querySelector('.conflict-hdr .ctx-eyebrow'), s = e.querySelector('svg').getBoundingClientRect(), t = e.querySelector('span') || e, g = document.createRange(); g.selectNodeContents(e.lastChild); const T = document.querySelector('#conflict-title-el');
    return { aire: g.getBoundingClientRect().left - s.right, e: parseFloat(getComputedStyle(e).fontSize), t: parseFloat(getComputedStyle(T).fontSize), txt: T.textContent }; });
  expect(r.aire).toBeGreaterThanOrEqual(3); expect(r.e).toBeLessThan(r.t);
  expect(r.txt).toBe(l === 'en' ? 'They overlap in time' : 'Se solapan en el mismo tramo');
});

test('CV8-4 — buscador: lo que ya pasó va después, salvo que se busque por su nombre', async ({ page }) => {
  await entra(page, 'biff2026', '2026-10-09T15:30:00-05:00');
  await accion(page, 'searchOpen');
  const campo = page.locator('#search-input, .search-input').first();
  await campo.fill('ci');
  await expect(page.locator('.search-item-prox').first()).toBeVisible();
  expect((await page.locator('.search-item-prox').allTextContents()).slice(0, 4)).not.toContain('Ya pasó');
  await campo.fill('¿Puede Iberoamérica crear su propio circuito');   // buscada por su nombre, sale primera
  await expect(page.locator('.search-item-title').first()).toContainText('Iberoamérica');
});

test('CV8-5 — un título de dos renglones no deja un número solo', async ({ page }) => {
  await entra(page, 'bogoshorts2026', '2026-12-03T12:00:00-05:00');
  await page.evaluate(() => watchlist.add('Competencia Internacional Animación 2'));
  await page.locator('#mnav-seleccion').click();
  const r = await page.locator('.int-item-name', { hasText: 'Animación 2' }).first().evaluate(e => { const n = document.createTreeWalker(e, 4).nextNode(), r = document.createRange(); r.selectNodeContents(n); const c = [...r.getClientRects()]; return { n: c.length, ult: c[c.length - 1].width }; });
  expect(r.n).toBe(2); expect(r.ult).toBeGreaterThan(60);
  // y un artículo o preposición baja con lo suyo
  expect(await page.evaluate(async () => (await import('/src/view/helpers.js')).tituloCortes('Un Homenaje a César, de la A a la Z'))).toBe('Un\u00a0Homenaje a\u00a0César, de\u00a0la\u00a0A\u00a0a\u00a0la\u00a0Z');
});
