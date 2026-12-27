// La hora es una sola: 24 horas en todo, también en inglés (Juan, 27 dic 2026).
const { test, expect } = require('@playwright/test'); const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

for (const lang of ['es', 'en']) test(`HU1 — Tribeca se ve y se ordena en 24 horas (${lang})`, async ({ page }) => {
  await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), lang);
  await enterFestival(page, 'tribeca2026', '2026-06-06T08:00:00-04:00');
  await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
  await page.waitForSelector('.plist-item');
  const texto = await page.locator('#programa-list').innerText();
  expect(texto).not.toMatch(/\d:\d\d\s*[AP]M\b/i);
  const horas = (texto.match(/\b\d\d:\d\d\b/g) || []);
  expect(horas.length).toBeGreaterThan(3);
  const enc = (await page.locator('#programa-list .plist-time-hdr').allInnerTexts()).map(x => x.trim()).filter(x => /^\d\d:\d\d$/.test(x));
  expect(enc).toEqual([...enc].sort());
});

test('HU2 — un Plan guardado con «PM» se conserva y sigue en el catálogo', async ({ page }) => {
  await enterFestival(page, 'tribeca2026', '2026-06-02T10:00:00-04:00');
  await page.evaluate(() => {
    const f = FILMS.find(f => f.time === '20:00'), g = FILMS.find(x => x.day === f.day && x.time === '10:00') || FILMS.find(x => x.time < '12:00');
    const viejo = (x, h) => ({ ...x, _title: x.title, time: h });
    localStorage.setItem(FESTIVAL_STORAGE_KEY + 'saved', JSON.stringify({ scenarioIdx: 0, schedule: [viejo(f, '8:00 PM')] }));
  });
  await enterFestival(page, 'tribeca2026', '2026-06-02T10:00:00-04:00');
  const r = await page.evaluate(() => savedAgenda.schedule.map(s => ({ t: s.time, vivo: FILMS.some(f => f.title === s._title && f.day === s.day && f.time === s.time), movida: !!s._antes })));
  expect(r).toEqual([{ t: '20:00', vivo: true, movida: false }]);
});

test('HU3 — tocar una pestaña al instante de entrar no te devuelve a Programa', async ({ page }) => {
  await enterFestival(page, 'tribeca2026', '2026-06-02T10:00:00-04:00');
  await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
  await page.evaluate(async () => {
    switchMainNav('mnav-seleccion');
    // apenas la carga pone Programa, la persona toca otra pestaña (antes del cuadro siguiente)
    const toque = new Promise(r => { const b = document.getElementById('mnav-cartelera');
      const o = new MutationObserver(() => { if (b.classList.contains('on')) { o.disconnect(); switchMainNav('mnav-planner'); r(); } });
      o.observe(b, { attributes: true, attributeFilter: ['class'] }); });
    await loadFestival('fantasofest2026'); await toque;
  });
  await page.waitForTimeout(500);
  await expect(page.locator('#mnav-planner')).toHaveClass(/\bon\b/);
});
