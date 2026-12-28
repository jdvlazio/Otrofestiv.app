"""pipeline/premios.py: el almacén de premios y su guardián."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import premios as p  # noqa: E402

U = 'https://www.instagram.com/p/ABC/'


def premio(t='Obra', c='Mejor corto', **k):
    return {'categoria': c, 'nivel': 'ganadora', 'titulo': t, 'obra': t, **k}


def mal(alm, app=None, **k):
    app = {f: p.para_app(r['palmares']) for f, r in alm.items()} if app is None else app
    return p.problemas(alm, app, **{'deuda': frozenset(), 'sin_almacen': frozenset(), **k})


class Almacen(unittest.TestCase):
    def test_sano_y_la_fuente_no_viaja(self):
        self.assertEqual(mal({'f': {'palmares': [premio(fuente=U)]}}), [])
        self.assertNotIn('fuente', p.para_app([premio(fuente=U)])[0])

    def test_app_y_almacen_distintos(self):
        self.assertIn('republicar', mal({'f': {'palmares': [premio(fuente=U)]}}, {'f': []})[0])
        self.assertIn('no están en el almacén', mal({}, {'f': [premio()]})[0])
        self.assertEqual(mal({}, {'f': [premio()]}, sin_almacen={'f'}), [])
        self.assertIn('sacarlo', mal({'f': {'palmares': [premio(fuente=U)]}}, sin_almacen={'f'})[0])

    def test_fuente(self):
        reg = lambda **k: {'f': {'_provenance': {'fuente': k.pop('prov', None)}, 'palmares': [premio(**k)]}}
        self.assertIn('sin la URL', mal(reg(prov='src/config.js, movido al dato'))[0])
        self.assertEqual(mal(reg(prov=['Instagram: ' + U])), [])
        self.assertIn('sin la URL', mal(reg(prov=U, fuente=None))[0])     # null explícito: se sabe que falta
        self.assertEqual(mal(reg(fuente='Historia de Instagram de @fest, 27 sep 2026')), [])
        self.assertIn('sin la URL', mal(reg(fuente='lo vi en Instagram'))[0])
        self.assertEqual(mal(reg(), deuda={'f'}), [])
        self.assertIn('sacarlo', mal(reg(fuente=U), deuda={'f'})[0])

    def test_lo_anunciado_tiene_que_tener_respuesta(self):
        reg = {'palmares': [premio(fuente=U)], 'anunciadas': [{'categoria': 'MEJOR CORTO', 'fuente': U}, {'categoria': 'Mejor guion', 'fuente': U}]}
        self.assertEqual(p.sin_respuesta(reg), ['Mejor guion'])
        self.assertIn('Mejor guion', mal({'f': reg})[0])
        reg['sin_publicar'] = [{'categoria': 'Mejor guion', 'por_que': ''}]
        self.assertEqual(len(mal({'f': reg})), 1)
        reg['sin_publicar'][0]['por_que'] = 'el jurado la declaró desierta'
        self.assertEqual(mal({'f': reg}), [])
        reg['anunciadas'][0]['fuente'] = ''
        self.assertIn('sin fuente', mal({'f': reg})[0])

    def test_desde_el_corte_hay_que_decir_que_se_anuncio(self):
        reg = {'palmares': [premio(fuente=U)]}
        self.assertIn('anunciadas', mal({'f': reg}, fines={'f': '2027-02-01'})[0])
        self.assertEqual(mal({'f': reg}, fines={'f': '2026-12-08'}), [])
        self.assertEqual(mal({'f': {**reg, 'anunciadas': []}}, fines={'f': '2027-02-01'}), [])

    def test_mal_escrito_se_dice_y_no_revienta(self):
        for reg in ([], {'_provenance': 'x'}, {'palmares': [{'categoria': 'x'}]}, {'anunciadas': [{'categoria': 'x', 'fuente': [U]}]}):
            self.assertEqual(len(p.problemas({'f': reg}, {'f': []}, frozenset(), frozenset())), 1)
        self.assertIn('ningún festival', mal({'mal-escrito': {'palmares': [premio(fuente=U)]}}, {})[0])

    def test_repetido(self):
        self.assertEqual(mal({'f': {'palmares': [premio('東京', fuente=U), premio('Москва', fuente=U)]}}), [])
        self.assertIn('repetido', mal({'f': {'palmares': [premio(fuente=U), premio(fuente=U)]}})[0])
        self.assertEqual(mal({'f': {'palmares': [premio(fuente=U), premio(c='Mejor guion', fuente=U)]}}), [])


if __name__ == '__main__':
    unittest.main()
