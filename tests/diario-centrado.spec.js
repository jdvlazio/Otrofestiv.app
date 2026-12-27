// Diario (Juan, 27 dic 2026): estrellas ganadas, centradas y dentro del póster;
// y los cortos de un programa abren y se sacan por la ficha de su programa.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

for (const ancho of [360, 390, 440]) test(`DC1 — ${ancho}px: las estrellas van centradas, sin salirse, y la media cuenta`, async ({ page }) => {
  await page.setViewportSize({ width: ancho, height: 844 });
  await enterFestival(page, 'midbo2026', '2026-11-03T23:30:00-05:00');
  const r = await page.evaluate(async () => {
    const ts = [...new Set(FILMS.filter(f => !f.is_cortos && f.type !== 'event').map(f => f.title))].slice(0, 5);
    const notas = [5, 4, 3.5, 1, 4.5];
    state.set('watched', new Set(ts)); state.set('filmRatings', Object.fromEntries(ts.map((x, i) => [x, notas[i]])));
    ACTION_REGISTRY.openDiary(); await new Promise(r => setTimeout(r, 900));
    return [...document.querySelectorAll('#diary-body .dw-card')].map(c => {
      const p = c.querySelector('.dw-poster').getBoundingClientRect(), s = [...c.querySelectorAll('.dw-star')].map(x => x.getBoundingClientRect());
      const a = s[0].left, z = s[s.length - 1].right;
      return { n: s.length, dentro: a >= p.left && z <= p.right, desvio: Math.abs((a + z) / 2 - (p.left + p.right) / 2), medias: c.querySelectorAll('.dw-media').length };
    });
  });
  expect(r.map(x => x.n)).toEqual([5, 4, 4, 1, 5]);
  expect(r.map(x => x.medias)).toEqual([0, 0, 1, 0, 1]);
  expect(r.every(x => x.dentro), 'ninguna se sale del póster').toBe(true);
  expect(Math.max(...r.map(x => x.desvio)), 'centradas').toBeLessThanOrEqual(1);
});

test('DC2 — un corto abre la ficha de su programa, y «Vista» lo saca con Deshacer', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-11-03T23:30:00-05:00');
  const prog = await page.evaluate(() => {
    const f = FILMS.find(f => f.is_cortos && f.film_list && f.film_list.length > 1 && f.day <= '2026-11-02');
    state.set('savedAgenda', { schedule: [{ ...f, _title: f.title }] });
    ACTION_REGISTRY.openDiary(); return { t: f.title, n: f.film_list.length };
  });
  const cards = page.locator('#diary-body .dw-card');
  await expect(cards).toHaveCount(prog.n);
  await page.waitForTimeout(600);
  await cards.first().locator('.dw-poster').click();
  await expect(page.locator('#pel-sheet.open'), 'el póster abre una ficha').toBeVisible();
  await page.waitForTimeout(500);
  await page.locator('#pel-sheet [data-action="toggleWatchedAndClose"]').click();
  await expect(page.locator('#diary-body .dw-off'), 'los cortos quedan apagados').toHaveCount(prog.n);
  await page.waitForTimeout(500);
  await cards.last().locator('[data-action="diaryToggleVista"]').click();
  await expect(page.locator('#diary-body .dw-off'), 'el ojo tachado los devuelve').toHaveCount(0);
});
