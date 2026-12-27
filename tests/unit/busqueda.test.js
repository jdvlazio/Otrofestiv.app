// El motor del buscador (domain/busqueda.js): puro, sin app.
const { test } = require('node:test');
const assert = require('node:assert');
const cargar = () => import('../../src/domain/busqueda.js');
const obra = (t, campos = {}, funciones = [], alt = []) => ({ x: t, titulos: [t, ...alt], campos, funciones: funciones.map(c => ({ x: c, campos: c })) });
const arma = async (obras, grupos = {}) => { const m = await cargar(); const ix = m.crearIndice(obras, { personas: [], ...grupos }); return q => m.buscar(ix, q); };
const tit = r => r.obras.map(o => o.x);

test('errores: cambiada, de más, de menos, invertidas', async () => {
  const { errores } = await cargar();
  for (const [a, b] of [['gabiria', 'gaviria'], ['simmon', 'simon'], ['ledger', 'leger'], ['leihg', 'leigh']]) assert.equal(errores(a, b, 2), 1);
  assert.equal(errores('casa', 'perro', 1), 2);
});
test('el título exacto va antes que los que lo contienen', async () => {
  const b = await arma([obra('Casa tomada y otras'), obra('La casa'), obra('Casa')]);
  assert.equal(tit(b('casa'))[0], 'Casa');
});
test('la errata solo entra si no hubo nada bien escrito', async () => {
  const b = await arma([obra('Bunker'), obra('Buñuel')]);
  assert.deepEqual([tit(b('bunker')), b('bunker').parecido], [['Bunker'], false]);
  assert.deepEqual([tit(b('bunkker')), b('bunkker').parecido], [['Bunker'], true]);
  assert.deepEqual(tit(b('zzzqx')), []);
});
test('ciudad y día: en la misma función', async () => {
  const b = await arma([
    obra('Sí', {}, [{ ciudad: 'Medellín', dia: 'sábado 15' }]),
    obra('No', {}, [{ ciudad: 'Medellín', dia: 'viernes 14' }, { ciudad: 'Cali', dia: 'sábado 15' }])]);
  assert.deepEqual(tit(b('medellin sabado')), ['Sí']);
});
test('signos: apóstrofo curvo, guion, «&» por «y»', async () => {
  const b = await arma([obra("Ba's Book"), obra('Mu-Ki-Ra'), obra('Iván & Hadoum'), obra("L'Evangile")]);
  for (const [q, t] of [['Ba’s Book', "Ba's Book"], ['bas book', "Ba's Book"], ['mu ki ra', 'Mu-Ki-Ra'], ['mukira', 'Mu-Ki-Ra'], ['ivan y hadoum', 'Iván & Hadoum'], ['l evangile', "L'Evangile"]]) assert.equal(tit(b(q))[0], t, q);
});
test('una sede no arrastra obras cuando la palabra ya es un país', async () => {
  const b = await arma([obra('A', { pais: 'Colombia' }), obra('B', {}, [{ sede: 'Universidad Nacional de Colombia' }])]);
  assert.deepEqual(tit(b('colombia')), ['A']);
});
