// La obra en el pase: fotografía sus estados y mide guías. El pase se simula: no toca la base.
// Uso: node pruebas/ficha.mjs <origen https> <carpeta> [afiche1 afiche2 afiche3]
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const [, , origen, carpeta, ...afiches] = process.argv, b = await chromium.launch(); let mal = 0;
const obra = (titulo, direccion, estado, puntaje = null, d = 15) => ({ id: titulo, titulo, direccion, sala: 'Sala 1', inicio: `2026-12-${d}T23:30:00Z`, abre: '2026-12-16T01:30:00Z', cierra: '2026-12-16T17:00:00Z', estado, puntaje, boleta: 'x' });
const T = JSON.parse(process.env.OBRAS || '[["Obra de prueba A","Dirección de prueba"],["Una obra de prueba con un título largo de verdad","Nombre Apellido y Otro Nombre Apellido"],["Obra de prueba C","Dirección de prueba"]]');
const casos = { espera: [obra(...T[0], 'espera')], abierta: [obra(...T[1], 'cerrada', 5, 14), obra(...T[0], 'abierta')], votada: [obra(...T[0], 'abierta', 4)],
  varias: [obra(...T[2], 'cerrada', 3, 13), obra(...T[1], 'abierta', 5, 14), obra(...T[0], 'espera')], largo: [obra(...T[1], 'abierta')],
  revisar: [{ ...obra(...T[0], 'abierta'), entrada: 'revisar' }], revisarEspera: [{ ...obra(...T[0], 'espera'), entrada: 'revisar' }], revisarVotada: [{ ...obra(...T[1], 'abierta', 4), entrada: 'revisar' }], rechazada: [{ ...obra(...T[0], 'abierta'), entrada: 'no' }],
  // Obras de dos festivales: sin nombre arriba, y cada grupo con el suyo.
  festivales: [{ ...obra(...T[2], 'cerrada', 3, 13), festival: 'Festival de prueba A' }, { ...obra(...T[1], 'cerrada', 5, 14), festival: 'Festival de prueba A' }, { ...obra(...T[0], 'abierta'), festival: 'Un festival de prueba con un nombre largo B' }] };
for (const w of [375, 390, 430]) for (const [caso, funciones] of Object.entries(casos)) {
  const c = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage();
  await p.addInitScript(() => localStorage.setItem('voto.sesion', 'simulada'));
  await p.route('**/api/pase', r => r.fulfill({ json: { correo: 'prueba@ejemplo.test', qr: 'OV2|k1|' + 'a1'.repeat(16) + '|' + 'x'.repeat(86), festival: caso === 'festivales' ? null : 'Festival de prueba', funciones } }));
  await p.goto(`${origen}/`); await p.locator('.ficha.grande').first().waitFor();
  if (afiches.length) await p.evaluate(m => document.querySelectorAll('.ficha').forEach(f => { f.querySelector('img').src = m[f.querySelector('h3').textContent]; }),
    Object.fromEntries(T.map((t, i) => [t[0], `data:image/*;base64,${readFileSync(afiches[i]).toString('base64')}`])));
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => { const q = n => n.getBoundingClientRect(), f = document.querySelector('.ficha.grande'), tinta = n => { const r = document.createRange(); r.selectNodeContents(n); return q(r); };
    const img = q(f.querySelector('img')), meta = f.querySelector('.pel-sheet-meta'), caja = q(f), t = [...meta.querySelectorAll('h3,.pel-sheet-metaline,.ficha-hora,.ficha-sala,.ficha-estado>*')].map(n => tinta(n).left);
    return { afiche: `${img.width}x${img.height}`, izquierda: img.left - 16, derecha: innerWidth - 16 - caja.right, textosEnFila: Math.max(...t) - Math.min(...t), arriba: tinta(meta).top - img.top, masAlto: tinta(meta).height > img.height, vertical: (tinta(meta).top + tinta(meta).bottom - img.top - img.bottom) / 2,
      centros: [...(f.querySelector('.ficha-accion')?.children ?? [])].map(n => { const r = n.matches('button') ? q(n) : tinta(n); return +((r.left + r.right) / 2 - innerWidth / 2).toFixed(2); }), sobra: document.documentElement.scrollWidth - innerWidth }; });
  const ok = [m.izquierda, m.derecha, m.textosEnFila, ...m.centros, m.sobra].every(v => Math.abs(v) <= 1) && (m.masAlto ? Math.abs(m.arriba) <= 4 : Math.abs(m.vertical) <= 4); // Si el texto no cabe al lado del afiche, los dos arrancan arriba.
   if (!ok) mal++;
  console.log(w, caso, ok ? 'ok' : 'MAL', JSON.stringify(m));
  if (caso === 'festivales') { const h = await p.locator('.sec-hdr').allInnerTexts(); if (h.filter(t => /Festival|festival/.test(t)).length !== 2) { mal++; console.log(w, 'nombres', h); } }
  if (w === 390) await p.screenshot({ path: `${carpeta}/ficha-${caso}.png`, fullPage: true });
  await c.close();
}
await b.close(); console.log(mal ? `${mal} FUERA DE GUÍA` : 'FICHA OK'); process.exitCode = mal ? 1 : 0;
