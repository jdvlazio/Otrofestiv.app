// Alineación de íconos (Juan, 27 dic 2026): se mide el DIBUJO, no la caja del botón.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const entrar = async (page, hora) => {
  await enterFestival(page, 'midbo2026', hora);
  await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
};
// Caja de la tinta del primer svg visible, y centro del primer renglón del texto vecino.
const tinta = (page, sel, texto) => page.evaluate(([sel, texto]) => {
  const s = [...document.querySelectorAll(sel)].find(e => e.getBoundingClientRect().width);
  const cajas = [...s.querySelectorAll('path,line,circle,rect,polyline')].map(p => p.getBoundingClientRect());
  const arriba = Math.min(...cajas.map(b => b.top)), abajo = Math.max(...cajas.map(b => b.bottom));
  const r = document.createRange();
  const nodo = texto ? s.parentElement.querySelector(texto) : s.nextSibling;
  let centro = null;
  if (nodo) { const tx = document.createTreeWalker(nodo, 4).nextNode() || nodo; r.selectNodeContents(tx); const c = r.getClientRects()[0]; if (c) centro = (c.top + c.bottom) / 2; }
  return { derecha: innerWidth - Math.max(...cajas.map(b => b.right)), dy: centro === null ? null : (arriba + abajo) / 2 - centro };
}, [sel, texto]);

test('AL1 — cuenta, buscar, vista y corazón terminan a 16px del borde, sin desbordar', async ({ page }) => {
  await entrar(page, '2026-10-31T10:00:00-05:00');
  for (const sel of ['.auth-btn svg', '.hdr-search-icon svg', '.view-toggle-btn svg', '.plist-heart svg']) {
    const { derecha } = await tinta(page, sel);
    expect(Math.abs(derecha - 16), `${sel}: a ${derecha}px`).toBeLessThanOrEqual(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('AL2 — ficha: el pin va con su renglón y la flecha sigue al nombre de la sección', async ({ page }) => {
  await entrar(page, '2026-10-31T10:00:00-05:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.day === '2026-10-31' && !f._cancelled && (f.section || '').length > 45).title));
  await page.locator('#pel-sheet .pelicula-venue').first().waitFor();
  await page.waitForTimeout(600);
  expect(Math.abs((await tinta(page, '#pel-sheet .pelicula-venue>svg', '.venue-text')).dy)).toBeLessThanOrEqual(1);
  const hueco = await page.evaluate(() => {
    const e = document.querySelector('#pel-sheet .pel-sheet-sec'), r = document.createRange();
    r.selectNodeContents(e.firstChild);
    const nombre = [...r.getClientRects()], ultimo = nombre[nombre.length - 1], f = e.querySelector('.pel-sheet-sec-arrow').getBoundingClientRect();
    return { renglones: nombre.length, x: f.left - ultimo.right, y: Math.abs((f.top + f.bottom) / 2 - (ultimo.top + ultimo.bottom) / 2) };
  });
  expect(hueco.renglones).toBeGreaterThan(1);
  expect(hueco.x).toBeLessThan(8);
  expect(hueco.y).toBeLessThan(6);
});

test('AL3 — Planear: sin punto suelto, y la sede de los resultados arranca con el título', async ({ page }) => {
  await entrar(page, '2026-10-29T18:00:00-05:00');
  await page.evaluate(() => {
    [...new Set(FILMS.filter(f => f.day >= '2026-10-30' && !f._cancelled && f.time).map(f => f.title))].slice(0, 14)
      .forEach((t, i) => { watchlist.add(t); if (i < 2) prioritized.add(t); });
  });
  await page.locator('#mnav-planner').click();
  // Una sola línea de datos; si el aviso baja de renglón, su «·» queda recortado (fuera del borde visible).
  const linea = page.locator('.pre-resumen .dato-linea');
  await expect(linea).toHaveCount(1);
  expect((await linea.locator('span').first().innerText()).trim()).not.toMatch(/·$/);
  const m = await linea.evaluate(e => {
    const a = e.querySelector('.dato-alerta').getBoundingClientRect(), o = e.firstElementChild.getBoundingClientRect(), c = e.getBoundingClientRect();
    return { baja: a.top >= o.bottom - 2, puntoOculto: a.left - c.left < 1 && getComputedStyle(e).clipPath.includes('14px') };
  });
  // El «·» se ve solo si comparten renglón (desde la tanda 32 el titular va aparte y suelen caber).
  expect(m.puntoOculto).toBe(m.baja);
  await page.locator('.av-calc-btn').first().click();
  await page.locator('#ag-result .saved-venue').first().waitFor();
  // Sin pin desde la tanda 27: el texto cae en la misma columna que el título.
  const dx = await page.evaluate(() => { const x = s => { const r = document.createRange(); r.selectNodeContents(document.querySelector(s)); return r.getBoundingClientRect().left; }; return x('#ag-result .saved-venue .datos > span') - x('#ag-result .saved-title'); });
  expect(Math.abs(dx)).toBeLessThanOrEqual(1);
});

test('AL4 — una función cancelada nunca se anuncia «en curso»', async ({ page }) => {
  await entrar(page, '2026-10-30T10:05:00-05:00');
  const fila = page.locator('.plist-item.is-cancelled').first();
  await expect(fila).toBeVisible();
  await expect(fila.locator('.live-dot')).toHaveCount(0);
});
