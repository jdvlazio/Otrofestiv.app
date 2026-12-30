// @ts-check
// Decimoctava tanda (28 dic 2026): la tira del palmarés sin afiches repetidos, el buscador
// con títulos enteros y lo pasado apagado, cortes del palmarés y el orden de Sugerencias.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const buscar = async (page, q) => { await page.locator('[data-action=searchOpen]').first().click(); await page.locator('#search-input').fill(q); await expect(page.locator('.search-item-prox').first()).toBeVisible(); };
for (const f of ['olhar2026', 'tribeca2026', 'ficcali2026']) test(`CO1 — la tira del palmarés no repite obras (${f})`, async ({ page }) => {
  await enterFestival(page, f);
  await expect(page.locator('.palm-strip-p').first()).toBeVisible();
  const r = await page.evaluate(() => { const o = new Set([...document.querySelectorAll('.palm-strip-p img')].map(i => /** @type {HTMLImageElement} */(i).src)); const cfg = FESTIVAL_CONFIG[_activeFestId].palmares.filter(x => x.nivel === 'ganadora'); const obras = new Set(cfg.map(x => x.obra || x.titulo)).size; const mas = document.querySelector('.palm-strip .dw-strip-mas')?.textContent || '+0'; return { unicos: o.size, vistos: document.querySelectorAll('.palm-strip-p').length, mas: +mas.slice(1), obras, globo: +document.querySelector('.palm-band .count-badge').textContent }; });
  expect(r.unicos).toBe(r.vistos);
  expect(r.vistos + r.mas).toBe(r.obras); expect(r.globo).toBe(r.obras);
});
for (const w of [390, 360]) test(`CO2 — en el buscador los títulos salen enteros (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await buscar(page, 'cine');
  const t = page.locator('.search-item-title', { hasText: 'Croacia' }); await expect(t).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll('.search-item-title')].filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))).toEqual([]);
});
test('CO3 — en el buscador, lo que ya pasó va apagado y lo que sigue no', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-05T11:00:00-05:00');
  await buscar(page, 'cine');
  const r = await page.evaluate(() => [...document.querySelectorAll('.search-item')].filter(e => e.querySelector('.search-item-prox')).map(e => ({ paso: e.querySelector('.search-item-prox').textContent === 'Ya pasó', color: getComputedStyle(e.querySelector('.search-item-title')).color })));
  expect(r.some(x => x.paso) && r.some(x => !x.paso)).toBe(true);
  for (const x of r) expect(x.color === 'rgb(142, 145, 150)').toBe(x.paso);
});
test('CO4 — en el palmarés el título baja con su preposición', async ({ page }) => {
  await enterFestival(page, 'ficcali2026');
  await page.locator('.palm-strip').click();
  const t = page.locator('.palm-wt', { hasText: 'Seis meses' }).first(); await expect(t).toBeVisible();
  expect(await t.textContent()).toContain('con\u00a0azul');
});
test('CO5 — Sugerencias: sede y sala antes de la sección (la duración es «hasta», 29 dic), como en Programa', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-10T11:00:00-05:00');
  await page.evaluate(() => { const f = FILMS.find(x => x.title === 'Gabin' && x.day_order > 2); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView(); });
  const i = page.locator('.suggestion-item', { hasText: 'Papaya' }).first(); await expect(i).toBeVisible();
  const r = await i.evaluate(e => ({ meta: e.querySelector('.suggestion-meta').textContent, antes: !!(e.querySelector('.suggestion-meta').compareDocumentPosition(e.querySelector('.suggestion-sec')) & 4) }));
  expect(r.antes).toBe(true); expect(r.meta.replace(/\u00a0/g, ' ')).toMatch(/^Cinemateca.*Sala 2$/);
});
test('CO6 — el final de los resultados se puede subir por encima de la barra', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await buscar(page, 'colombia');
  const r = await page.evaluate(() => { document.getElementById('search-results').scrollTop = 1e5; return { fin: [...document.querySelectorAll('#search-results .search-item')].pop().getBoundingClientRect().bottom, barra: document.getElementById('main-nav').getBoundingClientRect().top }; });
  expect(r.fin).toBeLessThanOrEqual(r.barra);
});
