// La boleta del calendario de Mi Plan (Juan, 27 dic 2026): cajita tenue, sin
// filete lateral, con las esquinas mordidas; el estado lo dice el relleno.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

test('CB — sin filete, con esquinas de boleta, y cada estado con su relleno', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T15:40:00-05:00');
  await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    const T = [['2026-10-09', 'Como Todo Mortal', '14:30'], ['2026-10-09', 'Siempre Soy Tu Animal Materno', '16:30'],
      ['2026-10-10', 'Papaya', '13:30'], ['2026-10-10', 'El Rapto', '18:00']];
    const out = T.map(([d, n, h]) => FILMS.find(f => f.day === d && f.title === n && f.time === h));
    out.push(FILMS.find(f => f.type === 'event' && f.day === '2026-10-10' && f.time === '11:00'));
    out.forEach(f => watchlist.add(f.title)); prioritized.add('El Rapto');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: out.map(f => ({ ...f, _title: f.title })) });
    switchMainNav('mnav-miplan'); showAgView();
  });
  const b = page.locator('.mplan-col-mobile .mplan-wk-block');
  await expect(b).toHaveCount(5);
  const r = await b.evaluateAll(bs => bs.map(e => {
    const c = getComputedStyle(e), q = e.getBoundingClientRect();
    return { t: e.textContent, cls: e.className, filete: parseFloat(c.borderLeftWidth), izq: c.paddingLeft, der: c.paddingRight,
      mordidas: ((c.maskImage || c.webkitMaskImage).match(/radial-gradient/g) || []).length, fondo: c.backgroundImage, base: c.backgroundColor,
      seSale: [...e.children].some(k => k.getBoundingClientRect().bottom > q.bottom + 0.5) };
  }));
  for (const x of r) {
    expect(x.filete, x.t).toBe(0);
    expect(x.mordidas, x.t).toBe(4);
    expect(x.izq, x.t).toBe(x.der);
    expect(x.base, 'macizo: las líneas de la hora no cruzan el texto').toBe('rgb(11, 10, 8)');
    expect(x.seSale, x.t).toBe(false);
  }
  // la sede entra en 108 min, como antes de la boleta (con 1px más de aire se perdía)
  expect(r.find(x => x.t.includes('Animal Materno')).t).toContain('Cine Colombia');
  const de = c => r.find(x => x.cls.includes(c)).fondo;
  const enElegido = r.find(x => x.t.includes('Animal Materno')).fondo, normal = r.find(x => x.t.includes('Papaya')).fondo;
  expect(new Set([de('mp-now'), de('mp-priority'), de('mp-event'), enElegido, normal]).size).toBe(5);
});
