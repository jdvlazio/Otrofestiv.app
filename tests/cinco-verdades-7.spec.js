// @ts-check
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const VR = 'Competencia VR - Realidad Virtual';

test('CV7-1 — cada día de una actividad abierta dice SU horario', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T17:30:00-05:00');
  await page.evaluate(t => openPelSheet(t), VR);
  await expect(page.locator('#pel-sheet .pelicula-time')).toHaveText(['14:00 a 18:00', '11:00 a 18:00', '11:00 a 18:00']);
  // el rango 2–4 dic sigue vivo el 3: no se apaga
  expect(await page.locator('#pel-sheet .pel-sheet-screening').first().evaluate(e => getComputedStyle(e).opacity)).toBe('1');
});
test('CV7-2 — una actividad abierta ahora no dice «Ya pasó»', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T17:30:00-05:00');
  await page.evaluate(t => openPelSheet(t), VR);
  await expect(page.locator('.pel-sheet-abierta')).toHaveText('Hasta las 18:00');
});
test('CV7-2b — cuando se acaban sus días, sí', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-08T19:00:00-05:00');
  await page.evaluate(t => openPelSheet(t), VR);
  await expect(page.locator('.pel-sheet-abierta')).toHaveText('Ya pasó');
});
test('CV7-3 — la sede dice la sala y el título entero', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T17:30:00-05:00');
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openVenueSheet'; b.dataset.venue = 'Cinemateca de Bogotá - Bogotá'; document.body.append(b); b.click(); b.remove(); });
  await expect(page.locator('.venue-fn-sala').first()).toBeVisible();
  const r = await page.locator('.venue-fn-title').evaluateAll(e => ({ n: e.length, cortados: e.filter(x => x.scrollWidth > x.clientWidth + 1).length }));
  expect(r.n).toBeGreaterThan(5); expect(r.cortados).toBe(0);
});
test('CV7-4 — en la lista, «109 min» no se parte', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T15:30:00-05:00');
  const m = await page.locator('.plist-meta').allTextContents();
  expect(m.some(x => /\d\u00a0min/.test(x))).toBe(true); expect(m.filter(x => /\d min/.test(x))).toEqual([]);
});
test('CV7-5 — la estrella de un corto sin calificar va vacía y tiene nombre', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T17:30:00-05:00');
  await page.evaluate(t => openPelSheet(t), VR);
  const b = page.locator('.corto-rate-btn').first();
  await expect(b).toHaveAccessibleName('Calificar'); await expect(b.locator('svg')).toHaveAttribute('fill', 'none');
});
test('CV7-1b — en una abierta, día, horario y sede van en columnas', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T17:30:00-05:00');
  await page.evaluate(t => openPelSheet(t), VR);
  const f = await page.locator('#pel-sheet .pel-sheet-screening').evaluateAll(e => e.map(r => { const x = s => Math.round(r.querySelector(s).getBoundingClientRect().left);
    const y = s => Math.round(r.querySelector(s).getBoundingClientRect().top); return { dia: x('.pelicula-day'), hora: x('.pelicula-time'), sede: x('.venue-text'), arriba: y('.pelicula-day') - y('.venue-text') }; }));
  expect(f.length).toBe(3); for (const r of f) { expect(r.dia).toBe(r.hora); expect(r.sede).toBe(f[0].sede); expect(Math.abs(r.arriba)).toBeLessThanOrEqual(1); }
});
for (const sesion of [false, true]) test(`CV7-6 — sin hueco antes del Diario, y su final libra la barra (${sesion ? 'con' : 'sin'} sesión)`, async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-25T12:00:00-04:00');
  await page.evaluate(() => { [...new Set(FILMS.filter(f => f.type !== 'event').map(f => f.title))].slice(0, 14).forEach(t => { watchlist.add(t); watched.add(t); filmRatings[t] = 4; }); switchMainNav('mnav-miplan'); showAgView(); });
  await expect(page.locator('.saved-agenda > .ag-section').first()).toBeVisible();
  // con sesión, la línea del email no se dibuja
  if (sesion) await page.evaluate(() => document.querySelector('.saved-agenda > .invitar-cuenta').remove());
  const r = await page.evaluate(() => { const d = document.querySelector('.saved-agenda > .ag-section'); const hueco = d.getBoundingClientRect().top - d.previousElementSibling.getBoundingClientRect().bottom;
    window.scrollTo(0, 1e6); const fin = Math.max(...[...d.querySelectorAll('*')].filter(e => e.offsetParent && !e.children.length).map(e => e.getBoundingClientRect().bottom));
    return { hueco, libre: document.querySelector('#mnav-miplan').getBoundingClientRect().top - fin }; });
  expect(r.hueco).toBeGreaterThanOrEqual(8); expect(r.hueco).toBeLessThanOrEqual(16); expect(r.libre).toBeGreaterThan(0);
});
