// @ts-check
// cuenta-lista.spec.js — el idioma salió de la cabecera y la Cuenta es una lista (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const AHORA = '2026-10-09T13:00:00-05:00';
const sesion = page => page.evaluate(async () => {
  globalThis._sbUser = { id: 'x', email: 'una.direccion.de.correo.bastante.larga@dominiolargo.com.co' };
  document.getElementById('auth-btn').classList.add('signed-in'); document.getElementById('auth-avatar').textContent = 'U';
});
const centros = page => page.evaluate(() => {
  const c = e => { const b = e.getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2, b.right]; };
  return [c(document.querySelector('#hdr-search-icon svg path')), c(document.getElementById('auth-btn')), c(document.querySelector('.topbar .hdr-wordmark'))];
});

for (const w of [360, 390, 430]) test(`CL1 — a ${w}px, lupa y cuenta a 44 y en la línea del logo, con y sin sesión`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await enterFestival(page, 'biff2026', AHORA);
  for (const con of [false, true]) {
    if (con) await sesion(page);
    const [lupa, cuenta, logo] = await centros(page);
    expect(Math.abs(cuenta[0] - lupa[0] - 44)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(lupa[1] - logo[1])).toBeLessThanOrEqual(1); expect(Math.abs(cuenta[1] - logo[1])).toBeLessThanOrEqual(1);
  }
});

test('CL2 — con sesión: cuatro filas iguales, mismo margen, la misma letra y nada cortado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await enterFestival(page, 'biff2026', AHORA);
  await sesion(page);
  await page.evaluate(async () => (await import('/src/view/sheets.js'))._showSignedInSheet());
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => {
    const der = [...document.querySelectorAll('#auth-sheet .pel-sheet-close path, #auth-sheet a.cta-fila path, #lang-btn-en')].map(e => e.getBoundingClientRect().right);
    const f = [...document.querySelectorAll('#auth-sheet .cta-fila')].filter(e => e.checkVisibility());
    return { der, filas: f.map(e => e.textContent.trim()), altos: f.map(e => e.getBoundingClientRect().height), letra: [...new Set(f.map(e => getComputedStyle(e).fontFamily))],
      arriba: document.querySelector('#auth-sheet .auth-sheet-inner').getBoundingClientRect().top, abajo: f.at(-1).getBoundingClientRect().bottom, ancho: document.documentElement.scrollWidth };
  });
  expect(m.filas).toEqual(['IdiomaEspañolEnglish', 'Política de privacidad', 'Cerrar sesión', 'Eliminar cuenta']);
  expect([...new Set(m.altos)]).toEqual([52]); expect(m.letra.length).toBe(1); expect(m.letra[0]).toMatch(/^"?Plus Jakarta Sans/);
  for (const d of m.der) expect(Math.abs(d - 344), 'todo termina en el margen').toBeLessThanOrEqual(1.5);
  expect(m.arriba).toBeGreaterThan(0); expect(m.abajo).toBeLessThanOrEqual(640); expect(m.ancho).toBe(360);
});

test('CL3 — borrar: avisa qué se pierde al primer toque y el botón no se mueve del dedo', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  await sesion(page);
  await page.evaluate(async () => { globalThis._sb = { rpc: async () => { globalThis._borro = true; return {}; }, auth: { signOut: async () => ({}) } }; (await import('/src/view/sheets.js'))._showSignedInSheet(); });
  await page.waitForTimeout(600);
  const b = page.locator('#auth-delete-btn'), antes = await b.boundingBox();
  await expect(page.locator('#auth-eliminar-aviso')).toBeHidden();
  await b.click();
  await expect(page.locator('#auth-eliminar-aviso')).toHaveText('Al eliminar tu cuenta se borrará tu Plan guardado.');
  await expect(b).toHaveText('Tocá de nuevo para confirmar');
  expect(await b.boundingBox()).toEqual(antes);
  expect(await page.evaluate(() => globalThis._borro)).toBeUndefined();
  await expect(page.locator('#auth-eliminar-aviso'), 'si no confirma, vuelve').toBeHidden({ timeout: 6000 });
  await expect(b).toHaveText('Eliminar cuenta');
});

test('CL4 — la ✕ cierra; a medio código vuelve al email, y con sesión no mezcla los pasos', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  const x = page.locator('#auth-sheet .pel-sheet-close'), paso = n => page.locator('#auth-sheet-step' + n);
  await page.locator('#auth-btn').click();
  await expect(page.locator('#auth-sheet .cta-sesion:visible')).toHaveCount(0);
  await page.evaluate(() => { document.getElementById('auth-sheet-step1').style.display = 'none'; document.getElementById('auth-sheet-step2').style.display = 'block'; });
  await x.click(); await expect(page.locator('#auth-sheet.open')).toHaveCount(0);
  await page.waitForTimeout(400); await page.locator('#auth-btn').click();
  await expect(paso(1)).toBeVisible(); await expect(paso(2)).toBeHidden();
  await x.click(); await page.waitForTimeout(400); await sesion(page);
  await page.evaluate(async () => (await import('/src/view/sheets.js'))._showSignedInSheet());
  await page.waitForTimeout(400); await x.click();
  expect(await paso(1).evaluate(e => e.style.display)).toBe('none');
});
