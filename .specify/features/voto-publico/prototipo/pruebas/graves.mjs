// Las cuatro fallas graves de la revisión (15 dic), para que no vuelvan. Datos simulados: no toca la base.
// Uso: node pruebas/graves.mjs <origen https> [carpeta para fotos]
import { chromium } from 'playwright'; import assert from 'node:assert/strict';
const [, , origen, fotos] = process.argv, b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), M = 60e3, ya = Date.now(), iso = m => new Date(ya + m * M).toISOString();
const errores = [], movil = async (w = 390, h = 844) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', permissions: ['camera'] }), p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); return p; };
const foto = (p, n) => fotos && p.screenshot({ path: `${fotos}/grave-${n}.png` });
// Red de cada pedido: 'bien', 'cuelga' (conectado, sin respuesta) o 'cae' (error del servidor).
const red = async (p, ruta, dar) => { const e = { modo: 'bien', n: 0 }; await p.route(`**/api/${ruta}`, r => { e.n++; return e.modo === 'cuelga' ? undefined : e.modo === 'cae' ? r.fulfill({ status: 500, json: { error: 'servidor' } }) : r.fulfill({ json: dar(r.request().postDataJSON()) }); }); return e; };
const obra = { id: 'a', titulo: 'Obra A', direccion: 'Dirección', sala: 'Sala 1', inicio: iso(-200), abre: iso(-60), cierra: iso(600), estado: 'abierta', puntaje: null, boleta: 'x' };

// 1. Cada estrella da su número: en los bordes, en el medio y arrastrando.
for (const [w, h] of [[375, 667], [390, 844], [430, 932], [744, 1133]]) {
  const p = await movil(w, h); await red(p, 'boleta', () => ({ ...obra, correo: 'prueba@ejemplo.test' })); await p.goto(`${origen}/votar.html#x`);
  const g = p.getByRole('button', { name: 'Guardar', exact: true }); await g.waitFor(); await p.waitForTimeout(500); assert.ok(await g.isDisabled());
  const cajas = await p.locator('.pv-star').evaluateAll(n => n.map(x => { const r = x.getBoundingClientRect(); return [r.left, r.width, r.top + r.height / 2]; })); assert.equal(cajas.length, 5);
  const da = async n => assert.equal(await p.locator('.pv-question-hint').textContent(), `${n} de 5`, `ancho ${w}, estrella ${n}`);
  for (const i of [4, 0, 3, 1, 2]) for (const q of [.1, .5, .9]) { const [x, a, y] = cajas[i]; await p.touchscreen.tap(x + a * q, y); await da(i + 1); }
  const cdp = await p.context().newCDPSession(p), dedo = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), medio = i => [cajas[i][0] + cajas[i][1] / 2, cajas[i][2]];
  await dedo('touchStart', ...medio(0)); for (const i of [1, 2, 3, 4, 2]) { await dedo('touchMove', ...medio(i)); await p.waitForTimeout(40); await da(i + 1); } await dedo('touchMove', w - 2, cajas[0][2]); await p.waitForTimeout(40); await da(5); await dedo('touchEnd');
  await p.getByRole('slider', { name: 'Tu voto' }).focus(); await p.keyboard.press('ArrowLeft'); await da(4); if (w === 390) await foto(p, 'estrellas'); await p.context().close();
}
// 3. Red que no responde al guardar: avisa, vuelve y conserva la nota.
{ const p = await movil(); await red(p, 'boleta', () => ({ ...obra, correo: 'prueba@ejemplo.test' })); const v = await red(p, 'votar', () => ({ ok: true })); v.modo = 'cuelga';
  await p.goto(`${origen}/votar.html#x`); await p.getByRole('slider').fill('5'); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.getByRole('button', { name: 'Guardando…' }).waitFor(); await foto(p, 'guardando');
  await p.getByText('Sin conexión. Intentá de nuevo.').waitFor({ timeout: 9500 }); await foto(p, 'sin-respuesta'); v.modo = 'bien'; await p.getByRole('button', { name: 'Votar' }).click(); await p.getByText('5 de 5').waitFor(); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.getByText('Voto guardado').waitFor(); await p.context().close(); }
// 3 y 4. El pase: se ve al instante, aguanta un error del servidor y solo una sesión vencida pide el email.
{ const p = await movil(); let sesion = true; const e = await red(p, 'pase', () => sesion ? { correo: 'prueba@ejemplo.test', qr: 'OV2|prueba', festival: 'Festival', funciones: [obra] } : { error: 'sesion' });
  await p.goto(origen); await p.evaluate(() => localStorage.setItem('voto.sesion', 's'));
  e.modo = 'cuelga'; await p.reload(); await p.getByText('Cargando…').waitFor(); await p.waitForTimeout(1600); await foto(p, 'cargando'); await p.getByRole('button', { name: 'Reintentar' }).waitFor({ timeout: 9500 }); await foto(p, 'pase-sin-red');
  e.modo = 'bien'; await p.getByRole('button', { name: 'Reintentar' }).click(); const qr = p.locator('.qr svg'); await qr.waitFor();
  e.modo = 'cae'; const n = e.n; await p.reload(); await qr.waitFor(); while (e.n < n + 1) await p.waitForTimeout(100); await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); while (e.n < n + 2) await p.waitForTimeout(100); await p.waitForTimeout(300); assert.ok(await qr.isVisible(), 'un error pasajero no quita el pase'); assert.equal(await p.getByLabel('Tu email').count(), 0);
  e.modo = 'cuelga'; await p.reload(); await qr.waitFor({ timeout: 1500 });
  e.modo = 'bien'; sesion = false; await p.reload(); await p.getByLabel('Tu email').waitFor(); assert.equal(await p.evaluate(() => localStorage.getItem('voto.sesion')), '');
  const k = await red(p, 'codigo', () => ({ ok: true })); k.modo = 'cuelga'; await p.getByLabel('Tu email').fill('prueba@ejemplo.test'); await p.getByRole('button', { name: 'Enviar código' }).click(); await p.getByRole('button', { name: 'Enviando…' }).waitFor(); await p.getByText('Sin conexión. Intentá de nuevo.').waitFor({ timeout: 9500 }); assert.equal(await p.getByLabel('Tu email').inputValue(), 'prueba@ejemplo.test'); await p.context().close(); }
// 3. El voluntario: con la lista guardada entra y cambia de función sin esperar a la red.
{ const p = await movil(), e = await red(p, 'lector', () => ({ nombre: 'Beto', festival: 'prueba', publica: '', hora: Date.now(), funciones: [{ id: '0', titulo: 'Obra A', sala: 'Sala 1', inicio: iso(5) }] })); const ir = p.getByRole('button', { name: 'Escanear' });
  await p.goto(`${origen}/lector.html#x`); await ir.waitFor();
  for (const modo of ['cuelga', 'cae']) { e.modo = modo; await p.reload(); await ir.waitFor({ timeout: 1500 }); await ir.click(); await p.locator('.camara').waitFor(); await p.waitForTimeout(9000); assert.ok(await p.locator('.camara').isVisible(), 'la red no cierra la cámara'); await p.getByRole('button', { name: 'Cambiar de función' }).click(); await ir.waitFor({ timeout: 1000 }); assert.equal(await p.getByText('La invitación no funciona').count(), 0); }
  await p.context().close(); }
// 2. Función equivocada con horarios cruzados: pregunta el tramo y cuenta exacto.
{ const p = await movil(), horas = [-10, -8, -8, -3].map(m => iso(m)), enviado = [], f = (i, t, m) => ({ id: i, obra: i, titulo: t, sala: `Sala ${i}`, inicio: iso(m), abre: iso(90), cierra: iso(1440), escaneos: 4, conteo: null, cancelada: false, motivo: 'falta el conteo de asistentes' });
  await red(p, 'coord/ver', () => ({ ahora: Date.now(), festival: { nombre: 'Festival' }, funciones: [f('1', 'Obra A', -5), f('2', 'Obra B', 0)], cierre: ya + 1440 * M, voluntarios: [{ id: 'v', nombre: 'Beto' }], corregibles: [{ voluntario: 'v', de: '1', a: '2', total: 4, pases: 4, dudoso: true, horas }], correccion: null, revisar: [], mensajes: [] })); await red(p, 'coord/reasignar', d => { enviado.push(d); return { ok: true, escaneos: 2 }; });
  await p.goto(`${origen}/coordinador.html#s`); const s = t => p.getByLabel(t), v = p.getByRole('alertdialog'), B = p.getByRole('button', { name: 'Corregir', exact: true }).first();
  await s('¿Quién escaneó?').selectOption('v'); await s('¿Qué función tenía abierta?').selectOption('1'); await s('¿A qué función entró la gente?').selectOption('2'); await s('¿Desde qué hora?').waitFor(); await B.click(); await p.getByText('Respondé todas las preguntas.').waitFor(); assert.equal(await v.count(), 0);
  await s('¿Desde qué hora?').selectOption({ index: 2 }); await s('¿Hasta qué hora?').selectOption({ index: 1 }); await p.waitForTimeout(400); await B.scrollIntoViewIfNeeded(); await foto(p, 'tramo'); await B.click(); await v.getByText('2 entradas de Beto').waitFor(); await v.getByText('otras 2 entradas se quedan en Obra A').waitFor(); await foto(p, 'tramo-confirmar'); await v.getByRole('button', { name: 'Corregir' }).click(); await p.getByText('Corregido: 2 entradas en Obra B').waitFor();
  const t = Math.floor(+new Date(horas[1]) / M) * M; assert.deepEqual([enviado[0].desde, enviado[0].hasta], [t, t + M - 1]); }
// 5. Votar: lo que ya no se puede no se ofrece, y lo que falta se dice también al volver a abrir.
{ const p = await movil(), dato = { ...obra, correo: 'prueba@ejemplo.test', entrada: 'ok' }; let d = dato, r = { ok: true }; await red(p, 'boleta', () => d); await red(p, 'votar', () => r);
  const guardar = p.getByRole('button', { name: 'Guardar', exact: true }), botones = () => p.getByRole('button', { name: /^(Votar|Cambiar)$/ }).count(), abrir = async () => { await p.goto('about:blank'); await p.goto(`${origen}/votar.html#x`); };
  const enviar = async (resp, luego) => { d = dato; await abrir(); await p.getByRole('slider').fill('4'); r = resp; d = luego; await guardar.click(); };
  await enviar({ error: 'cerrado' }, { ...dato, estado: 'cerrada' }); await p.getByText('Votación cerrada').waitFor(); assert.equal(await botones(), 0); assert.equal(await p.getByText('Intentá de nuevo').count(), 0); await foto(p, 'cerro-con-hoja');
  await enviar({ error: 'cancelada' }, { ...dato, estado: 'cancelada' }); await p.getByText('Función cancelada').waitFor(); assert.equal(await botones(), 0);
  await enviar({ error: 'ya_voto_obra' }, { ...dato, puntaje: 3, en_otra: true }); await p.getByText('Ya votaste por esta obra.').waitFor(); await p.getByRole('img', { name: 'Tu voto: 3 de 5' }).waitFor(); assert.equal(await botones(), 0); await foto(p, 'votada-en-otra');
  await enviar({ ok: true, pendiente: true }, { ...dato, puntaje: 4, entrada: null }); for (const n of [1, 0]) { await p.getByText('Tu voto cuenta cuando').waitFor(); assert.equal(await p.getByText('Voto guardado').count(), n); assert.equal(await guardar.count(), 0); await abrir(); } await foto(p, 'falta-entrada');
  d = { ...dato, entrada: 'no' }; await abrir(); await p.getByText('No registramos tu entrada.').waitFor(); assert.equal(await botones(), 0); await p.context().close(); }
{ const p = await movil(); await red(p, 'pase', () => ({ correo: 'prueba@ejemplo.test', qr: 'OV2|prueba', festival: 'Festival', funciones: [{ ...obra, id: 'a1', puntaje: 3 }, { ...obra, id: 'a2', estado: 'espera', puntaje: 3, en_otra: true }] }));
  await p.goto(origen); await p.evaluate(() => localStorage.setItem('voto.sesion', 's')); await p.reload(); await p.getByText('Ya votaste por esta obra.').waitFor(); assert.equal(await p.getByRole('img', { name: 'Tu voto: 3 de 5' }).count(), 2); assert.equal(await p.getByRole('button', { name: /^(Votar|Cambiar)$/ }).count(), 1);
  await p.evaluate(() => scrollTo(0, 1e4)); await foto(p, 'pase-votada-en-otra'); await p.context().close(); }
// Entrada por revisar: se ve en el QR y se puede votar. Rechazada, lo dice y no invita a nada.
{ const p = await movil(); let f; await red(p, 'pase', () => ({ correo: 'prueba@ejemplo.test', qr: 'OV2|prueba', festival: 'Festival', funciones: [{ ...obra, entrada: 'revisar', ...f }] }));
  const casos = [['espera', { estado: 'espera' }, ['Entrada por confirmar', 'Votá desde'], ['Entrada registrada', 'Tu voto cuenta'], 0], ['abierta', {}, ['Entrada por confirmar', 'Tu voto cuenta cuando', 'Hasta el'], ['Entrada registrada'], 1],
    ['votada', { puntaje: 4 }, ['Tu voto cuenta cuando'], ['Entrada por confirmar'], 1], ['cerrada-votada', { puntaje: 4, estado: 'cerrada' }, ['Tu voto cuenta cuando'], ['Votación cerrada'], 0], ['cerrada', { estado: 'cerrada' }, ['Votación cerrada'], ['Entrada por confirmar'], 0],
    ['rechazada', { entrada: 'no', puntaje: 4 }, ['No registramos tu entrada.'], ['Entrada por confirmar', 'Tu voto cuenta', 'Hasta el'], 0], ['aceptada', { entrada: 'ok', estado: 'espera' }, ['Entrada registrada'], ['Entrada por confirmar'], 0]];
  await p.goto(origen); await p.evaluate(() => localStorage.setItem('voto.sesion', 's'));
  for (const [n, x, si, no, b] of casos) { f = x; await p.evaluate(() => localStorage.removeItem('voto.pase')); await p.reload(); const c = p.locator('.ficha'); for (const t of si) await c.getByText(t).waitFor(); for (const t of no) assert.equal(await c.getByText(t).count(), 0, `${n}: ${t}`);
    assert.equal(await c.getByRole('button', { name: /^(Votar|Cambiar)$/ }).count(), b, n); if (n === 'rechazada') assert.equal(await c.getByRole('img').count(), 0, 'sin estrellas'); await foto(p, `revisar-${n}`); } await p.context().close(); }
// 6. Fuera del modo prueba, el coordinador no ve nada de la prueba.
{ const p = await movil(), f = { id: '1', obra: '1', titulo: 'Obra A', sala: 'Sala 1', inicio: iso(-5), abre: iso(90), cierra: iso(1440), escaneos: 4, conteo: null, cancelada: false, motivo: null }; let prueba = false;
  await red(p, 'coord/ver', () => ({ ahora: Date.now(), prueba, controles: prueba, festival: { nombre: 'Festival' }, funciones: [f], cierre: ya + 1440 * M, voluntarios: [], corregibles: [], correccion: null, revisar: [], mensajes: [] }));
  for (prueba of [false, true]) { await p.goto('about:blank'); await p.goto(`${origen}/coordinador.html#s`); await p.getByRole('heading', { name: 'Acta' }).waitFor(); for (const t of ['Solo para la prueba', 'Sumar 12 de prueba', 'Borrar y empezar de nuevo', /^Prueba · /]) assert.equal(await p.getByText(t).count(), prueba ? 1 : 0, `${t}`); } await p.context().close(); }
assert.deepEqual(errores, []); await b.close(); console.log('GRAVES OK');
