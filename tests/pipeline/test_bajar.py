"""pipeline/bajar.py: lo decidido baja a todos los festivales con un comando, y publicar.py usa la misma función."""
import copy, json, os, sys, unittest
from unittest import mock
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import bajar as b, obra_fuente, obra_unica as ou, sinopsis_unicas as su

O = {'type': 'film', 'title': 'X', 'work_id': 'w_1', 'director': 'ANA PEREZ', 'year': 2024, 'duration': '90 min', 'synopsis': 'Vieja.', 'poster': '/v.jpg', 'day': 'VIE 1'}
DEC = [{'work_id': 'w_1', 'campo': 'directores', 'valor': ['Ana Pérez']}, {'work_id': 'w_1', 'campo': 'sinopsis.es', 'valor': 'Nueva.'},
       {'work_id': 'w_1', 'campo': 'xref.letterboxd', 'valor': 'x'}, {'work_id': 'w_1', 'campo': 'afiche', 'valor': {'archivo': '/n.jpg', 'veredicto': 'oficial'}, 'vistas': ['/v.jpg']}]


def fs(**k):
    return {'f-1': {'films': [dict(O, **k)]}, 'f-2': {'films': [{'type': 'program', 'title': 'P', 'film_list': [dict(O, **k)]}]}}


class Bajar(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(obra_fuente, 'enrolado', lambda f: False)
        p.start(); self.addCleanup(p.stop)

    def test_llega_a_cada_festival_y_es_estable(self):
        n, r, _ = b.recorrer(fs(), DEC)
        self.assertEqual(sorted(n), ['f-1', 'f-2'])
        o = n['f-2']['films'][0]['film_list'][0]
        self.assertEqual((o['director'], o['synopsis'], o['lbSlug'], o['poster']), ('Ana Pérez', 'Nueva.', 'x', '/n.jpg'))
        self.assertEqual((o['duration'], o['title'], o['day']), ('90 min', 'X', 'VIE 1'))
        self.assertEqual(ou.divergencias(n, DEC, {}), [])
        self.assertEqual(b.recorrer(n, DEC)[0], {})

    def test_solo_lo_decidido(self):
        """Un país mal escrito que nadie decidió no se toca al bajar otra cosa."""
        n = b.recorrer(fs(country='Colombia,Francia'), DEC)[0]
        self.assertEqual(n['f-1']['films'][0]['country'], 'Colombia,Francia')

    def test_una_obra(self):
        d = fs(); d['f-1']['films'].append(dict(O, work_id='w_2', title='Y'))
        n = b.recorrer(d, DEC + [{'work_id': 'w_2', 'campo': 'anio', 'valor': 1999}], obra=['w_2'])[0]
        self.assertEqual(sorted(n), ['f-1'])
        self.assertEqual((n['f-1']['films'][0]['director'], n['f-1']['films'][1]['year']), ('ANA PEREZ', 1999))

    def test_afiche_sin_comparar_no_baja(self):
        self.assertEqual(b.recorrer(fs(poster='/otro.jpg'), DEC)[0]['f-1']['films'][0]['poster'], '/otro.jpg')

    def test_saltados(self):
        n, _, s = b.recorrer(fs(), DEC, saltar={'f-1'})
        self.assertEqual((sorted(n), s), (['f-2'], ['f-1']))
        with mock.patch('almacen_al_dia.config', lambda: {'a-1': ('', '2026-01-02T23:00'), 'b-1': ('', '2026-01-03T23:00'), 'c-1': ('', '')}):
            self.assertEqual(b.terminados('2026-01-03'), {'a-1'})

    def test_enrolado_avisa(self):
        with mock.patch.object(obra_fuente, 'enrolado', lambda f: True):
            r = b.bajar({'films': [dict(O, genre='Drama', poster='/otro.jpg')]}, 'f-1', DEC)
        self.assertEqual([q.split(' (')[0] for q, _ in r['avisos']], ['afiches nuevos sin comparar', 'datos de obra sin dueño en el almacén'])

    def _correr(self, escribir=True, falla=False, **k):
        """El comando sin tocar el disco."""
        g, dec = [], []
        with mock.patch.object(ou, '_festivales', fs), mock.patch.object(b, 'medir', lambda *a: ([], [])), mock.patch.object(b, 'terminados', set), \
                mock.patch.object(su, '_guardar', lambda p, d: g.append(os.path.basename(p))), mock.patch.dict(os.environ, {'TMDB_API_KEY': 'x'}), \
                mock.patch('subprocess.run', lambda *a, **q: mock.Mock(returncode=int(falla))), mock.patch('builtins.print'):
            try:
                b.correr(escribir=escribir, guardar_decs=lambda: dec.append(1), **k)
            except SystemExit as e:
                return g, dec, str(e)
        return g, dec, ''

    def test_borrar_se_pide(self):
        quita = [{'work_id': 'w_1', 'campo': 'sinopsis.es', 'valor': ''}]
        g, dec, e = self._correr(decs=quita)
        self.assertEqual((g, dec), ([], [])); self.assertIn('no se escribió nada', e)
        self.assertEqual(self._correr(decs=quita, borrar=True)[:2], (['f-1.json', 'f-2.json'], [1]))

    def test_sin_escribir_no_escribe(self):
        self.assertEqual(self._correr(escribir=False, decs=DEC), ([], [], ''))
        self.assertIn('falló', self._correr(decs=DEC, falla=True)[2])

    def test_publicar_usa_la_misma(self):
        src = open(os.path.join(b.REPO, 'pipeline', 'publicar.py'), encoding='utf-8').read()
        self.assertIn('bajar.bajar(out, fid', src)
        self.assertNotIn('sinopsis_unicas.aplicar(out', src)      # sobre `viejo`, para comparar, sí
        for x in ('afiches_unicos.aplicar', 'obra_fuente.componer', 'ficha_unica.aplicar'):
            self.assertNotIn(x, src)


class Decidir(unittest.TestCase):
    V = ou.publicado(fs())[0]

    def _d(self, campo, valor, **k):
        return ou.decidir([], self.V, 'w_1', campo, valor, 'm', 'q', 'hoy', **k)

    def test_vacio_solo_con_borrar(self):
        for c, v in (('sinopsis.es', ''), ('xref.letterboxd', '-'), ('xref.tmdb', '-')):
            with self.assertRaises(SystemExit):
                self._d(c, v)
        self.assertEqual(self._d('sinopsis.es', '', borrar=True)['valor'], '')
        for c, v in (('directores', ''), ('sinopsis.es', 'algo')):
            with self.assertRaises(SystemExit):
                self._d(c, v, borrar=True)

    def test_primer_enlace(self):
        self.assertEqual(self._d('xref.letterboxd', 'x')['valor'], 'x')
        with self.assertRaises(SystemExit):
            ou.decidir([], self.V, 'w_NO', 'xref.letterboxd', 'x', 'm', 'q', 'hoy')

    def test_primera_sinopsis_y_primer_afiche(self):
        """Una obra sin texto ni afiche los recibe por el almacén, y llegan a cada festival."""
        f = fs(synopsis='', poster='')
        V, e = ou.publicado(f)[0], {'work_id': 'w_1', 'motivo': 'm', 'quien': 'q'}
        es, en = dict(e, campo='sinopsis.es', valor='Uno.'), dict(e, campo='sinopsis.en', valor='One.')
        af, decs = dict(e, campo='afiche', valor='/assets/aff-2026/tmdb-1647154.jpg', veredicto='fotograma'), []
        with self.assertRaises(SystemExit):
            ou.decidir_lote([], V, [en], 'hoy')                       # inglés sin español
        with self.assertRaises(SystemExit):
            ou.decidir([], V, 'w_NO', 'sinopsis.es', 'Uno.', 'm', 'q', 'hoy')
        with self.assertRaises(SystemExit):
            ou.decidir([], V, 'w_1', 'generos', 'Drama', 'm', 'q', 'hoy')
        ou.decidir_lote(decs, V, [es, en, af], 'hoy')
        with mock.patch.object(obra_fuente, 'enrolado', lambda x: True):
            n = b.recorrer(f, decs)[0]
        for o in (n['f-1']['films'][0], n['f-2']['films'][0]['film_list'][0]):
            self.assertEqual((o['synopsis'], o['synopsis_en'], o['poster'], o['posterSource']), ('Uno.', 'One.', af['valor'], 'editorial'))

    def test_lote_todas_o_ninguna(self):
        e = {'work_id': 'w_1', 'campo': 'xref.letterboxd', 'valor': 'x', 'motivo': 'm', 'quien': 'q'}
        decs = []
        self.assertEqual(ou.decidir_lote(decs, self.V, [e, dict(e, campo='anio', valor=2025), dict(e, campo='directores', valor=['A', 'B'])], 'hoy'), ['w_1'])
        self.assertEqual([d['valor'] for d in decs], ['x', 2025, ['A', 'B']])
        self.assertEqual({(d['motivo'], d['quien'], d['fecha']) for d in decs}, {('m', 'q', 'hoy')})
        for mala in (dict(e, motivo=''), dict(e), dict(e, campo='anio', valor=None), dict(e, campo='anio', valor='dos'), dict(e, campo='anio', otro=1), 'x'):
            antes = copy.deepcopy(decs)
            with self.assertRaises(SystemExit):
                ou.decidir_lote(decs, self.V, [dict(e, valor='y'), mala], 'hoy')
            self.assertEqual(decs, antes)


if __name__ == '__main__':
    unittest.main()
