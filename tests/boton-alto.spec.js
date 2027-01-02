// @ts-check
// [boton-alto] Dos medidas de botón: 44 la acción grande, 26 la que va dentro de una fila (y se toca en 44).
// [button-canon] mira color y fondo en el texto del CSS; acá se mide lo que quedó dibujado.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const CHICOS = '.suggestion-add,.excl-include-btn,.prio-limit-swap,.av-add-btn,.av-plus-btn,.av-full-btn,.saved-check,.dato-resultado .recalc';
// Pastillas que no son acciones: filtros, días y opciones que se prenden y se apagan.
const ELEGIR = '.av-day-chip,.av-type-btn'; // 36: las dos filas de «¿Cuándo NO podés ir?» miden igual
const NO_ACCION = '.pchip,.prio-chip,.lugar-opt,.fdr-opt,.fest-pill,.hdr-fest-btn,.pmode-tab,.dtab,.mp-salida,.splash-elige';
const medir = page => page.evaluate(([chicos, no, elegir]) => [...document.querySelectorAll('button')].filter(b => {
  const r = b.getBoundingClientRect(), c = getComputedStyle(b);
  const pastilla = parseFloat(c.borderRadius) > 100 && (c.borderTopWidth !== '0px' || c.backgroundImage !== 'none' || c.backgroundColor !== 'rgba(0, 0, 0, 0)');
  return r.height && b.checkVisibility({ visibilityProperty: true }) && b.innerText.trim() && (pastilla || b.matches(chicos) || b.matches('.checkin-result-btn')) && !b.matches(no);
}).map(b => {
  const chico = b.matches(chicos), toca = parseFloat(getComputedStyle(b, '::after').height) || 0;
  return { que: `${b.className} «${b.innerText.trim().slice(0, 24)}»`, alto: b.offsetHeight, debe: chico ? 26 : b.matches(elegir) ? 36 : 44, toca: chico ? toca : 44 };
}), [CHICOS, NO_ACCION, ELEGIR]);
const abrir = (page, k) => page.evaluate(async k => {
  const m = await import('/src/controller/sheets-controller.js');
  const X = t => { const Z = FILMS.filter(f => f.title.replace(/\u00a0/g, ' ').includes(t)); return Z.find(f => f.day.endsWith('-12')) || Z[0]; };
  const a = X('Tristan Forever'), b = X('Everytime');
  const plan = () => { watchlist.add(b.title); state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...b, _title: b.title }] }); };
  const varias = [...new Set(FILMS.filter(f => f.time && !f.info).map(f => f.title))];
  if (k === 'choque') m.openConflictSheet(a.title, a, [{ ...b, _title: b.title }]);
  if (k === 'calificar') m.openPostViewRating(b.title, b.day, b.time, b.venue, '119 min');
  if (k === 'ficha') openPelSheet(a.title);
  if (k === 'ficha en el Plan') { plan(); switchMainNav('mnav-miplan'); showAgView(); openPelSheet(b.title); }
  if (k === 'cambiar función') { plan(); switchMainNav('mnav-miplan'); showAgView(); document.querySelector('[data-action="toggleFilmAlternatives"]').click(); }
  if (k === 'plan listo') { plan(); m.openPlanConfirm([{ ...b, _title: b.title }]); }
  if (k === 'prioridades') { varias.slice(3, 10).forEach((t, i) => { watchlist.add(t); if (i < 3) prioritized.add(t); }); m.openPrioLimit(varias[8]); }
  if (k === 'confirmar') (await import('/src/view/feedback.js')).showActionModal('¿Quitar esta obra?', 'Prueba', 'Quitar del Plan', () => {});
  if (k === 'vacío') { switchMainNav('mnav-miplan'); showAgView(); }
  if (k === 'lo que viste') { varias.slice(0, 4).forEach(t => { watchlist.add(t); watched.add(t); }); switchMainNav('mnav-seleccion'); showAgView(); }
  if (k === 'disponibilidad') m.openAvSheet();
  if (k === 'planear' || k === 'opciones') { varias.slice(0, 30).forEach(t => watchlist.add(t)); switchMainNav('mnav-planner'); showAgView(); }
}, k);
const DEBE = { choque: 3, calificar: 2, ficha: 3, 'ficha en el Plan': 1, 'plan listo': 1, 'cambiar función': 4, prioridades: 3, disponibilidad: 8, planear: 2, opciones: 3, confirmar: 2, 'vacío': 1, 'lo que viste': 4 };
for (const [k, n] of Object.entries(DEBE)) test(`BA — ${k}: todo botón mide 44, o 26 si va en una fila`, async ({ page }) => {
  await enterFestival(page, 'biff2026', k === 'lo que viste' ? '2026-10-16T14:00:00-05:00' : '2026-10-12T09:00:00-05:00');
  await abrir(page, k);
  if (k === 'opciones') { await page.getByText('Ver opciones').first().click(); await expect(page.locator('.recalc')).toBeVisible(); }
  await page.waitForTimeout(600);
  const m = await medir(page);
  expect(m.length, 'no encontró los botones: la prueba no estaría midiendo nada').toBeGreaterThanOrEqual(n);
  for (const b of m) { expect(b.alto, b.que).toBe(b.debe); expect(b.toca, `área de toque: ${b.que}`).toBeGreaterThanOrEqual(44); }
});
