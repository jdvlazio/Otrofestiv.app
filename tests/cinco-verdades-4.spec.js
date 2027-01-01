// @ts-check
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const nube = (page, fila) => page.evaluate(async fila => {
  const P = await import('/src/controller/persistence.js');
  const { storage } = await import('/src/storage/storage.js');
  const ts = [...new Set(FILMS.map(f => f.title))];
  state.set('watchlist', new Set(ts.slice(0, 3))); state.set('prioritized', new Set([ts[0]]));
  storage.setCloudSyncedAt('2026-01-01T00:00:00Z'); storage.setCloudDirty(false);
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { updated_at: '2026-10-28T00:00:00Z', ...fila }, error: null }), upsert: async () => ({ error: null }) };
  _sb = { from: () => q }; _sbUser = { id: 'u', email: 'a@b.c' };
  await P.bajarOSubir({ guard: true });
  return { wl: state.get('watchlist').size, prio: state.get('prioritized').size };
}, fila);

test('CV4-1 — lo que se vació en otro teléfono no vuelve', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-28T08:00:00-05:00');
  expect(await nube(page, { watchlist: [], prioritized: [], watched: [] })).toEqual({ wl: 0, prio: 0 });
});
test('CV4-1b — una columna que nunca se subió no borra lo local', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-28T08:00:00-05:00');
  expect(await nube(page, { watchlist: null, prioritized: null })).toEqual({ wl: 3, prio: 1 });
});
test('CV4-2 — en inglés, el aviso dice el día en inglés', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('otrofestiv_lang_v2', 'en'));
  await enterFestival(page, 'biff2026', '2026-10-07T09:00:00-05:00');
  await page.evaluate(() => { const f = FILMS.find(f => FESTIVAL_DATES[f.day] === '2026-10-08' && f.time && !f.info); addSuggestion(f.title, f.day, f.time); });
  await expect(page.locator('#prio-toast')).toContainText('THU 8');
});
test('CV4-3 — Sugerencias ofrece la función de medianoche', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-16T23:20:00-04:00');
  await page.evaluate(() => { const f = FILMS.find(f => f.title.startsWith('A Girl Unknown') && FESTIVAL_DATES[f.day] === '2026-09-17');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); });
  const s = await page.evaluate(() => { const k = Object.keys(FESTIVAL_DATES).find(k => FESTIVAL_DATES[k] === '2026-09-16');
    return JSON.stringify(getSuggestions()[k] || []); });
  expect(s).toContain('Anchors Aweigh');
});
test('CV4-4 — de noche, Programa abre en el próximo día', async ({ page }) => {
  // enterFestival fija el día por su cuenta: se vuelve a cargar para ver el que elige la app.
  const abre = async hora => { await enterFestival(page, 'ficma2026', hora);
    return page.evaluate(async () => { await loadFestival('ficma2026'); return FESTIVAL_DATES[activeDay]; }); };
  expect(await abre('2026-09-19T22:30:00-05:00')).toBe('2026-09-20');
  await expect(page.locator('.dtab.on .dtab-date')).toHaveText('DOM'); // mañana lleva su día; «Hoy» sigue en hoy
  expect(await abre('2026-09-19T12:00:00-05:00')).toBe('2026-09-19');
});
test('CV4-5 — la columna del calendario escribe la hora con cero', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-12T08:00:00-04:00');
  await page.evaluate(() => { const f = FILMS.find(f => FESTIVAL_DATES[f.day] === '2026-09-12' && f.time === '09:00') || FILMS.find(f => f.time && f.time < '10:00');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); });
  await page.locator('#mnav-miplan').click();
  await expect(page.locator('.mplan-wk-outer')).toContainText('09:00');
  expect(await page.locator('.mplan-wk-outer').innerText()).not.toMatch(/(^|\s)9:00/);
});
