// Dibuja la franja del correo y fotos a 390, 342 (el ancho que deja Gmail en iPhone) y 320, en claro, en oscuro y dado vuelta como Gmail. Nada se envía.
// Uso: node pruebas/correo-marca.mjs [carpeta para fotos] (escribe web/correo-logo.png y web/correo-franja.png)
// «gmail» es una simulación: invierte la luminosidad y deja las imágenes quietas, como en la foto de Juan. No reemplaza al teléfono.
import { chromium } from 'playwright'; import fs from 'node:fs'; import { carta } from '../correo.mjs';
const FOTOS = process.argv[2], web = n => new URL(`../web/${n}.png`, import.meta.url).pathname, b = await chromium.launch(), letra = fs.readFileSync(new URL('../../../../../fonts/plus-jakarta-sans-latin-800-normal.woff2', import.meta.url)).toString('base64');
const l = await b.newPage({ deviceScaleFactor: 3 });
await l.setContent(`<style>@font-face{font-family:P;src:url(data:font/woff2;base64,${letra})}body{margin:0}#l,#f{background:#0B0A08}#l{box-sizing:border-box;width:176px;height:64px;padding:16px 0 16px 24px;font:800 27px/32px P;letter-spacing:-.03em;color:#F0EDE8}#l span{color:#F59E0B}#f{width:8px;height:64px}</style><div id=l><b id=t style="font-weight:800">Otro<span>festiv</span></b></div><div id=f></div>`);
await l.evaluate(() => document.fonts.ready); console.log('logo', await l.evaluate(() => document.querySelector('#t').getBoundingClientRect().right)); await l.locator('#l').screenshot({ path: web('correo-logo') }); await l.locator('#f').screenshot({ path: web('correo-franja') });
if (FOTOS) for (const [n, w, modo, imagenes, guias] of [['claro', 390, 'light', 1, 0], ['oscuro', 390, 'dark', 1, 0], ['gmail', 342, 'gmail', 1, 0], ['guias', 342, 'gmail', 1, 1], ['320', 320, 'light', 1, 0], ['sin-imagenes', 390, 'light', 0, 0]]) {
  const p = await b.newPage({ viewport: { width: w, height: 480 }, deviceScaleFactor: 2, colorScheme: modo === 'dark' ? 'dark' : 'light' });
  await p.route('**/correo-*.png', r => imagenes ? r.fulfill({ path: web(/correo-\w+/.exec(r.request().url())[0]) }) : r.abort());
  await p.setContent(carta('482913').html); await p.waitForTimeout(200);
  if (modo === 'gmail') await p.addStyleTag({ content: 'html{background:#fff;filter:invert(.93) hue-rotate(180deg)}img{filter:invert(1) hue-rotate(180deg)}' });
  if (guias) await p.addStyleTag({ content: 'body::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(#0ff5 0 1px,#0000 1px 8px),linear-gradient(90deg,#0000 23px,#f0f 23px 24px,#0000 24px calc(100% - 24px),#f0f calc(100% - 24px) calc(100% - 23px),#0000 0),linear-gradient(90deg,#0000 calc(50% - .5px),#0f0 0 calc(50% + .5px),#0000 0)}' });
  console.log(n, JSON.stringify(await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, cajas: [...document.querySelectorAll('img,h1,td.c,td.s')].map(x => { const a = x.getBoundingClientRect(); return [x.className || x.tagName, ...[a.left, a.right, a.top, a.bottom].map(Math.round)]; }) }))));
  await p.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true });
}
await b.close();
