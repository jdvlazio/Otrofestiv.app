// @ts-check
// Tanda 32 — taller con la sede una sola vez, programa sin números, Planear con titular, sede de «En curso» sin cortes y pregunta sin reloj.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const MI = 'miradas2026', T = '2026-11-04T10:00:00-05:00';
const abrir = (page, ini) => page.evaluate(i => openPelSheet(FILMS.find(f => f.title.replace(/\u00a0/g, ' ').startsWith(i)).title), ini);
const filas = (page) => page.locator('.blq-filas .pel-sheet-screening').evaluateAll(L => L.map(e =>
  ['.pelicula-day', '.pelicula-time'].map(q => e.querySelector(q).textContent.trim()).join(' ')));

test('MV1 — un taller en una sola sede la dice una vez, y cada día junta sus horas', async ({ page }) => {
  await enterFestival(page, MI, T);
  await abrir(page, 'Colombia es fant');
  await expect(page.locator('.blq-sede .pelicula-venue')).toHaveCount(1);
  await expect(page.locator('.blq .pelicula-venue')).toHaveCount(0);
  expect(await filas(page)).toEqual(['VIE 6 14:00 · 16:00', 'SÁB 7 10:00 · 14:00 · 16:00']);
  const m = await page.evaluate(() => { const x = q => document.querySelector(q).getBoundingClientRect().left;
    return { sede: x('.blq-sede svg'), dia: x('.blq .pelicula-day') }; });
  expect(Math.abs(m.sede - m.dia)).toBeLessThanOrEqual(2);
  // La sede sigue abriendo su hoja, y agendar mete las cinco.
  await page.locator('.blq-cta .blk-add').click();
  expect(await page.evaluate(() => savedAgenda.schedule.filter(s => s._title.replace(/\u00a0/g, ' ').startsWith('Colombia es fant')).length)).toBe(5);
});

test('MV2 — a mitad del día, la hora que ya pasó se apaga y las otras no', async ({ page }) => {
  await enterFestival(page, MI, '2026-11-06T15:30:00-05:00');
  await abrir(page, 'Colombia es fant');
  await expect(page.locator('.hora-ida')).toHaveText(['14:00']);
  expect((await filas(page))).toHaveLength(2);
});

test('MV3 — con sedes distintas cada sesión conserva su fila y su sede', async ({ page }) => {
  await enterFestival(page, MI, T);
  await page.evaluate(() => { const L = FILMS.filter(f => f.title.replace(/\u00a0/g, ' ').startsWith('Colombia es fant'));
    L[0].venue = FILMS.find(f => f.venue && f.venue !== L[1].venue).venue; openPelSheet(L[0].title); });
  await expect(page.locator('.blq-sede')).toHaveCount(0);
  await expect(page.locator('.blq .pelicula-venue')).toHaveCount(5);
});

test('MV4 — las obras de un programa van sin número y con el título sobre el país', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T10:00:00-05:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.film_list && f.film_list.length > 3).title));
  const f = page.locator('.pel-sheet-corto-item').first();
  await expect(f.locator('.mplan-prog-num')).toHaveCount(0);
  const dx = await f.evaluate(e => { const x = q => { const r = document.createRange(); r.selectNodeContents(e.querySelector(q)); return r.getBoundingClientRect().left; };
    return x('.mplan-prog-title') - x('.mplan-prog-dur .datos > span'); });
  expect(Math.abs(dx)).toBeLessThanOrEqual(10);
});

test('MV5 — Planear: un titular antes de calcular, uno solo después, y la pregunta sin reloj', async ({ page }) => {
  await enterFestival(page, MI, T);
  await page.evaluate(() => { [...new Set(FILMS.filter(f => f.time && !f.info).map(f => f.title))].slice(0, 30).forEach(t => watchlist.add(t));
    switchMainNav('mnav-planner'); showAgView(); });
  await expect(page.locator('.pre-titular')).toHaveText(/^\d+ actividades por planear$/);
  await expect(page.locator('.av-fila-valor svg')).toHaveCount(0);
  await page.locator('.av-calc-btn').click();
  await page.locator('.dato-resultado').waitFor();
  await expect(page.locator('.pre-titular')).toHaveCount(0);
});

test('MV6 — «En curso»: la sala baja entera, no se parte', async ({ page }) => {
  await enterFestival(page, MI, T);
  await page.evaluate(() => { const f = FILMS.find(x => x.title.replace(/\u00a0/g, ' ').includes('Manual para observar'));
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  const s = page.locator('.ctx-next-detail .datos > span').last();
  await expect(s).toContainText('Quinto piso');
  expect(await s.evaluate(e => e.getClientRects().length)).toBe(1);
  expect((await s.boundingBox())?.height).toBeLessThan(22);
});
