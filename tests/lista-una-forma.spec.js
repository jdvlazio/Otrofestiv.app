// 1 ene 2027 — toda fila con póster: mismo póster, mismo aire, texto arriba y título con la misma letra.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const fila = (page, f, p, x, t) => page.locator(f).first().evaluate((e, [p, x, t]) => {
  const P = e.querySelector(p).getBoundingClientRect(), X = e.querySelector(x).getBoundingClientRect(), T = e.querySelector(t);
  return { izq: Math.round(P.left), ancho: Math.round(P.width), aire: Math.round(X.left - P.right), arriba: Math.round(X.top - P.top), peso: getComputedStyle(T).fontWeight };
}, [p, x, t]);

test('LF1: Palmarés — póster de lista, texto arriba y mención al margen', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-12-01T09:00:00-05:00');
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openPalmares'; document.body.appendChild(b); b.click(); b.remove(); });
  await expect(page.locator('#palm-sheet.open')).toBeVisible();
  const g = await fila(page, '#palm-sheet .palm-g', '.palm-po', '.palm-wtx', '.palm-wt');
  expect(g).toMatchObject({ izq: 16, ancho: 66, aire: 12 }); expect(g.arriba).toBeLessThanOrEqual(2);
  const m = await fila(page, '#palm-sheet .palm-m', '.palm-po', '.palm-wtx', '.palm-mt');
  expect(m.ancho).toBe(52); expect(m.arriba).toBeLessThanOrEqual(2);
  expect(await page.locator('#palm-sheet .palm-div-v').first().evaluate(e => Math.round(e.getBoundingClientRect().left))).toBe(16);
});

test('LF2: «Lo que viste» — texto arriba y 12 de aire', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-12-01T09:00:00-05:00');
  await page.evaluate(() => { [...new Set(FILMS.filter(f => f.poster && f.time && !f.info).map(f => f.title))].slice(0, 3).forEach(t => { watched.add(t); filmRatings[t] = 4; }); switchMainNav('mnav-seleccion'); showAgView(); });
  const r = await fila(page, '.saved-item', '.lb-poster', '.saved-info', '.tt');
  expect(r).toMatchObject({ izq: 16, ancho: 66, aire: 12, peso: '700' }); expect(r.arriba).toBeLessThanOrEqual(2);
});

test('LF3: sede y prioridades — título con la letra de toda lista', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
  await page.evaluate(async () => (await import('/src/controller/sheets-controller.js')).openVenueSheet(FILMS.find(f => f.venue?.includes('Cinemateca')).venue));
  await expect(page.locator('.venue-fn-title .tt').first()).toHaveCSS('font-weight', '700');
  await page.evaluate(async () => { const m = await import('/src/controller/sheets-controller.js'); const Z = [...new Set(FILMS.filter(f => f.time && !f.info).map(f => f.title))]; Z.slice(0, 4).forEach(t => prioritized.add(t)); m.openPrioLimit(Z[5]); });
  await expect(page.locator('.prio-limit-name').first()).toHaveCSS('font-weight', '700');
});
