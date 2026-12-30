// @ts-check
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const enPlan = (page, titulo) => page.evaluate(t => { const f = FILMS.find(f => f.title.startsWith(t)); watchlist.add(f.title);
  state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); return f.title; }, titulo);

test('CV6-1 — la ficha de una función pasada no pide reservar ni ofrece sacarla del Plan', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-10T12:00:00-05:00');
  const t = await enPlan(page, '¿Qué género es tu corto');
  await page.locator('#mnav-miplan').click(); await page.evaluate(t => openPelSheet(t), t);
  await expect(page.locator('#pel-sheet')).toContainText('Vista');
  await expect(page.locator('#pel-sheet')).not.toContainText('Reservá tu lugar');
  await expect(page.locator('.pel-sheet-remove-plan')).toHaveCount(0);
});
test('CV6-1b — antes de la función, la ficha sí lo dice', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-01T08:00:00-05:00');
  const t = await enPlan(page, '¿Qué género es tu corto');
  await page.locator('#mnav-miplan').click(); await page.evaluate(t => openPelSheet(t), t);
  // Desde la tanda 21 el aviso no repite el enlace: el enlace ES el texto del aviso.
  const aviso = page.locator('#pel-sheet .aviso-txt a.pel-sheet-ticket-link');
  await expect(aviso).toHaveCount(1); await expect(aviso).toContainText('Inscri'); await expect(aviso).toHaveAttribute('href', /^https:/);
  await expect(page.locator('.pel-sheet-remove-plan')).toHaveCount(1);
});
test('CV6-2 — Sugerencias muestra la sede y la sala enteras', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-10T16:00:00-05:00');
  await enPlan(page, 'Trial of Hein'); await page.locator('#mnav-miplan').click();
  await expect(page.locator('.suggestion-meta').first()).toBeAttached();
  const r = await page.locator('.suggestion-meta').evaluateAll(e => ({ n: e.length, cortadas: e.filter(x => x.scrollWidth > x.clientWidth + 1).length }));
  expect(r.n).toBeGreaterThan(3); expect(r.cortadas).toBe(0);
});
test('CV6-3 — en Planear, la duración no se parte', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-10T16:00:00-05:00');
  await page.evaluate(() => ['Muestra de Cortometrajes BIFF Bang', 'Let Us Through, Dear Ancestors'].forEach(t => watchlist.add(t)));
  await page.locator('#mnav-planner').click(); await page.locator('.av-calc-btn').first().click();
  const v = page.locator('.saved-venue'); await expect(v.first()).toBeVisible();
  for (const x of await v.allTextContents()) expect(x).not.toMatch(/\d\s*min/);   // 29 dic: la duración es «hasta HH:MM» junto a la hora
  for (const x of await page.locator('#ag-result .saved-time').allTextContents()) expect(x).toMatch(/hasta ~?\d\d:\d\d/);
});
for (const [lang, frase] of [['es', /Sin más opciones para el (lunes|martes|miércoles|jueves|viernes|sábado|domingo) \d+/], ['en', /Nothing else for (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d+/]])
  test(`CV6-4 — el día va entero dentro de la frase (${lang})`, async ({ page }) => {
    await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), lang);
    await enterFestival(page, 'ficcali2026', '2026-10-10T12:00:00-05:00');
    const r = await page.evaluate(async () => { const { dayEnFrase } = await import('/src/view/helpers.js'); const { t } = await import('/src/i18n/i18n.js'); return t('plan_sin_opciones_dia', { day: dayEnFrase(DAY_KEYS[0]) }); });
    expect(r).toMatch(frase);
  });
