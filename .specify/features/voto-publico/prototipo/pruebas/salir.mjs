// Cerrar sesión en el pase, a 390, 320 y 430: dos toques, sin red no cierra, y con el mismo email vuelve el mismo pase.
// Uso: node pruebas/salir.mjs [carpeta de fotos]. Levanta su propio servidor con datos de prueba.
import { coordina, yaTengo } from './ayuda.mjs'; import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), F = process.argv[2] || T; fs.mkdirSync(F, { recursive: true });
const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: '8556' }, stdio: ['ignore', 'pipe', 'inherit'] });
const b = await chromium.launch();
try {
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); });
  const [coor, asis] = fs.readFileSync(`${T}/enlaces.txt`, 'utf8').match(/https:\S+/g), errores = [];
  const nueva = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' }), p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); return p; };
  const c = await nueva(), a = await nueva(); await c.goto(coor); await a.goto(asis);
  const foto = n => a.screenshot({ path: `${F}/${n}.png`, fullPage: true });
  const salir = a.locator('.auth-signout-btn'), id = async () => JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr.split('|')[2];
  const entrar = async () => {
    await a.getByLabel('Tu email').fill('prueba@ejemplo.test'); await a.getByRole('button', { name: 'Enviar código' }).click(); await a.getByRole('heading', { name: 'Ingresá el código' }).waitFor();
    await c.reload(); await coordina(c).ir('Público'); const t = await c.getByText(/prueba@ejemplo\.test/).filter({ hasText: /\d{6}/ }).first().textContent({ timeout: 14000 });
    await a.getByLabel('Código').fill(t.match(/\b\d{6}\b/)[0]); await a.getByRole('button', { name: 'Entrar' }).click(); await a.locator('.qr svg').waitFor(); };
  const abrirCuenta = async () => { await a.getByRole('button', { name: 'Cuenta', exact: true }).click(); await salir.waitFor(); };
  await yaTengo(a); await entrar(); const antes = await id(); assert.equal(await a.getByText('prueba@ejemplo.test').count(), 0, 'el email no va en la pantalla del QR'); await foto('0-pase'); await abrirCuenta();
  const medir = async w => { const m = await a.evaluate(() => { const q = x => document.querySelector(x).getBoundingClientRect(), r = document.createRange(), b = q('.auth-signout-btn'), l = q('.mi-cuenta'), v = q('.vista,.ag-view'); r.selectNodeContents(document.querySelector('.auth-signout-btn')); const t = r.getBoundingClientRect();
      return { alto: b.height, izq: b.left, der: innerWidth - b.right, textoX: (t.left + t.right) / 2 - innerWidth / 2, textoY: (t.top + t.bottom) / 2 - (b.top + b.bottom) / 2, aireArriba: b.top - l.top, sobra: document.documentElement.scrollWidth - innerWidth, renglones: r.getClientRects().length }; });
    console.log(w, JSON.stringify(m)); assert.ok(m.alto >= 44 && Math.abs(m.izq - m.der) <= 1 && Math.abs(m.textoX) <= 1 && Math.abs(m.textoY) <= 1.5 && m.sobra <= 0 && m.renglones === 1, 'fuera de guía'); };
  for (const w of [320, 430, 390]) { await a.setViewportSize({ width: w, height: 844 }); await medir(w); }
  await foto('1-pase');
  await a.evaluate(() => { const g = document.createElement('div'); g.id = 'g'; g.style.cssText = `position:absolute;inset:0;height:${document.documentElement.scrollHeight}px;z-index:99999;pointer-events:none;background:linear-gradient(90deg,transparent calc(50% - .5px),#0ff calc(50% - .5px),#0ff calc(50% + .5px),transparent calc(50% + .5px)),repeating-linear-gradient(0deg,#f0f5 0 .5px,transparent .5px 8px),repeating-linear-gradient(90deg,#f0f4 0 .5px,transparent .5px 8px)`; document.body.append(g); });
  await foto('1-pase-guias'); await a.evaluate(() => document.querySelector('#g').remove());
  // Un toque arma; a los 4 s se desarma.
  await salir.click(); assert.equal(await salir.textContent(), 'Tocá de nuevo para confirmar'); await medir('armado'); await foto('2-confirmar');
  await a.waitForTimeout(4300); assert.equal(await salir.textContent(), 'Cerrar sesión'); assert.equal(await a.locator('.qr svg').count(), 1);
  await a.keyboard.press('Escape'); assert.equal(await a.locator('.mi-cuenta').count(), 0, 'Escape cierra la Cuenta'); await abrirCuenta();
  const doble = async () => { await salir.click(); await a.waitForTimeout(700); await salir.click(); };
  await a.context().setOffline(true); await doble(); await a.getByText('Sin conexión. Intentá de nuevo.').waitFor(); await foto('3-sin-red');
  assert.equal(await a.locator('.qr svg').count(), 1, 'sin red el pase sigue'); await a.context().setOffline(false);
  await doble(); await a.getByLabel('Tu email').waitFor(); await a.waitForTimeout(400); await foto('4-afuera');
  assert.equal(await a.getByLabel('Tu email').inputValue(), ''); assert.deepEqual(await a.evaluate(() => [localStorage.getItem('voto.sesion'), localStorage.getItem('voto.pase')]), ['', '']);
  // Al recargar hay un QR nuevo, sin email; con el email vuelve el suyo.
  await a.reload(); await yaTengo(a); assert.notEqual(await id(), antes); assert.equal(await salir.count(), 0);
  await a.waitForTimeout(61000); await entrar(); assert.equal(await id(), antes, 'vuelve el mismo pase');
  assert.deepEqual(errores, []); console.log('SALIR OK');
} finally { await b.close(); s.kill(); fs.rmSync(T, { recursive: true, force: true }); }
