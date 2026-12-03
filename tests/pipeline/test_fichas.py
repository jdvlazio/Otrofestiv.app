"""pipeline/fichas.py: todo lo que dice un post, leído y cerrado dato por dato."""
import io
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import bandeja as bj  # noqa: E402
import fichas as fi  # noqa: E402

T0 = datetime(2026, 12, 3, 9, 0)
APP = {'fid': 'x-2026', 'anio': 2026, 'palmares': '',
       'funcs': [{'title': 'El silencio de los palafitos', 'day': '2026-12-03', 'time': '19:00',
                  'venue': 'Colegio Amigó - Medellín', 'is_free': True, 'registro': False, 'hijos': []}],
       'titulos': {'el silencio de los palafitos': 'El silencio de los palafitos'},
       'sedes': {'Colegio Amigó - Medellín': {'sid': 's1', 'address': 'Cra. 58 #84-40', 'alias': [],
                                              'nombre_almacen': 'Colegio Amigó'}}}


def campos(datos, estado=None):
    return sorted((d['campo'], d['valor']) for d in datos if estado is None or d['estado'] == estado)


class Lectura(unittest.TestCase):
    def test_horas(self):
        self.assertEqual(fi.horas('7:00 P.M.'), ['19:00'])
        self.assertEqual(fi.horas('🕖 7:00 p. m.'), ['19:00'])
        self.assertEqual(fi.horas('a las 7 pm y 10:30 a.m.'), ['19:00', '10:30'])
        self.assertEqual(fi.horas('19:30'), ['19:30'])
        self.assertEqual(fi.horas('12 a.m.'), ['00:00'])
        self.assertEqual(fi.horas('CRA 58 #84-40'), [])        # una dirección no es una hora
        self.assertEqual(fi.horas('Edición 12 del festival, 2026'), [])
        self.assertEqual(fi.horas('3 de diciembre'), [])

    def test_pm_en_cirilico_sigue_siendo_pm(self):
        self.assertEqual(fi.horas('6:00 р.м'), ['18:00'])

    def test_eje_de_grilla_no_es_hora_de_funcion(self):
        lin = ['9:00', '10:00', '11:00', '10:00', 'Deriva sonora', '12:00', '13:00|', '14:00', '15:00']
        self.assertEqual(fi.eje(lin), {0, 1, 2, 5, 6, 7, 8})
        self.assertEqual(fi.eje(['7:00', '9:00', '10:00']), set())      # dos funciones, no un eje

    def test_rango_de_ids(self):
        self.assertEqual(fi._ids('3,7-9'), [3, 7, 8, 9])

    def test_fechas(self):
        self.assertEqual(fi.fechas('Jueves 3 de diciembre', 2026), ['2026-12-03'])
        self.assertEqual(fi.fechas('DIC 4 · 5 dic', 2026), ['2026-12-04', '2026-12-05'])
        self.assertEqual(fi.fechas('sin fecha aquí', 2026), [])


class Comparacion(unittest.TestCase):
    def test_lo_que_la_app_ya_tiene_coincide(self):
        d = fi.datos_de({'n': '1', 'lineas': ['EL SILENCIO DE LOS PALAFITOS', 'Colegio Amigó',
                                              'DIR: CRA 58 #84-40', '7:00 P.M.', 'Jueves 3 de diciembre',
                                              'Entrada libre']}, APP)
        self.assertEqual(campos(d, 'abierto'), [])
        self.assertIn(('hora', '19:00'), campos(d, 'coincide'))
        self.assertIn(('direccion', 'cra 58 84-40'), campos(d, 'coincide'))
        self.assertIn(('precio', 'Entrada libre'), campos(d, 'coincide'))

    def test_hora_distinta_queda_abierta(self):
        d = fi.datos_de({'n': '1', 'lineas': ['EL SILENCIO DE LOS PALAFITOS', '6:00 P.M.']}, APP)
        self.assertEqual(campos(d, 'abierto'), [('hora', '18:00')])

    def test_direccion_que_el_almacen_no_tiene_queda_abierta(self):
        d = fi.datos_de({'n': '1', 'lineas': ['Colegio Amigó', 'DIR: CRA 58 #90-12']}, APP)
        self.assertEqual(campos(d, 'abierto'), [('direccion', 'cra 58 90-12')])

    def test_premio_cambio_e_inscripcion_no_se_dan_por_vistos(self):
        d = fi.datos_de({'n': 'pie', 'lineas': ['Ganadora: Mejor cortometraje para Otra Obra',
                                                'La función fue reprogramada', 'Inscríbete en el link']}, APP)
        self.assertEqual({c for c, _ in campos(d, 'abierto')}, {'premio', 'cambio', 'inscripcion'})

    def test_dia_sin_funciones_queda_abierto(self):
        d = fi.datos_de({'n': '1', 'lineas': ['Sábado 12 de diciembre']}, APP)
        self.assertEqual(campos(d, 'abierto'), [('fecha', '2026-12-12')])

    def test_sin_json_publicado_la_hora_no_se_da_por_buena(self):
        d = fi.datos_de({'n': '1', 'lineas': ['Función 7:00 p.m.']}, None)
        self.assertEqual(campos(d, 'abierto'), [('hora', '19:00')])


class Cierre(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self._dir, fi.DIR = fi.DIR, self.dir.name

    def tearDown(self):
        fi.DIR = self._dir
        self.dir.cleanup()

    def ficha(self, sin_leer=(), estados=('abierto', 'coincide')):
        f = {'shortCode': 'AAA', 'festival': 'x2026', 'esperadas': 1, 'laminas': [{'n': 'pie', 'lineas': []}],
             'sin_leer': list(sin_leer),
             'datos': [{'id': i + 1, 'lamina': '1', 'campo': 'hora', 'valor': f'1{i}:00', 'linea': '', 'contra': '',
                        'estado': e} for i, e in enumerate(estados)]}
        fi.guardar(f)
        return f

    def test_sin_ficha_no_se_decide(self):
        self.assertIn('sin ficha', fi.impedimento('AAA', 'sin_dato'))

    def test_lamina_sin_leer_frena_hasta_declararla_ilegible(self):
        self.ficha(sin_leer=['lámina 2: no bajó'], estados=())
        self.assertIn('sin leer', fi.impedimento('AAA', 'sin_dato'))
        self.assertEqual(fi.main(['--ilegible', 'AAA', '--motivo', 'corto']), 2)
        self.assertEqual(fi.main(['--ilegible', 'AAA', '--motivo', 'el post fue borrado; Apify y Bright Data dan 404']), 0)
        self.assertIsNone(fi.impedimento('AAA', 'sin_dato'))

    def test_leido_entero_no_se_declara_ilegible(self):
        self.ficha(estados=())
        self.assertEqual(fi.main(['--ilegible', 'AAA', '--motivo', 'no quiero leerlo, es muy largo']), 2)

    def test_dato_abierto_frena_sin_dato_y_aplicado_pero_no_decidir_programacion(self):
        self.ficha()
        self.assertIn('abiertos', fi.impedimento('AAA', 'sin_dato'))
        self.assertIn('abiertos', fi.impedimento('AAA', 'aplicado'))
        self.assertIsNone(fi.impedimento('AAA', 'programacion'))

    def test_cerrar_exige_pr_o_motivo_y_libera(self):
        self.ficha()
        self.assertEqual(fi.main(['--cerrar', 'AAA', '1', 'aplicado']), 2)
        self.assertEqual(fi.main(['--cerrar', 'AAA', '1', 'no_aplica', '--motivo', 'no']), 2)
        self.assertEqual(fi.main(['--cerrar', 'AAA', '2', 'no_aplica', '--motivo', 'ya coincide, no se toca']), 2)
        self.assertEqual(fi.main(['--cerrar', 'AAA', '9', 'aplicado', '--pr', '5']), 2)
        self.assertEqual(fi.main(['--cerrar', 'AAA', '1', 'listo', '--pr', '5']), 2)
        self.assertIn('abiertos', fi.impedimento('AAA', 'aplicado'))
        self.assertEqual(fi.main(['--cerrar', 'AAA', '1', 'aplicado', '--pr', '5', '--hoy', T0.isoformat()]), 0)
        self.assertIsNone(fi.impedimento('AAA', 'aplicado'))
        self.assertIn('aplicados', fi.impedimento('AAA', 'sin_dato'))

    def test_no_aplica_con_motivo_permite_sin_dato(self):
        self.ficha()
        self.assertEqual(fi.main(['--cerrar', 'AAA', '1', 'no_aplica', '--motivo',
                                  'es la hora de apertura de puertas, la app lleva la de la función']), 0)
        self.assertIsNone(fi.impedimento('AAA', 'sin_dato'))

    def test_refichar_conserva_los_cierres(self):
        post = {'shortCode': 'BBB', 'caption': 'Función 7:00 p.m.'}
        f = fi.fichar(post, None, T0, bajar=False)
        self.assertEqual(len(fi.abiertos(f)), 1)
        fi.guardar(fi.cerrar(f, [f['datos'][0]['id']], 'aplicado', 7, None, T0))
        self.assertEqual(fi.abiertos(fi.fichar(post, None, T0, bajar=False)), [])
        post['caption'] += '\nNueva función 9:00 p.m.'          # dato nuevo: vuelve a abrirse solo ese
        vals = [d['valor'] for d in fi.abiertos(fi.fichar(post, None, T0, bajar=False))]
        self.assertIn('21:00', vals)
        self.assertNotIn('19:00', vals)

    def test_lamina_que_no_esta_en_disco_queda_sin_leer(self):
        f = fi.fichar({'shortCode': 'CCC', 'caption': '', 'displayUrl': 'https://x.invalid/a.jpg'}, None, T0, bajar=False)
        self.assertEqual(len(f['sin_leer']), 1)


class Cobertura(unittest.TestCase):
    def test_post_guardado_que_no_entro_entra_y_se_reporta(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, 'bandeja.json')
            fests = {'x2026': {'cuenta': 'Festx', 'inicio': '2026-12-02', 'fin': '2026-12-05'},
                     'viejo2026': {'cuenta': 'viejo', 'inicio': '2026-06-01', 'fin': '2026-06-05'}}
            posts = [{'shortCode': 'P1', 'ownerUsername': 'festx', 'timestamp': '2026-12-02T10:00:00.000Z'},
                     {'shortCode': 'P2', 'ownerUsername': 'otro', 'timestamp': 1796292000,
                      'coauthorProducers': [{'username': 'festx'}]},
                     {'shortCode': 'P3', 'ownerUsername': 'festx', 'timestamp': '2026-09-01T10:00:00.000Z'},
                     {'shortCode': 'P4', 'ownerUsername': 'viejo', 'timestamp': '2026-12-02T10:00:00.000Z'},
                     {'shortCode': 'P5', 'ownerUsername': 'festx', 'timestamp': '2026-12-03T08:00:00.000Z'}]
            for p in posts:
                io.open(os.path.join(d, p['shortCode'] + '.json'), 'w').write(json.dumps(p))
            bj.ingresar(ruta, 'x2026', '2026-12-05', posts[4], T0)
            faltan = fi.cobertura(T0, None, ruta, d, True, fests)
            self.assertEqual(sorted(faltan), [('x2026', 'P1'), ('x2026', 'P2')])
            b = bj.cargar(ruta)
            self.assertEqual(sorted(b['posts']), ['P1', 'P2', 'P5'])
            self.assertEqual(b['posts']['P1']['estado'], 'pendiente')
            self.assertEqual(fi.cobertura(T0, None, ruta, d, True, fests), [])


if __name__ == '__main__':
    unittest.main()
