#!/usr/bin/env python3
"""FICC Moravia 2026 — las láminas de programación → crudo (formato intermedio).

Fuente única: el carrusel oficial de @ficcmoravia (p/DgWXeAfjEpo, 30 nov 2026),
9 láminas, transcritas a ojo. Sin web ni PDF. Acceso: ninguna fuente anuncia pago
→ regla de Juan, sin aviso de pago es gratis.
Fuera: «Natillada cultural» (jue 3) — la lámina no le da hora ni lugar.
"""
import io, json, os, sys
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, f'{REPO}/pipeline')
from lib import provenance  # noqa: E402

OUT = f'{REPO}/festivals/staging/ficcmoravia-2026-crudo.json'
URL = 'https://www.instagram.com/p/DgWXeAfjEpo/'
URL_HIDRO = 'https://www.instagram.com/p/Dgf54dmjHcj/'
CDCM = 'Centro de Desarrollo Cultural de Moravia'
AUD = 'Auditorio Centro de Desarrollo Cultural de Moravia'
PV = 'Parque de la Virgen'
BERM = 'Parque La Bermejala'
ACT = 'Actividades'

# (dia, hora, fin, lamina, titulo, event_kind|None, seccion, sede, quien)
P = [
 ('02', '14:00', '16:00', 1, 'Concentración y Maquillaje', 'carnaval inaugural', ACT, CDCM, ''),
 ('02', '16:00', '18:00', 1, 'Recorrido de comparsas y procesos comunitarios', 'comparsa', ACT, 'Barrio Moravia', ''),
 ('02', '18:00', '18:30', 1, 'Presentación Barulé', 'canelazo', ACT, PV, ''),
 ('02', '18:30', '19:00', 1, 'Manifiesto y apertura', 'acto protocolario', ACT, PV, ''),
 ('02', '19:00', '20:00', 1, 'Guardianes del territorio', None, 'Proyección inaugural', PV, ''),
 ('02', '20:00', None, 1, 'Cyklotimia (Rap)', 'concierto', ACT, PV, ''),
 ('03', '10:00', '13:00', 2, 'Deriva sonora de escuchas activas', 'recorrido', ACT, 'Barrio Moravia', 'Colectiva Ancestra'),
 ('03', '14:00', '17:00', 2, 'Luces, cámara, Moravia', 'laboratorio', ACT, 'Corserba', 'Colectivo Sotoboche'),
 ('03', '14:00', '17:00', 2, 'Cianotipia y fotobordado', 'laboratorio', ACT, BERM, 'La Rotativa'),
 ('03', '15:00', '18:30', 2, 'Hidrocorpografía tránsitos del agua', 'minga del pensamiento', ACT, PV, 'Colectiva La Matera'),
 ('03', '18:30', None, 2, 'Natillada de la memoria', 'natillada', ACT, PV, ''),
 ('03', '18:00', '19:00', 2, 'Semillas – Programa 1', None, 'Semillas', AUD, ''),
 ('03', '19:00', None, 2, 'El silencio de los palafitos', None, 'Guardianes del territorio', 'I. E. Fe y Alegría Luis Amigó', ''),
 ('04', '14:00', '17:00', 3, 'Luces, cámara, Moravia', 'laboratorio', ACT, 'Corserba', 'Colectivo Sotoboche'),
 ('04', '14:00', '17:00', 3, 'Río y Cauce: taller de fanzine', 'laboratorio', ACT, BERM, 'Alejandra González – Perdición Mental'),
 ('04', '18:00', None, 3, 'La creciente', None, 'Guardianes del territorio', AUD, ''),
 ('04', '19:00', None, 3, 'Semillas – Programa 2', None, 'Semillas', 'El Morro', ''),
 ('05', '14:00', '16:00', 4, 'Borondo fotográfico', 'recorrido', ACT, CDCM, ''),
 ('05', '14:00', '17:00', 4, 'Sancocho radial cuidadoso', 'olla comunitaria', ACT, BERM, 'Ancestra y comunidad FICCMoravia'),
 ('05', '18:00', '19:00', 4, 'Compartir experiencias de cine comunitario', 'minga del pensamiento', ACT, PV, 'La Rotativa, Festival Güejari, Tahuampa'),
 ('05', '19:00', '20:00', 4, 'Luces, cámara Moravia – Procesos de cine comunitario', None, 'Muestra de laboratorio', PV, ''),
 ('05', '20:30', None, 4, 'Sebastián Zaque, Melimela, Ña', 'fiesta de cierre', ACT, PV, ''),
]
NOTAS = {
 ('05', '14:00', 'Borondo fotográfico'): 'Punto de encuentro: Centro de Desarrollo Cultural de Moravia.',
}


def mins(h):
    a, b = h.split(':'); return int(a) * 60 + int(b)


# La app solo nombra los tipos de _kindMapES (src/view/components.js); el rótulo de
# la lámina («LABORATORIO:», «MINGA DEL PENSAMIENTO:») va al tipo conocido más cercano,
# y lo que no tiene par (carnaval, comparsa, olla, fiesta…) queda como «evento».
# Las láminas no nombran dirección. Juan identificó las dos obras (1 dic 2026):
# «La creciente» es la de Jardín (w_R4KARND2806N) y «El silencio de los palafitos»
# la de FICDEH (w_R4HGZYCG45JP). La franja de La creciente (6–8 p.m.) incluye el
# conversatorio: la duración es la de la obra (89 min), no la de la franja.
DIRECTOR = {'La creciente': 'Pablo Andrés Muñoz Castrillón',
            'El silencio de los palafitos': 'Yull Núñez'}
DIRECTOR_FUENTE = 'Juan, 1 dic 2026'

# Obras de cada programa: post oficial p/Dgc4mBTkbzR (2 dic 2026), una lámina por
# programa, títulos y créditos tal cual. «director» = el crédito que da la lámina
# (persona o colectivo). Ojo: esta lámina de Guardianes ya no trae «La creciente»
# ni «El silencio de los palafitos», que siguen con función propia (3 y 4 dic).
URL_OBRAS = 'https://www.instagram.com/p/Dgc4mBTkbzR/'
OBRAS = {
 ('02', 'Guardianes del territorio'): [
  ('Soy territorio', 'Cine del Río – Espora Media'),
  ('El río que siempre se va', 'Kamila Moreno Zabala'),
  ('Yatsi y el espíritu del río', 'Rous Condori y Valeria Salinas'),
  ('Rio Profundo', 'Pasolini en Medellín'),
  ('Cuando el río suena', 'Daniel Araujo – Lab Flotante'),
  ('Caminos de agua y redes de memoria', 'Colectivo Bogá'),
  ('La tinaja', 'Madre Monte')],
 ('03', 'Semillas – Programa 1'): [
  ('La isla de la basura', 'La Lunita Producciones Audiovisuales'),
  ('En el mar', 'Every Think'),
  ('Shinye Jenay', 'Escuela Audiovisual Tabanok'),
  ('El niño y el burro', 'FECISLA'),
  ('Oficios de isleñas', 'FECISLA'),
  ('El monstruo de la basura', 'FECISLA'),
  ('Yatsi y el espíritu del río', 'Rous Condori y Valeria Salinas'),
  ('La guardiana dorada', 'FICCTerra')],
 ('04', 'Semillas – Programa 2'): [
  ('Río de caracoles', 'Máquina Espía'),
  ('Cinco soles más de agua', 'Chaski Comunicación Audiovisual'),
  ('¿Y el agua?', 'Chaski'),
  ('Mayu Willaq (El río habla)', 'Chaski'),
  ('Sueño del río', 'Muyuna fest')],
 ('05', 'Luces, cámara Moravia – Procesos de cine comunitario'): [
  ('La leyenda del Gualabao', 'Ojo al Sancocho'),
  ('Memorias de Belén', 'Muyuna fest'),
  ('Un lindo atardecer', 'Cine que resiste y se encuentra'),
  ('Sueño dignidad', 'Corporación mi comuna – la trébol rosa'),
  ('Memoria Análoga', 'La Rotativa'),
  ('Antes que el río muera', 'Myuna fest'),
  ('Puerto Concordia Gente Berraca', 'festival Güejari'),
  ('Resultado Luces, Cámara, Moravia', 'FICCMoravia – Colectivo Sotoboche'),
  ('Pueblo viejo, guardianes de la montaña', 'Escuela Audiovisual Tabanok')],
}
NOTAS[('04', '19:00', 'Semillas – Programa 2')] = ('Puntos de encuentro a las 6:30 p. m.: Centro de Desarrollo Cultural '
    'de Moravia (Cl 82A #52-25) y Estación del Metro Caribe, salida hacia Moravia.')

KIND_APP = {'laboratorio': 'taller', 'minga del pensamiento': 'encuentro'}


def main():
    fs = []
    for dia, hora, fin, lam, tit, kind, sec, sede, quien in P:
        r = {'dia': f'2026-12-{dia}', 'hora': hora, 'sede': sede, 'acceso': 'Entrada libre',
             '_src': {'url': URL, 'date': '2026-11-30', 'lamina': lam}, 'titulo': tit, 'seccion': sec}
        if (dia, tit) in (('03', 'Hidrocorpografía tránsitos del agua'), ('03', 'Natillada de la memoria')):
            # vigía 3 dic: el post del día (p/Dgf54dmjHcj, lám. 1) la corre a «3:00 A 6:30 P.M.»
            # (la lám. 2 del carrusel decía 4:00–6:00); manda el post más nuevo
            # y la misma lámina pone hora al cierre: «6:30 P.M. NATILLADA DE LA MEMORIA» (el carrusel
            # la nombraba «Natillada cultural», sin hora, al pie del jueves)
            r['_src'] = {'url': URL_HIDRO, 'date': '2026-12-03', 'lamina': 1}
        if kind:
            r.update(tipo='evento', event_kind=KIND_APP.get(kind, 'evento'))
        if fin:
            r['duracion_min'] = mins(fin) - mins(hora)
        nota = NOTAS.get((dia, hora, tit)) or (f'Con {quien}.' if quien else '')
        if nota:
            r['sinopsis'] = nota
        if tit in DIRECTOR:
            r['director'] = DIRECTOR[tit]  # fuente: DIRECTOR_FUENTE
        if (dia, hora, tit) == ('04', '18:00', 'La creciente'):
            r.update(has_qa=True, qa_type='team')  # lámina 3: «Proyección y conversatorio con el director»
        if kind == 'laboratorio':
            r['is_recurring'] = tit == 'Luces, cámara, Moravia'
        if (dia, tit) in OBRAS:
            r['obras'] = [{'titulo': t, 'director': d} for t, d in OBRAS[(dia, tit)]]
            r['_src']['obras'] = URL_OBRAS
        fs.append(r)
    fs.sort(key=lambda f: (f['dia'], f['hora'], f['sede'], f['titulo']))
    io.open(OUT, 'w', encoding='utf-8').write(json.dumps({
        '_provenance': provenance('Instagram @ficcmoravia — carrusel oficial de programación (9 láminas)',
                                  que_aporta='la programación entera: día, hora, lugar y actividad',
                                  url=URL, metodo='transcripción a ojo lámina por lámina'),
        '_acceso': {'estado': 'Entrada libre', 'revisado': '2026-12-01',
                    'fuentes': ['carrusel oficial p/DgWXeAfjEpo', '4 posts de @ficcmoravia (18–30 nov)'],
                    '_por_que': 'Ninguna fuente anuncia boletería; regla de Juan: sin aviso de pago es gratis.'},
        'funciones': fs}, ensure_ascii=False, indent=1) + '\n')
    print(f'✓ {len(fs)} funciones → {os.path.relpath(OUT, REPO)}')


if __name__ == '__main__':
    main()
