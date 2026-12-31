// Recorrido completo en navegador: correo → pase → cámara (simulada, QR real) → sin señal → voto desde el pase → acta.
import { coordina } from './ayuda.mjs'; import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import assert from 'node:assert/strict';
import qrcode from 'qrcode-generator';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-')), FOTOS = process.env.FOTOS || T;
const s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: '8555' }, stdio: ['ignore', 'pipe', 'inherit'] });
const abiertos = [];
try {
  await new Promise((r, x) => { s.stdout.on('data', r); s.on('exit', () => x(new Error('no arrancó'))); });
  const [coor, asis] = fs.readFileSync(`${T}/enlaces.txt`, 'utf8').match(/https:\S+/g);
  const movil = async (args = []) => { const b = await chromium.launch({ args: ['--ignore-certificate-errors', ...args] }); abiertos.push(b);
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', permissions: args.length ? ['camera'] : [] });
    const p = await c.newPage(); p.errores = []; p.on('pageerror', e => p.errores.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_INTERNET|Failed to load/.test(m.text()) && p.errores.push(m.text())); return p; };
  // Arriba, sin foco de teclado y con las transiciones terminadas: lo que ve quien toca la pantalla.
  const foto = async (p, n) => {
    await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); }); await p.waitForTimeout(400);
    await p.screenshot({ path: `${FOTOS}/${n}.png`, fullPage: true });
  };
  const ancho = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'se sale de ancho');

  const a = await movil(), c = await movil(); await c.goto(coor);
  // Sin escribir nada: la página abre con el QR, y es el mismo al volver.
  await a.goto(asis); await a.locator('.qr svg').waitFor(); await foto(a, '2-pase'); await ancho(a); const k = coordina(c);
  const qr = JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr;

  await k.invitar('Ana'); await k.calma(); await k.B('Listo').click();
  const inv = await c.evaluate(async k => (await (await fetch('/api/coord/invitar', { method: 'POST', body: JSON.stringify({ clave: k, nombre: 'Beto', funciones: ['f1', 'f2', 'f3'] }) })).json()).enlace, coor.split('#')[1]);

  // Video Y4M en blanco y negro con el QR centrado.
  const W = 640, H = 480, cuadro = texto => { const Y = Buffer.alloc(W * H, 235); if (texto) {
  const q = qrcode(0, 'M'); q.addData(texto); q.make(); const n = q.getModuleCount(), e = Math.floor(400 / n), x0 = (W - n * e) >> 1, y0 = (H - n * e) >> 1;
  for (let y = 0; y < n * e; y++) for (let x = 0; x < n * e; x++) if (q.isDark(Math.floor(y / e), Math.floor(x / e))) Y[(y + y0) * W + x + x0] = 16;
  } return Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc(W * H / 2, 128)]); };
  // La fila, a 5 cuadros por segundo: el pase quieto 6 s, 2 s sin nadie, el mismo pase otra vez (ya no repite «Registrado»), y pegado a él un código ajeno.
  const fila = [[qr, 30], ['', 10], [qr, 12], ['https://ejemplo.test/entrada', 12], ['', 8]].flatMap(([t, k]) => Array(k).fill(cuadro(t)));
  fs.writeFileSync(`${T}/qr.y4m`, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F5:1 Ip A1:1 C420jpeg\n`), ...fila]));
  const l = await movil(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${T}/qr.y4m`]);
  await l.goto(inv); await l.getByRole('button', { name: 'Escanear' }).first().waitFor(); await foto(l, '3-lector'); await ancho(l);
  await l.context().setOffline(true); // la sala no tiene señal
  await l.getByRole('button', { name: 'Escanear' }).first().click();
  await l.locator('.camara.ok').waitFor({ timeout: 15000 }); await foto(l, '4-listo');
  assert.equal(await l.locator('#cuenta').textContent(), '1 Leídos acá'); assert.equal(await l.locator('#pendientes').textContent(), '', 'lo que recién entra a la cola no se avisa');
  await l.waitForTimeout(2500); assert.equal(await l.locator('.camara.ok').count(), 1, 'el mismo pase quieto sigue en Registrado');
  await l.getByText('Apuntá al QR').waitFor({ timeout: 8000 });
  await l.locator('.camara.ya').waitFor({ timeout: 8000 }); assert.match(await l.locator('.lectura .texto').textContent(), /^Registrado a las? \d\d:\d\d\.$/, 'el repetido dice la hora de la primera lectura');
  assert.equal(await l.locator('.sello svg path').count(), 2, 'el repetido lleva doble check'); await foto(l, '4b-ya-movil');
  await l.setViewportSize({ width: 744, height: 1133 }); await l.waitForTimeout(150);
  // En el iPad mini: dibujo y textos sobre el mismo eje que la cámara, y el dibujo centrado en su ícono (tinta, no contenedor).
  const ejes = await l.evaluate(() => { const x = (r => (r.left + r.right) / 2), y = (r => (r.top + r.bottom) / 2), caja = q => document.querySelector(q).getBoundingClientRect();
    const tinta = q => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect(); }, m = caja('.camara');
    const p = [...document.querySelectorAll('.sello path')].map(n => n.getBoundingClientRect()), de = (f, k) => Math[f](...p.map(r => r[k])), trazos = { left: de('min', 'left'), right: de('max', 'right'), top: de('min', 'top'), bottom: de('max', 'bottom') };
    return { circulo: [x(caja('.sello .icono')) - x(m)], dibujo: [x(trazos) - x(m), y(trazos) - y(caja('.sello .icono'))],
      titulo: [x(tinta('.lectura .aviso')) - x(m)], sub: [x(tinta('.lectura .texto')) - x(m)], pantalla: [x(m) - innerWidth / 2] }; });
  console.log('EJES', JSON.stringify(ejes)); assert.ok(Object.values(ejes).flat().every(v => Math.abs(v) <= 1), 'algo fuera de eje');
  await l.screenshot({ path: `${FOTOS}/4b-ya-ipad.png` }); await l.setViewportSize({ width: 390, height: 844 });
  await l.locator('.camara.raro').waitFor({ timeout: 5000 }); await foto(l, '4c-ajeno'); await ancho(l);
  assert.equal(await l.locator('#cuenta').textContent(), '1 Leídos acá'); await l.getByText('Sin subir: 1', { exact: true }).waitFor({ timeout: 12000 });
  await l.context().setOffline(false);
  await l.waitForFunction(() => document.querySelector('#pendientes').textContent === '', null, { timeout: 15000 });

  // El pase pregunta cada minuto o al volver a la página: acá se vuelve.
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await a.getByText(/Votá desde/).waitFor({ timeout: 9000 }); await a.getByText('Entrada registrada', { exact: true }).waitFor();
  for (const w of [375, 393, 430]) { await a.setViewportSize({ width: w, height: 844 });
    const g = await a.evaluate(() => { const q = n => n.getBoundingClientRect(), medio = r => r.top + r.height / 2, c = document.querySelector('.confirmado'), i = q(c.querySelector('.icono')), s = q(c.querySelector('svg')), r = document.createRange(); r.selectNode(c.lastChild); const t = r.getBoundingClientRect();
      return { izquierda: i.left - q(document.querySelector('.pel-sheet-title')).left, textoVertical: medio(t) - medio(i), dibujoX: s.left + s.width / 2 - i.left - i.width / 2, dibujoY: medio(s) - medio(i), renglones: r.getClientRects().length }; });
    console.log('ENTRADA', w, JSON.stringify(g)); const { renglones, ...ejes } = g; assert.equal(renglones, 1); assert.ok(Object.values(ejes).every(v => Math.abs(v) <= 1), 'confirmación fuera de eje'); await ancho(a); }
  await a.setViewportSize({ width: 390, height: 844 }); await a.locator('.confirmado').scrollIntoViewIfNeeded(); await foto(a, '4d-entrada-registrada');
  const pulsar = async t => { const r = c.waitForResponse(x => x.url().endsWith('/coord/ver') && x.ok()); await c.getByRole('button', { name: t, exact: true }).first().click(); await r; await c.waitForTimeout(800); };
  await k.ir('Público'); await pulsar('Abrir votación');
  // Nadie escribe para avisar: el botón aparece en el pase.
  assert.equal(await c.locator('a[href*="votar.html"]').count(), 0, 'el único correo es el código');
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); const calificar = a.getByRole('button', { name: 'Votar', exact: true });
  await calificar.waitFor({ timeout: 9000 }); await foto(a, '4e-calificar'); await ancho(a); await calificar.click();
  const estrellas = a.getByRole('slider', { name: 'Tu voto' }), guardarVoto = a.getByRole('button', { name: 'Guardar', exact: true });
  await estrellas.waitFor(); assert.ok(await guardarVoto.isDisabled(), 'sin estrellas no se guarda');
  await estrellas.fill('4'); await a.getByText('4 de 5', { exact: true }).waitFor(); await foto(a, '5-votar'); await ancho(a);
  // La primera vez se confirma el email; las estrellas esperan, también si la página se recarga.
  await guardarVoto.click(); await a.getByRole('heading', { name: 'Falta confirmar tu email' }).waitFor(); await foto(a, '5b-email'); await ancho(a);
  await a.getByLabel('Tu email').fill('prueba@ejemplo.test'); await a.getByRole('button', { name: 'Enviar código' }).click(); await a.getByRole('heading', { name: 'Ingresá el código' }).waitFor(); await foto(a, '5c-codigo');
  await k.ir('Público'); const cod = (await c.getByText(/prueba@ejemplo\.test/).filter({ hasText: /\d{6}/ }).first().textContent({ timeout: 14000 })).match(/\b\d{6}\b/)[0];
  await a.reload(); await a.getByLabel('Código').fill(cod); await a.getByRole('button', { name: 'Confirmar' }).click();
  await a.getByRole('img', { name: 'Tu voto: 4 de 5' }).waitFor(); await foto(a, '6-votado'); await ancho(a);
  assert.ok(JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr, 'después de confirmar el teléfono sigue teniendo su QR guardado');
  const boletaUrl = a.url(); await a.goto(asis); await a.getByRole('img', { name: 'Tu voto: 4 de 5' }).waitFor(); assert.equal(JSON.parse(await a.evaluate(() => localStorage.getItem('voto.pase'))).qr, qr, 'confirmar no cambia el QR'); await foto(a, '6b-pase-votado'); await ancho(a); await a.goto(boletaUrl);
  await pulsar('Sumar 12 de prueba');
  await k.ir('Funciones'); if (await c.locator('.dtab').count()) { await c.locator('.dtab').first().click(); await k.calma(); }
  await c.getByText('Cuenta para el resultado').first().waitFor(); await foto(c, '7-coordinador'); await ancho(c);
  await k.ir('Público'); await pulsar('Cerrar acta'); await k.ir('Acta'); await c.locator('.puntaje').first().waitFor();
  console.log(await c.locator('.acta').innerText()); await c.locator('.acta').screenshot({ path: `${FOTOS}/8-acta.png` });
  for (const p of [a, c, l]) assert.deepEqual(p.errores, []);
  console.log('RECORRIDO OK');
} finally { for (const b of abiertos) await b.close(); s.kill(); fs.rmSync(T, { recursive: true, force: true }); }
