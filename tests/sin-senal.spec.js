// @ts-check
// Sin señal (mejora 3, aprobada por Juan el 26 dic 2026): el festival abre con la
// última programación que bajó el teléfono y dice de qué hora es.
const { test, expect } = require('@playwright/test');
const { selectFestival, enterFestival } = require('./helpers');
const FEST = 'aleste2026', SIM = '2026-11-27T10:00:00-05:00';
const JSON_FEST = '**/festivals/aleste-2026.json*';
const toast = page => page.locator('#prio-toast');
const guardada = page => page.waitForFunction(async () =>
  !!(await (await caches.open('otrofestiv-datos-v1')).match('/copia-local/aleste2026')), null, { timeout: 15000 });
// Vuelve a pedir el festival como si se abriera de nuevo.
const reabrir = page => page.evaluate(async id => {
  FESTIVAL_CONFIG[id].films = null;
  return (await import('/src/controller/loader.js')).loadFestival(id);
}, FEST);

test('SS1 — abre sin red con lo guardado, y dice la hora', async ({ page, context }) => {
  await enterFestival(page, FEST, SIM);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  await guardada(page);
  await page.waitForFunction(async () => {
    for (const n of await caches.keys()) if ((await (await caches.open(n)).keys()).some(r => new URL(r.url).pathname.startsWith('/src/main.js'))) return true;
    return false;
  }, null, { timeout: 15000 });
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 15000 });
  await selectFestival(page, FEST);
  await page.locator('.splash-enter-btn').click();
  await expect(toast(page)).toContainText(/Sin señal\. Ves lo guardado hoy a las \d\d:\d\d\./, { timeout: 15000 });
  expect(await page.evaluate(() => FILMS.length)).toBeGreaterThan(0);
  await context.setOffline(false);
});

test.describe('sin service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('SS2 — la red no responde: abre con lo guardado a los 5 s; al llegar, se actualiza', async ({ page }) => {
    await enterFestival(page, FEST, SIM);
    await guardada(page);
    let suelta = () => {}; const espera = new Promise(r => { suelta = () => r(undefined); });
    await page.route(JSON_FEST, async r => { await espera; await r.continue(); });
    await page.evaluate(() => { window.__tarde = 0; addEventListener('otf-datos-tarde', () => window.__tarde++); });
    expect(await reabrir(page)).not.toBe(false);
    await expect(toast(page)).toContainText('Sin señal. Ves lo guardado');
    suelta();
    await expect.poll(() => page.evaluate(() => window.__tarde)).toBe(1);
  });

  test('SS3 — sin red y sin copia: el aviso se ve encima de la portada', async ({ page }) => {
    await page.route(JSON_FEST, r => r.abort());
    await page.goto('/');
    await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached' });
    await selectFestival(page, FEST);
    await page.locator('.splash-enter-btn').click();
    await expect(toast(page)).toContainText('No se pudo cargar el festival', { timeout: 15000 });
    const r = await page.evaluate(() => {
      const t = document.getElementById('prio-toast'), b = document.querySelector('.splash-enter-btn').getBoundingClientRect(), c = t.getBoundingClientRect();
      const z = e => +getComputedStyle(e).zIndex;
      return { encima: z(t) > z(document.getElementById('otrofestiv-splash')), tapaEntrar: c.bottom > b.top && c.top < b.bottom };
    });
    expect(r).toEqual({ encima: true, tapaEntrar: false });
  });

  test('SS4 — la copia del service worker no pasa por recién bajada', async ({ page }) => {
    await enterFestival(page, FEST, SIM);
    await guardada(page);
    const web = await (await page.request.get('/festivals/aleste-2026.json')).text();
    await page.route(JSON_FEST, r => r.fulfill({ contentType: 'application/json', headers: { 'x-otf-copia': '1' }, body: web }));
    await reabrir(page);
    await expect(toast(page)).toContainText('Sin señal. Ves lo guardado hoy');
  });

  test('SS5 — la fecha de otro día', async ({ page }) => {
    await enterFestival(page, FEST, SIM);
    const txt = await page.evaluate(async () => (await import('/src/controller/copia-local.js')).textoCopia(new Date(2026, 10, 24, 14, 20).getTime(), new Date(2026, 10, 26)));
    expect(txt).toBe('Sin señal. Ves lo guardado el 24 nov a las 14:20.');
  });
});
