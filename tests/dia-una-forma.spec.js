// @ts-check
// dia-una-forma.spec.js — el día se escribe igual en la lista de Mi Plan y en Sugerencias, y las prioridades van sin rayas (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

test('DU1 — Mi Plan y Sugerencias: mismo rótulo, al filo de su póster y sin número', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
  await page.evaluate(() => {
    const Z = [...new Map(FILMS.filter(f => f.time && !f.info && f.day === '2026-10-12').map(f => [f.title, f])).values()];
    Z.slice(0, 14).forEach(f => watchlist.add(f.title));
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...Z[0], _title: Z[0].title }] });
    switchMainNav('mnav-miplan'); showAgView();
  });
  await expect(page.locator('.suggestion-day-lbl').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const mira = (s, pos) => { const e = document.querySelector(s), c = getComputedStyle(e); return { letra: [c.fontSize, c.fontWeight, c.color].join(), corre: Math.round(e.getBoundingClientRect().left - document.querySelector(pos).getBoundingClientRect().left) }; };
    return { plan: mira('.mplan-day-name', '.mplan-list .lb-poster'), sug: mira('.suggestion-day-lbl', '.suggestion-wrap .lb-poster'), texto: document.querySelector('.mplan-list-hdr').textContent };
  });
  expect(r.plan.letra).toBe(r.sug.letra);
  expect(r.plan.corre).toBe(0); expect(r.sug.corre).toBe(0);
  expect(r.texto).toMatch(/^Lunes 12$/);
});

test('DU2 — «Ya tenés N prioridades» va sin rayas y con el texto arriba', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
  const r = await page.evaluate(async () => {
    const m = await import('/src/controller/sheets-controller.js');
    const Z = [...new Set(FILMS.filter(f => f.time && !f.info && f.day >= '2026-10-12').map(f => f.title))];
    Z.slice(0, 4).forEach(t => prioritized.add(t)); m.openPrioLimit(Z[5]);
    const h = document.getElementById('prio-limit-sheet');
    return { rayas: [...h.querySelectorAll('.prio-limit-hdr,.prio-limit-item')].filter(e => parseFloat(getComputedStyle(e).borderBottomWidth) > 0).length,
      arriba: [...h.querySelectorAll('.prio-limit-item')].map(e => Math.round(e.querySelector('.prio-limit-info').getBoundingClientRect().top - e.querySelector('.prio-limit-thumb').getBoundingClientRect().top)) };
  });
  expect(r.rayas).toBe(0); expect(r.arriba).toEqual([0, 0, 0, 0]);
});
