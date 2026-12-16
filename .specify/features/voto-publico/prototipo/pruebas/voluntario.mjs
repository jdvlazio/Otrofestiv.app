// Las pantallas del voluntario: elegir función y escanear. Mide guías y fotografía. La lista se simula: no toca la base.
// Uso: node pruebas/voluntario.mjs <origen https> <carpeta> [afiche1 afiche2 afiche3]   (OBRAS: los tres títulos, en JSON)
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const [, , origen, carpeta, ...afiches] = process.argv; let mal = 0;
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const T = JSON.parse(process.env.OBRAS || '["Obra de prueba A","Una obra de prueba con un título largo de verdad","Obra de prueba C"]'), M = 60e3;
const f = (i, min, t = T[i]) => ({ id: `${i}`, titulo: t, sala: `Sala ${i + 1}`, inicio: new Date(Date.now() + min * M).toISOString() });
const casos = { una: [f(2, -180), f(0, 10), f(1, 200)], dos: [f(0, 10), f(1, 15), f(2, 200)], ninguna: [f(0, 90), f(1, 200)], cerradas: [f(0, -200), f(1, -90)] };
for (const w of [375, 393, 430]) for (const [caso, funciones] of Object.entries(casos)) {
  const c = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage();
  await p.route('**/api/lector', r => r.fulfill({ json: { nombre: 'Beto', festival: 'prueba', publica: '', hora: Date.now(), funciones } }));
  const poner = () => afiches.length && p.evaluate(m => document.querySelectorAll('.ficha').forEach(x => { x.querySelector('img').src = m[x.querySelector('h3').textContent]; }),
    Object.fromEntries(T.map((t, i) => [t, `data:image/*;base64,${readFileSync(afiches[i]).toString('base64')}`])));
  const medir = async (pantalla, grandes) => { await poner(); await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const q = n => n.getBoundingClientRect(), tinta = n => { const r = document.createRange(); r.selectNodeContents(n); return q(r); }, lista = [...document.querySelectorAll('.ficha')];
      const filas = lista.map(x => { const t = [...x.querySelectorAll('h3,.ficha-hora,.ficha-sala,.ficha-estado>*')].map(n => tinta(n).left), i = q(x.querySelector('img')), bt = x.querySelector('button');
        return [i.left - 16, Math.max(...t) - Math.min(...t), bt ? q(bt).left - 16 : 0, bt ? innerWidth - 16 - q(bt).right : 0]; });
      return { grandes: lista.filter(x => x.matches('.grande')).length, filas, sobra: document.documentElement.scrollWidth - innerWidth, fondo: Math.round(q([...document.querySelectorAll('button')].at(-1) || lista.at(-1)).bottom) }; });
    const ok = m.grandes === grandes && [...m.filas.flat(), m.sobra].every(v => Math.abs(v) <= 1) && (pantalla !== 'camara' || m.fondo <= 844); if (!ok) mal++;
    console.log(w, pantalla, ok ? 'ok' : 'MAL', JSON.stringify(m)); if (w === 393) await p.screenshot({ path: `${carpeta}/vol-${pantalla}.png`, fullPage: true }); };
  await p.goto(`${origen}/lector.html#simulado`); await p.locator('.ficha').first().waitFor();
  await medir(caso, { una: 1, dos: 2, ninguna: 1, cerradas: 0 }[caso]);
  const dice = await p.locator('.sec-hdr+.texto').textContent(), debe = { ninguna: 'Todavía no podés escanear.', cerradas: 'Ya no quedan funciones por escanear.' }[caso] || 'Elegí tu función.';
  if (dice !== debe) { mal++; console.log(w, caso, 'MAL texto:', dice); }
  if (caso === 'una') { await p.getByRole('button', { name: 'Escanear' }).click(); await p.getByText('Apuntá al pase').waitFor(); await medir('camara', 0); }
  await c.close();
}
await b.close(); console.log(mal ? `${mal} FUERA DE GUÍA` : 'VOLUNTARIO OK'); process.exitCode = mal ? 1 : 0;
