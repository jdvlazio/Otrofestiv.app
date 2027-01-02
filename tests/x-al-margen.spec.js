// @ts-check
// x-al-margen.spec.js — la X de cerrar termina en el margen en toda hoja y su círculo sale solo al bajar; la sede lista con póster (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const H = '2026-10-12T09:00:00-05:00', NADA = 'rgba(0, 0, 0, 0)';

test('XM1 — ficha, sede y Cuenta: la X en el mismo lugar', async ({ page }) => {
  await enterFestival(page, 'biff2026', H);
  const r = await page.evaluate(async () => {
    const m = await import('/src/controller/sheets-controller.js'), s = await import('/src/view/sheets.js');
    const mira = q => 390 - document.querySelector(q + ' .pel-sheet-close path').getBoundingClientRect().right;
    openPelSheet(FILMS.find(f => f.title.includes('Everytime')).title); const ficha = mira('#pel-sheet');
    m.openVenueSheet(FILMS.find(f => f.venue?.includes('Cinemateca')).venue); const sede = mira('#venue-sheet');
    s.openAuthSheet(); const cuenta = mira('#auth-sheet');
    return [ficha, sede, cuenta];
  });
  for (const x of r) { expect(x).toBeGreaterThanOrEqual(15); expect(x).toBeLessThanOrEqual(18); }
  expect(Math.max(...r) - Math.min(...r)).toBeLessThanOrEqual(0.5);
});

test('XM2 — el círculo sale al bajar y se va al volver arriba', async ({ page }) => {
  await enterFestival(page, 'biff2026', H);
  await page.evaluate(async () => (await import('/src/controller/sheets-controller.js')).openVenueSheet(FILMS.find(f => f.venue?.includes('Cinemateca')).venue));
  const x = page.locator('#venue-sheet .pel-sheet-close'), baja = y => page.evaluate(y => { document.getElementById('venue-sheet').scrollTop = y; }, y);
  await expect(x).toHaveCSS('background-color', NADA);
  await baja(300); await expect(x).not.toHaveCSS('background-color', NADA);
  await baja(0); await expect(x).toHaveCSS('background-color', NADA);
});

test('XM3 — la sede: cada actividad con póster, hora arriba y lo mismo que dice la función', async ({ page }) => {
  await enterFestival(page, 'biff2026', H);
  const r = await page.evaluate(async () => {
    (await import('/src/controller/sheets-controller.js')).openVenueSheet(FILMS.find(f => f.venue?.includes('Cinemateca')).venue);
    return [...document.querySelectorAll('.venue-fn-row')].map(e => { const p = e.querySelector('.venue-fn-poster'), h = e.querySelector('.venue-fn-time'), t = e.querySelector('.tt');
      return { p: p && Math.round(p.getBoundingClientRect().width), izq: p && Math.round(p.getBoundingClientRect().left), orden: h.getBoundingClientRect().bottom <= t.getBoundingClientRect().top + 1, peso: getComputedStyle(t).fontWeight }; });
  });
  expect(r.length).toBeGreaterThan(5);
  for (const x of r) expect(x).toEqual({ p: 66, izq: 16, orden: true, peso: r[0].peso });
  expect(+r[0].peso).toBeGreaterThanOrEqual(600);
});
