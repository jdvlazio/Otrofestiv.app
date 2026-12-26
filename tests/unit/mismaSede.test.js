// ¿Los dos nombres llevan al mismo lugar? (Juan, 26 dic 2026). Casos reales.
const test = require('node:test');
const assert = require('node:assert');
const { loadDomain } = require('../lib/load-domain.js');
const venues = {
  'Pontificia Universidad Javeriana': { short: 'Pontificia Universidad Javeriana', city: 'Bogotá' },
  'Malecón': { short: 'Malecón', city: 'Guatapé', lat: 6.2, lng: -75.1 }, 'Bahía Plus': { short: 'Bahía Plus', city: 'Guatapé', lat: 6.2, lng: -75.1 },
  'Cine Passeio (Luz)': { short: 'Cine Passeio (Luz)', lat: -25.4, lng: -49.2 }, 'Cine Passeio (Ritz)': { short: 'Cine Passeio (Ritz)', lat: -25.4, lng: -49.2 },
  'Comfama (Aranjuez)': { short: 'Comfama (Aranjuez)', lat: 6.28, lng: -75.5 }, 'Comfama (San Ignacio)': { short: 'Comfama (San Ignacio)', lat: 6.24, lng: -75.5 },
  'Panóptico - Ibagué': { short: 'Panóptico', city: 'Ibagué' },
};
const { mismaSede, otraCiudad } = loadDomain({ functions: ['_resolveVenue', '_lugar', 'mismaSede', 'otraCiudad'],
  globals: { FESTIVAL_CONFIG: { x: { venues } }, _activeFestId: 'x' } });
test('renombre u otra sala: el mismo lugar', () => {
  assert.equal(mismaSede('Pontificia Universidad Javeriana, Edificio Ático', 'Pontificia Universidad Javeriana'), true);
  assert.equal(mismaSede('Cine Passeio (Luz)', 'Cine Passeio (Ritz)'), true);
  assert.equal(mismaSede('Cinemateca Sala 2', 'Cinemateca Sala 3'), false, 'sin coordenadas ni nombre base suelto, se avisa');
});
test('dos sedes con el mismo punto, o la misma cadena en otro barrio: se avisa', () => {
  assert.equal(mismaSede('Malecón', 'Bahía Plus'), false);
  assert.equal(mismaSede('Comfama (Aranjuez)', 'Comfama (San Ignacio)'), false);
});
test('la sede vieja ya no está en la lista: la ciudad sale del nombre', () => {
  assert.equal(otraCiudad('Teatro Viejo - Bogotá', 'Panóptico - Ibagué'), true);
  assert.equal(otraCiudad('Teatro Viejo', 'Panóptico - Ibagué'), false);
});
