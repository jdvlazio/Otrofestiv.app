"""pipeline/salas_cobertura.py: cada función a su sala, y lo que no casa se declara."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import salas_cobertura as sc  # noqa: E402

SEDES = {
    'bog': {'nombre': 'Alianza Francesa', 'ciudad': 'Bogotá', 'lat': 4.6, 'lng': -74.0, 'festivales': ['a-2026']},
    'baq': {'nombre': 'Alianza Francesa', 'ciudad': 'Barranquilla', 'lat': 10.9, 'lng': -74.8, 'festivales': ['b-2025', 'b-2026']},
    'ny': {'nombre': 'Beacon', 'ciudad': 'NY', 'lat': 40.7, 'lng': -73.9, 'festivales': ['a-2026']},
}


class Cobertura(unittest.TestCase):
    def test_cuenta(self):
        fests = {'a-2026': {'films': [{'venue': 'Alianza Francesa - Bogotá'}, {'venue': 'Otra'}, {'venue': 'Beacon'}]},
                 'b-2026': {'films': [{'venue': 'x', 'screenings': [{'venue': 'Alianza Francesa'}] * 2}]}}
        filas, sin = sc.calcular(SEDES, fests)
        d = {r[0]: (r[3], r[4]) for r in filas}
        self.assertEqual(d, {'bog': (['a'], 1), 'baq': (['b'], 2)})   # dos ediciones = un festival; NY fuera
        self.assertEqual(sum(sin.values()), 1)

    def test_ambigua(self):
        s = {k: {**x, 'festivales': ['a-2026']} for k, x in SEDES.items()}
        self.assertEqual(len(sc.sede_de('Alianza Francesa', 'a-2026', s)), 2)


if __name__ == '__main__':
    unittest.main()
