// Lo que ya está en internet, solo mirando: no vota ni pide códigos; abrir la portada deja un QR sin email, como el de cualquier visitante. Usa las claves guardadas en ~/.otrofestiv, sin mostrarlas.
import { chromium } from 'playwright'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { paginas } from '../paginas.mjs';
const WEB = 'https://voto.otrofestiv.app', API = 'https://isyvfjjnlgyewkpufcjs.supabase.co/functions/v1/voto', tiempos = [];
const guardada = n => { try { return fs.readFileSync(path.join(os.homedir(), '.otrofestiv', n), 'utf8').trim().split('#').pop(); } catch { throw Error(`falta ~/.otrofestiv/${n}`); } };
const pedir = async (ruta, x = {}, origen = WEB, estado = 200) => { const a = performance.now(), r = await fetch(`${API}/${ruta}`, { method: 'POST', headers: { origin: origen, 'content-type': 'application/json' }, body: JSON.stringify(x), signal: AbortSignal.timeout(20000) });
  tiempos.push(performance.now() - a); assert.equal(r.status, estado, `${ruta}: ${r.status}`); return r.json(); };
const pasos = {
  'las páginas publicadas son las de este computador': async () => {
    const robots = /const CLAVE = "([^"]+)"/.exec(await (await fetch(`${WEB}/robots.js`)).text())?.[1]; assert.ok(robots, 'sin control antirobots'); const otras = [];
    await Promise.all(Object.entries(paginas({ api: API, robots })).filter(([r]) => r !== '/').map(async ([r, { leer }]) => { const x = await fetch(WEB + r, { cache: 'no-store' }); if (!x.ok || !Buffer.from(await x.arrayBuffer()).equals(Buffer.from(leer()))) otras.push(r); }));
    assert.deepEqual(otras, [], 'distintas');
  },
  'cada clave abre solo lo suyo': async () => {
    const claves = { prueba: guardada('voto-coordinador.txt'), prueba2: guardada('voto-coordinador-festival2.txt'), prueba3: guardada('voto-coordinador-festival3.txt') }, general = guardada('voto-general.txt');
    for (const [f, clave] of Object.entries(claves)) { const v = await pedir('coord/ver', { clave }); assert.equal(v.festival?.id, f); assert.ok(v.funciones.length && v.funciones.every(x => ({ prueba: /^(e|f)\d/, prueba2: /^prueba2-/, prueba3: /^prueba3-/ })[f].test(x.id)), f);
      assert.ok(v.mensajes.every(m => /(@|\.)(test|example|invalid|localhost)$|[@.]example\.(com|net|org)$/i.test(m.correo)), 'se ve un email ajeno'); assert.equal((await pedir('general/ver', { clave })).error, 'clave'); }
    assert.ok((await pedir('general/ver', { clave: general })).festivales.length >= 3); assert.equal((await pedir('coord/ver', { clave: general })).error, 'clave');
  },
  'lo inventado no entra': async () => {
    for (const r of ['coord/ver', 'coord/acta', 'coord/invitar', 'general/ver', 'general/crear', 'general/clave', 'avisar']) for (const x of [{}, { clave: 'inventada' }, { clave: null }, { clave: ['x'] }]) assert.equal((await pedir(r, x)).error, 'clave', r);
    assert.equal((await pedir('pase', { sesion: 'x' })).error, 'sesion'); assert.equal((await pedir('boleta', { boleta: 'a.b.c' })).error, 'enlace'); assert.equal((await pedir('votar', { boleta: 'a.b.c', puntaje: 5 })).error, 'enlace');
    assert.equal((await pedir('lector', { token: 'x' })).error, 'invitación'); assert.equal((await pedir('escaneos', { token: 'x', lista: [] })).error, 'invitación'); assert.equal((await pedir('nada')).error, 'ruta');
    assert.equal((await pedir('pase', {}, 'https://ejemplo.test', 403)).error, 'origen');
  },
  'cada lector abre con las funciones de su festival': async () => { for (const [n, f] of [['voto-lector-ensayo.txt', /^(e|f)\d/], ['voto-lector-festival2.txt', /^prueba2-/], ['voto-lector-festival3.txt', /^prueba3-/]]) { const l = await pedir('lector', { token: guardada(n) }); assert.ok(l.funciones?.length && l.funciones.every(x => f.test(x.id)), n); } },
  'las cuatro páginas abren en un celular, y el pase también sin conexión': async () => {
    const b = await chromium.launch(); try { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-CO' });
      for (const [r, dice] of [['/', 'mostralo en la puerta'], ['/votar.html#x', 'enlace no funciona'], ['/lector.html#x', 'invitación no funciona'], ['/coordinador.html#x', '']]) { const p = await c.newPage(), mal = []; p.on('pageerror', e => mal.push(e.message));
        await p.goto(WEB + r); await p.waitForFunction(t => document.body.innerText.length > 20 && (document.body.innerText + [...document.querySelectorAll('input')].map(i => i.type + i.placeholder).join()).toLowerCase().includes(t), dice, { timeout: 20000 });
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${r}: se sale de ancho`); assert.deepEqual(mal, [], r); if (r !== '/') await p.close(); }
      const p = c.pages()[0]; await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(1500); await c.setOffline(true); await p.reload(); assert.ok((await p.innerText('body')).length > 20, 'sin conexión no abre'); assert.ok((await p.innerText('body')).includes('Mostralo en la puerta'), 'sin conexión no muestra el QR');
    } finally { await b.close(); }
  },
};
let mal = 0; for (const [n, f] of Object.entries(pasos)) try { await f(); console.log(`bien  ${n}`); } catch (e) { mal++; console.log(`MAL   ${n}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`); }
tiempos.sort((a, b) => a - b); console.log(`respuesta del servidor: normal ${Math.round(tiempos[tiempos.length >> 1])} ms, peor ${Math.round(tiempos.at(-1))} ms, ${tiempos.length} pedidos`); process.exitCode = mal ? 1 : 0;
