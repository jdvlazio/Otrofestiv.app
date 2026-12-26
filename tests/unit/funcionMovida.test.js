// Una función del plan que el festival cambió de hora: el plan la sigue por su
// código y guarda la hora vieja en `_antes` (Juan, 26 dic 2026).
const test = require('node:test');
const assert = require('node:assert');
const { loadDomain } = require('../lib/load-domain.js');
const { funcionMovida, syncScheduleWithCatalog } = loadDomain({ functions: ['sameEntry', 'funcionMovida', 'syncScheduleWithCatalog'], globals: {} });

const VIVA = { id: 'f_1', title: 'La salamandra', day: '2026-11-27', time: '16:30', venue: 'Cinemateca' };
const GUARDADA = { ...VIVA, _title: 'La salamandra', time: '17:00' };
const mismoDia = (e, f) => e.day === f.day;

test('misma función a otra hora: la encuentra', () => {
  assert.equal(funcionMovida(GUARDADA, [VIVA]).time, '16:30');
});
test('ante la duda no marca nada', () => {
  assert.equal(funcionMovida({ ...GUARDADA, time: '16:30' }, [VIVA]), null, 'no se movió');
  assert.equal(funcionMovida({ ...GUARDADA, id: undefined }, [VIVA]), null, 'plan sin código');
  assert.equal(funcionMovida(GUARDADA, [{ ...VIVA, id: 'f_2' }]), null, 'otra función del mismo título');
  assert.equal(funcionMovida(GUARDADA, [VIVA, { ...VIVA, time: '20:00' }]), null, 'código repetido');
  assert.equal(funcionMovida(GUARDADA, [{ ...VIVA, _cancelled: true }]), null, 'cancelada');
  assert.equal(funcionMovida(GUARDADA, [{ ...VIVA, info: true }]), null, 'sin hora fija');
  assert.equal(funcionMovida({ ...GUARDADA, time: '16:30', venue: '' }, [VIVA]), null, 'plan sin sede');
});
test('el código anterior también vale', () => {
  assert.equal(funcionMovida(GUARDADA, [{ ...VIVA, id: 'f_9', ids_anteriores: ['f_1'] }]).id, 'f_9');
});
test('el plan pasa a la hora nueva y recuerda la vieja', () => {
  const [e] = syncScheduleWithCatalog([GUARDADA], [VIVA], mismoDia);
  assert.equal(e.time, '16:30'); assert.equal(e._antes, '17:00');
  const [otra] = syncScheduleWithCatalog([e], [VIVA], mismoDia);
  assert.deepEqual(otra, e, 'repetirlo no cambia nada: la marca sigue hasta «Actualizar»');
});
test('movida dos veces recuerda la hora elegida; si vuelve a ella, sin marca', () => {
  const [e] = syncScheduleWithCatalog([GUARDADA], [VIVA], mismoDia);
  assert.equal(syncScheduleWithCatalog([e], [{ ...VIVA, time: '18:00' }], mismoDia)[0]._antes, '17:00');
  const [v] = syncScheduleWithCatalog([e], [{ ...VIVA, time: '17:00' }], mismoDia);
  assert.equal(v.time, '17:00'); assert.equal('_antes' in v, false);
});
test('si el llamador no la sigue (otro día), queda intacta', () => {
  const dia = { ...VIVA, day: '2026-11-28' };
  assert.deepEqual(syncScheduleWithCatalog([GUARDADA], [dia], mismoDia)[0], GUARDADA);
  assert.deepEqual(syncScheduleWithCatalog([GUARDADA], [VIVA])[0], GUARDADA);
});
test('«Ir a las dos»: la salida calculada con la hora vieja no viaja', () => {
  assert.equal(syncScheduleWithCatalog([{ ...GUARDADA, salida: '18:10' }], [VIVA], mismoDia)[0].salida, undefined);
});

// Cambio de SEDE (Juan, 26 dic 2026). Caso real: Mu-ki-ra, Miradas, 8 nov.
const EN_SEDE = { ...VIVA, _title: 'La salamandra' }, OTRA = { ...VIVA, venue: 'Comfama Aranjuez' };
test('misma hora en otra sede: el plan la sigue y recuerda la vieja', () => {
  assert.equal(funcionMovida(EN_SEDE, [OTRA]).venue, 'Comfama Aranjuez');
  const [e] = syncScheduleWithCatalog([{ ...EN_SEDE, salida: '18:10' }], [OTRA], mismoDia);
  assert.equal(e.venue, 'Comfama Aranjuez'); assert.equal(e._antesSede, 'Cinemateca');
  assert.equal('_antes' in e, false); assert.equal(e.salida, undefined);
  assert.deepEqual(syncScheduleWithCatalog([e], [OTRA], mismoDia)[0], e, 'la marca sigue hasta «Actualizar»');
  assert.equal('_antesSede' in syncScheduleWithCatalog([e], [VIVA], mismoDia)[0], false, 'volvió: sin marca');
});
test('el mismo lugar con otro nombre: toma el nombre nuevo sin avisar', () => {
  const [e] = syncScheduleWithCatalog([{ ...EN_SEDE, salida: '18:10' }], [OTRA], mismoDia, () => true);
  assert.equal(e.venue, 'Comfama Aranjuez'); assert.equal('_antesSede' in e, false); assert.equal(e.salida, '18:10');
});
test('mismo título y hora en dos ciudades: cada plan se queda en la suya', () => {
  const ibague = { ...VIVA, id: 'f_2', venue: 'Ibagué' };
  assert.equal(syncScheduleWithCatalog([EN_SEDE], [ibague, VIVA], mismoDia)[0].venue, 'Cinemateca');
});
