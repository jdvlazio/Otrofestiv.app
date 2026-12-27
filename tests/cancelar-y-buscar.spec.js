// @ts-check
// cancelar-y-buscar.spec.js — cinco fallas reproducidas el 26 dic 2026: cancelar un
// cambio borraba la función vieja, la prioridad quitada volvía al reabrir, el
// buscador perdía el lugar (y «Atrás» no lo cerraba), el aviso nombraba una sola de
// las que salían, y la búsqueda cortaba en 5 sin decirlo.
const { test, expect } = require('@playwright/test');
const { enterFestival, reentrar } = require('./helpers');

const planTIFF = page => page.evaluate(async () => {
  const f = t => FILMS.find(x => x.title === t && x.day === '2026-09-11');
  state.set('savedAgenda', { schedule: ['Trash Mountain', "The Secret Lives of Baba Segi's Wives"].map(t => ({ ...f(t), _title: t })) });
  saveSavedAgenda(); switchMainNav('mnav-miplan'); showAgView();
  const H = await import('/src/controller/handlers.js');
  const n = f('The Remotes'); H.confirmReplace('Trash Mountain', n.title, n.day, n.time, false);
});
const plan = page => page.evaluate(() => savedAgenda.schedule.map(s => s._title).sort());

test('CB1 — cancelar en la hoja de choque deja el Plan y los Intereses como estaban', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-11T17:00:00-04:00');
  await planTIFF(page); await page.waitForTimeout(150);
  await page.locator('#replace-ok').click();
  await expect(page.locator('#conflict-sheet')).toHaveClass(/open/);
  await page.locator('.conflict-btn-cancel').click();
  expect(await plan(page)).toEqual(["The Secret Lives of Baba Segi's Wives", 'Trash Mountain']);
  expect(await page.evaluate(() => watchlist.has('The Remotes'))).toBe(false);
});

test('CB2 — «Agendar» en la hoja saca la reemplazada y la que choca, y suma la nueva a Intereses', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-11T17:00:00-04:00');
  await planTIFF(page); await page.waitForTimeout(150);
  await page.locator('#replace-ok').click(); await page.waitForTimeout(400);
  await page.locator('#cs-replace-btn').click();
  expect(await plan(page)).toEqual(['The Remotes']);
  expect(await page.evaluate(() => watchlist.has('The Remotes'))).toBe(true);
});

const D30 = '2026-10-30', SALEN = ['De cierta manera', 'Programa 1: Materias Insumisas'], NUEVA = 'Cartas a mis padres muertos';
const midbo = (page, enPlan) => page.evaluate(async ([D30, SALEN, NUEVA, enPlan]) => {
  const f = t => FILMS.find(x => x.title === t && x.day === D30), sch = SALEN.map(t => ({ ...f(t), _title: t })), n = f(NUEVA);
  const H = await import('/src/controller/handlers.js');
  state.set('watchlist', new Set([...SALEN, NUEVA]));
  if (enPlan) { state.set('savedAgenda', { schedule: sch }); H.addSuggestion(NUEVA, n.day, n.time); }
  else { cachedResult = { scenarios: [{ schedule: sch, excluded: [NUEVA] }], currentIdx: 0 }; H.forceInclude(NUEVA); }
}, [D30, SALEN, NUEVA, enPlan]);

test('CB3 — en Planear el aviso nombra todas las que salen, y todas pasan a No incluidas', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await midbo(page, false); await page.waitForTimeout(150);
  await expect(page.locator('.conflict-modal-hdr')).toHaveText('¿Reemplazar 2 funciones?');
  await expect(page.locator('.conflict-modal-body')).toHaveText(`Quitar ${SALEN[0]} y ${SALEN[1]}, y agregar ${NUEVA} al Plan.`);
  await page.locator('#replace-ok').click();
  const s = await page.evaluate(() => { const c = cachedResult.scenarios[0]; return { sch: c.schedule.map(x => x._title), exc: [...c.excluded].sort() }; });
  expect(s.sch).toEqual([NUEVA]);
  expect(s.exc).toEqual(SALEN);
});

test('CB4 — en Mi Plan la hoja muestra las dos que chocan, cabe en pantalla, y Agendar saca las dos', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await midbo(page, true); await page.waitForTimeout(600);
  await expect(page.locator('#conflict-sheet .conflict-card.existing .conflict-name')).toHaveText(SALEN);
  expect(await page.evaluate(() => document.getElementById('conflict-sheet').getBoundingClientRect().top)).toBeGreaterThan(0);
  await page.locator('#cs-replace-btn').click();
  expect(await plan(page)).toEqual([NUEVA]);
  // la siguiente hoja, de un solo choque, no hereda la tarjeta de más
  await page.evaluate(async d => { const S = await import('/src/controller/sheets-controller.js'); const f = FILMS.find(x => x.title === 'De cierta manera' && x.day === d); S.openConflictSheet(f.title, f, savedAgenda.schedule[0]); }, D30);
  await expect(page.locator('#conflict-sheet .conflict-card.existing')).toHaveCount(1);
});

for (const enPlan of [false, true]) test(`CB5 — una prioridad que quitás no vuelve al reabrir (${enPlan ? 'en el Plan' : 'fuera del Plan'})`, async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await page.evaluate(async enPlan => {
    const H = await import('/src/controller/handlers.js'), P = await import('/src/controller/persistence.js');
    const f = FILMS.find(x => x.title === 'Muchedumbre'); H.togglePriority(f.title);
    if (enPlan) { state.set('savedAgenda', { schedule: [{ ...f, _title: f.title }] }); saveSavedAgenda(); }
    H.toggleWL(f.title);
    if (enPlan) { await new Promise(r => setTimeout(r, 150)); document.querySelector('.conflict-modal-btn.confirm').click(); }
    P.loadState();
  }, enPlan);
  expect(await page.evaluate(() => [watchlist.has('Muchedumbre'), prioritized.has('Muchedumbre')])).toEqual([false, false]);
});

test('CB6 — cerrar el buscador te devuelve a tu lugar; «Atrás» lo cierra; elegir un día no', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-10T09:15:00-05:00');
  const y = () => page.evaluate(() => Math.round(scrollY));
  await page.evaluate(() => scrollTo(0, 1500)); await page.waitForTimeout(200);
  const antes = await y(); expect(antes).toBeGreaterThan(1000);
  await page.locator('#hdr-search-icon').click(); await page.waitForTimeout(250);
  await page.locator('.search-cancel').click(); await page.waitForTimeout(300);
  expect(Math.abs(await y() - antes)).toBeLessThan(3);
  await page.locator('#hdr-search-icon').click(); await page.waitForTimeout(250);
  await page.goBack(); await page.waitForTimeout(300);
  await expect(page.locator('#search-overlay')).toBeHidden();
  expect(Math.abs(await y() - antes)).toBeLessThan(3);
  await page.locator('#hdr-search-icon').click();
  await page.locator('#search-input').fill('lunes');
  await page.locator('[data-action="searchDay"]').first().click(); await page.waitForTimeout(500);
  expect(await y()).toBeLessThan(200);
});

test('CB7 — «Atrás» cierra también la cuenta y el Plan confirmado', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  const r = await page.evaluate(async () => {
    const S = await import('/src/controller/sheets-controller.js'), V = await import('/src/view/sheets.js'), w = ms => new Promise(r => setTimeout(r, ms));
    const o = []; V.openAuthSheet(); await w(100); o.push(S._closeTopSheet()); await w(400);
    S.openPlanConfirm([{ ...FILMS[0], _title: FILMS[0].title }]); await w(100); o.push(S._closeTopSheet()); await w(400);
    o.push(S._closeTopSheet()); return o;
  });
  expect(r, 'dos cerradas y después nada abierto').toEqual([true, true, false]);
});

test('CB8 — la búsqueda dice cuántas hay y las muestra todas; al escribir otra cosa vuelve el corte', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await page.locator('#hdr-search-icon').click();
  await page.locator('#search-input').fill('colombia');
  const obras = page.locator('[data-action="searchOpenFilm"],[data-action="searchOpenCorto"]');
  await expect(obras).toHaveCount(5);
  await expect(page.locator('.search-todas')).toHaveText('Ver las 64 obras');   // desde el 27 dic 2026 también los cortos de Colombia
  await page.locator('.search-todas').click();
  await expect(obras).toHaveCount(64);
  await expect(page.locator('.search-todas')).toHaveCount(0);
  await expect(page.locator('[data-action="searchVenue"]').first()).toBeAttached();
  await page.locator('#search-input').fill('colombi');
  await expect(page.locator('.search-todas')).toHaveCount(1);
  await page.locator('#search-input').fill('muchedumbre');
  await expect(page.locator('.search-todas')).toHaveCount(0);
});

test('CB9 — cancelar el choque al agendar desde la ficha no suma la obra a Intereses', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  const r = await page.evaluate(async ([D30, SALEN, NUEVA]) => {
    const f = t => FILMS.find(x => x.title === t && x.day === D30), n = f(NUEVA);
    state.set('watchlist', new Set(SALEN)); state.set('savedAgenda', { schedule: SALEN.map(t => ({ ...f(t), _title: t })) });
    const H = await import('/src/controller/handlers.js'), S = await import('/src/controller/sheets-controller.js');
    H.addSuggestion(NUEVA, n.day, n.time); S.closeConflictSheet(); const cancelar = watchlist.has(NUEVA);
    H.addSuggestion(NUEVA, n.day, n.time); document.getElementById('cs-replace-btn').click();
    return [cancelar, watchlist.has(NUEVA)];
  }, [D30, SALEN, NUEVA]);
  expect(r).toEqual([false, true]);
});

test('CB10 — un taller que choca en una sesión sale entero, y la hoja muestra todas sus sesiones', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  const r = await page.evaluate(async ([D30, SALEN, NUEVA]) => {
    const f = t => FILMS.find(x => x.title === t && x.day === D30), n = f(NUEVA), a = { ...f(SALEN[0]), _title: SALEN[0], is_recurring: true };
    const { loQueDesplaza } = await import('/src/domain/schedule.js');
    const S = await import('/src/controller/sheets-controller.js');
    const sch = [a, { ...a, day: '2026-10-31', id: 'hermana' }]; state.set('savedAgenda', { schedule: sch });
    S.openConflictSheet(NUEVA, n, loQueDesplaza(sch, n));
    const tarjetas = document.querySelectorAll('.conflict-card.existing').length;
    document.getElementById('cs-replace-btn').click();
    return [tarjetas, savedAgenda.schedule.map(s => s._title)];
  }, [D30, SALEN, NUEVA]);
  expect(r).toEqual([2, [NUEVA]]);
});

test('CB11 — buscar un día desde Mi Plan lleva a Programa, sin dos pantallas a la vez', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await page.locator('#mnav-miplan').click();
  await page.locator('#hdr-search-icon').click();
  await page.locator('#search-input').fill('sábado');
  await page.locator('[data-action="searchDay"]').first().click();
  await expect(page.locator('#ag-view')).toBeHidden();
  await expect(page.locator('#mnav-cartelera')).toHaveClass(/on/);
});

test('CB12 — «Atrás» cierra primero el aviso que está encima de la hoja', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await midbo(page, true); await page.waitForTimeout(400);
  const r = await page.evaluate(async () => {
    const S = await import('/src/controller/sheets-controller.js'), F = await import('/src/view/feedback.js');
    F.showActionModal('x', 'y', 'z', () => {}); S._closeTopSheet();
    return [!!document.querySelector('.conflict-modal'), document.getElementById('conflict-sheet').classList.contains('open')];
  });
  expect(r).toEqual([false, true]);
});

// Una obra puede estar dos veces en el Plan: cambiar una función no toca la otra.
const repetida = (page, extra) => page.evaluate(async ([D30, SALEN, NUEVA, extra]) => {
  const f = t => FILMS.find(x => x.title === t && x.day === D30), a = { ...f(SALEN[0]), _title: SALEN[0] }, n = f(NUEVA);
  const otra = { ...a, id: 'otra-funcion', day: '2026-10-31', day_order: a.day_order + 1, ...(extra.taller ? { is_recurring: true } : {}) };
  if (extra.taller) a.is_recurring = true;
  const sch = [a, otra, ...(extra.choca ? [{ ...f(SALEN[1]), _title: SALEN[1] }] : [])];
  if (extra.planear) cachedResult = { scenarios: [{ schedule: sch, excluded: [NUEVA] }], currentIdx: 0 };
  else { state.set('savedAgenda', { schedule: sch }); saveSavedAgenda(); }
  const H = await import('/src/controller/handlers.js');
  H.confirmReplace(SALEN[0], NUEVA, n.day, n.time, !!extra.planear, { day: a.day, time: a.time });
}, [D30, SALEN, NUEVA, extra]);
const dias = l => l.map(s => s._title + ' ' + s.day.slice(-2));

for (const [nombre, extra, queda] of [
  ['sin choque', {}, [NUEVA + ' 30', SALEN[0] + ' 31']],
  ['con choque', { choca: true }, [NUEVA + ' 30', SALEN[0] + ' 31']],
  ['en Planear', { planear: true, choca: true }, [NUEVA + ' 30', SALEN[0] + ' 31']],
  ['un taller sale entero', { taller: true }, [NUEVA + ' 30']],
]) test(`CB13 — cambiar una de dos funciones de la misma obra: ${nombre}`, async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await repetida(page, extra); await page.waitForTimeout(150);
  await page.locator('#replace-ok').click();
  if (extra.choca && !extra.planear) { await page.waitForTimeout(400); await page.locator('#cs-replace-btn').click(); }
  expect(dias(await page.evaluate(p => p ? cachedResult.scenarios[0].schedule : savedAgenda.schedule, !!extra.planear))).toEqual(queda);
  if (!extra.planear) expect(await page.evaluate(() => lastRemovedSlots[0].day)).toBe(D30);
});

test('CB14 — el botón de alternativas dice qué función se cambia', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-27T09:00:00-05:00');
  const r = await page.evaluate(async () => {
    const V = await import('/src/view/agenda.js'), d = document.createElement('div');
    for (const f of FILMS) { d.innerHTML = V.renderFilmAlternatives(state, f.title, f.day, f.time); const b = d.querySelector('[data-action="confirmReplace"]'); if (b) return [b.dataset.rmday === f.day, b.dataset.rmtime === f.time]; }
    return null;
  });
  expect(r).toEqual([true, true]);
});

// Quitar una de dos funciones de la misma obra, por cada camino que quita.
const dosFunciones = (page, extra = {}) => page.evaluate(([D30, SALEN, extra]) => {
  const a = { ...FILMS.find(x => x.title === SALEN[0] && x.day === D30), _title: SALEN[0], ...(extra.taller ? { is_recurring: true } : {}) };
  state.set('savedAgenda', { schedule: [a, { ...a, id: 'otra-funcion', day: '2026-10-31', day_order: a.day_order + 1 }] });
  saveSavedAgenda(); switchMainNav('mnav-miplan'); showAgView();
}, [D30, SALEN, extra]);
const quedan = page => page.evaluate(() => ((savedAgenda && savedAgenda.schedule) || []).map(s => s.day));

test('CB15 — la «x» quita solo esa función, y Deshacer la devuelve', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await dosFunciones(page);
  await page.locator(`[data-action="removeFromAgenda"][data-day="${D30}"]`).first().click();
  expect(await quedan(page)).toEqual(['2026-10-31']);
  await page.getByText('Deshacer').click();
  expect(await quedan(page)).toEqual([D30, '2026-10-31']);
});

for (const via of ['día entero', 'franja']) test(`CB16 — bloquear un horario (${via}) quita solo la función de ese día`, async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await dosFunciones(page);
  await page.evaluate(async ([via, D30]) => {
    const S = await import('/src/controller/sheets-controller.js');
    if (via === 'día entero') return S.toggleFullDay(D30);
    for (const [id, v] of [['av-from-', '14:00'], ['av-to-', '17:00']]) { document.getElementById(id + D30)?.remove(); const i = document.createElement('input'); i.id = id + D30; i.value = v; document.body.appendChild(i); }
    S.addBlock(D30);
  }, [via, D30]);
  await page.locator('#conflict-ok').click();
  expect(await quedan(page)).toEqual(['2026-10-31']);
});

test('CB17 — bloquear la franja de una sesión de taller lo saca entero', async ({ page }) => {
  await enterFestival(page, 'midbo2026', '2026-10-30T09:00:00-05:00');
  await dosFunciones(page, { taller: true });
  await page.evaluate(async d => { (await import('/src/controller/sheets-controller.js')).toggleFullDay(d); }, D30);
  await page.locator('#conflict-ok').click();
  expect(await quedan(page)).toEqual([]);
});
