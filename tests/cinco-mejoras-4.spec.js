// Cinco mejoras aprobadas por Juan (27 dic 2026).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const conNube = (page, fila, previo) => page.evaluate(async ({ fila, previo }) => {
  const P = await import('/src/controller/persistence.js');
  const { storage } = await import('/src/storage/storage.js');
  const ts = [...new Set(FILMS.map(f => f.title))], de = a => a.map(i => ts[i]);
  state.set('watchlist', new Set(ts.slice(0, 4))); state.set('prioritized', new Set([ts[0]]));
  if (previo) storage.setCloudSyncedAt('2026-01-01T00:00:00Z');
  const subidas = [];
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { watchlist: de(fila), prioritized: [], watched: [], updated_at: '2026-10-28T00:00:00Z' }, error: null }),
    upsert: async r => { subidas.push(r); return { error: null }; } };
  _sb = { from: () => q }; _sbUser = { id: 'u', email: 'a@b.c' };
  await P.bajarOSubir({ guard: false });
  await new Promise(r => setTimeout(r, 2600));
  return { wl: state.get('watchlist').size, prio: state.get('prioritized').size, sub: subidas.map(r => r.watchlist.length) };
}, { fila, previo });

test('CM4-1 — entrar a la cuenta suma lo marcado sin cuenta, y lo sube', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-28T08:00:00-05:00');
  expect(await conNube(page, [5, 6], false)).toEqual({ wl: 6, prio: 1, sub: [6] });
});
test('CM4-1b — si el teléfono ya sincronizó, lo quitado en la cuenta no vuelve', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-28T08:00:00-05:00');
  expect((await conNube(page, [5, 6], true)).wl).toBe(2);
});
test('CM4-2 — el corazón del corto responde y el programa vuelve al día', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-01T10:00:00-05:00');
  await page.evaluate(() => openPelSheet('Competencia Nacional Experimental'));
  await page.locator('#pel-sheet.open >> text=No te conozcas').first().click();
  const b = page.locator('#corto-wl-btn');
  await b.click(); await expect(b).toHaveText(/En Intereses/);
  await b.click(); await expect(b).toHaveText(/Interés/);
  await b.click(); await expect(b).toHaveText(/En Intereses/);
  await page.evaluate(() => closePelSheet());
  await expect(page.locator('#pel-wl-btn')).toHaveText(/En Intereses/);
  await page.evaluate(() => closePelSheet());
  await expect(page.locator('#pel-sheet')).not.toHaveClass(/open/);
});
test('CM4-2b — «Atrás» del corto vuelve al programa y otro «Atrás» cierra', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-01T10:00:00-05:00');
  await page.evaluate(() => openPelSheet('Competencia Nacional Experimental'));
  await page.locator('#pel-sheet.open >> text=No te conozcas').first().click();
  await expect(page.locator('#corto-wl-btn')).toBeVisible();
  await page.goBack(); await expect(page.locator('#pel-wl-btn')).toBeVisible();
  await page.goBack(); await expect(page.locator('#pel-sheet')).not.toHaveClass(/open/);
});
test('CM4-3 — las obras de una tanda se hallan y dicen su función', async ({ page }) => {
  await enterFestival(page, 'fecibac2026', '2026-11-12T10:00:00-05:00');
  await page.evaluate(() => searchOpen());
  await page.locator('#search-input').fill('Mucha Jagua');
  await page.locator('text=La Canoa Dorada (Tanda 2) >> visible=true').first().click();
  await expect(page.locator('#pel-sheet')).toContainText('17:30');
  await expect(page.locator('#pel-sheet')).not.toContainText('Sin función anunciada');
});
test('CM4-4 — la sede empieza por lo que falta y marca las canceladas', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-11-01T17:00:00-05:00');
  const r = await page.evaluate(async () => {
    const { openVenueSheet } = await import('/src/controller/sheets-controller.js');
    const v = 'Cinemateca de Bogotá - Bogotá', suyas = FILMS.filter(f => f.venue === v), vivas = suyas.filter(f => !screeningPassed(f));
    vivas[0]._cancelled = true;
    openVenueSheet(v);
    return { filas: document.querySelectorAll('.venue-fn-row').length, vivas: vivas.length, todas: suyas.length };
  });
  expect(r.filas).toBe(r.vivas); expect(r.vivas).toBeLessThan(r.todas);
  const c = page.locator('.venue-fn-row.scr-void');
  await expect(c).toHaveCount(1); await expect(c).toContainText('CANCELADA');
  await page.waitForTimeout(600);
  if (process.env.CAP) await page.screenshot({ path: process.env.CAP });
});
test('CM4-5 — con una ciudad elegida, los días son los de esa ciudad', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-12T09:00:00-05:00');
  await page.locator('text=Medellín').first().click();
  await page.locator('text=/^Todo$/i >> visible=true').first().click();
  await page.evaluate(() => { if (programaViewMode === 'grid') document.querySelector('[data-action="toggleProgramaView"]').click(); });
  const dias = page.locator('.plist-item[data-title="Sukua"] .pelicula-day');
  await expect(dias).toHaveCount(1); await expect(dias).toHaveText(/16/);
});
