// Lo que no puede pasarle a quien coordina: perder lo escrito, borrar de un toque, no enterarse de que falló.
// Uso: node pruebas/cuidados.mjs <origen https> [carpeta para fotos]   Datos simulados: no toca la base.
import { coordina } from './ayuda.mjs'; import { chromium } from 'playwright'; import assert from 'node:assert/strict';
const [, , origen, fotos] = process.argv, b = await chromium.launch(), M = 60e3, ya = Date.now(), pedidos = []; let red = true, falla = false, extra = 0, correccion = null, revisar = [1, 2].map(i => ({ pase: `p${i}`, funcion: '0', titulo: 'Obra A', hora: ya, nombre: 'Beto', motivo: 'fuera de horario' }));
const iso = m => new Date(ya + m * M).toISOString(), funciones = ['Obra A', 'Obra B', 'Obra C', 'Obra D'].map((titulo, i) => ({ id: `${i}`, obra: `o${i}`, titulo, sala: `Sala ${i + 1}`, inicio: iso(i === 3 ? 90 : -200 + i * 20), abre: iso(-60), cierra: iso(1440), escaneos: i === 3 ? 0 : 5, conteo: null, cancelada: false, motivo: 'falta el conteo de asistentes' }));
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, locale: 'es-CO' })).newPage(), errores = []; p.on('pageerror', e => errores.push(e.message));
await p.route('**/api/coord/*', async r => {
  const q = r.request().url().split('/').pop(), d = r.request().postDataJSON(); if (!red) return r.abort(); if (falla) return r.fulfill({ status: 500, json: { error: 'servidor' } });
  if (q === 'ver') return r.fulfill({ json: { ahora: Date.now(), prueba: true, controles: true, festival: { nombre: 'Festival de prueba' }, funciones, cierre: ya + 1440 * M, voluntarios: [{ id: 'v', nombre: 'Beto' }], corregibles: [['0', '1', 12], ['0', '2', 8]].map(([de, a, pases]) => ({ voluntario: 'v', de, a, total: 12, pases, dudoso: false, horas: Array(pases).fill(iso(-200)) })), correccion, revisar, mensajes: Array.from({ length: extra }, () => ({ creado: ya, correo: 'prueba@ejemplo.test', texto: 'Hola' })) } });
  pedidos.push(q); if (q === 'reasignar') correccion = { id: 7, pases: 8, a: d.a, nombre: 'Beto' }; if (q === 'deshacer') { assert.equal(d.id, 7); correccion = null; } if (q === 'resolver') revisar = revisar.filter(x => x.pase !== d.pase); if (q === 'conteo') { const f = funciones.find(x => x.id === d.funcion); f.conteo = d.conteo; f.motivo = null; }
  await r.fulfill({ json: q === 'reasignar' ? { ok: true, escaneos: 8 } : { ok: true, enlace: `${origen}/lector.html#x` } });
});
const { B, ir, abrirContar, llenar, corregir } = coordina(p), toast = p.locator('.prio-toast'), cuantos = q => pedidos.filter(x => x === q).length, calma = () => p.waitForTimeout(900), foto = async n => fotos && p.screenshot({ path: `${fotos}/cuidado-${n}.png` }), hoja = p.locator('.auth-sheet-body'), campo = p.getByLabel(/^Asistentes en/), soltar = () => p.evaluate(() => document.activeElement.blur());
await p.goto(`${origen}/coordinador.html#simulado`); await B('Rechazar').waitFor();
// Doble toque: resuelve uno solo.
const caja = await B('Rechazar').boundingBox(), x = caja.x + 20, y = caja.y + 10; await p.touchscreen.tap(x, y); await p.waitForTimeout(250); await p.touchscreen.tap(x, y); await calma(); assert.equal(cuantos('resolver'), 1);
// Lo escrito sobrevive a un dato nuevo, a cerrar la hoja y a guardar otra función.
await abrirContar('Obra B'); await campo.fill('33'); await soltar(); extra = 1; await p.waitForTimeout(10600); assert.equal(await campo.inputValue(), '33'); await B('Cancelar').click();
await abrirContar('Obra A'); await campo.fill('20'); await B('Guardar').click(); await toast.filter({ hasText: 'Guardado: 20 en Obra A' }).waitFor(); await foto('guardado'); assert.equal(await hoja.count(), 0, 'guardar cierra la hoja'); await calma();
await abrirContar('Obra B'); assert.equal(await campo.inputValue(), '33');
// Un número que no es: no se guarda. Tocar afuera cierra sin guardar.
await campo.fill(''); await B('Guardar').click(); await toast.filter({ hasText: 'Ingresá un número.' }).waitFor(); await campo.fill('33'); await p.touchscreen.tap(200, 60); await hoja.waitFor({ state: 'detached' }); assert.equal(cuantos('conteo'), 1); await abrirContar('Obra B');
// Sin red: avisa, conserva el número y se recupera.
red = false; await B('Guardar').click(); await toast.filter({ hasText: 'Sin conexión. Intentá de nuevo.' }).waitFor(); assert.equal(await campo.inputValue(), '33'); assert.ok(await toast.evaluate(n => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.left + 5, r.top + 5) !== null; })); await foto('sin-red');
await soltar(); await toast.filter({ hasText: /^Sin conexión$/ }).waitFor({ timeout: 14000 }); red = true; await toast.waitFor({ state: 'hidden', timeout: 14000 });
falla = true; await p.waitForTimeout(10500); assert.ok(await campo.isVisible(), 'un error pasajero no borra la pantalla'); falla = false; await p.waitForTimeout(10500); assert.equal(await campo.inputValue(), '33'); await B('Cancelar').click();
await ir('Público'); await p.getByText('Hola').waitFor();
// Función equivocada: una pregunta por vez, dice cuántas pasan y cuántas se quedan; Cancelar no hace nada; se puede deshacer.
await corregir('Beto', 'Obra A', 'Obra C'); await hoja.getByText('8 entradas de Beto').waitFor(); await hoja.getByText('otras 4 entradas se quedan en Obra A').waitFor(); await foto('corregir'); await B('Cancelar').click(); assert.equal(cuantos('reasignar'), 0);
await corregir('Beto', 'Obra A', 'Obra B'); await hoja.getByText('12 entradas de Beto').waitFor(); await B('Cancelar').click(); await corregir('Beto', 'Obra A', 'Obra C'); await calma(); await hoja.getByRole('button', { name: 'Corregir', exact: true }).click(); await toast.filter({ hasText: 'Corregido: 8 entradas en Obra C' }).waitFor(); assert.equal(cuantos('reasignar'), 1); await calma();
assert.equal(await hoja.count(), 0); await foto('deshacer'); await B('Deshacer').click(); await toast.filter({ hasText: 'Corrección deshecha' }).waitFor(); assert.equal(cuantos('deshacer'), 1); await B('Deshacer').waitFor({ state: 'detached', timeout: 10000 }); await calma();
// Invitar: sin nombre o repetido, no.
await llenar(''); await B('Crear invitación').click(); await toast.filter({ hasText: 'Escribí el nombre.' }).waitFor(); const quien = p.getByLabel('Nombre del colaborador'); await quien.fill('beto'); await B('Crear invitación').click(); await toast.filter({ hasText: 'Ese nombre ya está.' }).waitFor(); assert.equal(cuantos('invitar'), 0);
await quien.fill('Elena'); await B('Crear invitación').click(); await p.getByText('Que la escanee').waitFor(); await calma(); await B('Listo').click();
// Retirar y renovar piden confirmación; Cancelar deja todo igual.
await p.getByRole('button', { name: /^Beto/ }).click(); const ventana = p.getByRole('alertdialog'); await B('Retirar').click(); await ventana.waitFor(); await ventana.getByRole('button', { name: 'Cancelar' }).click(); assert.equal(cuantos('baja'), 0); await B('Nuevo QR').click(); await ventana.getByRole('button', { name: 'Crear' }).click(); await p.getByText('Que la escanee').waitFor(); assert.equal(cuantos('renovar'), 1); await calma(); await B('Listo').click();
// Borrar: un toque o un doble toque rápido no borran; a los 4 s se arrepiente; el segundo toque sí.
await ir('Público'); const borrar = p.locator('.auth-delete-btn'); await borrar.dblclick(); await p.waitForTimeout(300); assert.equal(await borrar.textContent(), 'Tocá de nuevo para confirmar'); assert.equal(cuantos('reiniciar'), 0); await foto('borrar'); await p.waitForTimeout(4300); assert.equal(await borrar.textContent(), 'Borrar y empezar de nuevo');
await borrar.click(); await p.waitForTimeout(800); await borrar.click(); await toast.filter({ hasText: 'Se borró todo' }).waitFor(); assert.equal(cuantos('reiniciar'), 1);
assert.deepEqual(errores, []); await b.close(); console.log('CUIDADOS OK');
