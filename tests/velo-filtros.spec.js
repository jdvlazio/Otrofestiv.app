// El fondo se desenfoca al abrir Lugar o Sección (Juan, 27 dic 2026).
const { test, expect } = require('@playwright/test'); const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const abrir = async (page, id, sim) => { await enterFestival(page, id, sim); await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' }); };
const velos = page => page.locator('.filter-velo').count();

test('VF1 — Lugar y Sección desenfocan lo de abajo, y tocar fuera solo cierra', async ({ page }) => {
  await abrir(page, 'ficcali2026', '2026-10-16T09:00:00-05:00');
  for (const n of ['lugar', 'seccion']) {                 // el segundo se abre con UN toque, sin cerrar antes
    await page.locator(`#${n}-btn`).click();
    await expect(page.locator(`#${n}-drop`)).toBeVisible();
    expect(await velos(page)).toBe(1);
    const m = await page.evaluate(() => { const v = document.querySelector('.filter-velo'), c = getComputedStyle(v);
      return { f: c.backdropFilter || c.webkitBackdropFilter, top: v.getBoundingClientRect().top, bot: v.getBoundingClientRect().bottom,
        barra: document.querySelector('.programa-mode-bar').getBoundingClientRect().bottom }; });
    expect(m.f).toContain('blur'); expect(m.top).toBeCloseTo(m.barra, 0); expect(m.bot).toBe(844);
  }
  // Debajo de la lista, encima de las obras: cierra, no abre ninguna.
  const fin = await page.locator('#seccion-drop').evaluate(e => e.getBoundingClientRect().bottom);
  await page.waitForTimeout(100);                         // el cierre por toque afuera se arma un instante después de abrir
  await page.mouse.click(120, fin + 20);
  await expect(page.locator('.filter-drop')).toHaveCount(0);
  expect(await velos(page)).toBe(0);
  await expect(page.locator('.pel-sheet-overlay.open')).toHaveCount(0);
});

test('VF2 — elegir y desplazarse quitan el velo; bajar de ciudad a sedes lo conserva', async ({ page }) => {
  await abrir(page, 'ficcali2026', '2026-10-16T09:00:00-05:00');
  await page.locator('#seccion-btn').click();
  await page.locator('#seccion-drop .lugar-opt').nth(1).click();
  expect(await velos(page)).toBe(0);
  await page.locator('#lugar-btn').click();
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  expect(await velos(page)).toBe(0);
  await enterFestival(page, 'ficdeh2026', '2026-08-14T08:21:00-05:00');
  await page.locator('#city-sheet-list button, #city-sheet-list [data-action]').first().waitFor();
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'citySheetAll'; document.body.append(b); b.click(); b.remove(); });
  await page.locator('#city-sheet').waitFor({ state: 'hidden' });
  await page.locator('#lugar-btn').click();
  await page.locator('#lugar-drop [data-v^="drill:"]').first().click();
  await expect(page.locator('#lugar-drop [data-v="back"]')).toBeVisible();
  expect(await velos(page)).toBe(1);
});
