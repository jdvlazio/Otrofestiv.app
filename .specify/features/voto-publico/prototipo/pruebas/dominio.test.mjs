// Las reglas de las páginas, sin navegador: cuándo se escanea, quién cubre, los puestos y las palabras.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { alas, fecha, hora, rango } from '../web/dominio/tiempo.js';
import { contar, dosDecimales, sinEmoji, varios } from '../web/dominio/palabras.js';
import { abrePuerta, cierraPuerta } from '../web/dominio/puerta.js';
import { cambioDia, cambioHora, cambioSala, cubre, grupos, jornada, juntar, otraAEsaHora, quitadas, sumadas } from '../web/dominio/jornada.js';
import { correccion } from '../web/dominio/correccion.js';
import { deAca, olvidarVuelta } from '../web/dominio/muestra.js';
import { csv, puestos } from '../web/dominio/acta.js';
import { dicho, T } from '../web/textos/coordinador.js';

const MIN = 60e3, SIETE = +new Date('2027-04-14T19:00:00-05:00');
const fun = (id, x = {}) => ({ id, titulo: id, inicio: new Date(SIETE).toISOString(), sala: 'Uno', escaneos: 0, por_revisar: 0, cancelada: false, ...x });
const festival = (ahora, funciones, x = {}) => ({ ahora, funciones, cierre: '2027-04-20T05:00:00Z', voluntarios: [], ...x });
const nada = { modo: 'programa', sala: '', elDia: null };

test('La hora es la del festival, no la del aparato', () => {
  assert.equal(hora('2027-04-15T01:05:00Z'), '20:05'); assert.equal(hora('2027-04-15T05:00:00Z'), '00:00'); assert.equal(fecha('2027-04-15T03:00:00Z'), '2027-04-14');
  assert.equal(alas('2027-04-14T06:10:00Z'), 'a la 01:10'); assert.equal(alas('2027-04-14T18:10:00Z'), 'a las 13:10');
  assert.equal(rango('2027-04-14', '2027-04-19'), '14–19 abr'); assert.equal(rango('2027-04-30', '2027-05-02'), '30 abr–2 may'); assert.equal(rango('2027-04-14', '2027-04-14'), '14 abr');
});
test('La entrada se escanea de 30 minutos antes a 20 después', () => {
  assert.equal(abrePuerta(fun('a')), SIETE - 30 * MIN); assert.equal(cierraPuerta(fun('a')), SIETE + 20 * MIN);
  const en = m => { const j = jornada(festival(SIETE + m * MIN, [fun('a', { escaneos: 3 })]), nada), g = grupos(j); return Object.keys(g).filter(k => g[k].length).join(); };
  assert.deepEqual([-31, -30, 0, 20, 21].map(en), ['proximas', 'entrando', 'entrando', 'entrando', 'terminadas']);
});
test('Todas las funciones del día caen en un grupo y solo en uno', () => {
  const l = [-300, -60, -10, 0, 10, 60, 300].flatMap((m, i) => [fun(`a${i}`, { inicio: new Date(SIETE + m * MIN).toISOString(), escaneos: i % 3 }), fun(`b${i}`, { inicio: new Date(SIETE + m * MIN).toISOString(), cancelada: true })]);
  const j = jornada(festival(SIETE, l), nada); assert.deepEqual(Object.values(grupos(j)).flat().map(f => f.id).sort(), j.delDia.map(f => f.id).sort());
});
test('El día de entrada es hoy, o el próximo con funciones, o el último', () => {
  const l = ['2027-04-14', '2027-04-16'].map(d => fun(d, { inicio: `${d}T19:00:00-05:00` })), dia = t => jornada(festival(+new Date(t), l), nada).esteDia;
  assert.deepEqual(['2027-04-10T12:00:00-05:00', '2027-04-15T12:00:00-05:00', '2027-04-18T12:00:00-05:00'].map(dia), ['2027-04-14', '2027-04-16', '2027-04-16']);
});
test('Quién cubre: por sala y día, o por función; un retirado no cubre', () => {
  const f = fun('a'); assert.ok(cubre({ cubre: { salas: ['Uno'], dias: [] } }, f)); assert.ok(!cubre({ cubre: { salas: ['Uno'], dias: ['2027-04-15'] } }, f)); assert.ok(!cubre({ cubre: { salas: ['Dos'], dias: [] } }, f)); assert.ok(cubre({ funciones: ['a'] }, f));
  const solas = activo => jornada(festival(SIETE - 60 * MIN, [f], { voluntarios: [{ activo, cubre: { salas: ['Uno'], dias: [] } }] }), nada).salasSolas; assert.deepEqual(solas(true), []); assert.deepEqual(solas(false), ['Uno']);
});
test('Si solo cambian las cuentas, el programa queda como estaba', () => {
  const antes = { funciones: [fun('a'), fun('b', { escaneos: 4, motivo: 'x' })] }, d = juntar(antes, { cuentas: { a: [2, 1, 'escaneos por revisar'] } });
  assert.deepEqual(d.funciones.map(f => [f.id, f.escaneos, f.por_revisar, f.motivo]), [['a', 2, 1, 'escaneos por revisar'], ['b', 0, 0, 'sin escaneos']]);
  assert.equal(juntar(antes, { igual: true, ahora: 5 }).funciones, antes.funciones); assert.equal(juntar(antes, { error: 'clave' }).error, 'clave');
});
test('De una función movida se dice solo lo que cambió', () => {
  const f = fun('a', { antes: { inicio: new Date(SIETE - 90 * MIN).toISOString(), sala: 'Uno' } }); assert.ok(cambioHora(f)); assert.ok(!cambioDia(f)); assert.ok(!cambioSala(f)); assert.ok(!cambioHora(fun('b')));
});
test('Función equivocada: el tramo se pregunta solo si las dos se cruzan', () => {
  const h = m => new Date(SIETE + m * MIN).toISOString(), par = dudoso => [{ voluntario: 'v', de: 'a', a: 'b', dudoso, horas: [h(0), h(1), h(5)] }], q = { vol: 'v', de: 'a', a: 'b', desde: '', hasta: '' };
  assert.equal(correccion(par(false), q).cruce, false); const c = correccion(par(false), q); assert.equal(c.entre(c.t0, c.hasta), 3);
  const d = correccion(par(true), { ...q, desde: String(SIETE), hasta: String(SIETE + MIN) }); assert.equal(d.cruce, true); assert.equal(d.entre(d.t0, d.hasta), 2);
});
test('Los puestos de una sección son los de esa sección, y el empate se respeta', () => {
  const o = [['a', 1, '🎬 Ficción'], ['b', 2, '📽️ Corto'], ['c', 2, 'Ficción'], ['d', 4, 'Ficción'], ['e', null, 'Ficción']].map(([obra, puesto, seccion]) => ({ obra, puesto, seccion }));
  assert.deepEqual(puestos(o, 'Ficción').lista.map(x => [x.obra, x.puesto]), [['a', 1], ['c', 2], ['d', 3]]); assert.equal(puestos(o, 'Ficción').pocas, 1); assert.deepEqual(puestos(o, '').lista.map(x => x.puesto), [1, 2, 2, 4]);
});
test('El archivo de Excel no ejecuta títulos', () => assert.equal(csv([['=1+1', 'dijo "sí"', null]]), '\ufeff"\'=1+1";"dijo ""sí""";""'));
test('Palabras', () => {
  assert.equal(varios(1, 'obra', 'obras'), '1 obra'); assert.equal(varios(0, 'obra', 'obras'), '0 obras'); assert.equal(dosDecimales(4.1), '4,10'); assert.equal(sinEmoji('🇧🇷 Casa Brasil'), 'Casa Brasil'); assert.equal(sinEmoji(null), '');
  assert.deepEqual(contar(['b', 'a', 'b'], x => x), [['b', 2], ['a', 1]]); assert.equal(dicho('algo_nuevo'), T.salioMalAviso);
});
test('Lo decidido en una función manda sobre las salas, y se cuenta sin repetir ni las canceladas', () => {
  const a = fun('a'), b = { ...fun('b'), sala: 'Dos' }, c = { ...fun('c'), sala: 'Dos', cancelada: true }, j = { deId: id => ({ a, b, c })[id] }, v = { cubre: { salas: [a.sala], dias: [] }, cambios: { a: false, b: true, c: true } };
  assert.ok(!cubre(v, a)); assert.ok(cubre(v, b)); assert.deepEqual(sumadas(v, j), [b]); assert.deepEqual(quitadas(v, j), [a]); assert.deepEqual(sumadas({ ...v, cubre: { salas: [a.sala, 'Dos'], dias: [] } }, j), []);
});
test('Se cruzan las puertas, no las obras', () => {
  const a = fun('a'), v = { cubre: { salas: [a.sala], dias: [] } }, en = min => ({ ...fun('b'), sala: 'Dos', inicio: new Date(+new Date(a.inicio) + min * 60e3).toISOString() }); assert.ok(otraAEsaHora(v, en(40), [a])); assert.ok(!otraAEsaHora(v, en(60), [a]));
});
test('el festival de muestra: solo sus QR, y cada vuelta empieza limpia', () => {
  assert.deepEqual([deAca('muestra-a', 'muestra'), deAca('real', 'muestra'), deAca('muestra-a', 'uno'), deAca('real', 'uno')], [true, false, false, true]);
  const antes = [{ id: 'a', inicio: '1' }, { id: 'b', inicio: '1' }], van = [{ id: 'a', inicio: '2' }, { id: 'b', inicio: '1' }], v = () => ({ a: { x: 1 }, b: { x: 1 } });
  const m = v(); olvidarVuelta(m, antes, van, 'muestra'); assert.deepEqual(m, { b: { x: 1 } });
  const r = v(); olvidarVuelta(r, antes, van, 'uno'); assert.deepEqual(r, v(), 'en un festival de verdad, un cambio de hora no borra a nadie');
});
