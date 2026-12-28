// @ts-check
// Decimoquinta tanda (28 dic 2026): menciones con título, la hoja de cuenta legible,
// cuántas actividades tiene el Plan, sala sin punto colgado y hasta cuándo está abierto.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
const pulsar = (page, a) => page.evaluate(a => { const b = document.createElement('button'); b.dataset.action = a; document.body.append(b); b.click(); b.remove(); }, a);
test('CQ1 — en el palmarés, cada mención dice su título', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-12-28T11:00:00-05:00');
  await pulsar(page, 'openPalmares');
  const m = page.locator('.palm-m');
  expect(await m.count()).toBeGreaterThan(0);
  const r = await m.evaluateAll(l => l.map(e => ({ t: e.querySelector('.palm-mt')?.textContent.trim(), fuera: e.getBoundingClientRect().right > innerWidth })));
  expect(r.every(x => x.t && !x.fuera)).toBe(true);
  await expect(m.first()).toContainText('I Play Rocky');
});
test('CQ2 — el campo del email usa la letra de la app', async ({ page }) => {
  await enterFestival(page, B, D);
  await pulsar(page, 'openAuthSheet');
  const f = await page.evaluate(() => [document.getElementById('auth-email-inp'), document.getElementById('auth-send-btn')].map(e => getComputedStyle(e).fontFamily));
  expect(f[0]).toBe(f[1]);
  expect(await page.locator('#auth-sheet-step1 .auth-sheet-sub').textContent()).toContain('Sin\u00a0contraseña');
});
test('CQ3 — «Tu Plan está listo» dice qué cuenta el número', async ({ page }) => {
  await enterFestival(page, B, D);
  const sub = page.locator('#plan-confirm-sub');
  const abrir = async ts => {
    await page.evaluate(ts => { state.set('savedAgenda', null); watchlist.clear(); ts.forEach(t => watchlist.add(t)); switchMainNav('mnav-planner'); showAgView(); }, ts);
    await pulsar(page, 'runCalc');
    await expect(page.locator('[data-action="saveCurrentScenario"]').first()).toBeVisible();
    await pulsar(page, 'saveCurrentScenario');
  };
  await abrir(['Cobarde']); await expect(sub).toHaveText(/^1 obra · /);
  await page.locator('.plan-confirm-cta').click();
  await abrir(['Cobarde', 'Papaya']); await expect(sub).toHaveText(/^2 obras · /);
});
for (const w of [390, 360]) test(`CQ4 — la sala no deja un punto colgado (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, 'tiff2026', '2026-09-12T11:00:00-04:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => /Darlene/.test(f.title)).title));
  await expect(page.locator('#pel-sheet .datos-txt').first()).toBeVisible();
  // El punto se ve solo si la sala sigue en el renglón: si bajó, queda en el margen recortado.
  const mal = await page.locator('#pel-sheet .datos-txt').evaluateAll(l => l.filter(d => {
    const s = d.children[1].getBoundingClientRect(), p = d.querySelector('.datos-p').getBoundingClientRect();
    const r = [...d.children[0].getClientRects()].pop(), baja = s.top > r.top + 4;
    return baja ? p.right > d.getBoundingClientRect().left + 8.5 : p.left < r.right - 1;
  }).length);
  expect(mal).toBe(0);
});
test('CQ5 — bajo «14:00», lo abierto dice hasta cuándo', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-28T11:00:00-05:00');
  const f = page.locator('.plist-abierta').first();
  await expect(f).toHaveText('Hasta las 18:00');
});
