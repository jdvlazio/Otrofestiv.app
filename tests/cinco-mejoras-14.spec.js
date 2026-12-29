// @ts-check
// Decimocuarta tanda (28 dic 2026): la flecha entera, el choque con nombres, cuál entrada
// se compra, el selector legible y la invitación a guardar el Diario legible.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00';
test('CC1 — «volver arriba» no queda tapado por la barra', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => scrollTo(0, 1200));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  // La página tiene que haber registrado la bajada antes de subir (si no, ve un solo salto hacia abajo).
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));
  await page.evaluate(() => scrollBy(0, -60)); // sale solo al subir (tanda 17)
  await expect(page.locator('#back-top')).toHaveClass(/visible/);
  const aire = await page.evaluate(() => document.querySelector('.main-nav').getBoundingClientRect().top - document.getElementById('back-top').getBoundingClientRect().bottom);
  expect(aire).toBeGreaterThanOrEqual(4);
});
test('CC2 — el choque dice qué obra agenda y cuál conserva cada botón', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.evaluate(() => { const c = FILMS.find(f => f.title === 'Cobarde' && f.day === '2026-10-10'); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...c, _title: c.title }] }); openPelSheet('Hermanas'); });
  await page.locator('#pel-sheet [data-action="addSuggestion"]').first().click();
  await expect(page.locator('#cs-replace-btn')).toHaveText('Agendar Hermanas');
  await expect(page.locator('#cs-keep-btn')).toHaveText('Conservar Cobarde');
  await page.locator('#cs-keep-btn').click();
  expect(await page.evaluate(() => savedAgenda.schedule.map(s => s._title))).toEqual(['Cobarde']);
});
test('CC3 — con una función gratis y otra paga, el enlace dice cuál se compra', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await page.evaluate(() => openPelSheet('Diversidades'));
  await expect(page.locator('#pel-sheet .pel-sheet-ticket-link').first()).toHaveText(/Comprá tu entrada · jue 3 · 13:00 →/);
});
test('CC4 — en «Cambiar festival», ciudad y fechas se leen', async ({ page }) => {
  await enterFestival(page, B, D);
  await page.locator('.hdr-fest-selector').click();
  for (const q of ['city', 'dates']) {
    const r = await page.locator(`#fs-info .splash-info-${q}`).evaluate(e => { const c = getComputedStyle(e); return { t: parseFloat(c.fontSize), color: c.color }; });
    expect(r.t).toBeGreaterThanOrEqual(12); expect(r.color).toContain('0.65');
  }
});
test('CC5 — «Guardá tu Diario» se lee: 12 px', async ({ page }) => {
  await enterFestival(page, B, '2026-12-28T11:00:00-05:00');
  await page.evaluate(() => { const f = FILMS.find(x => x.title === 'Cobarde'); state.set('watched', new Set([f.title])); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  const b = page.locator('.saved-agenda .invitar-cuenta'); await expect(b).toBeVisible();
  expect(await b.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12);
});
