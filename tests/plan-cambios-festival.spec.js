// @ts-check
// El Plan dice la verdad cuando el festival cambia algo (Juan, 26 dic 2026):
// otra sede, función cancelada, boleta que queda fuera; y la lista de Programa
// marca lo agendado. Casos reales: Miradas, FICDEH, MIDBO y BIFF.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

async function entrar(page, fest, reloj) {
  await page.addInitScript(() => { window.__lotes = []; window.__toasts = [];
    window.webkit = { messageHandlers: { notifications: { postMessage: m => window.__lotes.push(m) }, liveActivity: { postMessage: m => { window.__tarjeta = m; } } } };
    new MutationObserver(() => { const x = document.getElementById('prio-toast')?.textContent; if (x && window.__toasts.at(-1) !== x) window.__toasts.push(x); })
      .observe(document, { subtree: true, childList: true, characterData: true }); });
  await enterFestival(page, fest, reloj);
}
// Pone en el plan las funciones pedidas [{titulo, dia, hora, sede, cambios}] y lo cruza con el catálogo.
const plan = (page, fs) => page.evaluate(async fs => {
  const P = await import('/src/controller/persistence.js');
  const sch = fs.map(q => { const f = FILMS.find(x => x.title === q.titulo && x.day === q.dia && x.time === q.hora && (!q.sede || x.venue === q.sede));
    const { _cancelled, ...r } = f; return { ...r, _title: f.title, ...(q.cambios || {}) }; });
  state.set('savedAgenda', { scenarioIdx: 0, schedule: sch });
  P.sincronizarPlan(FILMS);
}, fs);
async function abrirPlan(page) {
  await page.evaluate(() => { const c = document.getElementById('city-sheet'); if (c?.classList.contains('open')) c.click(); switchMainNav('mnav-miplan'); showAgView(); });
  await expect(page.locator('#city-sheet.open')).toHaveCount(0);
  await page.waitForFunction(() => document.getElementById('ag-view')?.offsetParent !== null);
}
const avisos = (page, t) => page.evaluate(t => (window.__lotes.at(-1)?.avisos || []).filter(a => a.title === t).map(a => a.body), t);

const MUKI = { titulo: 'Mu-ki-ra', dia: '2026-11-08', hora: '11:00' }, DESEOS = 'Parque de los Deseos - Medellín';
test('PV1 — otra sede: la nueva a la vista, la vieja tachada, el aviso al lugar correcto y «Actualizar» la acepta', async ({ page }) => {
  await entrar(page, 'miradas2026', '2026-11-08T08:00:00-05:00');
  await plan(page, [{ ...MUKI, cambios: { venue: DESEOS } }]);
  await abrirPlan(page);
  const fila = page.locator('.mplan-row', { hasText: 'Mu-ki-ra' });
  await expect(fila.locator('.notice-badge')).toHaveText('OTRA SEDE');
  await expect(fila.locator('.mplan-rvenue s')).toHaveText('Parque de los Deseos');
  await expect(fila.locator('.mplan-rvenue').last()).toContainText('Comfama Aranjuez');
  await expect.poll(() => avisos(page, 'Mu-ki-ra')).toEqual([expect.stringContaining('Comfama Aranjuez')]);
  expect(await fila.evaluate(el => [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > innerWidth).length)).toBe(0);
  await fila.locator('.mplan-fix').click();
  await expect(page.locator('.mplan-fix')).toHaveCount(0);
  const e = await page.evaluate(() => savedAgenda.schedule[0]);
  expect(e.venue).toContain('Comfama'); expect(e._antesSede).toBeUndefined();
});

test('PV2 — otra ciudad: no se muda sola; la fila lo dice y «Actualizar» lleva a la función correcta', async ({ page }) => {
  await entrar(page, 'ficdeh2026', '2026-08-13T08:00:00-05:00');
  const IB = 'Centro Cultural Panóptico de Ibagué - Ibagué', BO = 'Biblioteca Pública La Victoria - Bogotá';
  await plan(page, [{ titulo: 'La independencia', dia: '2026-08-13', hora: '14:00', sede: IB, cambios: { venue: 'Universidad Minuto de Dios - Bogotá' } }]);
  expect(await page.evaluate(() => savedAgenda.schedule[0].venue)).toContain('Minuto de Dios');
  await abrirPlan(page);
  const fila = page.locator('.mplan-row', { hasText: 'La independencia' });
  await expect(fila.locator('.notice-badge')).toHaveText('OTRA SEDE');
  await expect(fila.locator('.mplan-rvenue').last()).toContainText('Ibagué');
  await fila.locator('.mplan-fix').click();
  await expect.poll(() => page.evaluate(() => savedAgenda.schedule.map(s => s.venue))).toEqual([IB]);
  expect(BO).not.toBe(IB);
});

const ALMAS = { titulo: 'Las almas ni los ojos', dia: '2026-10-30', hora: '10:00' };
test('PV3 — cancelada: se dice una vez, no suena, no va en la tarjeta y no cuenta como vista', async ({ page }) => {
  await entrar(page, 'midbo2026', '2026-10-30T09:15:00-05:00');
  await plan(page, [ALMAS]);
  await expect.poll(() => page.evaluate(() => window.__toasts)).toContain('Se canceló Las almas ni los ojos');
  await expect.poll(() => page.evaluate(() => window.__lotes.length)).toBeGreaterThan(0);
  expect(await avisos(page, ALMAS.titulo)).toEqual([]);
  expect(await page.evaluate(() => window.__tarjeta?.item ?? null)).toBeNull();
  // la nube trae el plan sin el sello: no se repite el aviso (sale a los 0,6 s)
  await page.evaluate(() => { document.getElementById('prio-toast').textContent = ''; window.__toasts = []; });
  await page.evaluate(() => { document.getElementById('prio-toast').style.opacity = '0'; });
  await plan(page, [ALMAS]);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__toasts.filter(x => x.startsWith('Se canceló')))).toEqual([]);
  const vista = await page.evaluate(async () => { _simTime = '2026-10-31T09:00:00-05:00'; return (await import('/src/domain/film.js')).effectiveWatched().has('Las almas ni los ojos'); });
  expect(vista).toBe(false);
});

test('PV4 — lo cancelado no sale en la imagen compartida ni en el calendario', async ({ page }) => {
  await entrar(page, 'midbo2026', '2026-10-30T09:15:00-05:00');
  const viva = await page.evaluate(() => { const f = FILMS.find(x => x.day === '2026-10-31' && x.time && !x._cancelled && !x.info && x.title.length < 25); return { titulo: f.title, dia: f.day, hora: f.time }; });
  await plan(page, [ALMAS, viva]);
  const r = await page.evaluate(async () => {
    const S = await import('/src/controller/share.js'), txt = [], ics = [];
    const o = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (x, ...a) { txt.push(String(x)); return o.call(this, x, ...a); };
    delete window.webkit; const B = window.Blob;
    window.Blob = class extends B { constructor(p, q) { super(p, q); if (/calendar/.test(q?.type || '')) ics.push(p.join('')); } };
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
    await S.sharePlan(true); await S.exportICS();
    return { txt: txt.join(' '), ics: ics.join('') };
  });
  expect(r.txt).toContain(viva.titulo.split(' ')[0]); expect(r.txt).not.toContain('Las almas');
  expect(r.ics).toContain('BEGIN:VEVENT'); expect(r.ics).not.toContain('Las almas');
});

const GRADIVA = { titulo: 'La Gradiva', dia: '2026-10-10', hora: '14:30' };
test('PV5 — la lista de Programa marca lo agendado, también con la ficha abierta', async ({ page }) => {
  await entrar(page, 'biff2026', '2026-10-10T09:00:00-05:00');
  await page.evaluate(() => { state.set('savedAgenda', null); });
  await page.evaluate(async () => { const c = document.getElementById('city-sheet'); if (c?.classList.contains('open')) c.click(); switchMainNav('mnav-cartelera'); activeDay = '2026-10-10'; showDayView('2026-10-10'); });
  const fila = page.locator('.plist-item', { hasText: 'La Gradiva' }).first();
  await expect(fila).toBeVisible();
  await expect(page.locator('.plist-item.in-plan')).toHaveCount(0);
  await fila.locator('.plist-title').click();
  await expect(page.locator('#pel-sheet.open')).toBeVisible();
  await plan(page, [GRADIVA]);
  await expect(page.locator('.plist-item.in-plan')).toHaveCount(1);
  await expect(page.locator('.plist-item.in-plan .plist-enplan')).toHaveText('En tu Plan');
  await page.evaluate(() => state.set('savedAgenda', null));
  await expect(page.locator('.plist-item.in-plan')).toHaveCount(0);
});

test('PV6 — buscar país sin tilde encuentra lo mismo que con tilde', async ({ page }) => {
  await entrar(page, 'biff2026', '2026-10-10T09:00:00-05:00');
  const [sin, con] = await page.evaluate(async () => { const O = await import('/src/controller/overlays.js'); return ['mexico', 'México'].map(q => O._searchAll(q).map(x => x.title).sort()); });
  expect(sin.length).toBeGreaterThan(5); expect(sin).toEqual(con);
});

test('PV7 — reemplazar el Plan nombra la boleta que queda fuera, y solo esa', async ({ page }) => {
  await entrar(page, 'biff2026', '2026-10-09T09:00:00-05:00');
  await plan(page, [GRADIVA]);
  const modal = async boleta => page.evaluate(async boleta => {
    const H = await import('/src/controller/handlers.js');
    const otra = FILMS.find(f => f.day === '2026-10-11' && f.time && f.title !== 'La Gradiva' && !f.info);
    state.set('ticketed', new Set(boleta ? ['La Gradiva|2026-10-10|14:30'] : []));
    cachedResult = { scenarios: [{ schedule: [{ ...otra, _title: otra.title }], excluded: [] }], currentIdx: 0 };
    H.saveCurrentScenario();
    return document.querySelector('.conflict-modal-body').innerText;
  }, boleta);
  expect(await modal(true)).toContain('Tenés boleta para La Gradiva (sáb 10, 14:30) y esta opción no la incluye.');
  expect(await modal(false)).not.toContain('boleta');
});

test('PV8 — otra ciudad con choque: «Reemplazar» no deja la función dos veces', async ({ page }) => {
  await entrar(page, 'ficdeh2026', '2026-08-13T08:00:00-05:00');
  const IB = 'Centro Cultural Panóptico de Ibagué - Ibagué';
  await plan(page, [{ titulo: 'La independencia', dia: '2026-08-13', hora: '14:00', sede: IB, cambios: { venue: 'Sede que ya no existe - Bogotá' } }]);
  const vecina = await page.evaluate(() => { const f = FILMS.find(x => x.day === '2026-08-13' && x.time === '14:00' && x.title !== 'La independencia' && /Bogotá/.test(x.venue)) || FILMS.find(x => x.day === '2026-08-13' && x.time === '16:00' && /Bogotá/.test(x.venue));
    const a = savedAgenda; state.set('savedAgenda', { ...a, schedule: [...a.schedule, { ...f, _title: f.title }] }); return f.title; });
  expect(await page.evaluate(() => savedAgenda.schedule[0].venue)).toContain('ya no existe');
  await abrirPlan(page);
  const fila = page.locator('.mplan-row', { hasText: 'La independencia' });
  await expect(fila.locator('.mplan-rvenue s')).toHaveText('Sede que ya no existe');
  await fila.locator('.mplan-fix').click();
  await expect(page.locator('#conflict-sheet.open')).toBeVisible();
  await page.evaluate(() => { [...document.querySelectorAll('#conflict-sheet button')].find(b => b.onclick && b.onclick.name === 'confirmConflictReplace').click(); });
  await expect.poll(() => page.evaluate(() => savedAgenda.schedule.map(s => s._title + '|' + s.venue))).toEqual(['La independencia|' + IB]);
  expect(vecina).toBeTruthy();
});

test('PV9 — el aviso de cancelada espera a que se vaya el que está en pantalla', async ({ page }) => {
  await entrar(page, 'midbo2026', '2026-10-30T09:15:00-05:00');
  await page.evaluate(async () => (await import('/src/view/feedback.js')).showToast('Otro aviso', 'info', 2500));
  await plan(page, [ALMAS]);
  await page.waitForTimeout(1200);
  await expect(page.locator('#prio-toast')).toHaveText('Otro aviso');
  await expect(page.locator('#prio-toast')).toHaveText('Se canceló Las almas ni los ojos', { timeout: 4000 });
});
