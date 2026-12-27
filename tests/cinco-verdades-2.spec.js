// Cinco correcciones aprobadas por Juan el 27 dic 2026.
const { test, expect } = require('@playwright/test'); const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const sale = page => page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
const accion = (page, a, d = {}) => page.evaluate(([a, d]) => { const b = document.createElement('button'); Object.assign(b.dataset, { action: a, ...d }); document.body.append(b); b.click(); b.remove(); }, [a, d]);
const planear = async page => { await page.locator('#mnav-planner').click(); await page.locator('.av-calc-btn').first().click(); await expect(page.locator('.ag-save-btn').first()).toBeVisible({ timeout: 10000 }); };

test('CV1 — Intereses muestra solo los días de la ciudad elegida', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-14T08:21:00-05:00');
  await page.locator('#city-sheet-list button, #city-sheet-list [data-action]').filter({ hasText: 'Bogotá' }).first().click();
  await page.evaluate(() => { watchlist.add('Honorablé'); watchlist.add('La Cerrillana'); });
  await page.locator('#mnav-seleccion').click();
  const dias = t => page.locator(`.int-item[data-title="${t}"] .pelicula-day`).evaluateAll(e => e.map(x => x.dataset.day));
  await expect(page.locator('.int-item[data-title="Honorablé"]')).toBeVisible();
  expect(await dias('Honorablé')).toEqual(['2026-08-14']);
  expect(await dias('La Cerrillana')).toEqual(['2026-08-14', '2026-08-17', '2026-08-18']);
});

test('CV2 y CV3 — la razón es la invitación, y reemplazar nombra lo que sale', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-01T09:00:00-05:00'); await sale(page);
  await page.evaluate(() => { watchlist.add('Inauguración'); [...new Set(FILMS.filter(f => f.day === '2026-12-03' && f.time && !f.by_invitation && !f._cancelled && !f.info).map(f => f.title))].slice(0, 3).forEach(t => watchlist.add(t)); });
  await planear(page);
  const fila = page.locator('.ag-excl-block .int-item[data-title="Inauguración"]');
  await expect(fila).toContainText('Cerrada al público, solo con invitación');
  await expect(fila).toContainText('19:30');
  await expect(fila).not.toContainText('Choca');
  await page.evaluate(() => { const e = FILMS.filter(f => f.day === '2026-12-03' && watchlist.has(f.title))[0];
    const o = [FILMS.find(f => f.title === 'Inauguración'), e, FILMS.find(f => f.day === '2026-12-04' && f.time && !f._cancelled && !f.info)];
    state.set('savedAgenda', { scenarioIdx: 0, schedule: o.map(f => Object.assign({}, f, { _title: f.title })) }); });
  await page.locator('.ag-save-btn').first().click();
  const m = page.locator('.cm-fuera');
  await expect(m).toContainText('Quedan por fuera:'); await expect(m).toContainText('Inauguración (mar 1, 19:30)');
  await expect(m.locator('b')).toHaveCount(2);
});

test('CV4 — un aviso no sobrevive a su día ni al festival', async ({ page }) => {
  const avisos = () => page.evaluate(async () => (await import('/src/view/programa.js')).getActiveNotices().map(n => n.id));
  await enterFestival(page, 'midbo2026', '2026-11-01T09:00:00-05:00'); await sale(page);
  expect(await avisos()).toContain('midbo2026-aguero-1nov');
  const conHasta = h => page.evaluate(async h => { const c = FESTIVAL_CONFIG[state.get('_activeFestId')]; c.avisos = [{ type: 'info', id: 'x', note: 'hoy', hasta: h }]; return (await import('/src/view/programa.js')).getActiveNotices().length; }, h);
  expect(await conHasta('2026-11-01')).toBe(1);             // su propio día todavía se ve
  expect(await conHasta('2026-10-31')).toBe(0);
  await enterFestival(page, 'midbo2026', '2026-11-10T10:00:00-05:00'); await sale(page);
  expect(await avisos()).toEqual([]);
});

test('CV5 — se puede bloquear hasta el fin del día', async ({ page }) => {
  await enterFestival(page, 'fecibac2026', '2026-11-13T10:00:00-05:00'); await sale(page);
  await page.evaluate(() => watchlist.add('Fiesta Chilapa'));
  await page.locator('#mnav-planner').click();
  await accion(page, 'openAvSheet');
  await page.locator('.av-day-chip[data-day="2026-11-14"]').click();
  await page.locator('#av-sheet-from').selectOption('23:00');
  await page.locator('#av-sheet-to').selectOption({ label: 'Fin del día' });
  await accion(page, 'confirmAvBlock');
  await expect(page.locator('.av-block-time')).toHaveText('23:00 – Fin del día');
  expect(await page.evaluate(async () => { const m = await import('/src/domain/schedule.js'); return FILMS.filter(f => f.title === 'Fiesta Chilapa').every(f => m.isScreeningBlocked(f)); })).toBe(true);
});
