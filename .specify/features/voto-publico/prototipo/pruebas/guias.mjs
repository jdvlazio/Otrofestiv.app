// Guías de diseño: mide centros y separaciones de la pantalla tras calificar y la fotografía con retícula de 8 px.
// Uso: node pruebas/guias.mjs <enlace de votar> <carpeta>. No guarda ningún voto: la respuesta se simula.
import { chromium } from 'playwright';
const [, , url, carpeta = '.'] = process.argv, b = await chromium.launch(); let mal = 0;
for (const w of [375, 393, 430]) for (const n of [1, 4, 5]) {
  const c = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage();
  await p.route('**/api/boleta', async r => { const x = await r.fetch(), d = await x.json(); await r.fulfill({ response: x, json: { ...d, estado: 'abierta', puntaje: n } }); });
  await p.route('**/api/votar', r => r.fulfill({ json: { ok: true } }));
  await p.goto(url); await p.getByRole('slider').fill(String(n)); await p.getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.locator('.guardada').waitFor(); await p.waitForTimeout(400);
  // Caja de la tinta (texto y dibujos), no la del contenedor.
  const m = await p.evaluate(() => [...document.querySelector('.empty-state-hero').children].map(h => {
    let q; if (h.matches('.nota')) { const s = [...h.querySelectorAll('polygon')].map(x => x.getBoundingClientRect()); q = { left: s[0].left, right: s.at(-1).right, top: s[0].top, bottom: s[0].bottom }; }
    else { const r = document.createRange(); r.selectNodeContents(h); q = h.matches('button') ? h.getBoundingClientRect() : r.getBoundingClientRect(); }
    return { que: h.className || h.tagName, orden: +getComputedStyle(h).order, centro: (q.left + q.right) / 2, arriba: q.top, abajo: q.bottom, ancho: q.right - q.left }; }).sort((x, y) => x.arriba - y.arriba));
  console.log(`\n${w} px, nota ${n}, centro ${w / 2}`);
  m.forEach((x, i) => { const d = x.centro - w / 2; if (Math.abs(d) > .5) mal++; console.log(`${x.que.padEnd(32)} desvío ${d.toFixed(2).padStart(6)}  ancho ${x.ancho.toFixed(0).padStart(4)}  separación ${i ? (x.arriba - m[i - 1].abajo).toFixed(1) : '-'}`); });
  if (w === 393) { await p.screenshot({ path: `${carpeta}/limpia-${n}.png`, clip: { x: 0, y: 200, width: w, height: 320 } });
    await p.evaluate(() => { const g = document.createElement('div'); g.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none;background:linear-gradient(90deg,transparent calc(50% - .5px),#0ff calc(50% - .5px),#0ff calc(50% + .5px),transparent calc(50% + .5px)),repeating-linear-gradient(0deg,#f0f4 0 .5px,transparent .5px 8px),repeating-linear-gradient(90deg,#f0f3 0 .5px,transparent .5px 8px)'; document.body.append(g); });
    await p.screenshot({ path: `${carpeta}/guias-${n}.png`, clip: { x: 0, y: 200, width: w, height: 320 } }); }
  await c.close();
}
await b.close(); console.log(mal ? `\n${mal} FUERA DE CENTRO` : '\nGUIAS OK'); process.exitCode = mal ? 1 : 0;
