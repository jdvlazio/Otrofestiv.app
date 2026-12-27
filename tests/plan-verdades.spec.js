// @ts-check
// plan-verdades.spec.js — cinco fallas reproducidas el 26 dic 2026: se ofrecían
// funciones canceladas, la obra retirada del festival seguía como si nada, nadie decía
// para qué función era la boleta, «Gratis» + ciudad mezclaba funciones, e Intereses
// contaba canceladas y nunca avisaba el choque.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

const D30 = '2026-10-30', HP = 'Hombres perdidos', CARTAS = 'Cartas a mis padres muertos', CIERTA = 'De cierta manera';
const entrar = (page, h = '09:00') => enterFestival(page, 'midbo2026', `2026-10-30T${h}:00-05:00`);
// Plan con las obras dadas (función del 30 oct); `retira` saca la obra del catálogo entero.
const armar = (page, titulos, retira) => page.evaluate(async ([D30, titulos, retira]) => {
  const P = await import('/src/controller/persistence.js');
  const { FESTIVAL_CONFIG } = await import('/src/config.js');
  const f = t => FILMS.find(x => x.title === t && x.day === D30);
  state.set('savedAgenda', { schedule: titulos.map(t => ({ ...f(t), _title: t })).sort((a, b) => a.time.localeCompare(b.time)) });
  if (retira) {
    const sin = FILMS.filter(x => x.title !== retira);
    FESTIVAL_CONFIG.midbo2026._todasLasFunciones = sin;
    state.set('FILMS', sin);
  }
  P.sincronizarPlan(FILMS, true);
  switchMainNav('mnav-miplan'); showAgView();
}, [D30, titulos, retira]);
const fila = (page, t) => page.locator('.mplan-row', { hasText: t });

test('VP1 — una cancelada no vuelve como Restaurar, ni se descubre, ni llena el hueco', async ({ page }) => {
  await entrar(page);
  await armar(page, [HP, CARTAS]);
  await expect(fila(page, HP).locator('.notice-badge')).toHaveText('CANCELADA');
  await fila(page, HP).locator('.mplan-fix').click();
  const s = await page.evaluate(async () => {
    const A = await import('/src/view/agenda.js'), F = await import('/src/domain/festival.js');
    const todas = Object.values(A.getSuggestions()).flat();
    const con = todas.find(x => !x._isFromWL && !x._isRestored);
    const antes = todas.length;
    FILMS.filter(f => f.title === con.title).forEach(f => { f.by_invitation = true; });
    const despues = Object.values(A.getSuggestions()).flat();
    const h = F._gapSuggestion('2026-10-30', 0, 1500);
    if (h) h._cancelled = true;
    const h2 = F._gapSuggestion('2026-10-30', 0, 1500);
    return { antes, malas: despues.filter(x => x._cancelled || x.by_invitation).length, hp: todas.some(x => x.title === 'Hombres perdidos' && x.day === '2026-10-30'), h: !!h, h2: h2 !== h };
  });
  expect(s.antes).toBeGreaterThan(0);
  expect(s).toMatchObject({ malas: 0, hp: false, h: true, h2: true });
});

test('VP2 — la próxima salta la cancelada; si hoy no queda otra, no se anuncia nada', async ({ page }) => {
  await entrar(page, '12:00');
  await armar(page, [HP, CARTAS]);
  await expect(page.locator('.ctx-next-title')).toContainText(CARTAS);
  await armar(page, [HP]);
  await expect(page.locator('.mplan-row')).toHaveCount(1);
  await expect(page.locator('.ctx-next-title')).toHaveCount(0);
});

test('VP3 — obra retirada: se marca con su afiche, el bloque se atenúa, no suena y «Buscar reemplazo» la saca', async ({ page }) => {
  await page.addInitScript(() => { window.__lotes = []; window.webkit = { messageHandlers: { notifications: { postMessage: m => window.__lotes.push(m) } } }; });
  await entrar(page, '12:00');
  const afiche = await page.evaluate(t => FILMS.find(f => f.title === t).poster, CARTAS);
  await armar(page, [CARTAS, CIERTA], CARTAS);
  const r = fila(page, CARTAS);
  await expect(r.locator('.notice-badge')).toHaveText('RETIRADA');
  await expect(r.locator('.mplan-t1')).toHaveClass(/mp-void-t/);
  await expect(r.locator('.mplan-fix')).toHaveText('Buscar reemplazo');
  expect(await r.locator('img').first().getAttribute('src')).toContain(afiche);
  await expect(r.locator('.meta-badge')).toHaveCount(0);
  await expect(page.locator('.mplan-warn-row')).toHaveCount(0);
  await expect(page.locator('.ctx-next-title')).toContainText(CIERTA);
  const b = page.locator('.mplan-col-mobile .mplan-wk-block', { hasText: CARTAS });
  await expect(b).toHaveCSS('opacity', '0.5');
  await expect(b.locator('.mplan-wk-time')).toHaveCSS('text-decoration-line', 'line-through');
  // Ni el recordatorio ni la próxima cuentan con ella, y en su horario no está «en curso».
  await page.waitForFunction(() => window.__lotes.length > 0);
  const av = await page.evaluate(async T => {
    const S = await import('/src/domain/festival.js'), l = JSON.stringify(window.__lotes.at(-1));
    return { suena: l.includes(T), otra: l.includes('De cierta manera'), hero: JSON.stringify(S._getFestivalPhase()).includes(T) };
  }, CARTAS);
  expect(av).toEqual({ suena: false, otra: true, hero: false });
  await page.evaluate(() => { _simTime = '2026-10-30T16:20:00-05:00'; showAgView(); });
  await expect(b).toHaveCSS('opacity', '0.5');
  await expect(b).not.toHaveClass(/mp-now/);
  await expect(r).not.toContainText('En curso');
  await page.evaluate(() => { _simTime = '2026-10-30T12:00:00-05:00'; showAgView(); });
  const otra = page.locator('.mplan-col-mobile .mplan-wk-block', { hasText: CIERTA });
  await expect(otra).toHaveCSS('opacity', '1');
  await r.locator('.mplan-fix').click();
  await expect(fila(page, CARTAS)).toHaveCount(0);
  await expect(page.locator('.suggestion-item, .sug-item', { hasText: CARTAS })).toHaveCount(0);
});

test('VP4 — el sello de retirada: no sobre lo ya visto, no por apagar Prensa, y se va si la obra vuelve', async ({ page }) => {
  await entrar(page, '12:00');
  const s = await page.evaluate(async ([D30, T]) => {
    const P = await import('/src/controller/persistence.js'), { FESTIVAL_CONFIG } = await import('/src/config.js');
    const e = { ...FILMS.find(x => x.title === T && x.day === D30), _title: T }, sin = FILMS.filter(x => x.title !== T), c = FESTIVAL_CONFIG.midbo2026;
    const prueba = (entrada, films, todas, alDia = true) => { c._todasLasFunciones = todas; state.set('savedAgenda', { schedule: [entrada] }); P.sincronizarPlan(films, alDia); return !!savedAgenda.schedule[0]._retirada; };
    return [prueba(e, sin, sin), prueba({ ...e, time: '09:00' }, sin, sin), prueba({ ...e, time: '09:00', _retirada: true }, sin, sin), prueba(e, sin, FILMS), prueba({ ...e, _retirada: true }, FILMS, FILMS),
      // Catálogo viejo (copia guardada o nube): no pone el sello, pero lo conserva.
      prueba(e, sin, sin, false), prueba({ ...e, _retirada: true }, sin, sin, false)];
  }, [D30, CARTAS]);
  expect(s).toEqual([true, false, true, false, false, false, true]);
});

test('VP5 — «Ya está en tu Plan» dice para cuándo es la boleta, y solo si hay boleta', async ({ page }) => {
  await enterFestival(page, 'bogoshorts2026', '2026-12-03T09:00:00-05:00');
  const abrir = boleta => page.evaluate(async boleta => {
    const H = await import('/src/controller/handlers.js');
    const T = [...new Set(FILMS.map(f => f.title))].find(t => { const x = FILMS.filter(f => f.title === t && f.time && !f.info && !f.is_recurring); return x.length > 1 && x[0].day !== x[1].day; });
    const [a, b] = FILMS.filter(f => f.title === T);
    state.set('savedAgenda', { schedule: [{ ...a, _title: T }] });
    state.set('ticketed', new Set(boleta ? [`${T}|${a.day}|${a.time}`] : []));
    H.addSuggestion(T, b.day, b.time);
    return a.time;
  }, boleta);
  const hora = await abrir(true);
  const l = page.locator('.cm-boleta.ambar');
  await expect(l).toHaveText(new RegExp(`^Tu boleta es para [A-ZÁÉ]{3}.* · ${hora}\\.$`));
  await expect(page.locator('.conflict-modal-hdr')).toHaveText('Ya está en tu Plan');
  await page.getByText('Cancelar', { exact: true }).last().click();
  await page.waitForTimeout(400);
  await abrir(false);
  await expect(page.locator('.conflict-modal-hdr')).toHaveText('Ya está en tu Plan');
  await expect(l).toHaveCount(0);
});

test('VP6 — Gratis y ciudad se cumplen en la misma función', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-13T09:00:00-05:00');
  const r = await page.evaluate(async () => {
    const V = await import('/src/view/programa.js'), H = await import('/src/view/helpers.js');
    const ver = c => { activeDay = 'all'; activeSec = '__gratis'; activeVenue = 'city:' + c; V.renderPeliculaView();
      return { t: [...document.querySelectorAll('#grid .poster-card')].map(x => x.dataset.title).sort(), vacio: document.getElementById('grid').textContent }; };
    const real = c => [...new Set(FILMS.filter(f => f.is_free === true && H.venueMatches(f.venue, 'city:' + c)).map(f => f.title))].sort();
    return { tunja: ver('Tunja'), bog: ver('Bogotá').t, bogReal: real('Bogotá'), tunjaReal: real('Tunja') };
  });
  expect(r.tunjaReal).toEqual([]);
  expect(r.tunja.t).toEqual([]);
  expect(r.tunja.vacio).toContain('Sin obras para este filtro');
  expect(r.bog.length).toBeGreaterThan(0);
  expect(r.bog).toEqual(r.bogReal);
});

test('VP7 — Intereses: ni día ni sede de una cancelada, y avisa el choque solo si no queda función libre', async ({ page }) => {
  await entrar(page);
  await armar(page, [CARTAS]);
  const ver = () => page.evaluate(async () => { state.set('watchlist', new Set(['Hombres perdidos', 'De cierta manera', 'Cartas a mis padres muertos'])); switchMainNav('mnav-seleccion'); showAgView(); });
  await ver();
  const it = t => page.locator('.int-item', { hasText: t });
  await expect(it(HP).locator('.pelicula-day')).toHaveCount(1);
  expect(await it(HP).locator('.pelicula-day').getAttribute('data-day')).toBe('2026-11-01');
  await expect(it(HP).locator('.int-item-meta')).toContainText('Cinemateca');
  const libres = await page.evaluate(t => FILMS.filter(f => f.title === t).length, CIERTA);
  await page.evaluate(t => { state.set('FILMS', FILMS.filter(f => f.title !== t || f.day === '2026-10-30')); }, CIERTA);
  await ver();
  await expect(it(CIERTA).locator('.int-item-conflict')).toContainText(`Conflicto con ${CARTAS}`);
  await expect(page.locator('.int-item', { has: page.locator(`[data-title="${CARTAS}"]`) }).locator('.int-item-conflict')).toHaveCount(0);
  // Con otra función libre, no se avisa.
  await page.evaluate(t => { const f = FILMS.find(x => x.title === t); state.set('FILMS', [...FILMS, { ...f, id: 'zz', day: '2026-11-01', time: '09:00', day_order: 99 }]); }, CIERTA);
  await ver();
  await expect(it(CIERTA).locator('.int-item-conflict')).toHaveCount(0);
  // Cancelada la última: se dice, y no «Ya pasó».
  await page.evaluate(t => { FILMS.filter(f => f.title === t).forEach(f => { f._cancelled = true; }); }, HP);
  await ver();
  await expect(it(HP).locator('.notice-badge')).toHaveText('CANCELADA');
  expect(libres).toBeGreaterThan(0);
});

test('VP8 — la lista de obras marca CANCELADA solo si no queda ninguna viva', async ({ page }) => {
  await entrar(page);
  const leer = () => page.evaluate(async T => {
    activeDay = 'all'; activeSec = 'all'; activeVenue = 'all'; programaViewMode = 'list';
    const V = await import('/src/view/programa.js'); V._renderProgramaContent();
    const x = [...document.querySelectorAll('#programa-list .plist-item')].filter(e => e.dataset.title === T);
    return { n: x.length, canc: x.some(e => e.querySelector('.notice-badge')), dias: x.flatMap(e => [...e.querySelectorAll('.pelicula-day')].map(d => d.dataset.day)) };
  }, HP);
  expect(await leer()).toEqual({ n: 1, canc: false, dias: ['2026-11-01'] });
  await page.evaluate(t => { FILMS.filter(f => f.title === t).forEach(f => { f._cancelled = true; }); }, HP);
  expect(await leer()).toMatchObject({ n: 1, canc: true });
});

test('VP10 — con copia vieja, una obra que el teléfono no conoce no sale RETIRADA', async ({ page }) => {
  await entrar(page, '12:00');
  await armar(page, [CARTAS, CIERTA]);
  const s = await page.evaluate(async ([T]) => {
    const L = await import('/src/controller/loader.js'), { FESTIVAL_CONFIG } = await import('/src/config.js');
    const c = FESTIVAL_CONFIG.midbo2026; c.films = c.films.filter(f => f.title !== T);
    const ver = () => !!savedAgenda.schedule.find(x => x._title === T)._retirada;
    L.publicarCatalogo('midbo2026', c); const vieja = ver();
    c._alDia = true; L.publicarCatalogo('midbo2026', c);
    return [vieja, ver()];
  }, [CARTAS]);
  expect(s).toEqual([false, true]);
});

test('VP11 — una actividad sin hora fija que se retira también se marca y tiene salida', async ({ page }) => {
  await entrar(page, '09:00');
  const T = await page.evaluate(() => { const f = FILMS.find(x => x.info); const d = FESTIVAL_DATES[f.day]; _simTime = d + 'T06:00:00-05:00'; return f.title; });
  await page.evaluate(T => { const f = FILMS.find(x => x.title === T); state.set('savedAgenda', { schedule: [{ ...f, _title: T, _retirada: true }] }); state.set('FILMS', FILMS.filter(x => x.title !== T)); switchMainNav('mnav-miplan'); showAgView(); }, T);
  const r = page.locator('.mp-abierta-row');
  await expect(r.locator('.notice-badge')).toHaveText('RETIRADA');
  await expect(page.locator('.mplan-col-mobile .mplan-wk-open.mp-void').first()).toBeVisible();
  await r.locator('.mplan-fix').click();
  await expect(r).toHaveCount(0);
});

test('VP12 — con una función en pie, la cancelada no hace pasar a la obra por el filtro', async ({ page }) => {
  await entrar(page);
  const n = await page.evaluate(async T => {
    const V = await import('/src/view/programa.js'), c = FILMS.find(f => f.title === T && f._cancelled);
    activeDay = 'all'; activeSec = 'all'; activeVenue = c.venue; V.renderPeliculaView();
    return [...document.querySelectorAll('#grid .poster-card')].filter(x => x.dataset.title === T).length;
  }, HP);
  expect(n).toBe(0);
});

test.describe('reabrir', () => {
// Sin service worker: si no, la segunda carga sale de su copia y no del programa nuevo.
test.use({ serviceWorkers: 'block' });
test('VP9 — de punta a punta: el festival publica sin la obra, y al reabrir el Plan lo dice', async ({ page }) => {
  await entrar(page, '12:00');
  await armar(page, [CARTAS, CIERTA]);
  await page.evaluate(() => saveSavedAgenda());
  await page.route('**/festivals/midbo-2026*.json*', async r => {
    const res = await r.fetch(), d = await res.json();
    d.films = d.films.filter(f => f.title !== CARTAS);
    await r.fulfill({ response: res, json: d });
  });
  await entrar(page, '12:00'); // el reloj viaja en la dirección: el sello se decide al cargar
  await page.evaluate(() => { switchMainNav('mnav-miplan'); showAgView(); });
  await expect(fila(page, CARTAS).locator('.notice-badge')).toHaveText('RETIRADA');
  await expect(fila(page, CIERTA).locator('.notice-badge')).toHaveCount(0);
});
});
