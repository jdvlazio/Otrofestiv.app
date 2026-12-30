// @ts-check
// Decimoséptima tanda (28 dic 2026): la flecha solo al subir, Recalcular en su renglón,
// la hoja del nombre con el botón de la app y la sede de una charla en gris.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
const pulsar = (page, a) => page.evaluate(a => { const b = document.createElement('button'); b.dataset.action = a; document.body.append(b); b.click(); b.remove(); }, a);
const gris = 'rgb(142, 145, 150)';
test('CS1 — la flecha no sale bajando; sale al subir y se va arriba del todo', async ({ page }) => {
  await enterFestival(page, B, D);
  const f = page.locator('#back-top');
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 900); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500);
  await expect(f).not.toHaveClass(/visible/);
  await page.mouse.wheel(0, -200); await expect(f).toHaveClass(/visible/);
  await f.click(); await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(f).not.toHaveClass(/visible/);
});
for (const w of [390, 360]) test(`CS2 — con el resultado, Recalcular comparte renglón con la cuenta (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, B, D);
  await page.evaluate(() => { ['Gabin', 'Cobarde', 'Papaya'].forEach(t => watchlist.add(t)); switchMainNav('mnav-planner'); showAgView(); });
  await pulsar(page, 'runCalc');
  const r = page.locator('.av-calc-btn.recalc'); await expect(r).toBeVisible();
  const m = await page.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(); const a = q('.dato-resultado .res-titular'), b = q('.av-calc-btn.recalc'), c = q('.av-plus-btn'); return { dy: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2), pisa: a.right > b.left, der: Math.abs(b.right - c.right) }; });
  // Con la cuenta larga, la cuenta parte renglón y el botón no se mueve de su lado.
  const l = await page.evaluate(() => { const d = document.querySelector('.dato-resultado .res-titular'); d.textContent = '10 actividades · 5 días · 2 de 3 prioridades'; const q = s => document.querySelector(s).getBoundingClientRect(); const a = q('.dato-resultado .res-titular'), b = q('.av-calc-btn.recalc'); return { dy: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2), pisa: a.right > b.left }; });
  expect(l.dy).toBeLessThan(2); expect(l.pisa).toBe(false);
  expect(m.dy).toBeLessThan(2); expect(m.pisa).toBe(false); expect(m.der).toBeLessThan(1);
});
test('CS3 — la hoja del nombre usa el botón de la app', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.title === 'Gabin' && x.day_order > 2); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); });
  await pulsar(page, 'abrirCompartirPlan');
  await page.locator('#conflict-modal .opc').nth(1).click();
  const c = page.locator('#dname-save'); await expect(c).toBeVisible();
  expect(await c.evaluate(e => parseFloat(getComputedStyle(e).borderRadius) >= e.offsetHeight / 2)).toBe(true);
});
test('CS4 — en Mi Plan, la sede de una charla se lee como cualquier otra', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.type === 'event' && x.day_order >= 2 && x.time); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  const v = page.locator('.mplan-row .mplan-rvenue').first(); await expect(v).toBeVisible();
  expect(await v.evaluate(e => getComputedStyle(e).color)).toBe(gris);
});
