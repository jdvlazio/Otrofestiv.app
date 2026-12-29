// Tanda 24 (29 dic 2026): los nombres largos con jerarquía (título, subtítulo, antetítulo) y
// aire en el calendario y en Mi Plan; «En tu Plan» en una línea; ni guion ni punto colgado; y la mesa sin imagen rota.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const P='popayan2026', TP='2026-10-06T13:00:00-05:00', C='cortoscali2026', TC='2026-10-28T13:00:00-05:00', TD='2026-08-13T13:00:00-05:00';
const N=s=>String(s).replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
const plan=(p,re)=>p.evaluate(r=>{ const f=FILMS.filter(f=>new RegExp(r).test(f.title.replace(/\u00a0/g,' ')));
  f.forEach(x=>watchlist.add(x.title)); state.set('savedAgenda',{scenarioIdx:0,schedule:f.map(x=>({...x,_title:x.title}))}); switchMainNav('mnav-miplan'); showAgView(); return f.length; },re);

test('CZ1 · Calendario: la función de una hora dice la hora y, debajo, el nombre; lo demás solo si cabe', async ({ page }) => {
  await enterFestival(page,P,TP); await plan(page,'^Selección Oficial Cauca .Primer|^Selección Oficial Indígena');
  const b=page.locator('.mplan-wk-block:visible'); await expect(b).toHaveCount(2);
  for(const x of await b.all()) expect(await x.evaluate(e=>{ const t=e.querySelector('.mplan-wk-title').getBoundingClientRect(), h=e.querySelector('.mplan-wk-time').getBoundingClientRect(), c=e.getBoundingClientRect().bottom;
    return !/mp-linea/.test(e.className) && h.bottom<=t.top+1 && [...e.children].every(x=>x.getBoundingClientRect().bottom<=c-3); })).toBe(true);
  await expect(b.first()).toContainText(/Selección.Oficial.(Cauca|Indígena)/); await expect(b.first()).not.toContainText('(');
});
test('CZ2 · Mi Plan: con Q&A el título sale entero y la etiqueta va debajo, como en el Programa', async ({ page }) => {
  await enterFestival(page,P,TP); await plan(page,'^Selección Oficial Cauca .Primer');
  const r=await page.locator('.mplan-row').first().evaluate(e=>{ const t=e.querySelector('.mplan-rtitle-txt'), b=e.querySelector('.plist-badges .meta-badge');
    return {entero:t.scrollWidth<=t.clientWidth+1&&t.scrollHeight<=t.clientHeight+1, debajo:b.getBoundingClientRect().top>=t.getBoundingClientRect().bottom-1}; });
  expect(r).toEqual({entero:true,debajo:true});
});
test('CZ8 · El título se parte en su pausa y no pierde ni una letra', async ({ page }) => {
  await enterFestival(page,P,TP);
  const r=await page.evaluate(async()=>{ const {tituloPartes:p,tituloHTML:h}=await import('/src/view/components.js');
    const v=s=>{const d=document.createElement('div');d.innerHTML=h(s);return d.textContent;};
    const t=FILMS.map(f=>f.title); return { malos:t.filter(x=>v(x).replace(/[^\p{L}\d]/gu,'').toLowerCase()!==x.replace(/[^\p{L}\d]/gu,'').toLowerCase()), n:t.length,
      a:p('Selección Oficial Cauca (Primer Bloque)'), b:p('La gallina saraviada + En su sombra fértil'), c:p('Clase maestra – Transformando el dolor en belleza: memoria y ficción'), d:p('Vol. 2: corto'), e:p('El hogar fue sepultado en esa tierra que nunca pudimos encontrar') }; });
  expect(r.n).toBeGreaterThan(20); expect(r.malos).toEqual([]);
  expect(r.a).toMatchObject({main:'Selección Oficial Cauca',sub:'Primer Bloque'});
  expect(r.b).toMatchObject({main:'La gallina saraviada',sub:'+ En su sombra fértil'});
  expect(r.c).toMatchObject({ante:'Clase maestra',main:'Transformando el dolor en belleza',sub:'memoria y ficción'});
  const q=await page.evaluate(async()=>{ const {tituloPartes:p,obrasDeMas:o}=await import('/src/view/components.js');
    return [o('+ 6 Obras'),o('+ B + C'),o('Primer Bloque'),p('Programa 3: Nace').ante,p('Programa 1 (Cinemateca)').main,p('Apertura de la exposición "Nariño como locación" y "Vitrina de cine"').sub??'',p('Catatumbo: Casa del trueno, memoria + 6 de diciembre + Otra').sub]; });
  expect(q).toEqual([6,2,0,'Programa 3','Programa 1 (Cinemateca)','','+ 6 de diciembre + Otra']);
  expect(r.d).toEqual({main:'Vol. 2: corto'}); expect(r.e.sub).toBeUndefined();
});
test('CZ9 · Listas: nunca más de tres renglones de nombre; la ficha lo dice completo', async ({ page }) => {
  await enterFestival(page,'miradas2026','2026-11-03T08:00:00-05:00');
  await page.evaluate(()=>switchMainNav('mnav-cartelera')); await page.locator('.plist-item .tt').first().waitFor();
  const n=await page.locator('.plist-title-txt').evaluateAll(l=>l.map(e=>[...e.children].filter(x=>getComputedStyle(x).display!=='none').reduce((a,x)=>a+Math.round(x.getBoundingClientRect().height/parseFloat(getComputedStyle(x).lineHeight)),0)));
  expect(n.length).toBeGreaterThan(1); expect(Math.max(...n)).toBeLessThanOrEqual(3);
  await page.evaluate(()=>openPelSheet(FILMS.find(f=>/^Clase maestra . Transformando/.test(f.title.replace(/\u00a0/g,' '))).title));
  const s=page.locator('.pel-sheet-title .tt-sub'); await expect(s).toBeVisible();
  expect(await s.evaluate(e=>e.scrollHeight<=e.clientHeight+1&&/fronteras$/.test(e.textContent))).toBe(true);
});
test('CZ3 · Tiempo libre: el nombre de lo que sigue, entero', async ({ page }) => {
  await enterFestival(page,C,TC); await plan(page,'^¿Cómo conectar|^La industria de los microdramas');
  expect(N(await page.locator('.ctx-header .txt-gray-sm-vm').textContent())).toBe('15:00 · La industria de los microdramas');
});
test('CZ4 · Sede: «En tu Plan» en una línea y ningún guion colgado', async ({ page }) => {
  await enterFestival(page,C,TC); await plan(page,'^Selección Oficial Nacional Universitaria — Jueves');
  await page.evaluate(()=>{ const f=FILMS.find(f=>/Universitaria — Jueves/.test(f.title.replace(/\u00a0/g,' '))); const b=document.createElement('button'); b.dataset.action='openVenueSheet'; b.dataset.venue=f.venue; document.body.append(b); b.click(); b.remove(); });
  const b=page.locator('.venue-fn-badge').first(); await expect(b).toBeVisible();
  expect(await b.evaluate(e=>{ const r=document.createRange(); r.selectNodeContents(e.lastChild); const a=e.querySelector('svg').getBoundingClientRect(), t=r.getBoundingClientRect(); return a.right<=t.left+1&&Math.abs((a.top+a.bottom)/2-(t.top+t.bottom)/2)<3; })).toBe(true);
  const t=await page.locator('.venue-fn-title').evaluateAll(l=>l.map(e=>e.innerText).filter(x=>/Jueves/.test(x)));
  expect(t.length).toBeGreaterThan(1); for(const x of t) expect(x).not.toMatch(/—\s*(\n|$)/);
});
test('CZ5 · Intereses y «Todo»: los días que bajan de renglón no dejan un punto colgado', async ({ page }) => {
  await enterFestival(page,'ficdeh2026',TD);
  const T=await page.evaluate(()=>{ const n={}; FILMS.filter(f=>!screeningPassed(f)&&!f._cancelled).forEach(f=>(n[f.title]=n[f.title]||new Set()).add(f.day)); const t=Object.keys(n).sort((a,b)=>n[b].size-n[a].size)[0]; watchlist.add(t); switchMainNav('mnav-seleccion'); showAgView(); return t; });
  const d=page.locator('.int-item-days .datos').first(); await expect(d,T).toBeVisible();
  const r=await d.evaluate(e=>{ const h=[...e.children], c=e.getBoundingClientRect().left+8; const baja=h.filter((x,i)=>i&&x.offsetTop>h[i-1].offsetTop); return {n:baja.length, ocultos:baja.every(x=>x.querySelector('.datos-p').getBoundingClientRect().right<=c+1)}; });
  expect(r.n).toBeGreaterThan(0); expect(r.ocultos).toBe(true);
});
test('CZ6 · La mesa del programa no pide imágenes rotas cuando el dato guarda solo la ruta', async ({ page }) => {
  await enterFestival(page,'olhar2026','2026-06-05T13:00:00-05:00');
  const h=await page.evaluate(async()=>{ const {programParts}=await import('/src/view/helpers.js'); return FILMS.filter(f=>f.film_list?.length>1&&!f.poster).flatMap(f=>programParts(f).modules.map(m=>m.src)).filter(Boolean); });
  expect(h.length).toBeGreaterThan(20); for(const s of h) expect(s).toMatch(/^(https?:|\/assets\/|data:)/);
});
test('CZ7 · Calendario: con retraso, el aviso «tarde» nunca queda cortado', async ({ page }) => {
  await enterFestival(page,P,TP);
  await page.evaluate(()=>{ const f=FILMS.filter(f=>/^Selección Oficial (Cauca .Primer|Indígena)/.test(f.title.replace(/\u00a0/g,' ')));
    state.set('savedAgenda',{scenarioIdx:0,schedule:f.map(x=>({...x,_title:x.title}))}); state.set('filmDelays',Object.fromEntries(f.map(x=>[x.title+'|'+x.day+'|'+x.time,15]))); switchMainNav('mnav-miplan'); showAgView(); });
  const l=page.locator('.mplan-wk-late:visible'); expect(await l.count()).toBeGreaterThan(0);
  for(const e of await l.all()) expect(await e.evaluate(x=>x.getBoundingClientRect().bottom<=x.closest('.mplan-wk-block').getBoundingClientRect().bottom)).toBe(true);
});
