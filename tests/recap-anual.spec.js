// @ts-check
// recap-anual.spec.js — «Tu 2026 en festivales»: la entrada del inicio en enero y
// las pantallas, con catálogos reales y lo guardado en el teléfono como única fuente.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const { CONSENSO_URL } = require('./helpers');

// Sin service worker: si no, sus descargas no pasan por page.route (RA5).
test.use({ serviceWorkers: 'block' });

const ENERO = '2027-01-10T12:00:00-05:00';
const cat = (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '../festivals', id.replace(/(\d+)$/, '-$1') + '.json'), 'utf8'));
// Obras sueltas (no programa, no actividad), con duración y una sola función.
const obras = (id, n) => {
  const fs_ = cat(id).films, veces = {};
  fs_.forEach((f) => { veces[f.title] = (veces[f.title] || 0) + 1; });
  return fs_.filter((f) => f.day && f.time && f.duration && f.type !== 'event' && !f.is_cortos && !f.film_list && f.audience !== 'press' && veces[f.title] === 1).slice(0, n);
};
const meta = (fs_) => Object.fromEntries(fs_.map((f) => [f.title, { day: f.day, time: f.time, venue: f.venue }]));

async function abrir(page, datos, { sim = ENERO, entrar = true } = {}) {
  await page.route(CONSENSO_URL, (r) => r.abort());
  await page.addInitScript((d) => {
    if (sessionStorage.getItem('sembrado')) return;
    sessionStorage.setItem('sembrado', '1');
    Object.entries(d).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
  }, datos);
  await page.goto(`/?simTime=${encodeURIComponent(sim)}`);
  await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 15000 });
  if (!entrar) return;
  await page.locator('#splash-recap').click();
  await page.waitForSelector('#recap-anual');
}
const en = (page, p) => page.waitForSelector(`#recap-anual[data-p="${p}"]`, { timeout: 12000 });
const sigue = (page) => page.mouse.click(300, 700);
const guardado = (page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

function dosFestivales() {
  const a = obras('tiff2026', 4), b = obras('jardin2026', 3);
  return { a, b, datos: {
    tiff2026_watched: a.map((f) => f.title), tiff2026_wmeta: meta(a), tiff2026_ratings: { [a[0].title]: 5, [a[1].title]: 3.5 },
    jardin2026_watched: b.map((f) => f.title), jardin2026_wmeta: meta(b), jardin2026_ratings: { [b[0].title]: 4.5 } } };
}

test('RA1 — la entrada sale en enero en el lugar de la frase, y fuera de enero no', async ({ page }) => {
  await abrir(page, {}, { entrar: false });
  await expect(page.locator('.splash-tagline')).toHaveText('Tu 2026 en festivales.');
  const alto = await page.locator('.splash-tagline').evaluate((e) => e.getBoundingClientRect().height);
  expect((await page.locator('#splash-recap').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.goto('/?simTime=' + encodeURIComponent('2027-02-01T08:00:00-05:00'));
  await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached' });
  await expect(page.locator('#splash-recap')).toHaveCount(0);
  await expect(page.locator('.splash-tagline')).toContainText('Más de lo que crees');
  const frase = await page.locator('.splash-tagline').evaluate((e) => e.getBoundingClientRect().height);
  expect(Math.abs(alto - frase), 'el inicio no se mueve').toBeLessThanOrEqual(1);
});

test('RA2 — dos festivales: recorrido entero, cifras correctas y nada guardado cambia', async ({ page }) => {
  const { a, datos } = dosFestivales();
  await abrir(page, datos);
  const antes = await guardado(page);
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('7 obras.');
  await expect(page.locator('.ra-mosaico .ra-af')).toHaveCount(7);
  await sigue(page); await en(page, 'festivales');
  await expect(page.locator('.ra-h1')).toContainText('2 festivales.');
  await expect(page.locator('.ra-fila small')).toHaveText(['4 obras', '3 obras']);
  await sigue(page);
  if (await page.locator('#recap-anual[data-p="dia"]').count()) await sigue(page);
  await en(page, 'mejores');
  await expect(page.locator('.ra-top li')).toHaveCount(3);
  await expect(page.locator('.ra-top b').first()).toHaveText(a[0].title);
  await sigue(page); await en(page, 'compartir');
  await expect(page.locator('.ra-cta')).toBeEnabled();
  const px = await page.locator('#ra-previa canvas').evaluate((c) => [/** @type {any} */(c).width, /** @type {any} */(c).height]);
  expect(px).toEqual([1080, 1920]);
  expect(await guardado(page), 'ver el recap no escribe nada').toBe(antes);
  await page.keyboard.press('Escape');
  await expect(page.locator('#recap-anual')).toHaveCount(0);
  await expect(page.locator('#otrofestiv-splash')).toBeVisible();
});

test('RA3 — sin nada marcado: elegir festival, marcar y ver el resultado', async ({ page }) => {
  await abrir(page, {});
  await en(page, 'elegir');
  await page.locator('.ra-buscar').fill('jardin');
  await expect(page.locator('.ra-fila:visible')).toHaveCount(1);
  await page.locator('.ra-fila:visible').click();
  await en(page, 'marcar');
  await page.locator('.ra-marca').nth(0).click();
  await page.locator('.ra-marca').nth(1).click();
  await expect(page.locator('.ra-marca.on')).toHaveCount(2);
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem('jardin2026_watched') || '[]').length);
  expect(w, 'quedan guardadas en el teléfono').toBe(2);
  await page.locator('[data-ra="ver"]').click();
  await en(page, 'obras');
  await expect(page.locator('.ra-h1')).toContainText('Viste');
});

test('RA4 — sin notas: calificar tres acá mismo las guarda y arma «Tus mejores»', async ({ page }) => {
  const b = obras('jardin2026', 3);
  await abrir(page, { jardin2026_watched: b.map((f) => f.title), jardin2026_wmeta: meta(b) });
  await en(page, 'obras');
  for (let i = 0; i < 4 && !(await page.locator('#recap-anual[data-p="calificar"]').count()); i++) { await sigue(page); await page.waitForTimeout(100); }
  await expect(page.locator('.ra-notas li')).toHaveCount(3);
  await expect(page.locator('.ra-cta')).toBeDisabled();
  const c = await page.locator('.ra-estrellas').first().boundingBox();
  await page.mouse.click(c.x + c.width * 0.75, c.y + c.height / 2);
  await expect(page.locator('.ra-cta')).toBeEnabled();
  await page.locator('.ra-cta').click();
  await en(page, 'mejores');
  await expect(page.locator('.ra-top li')).toHaveCount(1);
  const n = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('jardin2026_ratings') || '{}')).length);
  expect(n).toBe(1);
});

test('RA5 — un programa que no baja: se avisa y se cierra, sin cifras a medias', async ({ page }) => {
  const { datos } = dosFestivales();
  await page.route(/jardin-2026\.json/, (r) => r.abort());
  await abrir(page, datos);
  await expect(page.locator('#prio-toast')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#recap-anual')).toHaveCount(0);
});

test('RA6 — tocar un festival abre su recuerdo en Mi Plan, con la misma cifra', async ({ page }) => {
  const { datos } = dosFestivales();
  await abrir(page, datos);
  await en(page, 'obras'); await sigue(page); await en(page, 'festivales');
  await page.locator('.ra-fila', { hasText: 'Jardín' }).click();
  await expect(page.locator('.recap-recorrido')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#recap-anual')).toHaveCount(0);
  expect(await page.evaluate(() => _activeFestId)).toBe('jardin2026');
  await expect(page.locator('body')).toContainText('3 obras');
});

test('RA7 — con «menos movimiento» nada avanza solo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page, dosFestivales().datos);
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('7 obras.');
  await page.waitForTimeout(6500);
  await expect(page.locator('#recap-anual')).toHaveAttribute('data-p', 'obras');
});

// Cuenta simulada: la nube entra por el mismo cliente (_sb) que usa la app.
test('RA8 — con cuenta: suma teléfono y nube, y al corregir sube solo vistas y notas', async ({ page }) => {
  const { b, datos } = dosFestivales(), t = obras('tiff2026', 6).slice(4);
  await abrir(page, datos, { entrar: false });
  await page.evaluate((fila) => {
    window.__subidas = [];
    _sbUser = { id: 'u1', is_anonymous: false };
    const q = { select: () => q, eq: () => q, in: () => Promise.resolve({ data: [fila], error: null }), upsert: (r) => { window.__subidas.push(r); return Promise.resolve({ error: null }); } };
    _sb = { auth: { getSession: () => Promise.resolve({ data: { session: { user: _sbUser } } }) }, from: () => q };
  }, { festival_id: 'tiff2026', watched: t.map((f) => f.title), notwatched: null, watched_meta: meta(t), ratings: {}, saved_agenda: null, updated_at: '2026-10-01T00:00:00Z' });
  await page.locator('#splash-recap').click();
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('9 obras.');
  for (let i = 0; i < 5 && !(await page.locator('#recap-anual[data-p="compartir"]').count()); i++) { await page.mouse.click(300, 60); await page.waitForTimeout(100); }
  await page.locator('[data-ra="corregir"]').click();
  await en(page, 'elegir');
  await expect(page.locator('[data-ra="cuenta"]')).toHaveCount(0);
  await page.locator('.ra-fila', { hasText: 'Jardín' }).click();
  await en(page, 'marcar');
  await expect(page.locator('.ra-h1')).toContainText('en el Festival de Cine de Jardín?');
  await page.locator('.ra-marca.on').first().click();
  await page.locator('[data-ra="ver"]').click();
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('8 obras.');
  const s = await page.evaluate(() => window.__subidas);
  expect(s.length).toBe(1);
  expect(Object.keys(s[0]).sort()).toEqual(['festival_id', 'notwatched', 'ratings', 'updated_at', 'user_id', 'watched', 'watched_meta']);
  expect(s[0].watched.length).toBe(b.length - 1);
});

test('RA9 — «Entrar» abre la cuenta encima, y atrás cierra de a una capa', async ({ page }) => {
  await abrir(page, {});
  await en(page, 'elegir');
  await page.locator('[data-ra="cuenta"]').click();
  await expect(page.locator('#auth-sheet')).toHaveClass(/open/);
  const encima = await page.evaluate(() => !!document.elementFromPoint(195, 760).closest('#auth-sheet'));
  expect(encima, 'la hoja de cuenta queda sobre el recap').toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#auth-sheet')).not.toHaveClass(/open/);
  await expect(page.locator('#recap-anual')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#recap-anual')).toHaveCount(0);
});
