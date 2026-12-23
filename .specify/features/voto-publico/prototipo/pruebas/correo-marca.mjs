// Fotos del correo como lo muestra un lector común y como lo muestra Gmail en iPhone, en claro y en oscuro. Nada se envía.
// Con OBRAS=1 u OBRAS=2, el recordatorio.
// Uso: node pruebas/correo-marca.mjs <carpeta> [otro correo.mjs para comparar]
// Gmail es una simulación calibrada con la foto de Juan (16 dic): cambia el doctype por <u>, da vuelta cada color y no toca degradados ni imágenes. No reemplaza al teléfono.
import { chromium } from 'playwright'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const [, , FOTOS, OTRO = new URL('../correo.mjs', import.meta.url).pathname] = process.argv, { carta, cartaRecordatorio } = await import(pathToFileURL(resolve(OTRO)));
const logo = new URL('../web/logo-correo.png', import.meta.url).pathname, b = await chromium.launch(), OBRAS = ['Obra de prueba A', 'Obra de prueba B con un título bastante más largo que el otro'].slice(0, +(process.env.OBRAS ?? 0)).map(titulo => ({ titulo, enlace: 'https://voto.otrofestiv.app/votar.html#x' })), html = (OBRAS.length ? cartaRecordatorio(OBRAS, 'hoy al mediodía') : carta('482913')).html;
const enGmail = (h, estilo) => { const e = /<style>.*?<\/style>/s.exec(h)?.[0] ?? '', [, at, dentro] = /<body([^>]*)>(.*)<\/body>/s.exec(h); return `<body style="margin:0;padding:24px;background:${estilo === 'claro' ? '#fff' : '#131313'}">${estilo === 'sin-hoja' ? '' : e}<div><u></u><div ${at}>${dentro}</div></div></body>`; };
for (const [n, w, modo] of [['comun', 390], ['320', 320], ['gmail-claro', 390, 'claro'], ['gmail-oscuro', 390, 'oscuro'], ['gmail-oscuro-total', 390, 'total'], ['gmail-sin-hoja', 390, 'sin-hoja'], ['guias', 390, 'oscuro']]) {
  const p = await b.newPage({ viewport: { width: w, height: 480 }, deviceScaleFactor: 2 }); await p.route('**/*.png', r => r.fulfill({ path: logo }));
  await p.setContent(modo ? enGmail(html, modo) : html); await p.waitForTimeout(200);
  if (modo && modo !== 'claro') await p.evaluate(total => {
    const vuelta = c => { const v = c.match(/[\d.]+/g).map(Number); if (v[3] === 0) return c; const [r, g, a] = v, M = Math.max(r, g, a) / 255, m = Math.min(r, g, a) / 255, l = (M + m) / 2, d = M - m, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, x = r / 255, y = g / 255, z = a / 255;
      const h = !d ? 0 : M === x ? ((y - z) / d + 6) % 6 : M === y ? (z - x) / d + 2 : (x - y) / d + 4; return `hsl(${h * 60} ${s * 100}% ${(1 - (total ? 1 : .8) * l) * 100}%)`; };
    const P = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
    const antes = [...document.querySelectorAll('div *')].map(e => { const c = getComputedStyle(e); return [e, P.map(k => vuelta(c.getPropertyValue(k)))]; });
    for (const [e, v] of antes) P.forEach((k, i) => e.style.setProperty(k, v[i], 'important'));
  }, modo === 'total');
  console.log(n, JSON.stringify(await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, cajas: [...document.querySelectorAll('img,h1,td[bgcolor],.d')].map(x => { const a = x.getBoundingClientRect(); return [a.left, a.right, a.top, a.bottom].map(Math.round); }) }))));
  if (n === 'guias') await p.addStyleTag({ content: 'body::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(#0ff3 0 1px,#0000 1px 8px),linear-gradient(90deg,#0000 47px,#f0f 47px 48px,#0000 48px calc(100% - 48px),#f0f calc(100% - 48px) calc(100% - 47px),#0000 0),linear-gradient(90deg,#0000 calc(50% - .5px),#0f0 0 calc(50% + .5px),#0000 0)}' });
  await p.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true });
}
await b.close();
