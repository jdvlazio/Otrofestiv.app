// @ts-check
// Vigésima primera tanda (29 dic 2026): la hora en Intereses, los días en retícula, «Cancelada»
// con las demás etiquetas, la sección larga bien partida y la boleta dicha una sola vez.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const B = 'biff2026', D = '2026-10-10T11:00:00-05:00', M = 'midbo2026', DM = '2026-10-30T10:00:00-05:00';
const abrir = (page, re) => page.evaluate(r => openPelSheet(FILMS.find(x => new RegExp(r).test(x.title)).title), re);
test('CW1 — Intereses dice la hora solo si queda una función', async ({ page }) => {
  await enterFestival(page, B, D);
  const r = await page.evaluate(() => {
    FILMS.slice(20, 32).forEach(f => watchlist.add(f.title)); switchMainNav('mnav-seleccion'); showAgView();
    return [...document.querySelectorAll('.int-item:not(.gone)')].map(e => ({ d: e.querySelectorAll('.pelicula-day').length, h: e.querySelector('.int-item-hora')?.textContent || '', ok: FILMS.some(f => f.title === e.dataset.title && f.time === e.querySelector('.int-item-hora')?.textContent) }));
  });
  expect(r.filter(x => x.h).length).toBeGreaterThan(2); expect(r.filter(x => x.d > 1).length).toBeGreaterThan(0);
  for (const x of r) { if (x.d > 1) expect(x.h).toBe(''); if (x.h) expect(x.ok).toBe(true); }
});
for (const [f, t] of [[B, D], ['tiff2026', '2026-09-12T12:00:00-04:00']]) for (const w of [390, 360]) test(`CW2 — los días de «¿Cuándo NO podés ir?» van en retícula (${f}, ${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 780 }); await enterFestival(page, f, t);
  const r = await page.evaluate(() => {
    const b = document.createElement('button'); b.dataset.action = 'openAvSheet'; document.body.append(b); b.click(); b.remove();
    const c = [...document.querySelectorAll('.av-day-chip')], q = c.map(e => e.getBoundingClientRect()), k = document.querySelector('.av-type-row').getBoundingClientRect();
    return { izq: Math.abs(q[0].left - k.left), der: Math.abs(q[3].right - k.right), col: q[4] ? Math.abs(q[4].left - q[0].left) : 0, corta: c.some(e => e.scrollWidth > e.clientWidth + 1) };
  });
  expect(r.izq).toBeLessThan(1); expect(r.der).toBeLessThan(1); expect(r.col).toBeLessThan(1); expect(r.corta).toBe(false);
});
test('CW3 — «Cancelada» va bajo el título, con las demás etiquetas', async ({ page }) => {
  await enterFestival(page, M, DM);
  const fila = page.locator('.plist-item.is-cancelled').first();
  await expect(fila.locator('.plist-badges .notice-badge')).toHaveText('CANCELADA');
  await expect(fila.locator('.plist-title .notice-badge')).toHaveCount(0);
});
test('CW4 — la sección larga no deja la preposición ni una palabra sola', async ({ page }) => {
  await enterFestival(page, M, DM); await abrir(page, 'Revolutionaries');
  await expect(page.locator('#pel-sheet .pel-sheet-sec')).toContainText('de\u00a0Largometraje');
});
test('CW5 — el enlace de compra ocupa el lugar del aviso, una sola vez', async ({ page }) => {
  await enterFestival(page, M, DM); await abrir(page, 'Revolutionaries');
  const s = page.locator('#pel-sheet');
  await expect(s).not.toContainText('Necesitás comprar entrada');
  await expect(s.locator('.pel-sheet-ticket-link')).toHaveCount(1);
  await expect(s.locator('.aviso-txt .pel-sheet-ticket-link')).toHaveAttribute('href', /^https:/);
});
test('CW6 — cancelada entera no ofrece comprar', async ({ page }) => {
  await enterFestival(page, M, DM);
  await page.evaluate(() => { const t = FILMS.find(x => /Revolutionaries/.test(x.title)).title; FILMS.filter(f => f.title === t).forEach(f => { f._cancelled = true; }); openPelSheet(t); });
  await expect(page.locator('#pel-sheet.open .pel-sheet-title')).toBeVisible();
  await expect(page.locator('#pel-sheet .pel-sheet-ticket-link')).toHaveCount(0);
});
test('CW7 — en «Todo» las etiquetas van en su fila y la sección se parte igual', async ({ page }) => {
  await enterFestival(page, M, DM);
  await page.evaluate(() => { document.querySelector('.dtab').click(); document.querySelector('[data-action="toggleProgramaView"]').click(); });
  await expect(page.locator('.plist-item .plist-badges').first()).toBeVisible();
  await expect(page.locator('.plist-meta .meta-badge')).toHaveCount(0);
  await expect(page.locator('.plist-sec', { hasText: 'Panorama Internacional' }).first()).toContainText('de\u00a0Largometraje');
});
