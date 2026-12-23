// creditoDe — el director y el año del encabezado de la ficha. Un programa los
// arma con los de sus obras. Casos reales: Cinemancia 2025, Fantasofest y MUBI 2026.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

let F;
test.before(async () => { F = await import('../../src/domain/film.js'); });
const prog = (obras, mas) => ({ title: 'P', ...mas, film_list: obras.map(([director, year]) => ({ title: 'x', director, year })) });

test('una obra sola usa lo suyo', () => {
  assert.deepEqual(F.creditoDe({ director: 'Agnès Varda', year: 1962 }), { director: 'Agnès Varda', year: '1962' });
  assert.deepEqual(F.creditoDe({}), { director: '', year: '' });
});
test('mismo director y años distintos: director sin año', () =>
  assert.deepEqual(F.creditoDe(prog([['Miñuca Villaverde', 1970], ['Miñuca Villaverde', 1973]])), { director: 'Miñuca Villaverde', year: '' }));
test('mismo director y mismo año: los dos', () =>
  assert.deepEqual(F.creditoDe(prog([['Matías Piñeiro', 2024], ['Matías Piñeiro', 2024]])), { director: 'Matías Piñeiro', year: '2024' }));
test('dos directores se escriben; tres o más, no', () => {
  assert.equal(F.creditoDe(prog([['Elena Duque', 2025], ['Lucas Parente', 2025]])).director, 'Elena Duque, Lucas Parente');
  assert.equal(F.creditoDe(prog([['A', 1], ['B', 1], ['C', 1]])).director, '');
});
test('las obras mandan sobre lo que diga el programa', () =>
  assert.deepEqual(F.creditoDe(prog([['Olivier Godin', 2018], ['Olivier Godin', 2015]], { director: 'Otro', year: 2018 })), { director: 'Olivier Godin', year: '' }));
test('lo del programa queda de reserva si ninguna obra lo dice', () =>
  assert.deepEqual(F.creditoDe(prog([['', ''], ['', '']], { director: 'Agnès Varda', year: 1968 })), { director: 'Agnès Varda', year: '1968' }));
test('si a una obra le falta el dato, no se afirma por todas', () =>
  assert.deepEqual(F.creditoDe(prog([['Agnès Varda', 1968], ['', '']])), { director: '', year: '' }));
test('en los festivales publicados, quitarle director y año al programa no cambia su encabezado', () => {
  const dir = path.join(__dirname, '../../festivals');
  for (const a of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
    for (const f of JSON.parse(fs.readFileSync(path.join(dir, a), 'utf8')).films || []) {
      if (!f.film_list?.length || !f.film_list.some(o => o.director) || !f.film_list.some(o => o.year)) continue;
      const { director, year, ...sin } = f;
      assert.deepEqual(F.creditoDe(f), F.creditoDe(sin), `${a}: ${f.title}`);
    }
  }
});
