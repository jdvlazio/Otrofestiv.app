// Maqueta: coordinador y voluntario dentro de la app. Abre lo PUBLICADO (otrofestiv.app y el ensayo del FICCI) y le agrega en la pantalla
// lo que se propone. No publica ni guarda nada. Uso: node maqueta.mjs <carpeta>
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const { chromium } = createRequire(new URL('../prototipo/package.json', import.meta.url))('playwright');
const S = process.argv[2]; fs.mkdirSync(S, { recursive: true });
const enlace = n => fs.readFileSync(path.join(os.homedir(), '.otrofestiv', n), 'utf8').trim();
const b = await chromium.launch();
const ctx = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-CO', timezoneId: 'America/Bogota', serviceWorkers: 'block' });
  await c.route(u => u.hostname.startsWith('eytx') && !u.pathname.includes('/storage/') || /googletagmanager|google-analytics|sentry/.test(u.hostname), r => r.abort());
  await c.route(/version\.json/, async r => { const x = await r.fetch(); await r.fulfill({ json: { ...(await x.json()), storeGate: false } }); }); return c; };
const caja = (p, sel) => p.evaluate(s => Object.fromEntries(s.map(q => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return [q, r && [r.left, r.top, r.right, r.bottom].map(n => Math.round(n * 10) / 10)]; })), sel);
// Retícula de 8 px y márgenes de 16, para medir a ojo además de con números.
const reglas = p => p.evaluate(() => { const g = document.createElement('div'); g.style.cssText = 'position:fixed;inset:0;z-index:999999;pointer-events:none;background:linear-gradient(90deg,transparent 15.5px,#0ff8 15.5px,#0ff8 16.5px,transparent 16.5px,transparent calc(50% - .5px),#f0f8 calc(50% - .5px),#f0f8 calc(50% + .5px),transparent calc(50% + .5px),transparent calc(100% - 16.5px),#0ff8 calc(100% - 16.5px),#0ff8 calc(100% - 15.5px),transparent calc(100% - 15.5px)),repeating-linear-gradient(0deg,#fff2 0 1px,transparent 1px 8px)'; document.body.append(g); });
const entrada = async (nombre, texto, w = 390, h = 844) => {
  const c = await ctx(w, h), p = await c.newPage(); await p.goto('https://otrofestiv.app/', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 30000 }); await p.waitForTimeout(2800);
  if (texto) await p.evaluate(t => { const x = document.createElement('button'); x.id = 'inv'; x.textContent = t;
    // Debajo de la línea «Tocá un afiche para elegir», que guarda su lugar aunque no se vea: nada salta al elegir festival.
    x.style.cssText = 'background:none;border:none;color:var(--amber);font:var(--w-semi) var(--t-base)/24px var(--font);min-height:44px;padding:0 var(--sp-4);margin-top:var(--sp-2);cursor:pointer';
    const pista = document.querySelector('.splash-hint-pick'); pista.after(x);
    // Teléfono bajo: la entrada ocupa el lugar de la pista y el afiche cede lo que falta.
    if (innerHeight <= 700) { pista.style.display = 'none'; x.style.marginTop = '0'; document.querySelector('#otrofestiv-splash').style.setProperty('--poster-h', '160px'); } }, texto);
  await p.waitForTimeout(300); console.log(nombre, JSON.stringify(await caja(p, ['.splash-wordmark', '.splash-fest-label', '#splash-rail', '#splash-info', '#splash-enter-btn', '#inv', '.splash-tagline'])));
  await p.screenshot({ path: `${S}/${nombre}.png` }); await reglas(p); await p.screenshot({ path: `${S}/${nombre}-guias.png` }); await c.close(); };
const dentro = async (nombre, archivo) => {
  const c = await ctx(390, 844), p = await c.newPage(); await p.goto(enlace(archivo)); await p.waitForFunction(() => { const i = [...document.images]; return i.length && i.every(x => x.complete && x.naturalWidth); }, null, { timeout: 30000 }); await p.waitForTimeout(1200);
  // Los nombres de sala no se cortan después de una preposición (hoy pasa en el lector: va en el plan).
  await p.evaluate(() => { const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/ (de|del|la|el|y|en) /g, ' $1\u00a0'); });
  await p.waitForTimeout(200); console.log(nombre, JSON.stringify(await caja(p, ['.topbar', '.hdr-wordmark', '.hdr-fest-dates'])));
  await p.screenshot({ path: `${S}/${nombre}.png` }); await reglas(p); await p.screenshot({ path: `${S}/${nombre}-guias.png` }); await c.close(); };
await Promise.all([entrada('0-publico', ''), entrada('1-coordinador-entrada', 'Coordinar FICCI 65'), entrada('3-voluntario-entrada', 'Escanear en FICCI 65'), entrada('5-pequeno', 'Coordinar FICCI 65', 360, 640), entrada('6-pequeno-publico', '', 360, 640),
  dentro('2-coordinador-dentro', 'voto-coordinador-ficci.txt'), dentro('4-voluntario-dentro', 'voto-lector-ficci.txt')]);
// Lámina con las cuatro, para verlas juntas en el celular.
const h = await b.newPage({ viewport: { width: 860, height: 1880 }, deviceScaleFactor: 2 }), foto = n => `data:image/png;base64,${fs.readFileSync(`${S}/${n}.png`, 'base64')}`;
await h.setContent(`<style>body{margin:0;background:#2a2a2a;color:#ddd;font:600 18px/24px system-ui;display:grid;grid-template-columns:390px 390px;gap:32px 24px;padding:28px}p{margin:0 0 12px}img{width:390px;display:block;border-radius:24px}</style>`
  + [['1-coordinador-entrada', '1. Coordinador: entrada'], ['2-coordinador-dentro', '2. Coordinador: adentro'], ['3-voluntario-entrada', '3. Voluntario: entrada'], ['4-voluntario-dentro', '4. Voluntario: adentro']].map(([n, t]) => `<div><p>${t}</p><img src="${foto(n)}"></div>`).join(''));
await h.waitForTimeout(300); await h.screenshot({ path: `${S}/lamina.png`, fullPage: true });
await b.close();
