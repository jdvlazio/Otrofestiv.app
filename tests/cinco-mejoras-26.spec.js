// Tanda 26 — la duración siempre en el mismo sitio, «No incluidas» legible, el emoji de la
// sección a la altura del texto, el menú Sección con nombres enteros y el viaje entre ciudades sin minutos.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

test('DA1 · Programa: la duración abre el renglón de la sede en todas las filas', async ({ page }) => {
  await enterFestival(page, 'aleste2026', '2026-11-20T15:00:00-05:00');
  const m = await page.locator('.plist-meta:visible').evaluateAll(l => l.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
  expect(m.length).toBeGreaterThan(2);
  for (const x of m) { expect(x).toMatch(/^(\d+ min|Abre|Abierta|Hasta)/); expect(x).not.toMatch(/.+ \d+ min$/); }
});

test('DA2 · Sección: el emoji queda centrado con su texto y en blanco pleno', async ({ page }) => {
  await enterFestival(page, 'miradas2026', '2026-11-05T10:00:00-05:00');
  const r = await page.locator('.plist-sec .sec-fila:visible').evaluateAll(l => l.map(e => {
    // Contra el PRIMER renglón: un nombre largo ocupa dos, y su bloque entero no dice dónde va el emoji.
    const g = document.createRange(); g.selectNodeContents(e.children[1]);
    const a = e.children[0].getBoundingClientRect(), b = g.getClientRects()[0];
    return { d: Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)), c: getComputedStyle(e.children[0]).color };
  }));
  expect(r.length).toBeGreaterThan(2);
  for (const x of r) { expect(x.d).toBeLessThanOrEqual(1.5); expect(x.c).toMatch(/^rgb\(/); }
});

test('DA3 · Menú Sección: ningún nombre cortado', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T14:00:00-05:00');
  await page.locator('[data-action="seccionToggle"]:visible').first().click();
  const r = await page.locator('.lugar-opt:visible').evaluateAll(l => l.map(e => { const s = e.querySelector('span'); return { t: e.innerText, corta: !!s && s.scrollWidth > s.clientWidth + 1, h: e.getBoundingClientRect().height }; }));
  expect(r.length).toBeGreaterThan(5);
  const b = await page.locator('#seccion-drop').boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(8); expect(b.x + b.width).toBeLessThanOrEqual(382);
  for (const x of r) { expect(x.corta, x.t).toBe(false); expect(x.h).toBeGreaterThanOrEqual(44); }
});

test('DA4 · Planear: la hora dice hasta cuándo y «No incluidas» separa el ícono del motivo', async ({ page }) => {
  await enterFestival(page, 'miradas2026', '2026-11-05T10:00:00-05:00');
  await page.evaluate(() => { FILMS.filter(x => x.day && x.time && !x.info).slice(0, 60).filter((x, i) => i % 6 === 0).forEach(x => watchlist.add(x.title)); switchMainNav('mnav-planner'); showAgView(); });
  await page.locator('[data-action="runCalc"]:visible').first().click();
  const h = page.locator('#ag-result .saved-time .hora-fin');
  await expect(h.first()).toHaveText(/^hasta ~?\d\d:\d\d$/);
  await expect(page.locator('#ag-result .saved-venue').first()).not.toContainText(/\d min/);
  const x = page.locator('.excl-reason.conflict').first();
  await expect(x).toBeVisible();
  const g = await x.evaluate(e => ({ i: e.querySelector('svg').getBoundingClientRect().right, t: e.querySelector('span').getBoundingClientRect().left }));
  expect(g.t).toBeGreaterThan(g.i);
  await expect(page.locator('.int-item-when').first()).toHaveText(/ · \d\d:\d\d$/);
});

test('DA5 · Mi Plan: de una ciudad a otra se dicen las ciudades, nunca minutos', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-14T09:00:00-05:00');
  const r = await page.evaluate(async () => {
    const { travelWarn } = await import('/src/view/helpers.js'), D = await import('/src/domain/schedule.js');
    const l = FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled), o = [];
    for (const a of l) for (const b of l) if (a.day === b.day && a.time < b.time && (D.screensConflictReason(a, b) || {}).kind === 'ciudad') { const w = travelWarn(a, b); if (w) o.push(w); }
    return o;
  });
  expect(r.length).toBeGreaterThan(5);
  for (const w of r) { expect(w).not.toMatch(/\d+ min/); expect(w).toContain('Tu Plan te deja en'); }
});
