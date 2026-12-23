// Maqueta: coordinador y voluntario dentro de la app. Abre lo PUBLICADO (otrofestiv.app y el ensayo del FICCI) y le agrega en la pantalla
// lo que se propone. No publica ni guarda nada. Uso: node maqueta.mjs <carpeta>
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const { chromium } = createRequire(new URL('../prototipo/package.json', import.meta.url))('playwright');
const S = process.argv[2]; fs.mkdirSync(S, { recursive: true });
const enlace = n => fs.readFileSync(path.join(os.homedir(), '.otrofestiv', n), 'utf8').trim();
const b = await chromium.launch();
const ctx = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-CO', timezoneId: 'America/Bogota', serviceWorkers: 'block', bypassCSP: true });
  await c.route(u => u.hostname.startsWith('eytx') && !u.pathname.includes('/storage/') || /googletagmanager|google-analytics|sentry/.test(u.hostname), r => r.abort());
  await c.route(/version\.json/, async r => { const x = await r.fetch(); await r.fulfill({ json: { ...(await x.json()), storeGate: false } }); }); return c; };
const caja = (p, sel) => p.evaluate(s => Object.fromEntries(s.map(q => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return [q, r && [r.left, r.top, r.right, r.bottom].map(n => Math.round(n * 10) / 10)]; })), sel);
// Retícula de 8 px y márgenes de 16, para medir a ojo además de con números.
const reglas = p => p.evaluate(() => { const g = document.createElement('div'); g.style.cssText = 'position:fixed;inset:0;z-index:999999;pointer-events:none;background:linear-gradient(90deg,transparent 15.5px,#0ff8 15.5px,#0ff8 16.5px,transparent 16.5px,transparent calc(50% - .5px),#f0f8 calc(50% - .5px),#f0f8 calc(50% + .5px),transparent calc(50% + .5px),transparent calc(100% - 16.5px),#0ff8 calc(100% - 16.5px),#0ff8 calc(100% - 15.5px),transparent calc(100% - 15.5px)),repeating-linear-gradient(0deg,#fff2 0 1px,transparent 1px 8px)'; document.body.append(g); });
// Los estilos de la cuenta salen de la app, no se inventan otros.
const CSS = fs.readFileSync(new URL('../../../../index.html', import.meta.url), 'utf8').split('\n').filter(l => /^\.(auth-|hdr-top|sync-dot)/.test(l)).join('\n');
const TRAZO = { asistente: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8', coordinador: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', voluntario: 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10', si: 'M20 6 9 17l-5-5' };
const ico = (d, c, n = 20) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const modos = (roles, puesto, fest = 'FICCI 65') => `<div id="modos" style="margin:0 calc(-1*var(--sp-5)) var(--sp-5);border-bottom:1px solid var(--bdr)">` + ['asistente', ...roles].map(r => { const si = r === puesto;
  return `<button id="m-${r}" style="display:flex;align-items:center;gap:var(--sp-3);width:100%;min-height:56px;padding:0 var(--sp-5);background:none;border:none;border-top:1px solid var(--bdr);font-family:var(--font);text-align:left;color:var(--${si ? 'white' : 'gray'})">${ico(TRAZO[r], si ? 'var(--amber)' : 'currentColor')}<span style="font-size:var(--t-base);font-weight:var(--w-semi)">${r[0].toUpperCase() + r.slice(1)}</span>${r === 'asistente' ? '' : `<span style="font-size:var(--t-sm);color:var(--gray)">${fest}</span>`}<span style="margin-left:auto;display:flex">${si ? ico(TRAZO.si, 'var(--amber)') : ''}</span></button>`; }).join('') + '</div>';
const CUENTA = ['.auth-sheet-inner', '.auth-sheet-title', '#auth-signed-email', '#m-asistente', '#m-coordinador', '#m-voluntario', '.auth-signout-btn', '#auth-delete-btn'];
// La cuenta, abierta dentro del FICCI 65. Correo de ejemplo: no es de nadie.
let hoja; // la hoja real de la app, para mostrarla también en el modo coordinador
const cuenta = async (nombre, roles, correo, w = 390, h = 844, abierto = 'ficci65', fest) => {
  const c = await ctx(w, h), p = await c.newPage(); await p.goto('https://otrofestiv.app/', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 30000 });
  await p.evaluate(id => { const c = FESTIVAL_CONFIG[id]; selectSplashFest(c.name, `${c.city} · ${c.dates} ${c.year || ''}`, id); }, abierto);
  await p.waitForTimeout(400); await p.locator('.splash-enter-btn').click(); await p.waitForSelector('.poster-card, .plist-item, .dtab', { timeout: 20000 }); await p.waitForTimeout(4500);
  await p.locator('#auth-btn').click(); await p.waitForTimeout(400);
  const html = await p.evaluate(([m, correo]) => { const $ = i => document.getElementById(i); $('auth-sheet-step1').remove(); $('auth-sheet-step2').remove(); $('auth-sheet-step3').style.display = 'block'; $('auth-signed-email').textContent = correo; $('auth-btn').classList.add('signed-in'); $('auth-avatar').textContent = correo[0].toUpperCase();
    if (m) $('auth-signed-email').insertAdjacentHTML('afterend', m); return $('auth-sheet').outerHTML; }, [roles && modos(roles, 'asistente', fest), correo]);
  await p.waitForTimeout(500); console.log(nombre, JSON.stringify(await caja(p, CUENTA)), 'desborda:', await p.evaluate(() => document.querySelector('.auth-sheet-inner').getBoundingClientRect().top < 0));
  await p.screenshot({ path: `${S}/${nombre}.png` }); await reglas(p); await p.screenshot({ path: `${S}/${nombre}-guias.png` }); await c.close(); return html; };
const dentro = async (nombre, archivo, hacer) => {
  const c = await ctx(390, 844), p = await c.newPage(); await p.goto(enlace(archivo));
  for (let i = 0; ; i++) { try { await p.waitForFunction(() => { const i = [...document.images]; return i.length && i.every(x => x.complete && x.naturalWidth && !x.src.startsWith('data:')); }, null, { timeout: 10000 }); break; } catch (e) { if (i === 2) throw e; await p.reload(); } }
  await p.waitForTimeout(1500);
  // Los nombres de sala no se cortan después de una preposición (hoy pasa en el lector: va en el plan).
  await p.evaluate(() => { const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/ (de|del|la|el|y|en) /g, ' $1\u00a0'); });
  await p.addStyleTag({ content: CSS });
  await p.evaluate(l => { document.querySelector('.hdr-top').insertAdjacentHTML('beforeend', `<button class="auth-btn signed-in" id="auth-btn" style="margin-left:auto"><span class="auth-avatar">${l}</span></button>`); }, archivo.includes('lector') ? 'V' : 'C');
  if (hacer) await hacer(p);
  await p.waitForTimeout(200); console.log(nombre, JSON.stringify(await caja(p, ['.topbar', '.hdr-wordmark', '#auth-btn', '.hdr-fest-dates'])));
  await p.screenshot({ path: `${S}/${nombre}.png` }); await reglas(p); await p.screenshot({ path: `${S}/${nombre}-guias.png` }); await c.close(); };
// La hoja de invitar que ya existe, con el correo agregado y sin QR. Solo se abre: no se invita a nadie.
const invitar = async p => { await p.getByRole('button', { name: 'Voluntarios' }).click(); await p.getByRole('button', { name: 'Invitar voluntario' }).first().click(); await p.waitForSelector('.sheet-input'); await p.waitForTimeout(500);
  await p.evaluate(() => { const i = document.querySelector('.sheet-input'), r = i.previousElementSibling, r2 = r.cloneNode(true), i2 = i.cloneNode(true); r2.textContent = 'Email'; i2.type = 'email'; i2.id = 'correo'; i.after(r2, i2);
    [...document.querySelectorAll('button')].find(b => b.textContent === 'Crear invitación').textContent = 'Invitar'; });
  console.log('hoja', JSON.stringify(await caja(p, ['.sheet-title', '.sheet-input', '#correo', '.pie']))); };
// La misma hoja de cuenta, abierta desde el modo coordinador: el visto cambia de fila.
const cambiar = async p => { await p.evaluate(([h, m]) => { document.body.insertAdjacentHTML('beforeend', h); document.getElementById('modos').outerHTML = m; }, [hoja, modos(['coordinador'], 'coordinador')]); await p.waitForTimeout(500); console.log('volver', JSON.stringify(await caja(p, CUENTA))); };
[hoja] = await Promise.all([cuenta('1-cuenta-coordinador', ['coordinador'], 'coordinacion@ejemplo.com'), cuenta('1-otro-festival', ['coordinador'], 'coordinacion@ejemplo.com', 390, 844, 'ficgo2026', 'FICCI 66'), cuenta('0-publico', null, 'publico@ejemplo.com'), cuenta('5-cuenta-voluntario', ['voluntario'], 'voluntario@ejemplo.com'),
  cuenta('7-pequeno-dos-roles', ['coordinador', 'voluntario'], 'coordinacion@ejemplo.com', 360, 640)]);
// Antes de que haya programa: las mismas pestañas, y Funciones vacía con el aviso.
const sinPrograma = p => p.evaluate(() => { const ic = document.querySelector('.main-nav-tab svg').outerHTML; document.querySelectorAll('.topbar .programa-mode-bar, .topbar .nav-row, .topbar .programa-active-filter').forEach(x => x.remove());
  const barra = document.querySelector('.hdr-fest-dates'); barra.textContent = ''; const w = document.createTreeWalker(document.querySelector('.topbar'), 4); while (w.nextNode()) if (w.currentNode.data === 'Ensayo · FICCI 65') w.currentNode.data = 'FICCI 66';
  const m = document.querySelector('.int-item').closest('main, .ag-view, #vista') || document.querySelector('.int-item').parentElement.parentElement;
  m.innerHTML = `<div class="empty-state-hero"><span class="empty-state-icon">${ic}</span><div class="empty-state-title">Todavía no hay funciones</div><div class="empty-state-sub">Van a aparecer acá cuando\u00a0tengamos el programa.<br>Ya podés invitar voluntarios.</div></div>`; });
// De a una: abrirlas a la vez y cortarlas ensucia las conexiones del servidor del voto.
await dentro('2-antes', 'voto-coordinador-ficci.txt', sinPrograma);
await dentro('2-coordinador', 'voto-coordinador-ficci.txt');
await dentro('3-volver', 'voto-coordinador-ficci.txt', cambiar);
await dentro('4-invitar', 'voto-coordinador-ficci.txt', invitar);
await dentro('6-voluntario', 'voto-lector-ficci.txt');
// Lámina con las cuatro, para verlas juntas en el celular.
const h = await b.newPage({ viewport: { width: 860, height: 1880 }, deviceScaleFactor: 2 }), foto = n => `data:image/png;base64,${fs.readFileSync(`${S}/${n}.png`, 'base64')}`;
await h.setContent(`<style>body{margin:0;background:#2a2a2a;color:#ddd;font:600 18px/24px system-ui;display:grid;grid-template-columns:390px 390px;gap:32px 24px;padding:28px}p{margin:0 0 12px}img{width:390px;display:block;border-radius:24px}</style>`
  + [['1-otro-festival', '1. Su cuenta, desde cualquier festival'], ['2-antes', '2. Antes de tener programa'], ['2-coordinador', '3. Con el programa'], ['3-volver', '4. Vuelve por el mismo lugar'], ['4-invitar', '5. Invita con el correo'], ['6-voluntario', '6. Voluntario: adentro']].map(([n, t]) => `<div><p>${t}</p><img src="${foto(n)}"></div>`).join(''));
await h.waitForTimeout(300); await h.screenshot({ path: `${S}/lamina.png`, fullPage: true });
await b.close();
