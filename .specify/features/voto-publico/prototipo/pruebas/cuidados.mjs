// Lo que no puede pasarle a quien coordina: perder lo escrito, borrar de un toque, no enterarse de que falló.
// Uso: node pruebas/cuidados.mjs <origen https> [carpeta para fotos]   Datos simulados: no toca la base.
import { chromium } from 'playwright'; import assert from 'node:assert/strict';
const [, , origen, fotos] = process.argv, b = await chromium.launch(), M = 60e3, ya = Date.now(), pedidos = []; let red = true, falla = false, extra = 0, correccion = null, revisar = [1, 2].map(i => ({ pase: `p${i}`, funcion: '0', titulo: 'Obra A', hora: ya, nombre: 'Beto', motivo: 'fuera de horario' }));
const iso = m => new Date(ya + m * M).toISOString(), funciones = ['Obra A', 'Obra B', 'Obra C'].map((titulo, i) => ({ id: `${i}`, obra: `o${i}`, titulo, sala: `Sala ${i + 1}`, inicio: iso(-200 + i * 20), abre: iso(-60), cierra: iso(1440), escaneos: 5, conteo: null, cancelada: false, motivo: 'falta el conteo de asistentes' }));
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' })).newPage(), errores = []; p.on('pageerror', e => errores.push(e.message));
await p.route('**/api/coord/*', async r => {
  const q = r.request().url().split('/').pop(), d = r.request().postDataJSON(); if (!red) return r.abort(); if (falla) return r.fulfill({ status: 500, json: { error: 'servidor' } });
  if (q === 'ver') return r.fulfill({ json: { ahora: Date.now(), prueba: true, festival: { nombre: 'Festival de prueba' }, funciones, cierre: ya + 1440 * M, voluntarios: [{ id: 'v', nombre: 'Beto' }], corregibles: [['0', '1', 12], ['0', '2', 8]].map(([de, a, pases]) => ({ voluntario: 'v', de, a, total: 12, pases, dudoso: false, horas: Array(pases).fill(iso(-200)) })), correccion, revisar, mensajes: Array.from({ length: extra }, () => ({ creado: ya, correo: 'prueba@ejemplo.test', texto: 'Hola' })) } });
  pedidos.push(q); if (q === 'reasignar') correccion = { id: 7, pases: 8, a: d.a, nombre: 'Beto' }; if (q === 'deshacer') { assert.equal(d.id, 7); correccion = null; } if (q === 'resolver') revisar = revisar.filter(x => x.pase !== d.pase); if (q === 'conteo') { const f = funciones.find(x => x.id === d.funcion); f.conteo = d.conteo; f.motivo = null; }
  await r.fulfill({ json: q === 'reasignar' ? { ok: true, escaneos: 8 } : { ok: true, enlace: `${origen}/lector.html#x` } });
});
const B = (t, i = 0) => p.getByRole('button', { name: t, exact: true }).nth(i), toast = p.locator('.prio-toast'), cuantos = q => pedidos.filter(x => x === q).length, calma = () => p.waitForTimeout(900), foto = async n => fotos && p.screenshot({ path: `${fotos}/cuidado-${n}.png` });
await p.goto(`${origen}/coordinador.html#simulado`); await B('Rechazar').waitFor();
// Doble toque: resuelve uno solo.
const caja = await B('Rechazar').boundingBox(), x = caja.x + 20, y = caja.y + 20; await p.touchscreen.tap(x, y); await p.waitForTimeout(250); await p.touchscreen.tap(x, y); await calma(); assert.equal(cuantos('resolver'), 1);
// Lo escrito sobrevive a un dato nuevo y a guardar otra función.
await p.getByLabel(/^Asistentes en Obra B/).fill('33'); await p.getByLabel('Nombre del voluntario').fill('Elena'); await p.getByRole('checkbox').nth(1).uncheck(); await p.getByLabel('¿Quién escaneó?').selectOption('v'); await p.getByLabel('¿Qué función tenía abierta?').selectOption('0'); await p.getByLabel('¿A qué función entró la gente?').selectOption('2'); await p.evaluate(() => document.activeElement.blur()); extra = 1; await p.waitForTimeout(3600);
const intacto = async () => { assert.equal(await p.getByLabel(/^Asistentes en Obra B/).inputValue(), '33'); assert.equal(await p.getByLabel('Nombre del voluntario').inputValue(), 'Elena'); assert.equal(await p.getByRole('checkbox').nth(1).isChecked(), false); assert.equal(await p.getByLabel('¿A qué función entró la gente?').inputValue(), '2'); };
await p.getByText('Hola').waitFor(); await intacto(); await p.getByLabel(/^Asistentes en Obra A/).fill('20'); await B('Guardar').click(); await toast.filter({ hasText: 'Guardado: 20 en Obra A' }).waitFor(); await intacto(); await foto('guardado'); await calma();
// Sin red: avisa, conserva el número y se recupera.
red = false; await B('Guardar').click(); await toast.filter({ hasText: 'Sin conexión. Intentá de nuevo.' }).waitFor(); await intacto(); assert.ok(await toast.evaluate(n => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })); await foto('sin-red');
await p.evaluate(() => document.activeElement.blur()); await toast.filter({ hasText: /^Sin conexión$/ }).waitFor({ timeout: 12000 }); red = true; await toast.waitFor({ state: 'hidden', timeout: 9000 });
falla = true; await p.waitForTimeout(3500); assert.ok(await B('Corregir').isVisible(), 'un error pasajero no borra la pantalla'); falla = false; await p.waitForTimeout(3500);
// Función equivocada: pregunta; Cancelar no hace nada; se puede deshacer.
const ventana = p.getByRole('alertdialog'); await B('Corregir').scrollIntoViewIfNeeded(); await foto('preguntas'); await B('Corregir').click(); await ventana.getByText('8 pases de Beto').waitFor(); await ventana.getByText('otros 4 pases se quedan en Obra A').waitFor(); await foto('corregir'); await B('Cancelar').click(); assert.equal(cuantos('reasignar'), 0);
await B('Corregir').click(); await ventana.getByRole('button', { name: 'Corregir' }).click(); await toast.filter({ hasText: 'Corregido: 8 pases en Obra C' }).waitFor(); assert.equal(cuantos('reasignar'), 1); await calma();
assert.equal(await p.getByLabel('¿Qué función tenía abierta?').count(), 0); await B('Deshacer').scrollIntoViewIfNeeded(); await foto('deshacer'); await B('Deshacer').click(); await toast.filter({ hasText: 'Corrección deshecha' }).waitFor(); assert.equal(cuantos('deshacer'), 1); assert.equal(await B('Deshacer').count(), 0); await calma();
// Invitar: sin nombre o repetido, no.
await p.getByLabel('Nombre del voluntario').fill(''); await B('Crear invitación').click(); await p.getByLabel('Nombre del voluntario').fill('beto'); await B('Crear invitación').click(); assert.equal(cuantos('invitar'), 0);
await p.getByLabel('Nombre del voluntario').fill('Elena'); await B('Crear invitación').click(); await p.getByText('Que la escanee').waitFor(); await calma();
// Borrar: un toque o un doble toque rápido no borran; a los 4 s se arrepiente; el segundo toque sí.
const borrar = p.locator('.auth-delete-btn'); await borrar.dblclick(); await p.waitForTimeout(300); assert.equal(await borrar.textContent(), 'Tocá de nuevo para confirmar'); assert.equal(cuantos('reiniciar'), 0); await foto('borrar'); await p.waitForTimeout(4300); assert.equal(await borrar.textContent(), 'Borrar y empezar de nuevo');
await borrar.click(); await p.waitForTimeout(800); await borrar.click(); await toast.filter({ hasText: 'Se borró todo' }).waitFor(); assert.equal(cuantos('reiniciar'), 1);
assert.deepEqual(errores, []); await b.close(); console.log('CUIDADOS OK');
