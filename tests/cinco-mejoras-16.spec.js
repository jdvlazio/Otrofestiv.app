// @ts-check
// Decimosexta tanda (28 dic 2026): compartir explicado, la cancelada en orden, la sede
// que ya pasó, «Tus mejores» con títulos enteros y «Calificar» legible y sin enlace muerto.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00', F = '2026-10-16T11:00:00-05:00';
const pulsar = (page, a, d = {}) => page.evaluate(([a, d]) => { const b = document.createElement('button'); b.dataset.action = a; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, [a, d]);
test('CR1 — compartir: una hoja que explica cada opción y se cierra', async ({ page }) => {
  await enterFestival(page, B, F);
  await pulsar(page, 'abrirCompartirFestival');
  const o = page.locator('#conflict-modal .opc');
  await expect(o).toHaveCount(2);
  await expect(o.first()).toContainText('Tu resumen en una imagen vertical');
  expect(await page.locator('.conflict-modal-box').evaluate(e => Math.round(innerHeight - e.getBoundingClientRect().bottom))).toBe(0);
  await page.locator('#conflict-modal .cancel').click();
  await expect(page.locator('#conflict-modal')).toHaveCount(0);
});
test('CR1b — compartir Mi Plan habla del Plan, no de un resumen', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.title === 'Gabin' && x.day_order > 2); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); });
  await pulsar(page, 'abrirCompartirPlan');
  const o = page.locator('#conflict-modal .opc');
  await expect(o.first()).toContainText('Tu Plan en una imagen vertical');
  await expect(o.nth(1)).toContainText('Tu Plan, día por día');
});
test('CR2 — en una cancelada, «Buscar reemplazo» va después de la sede', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T18:00:00-05:00');
  await page.evaluate(() => {
    const f = FILMS.find(x => x._cancelled && x.day && x.time);
    watchlist.add(f.title); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    switchMainNav('mnav-miplan'); showAgView();
  });
  const fila = page.locator('.mplan-row:has(.mplan-fix)').first();
  await expect(fila).toBeVisible();
  const y = await fila.evaluate(e => ['.mplan-rtitle', '.mplan-rvenue', '.mplan-fix'].map(s => e.querySelector(s).getBoundingClientRect().top));
  expect(y[0]).toBeLessThan(y[1]); expect(y[1]).toBeLessThan(y[2]);
});
test('CR3 — una sede sin nada pendiente dice «Ya pasaron»; con pendientes, no', async ({ page }) => {
  await enterFestival(page, B, D);
  const v = await page.evaluate(() => ['Comercio', 'Avenida Chile'].map(s => FILMS.find(x => (x.venue || '').includes(s)).venue));
  await pulsar(page, 'openVenueSheet', { venue: v[0] });
  await expect(page.locator('.venue-paso')).toHaveText('Ya pasaron');
  await pulsar(page, 'closeVenueSheet'); await pulsar(page, 'openVenueSheet', { venue: v[1] });
  await expect(page.locator('.venue-paso')).toHaveCount(0);
});
for (const w of [390, 360]) test(`CR4 — «Tus mejores» no corta títulos (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, B, F);
  await page.evaluate(() => {
    const o = ['Como Todo Mortal', 'Gabin', 'Eklipse'].map(t => FILMS.find(f => f.title === t));
    o.forEach((f, i) => { watched.add(f.title); filmRatings[f.title] = 3 + i; });
    state.set('savedAgenda', { scenarioIdx: 0, schedule: o.map(f => ({ ...f, _title: f.title })) });
    switchMainNav('mnav-miplan'); showAgView();
  });
  const t = page.locator('.recap-top-title'); await expect(t).toHaveCount(3);
  expect(await t.evaluateAll(l => l.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
});
test('CR5 — «Calificar» sale en las obras y no en las charlas, y siempre abre', async ({ page }) => {
  await enterFestival(page, B, D);
  const ev = await page.evaluate(() => {
    const e = FILMS.find(f => f.type === 'event').title; watched.add(e); watched.add('Gabin');
    switchMainNav('mnav-seleccion'); showAgView(); return e;
  });
  const it = t => page.locator('.int-item').filter({ hasText: t }).first();
  await expect(it('Gabin').locator('.int-item-rating-empty')).toBeVisible();
  await expect(it(ev.slice(0, 20)).locator('.int-item-rating-empty')).toHaveCount(0);
  await it('Gabin').locator('.int-item-rating-empty').click();
  await expect(page.locator('#pv-rating-sheet')).toHaveClass(/open/);
});
