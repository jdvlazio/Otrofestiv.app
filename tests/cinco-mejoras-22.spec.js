// @ts-check
// Vigésima segunda tanda (29 dic 2026): un solo orden en la ficha, la compra con una sola forma,
// el corto nombra su programa, las horas de un mismo día y la sección en dos columnas.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00', G = 'bogoshorts2026', DG = '2026-12-03T11:00:00-05:00', M = 'midbo2026', DM = '2026-10-30T10:00:00-05:00';
const abrir = (page, re) => page.evaluate(r => openPelSheet(FILMS.find(x => new RegExp(r).test(x.title.replace(/\u00a0/g, ' '))).title), re);
// La regla vale para TODA la programación: si alguien vuelve a mover el año, esto lo frena.
for (const [f, d] of [[B, D], [G, DG], [M, DM], ['tiff2026', '2026-09-12T10:00:00-05:00']]) test(`CX1 — ${f}: el año va siempre arriba, nunca con el director`, async ({ page }) => {
  await enterFestival(page, f, d);
  const r = await page.evaluate(() => {
    const mal = []; let conAnio = 0;
    for (const t of new Set(FILMS.filter(x => x.type !== 'event').map(x => x.title))) {
      openPelSheet(t); const q = s => (document.querySelector('#pel-sheet ' + s)?.textContent || '').trim();
      const a = q('.pel-sheet-flags-dur'), m = q('.pel-sheet-metaline'); if (/(^|· )(19|20)\d\d$/.test(a)) conAnio++;
      if (/·\s*(19|20)\d\d$/.test(m) || /^·|·\s*·|·$/.test(a + '|' + m)) mal.push([t, a, m]);
    }
    return { mal, conAnio };
  });
  expect(r.mal).toEqual([]); expect(r.conAnio).toBeGreaterThan(10);
});
test('CX1b — el corto sigue el mismo orden', async ({ page }) => {
  await enterFestival(page, G, DG);
  await page.evaluate(() => ACTION_REGISTRY && openPelSheet(FILMS.find(f => /Experimental/.test(f.title) && f.film_list?.length > 3).title));
  await page.locator('.pel-sheet-corto-item').first().click();
  await expect(page.locator('#pel-sheet .pel-sheet-title')).toContainText('sigilo');
  await expect(page.locator('#pel-sheet .pel-sheet-flags-dur')).toContainText(/18\s*min · 2026$/);
  await expect(page.locator('#pel-sheet .pel-sheet-metaline').first()).not.toContainText('2026');
});
test('CX2 — comprar va en su fila de avisos, con o sin otros avisos', async ({ page }) => {
  await enterFestival(page, B, D);
  const r = await page.evaluate(() => {
    const mal = []; let n = 0, solas = 0;
    for (const t of new Set(FILMS.map(x => x.title))) {
      openPelSheet(t); const l = [...document.querySelectorAll('#pel-sheet a.pel-sheet-ticket-link')]; if (!l.length) continue; n++;
      if (l.length > 1 || !l[0].closest('.avisos-body .aviso-txt') || document.querySelectorAll('#pel-sheet .avisos-body').length !== 1) mal.push(t);
      if (document.querySelectorAll('#pel-sheet .aviso-pill').length === 1) solas++;
    }
    return { mal, n, solas };
  });
  expect(r.mal).toEqual([]); expect(r.n).toBeGreaterThan(20); expect(r.solas).toBeGreaterThan(0);
});
test('CX3 — el corto nombra su programa y lo abre', async ({ page }) => {
  await enterFestival(page, G, DG);
  await page.evaluate(() => openPelSheet(FILMS.find(f => /Experimental/.test(f.title) && f.film_list?.length > 3).title));
  const prog = await page.locator('#pel-sheet .pel-sheet-title').innerText();
  await page.locator('.pel-sheet-corto-item').first().click();
  const a = page.locator('#pel-sheet [data-action="openProgramaDe"]'); await expect(a).toHaveCount(1);
  await expect(a).toContainText('Experimental'); await a.click();
  await expect(page.locator('#pel-sheet .pel-sheet-title')).toHaveText(prog.replace(/\n/g, ' '));
  await page.evaluate(() => closePelSheet());
  await expect(page.locator('#pel-sheet')).not.toHaveClass(/open/);
});
test('CX4 — dos funciones el mismo día dicen sus horas; en días distintos, no', async ({ page }) => {
  await enterFestival(page, M, DM);
  await page.evaluate(() => { ['Cuba y la noche'].forEach(t => watchlist.add(t)); switchMainNav('mnav-seleccion'); showAgView(); });
  await expect(page.locator('.int-item[data-title="Cuba y la noche"]').locator('.int-item-hora')).toHaveText(['10:00', '17:00']);
});
test('CX5 — el segundo renglón de la sección arranca bajo el texto y nada se corta', async ({ page }) => {
  await enterFestival(page, M, DM);
  await page.evaluate(() => { FILMS.slice(0, 60).forEach(f => watchlist.add(f.title)); switchMainNav('mnav-seleccion'); showAgView(); });
  const r = await page.locator('.int-item-sec').evaluateAll(l => l.map(e => {
    const [, t] = e.querySelectorAll('.sec-fila > span'); if (!t) return null;
    const g = document.createRange(); g.selectNodeContents(t); const x = [...g.getClientRects()].map(c => Math.round(c.left));
    return { n: new Set([...g.getClientRects()].map(c => Math.round(c.top))).size, recto: new Set(x).size === 1, corta: e.scrollWidth > e.clientWidth };
  }).filter(Boolean));
  expect(r.some(x => x.n === 2)).toBe(true); expect(r.every(x => x.recto && !x.corta)).toBe(true);
});
test('CX2b — si se paga solo en algunas funciones, el aviso trae el enlace y dice cuál', async ({ page }) => {
  await enterFestival(page, M, '2026-10-28T10:00:00-05:00');
  await abrir(page, '^Lolita en Honda');
  const a = page.locator('#pel-sheet a.pel-sheet-ticket-link'); await expect(a).toHaveCount(1);
  const fila = page.locator('#pel-sheet .avisos-body .aviso-txt').filter({ has: page.locator('a.pel-sheet-ticket-link') });
  await expect(fila).toHaveCount(1); await expect(fila.locator('.aviso-cual')).toHaveCount(1);
  expect((await fila.innerText()).match(/17:00/g)).toHaveLength(1);
});
test('CX2c — lo que ya pasó no ofrece inscribirse ni comprar', async ({ page }) => {
  await enterFestival(page, G, DG);
  const r = await page.evaluate(() => [...new Set(FILMS.map(f => f.title))].filter(t => FILMS.filter(f => f.title === t).every(f => f.day < '2026-12-03')).map(t => { openPelSheet(t); return document.querySelectorAll('#pel-sheet a.pel-sheet-ticket-link').length; }));
  expect(r.length).toBeGreaterThan(3); expect(r.every(n => n === 0)).toBe(true);
});
test('CX3b — un corto en varios programas dice de qué función es cada uno, sin los que pasaron', async ({ page }) => {
  await enterFestival(page, 'popayan2026', '2026-10-08T10:00:00-05:00');
  await abrir(page, '^Cine Corto al Barrio');
  await page.locator('.pel-sheet-corto-item', { hasText: 'Abuelita caza' }).first().click();
  const a = page.locator('#pel-sheet [data-action="openProgramaDe"]'); await expect(a).toHaveCount(3);
  await expect(page.locator('#pel-sheet .aviso-txt').filter({ has: page.locator('[data-action="openProgramaDe"]') }).locator('.aviso-cual')).toHaveCount(3);
});
