// La pantalla de quien coordina: mide guías y fotografía. Los datos se simulan: no toca la base.
// Uso: node pruebas/coordinador.mjs <origen https> <carpeta>
import { chromium } from 'playwright';
const [, , origen, carpeta] = process.argv, b = await chromium.launch(), M = 60e3, ya = Date.now(); let mal = 0;
const T = ['Obra de prueba A', 'Una obra de prueba con un título largo de verdad', 'Obra de prueba C'];
const f = (i, min, escaneos = 0, conteo = null, motivo = 'sin escaneos') => ({ id: `${i}`, titulo: T[i], sala: `Sala ${i + 1}`, inicio: new Date(ya + min * M).toISOString(), abre: new Date(ya + (min + 120) * M).toISOString(), cierra: new Date(ya + 1440 * M).toISOString(), escaneos, conteo, motivo, obra: `o${i}`, cancelada: motivo === 'cancelada' });
const casos = { antes: [[f(0, 90), f(1, 200), f(2, 300)], [1, 0, 0]], dia: [[f(0, -200, 13, 20, null), f(1, -60, 8, null, 'falta el conteo de asistentes'), f(2, 200)], [1, 0, 0]], contadas: [[f(0, -200, 13, 20, null), f(1, -100, 30, 20, 'más escaneos que asistentes')], [0, 0]],
  varias: [[f(0, -200), f(1, -100), f(2, -50, 0, null, 'cancelada')], [1, 0, 0]], cerrada: [[f(0, -200, 13, 20, null), f(1, -100)], [0, 0]] };
// Las cuatro vistas y las hojas, del celular más angosto al computador: márgenes, columnas, bandas a sangre y nada partido.
for (const [w, h] of [[320, 568], [375, 667], [393, 852], [430, 932], [768, 1024], [1280, 800], [844, 390]]) for (const [caso, [funciones]] of Object.entries(casos)) {
  const movil = w < 768 || h < 480, c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: movil, hasTouch: movil, ignoreHTTPSErrors: true, locale: 'es-CO', timezoneId: 'America/Bogota' }), p = await c.newPage(), errores = []; p.on('pageerror', e => errores.push(e.message));
  await p.route('**/api/coord/ver', r => r.fulfill({ json: { ahora: ya, festival: { nombre: 'Festival de prueba' }, funciones, cierre: ya + (caso === 'cerrada' ? -1 : 1440) * M, voluntarios: [{ id: 'v', nombre: 'Beto', cubre: { salas: ['Sala 1'], dias: [] } }], corregibles: [], correccion: null, prueba: true,
    revisar: caso === 'dia' ? [{ titulo: T[0], hora: ya, nombre: 'Beto', motivo: 'fuera de horario' }] : [], mensajes: [{ creado: ya, correo: 'prueba@ejemplo.test', texto: 'Tu código es 000000' }] } }));
  await p.route('**/api/coord/acta', r => r.fulfill({ json: { listo: true, minimo: 5, m: 5, obras: T.map((obra, i) => ({ id: `o${i}`, obra, puesto: i + 1, votos: 20 - i, promedio: 4.5, ajustado: 4.11, seccion: i ? 'Sección A' : 'Sección B' })), funciones: [] } }));
  await p.goto(`${origen}/coordinador.html#simulado`); await p.locator('.int-item').first().waitFor(); await p.waitForTimeout(300);
  for (const v of ['Funciones', 'Colaboradores', 'Público', 'Acta', 'contar', 'invitar']) {
    if (v === 'contar') { await p.locator('.main-nav-tab').first().click(); await p.waitForTimeout(300); const n = p.getByRole('button', { name: /^(Contar|Cambiar) asistentes/ }).first(); if (!await n.count()) continue; await n.click(); }
    else if (v === 'invitar') { await p.keyboard.press('Escape'); await p.locator('.main-nav-tab').nth(1).click(); await p.waitForTimeout(300); const n = p.getByRole('button', { name: 'Invitar colaborador', exact: true }); if (!await n.count()) continue; await n.click(); }
    else await p.locator('.main-nav-tab', { hasText: v }).click();
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const q = n => n.getBoundingClientRect(), W = document.documentElement.clientWidth, caja = q(document.querySelector('main')), m = innerWidth < 768 ? 16 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--content-pad')) || null, mal = [], hoja = document.querySelector('.auth-sheet-body'), visto = s => [...(hoja ?? document).querySelectorAll(s)].filter(n => n.offsetParent), cabe = (a, b) => Math.abs(a - b) <= 1;
      if (document.documentElement.scrollWidth > W) mal.push('se sale de ancho'); const filas = visto('.int-item').map(q), bandas = visto('.sec-hdr').map(q);
      const izq = filas.map(r => r.left - caja.left), der = filas.map(r => caja.right - r.right); if (!hoja) { if (filas.length && Math.max(...izq, ...der) - Math.min(...izq, ...der) > 1) mal.push(`márgenes desiguales ${izq} ${der}`); if (innerWidth < 768 && izq.some(x => !cabe(x, 16))) mal.push(`margen ${izq}`); if (bandas.some(r => !cabe(r.left - caja.left, caja.right - r.right) || r.left - caja.left > 2)) mal.push('banda que no llega al borde'); if (new Set(bandas.map(r => Math.round(r.height))).size > 1) mal.push(`bandas de alto distinto ${bandas.map(r => r.height)}`);
        const primero = document.querySelector('.ag-view > *'); if (scrollY === 0 && q(primero).top - q(document.querySelector('.topbar')).bottom > 2) mal.push('no arranca pegada al encabezado'); }
      const cols = new Set(visto('.int-item').filter(n => n.querySelector('.int-item-poster') && !n.querySelector('.mplan-prog-num')).map(n => Math.round(q(n.querySelector('.int-item-info')).left))); if (cols.size > 1) mal.push(`textos en columnas ${[...cols]}`);
      for (const n of visto('button,.int-item-meta,.int-item-name')) { const r = document.createRange(); r.selectNodeContents(n); const t = r.getBoundingClientRect(), k = q(n); if (n.matches('button:not(.int-item,.lugar-opt,.dtab,.main-nav-tab,.paf-pill,.lugar-btn,.seccion-btn)') && t.height > 26 && !n.querySelector('*')) mal.push(`partido ${n.textContent}`); if (t.right > k.right + 1) mal.push(`cortado ${n.textContent}`); }
      if (hoja) { const s = q(hoja); if (s.top < 0 || !cabe(s.bottom, innerHeight)) mal.push(`hoja ${s.top}-${s.bottom}`); const k = q(hoja.querySelector('.auth-send-btn')); if (k.bottom > innerHeight || k.top < 0) mal.push('botón de la hoja fuera de pantalla'); for (const n of hoja.querySelectorAll('.sheet-input,.auth-send-btn,.sheet-title')) if (!cabe(q(n).left - s.left, 20)) mal.push(`en la hoja, ${n.className} a ${q(n).left - s.left}`); }
      return mal; });
    if (m.length || errores.length) { mal++; console.log(`${w}x${h}`, caso, v, 'MAL', JSON.stringify(m.slice(0, 5)), ...errores); } if (w === 393) await p.screenshot({ path: `${carpeta}/coord-${caso}-${v}.png` });
  }
  await c.close();
}
await b.close(); console.log(mal ? `${mal} FUERA DE GUÍA` : 'COORDINADOR OK'); process.exitCode = mal ? 1 : 0;
