// La pantalla de quien coordina: mide guías y fotografía. Los datos se simulan: no toca la base.
// Uso: node pruebas/coordinador.mjs <origen https> <carpeta> [afiche1 afiche2 afiche3]   (OBRAS: los tres títulos, en JSON)
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const [, , origen, carpeta, ...afiches] = process.argv, b = await chromium.launch(), M = 60e3, ya = Date.now(); let mal = 0;
const T = JSON.parse(process.env.OBRAS || '["Obra de prueba A","Una obra de prueba con un título largo de verdad","Obra de prueba C"]');
const f = (i, min, escaneos = 0, conteo = null, motivo = 'sin escaneos') => ({ id: `${i}`, titulo: T[i], sala: `Sala ${i + 1}`, inicio: new Date(ya + min * M).toISOString(), abre: new Date(ya + (min + 120) * M).toISOString(), cierra: new Date(ya + 1440 * M).toISOString(), escaneos, conteo, motivo, obra: `o${i}`, cancelada: motivo === 'cancelada' });
const casos = { antes: [[f(0, 90), f(1, 200), f(2, 300)], [1, 0, 0]], dia: [[f(0, -200, 13, 20, null), f(1, -60, 8, null, 'falta el conteo de asistentes'), f(2, 200)], [1, 0, 0]], contadas: [[f(0, -200, 13, 20, null), f(1, -100, 30, 20, 'más escaneos que asistentes')], [0, 0]],
  varias: [[f(0, -200), f(1, -100), f(2, -50, 0, null, 'cancelada')], [1, 0, 0]], cerrada: [[f(0, -200, 13, 20, null), f(1, -100)], [0, 0]] };
for (const w of [375, 393, 430]) for (const [caso, [funciones, tamanos]] of Object.entries(casos)) {
  const c = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage(), errores = []; p.on('pageerror', e => errores.push(e.message));
  await p.route('**/api/coord/ver', r => r.fulfill({ json: { ahora: ya, festival: { nombre: 'Festival de prueba' }, funciones, cierre: ya + (caso === 'cerrada' ? -1 : 1440) * M, voluntarios: [{ id: 'v', nombre: 'Beto' }], corregibles: [], correccion: null,
    revisar: caso === 'dia' ? [{ titulo: T[0], hora: ya, nombre: 'Beto', motivo: 'fuera de horario' }] : [], mensajes: [{ creado: ya, correo: 'prueba@ejemplo.test', texto: 'Tu código es 000000' }] } }));
  await p.goto(`${origen}/coordinador.html#simulado`); await p.locator('.ficha').first().waitFor();
  if (afiches.length) await p.evaluate(m => document.querySelectorAll('.ficha').forEach(x => { x.querySelector('img').src = m[x.querySelector('h3').textContent]; }),
    Object.fromEntries(T.map((t, i) => [t, `data:image/*;base64,${readFileSync(afiches[i]).toString('base64')}`])));
  await p.waitForTimeout(300);
  const m = await p.evaluate(() => { const q = n => n.getBoundingClientRect(), tinta = n => { const r = document.createRange(); r.selectNodeContents(n); return q(r); }, lista = [...document.querySelectorAll('.ficha')];
    return { tamanos: lista.map(x => +x.matches('.grande')), sobra: document.documentElement.scrollWidth - innerWidth,
      filas: lista.map(x => { const t = [...x.querySelectorAll('h3,.ficha-hora,.ficha-sala,.ficha-estado>*')].map(n => tinta(n).left), a = x.querySelector('.conteo');
        return [q(x.querySelector('img')).left - 16, Math.max(...t) - Math.min(...t), ...(a ? [q(a).left - 16, innerWidth - 16 - q(a).right, tinta(a.querySelector('.texto')).left - 16] : [])]; }),
      partidos: [...document.querySelectorAll('button')].filter(n => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length > 1; }).map(n => n.textContent) }; });
  const ok = `${m.tamanos}` === `${tamanos}` && [...m.filas.flat(), m.sobra].every(v => Math.abs(v) <= 1) && !m.partidos.length && !errores.length; if (!ok) mal++;
  console.log(w, caso, ok ? 'ok' : 'MAL', JSON.stringify(m), ...errores); if (w === 393) await p.screenshot({ path: `${carpeta}/coord-${caso}.png`, fullPage: true });
  await c.close();
}
await b.close(); console.log(mal ? `${mal} FUERA DE GUÍA` : 'COORDINADOR OK'); process.exitCode = mal ? 1 : 0;
