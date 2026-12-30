// Cinco simplificaciones (30 dic 2026): menos adorno, la misma información.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const FIN = '2026-12-28T11:00:00-05:00', EN_CURSO = '2026-10-10T11:00:00-05:00';

// Borde derecho del dibujo (no de la caja del SVG).
const tinta = (page, sel) => page.evaluate(s => {
  const el = [...document.querySelectorAll(s)].find(e => e.getClientRects().length);
  return innerWidth - Math.max(...[...el.querySelectorAll('path,line,rect,circle')].map(p => p.getBoundingClientRect().right));
}, sel);
const sinDisco = (page, sel) => page.evaluate(s => {
  const c = getComputedStyle([...document.querySelectorAll(s)].find(e => e.getClientRects().length));
  return { fondo: c.backgroundColor, borde: c.borderTopWidth };
}, sel);
const LIMPIO = { fondo: 'rgba(0, 0, 0, 0)', borde: '0px' };
const ver = page => page.evaluate(() => {
  const f = FILMS.filter(x => x.day_order < 4 && x.time).slice(0, 4);
  f.forEach(x => { watchlist.add(x.title); watched.add(x.title); });
});

test('MV1 — palmarés: el premio se lee como rótulo, sin raya de color, y conserva su nombre', async ({ page }) => {
  await enterFestival(page, 'biff2026', FIN);
  await page.evaluate(async () => (await import('/src/controller/sheets-controller.js')).openPalmares());
  const cat = page.locator('.palm-cat');
  await expect(cat.first()).toBeVisible();
  expect(await cat.count()).toBeGreaterThan(1);
  await expect(cat.locator('span')).toHaveCount(0);
  const colores = await cat.evaluateAll(l => [...new Set(l.map(e => getComputedStyle(e).color))]);
  expect(colores).toHaveLength(1);
  for (const x of await cat.allInnerTexts()) expect(x.trim()).not.toBe('');
});

test('MV2 — «ha terminado» va sin punto y arranca en el margen', async ({ page }) => {
  await enterFestival(page, 'biff2026', FIN);
  const b = page.locator('#fest-ended-banner');
  await expect(b).toHaveText(/^\s*BIFF ha terminado\s*$/);
  await expect(b.locator('.notice-banner-dot')).toHaveCount(0);
  expect((await b.locator('.notice-banner-text').boundingBox()).x).toBe(16);
});

test('MV3 — Ya vistas: el ojo sin disco, en el margen, y sigue quitando', async ({ page }) => {
  await enterFestival(page, 'biff2026', EN_CURSO);
  await ver(page);
  await page.evaluate(() => { switchMainNav('mnav-seleccion'); showAgView(); });
  const ojo = page.locator('.int-seen-btn');
  await expect(ojo.first()).toBeVisible();
  expect(await sinDisco(page, '.int-seen-btn')).toEqual(LIMPIO);
  expect(Math.abs(await tinta(page, '.int-seen-btn svg') - 16)).toBeLessThanOrEqual(1);
  const n = await ojo.count();
  await ojo.first().click();
  await expect(ojo).toHaveCount(n - 1);
});

test('MV4 — sin rayitas sueltas junto a la lupa ni al cambio de vista', async ({ page }) => {
  await enterFestival(page, 'biff2026', EN_CURSO);
  for (const s of ['.hdr-search-icon', '.view-toggle-btn'])
    expect(await page.evaluate(x => getComputedStyle(document.querySelector(x), '::before').content, s), s).toBe('none');
});

test('MV5 — Diario y Palmarés: compartir y cerrar sin aro, la ✕ en el margen y cierran', async ({ page }) => {
  await enterFestival(page, 'biff2026', FIN);
  await ver(page);
  for (const [abre, hdr, hoja] of [['openDiary', '.diary-hdr', '#diary-sheet'], ['openPalmares', '.palm-hd', '#palm-sheet']]) {
    await page.evaluate(async f => (await import('/src/controller/sheets-controller.js'))[f](), abre);
    await page.waitForTimeout(600);
    expect(await sinDisco(page, `${hdr} .icon-btn-circle`), abre).toEqual(LIMPIO);
    expect(Math.abs(await tinta(page, `${hdr} .icon-btn-circle:last-child svg`) - 16), abre).toBeLessThanOrEqual(1);
    // La ✕ y el logo comparten el centro.
    expect(Math.abs(await page.evaluate(h => { const c = s => { const b = document.querySelector(s).getBoundingClientRect(); return (b.top + b.bottom) / 2; };
      return c(`${h} .icon-btn-circle:last-child svg`) - c(`${h} .hdr-wordmark`); }, hdr)), abre).toBeLessThanOrEqual(1.5);
    await page.locator(`${hdr} .icon-btn-circle:last-child`).click();
    await expect(page.locator(hoja)).not.toHaveClass(/open/);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
