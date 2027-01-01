// Cinco simplificaciones (30 dic 2026): menos marcas repetidas, misma información.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const D = '2026-10-10T11:00:00-05:00';

test('DC1 · Tope de prioridades: una sola frase, y solo las que siguen vivas', async ({ page }) => {
  await enterFestival(page, 'biff2026', D);
  const r = await page.evaluate(async () => {
    const m = await import('/src/controller/sheets-controller.js'), d = await import('/src/domain/film.js');
    const vivas = [], past = [];
    for (const f of FILMS) { if (!f.day || !f.time || f.info || f.type === 'event') continue;
      const l = FILMS.some(x => x.title === f.title && !d.screeningPassed(x)) ? vivas : past; if (!l.includes(f.title)) l.push(f.title); }
    prioritized.add(past[0]); vivas.slice(0, 4).forEach(t => prioritized.add(t)); m.openPrioLimit(vivas[6]);
    const h = document.getElementById('prio-limit-sheet'), x = s => h.querySelector(s).getBoundingClientRect().left;
    return { n: h.querySelectorAll('.prio-limit-item').length, cuando: [...h.querySelectorAll('.prio-limit-when')].every(e => e.textContent.trim()),
      nueva: h.querySelector('#prio-limit-new-title').textContent, sub: h.querySelector('.prio-limit-sub').textContent, ceja: !!h.querySelector('.ctx-eyebrow'),
      cols: [x('.prio-limit-title'), x('.prio-limit-thumb')] };
  });
  expect(r.n).toBe(4); expect(r.cuando).toBe(true); expect(r.ceja).toBe(false);
  expect(r.nueva.length).toBeGreaterThan(1); expect(r.sub).toBe('Cambiá una para priorizar'); expect(r.cols[0]).toBe(r.cols[1]);
});
test('DC2 · Programa: la estrella sin cápsula, 44 px de toque y alineada con las calificadas', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await page.evaluate(() => { const f = FILMS.find(x => x.film_list && x.film_list.length > 3); filmRatings[f.film_list[1].title] = 4; openPelSheet(f.title); });
  const b = page.locator('.corto-rate-btn').first(); await b.scrollIntoViewIfNeeded();
  const r = await b.evaluate(e => { const c = getComputedStyle(e), q = e.getBoundingClientRect(); return { borde: c.borderTopWidth, w: q.width, h: q.height, fin: e.querySelector('svg').getBoundingClientRect().right, est: document.querySelector('#pel-sheet .corto-rating-stars').getBoundingClientRect().right }; });
  expect(r.borde).toBe('0px'); expect(r.w).toBeGreaterThanOrEqual(44); expect(r.h).toBeGreaterThanOrEqual(44); expect(Math.abs(r.fin - r.est)).toBeLessThanOrEqual(3);
  await b.click(); await expect(page.locator('.rating-sheet.open, .pv-rating-sheet.open').first()).toBeVisible();
});
test('DC3 · Buscador: renglones sin disco ni flecha; «Ver los N» sí dice que se despliega', async ({ page }) => {
  await enterFestival(page, 'miradas2026', '2026-11-05T10:00:00-05:00');
  await page.locator('[data-action=searchOpen]').first().click();
  await expect(page.locator('.search-item').first()).toBeVisible();
  expect(await page.locator('.search-item-arrow').count()).toBe(0);
  expect(await page.locator('.search-item-icon').first().evaluate(e => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await page.locator('#search-input').fill('cine');
  await expect(page.locator('.search-todas .search-item-arrow')).toHaveCount(1);
  expect(await page.locator('.search-item:not(.search-todas) .search-item-arrow').count()).toBe(0);
});
test('DC4 · Calificar: «Vista» se dice una vez', async ({ page }) => {
  await enterFestival(page, 'biff2026', D);
  await page.evaluate(async () => (await import('/src/controller/sheets-controller.js')).openPostViewRating('Papaya'));
  await expect(page.locator('.pv-header .ctx-eyebrow')).toHaveText('Vista');
  expect(await page.locator('.pv-poster-wrap > *').count()).toBe(1);
});
for (const [w, fest, dia] of [[360, 'miradas2026', '2026-11-05'], [390, 'miradas2026', '2026-11-05'], [360, 'aleste2026', '2026-11-20']]) test(`DC5 · Cabecera a ${w} px (${fest}): el festival arranca donde el logo y la fecha, fuera de Programa, va sin punto y cabe`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 780 });
  await enterFestival(page, fest, dia + 'T10:00:00-05:00'); await page.evaluate(() => document.querySelector('#mnav-miplan').click());
  const r = await page.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(); return { pill: q('.hdr-fest-pill').left, logo: q('.topbar .hdr-wordmark').left, fin: q('.hdr-fest-dates').right, f: document.querySelector('.hdr-fest-dates').textContent }; });
  expect(Math.abs(r.pill - r.logo)).toBeLessThanOrEqual(1); expect(r.f).toMatch(/^\d/); expect(r.fin).toBeLessThanOrEqual(w - 16);
});
test('DC6 · Prioridades a 360×640 con títulos largos: cabe, se desplaza y no se corta', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await enterFestival(page, 'biff2026', D);
  const r = await page.evaluate(async () => {
    const m = await import('/src/controller/sheets-controller.js'), d = await import('/src/domain/film.js');
    const v = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !d.screeningPassed(f)).map(f => f.title))].sort((a, b) => b.length - a.length);
    v.slice(0, 6).forEach(t => prioritized.add(t)); m.openPrioLimit(v[6]);
    await new Promise(r => setTimeout(r, 700));
    const h = document.getElementById('prio-limit-sheet'), top = h.getBoundingClientRect().top; h.scrollTop = 1e5;
    return { top, n: h.querySelector('#prio-limit-count').textContent, filas: h.querySelectorAll('.prio-limit-item').length, fin: h.querySelector('.prio-limit-cancel').getBoundingClientRect().bottom, ancho: h.scrollWidth - h.clientWidth };
  });
  expect(r.top).toBeGreaterThanOrEqual(60); expect(r.n).toBe('6'); expect(r.filas).toBe(6); expect(r.fin).toBeLessThanOrEqual(640); expect(r.ancho).toBe(0);
});
