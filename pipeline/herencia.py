#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""herencia.py — QUÉ se hereda del catálogo, en un solo lugar (15 oct 2026).

Lo usan los dos caminos que llenan una obra con lo que el catálogo ya sabe:
  · enriquecer.py, al montar un festival con el pipeline;
  · heredar.py, sobre el JSON PUBLICADO de un festival que no tiene pipeline
    (los montados a mano antes de la v2: FICMontañas, Cinemancia 2025…).
Dos copias de estas reglas divergirían (memoria «tabla generada, no dos a
mano»): por eso las dos llaman a `valor()`.

Cada campo se hereda SOLO si el catálogo da UN valor: con dos géneros distintos
o dos títulos en inglés, heredar uno sería elegir por los festivales.
"""
import functools
import json
import os

from lib import norm, tmdb_get, director_coincide

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# campo del enriquecido → campo publicado
CAMPOS = {'genero': 'genre', 'title_en': 'title_en', 'lbSlug': 'lbSlug', 'anio': 'year',
          'synopsis_es': 'synopsis', 'synopsis_en': 'synopsis_en', 'poster': 'poster',
          # DIRECTOR y DURACIÓN (18 oct 2026): FICICA publica cortos sin director
          # que una decisión de identidad unió a la obra de Ficcali, que sí lo tiene
          'director_heredado': 'director', 'duracion_tmdb': 'duration',
          # el PAÍS, del ISO del catálogo al nombre en español (pipeline/paises.json)
          'pais_heredado': 'country',
          # LA FICHA (27 oct 2026): el catálogo sabía el tmdb_id («Caída libre»,
          # Anibia → FICCALI) y no viajaba. Solo con la obra corroborada: ver
          # `ficha_corroborada`
          'tmdb_id': 'tmdb_id'}


@functools.lru_cache(maxsize=None)
def _tabla_iso(ruta):
    """La tabla de países, leída UNA vez por corrida: releerla en cada obra eran
    194.000 lecturas y dos tercios de la prueba más lenta (22 dic 2026)."""
    with open(ruta, encoding='utf-8') as fh:
        return json.load(fh)['iso']


def _pais_es(codigos):
    """['CO', 'AR'] → 'Colombia, Argentina'; un código que la tabla no tiene → None.
    El nombre es el de ficha_obra.NOMBRE donde lo haya (Rumania, Palestina…)."""
    from ficha_obra import HISTORICO, NOMBRE
    iso = _tabla_iso(os.path.join(REPO, 'pipeline', 'paises.json'))
    nombres = [NOMBRE.get(c) or HISTORICO.get(c) or (iso.get(c) or {}).get('es') for c in codigos]
    return ', '.join(nombres) if nombres and all(nombres) else None


def _uno(xs):
    xs = [x for x in dict.fromkeys(xs) if x]
    return xs[0] if len(xs) == 1 else None


_VALOR = {
    'genero': lambda w: _uno(w.get('generos') or []),
    'title_en': lambda w: _uno(a['titulo'] for a in w.get('aliases') or [] if a.get('idioma') == 'en'),
    'lbSlug': lambda w: (w.get('xref') or {}).get('letterboxd'),
    'anio': lambda w: w.get('anio'),
    # LA SINOPSIS (14 oct 2026): «Bertha» salió sin sinopsis en BIFF con la de
    # QAFF publicada; es texto que ya pasó por un montaje
    'synopsis_es': lambda w: (w.get('sinopsis') or {}).get('es'),
    'synopsis_en': lambda w: (w.get('sinopsis') or {}).get('en'),
    'pais_heredado': lambda w: _pais_es(w.get('paises') or []),
    'director_heredado': lambda w: ', '.join(w['directores']) if w.get('directores') else None,
    # una sola duración entre sus versiones; con dos (corte del director…) no se elige
    'duracion_tmdb': lambda w: _uno(v.get('duracion_min') for v in w.get('versiones') or []),
    # EL AFICHE: nunca un fotograma (veredicto del catálogo) ni la imagen de `solo` un festival
    'tmdb_id': lambda w: (w.get('xref') or {}).get('tmdb'),
    'poster': lambda w: (w.get('afiche') or {}).get('archivo')
              if (w.get('afiche') or {}).get('veredicto') != 'fotograma' and not (w.get('afiche') or {}).get('solo') else None,
}


def afiche_ajeno_vale(ruta_web):
    """Un afiche de OTRO festival nuestro ¿es un afiche? (pipeline/afiche_criterio.py):
    ni tarjeta de solo texto ni la tarjeta de sección que ese festival diseñó."""
    from afiche_criterio import veredicto
    from ocr import leer
    r = REPO + ruta_web
    return veredicto(r, ' '.join(leer([r]).get(r, [])), ajena=True) is None


def ficha_corroborada(w, obra):
    """¿La obra `obra` ({director, anio}) es la `w` del catálogo, por algo más
    que el título? Dirección que coincide, o —sin dirección de un lado— año ±1.
    Un homónimo no hereda la ficha de otro."""
    obra = obra or {}
    d, ds = obra.get('director'), w.get('directores') or []
    if d and ds:
        return bool(director_coincide(d, ds))
    try:
        return abs(int(obra.get('anio')) - int(w.get('anio'))) <= 1
    except (TypeError, ValueError):
        return False


def valor(w, campo, fid, titulo, tmdb_id=None, key=None, obra=None):
    """Lo que el catálogo da para `campo` de la obra `w` en el festival `fid`,
    o None si no hay un valor único que valga. No mira lo que la presentación
    ya tiene: eso lo decide cada camino (la fuente manda, lo publicado manda)."""
    # LA SINOPSIS NO SE HEREDA DE SÍ MISMA (14 oct 2026): si el único festival
    # que publicó la obra es este, su sinopsis del catálogo es la propia (Itagüí
    # recibía su nota de invitados y la duplicaba). Letterboxd y afiche propios
    # SÍ vuelven: son lo publicado tal cual
    if campo in ('synopsis_es', 'synopsis_en') and set(w.get('presentaciones') or []) <= {fid}:
        return None
    v = _VALOR[campo](w)
    if not v:
        return None
    # NI SE HEREDA UNA DEFECTUOSA (23 nov 2026): los enlaces de compra de la web de
    # Ficcali llegaron así a Cortos Cali, FICFUSA y AFF
    if campo == 'synopsis_es':
        from sinopsis_unicas import defectos
        if defectos(v):
            return None
    # LA FICHA se hereda solo si la obra se corrobora por dirección o año
    # (`obra`: {director, anio} de la presentación); sin con qué, no
    if campo == 'tmdb_id' and not ficha_corroborada(w, obra):
        return None
    # EL AFICHE AJENO: que no sea el de este festival de vuelta, que exista en
    # disco, y que SEA un afiche (afiche_criterio)
    if campo == 'poster':
        _v = str(v)
        if _v.startswith(f'/assets/{fid}/') or (_v.startswith('/assets/') and (
                not os.path.exists(REPO + _v) or not afiche_ajeno_vale(_v))):
            return None
    if campo == 'title_en':
        # un title_en igual al título no es un título en inglés
        if norm(v) == norm(titulo):
            return None
        # CON FICHA DE TMDB, el inglés lo dice TMDB (Cinemancia 2026 publicó un
        # título viejo en caché): se hereda solo si coincide
        if tmdb_id:
            _en = (tmdb_get(f'/movie/{tmdb_id}', key, language='en-US') or {}).get('title') or ''
            if norm(v) != norm(_en):
                return None
    return v


def poster_source(w, v):
    """La procedencia de un afiche heredado."""
    _ver = (w.get('afiche') or {}).get('veredicto')
    return 'tmdb' if 'image.tmdb.org' in str(v) else 'custom' if _ver == 'oficial-festival' else 'oficial'
