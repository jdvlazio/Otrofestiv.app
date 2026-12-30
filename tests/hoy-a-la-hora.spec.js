// @ts-check
// Programa en «Hoy» abre en la primera función que todavía se alcanza (mejora 5,
// aprobada por Juan el 26 dic 2026). Lo que ya pasó queda arriba.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
const FEST = 'aleste2026', HOY = '2026-11-28', SIM = `${HOY}T15:20:00-05:00`;
// La pregunta de ciudad tapa la tira de días: se cierra, como quien quiere ver todas.
const entrar = async page => {
  await enterFestival(page, FEST, SIM);
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelector('#city-sheet.open')?.click(); });
  await page.waitForTimeout(400);
};
const dia = async (page, d) => { await page.locator(`.dtab[data-day="${d}"]`).click(); await page.waitForSelector('.plist-item'); };
// El encabezado de hora que quedó pegado bajo el chrome (los ya pasados se apilan
// detrás: manda el que está encima) y cuánto se separa de él.
const arriba = page => page.evaluate(() => {
  const tope = document.querySelector('.topbar').getBoundingClientRect().bottom + document.getElementById('notices-banner').getBoundingClientRect().height;
  const h = document.elementFromPoint(40, tope + 6)?.closest('.plist-time-hdr');
  return { hora: h?.firstChild?.textContent, hueco: h && Math.abs(Math.round(h.getBoundingClientRect().top - tope)), y: scrollY };
});

test('HO1 — hoy a las 15:20 abre en las 16:00, y lo de antes sigue arriba', async ({ page }) => {
  await entrar(page);
  await dia(page, '2026-11-27');
  await dia(page, HOY);
  const v = await arriba(page);
  expect(v.hora).toBe('16:00'); expect(v.hueco).toBeLessThanOrEqual(2); expect(v.y).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo(0, 0));
  expect((await arriba(page)).hora).toBe('14:00');
});

test('HO2 — otro día, y hoy cuando ya pasó todo, abren desde el principio', async ({ page }) => {
  await entrar(page);
  await dia(page, '2026-11-29');
  expect((await arriba(page)).y).toBe(0);
  await page.evaluate(d => { _simTime = d + 'T23:30:00-05:00'; }, HOY);
  await dia(page, HOY);
  expect((await arriba(page)).y).toBe(0);
});

test('HO3 — al entrar al festival y al volver a Programa, también', async ({ page }) => {
  await entrar(page);
  const lista = await page.evaluate(() => ({ dia: activeDay, vista: programaViewMode }));
  if (lista.dia === HOY && lista.vista === 'list') expect((await arriba(page)).hora).toBe('16:00');
  await dia(page, HOY);
  await page.locator('#mnav-miplan').click();
  await page.locator('#mnav-cartelera').click();
  await page.waitForTimeout(300);
  const v = await arriba(page);
  expect(v.hora).toBe('16:00'); expect(v.hueco).toBeLessThanOrEqual(2);
});

test('HO4 — cuando queda poco día, todo lo que falta se ve sin mover la lista', async ({ page }) => {
  await entrar(page);
  await page.evaluate(d => { _simTime = d + 'T17:20:00-05:00'; }, HOY);
  await dia(page, HOY);
  const y = await page.locator('.plist-time-hdr:not([data-paso])').first().boundingBox();
  expect(await page.locator('.plist-time-hdr:not([data-paso])').first().textContent()).toMatch(/^18:00/);
  expect(y && y.y).toBeLessThan(500);
});
