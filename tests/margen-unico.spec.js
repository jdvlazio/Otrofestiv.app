// @ts-check
// margen-unico.spec.js — las hojas llevan el mismo margen lateral que las pantallas: 16 (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

// Borde izquierdo y derecho del contenido visible de la hoja: textos, imágenes y botones pintados.
const bordes = (page, sel) => page.evaluate(sel => {
  const r = document.querySelector(sel), iz = [], de = [];
  const add = b => { if (b.width < 2 || b.height < 2 || b.width >= innerWidth - 2 || b.right < 0 || b.left > innerWidth) return; iz.push(Math.round(b.left)); de.push(Math.round(innerWidth - b.right)); };
  // El riel de afiches se desliza de lado a propósito: no marca el margen.
  const desliza = e => { for (let x = e; x && x !== r; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1) return true; return false; };
  const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode; if (!t.textContent.trim() || !t.parentElement.checkVisibility({ visibilityProperty: true }) || desliza(t.parentElement)) continue; const g = document.createRange(); g.selectNodeContents(t); add(g.getBoundingClientRect()); }
  r.querySelectorAll('img,button').forEach(e => { if (!e.checkVisibility() || desliza(e)) return; const c = getComputedStyle(e); if (e.tagName === 'IMG' || c.borderTopWidth !== '0px' || c.backgroundImage !== 'none' || c.backgroundColor !== 'rgba(0, 0, 0, 0)') add(e.getBoundingClientRect()); });
  return { iz: iz.length ? Math.min(...iz) : null, de: de.length ? Math.min(...de) : null };
}, sel);
const PRE = `const m=await import('/src/controller/sheets-controller.js'),s=await import('/src/view/sheets.js');const F=[...new Map(FILMS.filter(f=>!f._cancelled&&f.time&&!f.info&&f.poster&&f.type!=='event').map(f=>[f.title,f])).values()];`;
const HOJAS = [
  ['cambiar festival', 'biff2026', '#fs-sheet', `s.openFestivalSheet()`],
  ['elegir ciudad', 'ficdeh2026', '#city-sheet', `s.openCitySheet()`],
  ['cuándo no podés ir', 'biff2026', '.av-sheet', `m.openAvSheet()`],
  ['choque', 'biff2026', '#conflict-sheet', `m.openConflictSheet(F[1].title,F[1],[{...F[2],_title:F[2].title}])`],
  ['calificar', 'biff2026', '#pv-rating-sheet', `m.openPostViewRating(F[2].title,F[2].day,F[2].time,F[2].venue,F[2].duration)`],
  ['calificar desde la ficha', 'biff2026', '#rating-sheet', `m.openRatingSheet(F[2].title)`],
  ['tres prioridades', 'biff2026', '#prio-limit-sheet', `F.slice(0,8).forEach((f,i)=>{watchlist.add(f.title);if(i<3)prioritized.add(f.title)});m.openPrioLimit(F[6].title)`],
  ['Plan listo', 'biff2026', '#plan-confirm-sheet', `m.openPlanConfirm(F.slice(0,3).map(f=>({...f,_title:f.title})))`],
  ['compartir', 'biff2026', '#conflict-modal .conflict-modal-box', `state.set('savedAgenda',{schedule:F.slice(0,3).map(f=>({...f,_title:f.title}))});(await import('/src/controller/story.js')).abrirCompartirPlan()`],
  ['cómo querés aparecer', 'biff2026', '#display-name-sheet', `(await import('/src/controller/auth.js'))._promptDisplayName(()=>{})`],
];
const HORA = { biff2026: '2026-10-09T13:00:00-05:00', ficdeh2026: '2026-08-15T10:00:00-05:00' };
for (const w of [360, 390]) for (const [nombre, fest, sel, abrir] of HOJAS) test(`MU — a ${w}px, «${nombre}» a 16 de cada lado`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: w === 360 ? 740 : 844 });
  await enterFestival(page, fest, HORA[fest]);
  await page.evaluate(`(async()=>{${PRE}${abrir}})()`);
  await page.waitForTimeout(900);
  const b = await bordes(page, sel);
  expect(b.iz, 'izquierda').toBe(16);
  expect(b.de, 'derecha').toBeGreaterThanOrEqual(15);
});
