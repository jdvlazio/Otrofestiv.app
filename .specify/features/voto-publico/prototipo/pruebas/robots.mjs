// La inscripción con el control antirobots de verdad y las claves públicas de prueba de Cloudflare. Necesita internet.
// Uso: node pruebas/robots.mjs [carpeta para fotos]
import { yaTengo } from './ayuda.mjs'; import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const FOTOS = process.argv[2], WEB = 'https://127.0.0.1:8557', PASA = '1x0000000000000000000000000000000AA';
const b = await chromium.launch(); let s, T;
const con = async (sitio, secreta, f) => {
  T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')); s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: '8557', VOTO_ROBOTS_SITIO: sitio, VOTO_ROBOTS_SECRETA: secreta }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage(), csp = [], codigos = [];
  p.on('console', m => /Content Security Policy/.test(m.text()) && csp.push(m.text())); p.on('request', r => r.url().endsWith('/api/codigo') && codigos.push(r.postDataJSON())); p.on('pageerror', e => csp.push(e.message));
  try { await f(p, { codigos, llamar: async d => (await c.request.post(`${WEB}/api/codigo`, { data: d })).json(), foto: async n => { if (FOTOS) { await p.waitForTimeout(400); await p.screenshot({ path: `${FOTOS}/robots-${n}.png` }); } } }); assert.deepEqual(csp, []); }
  finally { s.removeAllListeners('exit'); await new Promise(r => { s.on('exit', r); s.kill(); }); await c.close(); fs.rmSync(T, { recursive: true, force: true }); }
};
const enviar = async (p, correo = 'ana@ejemplo.test') => { await p.getByLabel('Tu email').fill(correo); await p.getByRole('button', { name: 'Enviar código' }).click(); }, sigue = p => p.getByRole('heading', { name: 'Ingresá el código' }).waitFor({ timeout: 15000 }), noSePudo = p => p.getByText('No se pudo. Intentá de nuevo.').waitFor({ timeout: 15000 });
try {
  // Persona: no ve nada y sigue. Sin prueba, o inventada por fuera de la página, no hay código.
  await con('1x00000000000000000000AA', PASA, async (p, { codigos, llamar, foto }) => {
    await p.goto(WEB); await yaTengo(p); await p.waitForTimeout(2500); await foto('persona'); await enviar(p); await sigue(p); assert.equal(codigos.length, 1); assert.ok(codigos[0].robots);
    for (const r of [undefined, '', 5]) assert.deepEqual(await llamar({ correo: 'beto@ejemplo.test', robots: r }), { error: 'robot' });
    await p.getByRole('button', { name: 'No me llegó' }).click(); await enviar(p, 'caro@ejemplo.test'); await sigue(p); assert.equal(codigos.length, 2); });
  // El servidor la rechaza, o la prueba ya se usó.
  for (const [n, k] of [['rechazada', '2x0000000000000000000000000000000AA'], ['repetida', '3x0000000000000000000000000000000AA']]) await con('1x00000000000000000000AA', k, async (p, { foto }) => { await p.goto(WEB); await yaTengo(p); await enviar(p); await noSePudo(p); assert.equal(await p.getByLabel('Tu email').inputValue(), 'ana@ejemplo.test'); await foto(n); });
  // La página no consigue la prueba: ni siquiera pide el código.
  await con('2x00000000000000000000AB', PASA, async (p, { codigos, foto }) => { await p.goto(WEB); await yaTengo(p); await enviar(p); await noSePudo(p); assert.equal(codigos.length, 0); await foto('falla'); });
  // Cloudflare bloqueado: avisa, y al volver funciona sin recargar.
  await con('1x00000000000000000000AA', PASA, async p => { let cae = true; await p.route('https://challenges.cloudflare.com/**', r => cae ? r.abort() : r.continue()); await p.goto(WEB); await yaTengo(p); await enviar(p); await noSePudo(p); cae = false; await enviar(p); await noSePudo(p).catch(() => {}); if (await p.getByLabel('Tu email').count()) await enviar(p); await sigue(p); });
  // Hay que tocar la casilla: se ve entera y espera a la persona.
  for (const w of [390, 320]) await con('3x00000000000000000000FF', PASA, async (p, { codigos, foto }) => { await p.setViewportSize({ width: w, height: w === 390 ? 844 : 568 }); await p.goto(WEB); await yaTengo(p); await p.waitForFunction(() => document.querySelector('.control')?.offsetHeight > 60, null, { timeout: 15000 }); await foto(`casilla-${w}`);
    const m = await p.evaluate(() => { const x = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map(Math.round); }; return { email: x('.auth-email-inp'), casilla: x('.control'), boton: x('.auth-send-btn'), ancho: document.documentElement.scrollWidth, ventana: innerWidth }; }); console.log(w, JSON.stringify(m)); assert.ok(m.casilla[0] >= 0 && m.casilla[1] <= w && m.casilla[1] - m.casilla[0] >= 300 && m.ancho === w, 'la casilla entra entera');
    const boton = p.getByRole('button', { name: 'Enviar código' }); await p.getByLabel('Tu email').fill('ana@ejemplo.test'); assert.ok(await boton.isDisabled(), 'primero la casilla'); await p.getByLabel('Tu email').press('Enter'); assert.equal(codigos.length, 0);
    const [l, , t, f] = m.casilla; for (let i = 0; i < 4 && await boton.isDisabled(); i++) { await p.waitForTimeout(800); await p.mouse.click(l + 21, (t + f) / 2); await p.waitForTimeout(2500); } await foto(`tocada-${w}`); await boton.click({ timeout: 9000 }); await sigue(p); assert.equal(codigos.length, 1); });
  // El resto no depende de Cloudflare.
  await con('1x00000000000000000000AA', PASA, async p => { const fuera = []; p.on('request', r => /cloudflare/.test(r.url()) && fuera.push(r.url())); await p.goto(`${WEB}/votar.html#x`); await p.goto(`${WEB}/lector.html#x`); await p.waitForTimeout(800); assert.deepEqual(fuera, []); });
  console.log('ROBOTS OK');
} finally { s?.removeAllListeners('exit'); s?.kill(); await b.close(); }
