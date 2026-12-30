// @ts-check
// Tanda 31 — cuatro simplificaciones: «Agendar» sin «+» y sobre una retícula, pie de Mi Plan sin raya, «¡Tu Plan está listo!» sin círculo y «No incluidas» sin rayas.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const MI = 'miradas2026', T = '2026-11-04T10:00:00-05:00', B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
const NADA = 'rgba(0, 0, 0, 0)';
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

const abrirFicha = (page) => page.evaluate(() => { const c = {}; FILMS.forEach(f => c[f.title] = (c[f.title] || 0) + 1);
  openPelSheet(Object.keys(c).sort((a, b) => c[b] - c[a])[0]); });

test('MU1 — «Agendar» es el mismo botón en la ficha y en Planear: solo la palabra, misma letra y alto', async ({ page }) => {
  await enterFestival(page, B, D);
  await planear(page);
  const ver = (l) => l.evaluate(e => { const c = getComputedStyle(e);
    return [e.textContent.trim(), e.querySelectorAll('svg').length, c.fontSize, c.fontWeight, c.color, c.borderTopColor, c.backgroundColor, e.offsetHeight, e.offsetWidth]; });
  const x = await ver(page.locator('.excl-include-btn').first());
  await abrirFicha(page);
  expect(await ver(page.locator('#pel-sheet .suggestion-add').first())).toEqual(x);
  expect(x.slice(0, 2)).toEqual(['Agendar', 0]);
});

for (const w of [390, 360]) test(`MU2 — funciones de la ficha a ${w}: columnas parejas, un solo eje y 44 px para el dedo`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 844 });
  await enterFestival(page, B, D);
  await abrirFicha(page);
  const r = await page.locator('#pel-sheet .pel-sheet-screening:has(.suggestion-add)').evaluateAll(l => l.map(f => {
    const [d, h, v, b] = ['.pelicula-day', '.pelicula-time', '.pelicula-venue', '.suggestion-add'].map(s => f.querySelector(s).getBoundingClientRect());
    const eje = (c) => c.top + c.height / 2;
    return { x: [d.left, h.left, v.left, b.right].map(Math.round).join(), ejes: Math.max(...[h, v, b].map(c => Math.abs(eje(c) - eje(d)))),
      sobra: f.scrollWidth - f.clientWidth, raya: parseFloat(getComputedStyle(f).borderBottomWidth),
      dedo: b.height - 2 * parseFloat(getComputedStyle(f.querySelector('.suggestion-add'), '::after').top) }; }));
  expect(r.length).toBeGreaterThan(2);
  expect(new Set(r.map(f => f.x)).size).toBe(1);
  for (const f of r) { expect(f.ejes).toBeLessThanOrEqual(1); expect(f.sobra).toBeLessThanOrEqual(8); expect(f.raya).toBe(0); expect(f.dedo).toBeGreaterThanOrEqual(44); }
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
