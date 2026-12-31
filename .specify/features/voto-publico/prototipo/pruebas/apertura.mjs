// El momento de votar, a 390: qué ve y qué puede hacer cada persona alrededor de la hora en que abre y cierra la votación.
// Uso: node pruebas/apertura.mjs. Levanta su propio servidor con datos inventados.
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import crypto from 'node:crypto'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { abrir } from '../db-local.mjs';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-apertura-')), PUERTO = '8593', U = `https://127.0.0.1:${PUERTO}/`, SEG = 1e3, MIN = 6e4; let s, clave; const errores = [], gente = [];
const prender = async () => { s = spawn('node', ['servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOTO_PRUEBA: '1', VOTO_DATOS: T, VOTO_IP: '127.0.0.1', PORT: PUERTO }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, no) => { s.stdout.once('data', r); s.once('exit', () => no(Error('no arrancó'))); }); };
const apagar = () => new Promise(r => { s.removeAllListeners('exit'); s.on('exit', r); s.kill(); });
const api = async (r, x = {}) => (await fetch(`${U}api/${r}`, { method: 'POST', body: JSON.stringify(x) })).json(), co = (r, x = {}) => api(`coord/${r}`, { ...x, clave });
const b = await chromium.launch(), ir = t => co('reloj', { hora: +new Date(t) }), revivir = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const pagina = async init => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO', serviceWorkers: 'block' });
  if (init) await c.addInitScript(init); const p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); return p; };
const pase = async (x, init) => { const p = await pagina(`localStorage.setItem('voto.sesion',${JSON.stringify(x.sesion)});${init ?? ''}`); await p.goto(U); await p.locator('.ficha').first().waitFor(); return p; };
const boleta = async x => (await api('pase', { sesion: x.sesion })).funciones.find(f => f.titulo.endsWith('A')).boleta, boton = p => p.getByRole('button', { name: 'Votar', exact: true });
const suya = x => pagina(`localStorage.setItem('voto.sesion',${JSON.stringify(x.sesion)})`); // la página de votar pide la sesión de quien saca el QR
const elegir = async (p, n) => { const r = await p.locator('[role=dialog] .pv-stars-row').boundingBox(); await p.touchscreen.tap(r.x + r.width * (n - .5) / 5, r.y + r.height / 2); await p.getByRole('button', { name: 'Guardar' }).click(); await p.getByText('Voto guardado').waitFor(); };
let f1, mal = 0;
const casos = {
  'abre 10 minutos antes del fin programado, aunque la última entrada fue tarde': async () => { assert.equal(+new Date(f1.abre), +new Date(f1.inicio) + 80 * MIN); },
  'un segundo antes no deja votar; el pase abierto se actualiza solo al llegar la hora': async () => { await ir(+new Date(f1.abre) - 20 * SEG); const p = await pase(gente[0]); await p.getByText(/^Votá desde/).waitFor(); assert.equal(await boton(p).count(), 0);
    assert.equal((await api('votar', { sesion: gente[0].sesion, boleta: await boleta(gente[0]), puntaje: 5 })).error, 'cerrado_aun'); await ir(f1.abre); await revivir(p); await boton(p).waitFor({ timeout: 5000 }); await p.context().close(); },
  'la página de votar abierta desde antes también se abre sola': async () => { await ir(+new Date(f1.abre) - 5 * MIN); const p = await suya(gente[1]); await p.goto(`${U}votar.html#${await boleta(gente[1])}`); await p.getByText(/^Votá desde/).waitFor(); assert.equal(await p.getByRole('dialog').count(), 0);
    await ir(f1.abre); await revivir(p); await p.getByRole('dialog').waitFor({ timeout: 5000 }); await elegir(p, 4); await p.context().close(); },
  'mientras alguien elige las estrellas, la página no se le mueve': async () => { await ir(f1.abre); const p = await suya(gente[2]); await p.goto(`${U}votar.html#${await boleta(gente[2])}`); await p.getByRole('dialog').waitFor(); await p.getByRole('slider').press('End');
    await revivir(p); await p.waitForTimeout(500); assert.equal(await p.getByRole('slider').inputValue(), '5'); await p.getByRole('button', { name: 'Guardar' }).click(); await p.getByText('Voto guardado').waitFor(); await p.context().close(); },
  'vota en los créditos y cambia la nota después': async () => { await ir(f1.abre); const x = { sesion: gente[3].sesion, boleta: await boleta(gente[3]) }; assert.ok((await api('votar', { ...x, puntaje: 2 })).ok); await ir(+new Date(f1.abre) + 40 * MIN);
    const p = await suya(gente[3]); await p.goto(`${U}votar.html#${x.boleta}`); await p.getByRole('dialog').waitFor(); await elegir(p, 5); await p.context().close(); assert.equal((await api('boleta', x)).puntaje, 5); },
  'el teléfono con la hora mal puesta no adelanta la votación': async () => { await ir(+new Date(f1.abre) - 30 * MIN); const p = await pase(gente[4], `{const D=Date;Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+108e5)}static now(){return D.now()+108e5}}}`);
    await p.getByText(/^Votá desde/).waitFor(); assert.equal(await boton(p).count(), 0); await p.context().close(); },
  'quien no pasó por la puerta no tiene por dónde votar': async () => { await ir(f1.abre); assert.deepEqual((await api('pase', { sesion: gente[5].sesion })).funciones, []); },
  'se va la señal al guardar: avisa, y al volver se guarda': async () => { await ir(f1.abre); const p = await suya(gente[4]); await p.goto(`${U}votar.html#${await boleta(gente[4])}`); await p.getByRole('dialog').waitFor(); await p.getByRole('slider').press('End'); await p.context().setOffline(true);
    await p.getByRole('button', { name: 'Guardar' }).click(); await p.getByText('Sin conexión. Intentá de nuevo.').waitFor(); await p.context().setOffline(false); await boton(p).click(); await p.getByRole('slider').press('End'); await p.getByRole('button', { name: 'Guardar' }).click(); await p.getByText('Voto guardado').waitFor(); await p.context().close(); },
  'al mediodía siguiente cierra, también para quien tenía la hoja abierta': async () => { await ir(+new Date(f1.cierra) - 2 * MIN); const x = await boleta(gente[0]), p = await suya(gente[0]); await p.goto(`${U}votar.html#${x}`); await p.getByRole('dialog').waitFor(); await p.getByRole('slider').press('End');
    await ir(f1.cierra); await p.getByRole('button', { name: 'Guardar' }).click(); await p.getByText('Votación cerrada').waitFor(); assert.equal((await api('boleta', { boleta: x, sesion: gente[0].sesion })).puntaje ?? null, null); await p.context().close(); },
};
try {
  await prender(); await apagar(); const g = JSON.parse(fs.readFileSync(`${T}/llaves.json`)), pr = crypto.createPrivateKey(g.privada); clave = g.coord;
  const m = await abrir({ dir: `${T}/db`, llaves: { privada: pr, publica: crypto.createPublicKey(pr), secreto: g.secreto } });
  for (let i = 0; i < 6; i++) { const correo = `p${i}@ejemplo.test`; await m.pedirCodigo(correo); const { sesion } = await m.entrar(correo, (await m.uno('select texto from voto.mensaje where correo=$1 order by id desc limit 1', [correo])).texto.match(/\d{6}/)[0]); gente.push({ sesion, qr: await m.qrDe(await m.deSesion(sesion)) }); }
  await m.db.close(); await prender(); f1 = (await co('ver')).funciones.find(f => f.id === 'f1');
  const token = (await co('invitar', { nombre: 'Puerta', funciones: ['f1'] })).enlace.split('#')[1], tarde = +new Date(f1.inicio) + 19 * MIN; await ir(tarde);
  const r = await api('escaneos', { token, lista: gente.slice(0, 5).map(x => ({ qr: x.qr, funcion: 'f1', hora: tarde })) }); assert.ok(r.resultados?.every(x => x.estado === 'ok'), JSON.stringify(r)); f1 = (await co('ver')).funciones.find(f => f.id === 'f1');
  for (const [n, f] of Object.entries(casos)) try { await f(); console.log(`bien  ${n}`); } catch (e) { mal++; console.log(`MAL   ${n}: ${e.message.split('\n').slice(0, 5).join(' ')}`); }
  if (errores.length) { mal++; console.log('MAL   errores en las páginas:', [...new Set(errores)]); }
} finally { await b.close(); await apagar(); fs.rmSync(T, { recursive: true, force: true }); }
process.exitCode = mal ? 1 : 0;
