// @ts-check
// Decimotercera tanda (28 dic 2026): a dónde no se llega, buscador con salida, palmarés
// con aire, el aviso dice qué salió, y la sede junto a su «Comprar».
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
test('CT1 — «No incluidas» dice a qué obra no se llega, no se nombra a sí misma', async ({ page }) => {
  await enterFestival(page, B, D);
  const txt = await page.evaluate(async () => {
    const H = await import('/src/view/helpers.js'), S = await import('/src/domain/schedule.js');
    for (const a of FILMS) for (const b of FILMS) {
      const r = a.day === b.day && a.title !== b.title && S.screensConflictReason(a, b);
      if (r && r.kind === 'viaje' && !r.bFirst) return { a: a.title, b: b.title, h: b.time, t: H.conflictAccount(a, b, r).replace(/<[^>]*>/g, '') };
    }
  });
  const t = txt.t.replace(/\s/g, ' ');
  expect(t).toContain(`es a las ${txt.h};`); expect(t).toContain('llegarías ~'); expect(t).not.toContain('Después de');
});
test('CT2 — sin resultados, el buscador propone algo que sí encuentra', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.locator('#hdr-search-icon').click();
  await page.locator('#search-input').fill('zzzz');
  await expect(page.locator('.search-empty')).toContainText('zzzz');
  await page.locator('#search-results [data-action="searchUsar"]').first().click();
  await expect(page.locator('.search-empty')).toHaveCount(0);
  await expect(page.locator('#search-results .search-item').first()).toBeVisible();
});
test('CT3 — palmarés: aire entre ganadoras y la misma X gris', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-28T11:00:00-05:00');
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openPalmares'; document.body.append(b); b.click(); b.remove(); });
  await expect(page.locator('.palm-g').first()).toBeVisible();
  const r = await page.evaluate(() => { const g = document.querySelector('.palm-g+.palm-g'); return { aire: g.getBoundingClientRect().top - g.previousElementSibling.getBoundingClientRect().bottom, x: getComputedStyle(document.querySelector('.palm-hd .icon-btn-circle')).backgroundColor }; });
  expect(r.aire).toBeGreaterThanOrEqual(12); expect(r.x).not.toBe('rgb(255, 255, 255)');
});
test('CT4 — al sacar algo del Plan, el aviso dice qué salió', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const f = FILMS.find(x => x.day === '2026-10-10' && x.time === '20:00'); window.__t = f.title; state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  await page.locator('.mplan-row [data-action="removeFromAgenda"]').first().click();
  const dicho = await page.locator('#prio-toast span').innerText(), titulo = await page.evaluate(() => window.__t);
  expect(dicho.replace(/\s/g, ' ')).toBe('Fuera de tu Plan: ' + titulo.replace(/\s/g, ' '));
});
test('CT5 — la función: «Comprar» junto a su sede, con 44 px para el dedo', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => openPelSheet('Cobarde'));
  const c = page.locator('.scr-lugar .boleta-comprar').first(); await expect(c).toBeVisible();
  await page.waitForTimeout(500);
  const r = await c.evaluate(e => { const g = document.createRange(); g.selectNodeContents(e); const p = e.previousElementSibling.getBoundingClientRect(); return { h: e.getBoundingClientRect().height, hueco: g.getBoundingClientRect().top - p.bottom }; });
  expect(r.h).toBeGreaterThanOrEqual(44); expect(r.hueco).toBeLessThan(12); expect(r.hueco).toBeGreaterThan(0);
});
