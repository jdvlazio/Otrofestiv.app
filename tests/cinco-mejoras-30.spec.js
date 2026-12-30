// Cinco simplificaciones (30 dic 2026): menú de lugares, tira de días, aviso de Q&A, «Programa» y la hoja de «¿Cuándo NO podés ir?».
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ mode: 'parallel' });
const MI = 'miradas2026', T = '2026-11-04T10:00:00-05:00';
const entrar = async (page, f = MI, t = T) => { await enterFestival(page, f, t); await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
  const x = page.getByText(/ver todas las ciudades/i).first(); if (await x.isVisible().catch(() => false)) await x.click(); };
const lugares = page => page.evaluate(() => [...document.querySelectorAll('.lugar-opt')].filter(e => e.offsetParent && !e.matches('.lugar-back')).map(e => ({
  svg: e.querySelectorAll('svg:first-child').length, x: Math.round(e.querySelector('span').getBoundingClientRect().left), n: e.textContent.trim() })));

test('MT1 — menú de lugares: sin pin repetido, todos en la misma columna y filtra', async ({ page }) => {
  await entrar(page);
  await page.getByText('Lugar', { exact: true }).filter({ visible: true }).first().click();
  const r = await lugares(page);
  expect(r.length).toBeGreaterThan(3); expect(r.every(x => x.svg === 0)).toBe(true);
  expect(new Set(r.map(x => x.x)).size).toBe(1);
  await page.locator('.lugar-opt', { hasText: 'Centro Colombo Americano' }).click();
  await expect(page.locator('.plist-item:visible, .poster-card:visible').first()).toBeVisible();
  expect(await page.evaluate(() => activeVenue)).toContain('Colombo');
});

test('MT2 — tira de días: TODO sin raya al lado, y sigue mostrando todo', async ({ page }) => {
  await entrar(page);
  expect(await page.evaluate(() => [...document.getElementById('dtabs').children].every(e => e.matches('.dtab')))).toBe(true);
  await page.locator('.dtab[data-day="all"]').click();
  await expect(page.locator('.dtab[data-day="all"]')).toHaveClass(/on/);
});

const miPlan = page => page.evaluate(() => { const o = ['Programa de Cortos 1', 'Miradas a la distribución'].map(x => FILMS.find(f => f.title.replace(/\u00a0/g, ' ').includes(x) && f.day === '2026-11-04')).filter(Boolean);
  o.forEach(f => watchlist.add(f.title)); state.set('savedAgenda', { scenarioIdx: 0, schedule: o.map(f => ({ ...f, _title: f.title })) }); switchMainNav('mnav-miplan'); showAgView(); });

test('MT3 — el aviso entre funciones va sin rayas y alineado con el título', async ({ page }) => {
  await entrar(page); await miPlan(page);
  const w = page.locator('.mplan-warn-row').first(); await expect(w).toContainText('Q&A');
  const r = await w.evaluate(e => { const c = getComputedStyle(e), g = document.createRange(); g.selectNodeContents(e);
    return { b: c.borderTopWidth + c.borderBottomWidth, dx: g.getBoundingClientRect().left - document.querySelector('.mplan-rtitle').getBoundingClientRect().left }; });
  expect(r.b).toBe('0px0px'); expect(Math.abs(r.dx)).toBeLessThanOrEqual(1);
});

test('MT4 — «Programa» arranca con el título, la flecha va después y abre las obras', async ({ page }) => {
  await entrar(page); await miPlan(page);
  const b = page.locator('[data-action="toggleMplanProg"]').first();
  const pos = () => b.evaluate(e => { const g = document.createRange(); g.selectNodeContents(e.firstChild); const t = g.getBoundingClientRect();
    return { dx: t.left - e.closest('.mplan-row').querySelector('.mplan-rtitle').getBoundingClientRect().left, despues: e.querySelector('svg').getBoundingClientRect().left >= t.right - 4 }; });
  for (const abierto of [false, true]) {
    const p = await pos(); expect(Math.abs(p.dx)).toBeLessThanOrEqual(1); expect(p.despues).toBe(true);
    if (!abierto) { await b.click(); await expect(page.locator('.mplan-prog-list.open .mplan-prog-item').first()).toBeVisible(); }
  }
});

test('MT5 — «¿Cuándo NO podés ir?»: solo lo elegido lleva contorno', async ({ page }) => {
  await entrar(page);
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openAvSheet'; document.body.append(b); b.click(); b.remove(); });
  const r = await page.evaluate(() => [...document.querySelectorAll('.av-day-chip,.av-type-btn')].map(e => ({ on: e.matches('.on'), sin: getComputedStyle(e).borderTopColor === 'rgba(0, 0, 0, 0)' })));
  expect(r.length).toBeGreaterThan(5); expect(r.some(x => x.on)).toBe(true);
  for (const x of r) expect(x.sin).toBe(!x.on);
  // Sin contorno, pero con relleno: siguen siendo botones, no texto suelto.
  expect(await page.locator('.av-type-btn:not(.on)').evaluate(e => getComputedStyle(e).backgroundColor)).toBe('rgb(28, 29, 32)');
});
