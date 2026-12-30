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
      mordidas: ((c.maskImage || c.webkitMaskImage).match(/radial-gradient/g) || []).length, fondo: c.backgroundImage + c.backgroundColor, base: c.backgroundColor,
      seSale: [...e.children].some(k => k.getBoundingClientRect().bottom > q.bottom + 0.5) };
  }));
  for (const x of r) {
    expect(x.filete, x.t).toBe(0);
    expect(x.mordidas, x.t).toBe(4);
    expect(x.izq, x.t).toBe(x.der);
    expect(x.base, 'macizo: las líneas de la hora no cruzan el texto').toMatch(/^rgb\(/);
    expect(x.seSale, x.t).toBe(false);
  }
  // la sede entra en 108 min, como antes de la boleta (con 1px más de aire se perdía)
  expect(r.find(x => x.t.includes('Animal Materno')).t).toContain('Cine Colombia');
  const de = c => r.find(x => x.cls.includes(c)).fondo;
  const enElegido = r.find(x => x.t.includes('Animal Materno')).fondo, normal = r.find(x => x.t.includes('Papaya')).fondo;
  expect(new Set([de('mp-now'), de('mp-priority'), de('mp-event'), normal]).size).toBe(4);
  expect(enElegido, 'una obra tiene el mismo papel en cualquier día').toBe(normal);
});

test('CB2 — la franja abierta y la marca de retraso también son boleta, y nada queda tapado', async ({ page }) => {
  await enterFestival(page, 'siembrafest2026', '2026-09-13T11:00:00-05:00');
  await page.evaluate(() => {
    const f = FILMS.find(x => x.title === 'Maratón fotográfica SiembraFest');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    switchMainNav('mnav-miplan'); showAgView();
  });
  await expect(page.locator('.mplan-col-mobile .mplan-wk-open').first()).toBeVisible();
  await page.waitForTimeout(900); // el calendario se centra solo en la hora de ahora
  const r = await page.evaluate(() => {
    const o = document.querySelector('.mplan-wk-outer'), q = o.getBoundingClientRect(), e = document.querySelector('.mplan-col-mobile .mplan-wk-open');
    const ult = [...document.querySelectorAll('.mplan-wk-htick')].pop().getBoundingClientRect();
    const m = c => { const d = document.createElement('div'); d.className = c; o.appendChild(d); const s = getComputedStyle(d);
      const n = ((s.maskImage || s.webkitMaskImage).match(/radial-gradient/g) || []).length, b = parseFloat(s.borderLeftWidth); d.remove(); return [n, b]; };
    return { arriba: e.getBoundingClientRect().top - q.top, abajo: q.bottom - ult.bottom, open: m('mplan-wk-open'), ghost: m('mplan-wk-ghost'), tail: m('mplan-wk-tail') };
  });
  expect(r.arriba, 'la franja no queda bajo la cabecera').toBeGreaterThanOrEqual(0);
  expect(r.abajo, 'la última hora entra entera').toBeGreaterThanOrEqual(0);
  for (const k of ['open', 'ghost', 'tail']) expect(r[k], k).toEqual([4, 0]);
});

test('CB3 — la imagen de «Compartir» dibuja boletas, sin filete', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-09T15:40:00-05:00');
  const r = await page.evaluate(async () => {
    const f = FILMS.find(x => x.title === 'Papaya' && x.day === '2026-10-10');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    navigator.canShare = () => true; navigator.share = async () => {};
    let cv; const og = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...a) { cv = this; return og.apply(this, a); };
    const C = await import('/src/controller/share.js'); await C.sharePlan(true);
    HTMLCanvasElement.prototype.toDataURL = og;
    // la boleta de Papaya: tercera columna (sáb 10), bajo la cabecera del día
    const k = cv.width / (48 + 7 * 200 - 10), x = 24 + 2 * 200, y = 72 + 24 + 46 + 8;
    const px = (a, b) => [...cv.getContext('2d').getImageData(Math.round(a * k), Math.round(b * k), 1, 1).data].slice(0, 3).join();
    return { esquina: px(x + 2, y + 2), fondo: px(x - 5, y + 40), borde: px(x + 2, y + 45), centro: px(x + 180, y + 45) };
  });
  expect(r.esquina, 'esquina mordida').toBe(r.fondo);
  expect(r.borde, 'el costado es el mismo relleno: sin filete').toBe(r.centro);
  expect(r.centro).not.toBe(r.fondo);
});
