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
  assert.equal(funcionMovida({ ...GUARDADA, time: '16:30' }, [{ ...VIVA, venue: 'Sala renombrada' }]), null, 'solo cambió la sede');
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
