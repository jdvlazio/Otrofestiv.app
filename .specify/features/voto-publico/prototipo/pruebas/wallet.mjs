// El pase de Wallet de punta a punta: botón en iPhone, archivo firmado, huellas y firma válidas, y el mismo QR de la página.
import { chromium } from 'playwright'; import { spawn, execFileSync } from 'node:child_process'; import crypto from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { rango } from '../wallet.mjs';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; const B = 'America/Bogota';
assert.equal(rango('2026-12-15T20:00-05:00', '2026-12-20T23:30-05:00', B), '15–20 dic'); assert.equal(rango('2026-11-30T20:00-05:00', '2026-12-04T20:00-05:00', B), '30 nov–4 dic'); assert.equal(rango('2026-09-15T10:00-05:00', '2026-09-15T20:00-05:00', B), '15 sep');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), U = 'https://127.0.0.1:8557/';
const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: '8557' }, stdio: ['ignore', 'pipe', 'inherit'] }); let b;
const api = async (r, x) => (await fetch(`${U}api/${r}`, { method: 'POST', body: JSON.stringify(x) })).json();
try {
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); });
  const clave = JSON.parse(fs.readFileSync(`${T}/llaves.json`)).coord, correo = 'wallet@ejemplo.test';
  await api('codigo', { correo }); const codigo = JSON.stringify((await api('coord/ver', { clave })).mensajes).match(/\b\d{6}\b/)[0], { sesion } = await api('entrar', { correo, codigo });
  assert.equal((await api('wallet', { sesion: 'x' })).error, 'sesion'); assert.equal((await fetch(`${U}pase.pkpass?v=x`)).status, 404);
  b = await chromium.launch(); const boton = { name: 'Agregar a Apple Wallet' }; let archivo;
  for (const [ua, hay] of [['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', 1], ['Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile', 0]]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, userAgent: ua, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
    await p.goto(U); await p.evaluate(x => localStorage.setItem('voto.sesion', x), sesion); await p.reload(); await p.locator('.qr svg').waitFor();
    assert.equal(await p.getByRole('button', boton).count(), hay); if (!hay) continue;
    for (const width of [390, 375]) { // la insignia de Apple: cargada, sin deformar, centrada con el QR, alto táctil y aire
      await p.setViewportSize({ width, height: 844 }); await p.waitForFunction(() => document.querySelector('.insignia img').naturalWidth);
      const m = await p.evaluate(() => { const c = s => document.querySelector(s).getBoundingClientRect(), i = c('.insignia img'), q = c('.qr'), t = document.querySelector('.insignia').previousElementSibling.getBoundingClientRect(); return { ancho: i.width, alto: i.height, boton: c('.insignia').height, corrido: i.x + i.width / 2 - q.x - q.width / 2, aire: i.y - t.bottom }; });
      console.log(width, JSON.stringify(m)); assert.ok(m.boton >= 44 && Math.abs(m.ancho / m.alto - 110.902 / 35.167) < .02 && Math.abs(m.corrido) < 1 && m.aire >= m.alto * .1);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/pase-con-wallet.png` });
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', boton).click()]); archivo = `${T}/p.pkpass`; await d.saveAs(archivo);
  }
  const { enlace } = await api('wallet', { sesion }), h = await fetch(U.slice(0, -1) + enlace); assert.equal(h.headers.get('content-type'), 'application/vnd.apple.pkpass');
  const X = `${T}/x`; execFileSync('unzip', ['-q', archivo, '-d', X]); const m = JSON.parse(fs.readFileSync(`${X}/manifest.json`)), c = JSON.parse(fs.readFileSync(`${X}/pass.json`));
  assert.deepEqual(fs.readdirSync(X).sort(), [...Object.keys(m), 'manifest.json', 'signature'].sort());
  for (const [n, x] of Object.entries(m)) assert.equal(crypto.createHash('sha1').update(fs.readFileSync(`${X}/${n}`)).digest('hex'), x, n);
  const raiz = `${T}/raiz.pem`; fs.writeFileSync(raiz, execFileSync('security', ['find-certificate', '-a', '-c', 'Apple Root CA', '-p', '/System/Library/Keychains/SystemRootCertificates.keychain']));
  execFileSync('openssl', ['smime', '-verify', '-binary', '-inform', 'DER', '-in', `${X}/signature`, '-content', `${X}/manifest.json`, '-CAfile', raiz, '-purpose', 'any'], { stdio: 'ignore' });
  assert.equal(c.barcodes[0].message, (await api('pase', { sesion })).qr); console.log('WALLET OK', JSON.stringify(c.storeCard));
} finally { await b?.close(); s.removeAllListeners('exit'); s.kill(); fs.rmSync(T, { recursive: true, force: true }); }
