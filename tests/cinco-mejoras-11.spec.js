// @ts-check
// Undécima tanda (28 dic 2026): sede más ancha en la ficha, X siempre a mano,
// sede y sala sin punto colgado, «¿Cuándo NO podés ir?» y títulos completos.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const T = '2026-10-10T11:00:00-05:00';
const ficha = (page, n) => page.evaluate(n => openPelSheet(FILMS.find(f => f.title.replace(/\s/g, ' ') === n).title), n);
const plan = page => page.evaluate(() => {
  const out = [], dia = FILMS.find(f => /llegan lejos/.test(f.title)).day;
  for (const f of FILMS) if (f.time && f.day === dia && !out.some(o => Math.abs(parseInt(o.time) - parseInt(f.time)) < 3)) out.push(f);
  state.set('savedAgenda', { scenarioIdx: 0, schedule: out.map(f => ({ ...f, _title: f.title })) });
  switchMainNav('mnav-miplan'); showAgView();
});

test('CO1 — en la ficha la sede ocupa a lo sumo dos renglones', async ({ page }) => {
  await enterFestival(page, 'biff2026', T);
  await ficha(page, 'Los Nuevos');
  const v = page.locator('#pel-sheet .venue-text');
  await expect(v).toHaveCount(3);
  for (const h of await v.evaluateAll(e => e.map(x => x.getBoundingClientRect().height))) expect(h).toBeLessThan(40);
});

test('CO2 — la X sigue a mano al bajar por la ficha, y cierra', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T11:00:00-05:00');
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.day_order > 3 && f.is_cortos).title));
  await expect(page.locator('#pel-sheet')).toHaveClass(/open/);
  await page.waitForTimeout(700);
  const s = await page.evaluate(() => { const e = document.getElementById('pel-sheet'); e.scrollTo(0, 420); return e.scrollTop; });
  expect(s).toBeGreaterThan(200);
  await page.locator('#pel-sheet .pel-sheet-close').click();
  await expect(page.locator('#pel-sheet')).not.toHaveClass(/open/);
});

test('CO3 — en Mi Plan la sala baja sin dejar un punto al final', async ({ page }) => {
  await enterFestival(page, 'biff2026', T); await plan(page);
  const r = await page.locator('.mplan-rvenue .datos').evaluateAll(e => e.map(d => {
    const izq = d.getBoundingClientRect().left + 8;
    return [...d.querySelectorAll('.datos-p')].map(p => ({ baja: p.parentElement.offsetTop > d.firstElementChild.offsetTop, tapado: p.getBoundingClientRect().right <= izq + 1 }));
  }).flat());
  expect(r.some(x => x.baja)).toBe(true);
  for (const x of r) expect(x.tapado).toBe(x.baja);
});

test('CO4 — en «¿Cuándo NO podés ir?» lo elegido se marca igual en día y en tipo', async ({ page }) => {
  await enterFestival(page, 'biff2026', T);
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'openAvSheet'; document.body.append(b); b.click(); b.remove(); });
  const c = q => page.locator(q).evaluate(e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.borderColor]; });
  await page.locator('#av-type-full').click(); await page.waitForTimeout(400);
  expect(await c('#av-type-full')).toEqual(await c('.av-day-chip.on'));
  expect(await c('#av-type-hours')).not.toEqual(await c('#av-type-full'));
});

test('CO5 — el título largo se lee completo en Mi Plan', async ({ page }) => {
  await enterFestival(page, 'biff2026', T); await plan(page);
  const r = await page.locator('.mplan-rtitle-txt,.ctx-next-title').evaluateAll(e => e.map(x => ({ t: x.textContent, corta: x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 3 })));
  expect(r.filter(x => /llegan lejos/.test(x.t))).toHaveLength(2);
  expect(r.filter(x => x.corta)).toEqual([]);
});
