// El pase de Google Wallet de punta a punta, con una llave de prueba: botón solo en Android, enlace firmado, largo y el mismo QR de la página. No prueba que Google lo acepte: eso pide la cuenta real.
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import crypto from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), W = `${T}/llaves-wallet`, U = 'https://127.0.0.1:8558/', { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
fs.mkdirSync(W); fs.writeFileSync(`${W}/wallet-google.json`, JSON.stringify({ client_email: 'prueba@otrofestiv-wallet.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) })); fs.writeFileSync(`${W}/wallet-google-emisor.txt`, '3388000000012345678\n');
const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_WALLET: W, VOTO_IP: '127.0.0.1', PORT: '8558' }, stdio: ['ignore', 'pipe', 'inherit'] }); let b;
const api = async (r, x) => (await fetch(`${U}api/${r}`, { method: 'POST', body: JSON.stringify(x) })).json();
try {
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); });
  const clave = JSON.parse(fs.readFileSync(`${T}/llaves.json`)).coord, correo = 'google@ejemplo.test';
  await api('codigo', { correo }); const codigo = JSON.stringify((await api('coord/ver', { clave })).mensajes).match(/\b\d{6}\b/)[0], { sesion } = await api('entrar', { correo, codigo });
  assert.equal((await api('google', { sesion: 'x' })).error, 'sesion'); assert.equal((await api('wallet', { sesion })).error, 'wallet');
  b = await chromium.launch(); const boton = { name: 'Agregar a la Billetera de Google' }; let enlace;
  for (const [ua, hay] of [['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36', 1], ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', 0]]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, userAgent: ua, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
    await p.route('https://pay.google.com/**', r => { enlace = r.request().url(); return r.fulfill({ body: 'Google' }); }); // nada sale a internet
    await p.goto(U); await p.evaluate(x => localStorage.setItem('voto.sesion', x), sesion); await p.reload(); await p.locator('.qr svg').waitFor();
    assert.equal(await p.getByRole('button', boton).count(), hay); assert.equal(await p.locator('.insignia').count(), hay); if (!hay) continue;
    for (const width of [390, 375, 360]) { // reglas de Google: 48 de alto, 8 de aire, sin deformar
      await p.setViewportSize({ width, height: 844 }); await p.waitForFunction(() => document.querySelector('.insignia img').naturalWidth);
      const m = await p.evaluate(() => { const c = s => document.querySelector(s).getBoundingClientRect(), i = c('.insignia img'), q = c('.qr'), t = document.querySelector('.insignia').previousElementSibling.getBoundingClientRect(); return { ancho: i.width, alto: i.height, corrido: i.x + i.width / 2 - q.x - q.width / 2, aire: i.y - t.bottom, izquierda: i.x, sobra: document.documentElement.scrollWidth - innerWidth }; });
      console.log(width, JSON.stringify(m)); assert.ok(m.alto >= 48 && Math.abs(m.ancho / m.alto - 239 / 55) < .02 && Math.abs(m.corrido) < 1 && m.aire >= 8 && m.izquierda >= 8 && m.sobra <= 0);
    }
    await p.setViewportSize({ width: 390, height: 844 }); if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/pase-con-google.png` });
    await p.getByRole('button', boton).click(); await p.waitForURL('https://pay.google.com/**');
  }
  const jwt = enlace.split('/save/')[1], [h, c, f] = jwt.split('.'), leer = x => JSON.parse(Buffer.from(x, 'base64url')), d = leer(c), o = d.payload.genericObjects[0];
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(f, 'base64url'))); assert.equal(leer(h).alg, 'RS256'); assert.equal(d.aud, 'google'); assert.equal(d.typ, 'savetowallet');
  assert.ok(jwt.length <= 1800, `${jwt.length} caracteres`); assert.ok(!JSON.stringify(d).includes(correo)); assert.match(o.id, /^\d+\.[\w.-]+$/); assert.equal(o.barcode.value, (await api('pase', { sesion })).qr);
  console.log('GOOGLE OK', jwt.length, 'caracteres', JSON.stringify([o.cardTitle, o.subheader, o.header].map(x => x.defaultValue.value)), o.textModulesData[0].body, 'qr', o.barcode.value.length);
} finally { await b?.close(); s.removeAllListeners('exit'); s.kill(); fs.rmSync(T, { recursive: true, force: true }); }
