// Dibujo aproximado del pase en Wallet (el real lo compone el iPhone). Uso: node pruebas/wallet-vista.mjs <salida.png>
import { chromium } from 'playwright'; import fs from 'node:fs'; import qrcode from 'qrcode-generator'; import { contenido } from '../wallet.mjs';
const c = contenido({ pase: 'x', qr: `OV1|k1|prueba|${'x'.repeat(22)}|${'MVILxlWzSVrUtwCSFsAHFaFz5dxhqgOqQp0XT3TQ36A0M9QiTX'.padEnd(86, 'k')}`, correo: 'juan@ejemplo.test', festival: 'Festival de prueba' });
const q = qrcode(0, 'M'); q.addData(c.barcodes[0].message); q.make(); const logo = fs.readFileSync(new URL('../wallet/logo@3x.png', import.meta.url)).toString('base64');
const campo = (f, t) => `<div class=c><small>${f.label}</small><b style="font-size:${t}px">${f.value}</b></div>`;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 600 }, deviceScaleFactor: 2 });
await p.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#8e8e93;padding:40px 8px;font-family:-apple-system,system-ui}#p{background:${c.backgroundColor};color:${c.foregroundColor};border-radius:14px;padding:12px 16px 20px;height:500px;display:flex;flex-direction:column;gap:20px}#p>img{height:30px;align-self:flex-start}small{display:block;font-size:12px;color:${c.labelColor};margin-bottom:2px}b{font-weight:400}.q{background:#fff;border-radius:8px;padding:12px 12px 8px;margin:auto auto 0;color:#000;font-size:13px;text-align:center}.q svg{width:176px;height:176px;display:block;margin-bottom:8px}</style>
<div id=p><img src="data:image/png;base64,${logo}">${campo(c.generic.primaryFields[0], 28)}${campo(c.generic.secondaryFields[0], 17)}<div class=q>${q.createSvgTag({ scalable: true, margin: 0 })}${c.barcodes[0].altText}</div></div>`);
console.log(await p.evaluate(() => ['#p>img', '.c', '.c+.c', '.q'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, r.left, r.right, r.top, r.bottom]; })));
await p.screenshot({ path: process.argv[2] }); await b.close();
