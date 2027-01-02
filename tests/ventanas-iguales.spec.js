// Toda ventana con el mismo fondo borroso y el mismo título (Juan, 2 ene 2027, láminas 19 y 20).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });

test('VI1: detrás de toda ventana, el mismo desenfoque', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T14:00:00-05:00');
  const r = await page.evaluate(() => ['auth-sheet', 'av-sheet-overlay', 'diary-overlay', 'palm-ov', 'conflict-modal', 'pv-rating-overlay',
    'conflict-sheet-overlay', 'prio-limit-overlay', 'plan-confirm-overlay', 'fs-overlay', 'filter-velo'].map(c => {
    const e = document.createElement('div'); e.className = c; document.body.appendChild(e);
    const b = getComputedStyle(e).backdropFilter; e.remove(); return c + ' ' + b;
  }));
  expect(r.filter(x => !x.endsWith(' blur(10px)'))).toEqual([]);
});

test('VI2: «Cambiar festival» lleva el título de las demás ventanas', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T14:00:00-05:00');
  const [a, b] = await page.evaluate(() => ['.fs-title', '.conflict-title'].map(q => {
    const c = getComputedStyle(document.querySelector(q)); return [c.fontSize, c.fontWeight, c.letterSpacing, c.textTransform, c.color].join(' ');
  }));
  expect(a).toBe(b);
});

test('VI3: ninguna ventana lleva la rayita de arrastre, y el contenido arranca a 24', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-12T14:00:00-05:00');
  const r = await page.evaluate(() => {
    const pad = q => getComputedStyle(document.querySelector(q)).paddingTop;
    return { rayitas: document.querySelectorAll('[class*="handle"]').length,
      pads: ['.conflict-hdr', '.prio-limit-hdr', '.plan-confirm-sheet', '.av-sheet', '.fs-header', '.pv-header', '.diary-hdr', '.palm-hd', '#auth-sheet .auth-sheet-inner'].filter(q => pad(q) !== '24px') };
  });
  expect(r).toEqual({ rayitas: 0, pads: [] });
});
