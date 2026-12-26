// Guardado en la nube (mejora 2, aprobada por Juan el 26 dic 2026): si un cambio no
// llegó, se ve (punto rojo y aviso) y se guarda solo cuando vuelve la señal.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

// Nube de mentira: una fila en memoria y un interruptor de señal.
async function nube(page, { fila = null, falla = false } = {}) {
  await page.evaluate(({ fila, falla }) => {
    const n = window.__nube = { fila, falla, subidas: 0 };
    const err = { message: 'TypeError: Failed to fetch' };
    const q = { select: () => q, eq: () => q,
      maybeSingle: async () => n.falla ? { data: null, error: err } : { data: n.fila, error: null } };
    const canal = { on: () => canal, subscribe: () => canal };
    _sb = { from: () => ({ ...q, upsert: async f => { if (n.falla) return { error: err }; n.subidas++; n.fila = f; return { error: null }; } }),
      channel: () => canal, getChannels: () => [], removeChannel() {}, realtime: { setAuth() {} },
      auth: { getSession: async () => ({ data: { session: null } }) } };
    _sbUser = { id: 'u1', email: 'prueba@example.com' };
    localStorage.setItem('otrofestiv_cuenta', 'u1');
  }, { fila, falla });
}
const sucio = page => page.evaluate(() => localStorage.getItem(FESTIVAL_STORAGE_KEY + 'cloud_dirty'));
const marcar = (page, i = 0) => page.evaluate(async i => {
  const p = await import('/src/controller/persistence.js');
  const t = [...new Set(FILMS.map(f => f.title))][i];
  watchlist = new Set([...watchlist, t]); p.saveWL(); return t;
}, i);

test('NU1 — sin señal: punto rojo, aviso y queda pendiente; al volver se guarda solo', async ({ page }) => {
  await enterFestival(page, "aleste2026", "2026-11-27T10:00:00-05:00");
  await nube(page, { falla: true });
  const t = await marcar(page);
  await expect(page.locator('#sync-dot')).toHaveClass(/sync-err/, { timeout: 5000 });
  await expect(page.locator('#sync-dot')).toBeVisible();
  await expect(page.locator('#prio-toast')).toContainText('Falta guardar tu último cambio');
  expect(await sucio(page)).toBe('1');
  await page.evaluate(() => { window.__nube.falla = false; window.dispatchEvent(new Event('online')); });
  await expect.poll(() => sucio(page)).toBe('0');
  expect(await page.evaluate(() => window.__nube.fila.watchlist)).toContain(t);
  await expect(page.locator('#sync-dot')).not.toHaveClass(/sync-err/);
});

test('NU2 — si no se pudo leer la nube, el teléfono no la pisa', async ({ page }) => {
  await enterFestival(page, "aleste2026", "2026-11-27T10:00:00-05:00");
  await marcar(page);
  await nube(page, { fila: { watchlist: ['De otro teléfono'], updated_at: '2026-11-20T00:00:00Z' }, falla: true });
  await page.evaluate(async () => (await import('/src/controller/persistence.js')).bajarOSubir({ guard: false }));
  await page.evaluate(() => { window.__nube.falla = false; });
  await page.waitForTimeout(2600);
  expect(await page.evaluate(() => window.__nube.subidas)).toBe(0);
});

test('NU3 — volver a la app con un cambio pendiente lo sube, no lo pierde', async ({ page }) => {
  await enterFestival(page, "aleste2026", "2026-11-27T10:00:00-05:00");
  await nube(page, { fila: { watchlist: ['Vieja'], updated_at: '2030-01-01T00:00:00Z' } });
  const t = await marcar(page);
  await page.evaluate(async () => (await import('/src/controller/persistence.js')).bajarOSubir({ guard: true }));
  await expect.poll(() => sucio(page)).toBe('0');
  expect(await page.evaluate(() => window.__nube.fila.watchlist)).toContain(t);
  expect(await page.evaluate(() => [...watchlist])).toContain(t);
});

test('NU4 — un segundo cambio mientras el primero viaja también llega', async ({ page }) => {
  await enterFestival(page, "aleste2026", "2026-11-27T10:00:00-05:00");
  await nube(page);
  await page.evaluate(() => { const f = _sb.from; _sb.from = () => { const o = f(); const u = o.upsert;
    return { ...o, upsert: async x => { await new Promise(r => setTimeout(r, 1500)); return u(x); } }; }; });
  await marcar(page, 0);
  await page.waitForTimeout(2600);          // la primera subida va en camino
  const t2 = await marcar(page, 1);
  await expect.poll(() => page.evaluate(() => window.__nube.subidas), { timeout: 8000 }).toBe(2);
  expect(await page.evaluate(() => window.__nube.fila.watchlist)).toContain(t2);
  await expect.poll(() => sucio(page)).toBe('0');
});

test('NU5 — con cuenta y la sesión sin renovar, el cambio queda anotado', async ({ page }) => {
  await enterFestival(page, "aleste2026", "2026-11-27T10:00:00-05:00");
  await page.evaluate(() => { _sbUser = null; localStorage.setItem('otrofestiv_cuenta', 'u1'); });
  await marcar(page);
  expect(await sucio(page)).toBe('1');
});
