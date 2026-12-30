const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const cargar = () => import(path.join(__dirname, '../../src/view/actividades.js'));

test('familiaActividad: el tipo manda y, si falta, decide lo que escribió el festival', async () => {
  const { familiaActividad: f } = await cargar();
  assert.equal(f('conversatorio'), 'charla');
  assert.equal(f('masterclass'), 'taller');
  assert.equal(f('fiesta', 'Taller de baile'), 'encuentro');
  assert.equal(f('awards'), 'obra');
  assert.equal(f(undefined, 'Taller de Guion', '🎓 Talleres'), 'taller');
  assert.equal(f('evento', 'Laboratorio: Serigrafía'), 'taller');
  assert.equal(f('evento', 'Panel de comunicaciones'), 'charla');
  assert.equal(f(undefined, 'Storytellers - Paul Rudd', '🗣️ Talks'), 'charla');
  assert.equal(f(undefined, 'Grandmasters', '📺 TV'), 'obra');
  assert.equal(f('evento', 'Feria Chilapa'), 'encuentro');
});

test('cada familia tiene color, papel y clase', async () => {
  const { FAMILIA, PAPEL, CLASE_BOLETA } = await cargar();
  for (const k of ['obra', 'charla', 'taller', 'encuentro']) assert.ok(FAMILIA[k] && PAPEL[k] && k in CLASE_BOLETA, k);
});
