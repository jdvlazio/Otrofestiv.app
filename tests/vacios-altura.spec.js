// @ts-check
// Las pantallas vacías no brincan: mismo sitio en las tres pestañas y en todo momento (30 dic 2026).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const MOMENTOS = ['2026-10-10T12:00:00-05:00', '2026-10-21T12:00:00-05:00', '2026-10-28T12:00:00-05:00'];
for (const [w, h] of [[390, 844], [360, 740]]) test(`VA1 — el vacío va siempre a la misma altura (${w}×${h})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  const y = [];
  for (const m of MOMENTOS) {
    await enterFestival(page, 'ficcali2026', m);
    for (const tab of ['seleccion', 'planner', 'miplan']) {
      await page.locator('#mnav-' + tab).click();
      const hero = page.locator('#ag-view .empty-state-hero');
      await expect(hero).toBeVisible();
      await page.waitForTimeout(400);
      y.push(await hero.evaluate(e => {
        const r = s => { const b = e.querySelector(s).getBoundingClientRect(); return Math.round(b.top); };
        return ['.empty-state-icon', '.empty-state-title', '.empty-state-cta'].map(r);
      }));
      // Entra completo sobre la barra de pestañas y no deja una página larga de aire.
      const nav = await page.locator('#mnav-planner').boundingBox();
      expect(y.at(-1)[2] + 44).toBeLessThan(nav.y - 16);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(2);
      const tira = page.locator('.palm-strip:visible');
      if (await tira.count()) { const t = await tira.boundingBox(); expect(y.at(-1)[0]).toBeGreaterThan(t.y + t.height); }
    }
  }
  expect(new Set(y.map(x => JSON.stringify(x))).size, JSON.stringify(y)).toBe(1);
});

test('VA2 — terminado y sin nada guardado, Planear lleva a elegir otro festival', async ({ page }) => {
  await enterFestival(page, 'ficcali2026', MOMENTOS[2]);
  await page.locator('#mnav-planner').click();
  await page.locator('#ag-view .empty-state-cta', { hasText: 'Elegir otro festival' }).click();
  await expect(page.locator('#fs-sheet')).toHaveClass(/open/);
});

test('VA3 — terminado y con algo visto, Planear lleva a Mi Plan', async ({ page }) => {
  await enterFestival(page, 'ficcali2026', MOMENTOS[2]);
  await page.evaluate(() => watched.add(FILMS[0].title));
  await page.locator('#mnav-planner').click();
  await page.locator('#ag-view .empty-state-cta', { hasText: 'Mi Plan' }).click();
  await expect(page.locator('#mnav-miplan')).toHaveClass(/on/);
});
