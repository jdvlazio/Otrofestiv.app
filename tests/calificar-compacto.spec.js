// @ts-check
// [calificar-compacto] Calificar (1 ene 2027): estrellas y pista van junto al póster, alineadas con el título, y nada se pisa ni desborda.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
for (const [W, H] of [[360, 740], [390, 844], [430, 932]]) {
  test(`CK — a ${W}: las estrellas al lado del póster, con título corto y largo`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await enterFestival(page, 'miradas2026', '2026-11-08T09:00:00-05:00');
    const T = await page.evaluate(() => {
      const Z = FILMS.filter(f => f.time && !f.info && !f.event_kind && !f.film_list && !f.is_cortos).sort((a, b) => a.title.length - b.title.length);
      return [Z[0].title, Z[Z.length - 1].title];
    });
    for (const t of T) {
      await page.evaluate(async t => {
        const m = await import('/src/controller/sheets-controller.js'); const b = FILMS.find(f => f.title === t);
        m.openPostViewRating(b.title, b.day, b.time, b.venue, '119 min');
      }, t);
      await expect(page.locator('#pv-rating-sheet.open')).toBeVisible();
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const c = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        return { poster: c('#pv-poster'), titulo: c('#pv-film-title'), datos: c('#pv-context'), fila: c('#pv-stars-row'), svg: c('#pv-stars-row svg'), pista: c('#pv-hint'), guardar: c('#pv-btn-save'), ancho: innerWidth, hoja: document.querySelector('#pv-rating-sheet').offsetHeight };
      });
      expect(r.svg.l, 'a la derecha del póster').toBeGreaterThan(r.poster.r);
      expect(Math.abs(r.svg.l + 2 - r.titulo.l), 'alineadas con el título').toBeLessThanOrEqual(4);
      expect(r.fila.t, 'aire bajo los datos').toBeGreaterThanOrEqual(r.datos.b + 7);
      expect(r.pista.t, 'la pista bajo las estrellas').toBeGreaterThanOrEqual(r.fila.b - 1);
      expect(r.guardar.t, 'los botones no pisan la pista').toBeGreaterThanOrEqual(Math.max(r.pista.b, r.poster.b) + 12);
      expect(r.fila.r, 'no desborda').toBeLessThanOrEqual(r.ancho - 16);
      expect(r.hoja, 'hoja compacta').toBeLessThan(360);
    }
    await expect(page.getByRole('slider', { name: '¿La calificás?' })).toHaveCount(1);
  });
}
