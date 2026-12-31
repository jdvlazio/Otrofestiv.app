// La app y las páginas del equipo en el mismo sitio, armadas como las arma la publicación: cada una con su guardado sin internet.
// Una versión nueva de la app no recarga ni vacía lo del equipo, y lo del equipo no toca lo de la app. El servidor se simula; nada sale de este computador.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const raiz = new URL('../../../../../', import.meta.url).pathname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-convive-')), API = 'https://voto.ejemplo.test/funcion';
const TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg' };
let version = 1, caido = false; const s = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), rel = u.endsWith('/') ? `${u}index.html` : u, enEquipo = u.startsWith('/equipo/'), f = path.join(enEquipo ? T : raiz, rel);
  if (caido) return q.socket.destroy(); if (!fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  let c = fs.readFileSync(f); if (u === '/sw.js') c = `${c}\n// ${version}`; r.writeHead(200, { 'content-type': TIPO[rel.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(c); });
await new Promise(ok => s.listen(0, '127.0.0.1', ok)); const U = `http://127.0.0.1:${s.address().port}`;
execFileSync('node', ['--no-warnings', 'compilar.mjs', '--equipo', API, T], { cwd: new URL('..', import.meta.url) });
const c = await chromium.launchPersistentContext(`${T}/perfil`, { viewport: { width: 390, height: 844 } }), errores = [], roles = [{ festival: 'f', nombre: 'FICCI 66', rol: 'voluntario' }];
const funcion = { id: 'f1', titulo: 'Prueba', sala: 'Sala 1', inicio: new Date(Date.now() + 36e5).toISOString(), antes: 30 };
await c.route(`${API}/**`, r => { const ruta = r.request().url().slice(API.length + 1); return caido ? r.abort() : r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: ruta === 'lector' ? { nombre: 'Vale', publica: '', hora: Date.now(), funciones: [funcion] } : ruta === 'equipo/salir' ? { ok: true } : { roles } }); });
const cajas = p => p.evaluate(() => caches.keys());
try {
  const app = await c.newPage(); await app.goto(U); await app.waitForFunction(() => navigator.serviceWorker.getRegistration('/').then(r => r?.active?.state === 'activated'), null, { timeout: 30000 });
  await app.evaluate(r => localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 's', roles: r, correo: 'vale@x.co', app: true })), roles);
  const p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); p.on('console', m => /Content Security|Refused/.test(m.text()) && errores.push(m.text()));
  // Con un solo modo, la puerta lleva derecho.
  await p.goto(`${U}/equipo/`); await p.waitForURL(/lector\.html\?f=f$/); await p.getByRole('heading', { name: 'Hola, Vale' }).waitFor();
  await p.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/equipo/sw.js'), null, { timeout: 15000 });
  // Al pasar de la app al equipo, la página se vuelve a abrir sola una vez: se espera a que termine.
  await p.waitForTimeout(1500); await p.getByRole('heading', { name: 'Hola, Vale' }).waitFor();
  const antes = await cajas(p), delEquipo = antes.filter(x => x.startsWith('voto-')); assert.equal(delEquipo.length, 1); assert.ok(antes.length > 1, 'la app también tiene lo suyo');
  assert.ok(!(await p.evaluate(async () => { for (const n of await caches.keys()) if (!n.startsWith('voto-')) for (const r of await (await caches.open(n)).keys()) if (new URL(r.url).pathname.startsWith('/equipo/')) return true; return false; })), 'la app no guarda páginas del equipo');
  // Sale una versión nueva de la app mientras alguien escanea.
  await p.evaluate(() => { window.sigue = true; }); version = 2; await app.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/'); const listo = new Promise(ok => r.addEventListener('updatefound', () => { const n = r.installing; n.addEventListener('statechange', () => n.state === 'activated' && ok()); })); r.update(); return listo.catch(() => {}); }).catch(() => {});
  await app.waitForTimeout(2500); assert.equal(await p.evaluate(() => window.sigue), true, 'no se recarga a quien escanea'); assert.deepEqual((await cajas(p)).filter(x => x.startsWith('voto-')), delEquipo, 'lo guardado del equipo sigue');
  // Sin señal: el equipo abre, incluida la puerta.
  caido = true; await p.goto(`${U}/equipo/`); await p.waitForURL(/lector\.html/); await p.getByRole('heading', { name: 'Hola, Vale' }).waitFor({ timeout: 8000 }); caido = false;
  // Cerrar sesión acá deja la marca para que la app cierre la suya, y vuelve a la app.
  await p.getByRole('button', { name: 'Cuenta', exact: true }).click(); await p.getByRole('button', { name: 'Cerrar sesión' }).click(); await p.waitForURL(`${U}/`);
  assert.equal(await p.evaluate(() => localStorage.getItem('otrofestiv_equipo') || ''), '');
  assert.deepEqual(errores, []); console.log('CONVIVENCIA OK');
} finally { await c.close(); s.close(); fs.rmSync(T, { recursive: true, force: true }); }
