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

test('RA1 — la entrada sale en su ventana en el lugar de la frase, y después no', async ({ page }) => {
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
  await expect(page.locator('.ra-fests img')).toHaveCount(2);
  await expect(page.locator('.ra-sub')).toHaveText(/^7 obras/);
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

// De 1 a 12 festivales, en un teléfono común y en uno bajo: nada se pisa ni se sale.
const MUCHOS = ['tiff2026', 'jardin2026', 'miradas2026', 'cinemancia2026', 'villadeleyvaiff2026', 'ficdeh2026', 'ficma2026', 'biff2026', 'midbo2026', 'filcmar2026', 'finca2026', 'qaff2026'];
for (const n of [1, 2, 3, 4, 5, 6, 7, 9, 12]) {
  test(`RA6 — ${n} festival(es): los afiches entran entre el título y «Compartir», y su imagen sale`, async ({ page }) => {
    const datos = {};
    MUCHOS.slice(0, n).forEach((id, i) => {
      const o = obras(id, i ? 1 : 3);
      Object.assign(datos, { [`${id}_watched`]: o.map((f) => f.title), [`${id}_wmeta`]: meta(o) });
    });
    if (n % 2) await page.setViewportSize({ width: 390, height: 844 }); else await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript(() => {
      navigator.canShare = () => true;
      navigator.share = (d) => { /** @type {any} */(window).__compartido = d.files[0].name + '|' + d.files[0].size; return Promise.resolve(); };
    });
    await abrir(page, datos);
    await en(page, 'obras'); await sigue(page); await en(page, n === 1 ? 'festival' : 'festivales');
    await expect(page.locator('.ra-h1')).toContainText(n === 1 ? 'Tu festival fue' : `${n} festivales.`);
    await expect(page.locator('.ra-cta')).toBeEnabled();
    await page.locator('.ra-cta').click();
    await expect.poll(() => page.evaluate(() => /** @type {any} */(window).__compartido)).toMatch(/^otrofestiv-mis-festivales\.png\|\d{5,}/);
    const m = await page.evaluate(() => {
      const c = (q) => document.querySelector('#recap-anual ' + q).getBoundingClientRect(), p = document.querySelector('#recap-anual .ra-p');
      const af = [...document.querySelectorAll('.ra-fests .ra-af')].map((e) => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight }));
      const caja = document.querySelector('.ra-fests');
      return { af, ancho: caja.clientWidth, alto: caja.clientHeight, sub: c('.ra-sub').top - caja.getBoundingClientRect().bottom, desborda: p.scrollHeight - p.clientHeight,
        entre: c('.ra-cta').top - c('.ra-sub').bottom, fin: innerHeight - c('.ra-cta').bottom };
    });
    expect(m.af.length).toBe(n);
    m.af.forEach((a, i) => {
      expect(a.w, 'se alcanza a ver').toBeGreaterThan(35);
      expect(a.x + a.w).toBeLessThanOrEqual(m.ancho + 1); expect(a.y + a.h).toBeLessThanOrEqual(m.alto + 1);
      m.af.slice(i + 1).forEach((b) => expect(a.x + a.w + 6 <= b.x || a.y + a.h + 6 <= b.y || b.x + b.w + 6 <= a.x || b.y + b.h + 6 <= a.y, 'separados').toBe(true));
    });
    expect(m.sub).toBeGreaterThan(4); expect(m.entre).toBeGreaterThan(10); expect(m.fin).toBeGreaterThan(0); expect(m.desborda).toBeLessThanOrEqual(1);
  });
}

test('RA7 — con «menos movimiento» nada avanza solo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page, dosFestivales().datos);
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('7 obras.');
  await page.waitForTimeout(6500);
  await expect(page.locator('#recap-anual')).toHaveAttribute('data-p', 'obras');
});

// La nube simulada: filas por festival; anota cada escritura en __subidas.
async function nube(page, filas) {
  await page.evaluate((fs_) => {
    window.__subidas = [];
    _sbUser = { id: 'u1', is_anonymous: false };
    const tabla = () => {
      let fest = null, op = null, fila = null;
      const q = {
        select: () => q, eq: (c, v) => { if (c === 'festival_id') fest = v; return q; }, in: () => Promise.resolve({ data: fs_, error: null }),
        maybeSingle: () => Promise.resolve(window.__sinRed ? { data: null, error: new Error('sin red') } : { data: fs_.find((f) => f.festival_id === fest) || null, error: null }),
        update: (r) => { op = 'update'; fila = r; return q; }, upsert: (r) => { op = 'upsert'; fila = r; return q; },
        then: (ok) => { window.__subidas.push({ op, fila }); return Promise.resolve({ error: null }).then(ok); },
      };
      return q;
    };
    _sb = { auth: { getSession: () => Promise.resolve({ data: { session: { user: _sbUser } } }) }, from: tabla };
  }, filas);
}

// Cuenta simulada: la nube entra por el mismo cliente (_sb) que usa la app.
test('RA8 — con cuenta: suma teléfono y nube, y al corregir sube solo vistas y notas', async ({ page }) => {
  const { b, datos } = dosFestivales(), t = obras('tiff2026', 6).slice(4);
  await abrir(page, datos, { entrar: false });
  const jardin = { festival_id: 'jardin2026', watched: [...b.map((f) => f.title), 'Vista en el iPad'], notwatched: null, watched_meta: meta(b), ratings: {}, saved_agenda: null, updated_at: '2026-10-01T00:00:00Z' };
  await nube(page, [jardin, { festival_id: 'tiff2026', watched: t.map((f) => f.title), notwatched: null, watched_meta: meta(t), ratings: {}, saved_agenda: null, updated_at: '2026-10-01T00:00:00Z' }]);
  await page.locator('#splash-recap').click();
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('9 obras.');
  for (let i = 0; i < 5 && !(await page.locator('#recap-anual[data-p="compartir"]').count()); i++) { await page.mouse.click(300, 60); await page.waitForTimeout(100); }
  await page.locator('[data-ra="corregir"]').click();
  await en(page, 'elegir');
  await expect(page.locator('[data-ra="cuenta"]')).toHaveCount(0);
  await page.locator('.ra-fila', { hasText: 'Jardín' }).click();
  await en(page, 'marcar');
  await expect(page.locator('.ra-h1')).toHaveText(/en el Festival de\s+Cine de\s+Jardín\?/);
  await page.locator('.ra-marca.on').first().click();
  await page.locator('[data-ra="ver"]').click();
  await en(page, 'obras');
  await expect(page.locator('#ra-cuenta')).toHaveText('8 obras.');
  const s = await page.evaluate(() => window.__subidas);
  expect(s.length).toBe(1);
  expect(s[0].op).toBe('update');
  expect(Object.keys(s[0].fila).sort(), 'ni Plan, ni Intereses, ni las notas que no se tocaron').toEqual(['notwatched', 'updated_at', 'watched', 'watched_meta']);
  expect(s[0].fila.watched.length, 'sale la desmarcada').toBe(b.length);
  expect(s[0].fila.watched, 'lo marcado en otro aparato sigue').toContain('Vista en el iPad');
});

test('RA10 — con cuenta y sin fila: se crea completa, con el Plan y los Intereses', async ({ page }) => {
  const b = obras('jardin2026', 4), plan = { schedule: [{ ...b[2], _title: b[2].title }] };
  await abrir(page, { jardin2026_watched: b.slice(0, 3).map((f) => f.title), jardin2026_wmeta: meta(b), jardin2026_wl: [b[3].title], jardin2026_saved: plan }, { entrar: false });
  await nube(page, []);
  await page.locator('#splash-recap').click();
  await en(page, 'obras');
  for (let i = 0; i < 4 && !(await page.locator('#recap-anual[data-p="calificar"]').count()); i++) { await sigue(page); await page.waitForTimeout(100); }
  const c = await page.locator('.ra-estrellas').first().boundingBox();
  await page.mouse.click(c.x + c.width * 0.75, c.y + c.height / 2);
  await page.locator('.ra-cta').click();
  await en(page, 'mejores');
  const s = await page.evaluate(() => window.__subidas);
  expect(s.map((x) => x.op)).toEqual(['upsert']);
  expect(s[0].fila.watchlist).toEqual([b[3].title]);
  expect(s[0].fila.saved_agenda.schedule.length).toBe(1);
  expect(Object.keys(s[0].fila.ratings).length).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('jardin2026_cloud_at'))).toBe(s[0].fila.updated_at);
});

test('RA11 — la subida falla: queda pendiente y sube al volver la señal, aun con el recap cerrado', async ({ page }) => {
  const b = obras('jardin2026', 3);
  await abrir(page, {}, { entrar: false });
  await nube(page, []);
  await page.locator('#splash-recap').click();
  await en(page, 'elegir');
  await page.locator('.ra-fila', { hasText: 'Jardín' }).click();
  await en(page, 'marcar');
  await page.locator('.ra-marca').first().click();
  await page.evaluate(() => { window.__sinRed = true; });
  await page.locator('.ra-x').click();
  await expect(page.locator('#recap-anual')).toHaveCount(0);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__subidas.length)).toBe(0);
  await page.evaluate(() => { window.__sinRed = false; window.dispatchEvent(new Event('online')); });
  await expect.poll(() => page.evaluate(() => window.__subidas.length)).toBe(1);
  expect(b.length).toBe(3);
});

test('RA12 — la sesión no contesta: se avisa y se cierra, no se cuenta a medias', async ({ page }) => {
  await abrir(page, dosFestivales().datos, { entrar: false });
  await page.evaluate(() => {
    localStorage.setItem('sb-prueba-auth-token', '{}');
    _sbUser = null; _sb = { auth: { getSession: () => new Promise(() => {}) } };
  });
  await page.locator('#splash-recap').click();
  await expect(page.locator('#prio-toast')).toBeVisible({ timeout: 12000 });
  await expect(page.locator('#recap-anual')).toHaveCount(0);
});

test('RA9 — «Entrar» abre la cuenta encima, y atrás cierra de a una capa', async ({ page }) => {
  await abrir(page, {});
  await en(page, 'elegir');
  expect((await page.locator('[data-ra="cuenta"]').boundingBox()).y, '«Entrar» a la vista sin bajar la lista').toBeLessThan(844);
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

// El nombre del festival no comparte renglón con la fecha: se leía cortado.
for (const id of ['jardin2026', 'festicineantioquia2026']) test(`RA13 — el día más largo: la fecha en un renglón y ${id} entero debajo`, async ({ page }) => {
  const todas = obras(id, 40), dia = todas.map((f) => f.day).find((d, _, a) => a.filter((x) => x === d).length >= 2);
  const o = todas.filter((f) => f.day === dia).slice(0, 4);
  await page.setViewportSize({ width: 360, height: 640 });
  await abrir(page, { [`${id}_watched`]: o.map((f) => f.title), [`${id}_wmeta`]: meta(o) });
  for (let i = 0; i < 6 && await page.locator('#recap-anual').getAttribute('data-p') !== 'dia'; i++) { await page.waitForTimeout(400); await page.mouse.click(300, 300); }
  await en(page, 'dia');
  const m = await page.locator('.ra-sub').evaluate((e) => {
    const r = document.createRange(); r.selectNodeContents(e.lastChild);
    return { fecha: e.querySelector('b').getClientRects().length, abajo: r.getBoundingClientRect().top >= e.querySelector('b').getBoundingClientRect().bottom - 4, renglones: r.getClientRects().length, sobra: e.scrollWidth - e.clientWidth };
  });
  expect(m).toEqual({ fecha: 1, abajo: true, renglones: 1, sobra: 0 });
  if (process.env.CAPS) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.CAPS}/dia-${id}.png` }); }
});

// La primera pantalla se entiende como parte de un recorrido: la línea corre desde el
// primer instante, aunque los catálogos tarden, y no pasa hasta tenerlos.
test('RA16 — la portada muestra el recorrido desde el arranque y espera a los datos', async ({ page }) => {
  let soltar; const listo = new Promise((s) => { soltar = s; });
  await abrir(page, dosFestivales().datos, { entrar: false });
  await page.route(/tiff-2026/, async (r) => { await listo; await r.continue(); });
  await page.locator('#splash-recap').click();
  await expect(page.locator('.ra-barras i')).toHaveCount(6);
  await expect(page.locator('.ra-barras i').first()).toHaveClass('corre');
  await expect(page.locator('.ra-barras')).toHaveClass(/espera/, { timeout: 5000 });
  await expect(page.locator('#recap-anual')).toHaveAttribute('data-p', 'portada');
  soltar();
  await en(page, 'obras');
  await expect(page.locator('.ra-barras')).not.toHaveClass(/espera/);
});

test('RA17 — con muchas obras la pantalla dura más', async ({ page }) => {
  const dura = async (n) => {
    const o = obras('tribeca2026', n);
    await page.evaluate(([w, m]) => { localStorage.setItem('tribeca2026_watched', w); localStorage.setItem('tribeca2026_wmeta', m); },
      [JSON.stringify(o.map((f) => f.title)), JSON.stringify(meta(o))]);
    await page.reload(); await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached' });
    await page.locator('#splash-recap').click(); await en(page, 'obras');
    if (process.env.CAPS && n > 9) { await page.mouse.move(200, 300); await page.waitForTimeout(6000); await page.screenshot({ path: `${process.env.CAPS}/muchas.png` }); }
    return page.locator('.ra-barras .corre').evaluate((e) => parseInt(e.style.getPropertyValue('--dura'), 10));
  };
  await abrir(page, {}, { entrar: false });
  const pocas = await dura(3), muchas = await dura(60);
  expect(pocas).toBeLessThan(6000);
  expect(muchas).toBeGreaterThan(9000);
});

// ── El aviso del 5 de enero ──
const DIC = '2026-12-23T12:00:00-05:00';
const conPlan = (id) => { const o = obras(id, 2); return { [`${id}_saved`]: { scenarioIdx: 0, schedule: o.map((f) => ({ ...f, _title: f.title })) } }; };
const puenteIOS = (page) => page.addInitScript(() => { window.__lotes = []; window.webkit = { messageHandlers: { notifications: { postMessage: (m) => window.__lotes.push(m) } } }; });
const delRecap = (page) => page.evaluate(() => window.__lotes.filter((m) => m.festival === 'recap-anual').pop());

test('RA18 — iPhone: con algo visto y un Plan ya avisado, queda programado; si no, la lista va vacía', async ({ page }) => {
  await puenteIOS(page);
  await abrir(page, conPlan('bogoshorts2026'), { sim: DIC, entrar: false });
  const m = await delRecap(page);
  expect(m.avisos).toHaveLength(1);
  expect(m.avisos[0]).toMatchObject({ title: 'Tu 2026 en festivales', body: 'Las obras que viste y los festivales a los que fuiste.', abrir: 'miplan', filtro: 'recap-anual' });
  expect(await page.evaluate((x) => { const d = new Date(x); return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]; }, m.avisos[0].at)).toEqual([2027, 0, 5, 10]);
  const con = async (datos, sim = DIC) => {
    await page.evaluate((d) => { localStorage.clear(); Object.entries(d).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); }, datos);
    await page.goto(`/?simTime=${encodeURIComponent(sim)}`);
    await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached' });
    return (await delRecap(page)).avisos.length;
  };
  expect(await con({}), 'sin nada visto').toBe(0);
  expect(await con(dosFestivales().datos), 'nunca tuvo avisos: no se le pide el permiso').toBe(0);
  expect(await con(conPlan('bogoshorts2026'), '2027-01-05T18:00:00-05:00'), 'ya pasó').toBe(0);
});

test('RA19 — Android: solo con el permiso ya dado, y nunca lo pide', async ({ page }) => {
  await page.addInitScript(() => {
    window.__cap = []; window.__permiso = 'granted';
    const anota = (n, r) => async (x) => { window.__cap.push([n, x]); return r && r(); };
    window.Capacitor = { isNativePlatform: () => true, Plugins: { App: { addListener: () => {} }, LocalNotifications: {
      checkPermissions: anota('check', () => ({ display: window.__permiso })), requestPermissions: anota('request', () => ({ display: 'granted' })),
      schedule: anota('schedule'), cancel: anota('cancel'), getPending: anota('pending', () => ({ notifications: [] })),
      addListener: (n, f) => { window.__tocar = f; } } } };
  });
  await abrir(page, dosFestivales().datos, { sim: DIC, entrar: false });
  await expect.poll(() => page.evaluate(() => window.__cap.map((c) => c[0]).join())).toBe('check,schedule');
  expect(await page.evaluate(() => window.__cap[1][1].notifications[0].id)).toBe(900001);
  await page.evaluate(async () => { window.__cap = []; window.__permiso = 'denied'; await (await import('/src/controller/aviso-recap.js')).programarAvisoRecap(); });
  expect(await page.evaluate(() => window.__cap.map((c) => c[0]).join())).toBe('check');
  await page.evaluate(() => window.__tocar({ notification: { extra: { abrir: 'miplan', filtro: 'recap-anual' } } }));
  await en(page, 'obras');
});

test('RA20 — tocar el aviso en iPhone abre el recap, y espera a que la cuenta esté lista', async ({ page }) => {
  await abrir(page, dosFestivales().datos, { entrar: false });
  const toca = () => page.evaluate(() => window.__otfAbrirAviso({ abrir: 'miplan', filtro: 'recap-anual' }));
  await page.evaluate(() => { window.__sbAntes = _sb; _sb = null; localStorage.setItem('sb-prueba-auth-token', '{}'); });
  expect(await toca()).toBe(false);
  await page.evaluate(() => { localStorage.removeItem('sb-prueba-auth-token'); _sb = window.__sbAntes; });
  expect(await toca()).toBe(true);
  await en(page, 'obras');
});
