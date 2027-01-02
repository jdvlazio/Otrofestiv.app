// 1 ene 2027 — «En curso» y el cierre del festival arrancan en el margen de Mi Plan, y «Tus mejores» usa el póster de lista.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const lados = (page, sel) => page.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; });

test('MM1: lo que está en curso arranca y termina en el margen', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T15:10:00-05:00');
  await page.evaluate(() => {
    const f = FILMS.find(x => x.title.includes('The Man I Love') && x.day === '2026-10-12');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    switchMainNav('mnav-miplan'); showAgView();
  });
  await expect(page.locator('.ctx-funcion.en-curso')).toBeVisible();
  expect((await lados(page, '.ctx-next-poster'))[0]).toBe(16);
  expect((await lados(page, '.ctx-tarde'))[1]).toBe(16);
});

test('MM2: «Tus mejores» al margen y con el póster de toda lista', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-12-01T09:00:00-05:00');
  await page.evaluate(() => {
    const Z = [...new Set(FILMS.filter(f => f.poster && f.time && !f.info).map(f => f.title))].slice(0, 5);
    Z.forEach((t, i) => { watched.add(t); filmRatings[t] = 5 - i / 2; });
    switchMainNav('mnav-miplan'); showAgView();
  });
  await expect(page.locator('.recap-top-poster')).toHaveCount(3);
  for (const s of ['.recap-hdr .ctx-main-title', '.recap-recorrido b', '.recap-eyebrow', '.recap-top-n']) expect((await lados(page, s))[0], s).toBe(16);
  const m = await page.locator('.recap-top-poster').evaluateAll(a => a.map(e => [e.offsetWidth, e.offsetHeight, Math.round(e.getBoundingClientRect().right)]));
  for (const [w, h] of m) { expect(Math.abs(w - 66)).toBeLessThanOrEqual(1); expect(Math.abs(h - 99)).toBeLessThanOrEqual(2); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
