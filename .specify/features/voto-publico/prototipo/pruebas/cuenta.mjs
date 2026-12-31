// El equipo con su cuenta, de punta a punta en un celular: un festival sin programa, invitar por email, la llegada del programa, elegir salas,
// escanear sin señal, cambiar de modo, cerrar sesión y quedarse sin permiso. Con el FICCI 65 de verdad, un mes antes de su fecha.
// Uso: node pruebas/cuenta.mjs [carpeta para las capturas]
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import crypto from 'node:crypto';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const FOTOS = process.argv[2], T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-cuenta-')), PUERTO = 8563, U = `https://127.0.0.1:${PUERTO}`, A = `${T}/almacen`;
if (FOTOS) fs.mkdirSync(FOTOS, { recursive: true });
const indice = x => { fs.mkdirSync(`${A}/festivales/ficci66`, { recursive: true }); fs.writeFileSync(`${A}/indice.json`, JSON.stringify({ festivales: x })); };
indice({}); fs.mkdirSync(`${T}/datos`, { mode: 0o700 }); const HOY = +new Date('2026-04-14T18:40:00Z'), poner = t => fs.writeFileSync(`${T}/datos/reloj`, String(t - Date.now())); poner(+new Date('2026-03-01T15:00:00Z'));
const prender = async () => { const h = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: `${T}/datos`, VOTO_ALMACEN: A, VOTO_IP: '127.0.0.1', PORT: `${PUERTO}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, x) => { h.stdout.once('data', r); h.once('exit', () => x(Error('no arrancó'))); }); return h; };
const apagar = h => new Promise(r => { h.removeAllListeners('exit'); h.on('exit', r); h.kill(); });
const raizAlta = new URL('..', import.meta.url).pathname; let s = await prender(); const b = await chromium.launch({ args: ['--ignore-certificate-errors', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), errores = [];
const general = async (r, x) => (await fetch(`${U}/api/general/${r}`, { method: 'POST', body: JSON.stringify({ clave: JSON.parse(fs.readFileSync(`${T}/datos/llaves.json`)).general, ...x }) })).json();
const celular = async (w = 390, h = 844) => { const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', timezoneId: 'America/Bogota' }), p = await c.newPage();
  p.on('pageerror', e => errores.push(e.message)); return p; };
const B = (p, t) => p.getByRole('button', { name: t, exact: true }), ve = (p, t) => p.getByText(t).first().waitFor({ timeout: 10000 });
// Nada se sale de lado, y cada botón se puede tocar.
let mal = 0;
const foto = async (p, n) => { await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const hoja = document.querySelector('.auth-sheet') ?? document.querySelector('.av-sheet-overlay.open') ?? document.body, ancho = innerWidth, x = [];
    if (document.documentElement.scrollWidth > ancho) x.push(`se sale de lado: ${document.documentElement.scrollWidth}`);
    for (const e of hoja.querySelectorAll('button')) { const q = e.getBoundingClientRect(); if (!q.width) continue; if (q.left < -.5 || q.right > ancho + .5) x.push(`«${e.textContent}» fuera de la pantalla`);
      const a = parseFloat(getComputedStyle(e, '::after').top) || 0; if (q.height - 2 * Math.min(0, a) < 36) x.push(`«${e.textContent}» mide ${Math.round(q.height)}`); }
    return x; });
  if (r.length) { mal++; console.log(`${n}: ${r.join(' · ')}`); }
  if (!FOTOS) return; await p.screenshot({ path: `${FOTOS}/${n}.png` });
  await p.evaluate(() => { const g = document.createElement('div'); g.id = 'guias'; g.style.cssText = 'position:fixed;inset:0;z-index:999999;pointer-events:none;background:linear-gradient(90deg,transparent 15.5px,#0ff8 15.5px,#0ff8 16.5px,transparent 16.5px,transparent calc(50% - .5px),#f0f8 calc(50% - .5px),#f0f8 calc(50% + .5px),transparent calc(50% + .5px),transparent calc(100% - 16.5px),#0ff8 calc(100% - 16.5px),#0ff8 calc(100% - 15.5px),transparent calc(100% - 15.5px)),repeating-linear-gradient(#fff2 0 1px,transparent 1px 8px)'; document.documentElement.append(g); });
  await p.screenshot({ path: `${FOTOS}/${n}-guias.png` }); await p.evaluate(() => document.getElementById('guias').remove()); };
const ingresar = async (p, correo) => { await p.goto(`${U}/equipo/`); await p.getByLabel('Tu email').fill(correo); await B(p, 'Enviar código').click(); await p.getByLabel('Código').fill('12345678'); await B(p, 'Confirmar').click(); };
// Escribir, campo por campo, con el teclado del celular ocupando media pantalla (acá se simula lo que el teléfono avisa).
const escribir = async p => {
  await B(p, 'Equipo').click(); await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 120)); const antes = await p.evaluate(() => scrollY);
  await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Invitar colaborador').click()); await p.locator('.av-sheet-overlay.open').waitFor();
  assert.equal(await p.evaluate(() => document.activeElement.tagName === 'INPUT'), false, 'el teclado no se abre solo');
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).position), 'fixed', 'la página de atrás queda quieta');
  for (const n of ['Nombre del colaborador', 'Email del colaborador']) await p.getByLabel(n).fill('');
  const teclado = alto => p.evaluate(alto => { const v = visualViewport; if (alto) Object.defineProperty(v, 'height', { value: innerHeight - alto, configurable: true }); else delete v.height; v.dispatchEvent(new Event('resize')); }, alto);
  const donde = () => p.evaluate(() => { const c = document.activeElement, q = c.getBoundingClientRect(), v = visualViewport, h = c.closest('.auth-sheet-body').getBoundingClientRect(), pie = document.querySelector('.auth-sheet-body .pie')?.getBoundingClientRect();
    return { quien: c.getAttribute('aria-label'), dentro: q.top >= Math.max(0, h.top) && q.bottom <= Math.min(v.height, pie?.top ?? 1e9) + .5, encima: document.elementFromPoint(q.left + 20, q.top + q.height / 2) === c, letra: parseFloat(getComputedStyle(c).fontSize) }; });
  for (const nombre of ['Nombre del colaborador', 'Email del colaborador']) {
    const c = p.getByLabel(nombre); await c.click(); await teclado(400); await p.waitForTimeout(200);
    await p.keyboard.type(nombre.startsWith('N') ? 'JUAN  de LA cruz' : 'Prueba@ejemplo.com'); const x = await donde();
    assert.deepEqual(x, { quien: nombre, dentro: true, encima: true, letra: 16 }, 'se escribe dentro de la caja, a la vista y sin que la pantalla se amplíe');
    if (FOTOS) await p.screenshot({ path: `${FOTOS}/12-teclado-${nombre[0]}.png`, clip: { x: 0, y: 0, width: 390, height: 444 } });
  }
  // Elegir una sala no suelta lo que se estaba escribiendo.
  await p.evaluate(() => { globalThis.campoVivo = document.activeElement; document.querySelector('.auth-sheet-body .lugar-opt').click(); }); assert.equal(await p.evaluate(() => campoVivo.isConnected && document.activeElement === campoVivo), true, 'el campo es el mismo');
  assert.equal(await p.getByLabel('Nombre del colaborador').inputValue(), 'Juan de la Cruz'); assert.equal(await p.getByLabel('Email del colaborador').inputValue(), 'Prueba@ejemplo.com');
  await p.evaluate(() => { document.querySelector('.auth-sheet-body .lugar-opt').click(); document.activeElement.blur(); }); await teclado(0); for (const n of ['Nombre del colaborador', 'Email del colaborador']) await p.getByLabel(n).fill('');
  await B(p, 'Cancelar').click(); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => scrollY), antes, 'la página vuelve a donde estaba');
};
const invitar = async (p, nombre, correo) => { await B(p, 'Equipo').click(); await p.waitForTimeout(700); await B(p, 'Invitar colaborador').click(); await p.getByLabel('Nombre del colaborador').fill(nombre); await p.getByLabel('Email del colaborador').fill(correo); };
try {
  assert.ok((await general('crear', { vacio: { id: 'ficci66', nombre: 'FICCI 66', almacen: 'ficci66' } })).enlace); assert.deepEqual(await general('sumar', { id: 'ficci66', correo: 'coordinacion@ejemplo.com' }), { ok: true });
  // El comando con que Otrofestiv da de alta: crea, suma, lista y quita, y nunca muestra una clave.
  const alta = async (...x) => (await promisify(execFile)('node', ['--no-warnings', 'alta.mjs', ...x], { cwd: raizAlta, env: { ...process.env, VOTO_API: `${U}/api`, VOTO_ORIGEN: U, VOTO_GENERAL: JSON.parse(fs.readFileSync(`${T}/datos/llaves.json`)).general, NODE_TLS_REJECT_UNAUTHORIZED: '0' } })).stdout;
  let dicho = await alta('crear', 'otro27', 'Otro 27') + await alta('sumar', 'otro27', 'eva@ejemplo.com'); const verlos = await alta(); assert.match(verlos, /otro27 · Otro 27 · 0 funciones\n {3}eva@ejemplo\.com: todavía no entró/); dicho += verlos + await alta('quitar', 'otro27', 'eva@ejemplo.com');
  assert.ok(!/#|https?:/.test(dicho) && !dicho.includes(JSON.parse(fs.readFileSync(`${T}/datos/llaves.json`)).general)); assert.match(await alta(), /Otro 27 · 0 funciones\n {3}sin coordinador/); await assert.rejects(alta('sumar', 'nada', 'eva@ejemplo.com'));
  // La puerta: un código malo, un email sin equipo y quien coordina.
  const p = await celular(); await p.goto(`${U}/equipo/`); await p.getByLabel('Tu email').waitFor(); await foto(p, '01-entrar');
  await p.getByLabel('Tu email').fill('nadie@ejemplo.com'); await B(p, 'Enviar código').click(); await p.getByLabel('Código').fill('00000000'); await foto(p, '02-codigo'); await B(p, 'Confirmar').click(); await ve(p, 'Código incorrecto o expirado.');
  await p.getByLabel('Código').fill('12345678'); await B(p, 'Confirmar').click(); await ve(p, 'Ese email no está en ningún equipo'); await foto(p, '03-sin-equipo');
  await B(p, 'Usar otro email').click(); await p.getByLabel('Tu email').fill('coordinacion@ejemplo.com'); await B(p, 'Enviar código').click(); await p.getByLabel('Código').fill('12345678'); await B(p, 'Confirmar').click();
  // Un solo modo: entra derecho. Sin programa, el festival se ve entero.
  await p.waitForURL(/\/equipo\/coordinador\.html\?f=ficci66/); await ve(p, 'Todavía no hay funciones'); await foto(p, '04-sin-programa');
  for (const v of ['Público', 'Acta']) { await B(p, v).click(); await p.waitForTimeout(700); await foto(p, `05-sin-programa-${v}`); }
  await invitar(p, 'Vale', 'no es un email'); await B(p, 'Invitar').click(); await ve(p, 'Revisá el email.'); await p.waitForTimeout(3000); await p.getByLabel('Email del colaborador').fill('voluntario@ejemplo.com'); await foto(p, '06-invitar-sin-programa');
  await B(p, 'Invitar').click(); await ve(p, 'Falta avisarle a Vale'); await foto(p, '07-avisale'); await B(p, 'Listo').click(); await ve(p, 'Todavía no entró'); await foto(p, '08-espera');
  await p.waitForTimeout(700); await invitar(p, 'Otra Vale', 'Voluntario@ejemplo.com'); await B(p, 'Invitar').click(); await ve(p, 'Ese email ya está invitado.'); await p.waitForTimeout(700); await B(p, 'Cancelar').click();
  // Quien escanea entra antes de tener salas.
  const v = await celular(); await ingresar(v, 'voluntario@ejemplo.com'); await v.waitForURL(/lector\.html\?f=ficci66/); await ve(v, 'Todavía no tenés funciones'); await foto(v, '09-voluntario-sin-funciones');
  // Llega el programa: nadie toca nada.
  const d = JSON.parse(fs.readFileSync(new URL('../../../../../festivals/ficci-65.json', import.meta.url))), txt = JSON.stringify({ ...d, id: 'ficci66', name: 'FICCI 66' }), h = crypto.createHash('sha256').update(txt).digest('hex');
  const archivo = `festivales/ficci66/${h.slice(0, 12)}.json`; fs.writeFileSync(`${A}/${archivo}`, txt); indice({ ficci66: { archivo, sha256: h } });
  await apagar(s); s = await prender(); const llego = await general('programa', { id: 'ficci66' }); assert.ok(!llego.error, JSON.stringify(llego));
  await B(p, 'Funciones').click(); await p.locator('.dtab').first().waitFor({ timeout: 20000 }); await p.waitForTimeout(2500); await foto(p, '10-con-programa');
  await B(p, 'Equipo').click(); await p.waitForTimeout(700); await p.getByRole('button', { name: /^Vale/ }).click(); await foto(p, '11-voluntaria'); assert.equal(await p.getByText('Todavía no entró').count(), 0);
  await B(p, 'Elegir salas').click(); await p.waitForTimeout(500); await foto(p, '12-elegir-salas'); await B(p, 'Guardar').click(); await ve(p, 'Elegí una sala.'); const una = p.locator('.auth-sheet-body .lugar-opt').first(), sala = await una.locator('span').first().textContent(); await una.click(); await p.waitForTimeout(700);
  await B(p, 'Guardar').click(); await ve(p, 'Salas de Vale guardadas'); await ve(p, sala); await p.waitForTimeout(700);
  await B(p, 'Elegir salas').waitFor(); await B(p, 'Cerrar').click(); await p.waitForTimeout(700);   // vuelve a la ficha de Vale
  await escribir(p);
  // Desde la función: se asigna, se quita y se invita, sin tocar las salas de nadie.
  await B(p, 'Funciones').click(); await p.waitForTimeout(900); const libre = p.locator('.int-item', { has: p.locator('.abrir'), hasText: 'Sin colaboradores' }).first(), titulo = await libre.locator('.int-item-title').textContent();
  await libre.locator('.abrir').click(); await p.waitForTimeout(700); await foto(p, '12b-ficha'); await B(p, 'Asignar a Vale').click(); await ve(p, 'Vale quedó en esta función'); await B(p, 'Quitar a Vale').waitFor(); await p.waitForTimeout(700); await foto(p, '12c-asignada');
  await B(p, 'Quitar a Vale').click(); await ve(p, 'Vale ya no está en esta función'); await B(p, 'Asignar a Vale').waitFor(); await p.waitForTimeout(700); await B(p, 'Invitar colaborador').click(); await p.waitForTimeout(700); await ve(p, titulo); assert.equal(await p.locator('.auth-sheet-body .lugar-opt').count(), 0);
  await p.getByLabel('Nombre del colaborador').fill('nico pérez'); await p.getByLabel('Email del colaborador').fill('nico@ejemplo.com'); await foto(p, '12d-invitar'); await B(p, 'Invitar').click(); await ve(p, 'Falta avisarle a Nico Pérez'); await p.waitForTimeout(700); await B(p, 'Listo').click();
  await B(p, 'Quitar a Nico Pérez').waitFor(); await ve(p, 'Todavía no entró'); await p.waitForTimeout(700); await B(p, 'Cerrar').click(); await p.waitForTimeout(700);
  await B(p, 'Equipo').click(); await p.waitForTimeout(700); await p.getByRole('button', { name: /^Nico/ }).click(); await p.waitForTimeout(500); await ve(p, titulo); await foto(p, '12e-persona'); await B(p, 'Cerrar').click(); await p.waitForTimeout(700);
  await invitar(p, 'Coordi', 'coordinacion@ejemplo.com'); await p.locator('.auth-sheet-body .lugar-opt').first().click(); await foto(p, '13-invitar'); await B(p, 'Invitar').click(); await ve(p, 'Falta avisarle a Coordi'); await B(p, 'Listo').click();
  // La Cuenta: ahora con dos modos. Va y vuelve por el mismo lugar.
  await p.reload(); await p.locator('.dtab').first().waitFor(); await p.waitForTimeout(800); await B(p, 'Cuenta').click(); await foto(p, '14-cuenta'); assert.equal(await p.locator('.modo').count(), 3);
  await p.locator('.modo', { hasText: 'Colaborador' }).click(); await p.waitForURL(/lector\.html/); await ve(p, 'Hola, Coordi'); await B(p, 'Cuenta').click(); await foto(p, '15-cuenta-voluntario'); await p.keyboard.press('Escape'); assert.equal(await p.locator('.modo').count(), 0);
  // Como la app: con el servidor mudo abre al instante con lo último que se vio, y se pone al día cuando contesta.
  await p.goto(`${U}/equipo/coordinador.html?f=ficci66`); await p.locator('.dtab').first().waitFor(); await p.waitForTimeout(1500);
  const caja = 'voto.coord.ficci66.coordinacion@ejemplo.com', guardada = await p.evaluate(k => localStorage.getItem(k), caja); assert.ok(guardada); assert.deepEqual(JSON.parse(guardada).d.mensajes, []);
  let soltar; const mudo = new Promise(r => { soltar = r; }); await p.route('**/api/coord/ver', async r => { await mudo; await r.continue(); });
  await p.reload(); await p.locator('.dtab').first().waitFor({ timeout: 3000 }); assert.equal(await p.getByText('Cargando…').count(), 0); await foto(p, '15b-al-instante');
  const alDia = p.waitForResponse('**/api/coord/ver'); soltar(); assert.ok((await (await alDia).json()).funciones.length); await p.unroute('**/api/coord/ver');
  // Lo guardado que ya no sirve no estorba, y una respuesta que no se puede dibujar ofrece reintentar.
  const antes = errores.length; await p.evaluate(k => localStorage.setItem(k, JSON.stringify({ d: { funciones: [null] } })), caja); await p.reload(); await p.locator('.dtab').first().waitFor();
  await p.route('**/api/coord/ver', r => r.fulfill({ json: { ahora: Date.now(), funciones: [null] } })); await p.evaluate(k => localStorage.removeItem(k), caja); await p.reload();
  await B(p, 'Reintentar').waitFor(); assert.equal(await p.getByText('Cargando…').count(), 0); await p.unroute('**/api/coord/ver'); await B(p, 'Reintentar').click({ timeout: 2000 }).catch(() => {}); await p.locator('.dtab').first().waitFor(); errores.length = antes;
  await p.goto(`${U}/equipo/`); await p.locator('.modo').first().waitFor(); await foto(p, '16-elegir-modo'); await p.locator('.modo', { hasText: 'Coordinador' }).click(); await p.waitForURL(/coordinador\.html/);
  // El día del festival, con la puerta abierta: escanea sin señal, cierra, vuelve a abrir y todo sube.
  await apagar(s); poner(HOY); s = await prender(); await v.goto(`${U}/equipo/`); await v.getByRole('heading', { name: 'Hola, Vale' }).waitFor(); await v.waitForTimeout(1200); await foto(v, '17-voluntario');
  await v.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/equipo/sw.js'), null, { timeout: 15000 });
  const clave = await v.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('voto.lector.'))); assert.equal(clave, 'voto.lector.ficci66.voluntario@ejemplo.com');
  await apagar(s); s = null; await v.reload(); await v.getByRole('heading', { name: 'Hola, Vale' }).waitFor({ timeout: 10000 });
  await v.evaluate(k => { const g = JSON.parse(localStorage.getItem(k)); g.cola = [{ qr: `OV2|k1|inventado|${'A'.repeat(86)}`, funcion: g.datos.funciones[0].id, hora: Date.now() + g.desfase }]; localStorage.setItem(k, JSON.stringify(g)); }, clave);
  await v.reload(); await ve(v, 'Sin subir: 1'); await foto(v, '18-sin-senal');
  // Salir con algo sin subir avisa, y no se va en el primer toque.
  await B(v, 'Cuenta').click(); await B(v, 'Cerrar sesión').click(); await ve(v, 'Esperá a'); await B(v, 'Cerrar sesión igual').waitFor(); await foto(v, '18-salir-sin-subir'); assert.ok(await v.evaluate(() => JSON.parse(localStorage.getItem('otrofestiv_equipo')).sesion)); await B(v, 'Cancelar').click(); s = await prender(); await v.waitForFunction(k => JSON.parse(localStorage.getItem(k)).cola.length === 0, clave, { timeout: 20000 });
  // Retirar la deja afuera, y cerrar sesión la olvida en el celular.
  await p.reload(); await B(p, 'Equipo').click(); await p.waitForTimeout(900); await p.getByRole('button', { name: /^Vale/ }).click(); await p.waitForTimeout(400); await B(p, 'Retirar').click(); await p.waitForTimeout(300); await p.locator('.conflict-modal-btn.confirm').click(); await ve(p, 'Vale ya no puede escanear');
  await v.reload(); await ve(v, 'Ya no estás en este equipo'); await foto(v, '19-sin-permiso'); await B(v, 'Volver a entrar').click(); await ve(v, 'Ese email no está en ningún equipo');
  await p.waitForTimeout(700); await B(p, 'Cuenta').click(); await B(p, 'Cerrar sesión').click(); await p.getByLabel('Tu email').waitFor(); assert.equal(await p.evaluate(() => localStorage.getItem('otrofestiv_equipo')), ''); assert.equal(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('voto.coord.')).length), 0);
  await p.goto(`${U}/equipo/coordinador.html?f=ficci66`); await p.waitForURL(/\/equipo\/$/); // sin sesión no se ve nada
  assert.deepEqual(errores, []);
  // Sin sesión, o con una que ya no sirve, ninguna página se queda recargando.
  const w = await celular(); let cargas = 0; w.on('framenavigated', f => { if (f === w.mainFrame()) cargas++; });
  for (const [pagina, sesion] of [['coordinador', null], ['lector', null], ['coordinador', 'vencida'], ['lector', 'vencida']]) {
    await w.goto(`${U}/equipo/`); await w.evaluate(x => localStorage.setItem('otrofestiv_equipo', x ? JSON.stringify({ sesion: x, correo: 'nadie@ejemplo.com', roles: [{ festival: 'ficci66', nombre: 'FICCI 66', rol: 'voluntario' }] }) : ''), sesion);
    cargas = 0; await w.goto(`${U}/equipo/${pagina}.html?f=ficci66`).catch(() => {}); await w.waitForTimeout(6000); assert.ok(cargas <= 3, `${pagina}, sesión ${sesion}: cargó ${cargas} veces`);
    const quieta = cargas; await w.waitForTimeout(2000); assert.equal(cargas, quieta);
  }
  // El celular más chico, con dos modos y un email largo.
  const q = await celular(320, 568); assert.deepEqual(await general('sumar', { id: 'ficci66', correo: 'un.email.bastante.largo.de.verdad@festivaldecine.ejemplo.com' }), { ok: true });
  await ingresar(q, 'un.email.bastante.largo.de.verdad@festivaldecine.ejemplo.com'); await q.locator('.dtab').first().waitFor(); await q.waitForTimeout(1500); await foto(q, '20-chico'); await B(q, 'Cuenta').click(); await foto(q, '21-chico-cuenta'); await B(q, 'Cancelar').click();
  await B(q, 'Equipo').click(); await q.waitForTimeout(700); await B(q, 'Invitar colaborador').click(); await foto(q, '22-chico-invitar');
  assert.equal(mal, 0, 'hay pantallas que se salen'); console.log('CUENTA OK');
} catch (e) { if (FOTOS) for (const [i, x] of b.contexts().entries()) await x.pages()[0]?.screenshot({ path: `${FOTOS}/falla-${i}.png` }).catch(() => {}); throw e; } finally { await b.close(); if (s) await apagar(s); fs.rmSync(T, { recursive: true, force: true }); }
