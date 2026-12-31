// @ts-check
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const lista = page => page.evaluate(() => { activeDay = 'all'; programaViewMode = 'list'; _renderProgramaContent(true); });

test('CV5-1 y 2 — los días van en orden, y Programa muestra los que faltan', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-12T13:00:00-04:00');
  await lista(page);
  const r = await page.evaluate(() => [...document.querySelectorAll('.plist-item:not(.past-card)')].map(e => [...e.querySelectorAll('.pelicula-day')].map(d => DAY_KEYS.indexOf(d.dataset.day))).filter(a => a.length));
  expect(r.length).toBeGreaterThan(50);
  for (const d of r) expect(d).toEqual([...d].sort((a, b) => a - b));
  const hoy = await page.evaluate(() => DAY_KEYS.findIndex(d => FESTIVAL_DATES[d] === '2026-09-12'));
  expect(Math.min(...r.filter(d => d.length > 1).flat())).toBe(hoy);
});
test('CV5-3 — Intereses dice cuántas sedes más', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-08T08:00:00-05:00');
  const n = await page.evaluate(() => { const f = FILMS.find(f => new Set(FILMS.filter(x => x.title === f.title && !x._cancelled).map(x => x.venue)).size === 2); watchlist.add(f.title); return f.title; });
  await page.locator('#mnav-seleccion').click();
  await expect(page.locator(`.int-item[data-title="${n}"] .int-item-meta`)).toContainText('+1 sede');
});
test('CV5-4 — lo que ya está en tu Plan no se cuenta «por planear»', async ({ page }) => {
  await enterFestival(page, 'ficma2026', '2026-09-20T08:00:00-05:00');
  const pon = n => page.evaluate(n => { const P = ['La Grazia', 'La tortue rouge'].map(t => FILMS.find(f => f.title === t)); P.forEach(f => watchlist.add(f.title));
    state.set('savedAgenda', { scenarioIdx: 0, schedule: P.slice(0, n).map(f => ({ ...f, _title: f.title })) }); }, n);
  await pon(2); await page.locator('#mnav-planner').click();
  await expect(page.locator('.pre-resumen')).toHaveText('2 obras, ya en tu Plan');
  await page.locator('#mnav-miplan').click(); await pon(1); await page.locator('#mnav-planner').click();
  await expect(page.locator('.pre-titular')).toHaveText('1 obra por planear');
  await expect(page.locator('.pre-resumen .dato-linea')).toHaveText('1 ya en tu Plan');
});
test('CV5-5 — con varios avisos se ve uno y el resto a un toque', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-29T15:00:00-05:00');
  const b = page.locator('#notices-banner .notice-banner'), mas = page.locator('.notice-mas');
  await expect(b).toHaveCount(1); await expect(mas).toHaveText('Ver 2 avisos más');
  await mas.click(); await expect(b).toHaveCount(3); await expect(mas).toHaveText('Ver menos');
  await mas.click(); await expect(b).toHaveCount(1);
  await page.locator('.notice-banner-close').click(); await expect(mas).toHaveText('Ver 1 aviso más');
});
test('CV5-3b — con una sede larga, «+1 sede» y la duración no se cortan', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-08T08:00:00-05:00');
  await page.evaluate(() => watchlist.add('We Are Aliens'));
  await page.locator('#mnav-seleccion').click();
  const r = await page.locator('.int-item-meta').first().evaluate(e => { const p = e.getBoundingClientRect(), u = e.lastElementChild.getBoundingClientRect(); return { sobra: p.right - u.right, txt: e.lastElementChild.textContent }; });
  expect(r.txt).toContain('sede'); expect(r.txt).toContain('min'); expect(r.sobra).toBeGreaterThanOrEqual(-0.5);
});
