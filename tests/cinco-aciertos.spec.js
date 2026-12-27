// @ts-check
// cinco-aciertos.spec.js — cinco fallas reproducidas el 27 dic 2026: la ficha vendía
// siempre la boleta de la primera función, «Vista» desmarcaba lo ya visto, una
// cancelada chocaba, el hueco ignoraba Intereses y lo compartido salía con el día viejo.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

const D30 = '2026-10-30', HP = 'Hombres perdidos', CARTAS = 'Cartas a mis padres muertos';
const midbo = (page, h = '09:00') => enterFestival(page, 'midbo2026', `2026-10-30T${h}:00-05:00`);
const plan = (page, titulos) => page.evaluate(([D30, titulos]) => {
  const f = t => FILMS.find(x => x.title === t && x.day === D30);
  state.set('savedAgenda', { schedule: titulos.map(t => ({ ...f(t), _title: t })) });
  switchMainNav('mnav-miplan'); showAgView();
}, [D30, titulos]);
const ficha = (page, t) => page.evaluate(async t => { (await import('/src/controller/sheets-controller.js')).openPelSheet(t); }, t);

test('CA1 — funciones que se venden aparte: cada fila su enlace, y tocarlo no abre la sede', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-08T09:00:00-05:00');
  await ficha(page, 'Gabin');
  const links = page.locator('.pel-sheet-screening .boleta-comprar');
  await expect(links).toHaveCount(3);
  const { esperado, visto } = await page.evaluate(() => ({
    esperado: FILMS.filter(f => f.title === 'Gabin').map(f => f.ticket_url).sort(),
    visto: [...document.querySelectorAll('.pel-sheet-screening .boleta-comprar')].map(a => a.getAttribute('href')).sort(),
  }));
  expect(visto).toEqual(esperado);
  await expect(page.locator('.pel-sheet-ticket-link')).toHaveCount(0);
  const caja = await links.first().boundingBox();
  expect(caja && caja.height).toBeGreaterThanOrEqual(44);
  const x = await page.evaluate(() => {
    const r = document.querySelector('.pel-sheet-screening .venue-text').getBoundingClientRect();
    const g = document.createRange(); g.selectNodeContents(document.querySelector('.pel-sheet-screening .boleta-comprar'));
    return Math.abs(r.left - g.getBoundingClientRect().left);
  });
  expect(x, 'el enlace arranca donde arranca la sede').toBeLessThanOrEqual(1);
  await page.evaluate(() => document.querySelectorAll('.boleta-comprar').forEach(a => a.addEventListener('click', e => e.preventDefault())));
  await links.first().click();
  await expect(page.locator('#venue-sheet.open')).toHaveCount(0);
});

test('CA1b — mismo enlace en todas, o una sola por comprar: queda el de siempre', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-08T09:00:00-05:00');
  await page.evaluate(() => FILMS.filter(f => f.title === 'Gabin').forEach(f => { f.ticket_url = 'https://x.example/1'; }));
  await ficha(page, 'Gabin');
  await expect(page.locator('.pel-sheet-ticket-link')).toHaveAttribute('href', 'https://x.example/1');
  await expect(page.locator('.pel-sheet-screening .boleta-comprar')).toHaveCount(0);
  // la primera se cancela: el enlace es el de la que queda, no el suyo
  await page.evaluate(() => { const g = FILMS.filter(f => f.title === 'Gabin'); g[0].ticket_url = 'https://x.example/0'; g[0]._cancelled = true; });
  await ficha(page, 'Gabin');
  await expect(page.locator('.pel-sheet-ticket-link')).toHaveAttribute('href', 'https://x.example/1');
});

test('CA2 — la del Plan que ya terminó sale como vista y se puede calificar', async ({ page }) => {
  await midbo(page, '23:30');
  await plan(page, [CARTAS]);
  await ficha(page, CARTAS);
  await expect(page.locator('#pel-vista-btn')).toHaveCount(0);
  await expect(page.locator('[data-action="closePelAndRate"]')).toBeVisible();
});

test('CA3 — una cancelada no choca y su obra se vuelve a ofrecer', async ({ page }) => {
  await midbo(page);
  await plan(page, [HP]);
  const r = await page.evaluate(async ([D30, HP, CARTAS]) => {
    const A = await import('/src/view/agenda.js'), H = await import('/src/controller/handlers.js');
    const c = FILMS.find(f => f.title === CARTAS && f.day === D30);
    const otra = Object.values(A.getSuggestions()).flat().find(f => f.title === HP);
    H.addSuggestion(CARTAS, D30, c.time);
    const enPlan = savedAgenda.schedule.map(s => s._title);
    if (otra) H.addSuggestion(HP, otra.day, otra.time);
    return { cancelada: FILMS.find(f => f.title === HP && f.day === D30)._cancelled, otra: otra && otra.day, enPlan,
      hp: savedAgenda.schedule.filter(s => s._title === HP).map(s => s.day), modal: !!document.querySelector('.open .cm-subject') };
  }, [D30, HP, CARTAS]);
  expect(r.cancelada).toBeTruthy();
  expect(r.enPlan).toContain(CARTAS);
  expect(r.otra).toBe('2026-11-01');
  expect(r.hp, 'la nueva reemplaza a la cancelada sin preguntar').toEqual(['2026-11-01']);
  expect(r.modal).toBe(false);
});

test('CA4 — el hueco ofrece primero lo que está en Intereses', async ({ page }) => {
  await midbo(page);
  const r = await page.evaluate(async D30 => {
    const F = await import('/src/domain/festival.js'), S = await import('/src/domain/schedule.js');
    state.set('savedAgenda', { schedule: [] });
    const primera = F._gapSuggestion(D30, 0, 1500);
    const mia = FILMS.filter(f => f.day === D30 && f.title !== primera.title && !f.is_recurring && S.screeningPlannable(f)).pop();
    state.set('watchlist', new Set([mia.title]));
    return { mia: mia.title, da: F._gapSuggestion(D30, 0, 1500).title };
  }, D30);
  expect(r.da).toBe(r.mia);
});

test('CA5 — lo que se comparte y va al calendario lleva el día nuevo', async ({ page }) => {
  await midbo(page);
  await plan(page, [CARTAS]);
  const r = await page.evaluate(async ([D30, CARTAS]) => {
    const f = FILMS.find(x => x.title === CARTAS && x.day === D30);
    f.day = '2026-10-31'; f.time = '20:00';
    const H = await import('/src/view/helpers.js'), S = await import('/src/domain/schedule.js'), C = await import('/src/controller/share.js');
    const textos = [], orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { textos.push(String(t)); return orig.call(this, t, ...a); };
    navigator.canShare = () => true; navigator.share = async () => {};
    await C.sharePlan(true);
    CanvasRenderingContext2D.prototype.fillText = orig;
    const s = S.planVivo(savedAgenda.schedule, FILMS)[0], c = H.icsCampos(s);
    return { textos, uid: H.icsUid(s), campos: JSON.stringify(c), plan: savedAgenda.schedule[0].day };
  }, [D30, CARTAS]);
  expect(r.textos.join('|')).toContain('20:00');
  expect(r.textos.join('|')).not.toContain('16:00');
  expect(r.uid).toContain('20261101T0100'); // sáb 31, 20:00 en Bogotá
  expect(r.plan, 'tu Plan no se mueve solo').toBe(D30);
});
