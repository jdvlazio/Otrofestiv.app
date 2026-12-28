// Cinco detalles (28 dic 2026): la línea de «ahora», la hora con cero, el buscador
// vacío, «Lo que viste» legible y «en tu Plan» como boleta en ficha y Programa.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const planear = (page, title, day) => page.evaluate(([title, day]) => {
  const f = FILMS.find(x => x.title === title && x.day === day);
  state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
}, [title, day]);

test('CD1 — la línea de «ahora» pasa por detrás de la boleta en curso', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T15:00:00-05:00');
  await planear(page, 'Como Todo Mortal', '2026-10-09');
  await page.evaluate(() => { switchMainNav('mnav-miplan'); showAgView(); });
  await expect(page.locator('.mplan-col-mobile .mplan-wk-block.mp-now').first()).toBeVisible();
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const l = document.querySelector('.mplan-col-mobile .mplan-wk-nowline'), b = document.querySelector('.mplan-col-mobile .mplan-wk-block.mp-now');
    const q = l.getBoundingClientRect(), k = b.getBoundingClientRect();
    l.style.pointerEvents = 'auto';
    const pila = document.elementsFromPoint(k.x + k.width / 2, q.y + 1);
    return { cruza: q.y > k.top && q.y < k.bottom, orden: pila.findIndex(e => b.contains(e)) < pila.indexOf(l), macizo: getComputedStyle(b).backgroundColor, asoma: q.left < k.left && q.right > k.right };
  });
  expect(r).toEqual({ cruza: true, orden: true, macizo: 'rgb(11, 10, 8)', asoma: true });
});

test('CD2 — la hora de una actividad abierta lleva cero', async ({ page }) => {
  await enterFestival(page, 'siembrafest2026', '2026-09-13T07:00:00-05:00');
  await page.evaluate(() => openPelSheet('Maratón fotográfica SiembraFest'));
  await expect(page.locator('.pel-sheet-abierta')).toHaveText('Abre a las 08:00');
  await expect(page.locator('#pel-sheet .pelicula-time').first()).toHaveText('08:00 a 18:00');
});

for (const [id, hora] of [['biff2026', '2026-10-09T15:00:00-05:00'], ['tiff2026', '2026-09-12T08:00:00-04:00'], ['bogoshorts2026', '2027-01-05T08:00:00-05:00']])
  test(`CD3 — el buscador vacío da ejemplos que sí encuentran (${id})`, async ({ page }) => {
    await enterFestival(page, id, hora);
    await page.locator('[data-action="searchOpen"]').first().click();
    const filas = page.locator('#search-results [data-action="searchUsar"]');
    await expect(filas.first()).toBeVisible();
    const n = await filas.count();
    expect(n).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < n; i++) {
      const texto = await filas.nth(i).getAttribute('data-texto'), meta = await filas.nth(i).locator('.search-item-meta').textContent();
      await filas.nth(i).click();
      await expect(page.locator('#search-results .search-empty'), texto).toHaveCount(0);
      await expect(page.locator('#search-results .search-parecido'), texto).toHaveCount(0);
      // la cuenta del ejemplo es la que da el buscador
      const total = await page.evaluate(() => ({ t: document.querySelector('#search-results').textContent, n: document.querySelectorAll('#search-results [data-action^="searchOpen"]').length }));
      expect(total.t.includes(meta) || total.t.includes(meta.match(/\d+/)[0]) || total.n === +meta.match(/\d+/)[0], `${texto}: ${meta}`).toBe(true);
      await page.locator('#search-input').fill('');
      await expect(filas).toHaveCount(n);
    }
  });

test('CD4 — «Lo que viste» se lee entero; lo que no viste sigue atenuado', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-11-20T15:00:00-05:00');
  await page.evaluate(() => { watchlist.add('Papaya'); watched.add('Papaya'); watchlist.add('El Rapto'); switchMainNav('mnav-seleccion'); showAgView(); });
  await expect(page.locator('.saved-item.done')).toHaveCSS('opacity', '1');
  await expect(page.locator('.saved-item:not(.done)')).toHaveCSS('opacity', '0.65');
});

test('CD5 — «en tu Plan» es una boleta en la ficha y en Programa, sin barra lateral', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T09:00:00-05:00');
  await planear(page, 'Papaya', '2026-10-10');
  const boleta = sel => page.evaluate(sel => {
    const e = document.querySelector(sel), s = getComputedStyle(e, '::before');
    return { mordidas: ((s.maskImage || s.webkitMaskImage).match(/radial-gradient/g) || []).length, ancha: parseFloat(s.width) >= e.getBoundingClientRect().width - 14, detras: s.zIndex };
  }, sel);
  await page.evaluate(() => openPelSheet('Papaya'));
  await expect(page.locator('.pel-sheet-screening.in-plan')).toHaveCount(1);
  expect(await boleta('.pel-sheet-screening.in-plan')).toEqual({ mordidas: 4, ancha: true, detras: '-1' });
  const x = await page.locator('#pel-sheet .pelicula-day').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().x)));
  expect(new Set(x).size, 'el día arranca en la misma línea en todas las filas').toBe(1);
  await page.evaluate(() => { const d = document.createElement('div'); d.className = 'plist-item in-plan'; d.id = 'zz'; document.body.appendChild(d); });
  expect(await boleta('#zz')).toEqual({ mordidas: 4, ancha: true, detras: '-1' });
});
