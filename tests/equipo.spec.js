// @ts-check
// equipo.spec.js — los modos de la Cuenta: quien coordina o escanea entra desde ahí.
// El servidor de la votación se simula: acá se prueba la app, no el servidor.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

const API = 'https://isyvfjjnlgyewkpufcjs.supabase.co/functions/v1/voto/';
const ROLES = [{ festival: 'ficci66', nombre: 'FICCI 66', rol: 'coordinador' }, { festival: 'jardin', nombre: 'Festival de Jardín <b>', rol: 'voluntario' }];

// Entra con una sesión de mentira y abre la Cuenta. `dar(ruta, datos)` contesta por el servidor; null = sin red.
async function abrir(page, dar, correo = 'Ana@x.co') {
  const pedidos = [];
  await page.route(`${API}**`, async r => {
    const ruta = r.request().url().slice(API.length), datos = JSON.parse(r.request().postData() || '{}'); pedidos.push([ruta, datos]);
    const x = dar(ruta, datos); return x ? r.fulfill({ json: x, headers: { 'access-control-allow-origin': '*' } }) : r.abort();
  });
  await enterFestival(page, 'jardin2026', '2026-09-28T12:00:00-05:00');
  await page.evaluate(c => {
    globalThis._sb = { auth: { getSession: async () => ({ data: { session: { access_token: 'pase' } } }), signOut: async () => ({}) } };
    globalThis._sbUser = { id: 'x', email: c };
  }, correo);
  return pedidos;
}
const abrirHoja = async page => { await page.evaluate(async () => (await import('/src/view/sheets.js')).openAuthSheet()); await expect(page.locator('#auth-sheet.open')).toBeVisible(); };

test('EQ1 — sin equipo, la Cuenta queda como siempre', async ({ page }) => {
  const pedidos = await abrir(page, () => ({ roles: [] }));
  await abrirHoja(page); await expect.poll(() => pedidos.length).toBe(1);
  expect(pedidos[0]).toEqual(['equipo/entrar', { token: 'pase' }]);
  await expect(page.locator('#auth-modos')).toBeHidden(); await expect(page.locator('.modo')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('otrofestiv_equipo'))).toBeNull();
});

test('EQ2 — con equipo, salen sus modos, se pueden tocar y llevan a su página', async ({ page }) => {
  await abrir(page, () => ({ sesion: 's1', roles: ROLES })); await abrirHoja(page);
  await expect(page.locator('.modo')).toHaveCount(3);
  await expect(page.locator('.modo-rol')).toHaveText(['Asistente', 'Coordinador', 'Colaborador']);
  await expect(page.locator('.modo-festival').nth(1)).toHaveText('Festival de Jardín <b>');
  await expect(page.locator('.modo[aria-current="true"]')).toHaveText('Asistente');
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const c = s => document.querySelector(s).getBoundingClientRect(), filas = [...document.querySelectorAll('.modo')].map(e => e.getBoundingClientRect()), hoja = c('#auth-sheet .auth-sheet-inner');
    return { altos: filas.map(f => f.height), lado: filas.map(f => [f.left - hoja.left, hoja.right - f.right]), icono: c('.modo svg').left, email: c('#auth-signed-email').left, arriba: hoja.top, ancho: document.documentElement.scrollWidth, cancelar: c('#auth-sheet-step3 .auth-cancel').bottom };
  });
  for (const a of m.altos) expect(a, '56 de alto').toBeGreaterThanOrEqual(56);
  for (const [i, d] of m.lado) { expect(i).toBe(0); expect(d).toBe(0); }
  expect(Math.abs(m.icono - m.email), 'el ícono arranca donde arranca el email').toBeLessThan(1);
  expect(m.arriba, 'la hoja entra en la pantalla').toBeGreaterThan(0); expect(m.cancelar).toBeLessThanOrEqual(844); expect(m.ancho).toBe(390);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('otrofestiv_equipo')))).toEqual({ sesion: 's1', roles: ROLES, correo: 'ana@x.co', app: true });
  await page.route('**/equipo/**', r => r.fulfill({ contentType: 'text/html', body: 'equipo' }));
  await page.locator('.modo', { hasText: 'Coordinador' }).click(); await page.waitForURL(/\/equipo\/coordinador\.html\?f=ficci66$/);
});

test('EQ3 — sin conexión quedan los modos guardados; a otra persona no se le muestran', async ({ page }) => {
  await abrir(page, () => null);
  await page.evaluate(r => localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 's1', roles: r, correo: 'ana@x.co', app: true })), ROLES);
  await abrirHoja(page); await expect(page.locator('.modo')).toHaveCount(3);
  await page.evaluate(async () => { (await import('/src/view/sheets.js')).closeAuthSheet(); globalThis._sbUser = { id: 'y', email: 'beto@x.co' }; });
  await abrirHoja(page); await expect(page.locator('.modo')).toHaveCount(0);
});

test('EQ4 — una sesión vencida se renueva sola, y perder el permiso quita los modos', async ({ page }) => {
  let roles = ROLES;
  const pedidos = await abrir(page, (r, d) => r === 'equipo/entrar' ? { sesion: 's2', roles } : d.sesion === 's2' ? { roles } : { error: 'sesión' });
  await page.evaluate(r => localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 'vieja', roles: r, correo: 'ana@x.co', app: true })), ROLES);
  await abrirHoja(page); await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('otrofestiv_equipo')).sesion)).toBe('s2');
  expect(pedidos.map(p => p[0])).toEqual(['equipo/roles', 'equipo/entrar']);
  roles = []; await page.evaluate(async () => (await import('/src/view/sheets.js')).closeAuthSheet()); await page.waitForTimeout(400);
  await abrirHoja(page); await expect(page.locator('.modo')).toHaveCount(0); await expect(page.locator('#auth-modos')).toBeHidden();
});

test('EQ5 — cerrar sesión también cierra la del equipo', async ({ page }) => {
  const pedidos = await abrir(page, r => r === 'equipo/salir' ? { ok: true } : { sesion: 's1', roles: ROLES });
  await abrirHoja(page); await expect(page.locator('.modo')).toHaveCount(3);
  await page.locator('#auth-sheet .auth-signout-btn').click();
  await expect.poll(() => pedidos.at(-1)).toEqual(['equipo/salir', { sesion: 's1' }]);
  expect(await page.evaluate(() => localStorage.getItem('otrofestiv_equipo'))).toBeNull();
});

test('EQ6 — cerrar sesión con la respuesta en camino no deja nada guardado', async ({ page }) => {
  const pedidos = await abrir(page, r => r === 'equipo/salir' ? { ok: true } : { sesion: 's9', roles: ROLES });
  let soltar; const espera = new Promise(ok => { soltar = ok; });
  await page.route(`${API}equipo/entrar`, async r => { await espera; await r.fallback(); });
  await abrirHoja(page); await page.locator('#auth-sheet .auth-signout-btn').click(); await page.waitForTimeout(200); soltar();
  await expect.poll(() => pedidos.at(-1)).toEqual(['equipo/salir', { sesion: 's9' }]);
  expect(await page.evaluate(() => localStorage.getItem('otrofestiv_equipo'))).toBeNull();
});

test('EQ7 — lo escaneado sin señal se sube al cerrar sesión, antes de soltarla', async ({ page }) => {
  const pedidos = await abrir(page, r => r === 'escaneos' ? { resultados: ['ok'] } : r === 'equipo/salir' ? { ok: true } : { roles: ROLES });
  await page.evaluate(r => { localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 's1', roles: r, correo: 'ana@x.co', app: true })); localStorage.setItem('voto.lector.jardin.ana@x.co', JSON.stringify({ cola: [{ qr: 'q', funcion: 'f', hora: 1 }], vistos: {} })); }, ROLES);
  await abrirHoja(page); await page.locator('#auth-sheet .auth-signout-btn').click();
  await expect.poll(() => pedidos.at(-1)?.[0]).toBe('equipo/salir');
  expect(pedidos.at(-2)).toEqual(['escaneos', { sesion: 's1', festival: 'jardin', lista: [{ qr: 'q', funcion: 'f', hora: 1 }] }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('voto.lector.jardin.ana@x.co')).cola)).toEqual([]);
});

test('EQ8 — recién ingresó: a quien está en un equipo se le abre la Cuenta con sus modos; a los demás, nada', async ({ page }) => {
  let roles = ROLES; await abrir(page, () => roles.length ? { sesion: 's1', roles } : { roles });
  const entrar = () => page.evaluate(async () => (await import('/src/controller/equipo.js')).equipoAlEntrar());
  await entrar(); await expect(page.locator('#auth-sheet.open')).toBeVisible(); await expect(page.locator('.modo')).toHaveCount(3);
  await page.evaluate(async () => { (await import('/src/view/sheets.js')).closeAuthSheet(); localStorage.removeItem('otrofestiv_equipo'); }); await page.waitForTimeout(500);
  roles = []; await entrar(); await page.waitForTimeout(300); await expect(page.locator('#auth-sheet.open')).toHaveCount(0);
});

test('EQ9 — quien ya no está en el equipo igual sube lo que había escaneado', async ({ page }) => {
  const pedidos = await abrir(page, r => r === 'escaneos' ? { resultados: ['revisar'] } : { roles: [] });
  await page.evaluate(r => { localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 's1', roles: r, correo: 'ana@x.co', app: true })); localStorage.setItem('voto.lector.jardin.ana@x.co', JSON.stringify({ cola: [{ qr: 'q', funcion: 'f', hora: 1 }] })); }, ROLES);
  await abrirHoja(page); await expect.poll(() => pedidos.map(p => p[0])).toContain('escaneos'); await expect(page.locator('.modo')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('voto.lector.jardin.ana@x.co')).cola.length)).toBe(0);
});

test('EQ10 — eliminar la cuenta borra también lo del equipo', async ({ page }) => {
  const pedidos = await abrir(page, r => r === 'equipo/olvidar' ? { ok: true } : { sesion: 's1', roles: ROLES });
  await abrirHoja(page); await expect(page.locator('.modo')).toHaveCount(3);
  await page.evaluate(() => { globalThis._sb.rpc = async () => ({}); });
  await page.locator('#auth-delete-btn').click(); await page.locator('#auth-delete-btn').click();
  await expect.poll(() => pedidos.at(-1)).toEqual(['equipo/olvidar', { sesion: 's1' }]);
  expect(await page.evaluate(() => localStorage.getItem('otrofestiv_equipo'))).toBeNull();
});

test('EQ11 — al confirmar el código, la Cuenta queda a la vista con los modos aunque el servidor conteste al instante', async ({ page }) => {
  await abrir(page, () => ({ sesion: 's1', roles: ROLES }));
  await page.evaluate(async () => {
    const quien = globalThis._sbUser; globalThis._sbUser = null; (await import('/src/view/sheets.js')).openAuthSheet();
    globalThis._sb.auth.verifyOtp = async () => { globalThis._sbUser = quien; return {}; };
    document.getElementById('auth-email-inp').value = 'ana@x.co'; document.getElementById('auth-otp-inp').value = '12345678';
    globalThis.submitOTP();
  });
  await expect(page.locator('.modo')).toHaveCount(3); await page.waitForTimeout(600);
  await expect(page.locator('#auth-sheet')).toBeVisible(); await expect(page.locator('.modo').first()).toBeVisible();
});
