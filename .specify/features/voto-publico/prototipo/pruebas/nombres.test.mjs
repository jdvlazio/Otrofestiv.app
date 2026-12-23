// Un nombre se ve igual, se escriba como se escriba.
import test from 'node:test'; import assert from 'node:assert/strict';
import { nombrePropio as n } from '../web/dominio/palabras.js';
test('los nombres quedan con la primera en mayúscula y el resto en minúscula', () => {
  for (const [a, b] of [['JUAN pérez', 'Juan Pérez'], ['  maría   DE LA cruz ', 'María de la Cruz'], ['ana-maría', 'Ana-María'], ['ñoño ÁLVAREZ', 'Ñoño Álvarez'], ["o'brien", "O'Brien"], ['de la rosa', 'De la Rosa'], ['j. d. ruiz', 'J. D. Ruiz'], ['', ''], [null, '']]) assert.equal(n(a), b);
  assert.equal(n(n('JUAN DE LA CRUZ')), 'Juan de la Cruz', 'aplicarlo dos veces no cambia nada');
});
