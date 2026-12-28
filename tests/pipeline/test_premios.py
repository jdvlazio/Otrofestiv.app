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
        self.assertEqual(mal({'f': {**reg, 'anunciadas': [], 'lecturas': {'ojos': 'r', 'huella': p.huella(reg)}}}, fines={'f': '2027-02-01'}), [])

    def test_mal_escrito_se_dice_y_no_revienta(self):
        for reg in ([], {'_provenance': 'x'}, {'palmares': [{'categoria': 'x'}]}, {'anunciadas': [{'categoria': 'x', 'fuente': [U]}]}):
            self.assertEqual(len(p.problemas({'f': reg}, {'f': []}, frozenset(), frozenset())), 1)
        self.assertIn('ningún festival', mal({'mal-escrito': {'palmares': [premio(fuente=U)]}}, {})[0])

    def test_repetido(self):
        self.assertEqual(mal({'f': {'palmares': [premio('東京', fuente=U), premio('Москва', fuente=U)]}}), [])
        self.assertIn('repetido', mal({'f': {'palmares': [premio(fuente=U), premio(fuente=U)]}})[0])
        self.assertEqual(mal({'f': {'palmares': [premio(fuente=U), premio(c='Mejor guion', fuente=U)]}}), [])


    def test_url_sin_la_puntuacion_de_la_frase(self):
        self.assertEqual(p.fuente_de(premio(), {'_provenance': {'fuente': f'(ver {U}), y la gala'}}), [U])
        self.assertEqual(p.fuente_de(premio(fuente='https://x.co/Premios_(2026)'), {}), ['https://x.co/Premios_(2026)'])
        self.assertEqual(len(p.textos_de('https://www.instagram.com/reels/ABC/', posts('hola'))), 1)


def posts(pie='', **laminas):
    return {'ABC': {'pie': pie, 'textos': laminas}}


LISTA = 'Mejor corto: Luz de agua. Mejor guion: El Huaquero. Mejor documental: Tierra roja.'
REG = {'palmares': [premio('Luz de agua', 'Mejor corto', fuente=U), premio('El Huaquero', 'Mejor guion', fuente=U),
                    premio('Tierra roja', 'Mejor documental', fuente=U)]}
OJOS = {'lector': 'revisor', 'premios': [{'categoria': x['categoria'], 'titulo': x['titulo'], 'nivel': 'ganadora'} for x in REG['palmares']]}


class TripleLectura(unittest.TestCase):
    def c(self, reg=REG, ojos=OJOS, a_ojo=(), post=None, **k):
        return p.cotejar(reg, ojos, dict(a_ojo), post or posts(LISTA), '2027-01-05', **k)

    def test_coinciden(self):
        l, mal = self.c()
        self.assertEqual((mal, l['maquina'], l['a_ojo'], l['ojos']), ([], 3, [], 'revisor'))
        self.assertIsNone(p.sin_triple({**REG, 'lecturas': l}))
        invertida = posts('Luz de agua, mejor corto. El Huaquero, mejor guion. Tierra roja, mejor documental')
        self.assertEqual(self.c(post=invertida)[1], [])                 # la categoría va después de la obra
        laminas = posts('Ganadores', a='MEJOR CORTO / Luz de aqua', b='MEJOR GUION / EI Huaquero', c='Mejor documental Tierra roja')
        self.assertEqual(self.c(post=laminas)[1], [])                   # tropiezos de OCR

    def test_categoria_cambiada_la_ven_la_maquina_y_los_ojos(self):
        mala = {'palmares': [{**REG['palmares'][0], 'categoria': 'Mejor guion'}, {**REG['palmares'][1], 'categoria': 'Mejor corto'}, REG['palmares'][2]]}
        self.assertEqual(len([m for m in self.c(mala)[1] if 'la otra lectura dice' in m]), 2)
        # con la mitad cambiada los dos lados empatan: la máquina caza una, y una basta para frenar
        self.assertTrue(any('no junto a' in (p.maquina(x, mala, posts(LISTA)) or '') for x in mala['palmares']))

    def test_la_categoria_tiene_que_ser_la_vecina(self):
        def una(i, cat):
            reg = {'palmares': [dict(x) for x in REG['palmares']]}
            reg['palmares'][i]['categoria'] = cat
            return p.maquina(reg['palmares'][i], reg, posts(LISTA)) or ''
        self.assertIn('no junto a', una(2, 'Mejor corto'))      # está en el texto, con otra categoría en medio
        self.assertIn('no junto a', una(0, 'Mejor guion'))      # vecina, pero del lado que este texto no usa

    def dos(self, a, b, texto=LISTA):
        """Intercambia lo que tienen de distinto dos premios; los ojos leyeron bien."""
        bien = {'palmares': [premio('Luz de agua', fuente=U, **a), premio('El Huaquero', fuente=U, **b)]}
        cambiado = {'palmares': [premio('Luz de agua', fuente=U, **b), premio('El Huaquero', fuente=U, **a)]}
        ojos = {'lector': 'r', 'premios': bien['palmares']}
        self.assertEqual(p.ojos_contra(bien, ojos), [])
        return p.ojos_contra(cambiado, ojos)

    def test_premio_y_nivel_tambien_se_comparan(self):
        # el revisor, 28 dic: Mejor Película ↔ Mejor Dirección pasaba las tres lecturas
        self.assertEqual(len(self.dos({'c': 'Competencia Central', 'premio': 'Mejor Película'}, {'c': 'Competencia Central', 'premio': 'Mejor Dirección'})), 2)
        self.assertTrue(self.dos({'c': 'Competencia Central', 'nivel': 'ganadora'}, {'c': 'Competencia Central', 'nivel': 'mencion'}))
        self.assertTrue(self.dos({'c': 'Mejor cortometraje de ficción nacional'}, {'c': 'Mejor cortometraje de ficción internacional'}))
        self.assertIn('nivel', self.c(ojos={'lector': 'r', 'premios': [{'categoria': 'x', 'titulo': 'y'}]})[1][0])

    def test_la_maquina_busca_el_nombre_del_premio(self):
        t = posts('COMPETENCIA CENTRAL. Mejor Película: Luz de agua. Mejor Dirección: El Huaquero')
        f = lambda a, b: [p.maquina(x, {'palmares': l}, t) for l in [[premio('Luz de agua', 'Competencia Central', premio=a, fuente=U),
                          premio('El Huaquero', 'Competencia Central', premio=b, fuente=U)]] for x in l]
        self.assertEqual(f('Mejor Película', 'Mejor Dirección'), [None, None])
        self.assertTrue(any(f('Mejor Dirección', 'Mejor Película')))
        t2 = posts('Mejor corto nacional: Luz de agua. Mejor corto internacional: El Huaquero')
        g = lambda a, b: [p.maquina(x, {'palmares': l}, t2) for l in [[premio('Luz de agua', a, fuente=U), premio('El Huaquero', b, fuente=U)]] for x in l]
        self.assertEqual(g('Mejor corto nacional', 'Mejor corto internacional'), [None, None])
        self.assertTrue(any(g('Mejor corto internacional', 'Mejor corto nacional')))

    def test_el_lector_puede_escribir_la_seccion_y_el_premio_a_su_manera(self):
        reg = {'palmares': [premio('Luz de agua', 'Competencia Oficial Internacional', premio='Mejor Largometraje'),
                            premio('El Huaquero', 'Competencia Oficial Nacional', premio='Mejor Largometraje')]}
        lee = lambda *c: p.ojos_contra(reg, {'lector': 'r', 'premios': [{'categoria': x, 'premio': None, 'nivel': 'ganadora', 'titulo': t} for x, t in zip(c, ('Luz de agua', 'El Huaquero'))]})
        self.assertEqual(lee('Mejor largometraje internacional', 'Mejor largometraje nacional'), [])
        self.assertEqual(len([m for m in lee('Mejor largometraje', 'Mejor largometraje') if m.startswith('«')]), 2)
        self.assertIn('también puede ser', lee('Competencia Oficial Mejor largometraje', 'Competencia Oficial Nacional Mejor largometraje')[0])

    def test_otro_premio_no_se_da_por_el_mismo(self):
        reg = {'palmares': [premio('Luz de agua', 'Mejor guion')]}
        self.assertIn('dice ganadora en «Mejor vestuario»', p.ojos_contra(reg, {'lector': 'r', 'premios': [premio('Luz de agua', 'Mejor vestuario')]})[0])

    def test_un_rotulo_mas_completo_en_el_mismo_sitio_es_otro_premio(self):
        reg = {'palmares': [premio('Luz de agua', 'Mejor corto', fuente=U), premio('El Huaquero', 'Mejor corto', fuente=U), premio('Otra cosa', 'Mejor corto animado', fuente=U)]}
        t = posts('Mejor corto: Luz de agua. Mejor corto animado: El Huaquero')
        self.assertIsNone(p.maquina(reg['palmares'][0], reg, t))
        self.assertIn('no junto a', p.maquina(reg['palmares'][1], reg, t) or '')

    def test_la_fuente_la_nombra_en_otro_idioma(self):
        reg = {'palmares': [premio('Tres Hombres Negros', 'Mejor documental', fuente=U)]}
        o, t = {'lector': 'r', 'premios': [premio('Three Black Men', 'Mejor documental')]}, posts('Mejor documental: Three Black Men')
        self.assertEqual(len(self.c(reg, o, post=t)[1]), 3)
        self.assertEqual(self.c({**reg, '_otros': {'tres hombres negros': ['Three Black Men']}}, o, post=t)[1], [])
        reg = {'palmares': [{**reg['palmares'][0], 'en_fuente': 'Three Black Men'}]}
        self.assertEqual(self.c(reg, o, post=t)[1], [])
        self.assertNotIn('en_fuente', p.para_app(reg['palmares'])[0])

    def test_los_otros_titulos_salen_de_la_app(self):
        self.assertIn('Tierra perdida', p.otros_titulos('aff-2026').get('lost land', []))

    def test_dos_premios_de_la_misma_obra_se_declaran_por_separado(self):
        reg = {'palmares': [premio('Luz de agua', 'Mejor corto', fuente=U), premio('Luz de agua', 'Mejor montaje', fuente=U)]}
        o = {'lector': 'r', 'premios': reg['palmares']}
        t = posts('Ganadores')
        self.assertEqual(len([m for m in self.c(reg, o, [('Luz de agua', 'x')], t)[1] if m.startswith('«')]), 2)
        self.assertEqual(self.c(reg, o, [('Luz de agua|Mejor corto', 'x'), ('Luz de agua|Mejor montaje', 'y')], t)[1], [])

    def test_otros_alfabetos_y_titulos_cortos(self):
        reg = {'palmares': [premio('千と千尋', 'Mejor corto', fuente=U)]}
        self.assertEqual(self.c(reg, {'lector': 7, 'premios': reg['palmares']}, post=posts('Mejor corto: «千と千尋»'))[1], [])
        reg = {'palmares': [premio('LA', 'Mejor corto', fuente=U)]}
        self.assertIn('demasiado corto', p.maquina(reg['palmares'][0], reg, posts('LA película ganadora: mejor corto')))

    def test_la_pagina_se_baja_una_vez(self):
        reg, n = {'palmares': [{**x, 'fuente': 'https://fest.co/g'} for x in REG['palmares']]}, []
        self.assertEqual(self.c(reg, pagina=lambda u: n.append(u) or LISTA)[1], [])
        self.assertEqual(len(n), 1)

    def test_falta_o_sobra_un_premio(self):
        menos = {'palmares': REG['palmares'][:2]}
        self.assertIn('trae «Tierra roja»', self.c(menos)[1][0])        # Villa del Cine: palmarés parcial
        self.assertIn('no lo tiene', self.c(ojos={**OJOS, 'premios': OJOS['premios'][:2]})[1][0])
        self.assertIn('no encuentra la obra', self.c(post=posts(a=LISTA.replace('Tierra roja', 'X')))[1][0])

    def test_lo_que_la_maquina_no_lee_se_declara(self):
        post = posts('Estos son los ganadores')
        self.assertIn('fichar', self.c(post=post)[1][0])
        self.assertEqual(len(self.c(post={'otro': {}})[1]), 3)
        l, mal = self.c(post=post, a_ojo=[(x['titulo'], 'letra manuscrita') for x in REG['palmares']])
        self.assertEqual((mal, l['maquina'], len(l['a_ojo'])), ([], 0, 3))
        self.assertTrue(self.c(post=post, a_ojo=[(x['titulo'], ' ') for x in REG['palmares']])[1])
        self.assertIn('no hacía falta', self.c(a_ojo=[('Luz de agua', 'x')])[1][0])

    def test_lectura_independiente_sin_firma_vacia_o_mal_escrita(self):
        for o in ({'premios': OJOS['premios']}, {'lector': 'x', 'premios': []}, {'lector': 'x', 'premios': [{'titulo': 'a'}]}, []):
            self.assertIn('lectura independiente', self.c(ojos=o)[1][0])

    def test_pagina_web(self):
        reg = {'palmares': [premio('Luz de agua', 'Mejor corto', fuente='https://fest.co/ganadores')]}
        ojos = {'lector': 'r', 'premios': OJOS['premios'][:1]}
        self.assertEqual(self.c(reg, ojos, pagina=lambda u: LISTA)[1], [])
        self.assertIn('no tiene texto', self.c(reg, ojos, pagina=lambda u: None)[1][0])

    def test_guardian_la_exige_y_la_huella_caduca(self):
        f27 = {'f': '2027-01-04'}
        reg = {**REG, 'anunciadas': []}
        self.assertIn('triple lectura', mal({'f': reg}, fines=f27)[0])
        self.assertEqual(mal({'f': reg}, fines={'f': '2026-12-28'}), [])
        reg['lecturas'] = self.c()[0]
        self.assertEqual(mal({'f': reg}, fines=f27), [])
        reg['palmares'] = [{**reg['palmares'][0], 'titulo': 'Luz de aqua'}, *reg['palmares'][1:]]
        self.assertIn('cambió', mal({'f': reg}, fines=f27)[0])
        self.assertIn('cambió', mal({'f': reg}, fines={'f': '2026-12-28'})[0])


if __name__ == '__main__':
    unittest.main()
