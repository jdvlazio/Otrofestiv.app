// Una noche llena contra un Postgres real: miles de personas, diez puertas a la vez y todos votando en los mismos minutos.
// Uso: node pruebas/carga.mjs [personas]. Los tiempos son de este computador: sirven para notar si algo empeora, no para prometer.
import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { crear, llavesNuevas } from '../nucleo.mjs'; import { conexion } from '../db-postgres.mjs'; import { atender, coordinacion, generales, publicas } from '../api.mjs'; import { prender } from './motor.mjs';
const N = Number(process.argv[2] || 3000), PUERTAS = 10, H = s => new Date(`2027-03-${s}:00-05:00`), pg = await prender(); let t = H('10T18:00'), mal = 0;
const rango = n => Array.from({ length: n }, (_, i) => i), tiempos = {};
const medir = async (que, f) => { const a = performance.now(), r = await f(); (tiempos[que] ??= []).push(performance.now() - a); return r; };
// Como mucho «cupo» pedidos a la vez: lo que el servidor atendería.
const todos = async (lista, cupo, f) => { let i = 0; await Promise.all(rango(cupo).map(async () => { while (i < lista.length) await f(lista[i++]); })); };
try {
  const b = await pg.nueva(), llaves = llavesNuevas();
  const s = await Promise.all(rango(4).map(async () => { const m = await crear({ db: conexion(pg.como(b, 'voto_servidor', { max: 3 })), llaves, ahora: () => t });
    return { m, pedir: atender({ rutas: publicas(m), coord: coordinacion(m, { prueba: false, controles: false, url: 'https://x.test' }), general: generales(m, { url: 'https://x.test' }), clave: 'g', festivalDe: m.festivalDe }) }; }));
  const m = s[0].m, pedir = (ruta, x, i = 0) => s[i % 4].pedir(...ruta.split('/').concat(undefined).slice(0, 2), x);
  // Dos festivales la misma noche, cinco salas cada uno.
  const claves = {}; for (const f of ['uno', 'dos']) claves[f] = (await pedir('general/crear', { clave: 'g', festival: { id: f, nombre: f, obras: rango(5).map(i => ({ id: `o${i}`, titulo: `Obra ${i}`, direccion: 'D' })),
    funciones: rango(5).map(i => ({ id: `f${i}`, obra: `o${i}`, sala: `Sala ${i}`, inicio: '2027-03-10T19:00:00-05:00', duracion: 90 })) } })).enlace.split('#')[1];
  await m.q(`insert into voto.pase select 'p'||i,'p'||i||'@x.co','p'||i||'@x.co',$1 from generate_series(0,${N - 1}) i`, [t]);
  // La boleta del QR pide la sesión de su dueño, como en el teléfono.
  await m.q('insert into voto.sesion select h,p from jsonb_to_recordset($1::text::jsonb) x(h text,p text)', [JSON.stringify(rango(N).map(i => ({ h: crypto.createHmac('sha256', llaves.secreto).update(`s${i}`).digest('base64url'), p: `p${i}` })))]);
  const qr = await Promise.all(rango(N).map(i => m.qrDe(`p${i}`))), funcion = i => `${i % 2 ? 'dos' : 'uno'}-f${(i >> 1) % 5}`;
  const puertas = {}; for (const i of rango(PUERTAS)) puertas[funcion(i)] = (await pedir('coord/invitar', { clave: claves[i % 2 ? 'dos' : 'uno'], nombre: `P${i}`, funciones: [funcion(i)] })).enlace.split('#')[1];
  // La fila: cada puerta sube de a veinte, y una de cada cinco veces repite el lote, como cuando se corta la señal.
  t = H('10T19:05'); await Promise.all(Object.entries(puertas).map(async ([f, token], d) => { const suyos = rango(N).filter(i => funcion(i) === f);
    for (let k = 0; k < suyos.length; k += 20) for (let v = 0; v < (k / 20 % 5 ? 1 : 2); v++) { const r = await medir('subir 20 entradas', () => pedir('escaneos', { token, lista: suyos.slice(k, k + 20).map(i => ({ qr: qr[i], funcion: f, hora: +H('10T18:58') })) }, d));
      if (!r.resultados.every(x => x.estado === (v ? 'repetido' : 'ok'))) mal++; } }));
  assert.equal(mal, 0, 'entradas mal registradas'); assert.equal((await m.uno(`select count(*)::int n from voto.escaneo where estado='ok'`)).n, N);
  // Se abre el voto y entran todos: miran su página, votan, y uno de cada diez cambia.
  t = H('10T21:30'); const puntaje = i => 1 + (i * 7) % 5, final = i => i % 10 ? puntaje(i) : 5; const nota = {};
  await todos(rango(N), 60, async i => { const p = await medir('abrir la página', () => s[i % 4].m.verPase(`p${i}`)); assert.equal(p.funciones.length, 1); assert.equal(p.funciones[0].estado, 'abierta');
    const boleta = p.funciones[0].boleta; assert.ok((await medir('votar', () => pedir('votar', { boleta, puntaje: puntaje(i), sesion: `s${i}` }, i))).ok); if (!(i % 10)) assert.ok((await pedir('votar', { boleta, puntaje: 5, sesion: `s${i}` }, i + 1)).ok);
    const o = nota[funcion(i)] ??= []; o.push(final(i)); });
  assert.equal((await m.uno('select count(*)::int n from voto.voto')).n, N, 'votos perdidos o de más');
  await medir('ver el coordinador', () => pedir('coord/ver', { clave: claves.uno }));
  // El acta, contra las cuentas hechas acá aparte.
  t = H('12T12:00'); for (const f of ['uno', 'dos']) { const a = await medir('cerrar el acta', () => pedir('coord/acta', { clave: claves[f] })); assert.ok(a.listo);
    for (const o of a.obras) { const v = nota[`${f}-f${o.obra.at(-1)}`]; assert.equal(o.votos, v.length); assert.equal(Number(o.promedio).toFixed(2), (Math.round(v.reduce((x, y) => x + y) / v.length * 100 + 1e-9) / 100).toFixed(2)); } }
  // El panel de un festival grande: 150 funciones y 9.000 entradas. Antes se caía.
  await m.q(`insert into voto.festival values('g','Grande','America/Bogota',10,5,null,true)`); await m.q(`insert into voto.obra select 'g'||i,'Obra','D','g' from generate_series(1,150) i`);
  await m.q(`insert into voto.funcion(id,obra,sala,inicio,duracion) select 'g'||i,'g'||i,'S',$1::timestamptz+(i%5)*interval '2 hours',90 from generate_series(1,150) i`, [H('10T10:00')]);
  await m.q(`insert into voto.voluntario(id,nombre,token_hash,festival) select 'g'||i,'V','g'||i,'g' from generate_series(1,15) i`);
  await m.q(`insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado) select 'p'||((f*7+i)%${N}),'g'||f,'g'||(1+f%15),x.inicio,x.inicio,'ok' from generate_series(1,150) f join voto.funcion x on x.id='g'||f cross join generate_series(1,60) i on conflict do nothing`);
  for (const o of [{}, { vol: 'g2', de: 'g1' }]) { const g = await medir('ver un festival de 150 funciones', () => m.coordinador('g', o)); assert.equal(g.corregibles.filter(x => x.a).length, o.vol ? 149 : 0); assert.ok(JSON.stringify(g).length < 1e6); }
  console.log(`${N} personas, ${PUERTAS} puertas, dos festivales: ninguna entrada ni voto perdido`);
  for (const [k, v] of Object.entries(tiempos)) { v.sort((x, y) => x - y); const q = p => Math.round(v[Math.min(v.length - 1, Math.floor(v.length * p))]); console.log(`  ${k}: normal ${q(.5)} ms, uno de cada cien ${q(.99)} ms, peor ${q(1)} ms`); assert.ok(q(.99) < 5000, `${k} demora demasiado`); }
} finally { await pg.apagar(); }
