"""pipeline/bandeja.py: ningún post leído por el vigía queda sin decidir ni aplicar."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'pipeline'))
import bandeja as bj  # noqa: E402

T0 = datetime(2026, 11, 16, 9, 0)
POST = {'shortCode': 'DfzcCpZm2Uq', 'timestamp': '2026-11-16T08:00:00.000Z',
        'childPosts': [{}, {}, {}]}




def leido(d):
    """Las tres fuentes, con las redes leídas hasta el día `d`."""
    return ['web=portada y noticias', f'redes=@m hasta {d:%Y-%m-%d}, último post 2026-11-01', 'prensa=«ganadores m 2026», nada']



class Bandeja(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.ruta = os.path.join(self.dir.name, 'sub', 'bandeja.json')
        self.app({})
        # la ficha tiene sus propias pruebas (test_fichas.py); aquí deja pasar
        self._imp, bj._impedimento = bj._impedimento, lambda sc, decision=None: None

    def tearDown(self):
        bj._impedimento = self._imp
        self.dir.cleanup()

    def app(self, fests):
        """Copia mínima del repo: fests = id → (fin, premios)."""
        fests = {'relleno2099': ('2099-01-02', 0), **fests}
        os.makedirs(os.path.join(self.dir.name, 'src'), exist_ok=True)
        os.makedirs(os.path.join(self.dir.name, 'festivals'), exist_ok=True)
        with open(os.path.join(self.dir.name, 'src', 'config.js'), 'w') as f:
            f.write('const F = {' + ''.join(
                f"\n  '{k}': {{ festivalStartStr:'2020-01-01T00:00:00',festivalEndStr:'{fin}T23:59:00' }}," for k, (fin, _) in fests.items()) + '\n}')
        for k, (_, n) in fests.items():
            with open(os.path.join(self.dir.name, 'festivals', k[:-4] + '-' + k[-4:] + '.json'), 'w') as f:
                json.dump({'palmares': [{}] * n}, f)

    def guardian(self, ahora):
        return bj.main(['--bandeja', self.ruta, '--raiz', self.dir.name, '--guardian', '--hoy', ahora.isoformat()])

    def cli(self, *args, ahora=T0):
        return bj.main(['--bandeja', self.ruta, '--hoy', ahora.isoformat(), *args])

    def test_ingreso_pendiente_e_idempotente(self):
        p = bj.ingresar(self.ruta, 'villadelcine2026', '2026-11-15', POST, T0)
        self.assertEqual((p['estado'], p['laminas'], p['festival']), ('pendiente', 3, 'villadelcine2026'))
        self.cli('--decidir', 'DfzcCpZm2Uq', 'sin_dato', '--evidencia', 'lámina 1: foto de gala', '--por-que', 'no hay premios')
        p = bj.ingresar(self.ruta, 'otro2026', '2026-11-15', POST, T0)
        self.assertEqual(p['estado'], 'sin_dato')          # no vuelve a pendiente
        self.assertEqual(p['festivales'], ['villadelcine2026', 'otro2026'])

    def test_pendiente_frena_despues_de_4h(self):
        bj.ingresar(self.ruta, 'vdc', '2026-11-20', POST, T0)
        self.assertEqual(self.guardian(T0 + timedelta(hours=3)), 0)
        self.assertEqual(self.guardian(T0 + timedelta(hours=5)), 1)

    def test_decidido_sin_aplicar_frena_y_aplicado_libera(self):
        bj.ingresar(self.ruta, 'vdc', '2026-11-20', POST, T0)
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'palmares', '--evidencia', 'lámina 2 dice Mejor corto: X'), 0)
        self.assertEqual(self.guardian(T0 + timedelta(hours=5)), 1)
        self.assertEqual(self.cli('--aplicado', 'DfzcCpZm2Uq', '--pr', '1520'), 0)
        self.assertEqual(self.guardian(T0 + timedelta(hours=5)), 0)

    def test_la_ficha_frena_decidir_y_aplicar(self):
        bj.ingresar(self.ruta, 'x2026', '2026-11-20', POST, T0)
        bj._impedimento = lambda sc, decision=None: '2 lámina(s) sin leer'
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'sin_dato', '--evidencia', 'lámina 1: afiche',
                                  '--por-que', 'promo'), 2)
        self.assertEqual(bj.cargar(self.ruta)['posts']['DfzcCpZm2Uq']['estado'], 'pendiente')
        bj._impedimento = lambda sc, decision=None: None if decision != 'aplicado' else 'dato #3 abierto'
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'programacion', '--evidencia', 'lámina 1: 7 pm'), 0)
        self.assertEqual(self.cli('--aplicado', 'DfzcCpZm2Uq', '--pr', '9'), 2)
        self.assertEqual(bj.cargar(self.ruta)['posts']['DfzcCpZm2Uq']['estado'], 'decidido')

    def test_decision_nueva_que_la_ficha_ya_no_sostiene_frena(self):
        despues = datetime(2026, 12, 4, 9, 0)
        bj.ingresar(self.ruta, 'x2026', '2026-12-20', POST, despues)
        self.cli('--decidir', 'DfzcCpZm2Uq', 'sin_dato', '--evidencia', 'lámina 1: afiche', '--por-que', 'promo',
                 ahora=despues)
        self.assertEqual(self.guardian(despues), 0)
        bj._impedimento = lambda sc, decision=None: '1 dato(s) abiertos'
        self.assertEqual(self.guardian(despues), 1)

    def test_reglas_de_decision(self):
        bj.ingresar(self.ruta, 'vdc', '2026-11-15', POST, T0)
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'palmares'), 2)                       # sin evidencia
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'sin_dato', '--evidencia', 'x'), 2)   # sin por qué
        self.assertEqual(self.cli('--decidir', 'DfzcCpZm2Uq', 'otra', '--evidencia', 'x'), 2)
        self.assertEqual(self.cli('--aplicado', 'DfzcCpZm2Uq', '--pr', '1'), 2)                     # no decidido
        self.assertEqual(self.cli('--decidir', 'NOEXISTE', 'palmares', '--evidencia', 'x'), 2)

    def test_decision_sin_evidencia_en_archivo_frena(self):
        bj.ingresar(self.ruta, 'vdc', '2026-11-15', POST, T0)
        b = bj.cargar(self.ruta)
        b['posts']['DfzcCpZm2Uq'].update(estado='aplicado', decision='palmares', pr=1)
        bj.guardar(self.ruta, b)
        self.assertEqual(self.guardian(T0), 1)

    def test_cierre_obligatorio_al_salir_de_la_ventana(self):
        bj.ingresar(self.ruta, 'vdc', '2026-11-15', POST, T0)
        self.cli('--decidir', 'DfzcCpZm2Uq', 'sin_dato', '--evidencia', 'lámina 1: afiche', '--por-que', 'promo')
        self.assertEqual(self.guardian(datetime(2026, 11, 15, 23)), 0)   # último día: aún no reclama
        self.assertEqual(self.guardian(datetime(2026, 11, 16, 12)), 1)   # día siguiente al cierre
        self.assertEqual(self.cli('--cierre', 'vdc', 'no_compite'), 2)    # sin evidencia
        self.assertEqual(self.cli('--cierre', 'vdc', 'no_compite', '--evidencia', 'sin jurado en 2025 ni 2026'), 2)   # FICGO
        self.assertEqual(self.guardian(datetime(2026, 12, 1, 12)), 1)
        self.assertEqual(self.cli('--cierre', 'vdc', 'no_compite', '--evidencia', 'las bases no dan premios',
                                  '--convocatoria', 'https://filmfreeway.com/vdc'), 0)
        self.assertEqual(self.guardian(datetime(2026, 12, 1, 12)), 0)

    def test_festival_sin_posts_en_la_bandeja_tambien_exige_cierre(self):
        # 28 dic: Cortos Cali terminó antes de que existiera la bandeja y nadie avisó
        self.app({'cortoscali2026': ('2026-10-30', 0), 'viejo2026': ('2026-09-30', 0),
                  'conpremios2026': ('2026-10-20', 6), 'parcial2026': ('2026-12-05', 1)})
        self.assertEqual(self.guardian(datetime(2026, 11, 15, 12)), 1)
        app = bj.en_app(self.dir.name)
        mal = lambda d, **k: [x.split(':')[1].split()[0] for x in bj.problemas(bj.cargar(self.ruta), d, {}, app, **k)]
        self.assertNotIn('cortoscali2026', mal(datetime(2026, 10, 30, 12)))
        self.assertIn('cortoscali2026', mal(datetime(2026, 10, 31, 12)))        # alarma desde el día 1
        # sin fecha de corte: FICCI y Tribeca se escaparon por terminar antes de octubre
        self.assertEqual(mal(datetime(2026, 11, 15, 12)), ['conpremios2026', 'cortoscali2026', 'viejo2026'])
        self.assertEqual(mal(datetime(2026, 12, 28, 12)), ['conpremios2026', 'cortoscali2026', 'parcial2026', 'viejo2026'])

    def test_cargado_solo_si_la_app_trae_premios(self):
        self.app({'a2026': ('2026-10-01', 0), 'b2026': ('2026-10-01', 3)})
        c = lambda f: self.cli('--raiz', self.dir.name, '--cierre', f, 'palmares_cargado', '--evidencia', 'web oficial')
        self.assertEqual((c('a2026'), c('b2026')), (2, 0))
        self.app({'b2026': ('2026-10-01', 0)})                                  # se perdió en un armado
        self.assertIn('SIN PREMIOS: b2026', bj.problemas(bj.cargar(self.ruta), T0, {}, bj.en_app(self.dir.name))[0])

    def test_la_alarma_suena_cada_dia_y_revisar_la_apaga_solo_hoy(self):
        self.app({'m2026': ('2026-12-05', 0)})
        rev = lambda dia, *l: self.cli('--raiz', self.dir.name, '--revisado', 'm2026', '--leido', *l, ahora=datetime(2026, 12, dia, 9))
        d = lambda dia: leido(datetime(2026, 12, dia))
        self.assertEqual(rev(21, *d(21)[:2]), 2)
        self.assertEqual(rev(21, *d(21)[:2], 'prensa='), 2)
        self.assertEqual(self.guardian(datetime(2026, 12, 6, 12)), 1)
        self.assertEqual(rev(6, *d(6)), 0)
        self.assertEqual(self.guardian(datetime(2026, 12, 6, 23)), 0)
        self.assertEqual(self.guardian(datetime(2026, 12, 7, 0)), 1)
        self.assertEqual(rev(21, *d(20)), 2)                                    # leído hasta ayer: no alcanza
        self.assertEqual(rev(21, *d(21)), 0)
        self.assertEqual(self.guardian(datetime(2026, 12, 21, 12)), 0)
        self.assertEqual(self.guardian(datetime(2026, 12, 22, 12)), 1)
        dice = lambda d, premios=0: bj.problemas(bj.cargar(self.ruta), d, {}, {'m2026': {'fin': '2026-12-05', 'premios': premios}})[0]
        self.assertIn('terminó hace 3 días', dice(datetime(2026, 12, 8)))
        self.assertIn('SIN GANADORES', dice(datetime(2026, 12, 8)))
        self.assertIn('COMPLETO', dice(datetime(2026, 12, 8), 2))               # Villa del Cine: 1 de 6
        self.assertIn('--revisado', dice(datetime(2027, 1, 19)))
        self.assertNotIn('--revisado', dice(datetime(2027, 1, 20)))             # día 46: solo cerrar

    def test_la_fecha_de_la_app_manda_sobre_la_de_la_bandeja(self):
        b = {'posts': {}, 'festivales': {'m': {'fin': '2026-11-01'}, 'n': {'fin': '2027-01-20'}}}
        app = {'m': {'fin': '2026-11-14', 'premios': 0}, 'n': {'fin': '2026-11-05', 'premios': 0}}
        mal = bj.problemas(b, datetime(2026, 11, 10), {}, app)
        self.assertEqual([x.split()[2] for x in mal], ['n'])

    def test_ultima_revision_30_dias_despues_del_cierre(self):
        def b(fin, rev=None, motivo='sin_palmares_publicado'):
            f = {'fin': fin, 'cierre': {'motivo': motivo, 'evidencia': 'todo leído', 'fecha': '2026-12-28T10:00:00', 'leido': dict.fromkeys(bj.LEER, 'x')}}
            return {'posts': {}, 'festivales': {'m': {**f, **({'revision': {'fecha': rev}} if rev else {})}}}
        mal = lambda b, *d: bj.problemas(b, datetime(*d), {})
        self.assertEqual(mal(b('2026-11-22'), 2027, 1, 26), [])
        self.assertIn('ÚLTIMA REVISIÓN', mal(b('2026-11-22'), 2027, 1, 27)[0])
        self.assertEqual(len(mal(b('2026-11-22', '2026-12-28T09:00:00'), 2027, 1, 27)), 1)    # la del cierre no vale
        self.assertEqual(mal(b('2026-11-22', '2027-01-27T09:00:00'), 2027, 3, 1), [])         # una sola
        self.assertEqual(mal(b('2026-05-17'), 2027, 1, 27), [])                               # cerrado meses después
        self.assertEqual(mal(b('2026-11-22', motivo='descartado'), 2027, 1, 27), [])

    def test_sin_palmares_exige_las_tres_fuentes(self):
        d = datetime(2027, 2, 1, 9)
        for l in (None, leido(d)[:2], leido(d) + ['radio=x']):
            with self.assertRaisesRegex(ValueError, 'tres fuentes'):
                bj.cierre(self._f(), 'm', 'sin_palmares_publicado', 'todo leído', d, anteriores={}, leido=l)
        b = self._f()
        bj.cierre(b, 'm', 'sin_palmares_publicado', 'todo leído', d, anteriores={}, leido=leido(d))
        self.assertEqual(bj.problemas(b, d, {}), [])
        del b['festivales']['m']['cierre']['leido']
        self.assertIn('SIN LEER TODO', bj.problemas(b, d, {})[0])

    def test_las_redes_se_leen_hasta_el_dia_del_cierre(self):
        # Festicinerio: cerrado el 22 nov con Instagram leído hasta el 16; publicó el 23
        d = datetime(2027, 2, 1, 9)
        def c(redes, b=None):
            return bj.cierre(b or self._f(), 'm', 'sin_palmares_publicado', 'todo leído', d, anteriores={},
                             leido=['web=portada', 'redes=' + redes, 'prensa=nada'])
        for malo, por in (('IG hasta hoy', 'exige'),
                          ('@m hasta 2027-02-01', 'exige'),
                          ('@m hasta 2027-01-26, último post 2027-01-20', 'se leyeron hasta'),
                          ('@m hasta 2027-02-01, último post 2027-01-30; @m2 hasta 2027-01-02, último post 2027-01-01', 'se leyeron hasta'),
                          ('@m hasta 2027-02-01, último post 2027-01-30; @m2 hasta 2027-02-01', 'exige'),
                          ('@m hasta 2027-02-01, último post 2027-02-03', 'posterior'),
                          ('@m hasta 2027-02-31, último post 2027-01-01', 'no existe'),
                          ('ilegible: no', 'exige')):
            with self.assertRaisesRegex(ValueError, por, msg=malo):
                c(malo)
        c('ilegible: @m responde 404 y Facebook pide sesión')
        b = self._f()
        c('@m hasta 2027-02-01, último post 2027-01-30', b)
        self.assertEqual(bj.problemas(b, d, {}), [])
        b['festivales']['m']['cierre']['leido']['redes'] = 'IG'                 # registro editado a mano
        self.assertIn('LECTURA CORTA', bj.problemas(b, d, {})[0])
        b['festivales']['m']['cierre']['fecha'] = '2026-12-28T10:00:00'         # anterior a la regla
        self.assertEqual(bj.problemas(b, datetime(2027, 1, 5), {}), [])

    def test_cierre_sin_posts_revisa_la_ventana(self):
        fid = next(iter(bj.ediciones()))
        self.app({fid: ('2026-11-10', 0)})
        a = ('--raiz', self.dir.name, '--cierre', fid, 'sin_palmares_publicado', '--evidencia', 'todo leído', '--leido')
        self.assertEqual(self.cli(*a, *leido(T0)), 2)                                      # T0: día 6
        self.assertEqual(self.cli(*a, *leido(datetime(2027, 3, 1)), ahora=datetime(2027, 3, 1)), 0)

    def test_se_mira_sin_estar_en_la_bandeja(self):
        # Guatapé: terminó el 25 oct y publicó ganadores el 3 nov (día 9)
        vacia = {'posts': {}, 'festivales': {}}
        for dia, si in (((2026, 11, 3), True), ((2026, 12, 9), True), ((2026, 12, 10), False)):
            self.assertEqual(bj.se_mira('guatape2026', '2026-10-25', datetime(*dia).date(), vacia, {}), si, dia)

    def test_config_ilegible_no_pasa_por_verde(self):
        with open(os.path.join(self.dir.name, 'src', 'config.js'), 'w') as f:
            f.write('')
        self.assertEqual(self.guardian(T0), 2)

    def test_no_compite_exige_la_convocatoria(self):
        def c(conv, ev='leído'):
            return self.cli('--cierre', 'f', 'no_compite', '--evidencia', ev, '--convocatoria', conv)
        for malo in ('', 'no hay', 'https://www.instagram.com/p/x/', 'https://m.facebook.com/x', 'ninguna'):
            self.assertEqual(c(malo), 2, malo)
        self.assertEqual(c('ninguna', 'busqué en la web y FilmFreeway'), 2)
        self.assertEqual(c('ninguna', 'busqué en la web, FilmFreeway y Festhome: es una muestra'), 0)

    def _f(self):
        return {'posts': {}, 'festivales': {'m': {'fin': '2026-12-05'}}}

    def test_sin_palmares_espera_lo_que_tardo_la_edicion_anterior(self):
        ant = {'m': {'cierre': '2025-12-05', 'ganadores': '2025-12-23', 'fuente': 'x'}}
        cerrar = lambda d, a: bj.cierre(self._f(), 'm', 'sin_palmares_publicado', 'todo leído', datetime(2026, 12, d, 9), anteriores=a, leido=leido(datetime(2026, 12, d)))
        with self.assertRaisesRegex(ValueError, 'edición anterior'):
            cerrar(31, {})
        with self.assertRaisesRegex(ValueError, '2026-12-30'):
            cerrar(14, ant)
        self.assertEqual(cerrar(31, ant)['cierre']['motivo'], 'sin_palmares_publicado')
        self.assertIn('hasta el 2026-12-30', bj.problemas(self._f(), datetime(2026, 12, 7, 9), ant)[0])

    def test_sin_publicar_en_45_dias_se_cierra_sin_edicion_anterior(self):
        c = lambda d: bj.cierre(self._f(), 'm', 'sin_palmares_publicado', 'web y redes leídas', d, anteriores={}, leido=leido(d))
        with self.assertRaisesRegex(ValueError, 'edición anterior'):
            c(datetime(2027, 1, 19, 9))                                        # día 45
        self.assertEqual(c(datetime(2027, 1, 20, 9))['cierre']['motivo'], 'sin_palmares_publicado')

    def test_una_salvedad_no_cierra(self):
        for ev in ('un palmarés tardío no está descartado', 'Ojo: en 2025 tardaron 18 días', 'no se descarta', 'falta confirmar la gala', 'podrían publicarlo'):
            for motivo in ('sin_palmares_publicado', 'palmares_cargado'):
                with self.assertRaisesRegex(ValueError, 'salvedad', msg=ev):
                    bj.cierre(self._f(), 'm', motivo, ev, datetime(2026, 12, 31, 9), anteriores={'m': {}})
        b = self._f()
        b['festivales']['m']['cierre'] = {'motivo': 'sin_palmares_publicado', 'evidencia': 'no está descartado'}
        self.assertIn('CON SALVEDAD', bj.problemas(b, datetime(2026, 12, 31, 9), {})[0])

    def test_reabrir_un_cierre_equivocado(self):
        b = self._f()
        with self.assertRaises(ValueError):
            bj.reabrir(b, 'm', '2027-01-10', 'x', datetime(2026, 12, 24, 9))      # no había cierre
        bj.cierre(b, 'm', 'no_compite', 'bases', datetime(2026, 12, 13, 9), 'https://x.co/bases')
        for hasta, ev in ((None, 'x'), ('2026-12-01', 'x'), ('2027-01-10', '')):
            with self.assertRaises(ValueError):
                bj.reabrir(b, 'm', hasta, ev, datetime(2026, 12, 24, 9))
        f = bj.reabrir(b, 'm', '2027-01-10', 'la convocatoria sí da premios', datetime(2026, 12, 24, 9))
        self.assertEqual(f['cierres_anulados'][0]['motivo'], 'no_compite')
        self.assertTrue(bj.se_mira('m', '2026-12-05', datetime(2027, 1, 10).date(), b, {}))
        self.assertEqual(len(bj.problemas(b, datetime(2026, 12, 25, 9), {})), 1)    # reabierto vuelve a la alarma

    def test_las_ediciones_anteriores_estan_bien_escritas(self):
        for fid, a in bj.ediciones().items():
            self.assertTrue(a['fuente'].strip(), fid)
            self.assertIn('ganadores', a, fid)
            if a['ganadores']:
                self.assertGreaterEqual(a['ganadores'], a['cierre'], fid)

    def test_cierre_descartado_exige_el_radar(self):
        self.assertEqual(self.cli('--cierre', 'tf', 'descartado', '--evidencia', 'Juan lo descartó'), 2)
        self.assertEqual(self.cli('--cierre', 'tf', 'descartado', '--evidencia', 'Juan, 8 dic 2026, radar #1584'), 0)
        self.assertEqual(self.guardian(datetime(2026, 11, 24, 12)), 0)


if __name__ == '__main__':
    unittest.main()
