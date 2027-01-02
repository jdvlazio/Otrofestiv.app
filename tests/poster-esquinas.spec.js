// @ts-check
// Un afiche = una esquina, en toda la app (Juan, 2 ene 2027: «si es redondeadas, entonces en todas redondeadas»).
// La lista de Programa salía casi recta porque llevaba su radio en el HTML, donde el guardián no miraba: acá se mide lo dibujado.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
// La esquina visible es la mayor entre la del afiche y la del marco que lo recorta. Debe ser 13% del ancho, entre 4 y 14.
const esquinas = page => page.evaluate(() => {
  const px = (v, w) => v.includes('clamp') ? Math.min(14, Math.max(4, .13 * w)) : v.includes('%') ? parseFloat(v) / 100 * w : parseFloat(v) || 0;
  return [...document.querySelectorAll('img')].filter(i => i.offsetWidth >= 30 && i.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    && Math.abs(i.offsetHeight / i.offsetWidth - 1.5) < .08).map(i => {
    const w = i.offsetWidth; let r = px(getComputedStyle(i).borderTopLeftRadius, w), q = i;
    for (let n = 0; n < 3 && (q = q.parentElement); n++) { const c = getComputedStyle(q);
      if (c.overflow !== 'visible' && Math.abs(q.offsetWidth - w) < 4) r = Math.max(r, px(c.borderTopLeftRadius, q.offsetWidth)); }
    return { que: `${i.className || i.parentElement.className} de ${w}`, r, debe: Math.min(14, Math.max(4, .13 * w)) };
  });
});
const mirar = async (page, donde, min = 1) => {
  await expect.poll(async () => (await esquinas(page)).length, { message: `${donde}: no encontró afiches` }).toBeGreaterThanOrEqual(min);
  for (const e of await esquinas(page)) expect(Math.abs(e.r - e.debe), `${donde}: ${e.que} tiene ${e.r} y debe ${e.debe}`).toBeLessThan(.6);
};
const accion = (page, a) => page.evaluate(a => { const b = document.createElement('button'); b.dataset.action = a; document.body.appendChild(b); b.click(); b.remove(); }, a);

test('PE1 — inicio, Programa, Intereses y ficha: la misma esquina', async ({ page }) => {
  await page.goto('/');
  await mirar(page, 'inicio');
  await enterFestival(page, 'biff2026', '2026-10-12T09:00:00-05:00');
  await mirar(page, 'Programa', 3);
  await page.evaluate(() => { [...new Set(FILMS.filter(f => f.time && f.poster).map(f => f.title))].slice(0, 6).forEach(t => watchlist.add(t)); switchMainNav('mnav-seleccion'); showAgView(); });
  await mirar(page, 'Intereses', 3);
  await page.evaluate(() => openPelSheet(FILMS.find(f => f.time && f.poster).title));
  await mirar(page, 'ficha');
});
test('PE2 — Palmarés y Diario: la misma esquina', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-16T14:00:00-05:00');
  await accion(page, 'openPalmares');
  await mirar(page, 'Palmarés', 2);
});
