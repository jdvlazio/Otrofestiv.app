// Sale una versión nueva con la página abierta: se pone al día sola, sin cortar a nadie, sin mezclar piezas y sin quedarse recargando.
// Dos celulares: uno que guarda las páginas (Safari, Chrome, Android) y uno que no puede (la app de iPhone). El servidor se simula; nada sale de este computador.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const API = 'https://voto.ejemplo.test/funcion', TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-version-')); execFileSync('node', ['--no-warnings', 'compilar.mjs', '--equipo', API, T], { cwd: new URL('..', import.meta.url) });
const V1 = JSON.parse(fs.readFileSync(`${T}/equipo/version.json`)).version, V2 = 'dosdosdosdos', leer = f => fs.readFileSync(f);
const roles = [{ festival: 'f', nombre: 'FICCI 66', rol: 'coordinador' }], M = 60e3, ya = Date.now(), iso = m => new Date(ya + m * M).toISOString();
const ver = { ahora: ya, huella: 'h', programa: 'p', festival: { nombre: 'FICCI 66' }, funciones: [{ id: 'f1', obra: 'o', titulo: 'Prueba', sala: 'Sala 1', inicio: iso(90), abre: iso(60), cierra: iso(300), escaneos: 0, por_revisar: 0, motivo: 'sin escaneos' }], cierre: ya + 1440 * M, voluntarios: [], revisar: [], corregibles: [], mensajes: [] };
const b = await chromium.launch();

async function celular(guarda) {
  let version = V1, falta = ''; const pedidas = [];
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), f = path.join(T, u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname); pedidas.push(q.url);
    if (u.pathname === falta || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
    const texto = /\.(html|js|json)$/.test(f), c = texto ? String(leer(f)).replaceAll(V1, version) : leer(f);
    // Como GitHub Pages: diez minutos en la memoria del celular.
    r.writeHead(200, { 'content-type': TIPO[f.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(c); });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok)); const U = `http://127.0.0.1:${s.address().port}/equipo/coordinador.html?f=f`;
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: guarda ? 'allow' : 'block' }), p = await c.newPage(), errores = []; let cargas = 0;
  p.on('pageerror', e => errores.push(e.message)); p.on('framenavigated', f => { if (f === p.mainFrame()) cargas++; });
  await c.addInitScript(r => localStorage.setItem('otrofestiv_equipo', JSON.stringify({ sesion: 's', roles: r, correo: 'vale@x.co', app: true })), roles);
  await c.route(`${API}/**`, r => { const ruta = r.request().url().slice(API.length + 1); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: ruta === 'coord/ver' ? ver : ruta === 'coord/afiches' ? { obras: { o: {} } } : { roles } }); });
  const dentro = () => p.locator('.int-item').first().waitFor({ timeout: 8000 });
  const lleva = () => p.evaluate(() => [...new Set([...document.querySelectorAll('script[src],link[href]')].map(n => new URL(n.src || n.href).searchParams.get('v')))]);
  const irYVolver = () => p.evaluate(() => { for (const h of [true, false]) { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  const llega = v => p.waitForFunction(v => document.querySelector('script[type=module]')?.src.endsWith(v) && document.querySelector('.int-item'), v, { timeout: 10000 });
  return { p, U, errores, pedidas, dentro, lleva, irYVolver, llega, publicar: v => { version = v; }, sinPieza: f => { falta = f; }, cargas: () => cargas, cerrar: async () => { await c.close(); s.close(); } };
}

async function versionNueva(guarda, primera) {
  const x = await celular(guarda), { p } = x; await p.goto(x.U); await x.dentro(); assert.deepEqual(await x.lleva(), [V1]);
  if (guarda) { await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); if (!primera) { await p.reload(); await x.dentro(); } }
  // Sin novedades, ir y volver no recarga.
  let antes = x.cargas(); await x.irYVolver(); await p.waitForTimeout(800); assert.equal(x.cargas(), antes, 'sin versión nueva no se recarga');
  // Con una hoja abierta espera; al cerrarla y volver, se pone al día.
  await p.locator('.int-item .abrir, .int-item').first().click(); await p.locator('.av-sheet-overlay.open').waitFor(); x.publicar(V2); x.pedidas.length = 0;
  await x.irYVolver(); await p.waitForTimeout(2500); assert.equal(x.cargas(), antes, 'no se corta lo que se está haciendo');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); await x.irYVolver(); await x.llega(V2); assert.deepEqual(await x.lleva(), [V2], 'todas las piezas de la misma versión');
  assert.ok(!x.pedidas.some(u => u.includes(V1)), 'no se pide nada de la versión anterior');
  // Una sola recarga: no queda en bucle.
  antes = x.cargas(); for (let i = 0; i < 3; i++) { await x.irYVolver(); await p.waitForTimeout(400); } assert.equal(x.cargas(), antes, 'no queda recargando'); assert.deepEqual(x.errores, []); await x.cerrar();
}
async function piezaPerdida() {
  const x = await celular(false), { p } = x; x.sinPieza('/equipo/panel/estado.js'); await p.goto(x.U).catch(() => {});
  await p.getByRole('button', { name: 'Reintentar' }).waitFor({ timeout: 10000 }); assert.equal(x.cargas(), 2, 'lo intenta una vez más, y solo una');
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/reintentar.png` });
  x.sinPieza(''); await p.getByRole('button', { name: 'Reintentar' }).click(); await x.dentro(); await x.cerrar();
}
try { await Promise.all([versionNueva(true), versionNueva(true, true), versionNueva(false), piezaPerdida()]); console.log('ACTUALIZAR OK'); } finally { await b.close(); fs.rmSync(T, { recursive: true, force: true }); }
