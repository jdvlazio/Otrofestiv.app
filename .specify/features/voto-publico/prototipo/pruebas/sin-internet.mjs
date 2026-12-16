// Cerrar y volver a abrir sin internet: el pase y el lector abren con lo guardado, y una versión nueva llega entera.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import assert from 'node:assert/strict';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), U = 'https://127.0.0.1:8556/', PERFIL = `${T}/perfil`;
const prender = async () => { const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: '8556' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); }); return s; };
const apagar = s => new Promise(r => { s.removeAllListeners('exit'); s.on('exit', r); s.kill(); });
const abrir = () => chromium.launchPersistentContext(PERFIL, { args: ['--ignore-certificate-errors'], viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
const api = async (r, b) => (await fetch(`${U}api/${r}`, { method: 'POST', body: JSON.stringify(b) })).json();
let s = await prender(), c;
try {
  const clave = JSON.parse(fs.readFileSync(`${T}/llaves.json`)).coord, correo = 'guardado@ejemplo.test';
  await api('codigo', { correo }); const cod = JSON.stringify((await api('coord/ver', { clave })).mensajes).match(/\b\d{6}\b/)[0];
  const { sesion } = await api('entrar', { correo, codigo: cod }), { enlace } = await api('coord/invitar', { clave, nombre: 'Beto', funciones: ['f1', 'f2', 'f3'] });
  c = await abrir(); let p = await c.newPage(); await p.goto(U); await p.evaluate(x => localStorage.setItem('voto.sesion', x), sesion);
  await p.reload(); await p.locator('.qr svg').waitFor(); const qr = await p.locator('.qr svg').innerHTML();
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  p = await c.newPage(); await p.goto(enlace); await p.getByRole('heading', { name: 'Hola, Beto' }).waitFor();
  // Navegador cerrado y servidor apagado: no hay de dónde bajar nada.
  await c.close(); await apagar(s); s = null; c = await abrir();
  p = await c.newPage(); const errores = []; p.on('pageerror', e => errores.push(e.message));
  await p.goto(U); await p.locator('.qr svg').waitFor({ timeout: 8000 }); assert.equal(await p.locator('.qr svg').innerHTML(), qr, 'el mismo pase');
  await p.reload(); await p.locator('.qr svg').waitFor({ timeout: 8000 }); if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/pase-sin-internet-reabierto.png` });
  await p.goto(enlace); await p.getByRole('heading', { name: 'Hola, Beto' }).waitFor({ timeout: 8000 });
  await p.getByRole('button', { name: 'Escanear' }).first().click(); await p.locator('#cuenta').waitFor();
  assert.ok(await p.evaluate(() => typeof window.jsQR === 'function' && document.fonts.load('700 16px "Plus Jakarta Sans"').then(f => f.length > 0)), 'lector de QR y letra guardados');
  assert.deepEqual(errores, []);
  // Vuelve el servidor con otra versión: el guardado viejo se cambia solo por el nuevo.
  s = await prender(); await p.goto(U); await p.locator('.qr svg').waitFor();
  await p.evaluate(() => caches.open('voto-vieja')); const cajas = await p.evaluate(() => caches.keys()); assert.ok(cajas.length === 2);
  await p.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); }); await p.goto('about:blank'); await p.goto(U);
  await p.waitForFunction(async () => (await caches.keys()).length === 1, null, { timeout: 15000 });
  assert.equal((await fetch(`${U}coordinador.html`)).status, 200);
  console.log('SIN INTERNET OK');
} finally { await c?.close().catch(() => {}); if (s) await apagar(s); fs.rmSync(T, { recursive: true, force: true }); }
