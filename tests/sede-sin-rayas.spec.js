// @ts-check
// sede-sin-rayas.spec.js — la hoja de sede: sin rayas, filas de 48 o más, y ninguna función pegada a otra (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 360, height: 740 } });
for (const [fest, hora] of [['biff2026', '2026-10-09T13:00:00-05:00'], ['ficdeh2026', '2026-08-14T09:00:00-05:00']]) test(`SR1 — ${fest}`, async ({ page }) => {
  await enterFestival(page, fest, hora);
  const r = await page.evaluate(async () => {
    const { openVenueSheet } = await import('/src/controller/sheets-controller.js');
    const n = {}; FILMS.forEach(f => { if (f.venue && f.time) n[f.venue] = (n[f.venue] || 0) + 1; });
    const sedes = Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 6), out = [];
    for (const v of sedes) {
      openVenueSheet(v);
      const l = [...document.querySelectorAll('.venue-fn-row')].map(e => {
        const t = e.querySelector('.venue-fn-title').getBoundingClientRect(), b = e.getBoundingClientRect();
        return { raya: getComputedStyle(e).borderBottomWidth, alto: b.height, arriba: t.top - b.top, abajo: b.bottom - t.bottom };
      });
      out.push(...l);
    }
    return out;
  });
  expect(r.length).toBeGreaterThan(20);
  for (const x of r) {
    expect(x.raya).toBe('0px'); expect(x.alto, 'toque cómodo').toBeGreaterThanOrEqual(48);
    expect(Math.min(x.arriba, x.abajo), 'aire entre funciones').toBeGreaterThanOrEqual(5.5);
  }
});
