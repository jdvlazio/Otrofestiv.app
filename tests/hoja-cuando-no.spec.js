// La hoja «¿Cuándo NO podés ir?» (27 dic 2026, auditoría con retícula aprobada por Juan).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
// La portada tarda en irse: hasta entonces tapa la hoja.
const abrir = async page => { await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' }); await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openAvSheet'; document.body.append(b); b.click(); b.remove(); }); };

test('HC1 — la flecha es de la app, con el mismo aire que la hora, y no tapa el toque', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-10T09:00:00-04:00');
  await abrir(page);
  const m = await page.evaluate(() => [...document.querySelectorAll('.av-time-wrap')].map(w => {
    const s = w.querySelector('select'), b = s.getBoundingClientRect(), p = w.querySelector('path').getBoundingClientRect(), c = getComputedStyle(s);
    return { apariencia: c.appearance, der: b.right - p.right, alto: b.height, color: getComputedStyle(w.querySelector('.av-time-chev')).color,
      toca: document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2) === s, izq: b.left, fin: b.right };
  }));
  expect(m.length).toBe(2);
  for (const x of m) {
    expect(x.apariencia).toBe('none');
    expect(x.der).toBeGreaterThan(11); expect(x.der).toBeLessThan(15);
    expect(x.alto).toBe(44); expect(x.toca).toBe(true); expect(x.color).toBe('rgb(136, 136, 136)');
  }
  expect([m[0].izq, m[1].fin]).toEqual([20, 370]);
});

test('HC2 — días y Tipo: se leen, tienen alto para el dedo y no se salen', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-10T09:00:00-04:00');
  await abrir(page);
  const m = await page.evaluate(() => ['.av-day-chip:not(.on)', '.av-type-btn:not(.on)'].map(q => [...document.querySelectorAll(q)].map(e => {
    const b = e.getBoundingClientRect(); return [b.height, getComputedStyle(e).color, b.right <= 370.5]; })));
  expect(m[0].length).toBe(10);
  for (const x of m[0]) expect(x).toEqual([36, 'rgba(240, 237, 232, 0.6)', true]);
  for (const x of m[1]) expect(x).toEqual([44, 'rgba(240, 237, 232, 0.6)', true]);
});

test('HC3 — en inglés los días van en inglés, en la hoja y en la lista de Planear', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('otrofestiv_lang_v2', 'en'));
  await enterFestival(page, 'tiff2026', '2026-09-10T09:00:00-04:00');
  await abrir(page);
  await expect(page.locator('.av-day-chip').first()).toHaveText('THU 10');
  await page.locator('.av-day-chip', { hasText: 'FRI 11' }).click();
  await page.locator('.av-sheet-confirm').click();
  await page.evaluate(() => { watchlist.add(FILMS[0].title); watchlist.add(FILMS[5].title); });   // Planear vacío no muestra la lista
  await page.locator('#mnav-planner').click();
  await expect(page.locator('.av-block-day').first()).toHaveText('FRI 11');
});
