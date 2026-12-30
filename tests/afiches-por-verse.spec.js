// Los afiches de las mesas de luz se piden al estar por verse (30 dic 2026): abrir
// BOGOSHORTS pedía los 384 de una vez y los de la ficha recién abierta tardaban ~30 s.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const F = 'bogoshorts2026', D = '2026-12-03T11:00:00-05:00';
const estado = (page, raiz) => page.evaluate(r => [...document.querySelectorAll(r + ' svg')].filter(s => s.querySelector('image')).map(s => {
  const b = s.getBoundingClientRect();
  return { ve: b.width > 0 && b.bottom > 0 && b.top < innerHeight, falta: s.querySelectorAll('image[data-href]').length };
}), raiz);

test('AV1 · Al abrir, solo se piden los afiches cercanos a la pantalla', async ({ page }) => {
  const pedidos = new Set();
  page.on('request', r => { if (r.url().includes('/assets/bogoshorts')) pedidos.add(r.url()); });
  await enterFestival(page, F, D);
  await page.waitForTimeout(1500);
  const todos = await page.evaluate(() => document.querySelectorAll('svg image').length);
  expect(todos).toBeGreaterThan(200);
  expect(pedidos.size).toBeGreaterThan(0);
  expect(pedidos.size).toBeLessThan(110);
});

for (const [tab, lista] of [['mosaico', '#grid'], ['un día', '#programa-list']]) {
  test(`AV2 · Toda mesa que se ve tiene sus afiches, también al desplazarse (${tab})`, async ({ page }) => {
    await enterFestival(page, F, D);
    if (lista === '#grid') await page.evaluate(() => { activeDay = 'all'; programaViewMode = 'grid'; _renderProgramaContent(); });
    // En el mosaico los primeros afiches pueden ser de obras sueltas: se baja hasta la primera mesa.
    await page.evaluate(r => document.querySelector(r + ' svg image').ownerSVGElement.scrollIntoView({ block: 'center' }), lista);
    await expect.poll(async () => (await estado(page, lista)).filter(s => s.ve).length).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) {
      await expect.poll(async () => (await estado(page, lista)).filter(s => s.ve && s.falta).length).toBe(0);
      await page.evaluate(() => scrollBy(0, 1500));
    }
  });
}

test('AV3 · La ficha de un programa trae todos sus afiches', async ({ page }) => {
  await enterFestival(page, F, D);
  await page.evaluate(() => openPelSheet(FILMS.filter(f => f.film_list && f.film_list.length > 3).pop().title));
  await expect.poll(async () => { const s = await estado(page, '#pel-sheet'); return s.length > 0 && s.every(x => !x.falta); }).toBe(true);
});

test('AV4 · Lo que ya se vio vuelve a dibujarse con su afiche puesto, sin parpadeo', async ({ page }) => {
  await enterFestival(page, F, D);
  const r = await page.evaluate(async () => {
    const espera = ms => new Promise(f => setTimeout(f, ms)); await espera(800);
    const c = await import('/src/view/components.js'), src = document.querySelector('svg image[href*="/assets/"]').getAttribute('href');
    const dibuja = s => c.makeMesaDeLuzSVG({ modules: [{ kind: 'afiche', src: s, title: 'a' }, { kind: 'foto', src: s, title: 'b' }], accent: '#fff', dato: '' });
    return { visto: dibuja(src), nuevo: dibuja('/assets/otro.jpg') };
  });
  expect(r.visto).not.toContain('data-href');
  expect(r.nuevo.match(/ data-href=/g)).toHaveLength(2);
});
