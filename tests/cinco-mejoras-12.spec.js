// @ts-check
// Duodécima tanda (28 dic 2026): sede sin recuadro vacío, «Cambiar», sede entera en
// Intereses, fechas de los avisos sin partir y hora de salida legible.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
test('CD1 — la sede muestra sus funciones sin un recuadro vacío en medio', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openVenueSheet'; b.dataset.venue = FILMS.find(f => /Cinemateca/.test(f.venue)).venue; document.body.append(b); b.click(); b.remove(); });
  await expect(page.locator('#venue-sheet.open .venue-sheet-dir')).toBeVisible();
  await expect(page.locator('.venue-sheet-map')).toHaveCount(0);
  await page.waitForTimeout(500);
  const hueco = await page.evaluate(() => { const y = q => document.querySelector(q).getBoundingClientRect(); return y('.venue-sheet-dir').top - y('.venue-sheet-addr').bottom; });
  expect(hueco).toBeLessThan(30);
});
test('CD2 — otra opción a esa hora: se lee «Cambiar», con el título completo', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.day === '2026-10-10' && x.time === '20:00'); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  await page.locator('.mplan-t1[data-action]').first().click();
  const b = page.locator('.film-alts button.checkin-opt-add').first();
  await expect(b).toHaveText('Cambiar');
  for (const x of await page.locator('.checkin-opt-title').allTextContents()) expect(x).not.toContain('…');
  const alto = await b.evaluate(e => { const c = getComputedStyle(e, '::after'); return e.getBoundingClientRect().height - parseFloat(c.top) - parseFloat(c.bottom); });
  expect(alto).toBeGreaterThanOrEqual(44);
  await b.click();
  await expect(page.getByText('¿Reemplazar función?')).toBeVisible();
});
test('CD3 — en Intereses la sede se lee entera', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { ['Cobarde', 'La Bola Negra'].forEach(t => watchlist.add(FILMS.find(f => f.title.replace(/\s/g, ' ') === t).title)); });
  await page.locator('#mnav-seleccion').click();
  const m = page.locator('.int-item-meta'); await expect(m.first()).toContainText('Avenida Chile');
  const r = await m.evaluateAll(e => e.map(x => [...x.querySelectorAll('*')].concat(x).some(y => y.scrollWidth > y.clientWidth + 1 && getComputedStyle(y).textOverflow === 'ellipsis')));
  expect(r).not.toContain(true);
});
test('CD4 — en un aviso, el día y su hora no se separan', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => openPelSheet('Muestra de Cortometrajes BIFF Bang'));
  const c = page.locator('.aviso-cual'); await expect(c).toHaveCount(2);
  for (const n of await c.evaluateAll(e => e.map(x => x.getClientRects().length))) expect(n).toBe(1);
  await expect(page.locator('.aviso-txt').first()).not.toContainText(' / ');
});
test('CD5 — «hasta» se lee: 11 px o más', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.day === '2026-10-10' && x.time === '20:00'); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  const t = page.locator('.mplan-t2').first(); await expect(t).toContainText('hasta');
  expect(await t.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(11);
});
