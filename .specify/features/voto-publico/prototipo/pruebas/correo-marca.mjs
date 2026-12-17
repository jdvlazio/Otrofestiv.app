// Dibuja el logo del correo y fotos del correo a 390 y 320, con y sin retícula, y sin imágenes. Nada se envía.
// Uso: node pruebas/correo-marca.mjs [carpeta para fotos] (escribe web/logo-correo.png)
import { chromium } from 'playwright'; import fs from 'node:fs'; import { carta } from '../correo.mjs';
const FOTOS = process.argv[2], salida = new URL('../web/logo-correo.png', import.meta.url), b = await chromium.launch(), letra = fs.readFileSync(new URL('../../../../../fonts/plus-jakarta-sans-latin-800-normal.woff2', import.meta.url)).toString('base64');
const l = await b.newPage({ deviceScaleFactor: 3 });
await l.setContent(`<style>@font-face{font-family:P;src:url(data:font/woff2;base64,${letra})}body{margin:0}#l{box-sizing:border-box;width:160px;height:48px;padding:8px 12px;background:#0B0A08;font:800 27px/32px P;letter-spacing:-.03em;color:#F0EDE8}#l span{color:#F59E0B}</style><div id=l><b id=t style="font-weight:800">Otro<span>festiv</span></b></div>`);
await l.evaluate(() => document.fonts.ready); console.log('logo', await l.evaluate(() => document.querySelector('#t').getBoundingClientRect().width)); await l.locator('#l').screenshot({ path: salida.pathname });
if (FOTOS) for (const [n, w, imagenes, guias] of [['correo', 390, 1, 0], ['guias', 390, 1, 1], ['320', 320, 1, 0], ['sin-imagenes', 390, 0, 0]]) {
  const p = await b.newPage({ viewport: { width: w, height: 480 }, deviceScaleFactor: 2 }); await p.route('**/logo-correo.png', r => imagenes ? r.fulfill({ path: salida.pathname }) : r.abort());
  await p.setContent(carta('482913').html); await p.waitForTimeout(200);
  if (guias) await p.addStyleTag({ content: 'body::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(#0ff3 0 1px,#0000 1px 8px),linear-gradient(90deg,#0000 23px,#f0f 23px 24px,#0000 24px calc(100% - 24px),#f0f calc(100% - 24px) calc(100% - 23px),#0000 0),linear-gradient(90deg,#0000 calc(50% - .5px),#0f0 0 calc(50% + .5px),#0000 0)}' });
  console.log(n, JSON.stringify(await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, filas: [...document.querySelectorAll('table table td')].map(t => { const r = document.createRange(); r.selectNodeContents(t); const a = r.getBoundingClientRect(); return [a.left, a.right, a.top, a.bottom].map(Math.round); }) }))));
  await p.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true });
}
await b.close();
