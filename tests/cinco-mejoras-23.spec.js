// Tanda 23 (29 dic 2026): el programa con su mesa en toda lista, el día completo y el
// corazón en la hoja de sede, el rótulo del buscador, y la lista del programa sin sobrantes.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const G='bogoshorts2026', TG='2026-12-03T10:00:00-05:00', B='biff2026', TB='2026-10-10T10:00:00-05:00';
const N=s=>String(s).replace(/\u00a0/g,' ').trim();
const programa=p=>p.evaluate(()=>FILMS.find(f=>f.film_list?.length>3&&!f.poster&&!screeningPassed(f)).title);

test('CY1 · Intereses: el programa muestra la mesa con sus obras; una obra sola sigue con su afiche', async ({ page }) => {
  await enterFestival(page,G,TG);
  const T=await programa(page);
  await page.evaluate(t=>{ watchlist.add(t); switchMainNav('mnav-seleccion'); showAgView(); },T);
  const m=page.locator('.int-item-poster.mesa-thumb');
  await expect(m).toHaveCount(1);
  expect(await m.locator('svg image').count()).toBeGreaterThan(1);
  const b=await m.boundingBox(); expect([Math.round(b.width),Math.round(b.height)]).toEqual([66,99]);
});
test('CY1b · Buscador: el programa sale con la mesa', async ({ page }) => {
  await enterFestival(page,G,TG);
  await page.locator('[data-action="searchOpen"]').first().click();
  await page.locator('#search-input').fill('Competencia');
  const m=page.locator('.search-item-poster.mesa-thumb').first();
  await expect(m).toBeVisible();
  const b=await m.boundingBox(); expect([Math.round(b.width),Math.round(b.height)]).toEqual([66,99]);
});
test('CY1c · Calificar: el programa con su mesa y después una obra con su afiche', async ({ page }) => {
  await enterFestival(page,G,TG);
  const r=await page.evaluate(async()=>{
    const {ponAfiche}=await import('/src/view/helpers.js');
    const p=FILMS.find(f=>f.film_list?.length>3&&!f.poster);
    const q=()=>{const e=document.querySelectorAll('#pv-poster');return [e.length,e[0].tagName,e[0].className]};
    ponAfiche('pv-poster',p); const a=q(); ponAfiche('pv-poster',null,'/icons/icon-192.png'); return [a,q()];
  });
  expect(r[0]).toEqual([1,'DIV','pv-poster-img mesa-thumb']);
  expect(r[1]).toEqual([1,'IMG','pv-poster-img']);
});
test('CY2 · Hoja de sede: día completo y corazón solo en lo que está en Intereses', async ({ page }) => {
  await enterFestival(page,B,TB);
  const v=await page.evaluate(()=>{ const f=FILMS.find(f=>f.day>'2026-10-10'&&f.type!=='event'); watchlist.add(f.title);
    const b=document.createElement('button'); b.dataset.action='openVenueSheet'; b.dataset.venue=f.venue; document.body.append(b); b.click(); b.remove();
    return FILMS.filter(x=>x.title===f.title&&x.venue===f.venue&&!screeningPassed(x)).length; });
  await expect(page.locator('.venue-day-hdr').first()).toHaveText(/^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \d+$/);
  await expect(page.locator('.venue-fn-int')).toHaveCount(v);
  await expect(page.locator('.venue-fn-int').first()).toHaveAttribute('aria-label','En Intereses');
});
test('CY3 · Buscador: el rótulo dice lo que la lista trae', async ({ page }) => {
  await enterFestival(page,B,TB);
  await page.locator('[data-action="searchOpen"]').first().click();
  const i=page.locator('#search-input'), h=page.locator('.search-section-hdr').first();
  await i.fill('cine'); await expect(h).toHaveText('Resultados');
  await i.fill('Luis Tercero'); await expect(h).toHaveText('Obras');
  await i.fill('De la mirada propia'); await expect(h).toHaveText('Resultados');
});
test('CY4 · Lista del programa: sin punto colgado ni palabra sola', async ({ page }) => {
  await enterFestival(page,G,TG);
  await page.evaluate(()=>openPelSheet(FILMS.find(f=>/^Competencia VR/.test(f.title)).title));
  const f=page.locator('.pel-sheet-corto-item').first();
  await expect(f.locator('.mplan-prog-dur .datos > span')).toHaveCount(2);
  const r=await f.locator('.datos').evaluate(e=>{e.style.width='190px'; /* sin el número (tanda 32) suele caber: se fuerza el corte */ const [a,b]=e.children,p=b.querySelector('.datos-p').getBoundingClientRect(),c=e.getBoundingClientRect();
    return {parte:b.offsetTop>a.offsetTop, oculto:p.left<c.left+8}});
  expect(r.parte).toBe(true); expect(r.oculto).toBe(true);
  expect(await page.locator('.mplan-prog-title').first().evaluate(e=>getComputedStyle(e).textWrapStyle||getComputedStyle(e).textWrap)).toContain('balance');
});
test('CY3b · Buscador: «Ver los N resultados» repite el rótulo', async ({ page }) => {
  await enterFestival(page,G,TG);
  await page.locator('[data-action="searchOpen"]').first().click();
  await page.locator('#search-input').fill('competencia');
  await expect(page.locator('.search-section-hdr').first()).toHaveText('Resultados');
  await expect(page.locator('.search-todas')).toHaveText(/^Ver los \d+ resultados/);
});
test('CY5 · Un afiche que no carga no deja la hoja sin afiche la próxima vez', async ({ page }) => {
  await enterFestival(page,G,TG);
  await page.evaluate(async()=>{ const {ponAfiche}=await import('/src/view/helpers.js'); window._pa=ponAfiche; ponAfiche('pv-poster',null,'/no-existe-xyz.png'); });
  await page.locator('#pv-poster').evaluate(e=>{ e.loading='eager'; e.dispatchEvent(new Event('error')); });
  await expect(page.locator('#pv-poster')).toHaveCount(1);
  await page.evaluate(()=>window._pa('pv-poster',null,'/icons/icon-192.png'));
  expect(await page.locator('#pv-poster').getAttribute('src')).toBe('/icons/icon-192.png');
});
test('CY6 · El programa que es evento sale con su mesa en la lista del Programa', async ({ page }) => {
  await enterFestival(page,G,TG);
  const T=await page.evaluate(()=>FILMS.find(f=>/^Competencia VR/.test(f.title)).title);
  await page.locator('.dtab').first().click();
  await page.locator('[data-action="toggleProgramaView"]').first().click();
  await expect(page.locator(`.plist-event[data-title="${T}"] .plist-poster svg image`).first()).toBeAttached();
});
test('CY7 · la tira del Diario trae la mesa del programa', async ({ page }) => {
  await enterFestival(page,G,'2026-12-08T10:00:00-05:00');
  const T=await page.evaluate(()=>{ const f=FILMS.find(f=>f.film_list?.length>3&&!f.poster&&f.day<'2026-12-06');
    state.set('savedAgenda',{scenarioIdx:0,schedule:[{...f,_title:f.title}]}); state.set('watched',new Set([f.title]));
    switchMainNav('mnav-miplan'); showAgView(); return f.title; });
  const m=page.locator('.dw-strip-p.mesa-thumb');
  await expect(m, T).toHaveCount(1);
  const b=await m.boundingBox(); expect([Math.round(b.width),Math.round(b.height)]).toEqual([52,78]);
});
