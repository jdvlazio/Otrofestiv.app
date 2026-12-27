// Cinco correcciones aprobadas por Juan el 27 dic 2026 (tercera tanda).
const { test, expect } = require('@playwright/test'); const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const sale = page => page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
const plan = (page, l) => page.evaluate(l => state.set('savedAgenda', { scenarioIdx: 0, schedule: l.map(([t, d]) => {
  const f = FILMS.find(f => f.title.startsWith(t) && FESTIVAL_DATES[f.day] === d); if (!f) throw Error('no está ' + t);
  return Object.assign({}, f, { _title: f.title }); }) }), l);

test('CT1 — Planear no vuelve a proponer lo que tu Plan ya cumplió', async ({ page }) => {
  await enterFestival(page, 'ficma2026', '2026-09-19T21:00:00-05:00'); await sale(page);
  await plan(page, [['Semillas', '2026-09-19']]);
  await page.evaluate(() => { watchlist.add('Semillas'); FILMS.filter(f => FESTIVAL_DATES[f.day] === '2026-09-20' && f.time && !f.info && f.title !== 'Semillas').slice(0, 3).forEach(f => watchlist.add(f.title)); });
  await page.locator('#mnav-planner').click(); await page.locator('.av-calc-btn').first().click();
  await expect(page.locator('.ag-save-btn').first()).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#ag-view')).not.toContainText('Semillas');
});

test('CT2 — Intereses pasa a «Ya vistas» lo que terminó en tu Plan', async ({ page }) => {
  await enterFestival(page, 'ficma2026', '2026-09-21T21:00:00-05:00'); await sale(page);
  const t = await page.evaluate(() => FILMS.find(f => /^el juego de la vida/i.test(f.title)).title);
  await page.evaluate(t => watchlist.add(t), t); await plan(page, [[t, '2026-09-21']]);
  await page.locator('#mnav-seleccion').click();
  await expect(page.locator('#ag-view')).toContainText('Ya vistas');
  await expect(page.locator('#ag-view')).toContainText(t);
  await expect(page.locator('#ag-view .pelicula-day')).toHaveCount(0);
});

test('CT3 — pasada la medianoche, la función de anoche sigue en curso y luego cede', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-17T00:30:00-04:00'); await sale(page);
  await plan(page, [['Anchors Aweigh', '2026-09-16'], ['A Girl Unknown', '2026-09-17']]);
  await page.locator('#mnav-miplan').click();
  await expect(page.locator('.ctx-resta').first()).toContainText('40 min');
  await expect(page.locator('#mplan-detail')).toContainText('Anchors Aweigh');
  const fase = await page.evaluate(() => { _simTime = '2026-09-17T03:00:00-04:00'; return _getFestivalPhase().next._title; });
  expect(fase).toContain('A Girl Unknown');
});

for (const cabe of [false, true]) test(`CT4 — «Horario liberado» ${cabe ? 'sale si algo cabe' : 'calla si nada cabe'}`, async ({ page }) => {
  await enterFestival(page, 'ficcali2026', '2026-10-16T09:00:00-05:00'); await sale(page);
  const otra = await page.evaluate(cabe => {
    const x = FILMS.find(f => f.title === 'Boca Vieja');
    const o = cabe ? FILMS.find(f => f.day !== x.day && f.time && !f.info && f.title !== x.title && !f.invite).title : 'Competencia corto nacional – Prog. 2';
    watchlist.add(x.title); watchlist.add(o);
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [Object.assign({}, x, { _title: x.title })] });
    state.update('availability', a => ({ ...a, [x.day]: { ...(a[x.day] || {}), blocks: [{ from: '08:00', to: '08:30' }] } })); return o;
  }, cabe);
  expect(otra).toBeTruthy();
  await page.locator('#mnav-planner').click(); await page.locator('.av-block-rm').first().click();
  const aviso = page.getByText('Horario liberado: podrían caber más obras');
  if (cabe) await expect(aviso).toBeVisible(); else { await page.waitForTimeout(900); await expect(aviso).toHaveCount(0); }
});

test('CT5 — el calendario empieza a la hora de tu primera función', async ({ page }) => {
  await enterFestival(page, 'siembrafest2026', '2026-09-15T21:30:00-05:00');
  await page.locator('[data-action=citySheetAll]').click();
  await page.evaluate(() => { const b = FILMS.filter(f => f.time && !f.info).sort((a, b) => a.time < b.time ? -1 : 1)[0];
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [Object.assign({}, b, { _title: b.title })] }); });
  await page.locator('#mnav-miplan').click();
  await expect(page.locator('.mplan-wk-outer')).toContainText('7:00');
});
