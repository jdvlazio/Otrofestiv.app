// Cinco mejoras (28 dic 2026): días libres plegados, datos sin punto colgando,
// «en curso» junto al título, título único en el Plan, cierre dicho una vez.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

const ir = async (p, f, t) => {
  await enterFestival(p, f, t);
  await p.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
};
const plan = (p, sel) => p.evaluate(sel => {
  const o = sel.map(([t, d]) => FILMS.find(f => f.title.replace(/\u00a0/g, ' ').includes(t) && (!d || f.day_order === d)));
  if (o.some(x => !x)) throw new Error('obra no encontrada: ' + JSON.stringify(sel));
  state.set('savedAgenda', { scenarioIdx: 0, schedule: o.map(f => ({ ...f, _title: f.title })) });
  switchMainNav('mnav-miplan'); showAgView();
}, sel);

test('CM1 — dos días sin funciones: la cuadrícula se pliega; con funciones vuelve', async ({ page }) => {
  await ir(page, 'tiff2026', '2026-09-12T10:00:00-04:00');
  await page.evaluate(() => {
    const f = FILMS.find(x => x.day === DAY_KEYS[4] && x.time >= '15:00');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    switchMainNav('mnav-miplan'); showAgView();
  });
  const g = page.locator('.mplan-wk-outer');
  await expect(g).toHaveClass(/mp-plegado/);
  expect(await g.evaluate(e => e.offsetHeight)).toBeLessThanOrEqual(1);
  const sig = page.locator('[data-action="miPlanNav"][data-dir="1"]');
  await sig.click(); await sig.click();
  await expect(g).not.toHaveClass(/mp-plegado/);
  await expect(page.locator('.mplan-col-mobile .mplan-wk-block').first()).toBeVisible();
});

test('CM1b — solo actividades sin hora fija: queda su carril y nada más', async ({ page }) => {
  await ir(page, 'miradas2026', '2026-11-05T09:00:00-05:00');
  await plan(page, [['Muestra de Cine Expandido']]);
  await expect(page.locator('.mplan-col-mobile .mplan-wk-open').first()).toBeVisible();
  expect(await page.locator('.mplan-wk-outer').evaluate(e => e.offsetHeight)).toBeLessThanOrEqual(30);
  // y nada se desplaza al centrarse en la hora de ahora: la franja sigue a la vista
  expect(await page.locator('.mplan-wk-outer').evaluate(e => e.scrollHeight - e.clientHeight)).toBe(0);
});

test('CM2 — al partirse los datos, ningún punto queda al final ni al comienzo de línea', async ({ page }) => {
  await ir(page, 'miradas2026', '2026-11-05T11:00:00-05:00');
  await expect(page.locator('.plist-meta .datos').first()).toBeVisible();
  const r = await page.locator('.plist-meta .datos').evaluateAll(ds => {
    let partidas = 0, malos = 0;
    for (const d of ds) {
      const corte = d.getBoundingClientRect().left + 8, it = [...d.children];
      it.forEach((x, i) => {
        if (!i || x.offsetTop === it[i - 1].offsetTop) return;
        partidas++;
        if (x.querySelector('.datos-p').getBoundingClientRect().right > corte + 0.5) malos++;
      });
      if (!getComputedStyle(d).clipPath.includes('8px')) malos++;
    }
    return { partidas, malos };
  });
  expect(r.partidas).toBeGreaterThan(0);
  expect(r.malos).toBe(0);
});

test('CM3 — el punto de «en curso» va pegado al título', async ({ page }) => {
  await ir(page, 'tiff2026', '2026-09-12T11:05:00-04:00');
  const f = page.locator('.plist-item[data-title*="Heumann"]').first();
  await expect(f.locator('.row-dot')).toBeVisible();
  const gap = await f.evaluate(e => {
    const s = e.querySelector('.plist-title-txt'), d = s.querySelector('.row-dot'), r = document.createRange();
    r.selectNodeContents(s); r.setEndBefore(d);
    return d.getBoundingClientRect().left - r.getBoundingClientRect().right;
  });
  expect(gap).toBeGreaterThanOrEqual(0); expect(gap).toBeLessThan(12);
});

test('CM4 — el título sin hora fija mide y pesa igual que los demás del Plan', async ({ page }) => {
  await ir(page, 'miradas2026', '2026-11-05T09:00:00-05:00');
  await plan(page, [['Muestra de Cine Expandido'], ['Papaya', undefined]]);
  const e = await page.locator('.mplan-row .mplan-rtitle').evaluateAll(x => x.map(n => { const c = getComputedStyle(n); return c.fontSize + c.fontWeight; }));
  expect(e.length).toBeGreaterThan(0);
  await expect(page.locator('.mp-abierta-row .mplan-rtitle')).toHaveCount(1);
  expect(new Set(e).size).toBe(1);
});

test('CM5 — el cierre se dice una vez: en la banda, y en Planear solo en el mensaje', async ({ page }) => {
  await ir(page, 'bogoshorts2026', '2026-12-28T11:00:00-05:00');
  const b = page.locator('#fest-ended-banner');
  await expect(b).toHaveText(/^\s*BOGOSHORTS ha terminado\s*$/);
  await page.evaluate(() => { switchMainNav('mnav-planner'); showAgView(); });
  await expect(b).toBeHidden();
  await expect(page.getByText('BOGOSHORTS ha terminado').filter({ visible: true })).toHaveCount(1);
  await page.evaluate(() => { switchMainNav('mnav-miplan'); showAgView(); });
  await expect(b).toBeVisible();
});
