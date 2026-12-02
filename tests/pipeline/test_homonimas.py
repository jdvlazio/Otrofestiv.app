"""catalogo.homonimas_sin_corroborar: avisar sin adivinar (Moravia, 1 dic 2026)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import catalogo as c  # noqa: E402

OBS = {
    'w1': {'titulo_original': 'La creciente', 'directores': ['Pablo Andrés Muñoz Castrillón'],
           'anio': 2026, 'presentaciones': ['jardin-2026']},
    'w2': {'titulo_original': 'Otra', 'directores': ['Ana Pérez'], 'anio': 2020,
           'presentaciones': ['moravia-2026']},
}


class Homonimas(unittest.TestCase):
    def test_sin_director_avisa_y_no_reconoce(self):
        self.assertEqual(c.reconocer(OBS, 'La Creciente')[0], None)
        self.assertEqual(c.homonimas_sin_corroborar(OBS, 'La Creciente'), ['w1'])

    def test_con_director_no_avisa(self):
        self.assertEqual(c.homonimas_sin_corroborar(OBS, 'La creciente', 'Pablo Muñoz'), [])

    def test_con_anio_corrobora_y_no_avisa(self):
        self.assertEqual(c.reconocer(OBS, 'La creciente', anio=2026)[0], 'w1')
        self.assertEqual(c.homonimas_sin_corroborar(OBS, 'La creciente', anio=2026), [])

    def test_duracion_de_casilla_no_calla_el_aviso(self):
        OBS['w1']['versiones'] = [{'duracion_min': 89}]
        self.assertEqual(c.reconocer(OBS, 'La creciente', duracion=120)[0], None)
        self.assertEqual(c.homonimas_sin_corroborar(OBS, 'La creciente', duracion=120), ['w1'])

    def test_su_propio_festival_no_cuenta(self):
        self.assertEqual(c.homonimas_sin_corroborar(OBS, 'Otra', excluir='moravia-2026'), [])


if __name__ == '__main__':
    unittest.main()
