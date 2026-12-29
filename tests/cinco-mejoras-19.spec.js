// @ts-check
// Decimonovena tanda (28 dic 2026): lo que ya pasó se marca (no se planea), el festival
// terminado habla del Diario, la sección entera al buscar y el corte del vacío de Planear.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const pie = page => page.evaluate(() => [...document.querySelectorAll('.pel-sheet-foot .pel-sheet-action-btn')].map(b => b.id + (b.classList.contains('btn-primary') ? '*' : '')));
const abrir = (page, cual) => page.evaluate(c => { const una = f => FILMS.filter(x => x.title === f.title).length === 1 && !f.info && !f.is_cortos && !f._cancelled; const f = FILMS.find(x => una(x) && (c === 'paso' ? x.day_order < 2 : x.day_order > 4)); openPelSheet(f.title); return f.title; }, cual);
const BIFF = '2026-10-10T11:00:00-05:00';
test('CN1 — en la ficha de lo que ya pasó manda «Vista» y no se prioriza', async ({ page }) => {
  await enterFestival(page, 'biff2026', BIFF);
  await abrir(page, 'paso');
  expect(await pie(page)).toEqual(['pel-vista-btn*', 'pel-wl-btn']);
  await page.locator('#pel-wl-btn').click(); // al sumarla sigue de segunda
  await expect(page.locator('#pel-wl-btn')).toHaveClass(/act-prio/);
  expect(await pie(page)).toEqual(['pel-vista-btn*', 'pel-wl-btn']);
});
test('CN2 — en la ficha de lo que falta sigue mandando «Interés»', async ({ page }) => {
  await enterFestival(page, 'biff2026', BIFF);
  await abrir(page, 'falta');
  expect(await pie(page)).toEqual(['pel-wl-btn*', 'pel-prio-btn', 'pel-vista-btn']);
  await page.locator('#pel-prio-btn').click();
  await expect(page.locator('#pel-wl-btn')).toHaveClass(/btn-primary/);
});
test('CN3 — festival terminado y sin marcas: Intereses y Mi Plan invitan a marcar, no a planear', async ({ page }) => {
  await enterFestival(page, 'olhar2026');
  for (const tab of ['mnav-seleccion', 'mnav-miplan']) {
    await page.locator('#' + tab).click();
    await expect(page.locator('#ag-view .empty-state-title')).toHaveText('Marcá lo que viste.');
    await expect(page.locator('#ag-view .empty-state-sub')).toHaveText('Con eso se arma tu Diario.');
  }
});
for (const w of [390, 360]) test(`CN4 — en el buscador la sección sale entera (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await page.locator('#hdr-search-icon').click(); await page.locator('#search-input').fill('colombia');
  await expect(page.locator('.search-item-meta', { hasText: 'Documental' }).first()).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll('.search-item[data-title] .search-item-meta')].filter(e => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
});
for (const w of [390, 360]) test(`CN5 — Planear vacío: cada frase en su renglón (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, 'biff2026', BIFF);
  await page.locator('#mnav-planner').click();
  const s = page.locator('.empty-state-sub', { hasText: 'Agregá lo que' }); await expect(s).toBeVisible();
  const r = await s.evaluate(e => { const n = e.firstChild, i = n.textContent.indexOf('Cuando'), y = (a, b) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return g.getClientRects()[0].top; }; return { primera: y(0, 1), antes: y(i - 3, i - 2), cuando: y(i, i + 1), fin: y(n.textContent.length - 1, n.textContent.length) }; });
  expect(r.antes).toBe(r.primera); expect(r.cuando).toBeGreaterThan(r.primera); expect(r.fin).toBe(r.cuando);
});
test('CN6 — festival terminado: lo marcado sin interés previo aparece en Intereses', async ({ page }) => {
  await enterFestival(page, 'olhar2026');
  await page.evaluate(() => { const f = FILMS.find(x => /yellow cake/i.test(x.title)); openPelSheet(f.title); });
  await page.locator('#pel-vista-btn').click(); await page.getByRole('button', { name: 'Sí, ya la vi' }).click();
  await page.evaluate(() => { closePelSheet(); switchMainNav('mnav-seleccion'); showAgView(); });
  await expect(page.locator('#ag-view .saved-title', { hasText: 'Yellow' })).toHaveCount(1);
});
test('CN7 — el corto que ya pasó: manda «Calificar» y no se prioriza; el que falta, «Interés»', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-05T11:00:00-05:00');
  const pieDe = antes => page.evaluate(a => {
    const veces = t => FILMS.filter(f => (f.film_list || []).some(x => x.title === t));
    for (const f of FILMS) if (f.is_cortos && (a ? f.day_order < 3 : f.day_order > 6)) for (const x of f.film_list || []) if (veces(x.title).length === 1 && FILMS.filter(y => y.title === f.title).length === 1) {
      openCortoSheet(x.title, x.country || '', x.duration || '', f.section || '', x.flags || ''); return [...document.querySelectorAll('.pel-sheet-foot .pel-sheet-action-btn')].map(b => (b.id || b.dataset.action) + (b.classList.contains('btn-primary') ? '*' : '')); }
  }, antes);
  expect(await pieDe(true)).toEqual(['closePelAndRate*', 'corto-wl-btn']);
  expect(await pieDe(false)).toEqual(['corto-wl-btn*', 'corto-prio-btn', 'closePelAndRate']);
});
