// @ts-check
// Choque de horario: una contra una, afiches frente a frente; con más, en lista. Sin cajas ni «vs».
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const abrir = (page, n) => page.evaluate(async n => {
  const m = await import('/src/controller/sheets-controller.js');
  const L = [...new Map(FILMS.filter(f => f.day && f.time && f.title.length > 40).map(f => [f.title, f])).values()];
  m.openConflictSheet(L[0].title, L[0], L.slice(1, 1 + n).map(f => ({ ...f, _title: f.title })));
}, n);
const medir = (page) => page.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, b: b.bottom, d: b.right }; };
  const ar = document.querySelector('.conflict-arena');
  return { cartas: [...document.querySelectorAll('.conflict-card')].map(r), afiches: [...document.querySelectorAll('.conflict-poster')].map(r),
    cta: r(document.getElementById('cs-replace-btn')), sheet: r(document.getElementById('conflict-sheet')), desborda: ar.scrollWidth > ar.clientWidth };
});
for (const w of [390, 360]) test(`CF1 — una contra una: lado a lado y a la misma altura (${w}px)`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 740 });
  await enterFestival(page, 'miradas2026', '2026-11-04T10:00:00-05:00');
  await abrir(page, 1);
  await page.waitForTimeout(500);
  const m = await medir(page);
  expect(m.cartas).toHaveLength(2);
  expect(Math.abs(m.afiches[0].y - m.afiches[1].y)).toBeLessThanOrEqual(1);
  expect(m.afiches.map(a => Math.round(a.w))).toEqual([112, 112]);
  expect(m.cartas[1].x).toBeGreaterThan(m.cartas[0].d);
  expect(Math.abs(m.cartas[0].x - m.cta.x)).toBeLessThanOrEqual(1);
  expect(m.desborda).toBe(false);
  expect(m.sheet.y).toBeGreaterThanOrEqual(0);
});
test('CF2 — con dos obras enfrente va en lista, y al volver a una sola, frente a frente otra vez', async ({ page }) => {
  await enterFestival(page, 'miradas2026', '2026-11-04T10:00:00-05:00');
  await abrir(page, 2);
  const m = await medir(page);
  expect(m.cartas).toHaveLength(3);
  expect(new Set(m.cartas.map(c => Math.round(c.x))).size).toBe(1);
  expect(m.cartas[2].y).toBeGreaterThan(m.cartas[1].b);
  await abrir(page, 1);
  expect((await medir(page)).cartas[1].x).toBeGreaterThan(100);
});
