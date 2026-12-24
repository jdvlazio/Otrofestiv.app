// El recorrido de quien revisa la app para las tiendas: entra con la cuenta de demostración y apunta a los QR de muestra.
// Con el servidor, la firma, la cámara y el lector de verdad. El 24 dic cada parte pasaba sola y juntas rechazaban los tres QR.
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { DEMO } from '../muestra.mjs'; import qrcode from '../librerias/qrcode.mjs';
const dibujar = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = [...Array(q.getModuleCount()).keys()]; return n.map(i => n.map(j => q.isDark(i, j))); };
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-muestra-')), PUERTO = 8567, U = `https://127.0.0.1:${PUERTO}`; fs.mkdirSync(`${T}/datos`, { mode: 0o700 });
const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: `${T}/datos`, VOTO_IP: '127.0.0.1', PORT: `${PUERTO}` }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r, x) => { s.stdout.once('data', r); s.once('exit', () => x(Error('no arrancó'))); });
const b = await chromium.launch({ args: ['--ignore-certificate-errors'] });
try {
  const { qr } = await (await fetch(`${U}/api/general/muestra`, { method: 'POST', body: JSON.stringify({ clave: JSON.parse(fs.readFileSync(`${T}/datos/llaves.json`)).general }) })).json(); assert.equal(qr.length, 3);
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', timezoneId: 'America/Bogota' })).newPage(), B = t => p.getByRole('button', { name: t, exact: true });
  // La cámara muestra lo que diga window.__ver: una matriz de QR, o nada.
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 600;
    setInterval(() => { x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 600); const m = window.__ver; if (!m) return; const l = Math.floor(520 / m.length), o = (600 - l * m.length) / 2; x.fillStyle = '#000'; m.forEach((f, i) => f.forEach((n, j) => n && x.fillRect(o + j * l, o + i * l, l, l))); }, 60); return c.captureStream(20); }; });
  const ver = async t => { await p.evaluate(m => { window.__ver = m; }, t && dibujar(t)); }, dice = t => p.locator('h2.aviso', { hasText: new RegExp(`^${t}$`) }).waitFor({ timeout: 8000 });
  await p.goto(`${U}/equipo/`); await p.getByLabel('Tu email').fill(DEMO); await B('Enviar código').click(); await p.getByLabel('Código').fill('12345678'); await B('Confirmar').click();
  await B('Escanear').first().click(); await dice('Apuntá al QR');
  for (const x of qr) { await ver(x); await dice('Registrado'); await ver(null); await dice('Apuntá al QR'); }
  await ver(qr[0]); await dice('Ya registrado'); await ver(null); await dice('Apuntá al QR');
  // El de una persona de verdad no entra acá.
  await ver(`OV2|k1|${'a'.repeat(32)}|${'A'.repeat(86)}`); await dice('Este QR no es para votar');
  await p.waitForFunction(() => Object.keys(localStorage).filter(k => k.startsWith('voto.lector.')).every(k => JSON.parse(localStorage.getItem(k)).cola.length === 0), null, { timeout: 15000 });
  console.log('MUESTRA OK');
} finally { await b.close(); await new Promise(r => { s.removeAllListeners('exit'); s.on('exit', r); s.kill(); }); fs.rmSync(T, { recursive: true, force: true }); }
