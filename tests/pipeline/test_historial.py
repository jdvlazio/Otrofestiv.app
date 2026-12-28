"""pipeline/historial.py: qué rango de una cuenta está leído de verdad."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import bandeja as bj  # noqa: E402
import historial as h  # noqa: E402
import ig_posts  # noqa: E402
import ig_vigia as v  # noqa: E402

D = lambda s: datetime.fromisoformat(s)


def post(sc, fecha, cuenta='fest', pie=''):
    return {'shortCode': sc, 'ownerUsername': cuenta, 'timestamp': fecha + '.000Z', 'caption': pie}


class Base(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.addCleanup(setattr, h, 'FUENTES', h.FUENTES)
        h.FUENTES = self.d.name

    def tramos(self, a, b, c='fest'):
        return [(x.isoformat()[:16], y.isoformat()[:16]) for x, y in h.huecos(c, D(a), D(b))]


class Huecos(Base):
    def test_nada_leido_es_todo_hueco(self):
        self.assertEqual(len(self.tramos('2026-11-01', '2026-11-30')), 1)

    def test_festicinerio_leido_hasta_el_16_y_publico_el_23(self):
        h.anotar('fest', '2026-11-01', '2026-11-16T21:00:00', 'brightdata', [])
        self.assertEqual(self.tramos('2026-11-13', '2026-11-22'), [('2026-11-16T21:00', '2026-11-22T00:00')])
        self.assertIn('falta 2026-11-16', h.falta_leer(['fest'], '2026-11-13', D('2026-11-22T10:00')))
        h.anotar('fest', '2026-11-16T20:00', '2026-11-22T09:00', 'brightdata', [])
        self.assertIsNone(h.falta_leer(['Fest'], '2026-11-13', D('2026-11-22T10:00')))
        self.assertIsNotNone(h.falta_leer(['fest', 'otra'], '2026-11-13', D('2026-11-22T10:00')))

    def test_itagui_la_lectura_topada_deja_el_hueco_a_la_vista(self):
        fechas = [f'2026-10-{d:02d}T10:00:00.000Z' for d in range(8, 12)]
        r = h.anotar('fest', '2026-09-26', '2026-10-12', 'brightdata', fechas, tope=4)
        self.assertTrue(r['cortada'])
        self.assertEqual(self.tramos('2026-09-26', '2026-10-12'), [('2026-09-26T00:00', '2026-10-11T05:00')])   # cualquiera de los 3 más viejos puede ser un fijado
        h.anotar('b', '2026-09-26', '2026-10-12', 'brightdata', fechas, tope=5)   # no topó: cubre todo
        self.assertEqual(self.tramos('2026-09-26', '2026-10-12', 'b'), [])

    def test_hueco_en_medio_y_lecturas_desordenadas(self):
        h.anotar('fest', '2026-11-10', '2026-11-20', 'x', [])
        h.anotar('fest', '2026-11-01', '2026-11-05', 'x', [])
        h.anotar('fest', '2026-11-02', '2026-11-03', 'x', [])
        self.assertEqual(self.tramos('2026-11-01', '2026-11-20'), [('2026-11-05T00:00', '2026-11-10T00:00')])


def F(ps):
    return [p['timestamp'] for p in ps]


class Rellenar(Base):
    def por_dia(self, todos, n=12):
        """Bright Data: filtra por DÍA y devuelve solo los n más recientes, sin avisar."""
        def leer(c, a, b, tope):
            return sorted((p for p in todos if a.isoformat()[:10] <= p['timestamp'][:10] <= b.isoformat()[:10]), key=lambda p: p['timestamp'])[-n:]
        return leer

    def test_mas_de_una_pagina_en_un_dia_queda_como_hueco(self):
        todos = [post(f'P{i}', f'2026-11-10T{i//2+6:02d}:{i%2*30:02d}:00') for i in range(20)]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), [('bd', self.por_dia(todos))])
        self.assertLess(len(n), 20)
        self.assertIn('página llena', e[0])
        self.assertTrue(self.tramos('2026-11-01', '2026-11-15'))

    def test_un_fijado_dentro_del_rango_no_esconde_lo_del_medio(self):
        fijo = post('FIJO', '2026-11-02T10:00:00')
        todos = [post(f'P{i}', f'2026-11-{i+5:02d}T10:00:00') for i in range(19)]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-30'), [('bd', lambda *a: self.por_dia(todos, 11)(*a) + [fijo])])
        self.assertEqual((len(n), e), (20, []))

    def test_linea_rota_en_el_registro_no_tumba(self):
        h.anotar('fest', '2026-11-01', '2026-11-10', 'x', [])
        with open(h._consultas(), 'a') as f:
            f.write('{"cuenta": "fe\n')
        self.assertEqual(len(h.lecturas_de('fest')), 1)

    def test_solo_paga_el_hueco_y_despues_nada(self):
        h.anotar('fest', '2026-11-01', '2026-11-10', 'x', [])
        pedidos = []

        def leer(c, a, b, tope):
            pedidos.append((a.isoformat()[:10], b.isoformat()[:10]))
            return [post('A', '2026-11-12T10:00:00')]
        # la 2ª pregunta es por lo anterior al post más viejo: lo devuelve a él y nada más
        fu = [('bd', leer)]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), fu)
        self.assertEqual((len(n), e, pedidos), (1, [], [('2026-11-10', '2026-11-15'), ('2026-11-10', '2026-11-12')]))
        self.assertEqual(h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), fu), ([], []))
        self.assertEqual(len(pedidos), 2)

    def test_si_falla_sigue_siendo_hueco(self):
        def mal(*a):
            raise RuntimeError('502')
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), [('bd', mal), ('apify', mal)])
        self.assertEqual((n, len(e)), ([], 1))
        self.assertIn('bd: 502 · apify: 502', e[0])
        self.assertEqual(len(self.tramos('2026-11-01', '2026-11-15')), 1)
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), [('bd', mal), ('apify', lambda *a: [])])
        self.assertEqual((e, self.tramos('2026-11-01', '2026-11-15')), ([], []))

    def test_una_pagina_justa_no_es_todo_caso_qaff(self):
        todos = [post(f'P{i}', f'2026-{10 if i < 12 else 9:02d}-{(i % 12) + 3:02d}T20:00:00') for i in range(20)]

        def pagina(c, a, b, tope):       # devuelve solo los 12 más recientes, sin avisar
            return sorted((p for p in todos if h._local(p['timestamp']) <= b.isoformat()), key=lambda p: p['timestamp'])[-12:]
        n, e = h.rellenar('fest', D('2026-09-01'), D('2026-11-15'), [('bd', pagina)])
        self.assertEqual((len(n), e), (20, []))
        self.assertEqual(self.tramos('2026-09-01', '2026-11-15'), [])

    def test_si_la_segunda_pregunta_sale_vacia_no_es_creible(self):
        cola = [[post('A', '2026-11-12T10:00:00')], []]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), [('bd', lambda *a: cola.pop(0))])
        self.assertIn('no es creíble', e[0])
        self.assertEqual(self.tramos('2026-11-01', '2026-11-15'), [('2026-11-01T00:00', '2026-11-12T05:00')])

    def test_un_post_fijado_viejo_no_prueba_el_rango(self):
        items = [post('fijado', '2025-01-01T10:00:00'), post('A', '2026-11-12T10:00:00')]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), [('bd', lambda c, a, b, t: items if b > D('2026-11-13') else [items[0]])])
        self.assertIn('no es creíble', e[0])

    def test_doce_justos_se_anotan_como_corte(self):
        f = [f'2026-10-{d:02d}T10:00:00' for d in range(3, 15)]
        self.assertTrue(h.anotar('fest', '2026-09-10', '2026-10-20', 'x', f, tope=100)['cortada'])
        self.assertFalse(h.anotar('g', '2026-09-10', '2026-10-20', 'x', f[:11], tope=100)['cortada'])

    def test_tope_lleno_con_posts_mas_nuevos_que_el_hueco_no_lo_da_por_leido(self):
        fu = [('apify', lambda c, a, b, t: [post('N', '2026-12-20T10:00:00'), post('M', '2026-12-21T10:00:00')])]
        n, e = h.rellenar('fest', D('2026-11-01'), D('2026-11-15'), fu, tope=2)
        self.assertEqual((len(n), len(e)), (2, 1))
        self.assertEqual(len(self.tramos('2026-11-01', '2026-11-15')), 1)

    def test_brightdata_distingue_no_publico_de_no_se_leyo(self):
        self.addCleanup(setattr, v, '_brightdata', v._brightdata)
        os.environ.setdefault('BRIGHTDATA_API_KEY', 'prueba')
        v._brightdata = lambda *a, **k: [{'error': 'There are no public posts in the profile for the specified period'}]
        self.assertEqual(h._brightdata('fest', D('2026-11-01'), D('2026-11-02'), 9), [])
        for r in ([], [{'error': "Profile isn't available"}]):
            v._brightdata = lambda *a, r=r, **k: r
            with self.assertRaises(RuntimeError):
                h._brightdata('fest', D('2026-11-01'), D('2026-11-02'), 9)

    def test_vacio_se_pregunta_dos_veces_caso_qaff(self):
        self.addCleanup(setattr, v, '_brightdata', v._brightdata)
        os.environ.setdefault('BRIGHTDATA_API_KEY', 'prueba')
        vacio = [{'warning': 'There are no public posts in the profile for the specified period'}]
        fila = {'shortcode': 'G', 'user_posted': 'otra', 'date_posted': '2026-09-22T20:00:00.000Z',
                'discovery_input': {'url': 'https://www.instagram.com/fest/'}}
        for respuestas, posts, veces in (([vacio, [fila]], 1, 2), ([vacio, vacio], 0, 2), ([[fila]], 1, 1), ([[], [fila]], 1, 2)):
            cola, n = list(respuestas), []
            v._brightdata = lambda *a, **k: n.append(1) or cola.pop(0)
            self.assertEqual(len(h._brightdata('fest', D('2026-09-21'), D('2026-09-25'), 9)), posts)
            self.assertEqual(len(n), veces)

    def test_si_falla_la_segunda_pregunta_no_se_pierde_el_lote(self):
        self.addCleanup(setattr, v, '_brightdata', v._brightdata)
        fila = {'shortcode': 'A', 'user_posted': 'a', 'date_posted': '2026-11-20T20:00:00.000Z', 'discovery_input': {'url': 'https://www.instagram.com/a/'}}

        for segunda in (RuntimeError('502'), []):
            cola = [[fila], segunda]

            def bd(*a):
                r = cola.pop(0)
                if isinstance(r, Exception):
                    raise r
                return r
            v._brightdata = bd
            r = v.brightdata_por_cuentas(['a', 'b'], {}, D('2026-11-21T09:00'), 'k')
            n, mal = v.clasificar(r, ['a', 'b'], {})
            self.assertEqual((len(n['a']), list(mal)), (1, ['b']))

    def test_lo_repetido_tambien_cuenta_para_el_tope(self):
        est = {'fest': {'consultado': '2026-11-14T09:00:00', 'ultimo_post': '2026-11-14T10:00:00'}}
        ps = [{**post(str(i), f'2026-11-15T1{i}:00:00', 'otra' if i == 3 else 'fest'), '_cuenta': 'fest'} for i in range(4)]
        ps.append({**post('viejo', '2026-11-01T10:00:00'), '_cuenta': 'fest'})
        n, _ = v.clasificar(ps, ['fest'], est)
        self.assertEqual((len(n['fest']), len(v.CRUDAS['fest'])), (3, 5))
        self.addCleanup(setattr, h, 'rellenar', h.rellenar)
        pedidos = []
        h.rellenar = lambda c, a, b, f: pedidos.append([x for x, _ in f]) or ([], [])
        v.anotar_lectura('fest', n['fest'], 'brightdata', est, D('2026-11-15T17:00'), {})
        self.assertEqual(pedidos, [['brightdata']])         # nunca Apify por su cuenta

    def test_ni_el_post_conocido_volvio_no_se_anota(self):
        est, inf = {'fest': {'consultado': '2026-11-14T09:00:00', 'ultimo_post': '2026-11-14T10:00:00'}}, {}
        v.anotar_lectura('fest', [], 'brightdata', est, D('2026-11-15T17:00'), inf, [])
        self.assertEqual((inf, h.lecturas_de('fest')), ({'SIN_CONFIRMAR': ['fest']}, []))

    def test_en_lote_solo_repite_la_vacia(self):
        self.addCleanup(setattr, v, '_brightdata', v._brightdata)
        pedidas, est = [], {'a': {'consultado': '2026-11-20T09:00:00', 'ultimo_post': '2026-11-10T15:00:00'},
                            'b': {'consultado': '2026-11-20T09:00:00'}, 'c': {'consultado': '2026-11-20T09:00:00'}}
        fila = lambda c: {'shortcode': c.upper(), 'user_posted': c, 'date_posted': '2026-11-20T20:00:00.000Z',
                          'discovery_input': {'url': f'https://www.instagram.com/{c}/'}}

        def bd(clave, ds, extra, entrada, *a):
            pedidas.append([(e['url'].split('/')[-2], e['start_date']) for e in entrada])
            if len(pedidas) == 1:
                return [fila('a'), {'error': 'Profile is private', 'input': {'url': 'https://www.instagram.com/c/'}}]
            return [fila('b')]
        v._brightdata = bd
        r = v.brightdata_por_cuentas(['a', 'b', 'c'], est, D('2026-11-21T09:00'), 'k')
        self.assertEqual(pedidas, [[('a', '11-10-2026'), ('b', '11-20-2026'), ('c', '11-20-2026')], [('b', '11-20-2026')]])
        self.assertEqual({i['shortCode'] for i in r if i.get('shortCode')}, {'A', 'B'})
        self.assertEqual([i['username'] for i in r if i.get('error') == 'http'], ['c'])

    def test_ig_posts_no_paga_lo_leido(self):
        h.anotar('fest', '2026-11-01', '2026-11-15T08:00:00', 'x', [])
        self.addCleanup(setattr, h, 'rellenar', h.rellenar)
        h.rellenar = lambda *a: self.fail('gastó')
        self.assertIn('no se gastó', ig_posts.traer('fest', '2026-11-01', D('2026-11-15T10:00')))


class Vigia(Base):
    def test_cinco_nuevos_pide_el_resto_y_menos_no(self):
        cinco = [post(str(i), f'2026-11-15T1{i+5}:00:00') for i in range(5)]
        viejo = post('viejo', '2026-11-15T14:30:00')
        est = {'fest': {'consultado': '2026-11-15T09:00:00', 'ultimo_post': '2026-11-15T08:00:00'}}
        self.addCleanup(setattr, h, 'rellenar', h.rellenar)
        real, inf, pedidos = h.rellenar, {}, []

        def bd(c, a, b, t):
            pedidos.append(c)
            return cinco + [viejo]
        h.rellenar = lambda c, a, b, f: real(c, a, b, [('bd', bd)])
        self.assertEqual(v.anotar_lectura('fest', cinco[:4], 'brightdata', est, D('2026-11-15T17:00'), inf, F(cinco[:4])), [])
        self.assertEqual((pedidos, inf), ([], {}))
        os.remove(h._consultas())
        mas = v.anotar_lectura('fest', cinco, 'brightdata', est, D('2026-11-15T17:00'), inf, F(cinco))
        self.assertEqual([m['shortCode'] for m in mas], ['viejo'])
        self.assertEqual(self.tramos('2026-11-15T08:00', '2026-11-15T17:00'), [])

    def test_post_de_la_tarde_en_utc_no_queda_despues_de_la_lectura(self):
        # 21:30 UTC son las 16:30 en Colombia; la lectura fue a las 17:00
        r = h.anotar('fest', '2026-11-15T09:00', '2026-11-15T17:00', 'x', ['2026-11-15T21:30:00.000Z'], tope=1)
        self.assertEqual((r['desde'][:16], r['ultimo_post'][:16]), ('2026-11-15T16:30', '2026-11-15T16:30'))

    def test_si_no_se_pudo_completar_sale_como_hueco(self):
        cinco = [post(str(i), f'2026-11-15T1{i+5}:00:00') for i in range(5)]
        est, inf = {'fest': {'consultado': '2026-11-14T09:00:00'}}, {}
        self.addCleanup(setattr, h, 'rellenar', h.rellenar)
        h.rellenar = lambda c, a, b, f: ([], ['bd: 502'])
        v.anotar_lectura('fest', cinco, 'brightdata', est, D('2026-11-15T17:00'), inf, [p['timestamp'] for p in cinco])
        self.assertIn('fest', inf['HUECOS'])
        self.assertTrue(self.tramos('2026-11-14T08:00', '2026-11-15T17:00'))


class Importar(Base):
    def fila(self, sc, fecha, tope=2, ini='09-26-2026'):
        return {'shortcode': sc, 'user_posted': 'fest', 'date_posted': fecha, 'description': 'Los GANADORES de Itagüí',
                'discovery_input': {'url': 'https://www.instagram.com/fest/', 'start_date': ini, 'end_date': '10-12-2026', 'num_of_posts': tope}}

    def test_importa_una_vez_y_anota_el_rango_real(self):
        filas = [self.fila('A', '2026-10-08T00:00:00.000Z'), self.fila('B', '2026-10-09T00:00:00.000Z')]
        self.assertEqual(h.importar([['fest', '', filas], {'error': 'x'}]), {'posts': 2, 'nuevos': 2, 'lecturas': 1})
        self.assertEqual(h.importar(filas), {'posts': 2, 'nuevos': 0, 'lecturas': 0})
        self.assertEqual(self.tramos('2026-09-26', '2026-10-12'), [('2026-09-26T00:00', '2026-10-08T19:00'), ('2026-10-11T19:00', '2026-10-12T00:00')])

    def test_una_fila_suelta_entra_pero_no_prueba_lectura(self):
        self.assertEqual(h.importar(self.fila('A', '2026-10-08T00:00:00.000Z', tope=40)), {'posts': 1, 'nuevos': 1, 'lecturas': 0})
        self.assertEqual(len(self.tramos('2026-09-26', '2026-10-12')), 1)

    def test_buscar_en_pie_y_en_lamina(self):
        h.guardar_post(post('A', '2026-10-08T00:00:00', pie='Palmarés: ganadores'))
        h.guardar_post(post('B', '2026-10-09T00:00:00', 'otra'))
        os.makedirs(os.path.join(self.d.name, '_ocr'))
        with open(os.path.join(self.d.name, '_ocr', 'x.json'), 'w') as f:
            json.dump({'origen': '/x/fuentes/ig/B/02.jpg', 'lineas': ['GANADORA', 'La bola negra']}, f)
        self.assertEqual([(sc, d) for sc, _, d in h.buscar('ganador')], [('A', ['pie']), ('B', ['02'])])
        self.assertEqual([sc for sc, *_ in h.buscar('ganador', 'fest')], ['A'])
        self.assertEqual(h.buscar('bola blanca'), [])


class Guardian(Base):
    def test_huecos_de_los_vigilados(self):
        vig = [{'id': 'f2026', 'cuenta': 'fest', 'inicio': '2026-11-10'}]
        self.assertEqual(len(h.con_huecos(D('2026-11-15T12:00'), vig)), 1)
        h.anotar('fest', '2026-11-03', '2026-11-14T13:00', 'x', [])
        self.assertEqual(h.con_huecos(D('2026-11-15T12:00'), vig), [])

    def test_la_bandeja_no_cree_lo_escrito_si_el_historial_no_lo_tiene(self):
        ahora = D('2026-11-22T10:00')
        leido = ['web=x', 'redes=@fest hasta 2026-11-22, último post 2026-11-20', 'prensa=x']
        c = lambda l=leido, cta='fest': bj._registro_corto('f2026', '2026-11-13', cta, l, ahora)
        self.assertIn('--rellenar fest', c())
        self.assertIsNone(c(cta=None))
        self.assertIsNone(c(['redes=ilegible: @fest responde 404 en las tres fuentes']))
        h.anotar('fest', '2026-11-10', '2026-11-22T09:00', 'x', [])
        self.assertIsNone(c())


if __name__ == '__main__':
    unittest.main()
