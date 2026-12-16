// Dibuja las imágenes del pase de Wallet con la letra y los colores de la app. Uso: node pruebas/wallet-marca.mjs (escribe en wallet/).
import { chromium } from 'playwright'; import fs from 'node:fs';
const raiz = new URL('../../../../../', import.meta.url), sal = new URL('../wallet/', import.meta.url), b64 = f => fs.readFileSync(new URL(f, raiz)).toString('base64');
const letra = b64('fonts/plus-jakarta-sans-latin-800-normal.woff2'), b = await chromium.launch();
for (const e of [1, 2, 3]) {
  const p = await b.newPage({ deviceScaleFactor: e }), n = e > 1 ? `@${e}x` : '';
  await p.setContent(`<style>@font-face{font-family:P;src:url(data:font/woff2;base64,${letra})}body{margin:0}#l{display:inline-block;padding:4px 1px 4px 0;font:800 22px/1 P;letter-spacing:-.03em;color:#F0EDE8}#l span{color:#F59E0B}#i{display:block;width:29px;height:29px}#b{width:375px;height:144px;background:#201E1B;position:relative;overflow:hidden}#b img{position:absolute;width:290px;right:-100px;top:-73px;clip-path:circle(41.2%)}</style><div id=l>Otro<span>festiv</span></div><img id=i src="data:image/png;base64,${b64('icon-512.png')}"><div id=b><img src="data:image/png;base64,${b64('icon-512.png')}"></div>`);
  await p.evaluate(() => document.fonts.ready); await p.locator('#l').screenshot({ path: new URL(`logo${n}.png`, sal).pathname, omitBackground: true }); await p.locator('#i').screenshot({ path: new URL(`icon${n}.png`, sal).pathname }); await p.locator('#b').screenshot({ path: new URL(`strip${n}.png`, sal).pathname });
}
await b.close();
