"""pipeline/cinemateca_agenda.py: una sede sin eventos no es una página que no se entendió."""
import contextlib
import io
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import cinemateca_agenda as c  # noqa: E402

VACIA = '<div class="views-field views-field-nothing"><span class="field-content"> <!-- x --> </span></div>'
PELI = ('<div class="views-field views-field-field-taxonomy-1"><div class="field-content">Festivales y Muestras</div></div>'
        '<div class="views-field views-field-title"><span class="field-content">'
        '<a href="/node/peliculas/15?sede=11">Obra</a></span></div>'
        '<div class="views-field views-field-nothing"><span class="field-content">'
        "<div class='funcion-sala'>Sala 2</div><div class='funcion-fecha'>Enero 5</div>"
        "<div class='funcion-hora'>1:00 pm</div></span></div>")
EXPO = ('<div class="views-field views-field-title"><span class="field-content">'
        '<a href="/exposiciones?id=4">Expo</a></span></div>')


def pagina(*casillas):
    return ('<main>' + ''.join('<div class="views-view-responsive-grid__item">\n'
            f'<div class="views-view-responsive-grid__item-inner">\n{x}\n</div></div>' for x in casillas)
            + '</main><footer>Cinemateca de Bogotá Carrera 3</footer>')


def correr(html, *args):
    out, err = io.StringIO(), io.StringIO()
    with mock.patch.object(c, 'bajar', return_value=html), mock.patch.object(sys, 'argv', ['x', *args]), \
            contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            c.main()
            return 0, out.getvalue(), err.getvalue()
        except SystemExit as e:
            return 1, out.getvalue(), str(e.code)


class Agenda(unittest.TestCase):
    def test_todas_en_blanco_es_sin_eventos_y_nombra_la_sede(self):
        rc, out, err = correr(pagina(VACIA, VACIA), '--sede', '112')
        self.assertEqual((rc, out), (0, ''))
        self.assertIn('sin eventos publicados', err)
        self.assertIn('CEFE Chapinero', err)

    def test_en_blanco_con_json_es_lista_vacia(self):
        self.assertEqual(correr(pagina(VACIA), '--json')[1].strip(), '[]')

    def test_sin_cuadricula_falla(self):
        rc, _, err = correr('<main>mantenimiento</main>')
        self.assertEqual(rc, 1)
        self.assertIn('cuadrícula', err)

    def test_contenido_sin_peliculas_falla(self):
        self.assertEqual(correr(pagina(VACIA, PELI.replace('/node/peliculas/', '/cine/')))[0], 1)

    def test_casilla_vacia_con_otra_forma_falla(self):
        self.assertEqual(correr(pagina(VACIA, '<div class="nuevo"></div>'))[0], 1)

    def test_una_funcion_ilegible_entre_buenas_falla(self):
        rc, _, err = correr(pagina(PELI, PELI.replace('views-field-title', 'titulo-nuevo')))
        self.assertEqual(rc, 1)
        self.assertIn('solo pude leer 1', err)

    def test_lee_peliculas_y_cuenta_lo_demas(self):
        rc, out, err = correr(pagina(PELI, EXPO, VACIA), '--categoria', 'festivales')
        self.assertEqual(rc, 0)
        self.assertIn('Obra · Sala 2 · Enero 5 1:00 pm', out)
        self.assertIn('1 evento(s) mostrados de 1 · 1 de exposiciones', err)

    def test_sedes_como_en_el_menu_del_sitio(self):
        self.assertEqual(c.SEDES, {'11': 'Centro', '12': 'El Tunal', '80': 'Fontanar del Río', '112': 'CEFE Chapinero'})


if __name__ == '__main__':
    unittest.main()
