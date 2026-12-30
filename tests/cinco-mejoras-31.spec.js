// @ts-check
// Tanda 31 — cinco simplificaciones: botones chicos con relleno, choque sin cajas ni «VS»,
// pie de Mi Plan sin raya, «¡Tu Plan está listo!» sin círculo y «No incluidas» sin rayas.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const MI = 'miradas2026', T = '2026-11-04T10:00:00-05:00', B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
const RELLENO = 'rgb(43, 40, 37)', NADA = 'rgba(0, 0, 0, 0)';
const css = (l) => l.evaluate(e => { const c = getComputedStyle(e);
  return { fondo: c.backgroundColor, borde: parseFloat(c.borderTopWidth) ? c.borderTopColor : 'rgba(0, 0, 0, 0)', izq: parseFloat(c.borderLeftWidth), abajo: parseFloat(c.borderBottomWidth) }; });
const plan = (page) => page.evaluate(() => {
  const L = ['Programa de Cortos 1', 'Miradas a la distribución', 'Tierra en la lengua']
    .map(x => FILMS.find(f => f.title.replace(/\u00a0/g, ' ').includes(x) && f.day === '2026-11-04')).map(f => ({ ...f, _title: f.title }));
  L.forEach(f => watchlist.add(f.title)); state.set('savedAgenda', { scenarioIdx: 0, schedule: L }); return L; });
const hoja = (page, fn, args) => page.evaluate(async ([fn, args]) => {
  const m = await import('/src/controller/sheets-controller.js'); m[fn](...args); }, [fn, args]);
const planear = async (page) => {
  await page.evaluate(() => { [...new Set(FILMS.filter(f => f.time && !f.info).map(f => f.title))].slice(0, 30).forEach(t => watchlist.add(t));
    switchMainNav('mnav-planner'); showAgView(); });
  await page.getByText('Ver opciones').first().click();
  await page.locator('.ag-excl-block .int-item').first().waitFor();
};

test('MU1 — botones chicos: relleno parejo y sin contorno en ficha, Planear y límite de prioridades', async ({ page }) => {
  await enterFestival(page, B, D);
  await planear(page);
  for (const s of ['.av-plus-btn', '.dato-resultado .recalc', '.excl-include-btn'])
    expect(await css(page.locator(s).first()), s).toMatchObject({ fondo: RELLENO, borde: NADA });
  await page.evaluate(() => { const c = {}; FILMS.forEach(f => c[f.title] = (c[f.title] || 0) + 1);
    openPelSheet(Object.keys(c).sort((a, b) => c[b] - c[a])[0]); });
  expect(await css(page.locator('#pel-sheet .suggestion-add').first())).toMatchObject({ fondo: RELLENO, borde: NADA });
});

test('MU2 — choque de horario: dos tarjetas sin contorno ni «vs», y los dos botones siguen', async ({ page }) => {
  await enterFestival(page, MI, T);
  const L = await plan(page);
  await hoja(page, 'openConflictSheet', [L[1]._title, L[1], [L[0]]]);
  const c = page.locator('.conflict-card'); await expect(c).toHaveCount(2);
  for (const i of [0, 1]) { const x = await css(c.nth(i)); expect(x.borde).toBe(NADA); expect(x.fondo).not.toBe(NADA); }
  await expect(page.locator('#conflict-sheet')).not.toContainText(/\bvs\b/i);
  await expect(page.locator('#conflict-sheet')).toContainText('Ya en tu Plan');
  await page.locator('#cs-keep-btn').click();
  await expect(page.locator('#conflict-sheet')).not.toHaveClass(/open/);
});

test('MU3 — pie de Mi Plan: sin raya entre Compartir y Exportar', async ({ page }) => {
  await enterFestival(page, MI, T);
  await plan(page);
  await page.evaluate(() => { switchMainNav('mnav-miplan'); showAgView(); });
  const b = page.locator('.mplan-foot-btn'); await expect(b).toHaveCount(2);
  expect((await css(b.nth(1))).izq).toBe(0);
});

test('MU4 — «¡Tu Plan está listo!»: el chulo sin círculo y el título en la columna de las obras', async ({ page }) => {
  await enterFestival(page, MI, T);
  const L = await plan(page);
  await hoja(page, 'openPlanConfirm', [L]);
  await expect(page.locator('#plan-confirm-sheet')).toHaveClass(/open/);
  expect(await css(page.locator('.plan-confirm-ico'))).toMatchObject({ fondo: NADA, borde: NADA });
  const x = await page.evaluate(() => ['.plan-confirm-title', '.plan-confirm-name'].map(s => document.querySelector(s).getBoundingClientRect().left));
  expect(Math.abs(x[0] - x[1])).toBeLessThan(1);
});

test('MU5 — «No incluidas»: sin rayas entre obras, igual que el resto de Planear', async ({ page }) => {
  await enterFestival(page, B, D);
  await planear(page);
  const r = await page.locator('.ag-excl-block .int-item').evaluateAll(l => l.map(e => parseFloat(getComputedStyle(e).borderBottomWidth)));
  expect(r.length).toBeGreaterThan(1); expect(r.every(x => x === 0)).toBe(true);
});
