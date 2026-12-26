// @ts-check
// Cambio de horario en Mi Plan (Juan, 26 dic 2026). Caso real: «La salamandra»,
// Al Este, vie 27 nov: el festival la pasó de las 17:00 a las 16:30.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
const FEST = 'aleste2026', HOY = '2026-11-27T10:00:00-05:00';

// Guarda en el plan La salamandra a `hora`/`dia` y Padre, y lo cruza con el catálogo.
async function conPlan(page, { hora = '17:00', dia = '', reloj = HOY } = {}) {
  await page.addInitScript(() => { window.__lotes = [];
    window.webkit = { messageHandlers: { notifications: { postMessage: m => window.__lotes.push(m) } } }; });
  await enterFestival(page, FEST, reloj);
  await page.evaluate(async ({ hora, dia }) => {
    const P = await import('/src/controller/persistence.js');
    const f = FILMS.find(x => x.title === 'La salamandra' && x.time === '16:30');
    const p = FILMS.find(x => x.title === 'Padre' && x.day === f.day);
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title, time: hora, day: dia || f.day }, { ...p, _title: p.title }] });
    P.sincronizarPlan(FILMS);
    switchMainNav('mnav-miplan'); showAgView();
  }, { hora, dia });
  // Al Este es multiciudad: la hoja de ciudad aparece una vez y tapa el botón.
  await page.evaluate(async () => { const c = document.getElementById('city-sheet'); if (c?.classList.contains('open')) c.click(); });
  await expect(page.locator('#city-sheet.open')).toHaveCount(0);
  await page.waitForFunction(() => document.getElementById('ag-view')?.offsetParent !== null);
}
const entrada = page => page.evaluate(() => savedAgenda.schedule.find(s => s._title === 'La salamandra'));
const aviso = page => page.evaluate(() => (window.__lotes.at(-1)?.avisos || []).filter(a => a.title === 'La salamandra').map(a => new Date(a.at).toISOString()));

test('CH1 — Mi Plan muestra la hora nueva con la vieja tachada, y el aviso suena a tiempo', async ({ page }) => {
  await conPlan(page);
  const fila = page.locator('.mplan-row', { hasText: 'La salamandra' });
  await expect(fila.locator('.mplan-t1')).toHaveText(/17:00\s*16:30/);
  await expect(fila.locator('.mplan-t1 s')).toHaveText('17:00');
  await expect(fila.locator('.notice-badge')).toBeVisible();
  await expect(page.locator('.mplan-col-mobile .mplan-wk-block', { hasText: 'La salamandra' }).locator('.mplan-wk-time s')).toHaveText('17:00');
  await expect(page.locator('.ctx-header s').first()).toHaveText('17:00');
  await expect(page.locator('.mplan-row', { hasText: 'Padre' }).locator('.notice-badge')).toHaveCount(0);
  await expect.poll(() => aviso(page)).toEqual(['2026-11-27T21:00:00.000Z']);   // 16:00 en Bogotá
  // nada se sale de la fila a 390 de ancho
  const sobra = await fila.evaluate(el => [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > innerWidth).length);
  expect(sobra).toBe(0);
});

test('CH2 — «Actualizar» acepta el cambio y quita la marca, también al recargar el catálogo', async ({ page }) => {
  await conPlan(page);
  await page.locator('.mplan-fix').click();
  await expect(page.locator('.mplan-fix')).toHaveCount(0);
  const e = await entrada(page);
  expect(e.time).toBe('16:30'); expect(e._antes).toBeUndefined();
  await page.evaluate(async () => { (await import('/src/controller/persistence.js')).sincronizarPlan(FILMS); renderAgenda(); });
  await expect(page.locator('.mplan-fix')).toHaveCount(0);
});

test('CH3 — cambio de DÍA: no se muda sola; dice a dónde se fue y «Actualizar» la lleva', async ({ page }) => {
  await conPlan(page, { dia: '2026-11-26', hora: '19:00', reloj: '2026-11-26T10:00:00-05:00' });
  expect((await entrada(page)).day).toBe('2026-11-26');
  const fila = page.locator('.mplan-row', { hasText: 'La salamandra' });
  await expect(fila).toContainText('27');
  await expect(fila).toContainText('16:30');
  await expect(page.locator('.ctx-funcion', { hasText: 'La salamandra' })).toHaveCount(0);   // hoy no hay nada a qué llegar
  await expect.poll(() => aviso(page)).toEqual(['2026-11-27T21:00:00.000Z']);
  await page.locator('.mplan-fix').click();
  await expect.poll(async () => (await entrada(page)).day).toBe('2026-11-27');
});

test('CH4 — un día que ya pasó no se toca', async ({ page }) => {
  await conPlan(page, { reloj: '2026-11-28T10:00:00-05:00' });
  const e = await entrada(page);
  expect(e.time).toBe('17:00'); expect(e._antes).toBeUndefined();
});

test('CH5 — cambió de hora y después se canceló: el botón la saca del plan', async ({ page }) => {
  await conPlan(page);
  await page.evaluate(() => { FILMS.find(f => f.title === 'La salamandra' && f.time === '16:30')._cancelled = true; renderAgenda(); });
  await page.locator('.mplan-fix').click();
  await expect.poll(() => entrada(page)).toBeFalsy();
});
