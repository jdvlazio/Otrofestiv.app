// Fotos de todo lo que ven el voluntario y quien coordina, para revisarlas en un celular. Datos simulados: no toca la base.
// Uso: node pruebas/pantallas.mjs <carpeta>
import { coordina } from './ayuda.mjs'; import { chromium } from 'playwright'; import http from 'node:http'; import fs from 'node:fs'; import assert from 'node:assert/strict'; import { paginas } from '../paginas.mjs';
const carpeta = process.argv[2]; fs.mkdirSync(carpeta, { recursive: true });
const sitio = paginas(), s = http.createServer((q, r) => { const x = sitio[q.url.split('?')[0]]; x ? r.writeHead(200, { 'content-type': x.tipo }).end(x.leer()) : r.writeHead(404).end(); }).listen(8595, '127.0.0.1'), U = 'http://127.0.0.1:8595';
const b = await chromium.launch(), M = 60e3, YA = +new Date('2026-12-23T19:00:00-05:00'), iso = min => new Date(YA + min * M).toISOString(), QR = 'OV2|k1|prueba0001|' + 'A'.repeat(86), errores = [];
const O = ['La hija del cóndor', 'Un poeta', 'Titón, de la Habana a Guantanamera'], DUR = [109, 124, 96];
// Las tres funciones, corridas en minutos respecto de «ahora».
const F = (i, min, x = {}) => ({ id: `f${i}`, obra: `o${i}`, titulo: O[i], sala: ['Teatro principal', 'Casa de la Cultura', 'Sala 2'][i], inicio: iso(min), abre: iso(min + DUR[i] - 10), cierra: iso(1020), escaneos: 0, conteo: null, motivo: 'sin escaneos', cancelada: false, ...x });
const abrir = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-CO', timezoneId: 'America/Bogota', serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', e => errores.push(e.message)); p.setDefaultTimeout(8000); return p; };
const foto = async (p, n) => { await p.waitForTimeout(350); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n}: se sale de ancho`); await p.screenshot({ path: `${carpeta}/${n}.png` }); await p.context().close(); };

// Voluntario. La cámara es un dibujo: vacía o con un QR.
const lector = async (funciones, { qr = null, camara = true, sube = true, error, red = true } = {}) => { const p = await abrir();
  await p.route('**/api/lector', r => !red ? r.abort() : r.fulfill({ json: error ? { error } : { nombre: 'Beto', festival: 'prueba', publica: '', hora: YA, funciones } })); await p.route('**/api/escaneos', r => sube ? r.fulfill({ json: { resultados: [{ estado: 'ok' }] } }) : r.abort());
  await p.addInitScript(({ camara }) => { Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { if (!camara) throw new Error('no'); const l = document.createElement('canvas'); l.width = l.height = 640; const x = l.getContext('2d');
    window.qr = null; const pinta = () => { x.fillStyle = '#3a3a3a'; x.fillRect(0, 0, 640, 640); if (window.qr) { const q = window.qr, n = q.getModuleCount(), t = Math.floor(400 / n), m = (640 - n * t) / 2; x.fillStyle = '#fff'; x.fillRect(m - 24, m - 24, n * t + 48, n * t + 48); x.fillStyle = '#000'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(m + j * t, m + i * t, t, t); } requestAnimationFrame(pinta); }; pinta(); return l.captureStream(20); } } }); }, { camara });
  await p.goto(`${U}/lector.html#simulado`); p.mostrar = t => p.evaluate(async t => { if (!t) { window.qr = null; return; } const { default: q } = await import('/qrcode.js'); const x = q(0, 'M'); x.addData(t); x.make(); window.qr = x; }, t);
  return p; };
const HOY = [F(0, -10), F(1, 120), F(2, -200)], V = {
  '01-elegir': async () => { const p = await lector(HOY); await p.getByRole('button', { name: 'Escanear' }).waitFor(); return p; },
  '02-apuntar': async () => { const p = await V['01-elegir'](); await p.getByRole('button', { name: 'Escanear' }).click(); await p.getByText('Apuntá al QR').waitFor(); return p; },
  '03-registrado': async () => { const p = await V['02-apuntar'](); await p.mostrar(QR); await p.getByText('Registrado', { exact: true }).waitFor(); return p; },
  '04-ya-registrado': async () => { const p = await V['03-registrado'](); await p.mostrar(null); await p.getByText('Apuntá al QR').waitFor(); await p.mostrar(QR); await p.getByText('Ya registrado').waitFor(); return p; },
  '05-otro-qr': async () => { const p = await V['02-apuntar'](); await p.mostrar('https://ejemplo.test/menu'); await p.getByText('Este QR no es para votar').waitFor(); return p; },
  '06-sin-internet': async () => { const p = await lector(HOY, { sube: false }); await p.getByRole('button', { name: 'Escanear' }).click(); await p.getByText('Apuntá al QR').waitFor(); await p.mostrar(QR); await p.getByText(/Sin subir: 1/).waitFor(); return p; },
  '07-dos-abiertas': async () => { const p = await lector([F(0, -10), F(1, 15), F(2, 200)]); await p.getByRole('button', { name: 'Escanear' }).nth(1).waitFor(); return p; },
  '08-todavia-no': async () => { const p = await lector([F(0, 90), F(1, 200)]); await p.getByText('Todavía no podés escanear.').waitFor(); return p; },
  '09-ya-no-quedan': async () => { const p = await lector([F(0, -200), F(1, -90)]); await p.getByText('Ya no quedan funciones por escanear.').waitFor(); return p; },
  '10-sin-permiso': async () => { const p = await lector(HOY, { camara: false }); await p.getByRole('button', { name: 'Escanear' }).click(); await p.getByText('Permití usar la cámara').waitFor(); return p; },
  '11-invitacion-mala': async () => { const p = await lector([], { error: 'invitación' }); await p.getByText('La invitación no funciona').waitFor(); return p; } };

// Coordinación, como la vería un festival: sin lo que solo existe en la prueba.
const coord = async (x = {}, acta) => { const p = await abrir(), d = { ahora: YA, festival: { id: 'x', nombre: 'Tu festival' }, prueba: false, controles: false, funciones: HOY, cierre: iso(1080), voluntarios: [{ id: 'v', nombre: 'Beto' }], corregibles: [], correccion: null, revisar: [], mensajes: [], ...x }; let red = true;
  p.cortar = () => { red = false; }; await p.route('**/api/coord/*', r => { const q = r.request().url().split('/').pop(); return !red ? r.abort() : r.fulfill({ json: x.error ? { error: x.error } : q === 'ver' ? d : q === 'acta' ? acta : q === 'invitar' ? { enlace: `${U}/lector.html#invitacion-de-ejemplo` } : { ok: true } }); });
  await p.goto(`${U}/coordinador.html#simulado`); if (!x.error) await p.locator('.int-item').first().waitFor(); return p; };
const fuera = [{ voluntario: 'v', de: 'f0', a: 'f1', total: 12, dudoso: false, horas: Array.from({ length: 12 }, (_, i) => iso(-20 + i)) }];
const DIA = [F(0, -200, { escaneos: 13, conteo: 20, motivo: null }), F(1, -130, { escaneos: 8, motivo: 'falta el conteo de asistentes' }), F(2, 60)];
const FIN = { cierre: iso(-5), funciones: [F(0, -1400, { escaneos: 41, conteo: 60, motivo: null }), F(1, -1300, { escaneos: 28, conteo: 35, motivo: null }), F(2, -1200, { escaneos: 9 , motivo: 'falta el conteo de asistentes' })] };
const C = {
  '01-antes': async () => coord({ funciones: [F(0, 90), F(1, 200), F(2, 320)] }),
  '01b-salas': async () => { const p = await coord({ funciones: DIA }); await p.getByRole('button', { name: 'Sala', exact: true }).click(); await p.locator('.filter-drop').waitFor(); return p; },
  '02-invitar': async () => { const p = await coord({ funciones: [F(0, 90), F(1, 200), F(2, 320)], voluntarios: [] }), k = coordina(p); await k.ir('Colaboradores'); await k.llenar('Beto'); return p; },
  '02b-invitacion': async () => { const p = await coord({ funciones: [F(0, 90), F(1, 200), F(2, 320)], voluntarios: [] }); await coordina(p).invitar('Beto'); return p; },
  '03-contar': async () => coord({ funciones: DIA }),
  '03b-cuantos': async () => { const p = await coord({ funciones: DIA }); await coordina(p).abrirContar(O[1]); return p; },
  '04-por-revisar': async () => coord({ funciones: DIA, revisar: [{ pase: 'p', funcion: 'f1', titulo: O[1], hora: YA - 100 * M, nombre: 'Beto', motivo: 'fuera de horario' }] }),
  '05-no-cuenta': async () => coord({ funciones: [F(0, -200, { escaneos: 30, conteo: 20, motivo: 'más escaneos que asistentes' }), F(1, -100, { cancelada: true, motivo: 'cancelada' }), F(2, 60)] }),
  '06-funcion-equivocada': async () => { const p = await coord({ funciones: DIA, corregibles: fuera }); await coordina(p).ir('Colaboradores'); await p.getByRole('button', { name: /^Corregir una función/ }).click(); await p.locator('.sheet-title').waitFor(); return p; },
  '07-corregir': async () => { const p = await coord({ funciones: DIA, corregibles: fuera }); await coordina(p).corregir('Beto', O[0], O[1]); await p.getByRole('button', { name: 'Corregir', exact: true }).waitFor(); return p; },
  '08-deshacer': async () => { const p = await coord({ funciones: DIA, correccion: { id: 'c', pases: 12, nombre: 'Beto', a: 'f1' } }); await coordina(p).ir('Colaboradores'); return p; },
  '08b-publico': async () => { const p = await coord({ funciones: DIA }); await coordina(p).ir('Público'); return p; },
  '09-acta-espera': async () => { const p = await coord({ funciones: DIA }, { listo: false, desde: iso(1080) }); await coordina(p).ir('Acta'); await p.getByText(/Disponible el/).waitFor(); return p; },
  '10-acta': async () => { const p = await coord(FIN, { listo: true, minimo: 5, m: 5, obras: [{ id: 'o0', puesto: 1, obra: O[0], votos: 34, promedio: 4.53, ajustado: 4.41 }, { id: 'o1', puesto: 2, obra: O[1], votos: 22, promedio: 4.18, ajustado: 4.12 }, { id: 'o2', obra: O[2], votos: null, promedio: null, ajustado: null }], funciones: [{ funcion: 'f2', no_suma: 'falta el conteo de asistentes' }] });
    await coordina(p).ir('Acta'); await p.locator('.puntaje').first().waitFor(); return p; },
  '11-sin-conexion': async () => { const p = await coord({ funciones: DIA }); p.cortar(); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.getByText('Sin conexión').waitFor(); return p; },
  '12-enlace-malo': async () => { const p = await coord({ error: 'clave' }); await p.getByText('El enlace no funciona').waitFor(); return p; } };
try { await Promise.all([['voluntario', V], ['coordinacion', C]].map(async ([g, casos]) => { for (const [n, f] of Object.entries(casos)) { await foto(await f(), `${g}-${n}`); console.log(g, n, 'ok'); } })); assert.deepEqual(errores, []); console.log('PANTALLAS OK'); }
finally { await b.close(); s.close(); }
