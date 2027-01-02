// @ts-check
// [poster-dos] El póster mide lo mismo en todas las listas, y lo mismo en ficha y calificar; crece con el ancho y nada desborda.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
for (const [W, H, xs, lg] of [[360, 740, 61, 96], [390, 844, 66, 98], [430, 932, 72, 108], [820, 1180, 72, 112]]) {
  test(`PD — a ${W}: listas ${xs}, ficha y calificar ${lg}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
    const medir = sel => page.evaluate(s => {
      const e = [...document.querySelectorAll(s)].filter(x => x.checkVisibility() && x.offsetWidth);
      return { n: e.length, m: [...new Set(e.map(x => x.offsetWidth + 'x' + x.offsetHeight))], desborda: document.documentElement.scrollWidth > innerWidth };
    }, sel);
    const mira = async (que, sel, w) => {
      await expect.poll(async () => (await medir(sel)).n, { message: que }).toBeGreaterThan(0);
      const r = await medir(sel);
      expect(r.desborda, que).toBe(false);
      for (const m of r.m) { const [a, b] = m.split('x').map(Number); expect(Math.abs(a - w), `${que}: ${m}`).toBeLessThanOrEqual(1); expect(Math.abs(b - w * 1.5), `${que}: ${m}`).toBeLessThanOrEqual(2); }
    };
    await page.evaluate(() => [...document.querySelectorAll('.dtab')].find(e => /12/.test(e.textContent))?.click());
    await mira('Programa', '.plist-poster,.plist-poster-stack', xs);
    const T = await page.evaluate(() => {
      const Z = FILMS.filter(f => f.time && !f.info), b = Z.find(f => f.title.includes('Everytime') && f.day.endsWith('-12'));
      [...new Set(Z.map(f => f.title))].slice(0, 8).forEach(t => watchlist.add(t)); watchlist.add(b.title);
      state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...b, _title: b.title }] });
      switchMainNav('mnav-seleccion'); showAgView();
      const una = Z.find(f => !f.film_list && f.poster && Z.filter(x => x.title === f.title).length === 1);
      const prog = Z.find(f => f.film_list?.length > 1);
      return { tres: b.title, una: una.title, prog: prog && prog.title };
    });
    await mira('Intereses', '.int-item-poster', xs);
    await page.evaluate(() => { switchMainNav('mnav-miplan'); showAgView(); });
    await mira('Mi Plan', '#ag-view .lb-poster', xs);
    const FICHA = '.pel-sheet-poster,.pel-sheet-poster-ph,.pel-sheet-poster-stage,.psp-escalera,.psp-editorial';
    for (const k of ['una', 'tres', 'prog']) {
      if (!T[k]) continue;
      await page.evaluate(t => openPelSheet(t), T[k]);
      await mira(`ficha ${k}`, FICHA, lg);
    }
    await page.evaluate(async t => { const m = await import('/src/controller/sheets-controller.js'); const b = FILMS.find(f => f.title === t); m.openPostViewRating(b.title, b.day, b.time, b.venue, '119 min'); }, T.tres);
    await mira('calificar', '.pv-poster-img', lg);
    await page.evaluate(async () => { (await import('/src/view/sheets.js')).closePVRating(); searchOpen(); });
    await page.locator('#search-input').fill('la');
    await mira('buscador', '.search-item-poster', xs);
    await page.evaluate(async () => { const m = await import('/src/controller/sheets-controller.js'); const Z = [...new Set(FILMS.filter(f => f.time && !f.info).map(f => f.title))]; Z.slice(0, 4).forEach(t => prioritized.add(t)); m.openPrioLimit(Z[5]); });
    await mira('prioridades', '.prio-limit-thumb', xs);
  });
}
