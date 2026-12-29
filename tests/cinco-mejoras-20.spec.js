// @ts-check
// Vigésima tanda (28 dic 2026): fichas mejor partidas, la sección del corto que lleva a su lista,
// el palmarés con afiches de verdad y la sección que no repite el título.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00', G = 'bogoshorts2026', DG = '2026-12-05T11:00:00-05:00';
test('CV1 — en la ficha, el director y el género no se parten; el año va arriba', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-12T12:00:00-04:00');
  await page.evaluate(() => openPelSheet(FILMS.find(x => /All That She Wants/.test(x.title.replace(/\u00a0/g, ' '))).title));
  const s = page.locator('.pel-sheet-metaline .datos > span'); await expect(s).toHaveCount(2);
  await expect(s.nth(1)).toContainText('Comedia'); await expect(page.locator('.pel-sheet-flags-dur')).toContainText(/· 2026$/);
  const [a, b] = await s.evaluateAll(l => l.map(e => e.getClientRects().length)); expect([a, b]).toEqual([1, 1]);
});
test('CV2 — la sección del corto lleva a su lista', async ({ page }) => {
  await enterFestival(page, G, DG);
  const sec = await page.evaluate(() => { const f = FILMS.find(x => x.is_cortos && x.film_list && x.film_list.length > 4), c = f.film_list[1]; openCortoSheet(c.title, c.country || '', c.duration || '', f.section || '', c.flags || ''); return f.section; });
  await page.locator('#pel-sheet .pel-sheet-sec').click();
  await expect(page.locator('.pel-sheet-overlay.open')).toHaveCount(0);
  expect(await page.evaluate(() => activeSec)).toBe(sec);
});
for (const via of ['programa', 'palmarés']) test(`CV2b — desde ${via}, la sección cierra todo lo que tape la lista`, async ({ page }) => {
  await enterFestival(page, G);
  await page.evaluate(v => {
    const f = FILMS.find(x => x.is_cortos && x.film_list && x.film_list.length > 4);
    if (v === 'programa') openPelSheet(f.title); else { document.querySelector('.palm-strip').click(); openPelSheet(f.title); }
  }, via);
  if (via === 'programa') { await page.locator('#pel-sheet-inner').getByText(/No te conozcas/).first().click(); await expect(page.locator('#corto-wl-btn')).toBeVisible(); }
  await page.locator('#pel-sheet .pel-sheet-sec').click();
  await expect(page.locator('#pel-sheet.open')).toHaveCount(0); await expect(page.locator('#palm-sheet.open')).toHaveCount(0);
});
test('CV3 — la tira del palmarés muestra afiches de verdad y cuenta el resto', async ({ page }) => {
  await enterFestival(page, 'ficcali2026');
  const r = await page.evaluate(() => ({ src: [...document.querySelectorAll('.palm-strip img')].map(i => i.getAttribute('src').slice(0, 5)), mas: +(document.querySelector('.palm-strip .dw-strip-mas')?.textContent || 0), n: +document.querySelector('.palm-band .count-badge').textContent }));
  expect(r.src.length).toBeGreaterThan(0); expect(r.src).not.toContain('data:'); expect(r.src.length + r.mas).toBe(r.n);
});
test('CV4 — la sección no repite el título en las listas', async ({ page }) => {
  await enterFestival(page, 'tercertiempo2026');
  const r = await page.evaluate(() => { const n = x => (x || '').replace(/\u00a0/g, ' ').replace(/^[^\p{L}¿¡]+/u, '').trim().toLowerCase(); switchMainNav('mnav-cartelera'); return [...document.querySelectorAll('.plist-item')].filter(e => n(e.querySelector('.plist-sec')?.textContent) && n(e.querySelector('.plist-sec').textContent) === n(e.querySelector('.plist-title').textContent)).length; });
  expect(r).toBe(0);
  await enterFestival(page, B, D);
  await page.evaluate(() => { state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...FILMS.find(f => /Papaya/.test(f.title)), _title: 'Papaya' }] }); switchMainNav('mnav-miplan'); showAgView(); });
  await expect(page.locator('.suggestion-item', { hasText: 'BIFF Bang' }).filter({ hasText: 'Muestra de' }).first().locator('.suggestion-sec')).toHaveText('');
  await expect(page.locator('.suggestion-item', { hasText: 'Red Rocks' }).first().locator('.suggestion-sec')).toContainText('Masters');
});
test('CV5 — el título de la ficha no deja la preposición colgando', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => openPelSheet(FILMS.find(x => /Puede Iberoam/.test(x.title)).title));
  expect(await page.locator('#pel-sheet .pel-sheet-title').textContent()).toContain('circuito de\u00a0festivales?');
});
