// @ts-check
// botones-misma-letra.spec.js — botones vecinos, misma letra, y el texto cabe en el teléfono angosto (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 360, height: 740 } });
const F = `const F=[...new Map(FILMS.filter(f=>!f._cancelled&&f.time&&!f.info&&f.poster&&f.type!=='event').map(f=>[f.title,f])).values()];`;
const leer = (page, sel) => page.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.checkVisibility()).map(e => {
  const g = document.createRange(); g.selectNodeContents(e);
  return { letra: getComputedStyle(e).fontSize, aire: (e.getBoundingClientRect().width - g.getBoundingClientRect().width) / 2 };
}), sel);

for (const lang of ['es', 'en']) for (const puesta of [false, true]) test(`BL1 — ${lang}: los tres de la ficha, ${puesta ? 'con' : 'sin'} prioridad`, async ({ page }) => {
  await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), lang);
  await enterFestival(page, 'biff2026', '2026-10-09T13:00:00-05:00');
  await page.evaluate(`{${F}${puesta ? 'watchlist.add(F[3].title);prioritized.add(F[3].title);' : ''}openPelSheet(F[3].title)}`);
  await page.waitForTimeout(800);
  const b = await leer(page, '.pel-sheet-action-btn');
  expect(b.length).toBe(3);
  for (const x of b) { expect(x.letra).toBe('12px'); expect(x.aire, 'aire a los lados').toBeGreaterThanOrEqual(6); }
});

test('BL2 — choque: «Conservar» con la letra de «Agendar»', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T13:00:00-05:00');
  await page.evaluate(`(async()=>{${F}(await import('/src/controller/sheets-controller.js')).openConflictSheet(F[1].title,F[1],[{...F[2],_title:F[2].title}])})()`);
  await page.waitForTimeout(800);
  const b = await leer(page, '#conflict-sheet .conflict-btn-replace, #conflict-sheet .conflict-btn-keep');
  expect(b.length).toBe(2);
  for (const x of b) { expect(x.letra).toBe('13px'); expect(x.aire).toBeGreaterThanOrEqual(8); }
});
