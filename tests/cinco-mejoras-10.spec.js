// Cinco mejoras (28 dic 2026, segunda tanda): año en la línea de la duración, franja
// de Mi Plan estable, «Ver Mi Plan» en Planear, Diario sin hueco, Sugerencias a lo ancho.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const ir = async (p, f, t) => {
  await enterFestival(p, f, t);
  await p.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
};
const plan = (p, titulos, tab) => p.evaluate(([titulos, tab]) => {
  const o = titulos.map(t => FILMS.find(f => f.title.replace(/\u00a0/g, ' ').includes(t)));
  if (o.some(x => !x)) throw new Error('obra no encontrada: ' + titulos);
  o.forEach(f => watchlist.add(f.title));
  state.set('savedAgenda', { scenarioIdx: 0, schedule: o.map(f => ({ ...f, _title: f.title })) });
  switchMainNav(tab); showAgView();
}, [titulos, tab]);
const alto = l => l.evaluate(e => e.getBoundingClientRect().height);

test('CD1 — ficha de un programa: el año cierra la línea de la duración', async ({ page }) => {
  await ir(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.is_cortos && /Nacional.Experimental/.test(f.title)).title));
  await expect(page.locator('#pel-sheet.open .pel-sheet-flags-dur')).toHaveText(/97\s*min · 2026$/);
  await expect(page.locator('#pel-sheet.open .pel-sheet-metaline')).toHaveCount(0);
});

test('CD2 — la franja de Mi Plan mide igual con y sin «sin boleta», y el toque sigue de 44', async ({ page }) => {
  await ir(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await plan(page, ['Competencia Nacional Documental'], 'mnav-miplan');
  const b = page.locator('.boleta-falta');
  await expect(b).toBeVisible();
  const h = page.locator('.sec-hdr', { has: b });
  const con = await alto(h);
  expect(await alto(b)).toBeGreaterThanOrEqual(44);
  await b.evaluate(e => e.remove());
  expect(Math.abs(con - await alto(page.locator('.saved-agenda .sec-hdr').first()))).toBeLessThanOrEqual(0.5);
});

test('CD3 — Planear con todo en el Plan: «Ver Mi Plan» es el principal y lleva allá', async ({ page }) => {
  await ir(page, 'miradas2026', '2026-11-05T09:00:00-05:00');
  await plan(page, ['Papaya'], 'mnav-planner');
  const ver = page.locator('.av-calc-wrap .empty-state-cta'), calc = page.locator('.av-calc-btn');
  await expect(ver).toHaveText('Ver Mi Plan');
  await expect(calc).toHaveClass(/recalc/);
  expect(await alto(ver)).toBe(await alto(calc));
  // con algo pendiente, vuelve a mandar «Ver opciones»
  await page.evaluate(() => {
    const f = FILMS.find(x => x.time && !x.info && x.day_order >= 4 && !watchlist.has(x.title));
    watchlist.add(f.title); showAgView();
  });
  await expect(ver).toHaveCount(0);
  await expect(calc).not.toHaveClass(/recalc/);
  await plan(page, ['Papaya'], 'mnav-miplan');
  await page.evaluate(() => { const p = FILMS.find(f => f.title.includes('Papaya')).title; [...watchlist].forEach(t => t !== p && watchlist.delete(t)); switchMainNav('mnav-planner'); showAgView(); });
  await ver.click();
  await expect(page.locator('#mnav-miplan')).toHaveClass(/\bon\b/);
});

test('CD4 — Diario: solo la fila sin nada que calificar pierde el alto de control', async ({ page }) => {
  await ir(page, 'bogoshorts2026', '2026-12-28T11:00:00-05:00');
  await page.evaluate(() => {
    const ev = FILMS.filter((f, i, a) => f.type === 'event' && !f.info && f.time && a.findIndex(x => x.title === f.title) === i).slice(0, 4);
    const pr = FILMS.find(f => f.is_cortos && f.film_list?.length >= 4);
    [...ev, pr].forEach(f => watched.add(f.title));
    switchMainNav('mnav-miplan'); showAgView();
  });
  await expect(page.locator('.dw-card').first()).toBeAttached();
  const filas = await page.locator('.dw-card').evaluateAll(cs => {
    const out = [];
    for (let i = 0; i < cs.length; i += 4) { const g = cs.slice(i, i + 4);
      out.push([g.some(c => c.querySelector('.dw-ctrl,.dw-stars')), g.every(c => c.querySelector('.dw-row')), g.some(c => c.querySelector('.dw-row'))]); }
    return out;
  });
  expect(filas.some(f => !f[0])).toBe(true);
  expect(filas.some(f => f[0])).toBe(true);
  for (const [control, todas, alguna] of filas) { expect(todas).toBe(control); expect(alguna).toBe(control); }
});

test('CD5 — Sugerencias: ningún título cortado, y «Agendar» no lo pisa', async ({ page }) => {
  await ir(page, 'bogoshorts2026', '2026-12-03T09:00:00-05:00');
  await plan(page, ['Inauguraci'], 'mnav-miplan');
  await expect(page.locator('.suggestion-item').first()).toBeVisible();
  const r = await page.locator('.suggestion-item').evaluateAll(xs => xs.map(x => {
    const t = x.querySelector('.suggestion-title'), b = x.querySelector('.suggestion-add').getBoundingClientRect();
    return { corta: t.scrollHeight > t.clientHeight + 1, pisa: b.bottom > t.getBoundingClientRect().top, fuera: b.right > innerWidth };
  }));
  expect(r.length).toBeGreaterThan(5);
  expect(r.filter(x => x.corta || x.pisa || x.fuera)).toEqual([]);
});
