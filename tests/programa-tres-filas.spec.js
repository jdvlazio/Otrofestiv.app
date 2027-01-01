// Programa en TRES filas: logo+buscar, festival+filtros, días (Juan, 1 ene 2027).
// Los días van en un paso parejo y el de hoy dice «Hoy»; «Hoy/Mañana» ya no son botones.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

const abrir = async (page, w, fest, sim, lang) => {
  await page.setViewportSize({ width: w, height: 844 });
  await enterFestival(page, fest, sim);
  await page.locator('#otrofestiv-splash').waitFor({ state: 'hidden' });
  await page.evaluate(l => { const tap = (a, d) => { const b = document.createElement('button'); b.dataset.action = a; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); };
    tap('citySheetAll', {}); if (l) tap('selectLang', { code: l }); }, lang);
  await page.locator('#city-sheet').waitFor({ state: 'hidden' });
};
const medir = page => page.evaluate(() => {
  const q = s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: (b.top + b.bottom) / 2, der: b.right }; };
  const dias = [...document.querySelectorAll('.dtab')].filter(e => e.dataset.day !== 'all' && e.checkVisibility());
  const x = dias.map(e => e.getBoundingClientRect()).map(b => (b.left + b.right) / 2);
  return { pill: q('.hdr-fest-pill'), sec: q('#seccion-btn'), vista: q('.view-toggle-btn'), lupa: q('#hdr-search-icon'), logo: q('.topbar .hdr-wordmark'), lang: q('.lang-toggle'),
    todo: (() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.dtab[data-day="all"]')); return r.getBoundingClientRect().left; })(),
    dias: q('.dtab.on').y, pasos: x.slice(1).map((v, i) => Math.round((v - x[i]) * 10) / 10),
    caben: dias.every(e => { const s = e.querySelector('.dtab-date'), r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect().width <= e.clientWidth - 4; }),
    dicen: dias.filter(e => /^(hoy|today|hoje)$/i.test(e.querySelector('.dtab-date').textContent)).map(e => FESTIVAL_DATES[e.dataset.day]),
    fechas: document.querySelector('.hdr-fest-dates').checkVisibility(), ancho: document.documentElement.scrollWidth };
});

for (const [w, fest, sim, lang] of [
  [360, 'miradas2026', '2026-11-04T09:00:00-05:00'], [360, 'jardin2026', '2026-09-25T09:00:00-05:00'],
  [360, 'ficdeh2026', '2026-08-16T10:00:00-05:00', 'en'], [390, 'tiff2026', '2026-09-12T09:00:00-04:00'],
  [390, 'aleste2026', '2026-11-19T10:00:00-05:00', 'en'], [430, 'biff2026', '2026-10-09T13:00:00-05:00'],
]) test(`PT1 — ${fest} a ${w}px${lang ? ' en ' + lang : ''}: tres filas, días parejos y «Hoy» solo en hoy`, async ({ page }) => {
  await abrir(page, w, fest, sim, lang);
  const m = await medir(page);
  expect(Math.abs(m.pill.y - m.sec.y), 'festival y filtros en la misma fila').toBeLessThanOrEqual(1);
  expect(Math.abs(m.pill.y - m.vista.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.lupa.y - m.logo.y), 'buscar sube a la fila del logo').toBeLessThanOrEqual(2);
  expect(m.sec.x - m.pill.der, 'la píldora no toca los filtros').toBeGreaterThanOrEqual(8);
  expect(m.dias).toBeGreaterThan(m.sec.y);
  expect(Math.abs(m.todo - 16), '«Todo» arranca donde el logo').toBeLessThanOrEqual(1);
  expect([...new Set(m.pasos)], 'todos los días al mismo paso').toEqual([46]);
  expect(m.caben, 'ningún rótulo desborda su día').toBe(true);
  expect(m.dicen).toEqual([sim.slice(0, 10)]);
  expect(m.fechas, 'las fechas no van en Programa').toBe(false);
  expect(m.ancho).toBe(w);
  await expect(page.locator('#pmode-hoy, #pmode-manana')).toHaveCount(0);
});

test('PT2 — fuera de Programa vuelven las fechas, y buscar no se mueve de sitio', async ({ page }) => {
  await abrir(page, 390, 'miradas2026', '2026-11-04T09:00:00-05:00');
  const lupa = async () => JSON.stringify(await page.locator('#hdr-search-icon').boundingBox());
  const en = await lupa();
  for (const t of ['seleccion', 'planner', 'miplan']) {
    await page.locator('#mnav-' + t).click();
    await expect(page.locator('.hdr-fest-dates')).toBeVisible();
    await expect(page.locator('#programa-mode-bar')).toBeHidden();
    expect(await lupa(), t).toBe(en);
  }
  await page.locator('#mnav-cartelera').click();
  await expect(page.locator('.hdr-fest-dates')).toBeHidden();
  await expect(page.locator('#seccion-btn')).toBeVisible();
});

test('PT3 — con dos filtros puestos la fila sigue cabiendo', async ({ page }) => {
  await abrir(page, 360, 'ficdeh2026', '2026-08-16T10:00:00-05:00');
  await page.locator('#seccion-btn').click();
  await page.locator('#seccion-drop .lugar-opt').nth(1).click();
  await expect(page.locator('#seccion-btn')).toHaveClass(/\bon\b/);
  const m = await medir(page);
  expect(m.sec.x - m.pill.der).toBeGreaterThanOrEqual(8);
  expect(m.vista.der).toBeLessThanOrEqual(360); expect(m.ancho).toBe(360);
});

test('PT4 — pasada la medianoche, el minutero muda «Hoy» al día nuevo', async ({ page }) => {
  await abrir(page, 390, 'biff2026', '2026-10-09T23:50:00-05:00');
  expect((await medir(page)).dicen).toEqual(['2026-10-09']);
  await page.evaluate(() => { _simTime = '2026-10-10T00:05:00-05:00'; window.dispatchEvent(new Event('pageshow')); });
  expect((await medir(page)).dicen).toEqual(['2026-10-10']);
});

test('PT5 — cambiar de idioma no borra «Hoy» ni el nombre de los otros días', async ({ page }) => {
  await abrir(page, 390, 'biff2026', '2026-10-09T13:00:00-05:00', 'en');
  await expect(page.locator('.dtab[data-day="2026-10-09"] .dtab-date')).toHaveText('Today');
  await expect(page.locator('.dtab[data-day="2026-10-10"] .dtab-date')).toHaveText('SAT');
});
