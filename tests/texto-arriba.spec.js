// 1 ene 2027 (Juan: «definitivamente arriba») — el texto junto a un póster arranca en su borde de arriba, en toda lista; y el cierre del día muestra todas las obras.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const SHEETS = '/src/controller/sheets-controller.js';
// Distancia entre el borde de arriba del póster y el del texto de al lado, en cada fila visible.
const arriba = async (page, fila, poster) => {
  await expect(page.locator(fila).first()).toBeVisible();
  await expect.poll(() => page.evaluate(([f, p]) => {
    const r = [...document.querySelectorAll(f)].filter(e => e.checkVisibility() && e.querySelector(p)).map(e => {
      const P = e.querySelector(p), R = document.createRange(); R.selectNodeContents(P.nextElementSibling);
      return Math.abs(R.getBoundingClientRect().top - P.getBoundingClientRect().top);
    });
    return r.length ? Math.round(Math.max(...r)) : 99;
  }, [fila, poster]), { message: fila }).toBeLessThanOrEqual(3);
};

test('TA1: cortos de un programa — texto arriba y título con la letra de lista', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.film_list?.length > 3).title));
  await arriba(page, '.pel-sheet-corto-item', '.c-film-thumb');
  await expect(page.locator('.pel-sheet-corto-item .mplan-prog-title').first()).toHaveCSS('font-weight', '700');
  await expect(page.locator('.pel-sheet-corto-item .mplan-prog-title').first()).toHaveCSS('font-size', '13px');
});

test('TA2: función en curso, confirmación del Plan y choque de varias — texto arriba', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T15:10:00-05:00');
  await page.evaluate(() => {
    const f = FILMS.find(f => f.day === '2026-10-12' && f.time === '15:00' && f.poster && !f.info);
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] }); switchMainNav('mnav-miplan'); showAgView();
  });
  await arriba(page, '.ctx-next-row', '.ctx-next-poster');
  await page.evaluate(async u => (await import(u)).openPlanConfirm(FILMS.filter(f => f.time && !f.info && f.poster && f.day > '2026-10-12').slice(0, 3).map(f => ({ ...f, _title: f.title }))), SHEETS);
  await arriba(page, '.plan-confirm-film', '.lb-poster');
  await page.evaluate(async u => {
    const m = await import(u); m.closePlanConfirm();
    const Z = [...new Map(FILMS.filter(f => f.time && !f.info && f.poster && f.day === '2026-10-13').map(f => [f.title, f])).values()];
    m.openConflictSheet(Z[0].title, Z[0], [{ ...Z[1], _title: Z[1].title }, { ...Z[2], _title: Z[2].title }]);
  }, SHEETS);
  await arriba(page, '.conflict-card', '.conflict-poster');
});

test('TA3: cierre del día — todas las obras en la tira, sin botón', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T23:10:00-05:00');
  const n = await page.evaluate(() => {
    const s = []; for (const f of FILMS.filter(f => f.time && !f.info && f.poster && f.day === '2026-10-12').sort((a, b) => a.time < b.time ? -1 : 1)) if (!s.some(x => x.title === f.title) && s.length < 5) s.push({ ...f, _title: f.title });
    state.set('savedAgenda', { scenarioIdx: 0, schedule: s }); s.forEach(f => watched.add(f.title)); switchMainNav('mnav-miplan'); showAgView(); return s.length;
  });
  expect(n).toBe(5);
  await expect(page.locator('.ctx-header .prio-chip-wrap')).toHaveCount(n);
  expect(await page.locator('.ctx-header .prio-chip-wrap').evaluateAll(e => e.every(x => x.offsetWidth > 0))).toBe(true);
  await expect(page.locator('.ctx-header .hscroll-strip ~ *')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('TA4: choque — una sola salida que conserva el Plan; con varias, póster de lista; «Plan listo» sin rayas', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T14:00:00-05:00');
  const abre = n => page.evaluate(async ([u, n]) => {
    const m = await import(u), Z = [...new Map(FILMS.filter(f => f.time && !f.info && f.poster && f.day === '2026-10-13').map(f => [f.title, f])).values()];
    const e = Z.slice(1, 1 + n).map(f => ({ ...f, _title: f.title }));
    state.set('savedAgenda', { scenarioIdx: 0, schedule: e }); m.openConflictSheet(Z[0].title, Z[0], e);
  }, [SHEETS, n]);
  const ancho = () => page.locator('.conflict-poster').first().evaluate(e => Math.round(e.getBoundingClientRect().width));
  await abre(1);
  await expect(page.locator('#conflict-sheet.open')).toBeVisible();
  await expect(page.locator('#conflict-sheet').getByText('Cancelar')).toHaveCount(0);
  expect(await ancho()).toBeGreaterThan(150);
  await page.locator('#cs-keep-btn').click();
  await expect(page.locator('#conflict-sheet.open')).toHaveCount(0);
  expect(await page.evaluate(() => savedAgenda.schedule.length)).toBe(1);
  await abre(2);
  expect(await ancho()).toBe(66);
  await page.locator('#cs-keep-btn').click();
  expect(await page.evaluate(() => savedAgenda.schedule.length)).toBe(2);
  await page.evaluate(async u => (await import(u)).openPlanConfirm(FILMS.filter(f => f.time && !f.info && f.poster && f.day > '2026-10-12').slice(0, 3).map(f => ({ ...f, _title: f.title }))), SHEETS);
  await expect(page.locator('.plan-confirm-film').first()).toHaveCSS('border-bottom-width', '0px');
});
