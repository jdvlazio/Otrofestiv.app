// Tanda 27 — cards más livianas: el afiche no repite el título, los íconos sin disco, un solo
// titular en Planear, los contadores sin anillo y la ciudad del día dicha en la banda.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const planear = async (page, fest, t) => {
  await enterFestival(page, fest, t);
  await page.evaluate(() => { FILMS.filter(x => x.day && x.time && !x.info).slice(0, 60).filter((x, i) => i % 6 === 0).forEach(x => watchlist.add(x.title)); switchMainNav('mnav-planner'); showAgView(); });
  await page.locator('[data-action="runCalc"]:visible').first().click();
  await expect(page.locator('.dato-resultado')).toBeVisible();
};

test('DB1 · Listas: el afiche de una actividad dice su tipo y no repite el título; la grilla sí lo lleva', async ({ page }) => {
  await enterFestival(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  const txt = sel => page.locator(sel).evaluateAll(l => l.map(e => decodeURIComponent(/** @type {HTMLImageElement} */(e).src)).filter(s => s.startsWith('data:')).map(s => (s.match(/<text[^>]*>([^<]*)/g) || []).map(x => x.replace(/.*>/, ''))));
  const l = (await txt('.plist-poster img')).filter(x => x.length);
  expect(l.length).toBeGreaterThan(2);
  for (const t of l) { expect(t.length).toBeLessThanOrEqual(2); expect(t[0]).toBe(t[0].toUpperCase()); }
  await page.locator('[data-action="toggleProgramaView"]:visible').first().click();
  await expect.poll(async () => (await txt('.poster-card img')).some(t => t.length > 2)).toBe(true);
});

test('DB2 · Planear: íconos sin disco, con 44 px de toque, y la sede sin pin', async ({ page }) => {
  await planear(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  const r = await page.locator('.col-end>.ag-fi-btn:visible').evaluateAll(l => l.map(e => ({ f: getComputedStyle(e).backgroundColor, w: e.getBoundingClientRect().width + 14, d: e.getBoundingClientRect().right })));
  expect(r.length).toBeGreaterThan(3);
  for (const x of r) { expect(x.f).toBe('rgba(0, 0, 0, 0)'); expect(x.w).toBeGreaterThanOrEqual(44); expect(x.d).toBeLessThanOrEqual(390); }
  await expect(page.locator('#ag-result .saved-venue svg')).toHaveCount(0);
});

test('DB3 · Planear: con resultado hay un solo titular y «Recalcular» va en su renglón', async ({ page }) => {
  await planear(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  await expect(page.locator('.pre-resumen')).toHaveCount(0);
  await expect(page.locator('[data-action="runCalc"]:visible')).toHaveCount(1);
  const b = await page.locator('.dato-resultado .recalc').boundingBox(), d = await page.locator('.dato-resultado').boundingBox();
  expect(b.y - d.y).toBeLessThan(6); expect(Math.abs(b.x + b.width - d.x - d.width)).toBeLessThan(1);
  await page.locator('.dato-resultado .recalc').click();
  await expect(page.locator('.dato-resultado')).toBeVisible();
  await page.evaluate(() => { watchlist.delete([...watchlist][0]); showAgView(); });
  await expect(page.locator('.dato-resultado .recalc')).toHaveCount(0);
  await expect(page.locator('.av-calc-wrap .av-calc-btn')).toBeVisible();
});

test('DB4 · Contadores: el número va solo, sin anillo', async ({ page }) => {
  await planear(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  await page.evaluate(() => switchMainNav('mnav-seleccion'));
  await expect(page.locator('.count-badge.cb-neutral:visible').first()).toBeVisible();
  const r = await page.locator('.count-badge.cb-neutral:visible').evaluateAll(l => l.map(e => ({ b: getComputedStyle(e).borderTopWidth, f: getComputedStyle(e).backgroundColor, t: e.textContent.trim() })).filter(x => x.t));   // el del Diario cerrado está vacío
  expect(r.length).toBeGreaterThan(0);
  for (const x of r) { expect(x.b).toBe('0px'); expect(x.f).toBe('rgba(0, 0, 0, 0)'); expect(x.t).toMatch(/^\d+$/); }
});

test('DB5 · Programa: un día en una sola ciudad la dice en la banda; un día mixto, en cada card', async ({ page }) => {
  await enterFestival(page, 'aleste2026', '2026-11-20T15:00:00-05:00');
  const h = await page.locator('.plist-time-hdr:visible').allInnerTexts();
  expect(h.length).toBeGreaterThan(2);
  for (const x of h) expect(x).toMatch(/^\d\d:\d\d\s*Medellín$/);
  await expect(page.locator('.plist-meta .plist-city')).toHaveCount(0);
  await enterFestival(page, 'ficdeh2026', '2026-08-14T09:00:00-05:00');
  await expect(page.locator('.plist-hdr-city')).toHaveCount(0);
  expect(await page.locator('.plist-meta .plist-city').count()).toBeGreaterThan(3);
});

test('DB6 · Planear: marcar horas o un error de cálculo nunca dejan la pantalla sin botón', async ({ page }) => {
  await planear(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  await page.evaluate(async () => { const m = await import('/src/controller/sheets-controller.js'); m.toggleFullDay('2026-10-23'); });
  await expect(page.locator('[data-action="runCalc"]:visible')).toHaveCount(1);
  await expect(page.locator('.dato-resultado')).toHaveCount(0);
  await page.locator('[data-action="runCalc"]:visible').click();
  await expect(page.locator('.dato-resultado .recalc')).toBeVisible();
  await page.evaluate(() => { window.Worker = /** @type {any} */(class { postMessage() { setTimeout(() => this.onmessage({ data: { ok: false, error: 'x' } }), 30); } terminate() {} }); });
  await page.locator('.dato-resultado .recalc').click();
  await expect(page.locator('#ag-result .ag-calc-prompt strong')).toBeVisible();
  await expect(page.locator('[data-action="runCalc"]:visible')).toBeEnabled();
});

test('DB7 · Con prioridades, a 360 px, «Recalcular» no se cae de renglón', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await enterFestival(page, 'ficcali2026', '2026-10-20T14:00:00-05:00');
  await page.evaluate(() => { FILMS.filter(x => x.day > '2026-10-20' && x.time && !x.info).slice(0, 60).filter((x, i) => i % 6 === 0).forEach((x, i) => { watchlist.add(x.title); if (i < 3) prioritized.add(x.title); }); switchMainNav('mnav-planner'); showAgView(); });
  await page.locator('[data-action="runCalc"]:visible').first().click();
  await expect(page.locator('.res-titular')).toContainText('priori');
  const t = await page.locator('.res-titular').boundingBox(), b = await page.locator('.dato-resultado .recalc').boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(t.x + t.width); expect(Math.abs(b.y + b.height / 2 - t.y - t.height / 2)).toBeLessThan(2);
});
