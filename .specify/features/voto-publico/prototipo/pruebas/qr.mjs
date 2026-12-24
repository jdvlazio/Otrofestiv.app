// El QR de punta a punta, como en la puerta: lo que se ve en el celular del público y lo que guardan Apple y Google, frente a la cámara del lector.
// Con el servidor, la firma y las páginas de verdad. El público lo guarda una sola vez: un QR que no lee no se puede arreglar después.
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { contenido, objeto } from '../billetera.mjs'; import qrcode from '../librerias/qrcode.mjs';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-qr-')), PUERTO = 8569, U = `https://127.0.0.1:${PUERTO}`; let s;
const prender = () => { s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: `${PUERTO}` }, stdio: ['ignore', 'pipe', 'inherit'] }); return new Promise((r, x) => { s.stdout.once('data', r); s.once('exit', () => x(Error('no arrancó'))); }); };
const apagar = () => new Promise(r => { s.removeAllListeners('exit'); s.on('exit', r); s.kill(); });
const api = async (r, x) => (await fetch(`${U}/api/${r}`, { method: 'POST', body: JSON.stringify(x) })).json();
await prender(); const b = await chromium.launch({ args: ['--ignore-certificate-errors'] });
try {
  const clave = JSON.parse(fs.readFileSync(`${T}/llaves.json`)).coord, movil = async escala => (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: escala, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', timezoneId: 'America/Bogota' })).newPage();
  const foto = async p => `data:image/png;base64,${(await p.locator('.qr').screenshot()).toString('base64')}`;
  // La billetera dibuja el texto por su cuenta: acá, con otro margen y otra corrección.
  const dibujo = await movil(3), tarjeta = async texto => { const q = qrcode(0, 'L'); q.addData(texto); q.make(); await dibujo.setContent(`<div class="qr" style="width:220px;padding:14px;background:#fff">${q.createSvgTag({ scalable: true, margin: 0 })}</div>`); return foto(dibujo); };
  const gente = [];
  for (const [i, escala] of [2, 2.625, 3].entries()) {
    const correo = `qr${i}@ejemplo.test`; await api('codigo', { correo }); const codigo = (await api('coord/ver', { clave })).mensajes.find(x => JSON.stringify(x).includes(correo)), { sesion } = await api('entrar', { correo, codigo: JSON.stringify(codigo).match(/\b\d{6}\b/)[0] });
    const { qr } = await api('pase', { sesion }), p = await movil(escala); await p.goto(U); await p.evaluate(x => localStorage.setItem('voto.sesion', x), sesion); await p.reload(); await p.locator('.qr svg').waitFor();
    gente.push({ sesion, qr, celular: await foto(p), apple: await tarjeta(contenido({ pase: 'x', qr, correo }).barcodes[0].message), google: await tarjeta(objeto('1', { pase: 'x', qr }).barcode.value) });
  }
  assert.equal(new Set(gente.map(x => x.qr)).size, 3);
  // Se apaga y se prende: el QR guardado sigue siendo el mismo.
  await apagar(); await prender(); for (const x of gente) assert.equal((await api('pase', { sesion: x.sesion })).qr, x.qr);
  const { funciones } = await api('coord/ver', { clave }), f = funciones[0]; await api('coord/reloj', { clave, hora: new Date(+new Date(f.inicio) - 5 * 60e3).toISOString() });
  for (const cual of ['celular', 'apple', 'google']) {
    const { enlace } = await api('coord/invitar', { clave, nombre: `Lee ${cual}`, funciones: [f.id] }), l = await movil(2);
    await l.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 600; let m, antes;
      setInterval(() => { if (window.__ver !== antes) { antes = window.__ver; m = null; if (antes) { const i = new Image(); i.onload = () => { m = i; }; i.src = antes; } } x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 600); if (m) x.drawImage(m, 90, 90, 420, 420); }, 60); return c.captureStream(20); }; });
    const ver = x => l.evaluate(v => { window.__ver = v; }, x), dice = t => l.locator('h2.aviso', { hasText: new RegExp(`^${t}$`) }).waitFor({ timeout: 8000 });
    await l.goto(enlace); await l.getByRole('button', { name: 'Escanear' }).first().click(); await dice('Apuntá al QR');
    for (const x of gente) { await ver(x[cual]); await dice('Registrado'); await ver(null); await dice('Apuntá al QR'); }
    await l.waitForFunction(() => Object.keys(localStorage).filter(k => k.startsWith('voto.lector.')).every(k => JSON.parse(localStorage.getItem(k)).cola.length === 0), null, { timeout: 15000 });
    // Las tres formas son la misma persona: no suma a nadie.
    assert.equal((await api('coord/ver', { clave })).funciones.find(x => x.id === f.id).escaneos, 3); await l.context().close(); console.log(`bien: ${cual}`);
  }
  console.log('QR OK');
} finally { await b.close(); await apagar(); fs.rmSync(T, { recursive: true, force: true }); }
