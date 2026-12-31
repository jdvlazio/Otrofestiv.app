// La obra en el pase: fotografía sus estados y mide guías. El pase se simula: no toca la base.
// Uso: node pruebas/ficha.mjs <origen https> <carpeta> [afiche1 afiche2 afiche3]
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const [, , origen, carpeta, ...afiches] = process.argv, b = await chromium.launch(); let mal = 0;
const obra = (titulo, direccion, estado, puntaje = null, d = 15) => ({ id: titulo, titulo, direccion, sala: 'Sala 1', inicio: `2026-12-${d}T23:30:00Z`, abre: '2026-12-16T01:30:00Z', cierra: '2026-12-16T17:00:00Z', estado, puntaje, boleta: 'x' });
const T = JSON.parse(process.env.OBRAS || '[["Obra de prueba A","Dirección de prueba"],["Una obra de prueba con un título largo de verdad","Nombre Apellido y Otro Nombre Apellido"],["Obra de prueba C","Dirección de prueba"]]');
const casos = { espera: [obra(...T[0], 'espera')], abierta: [obra(...T[1], 'cerrada', 5, 14), obra(...T[0], 'abierta')], votada: [obra(...T[0], 'abierta', 4)],
  varias: [obra(...T[2], 'cerrada', 3, 13), obra(...T[1], 'abierta', 5, 14), obra(...T[0], 'espera')], largo: [obra(...T[1], 'abierta')],
  revisar: [{ ...obra(...T[0], 'abierta'), entrada: 'revisar' }], revisarEspera: [{ ...obra(...T[0], 'espera'), entrada: 'revisar' }], revisarVotada: [{ ...obra(...T[1], 'abierta', 4), entrada: 'revisar' }], rechazada: [{ ...obra(...T[0], 'abierta'), entrada: 'no' }],
  programa: [{ ...obra(...T[1], 'abierta'), programa: { obras: 4, votadas: 0, en_otra: 0 } }], programaAMedias: [{ ...obra(...T[1], 'abierta'), programa: { obras: 4, votadas: 2, en_otra: 0 } }], programaCompleto: [{ ...obra(...T[1], 'abierta'), programa: { obras: 4, votadas: 4, en_otra: 0 } }],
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
    const img = q(f.querySelector('img')), meta = f.querySelector('.pel-sheet-meta'), caja = q(f), borde = parseFloat(getComputedStyle(f).paddingRight), t = [...meta.querySelectorAll('h3,.pel-sheet-metaline,.ficha-hora,.ficha-sala,.ficha-estado>*')].map(n => tinta(n).left);
    return { afiche: `${img.width}x${img.height}`, izquierda: img.left - 16, derecha: innerWidth - 16 - (caja.right - borde), textosEnFila: Math.max(...t) - Math.min(...t), arriba: tinta(meta).top - img.top, masAlto: tinta(meta).height > img.height, vertical: (tinta(meta).top + tinta(meta).bottom - img.top - img.bottom) / 2,
      centros: [...(f.querySelector('.ficha-accion')?.children ?? [])].map(n => { const r = n.matches('button,.franja') ? q(n) : tinta(n); return +((r.left + r.right) / 2 - innerWidth / 2).toFixed(2); }), sobra: document.documentElement.scrollWidth - innerWidth }; });
  const ok = [m.izquierda, m.derecha, m.textosEnFila, ...m.centros, m.sobra].every(v => Math.abs(v) <= 1) && (m.masAlto ? Math.abs(m.arriba) <= 4 : Math.abs(m.vertical) <= 4); // Si el texto no cabe al lado del afiche, los dos arrancan arriba.
   if (!ok) mal++;
  console.log(w, caso, ok ? 'ok' : 'MAL', JSON.stringify(m));
  if (caso === 'festivales') { const h = await p.locator('.sec-hdr').allInnerTexts(); if (h.filter(t => /Festival|festival/.test(t)).length !== 2) { mal++; console.log(w, 'nombres', h); } }
  const esperado = { programa: ['Votar', null], programaAMedias: ['Votar', 'Votaste 2 de 4 obras'], programaCompleto: ['Cambiar', 'Votaste 4 de 4 obras'] }[caso];
  if (esperado) { const t = await p.locator('.ficha.grande').innerText(); if (await p.locator('.ficha button').innerText() !== esperado[0] || (esperado[1] ? !t.includes(esperado[1]) : /Votaste/.test(t))) { mal++; console.log(w, caso, 'MAL', t); } }
  if (w === 390) await p.screenshot({ path: `${carpeta}/ficha-${caso}.png`, fullPage: true });
  await c.close();
}
// Votar un programa: cada obra con sus estrellas, se vota la que se toca, la lista queda en su lugar y lo que ya no se puede no se ofrece.
for (const w of [320, 390, 430]) for (const estado of ['abierta', 'espera', 'cerrada', 'rechazada']) {
  const c = await b.newContext({ viewport: { width: w, height: 600 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage(), pedidos = [], obras = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, titulo: `${T[i % 3][0]} ${i + 1}`, direccion: T[i % 3][1], puntaje: i === 1 ? 3 : null, en_otra: i === 2, boleta: `b${i}` }));
  const fallas = [], error = x => { mal++; fallas.push(x); }; p.on('pageerror', e => error(e.message));
  await p.route('**/api/boleta', r => r.fulfill({ json: { ...obra('Programa de prueba 1', '', estado === 'rechazada' ? 'abierta' : estado), entrada: estado === 'rechazada' ? 'no' : 'ok', correo: 'prueba@ejemplo.test', obras } }));
  await p.route('**/api/votar', r => { const x = r.request().postDataJSON(); pedidos.push([x.boleta, x.puntaje]); return r.fulfill({ json: x.boleta === 'b8' ? { error: 'raro' } : { ok: true, pendiente: false } }); });
  await p.goto(`${origen}/votar.html#x`); await p.locator('.programa .int-item').first().waitFor(); await p.waitForTimeout(300); const botones = await p.locator('.programa button.int-item').count(); if (botones !== (estado === 'abierta' ? 8 : 0)) error(`${botones} obras para votar`);
  const m = await p.evaluate(() => { const q = n => n.getBoundingClientRect(), W = innerWidth, l = [...document.querySelectorAll('.programa .int-item')], una = a => Math.max(...a) - Math.min(...a) <= 1; return [document.documentElement.scrollWidth <= W || 'se sale', l.every(n => Math.abs(q(n).left - 16) <= 1 && Math.abs(q(n).right - W + 16) <= 1) || 'márgenes', una(l.map(n => q(n.querySelector('.int-item-info')).left)) || 'columnas',
    l.every(n => q(n).height >= 44) || 'chico', [...document.querySelectorAll('.programa .bloque>*')].every(n => { const r = document.createRange(); r.selectNodeContents(n); const x = q(r); return Math.abs(x.left - 16) <= 1.5; }) || 'textos fuera del margen'].filter(x => x !== true); }); if (m.length) error(m.join());
  if (w === 390) await p.screenshot({ path: `${carpeta}/votar-programa-${estado}.png`, fullPage: true });
  const lugar = () => p.evaluate(() => Math.round(document.querySelector('.programa .filas').getBoundingClientRect().top + scrollY)), antes = await lugar();
  if (estado === 'abierta') { const votar = async (n, parte) => { await p.locator('.programa .int-item').nth(n).click(); await p.getByRole('slider').waitFor(); const z = await p.locator('.pv-rating-sheet .pv-stars-row').boundingBox(); await p.mouse.click(z.x + z.width * parte, z.y + z.height / 2); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.locator('.pv-rating-sheet').waitFor({ state: 'detached' }); };
    await votar(7, .9); const y = await p.evaluate(() => scrollY); if (!y) error('la lista volvió arriba'); if (await p.locator('.programa .int-item').nth(7).getByRole('img', { name: 'Tu voto: 5 de 5' }).count() !== 1) error('el voto no quedó a la vista'); if (!await p.getByText('Voto guardado').count()) error('no avisa'); if (await lugar() !== antes) error('la lista salta al guardar');
    await votar(8, .1); if (!await p.getByText('No se guardó.').count() || await p.locator('.programa .int-item').nth(8).getByRole('img', { name: 'Sin votar' }).count() !== 1) error('un voto que falló quedó como guardado');
    await p.locator('.programa .int-item').nth(1).click(); await p.getByRole('button', { name: 'Después' }).click(); await p.waitForTimeout(100); if (await p.evaluate(() => [...document.querySelectorAll('#app > *')].some(n => n.inert) || !document.activeElement.matches('.int-item'))) error('al cerrar, la lista no vuelve'); if (JSON.stringify(pedidos) !== '[["b7",5],["b8",1]]') error(JSON.stringify(pedidos)); }
  console.log(w, 'programa', estado, fallas.length ? `MAL ${fallas.join(' · ')}` : 'ok'); await c.close();
}
await b.close(); console.log(mal ? `${mal} FUERA DE GUÍA` : 'FICHA OK'); process.exitCode = mal ? 1 : 0;
