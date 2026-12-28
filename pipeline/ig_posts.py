#!/usr/bin/env python3
"""Posts de Instagram de una cuenta, desde la memoria: se paga solo
por lo que falta.

Por qué existe: el vigía (ig_vigia.py) guarda cada post que lee en
fuentes/ig-vigia/<shortCode>.json y nunca pide dos veces lo mismo. Pero los
agentes de onboarding llamaban a Apify por su cuenta y volvían a bajar posts
ya guardados: del 21 al 25 oct 2026 eso fue más de la mitad del gasto (US$3
de los US$5 del mes). Toda lectura de IG de un festival pasa por aquí.

Uso:
  python3 pipeline/ig_posts.py <cuenta> [--desde 2026-10-01] [--traer]
    sin --traer: solo la memoria (gratis).
    con --traer: mira en el historial (historial.py) qué rango de la cuenta ya
                 está leído y pide SOLO los huecos desde --desde (sin él, los
                 últimos 3 días). Bright Data primero; Apify si aquel falla.
Imprime JSON: [{shortCode, fecha, url, laminas, texto, archivo}] del más viejo
al más nuevo. Incluye los posts colaborativos (cuenta como coautora).
"""
import argparse
import glob
import json
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import historial  # noqa: E402
import ig_vigia as v  # noqa: E402

FRESCO_H = 6


def de_la_cuenta(it, cuenta):
    if it.get('ownerUsername') == cuenta:
        return True
    return cuenta in {x.get('username') for x in it.get('coauthorProducers') or []}


def en_memoria(cuenta, desde=None):
    out = []
    for p in glob.glob(os.path.join(v.SALIDA, '*.json')):
        if os.path.basename(p).startswith('fb-'):
            continue
        try:
            it = json.load(open(p))
        except (OSError, ValueError):
            continue
        if not de_la_cuenta(it, cuenta):
            continue
        ts = (it.get('timestamp') or '').replace('Z', '').split('.')[0]
        if desde and ts < desde:
            continue
        out.append({'shortCode': it.get('shortCode'), 'fecha': ts,
                    'url': f"https://www.instagram.com/p/{it.get('shortCode')}/",
                    'laminas': len(it.get('childPosts') or it.get('images') or []) or 1,
                    'texto': (it.get('caption') or '')[:300], 'archivo': p})
    return sorted(out, key=lambda x: x['fecha'])


def traer(cuenta, desde, ahora):
    """Lee solo los HUECOS del historial. No toca el estado del vigía: así el
    vigía los sigue viendo como nuevos y entran a la bandeja."""
    d = datetime.fromisoformat(desde) if desde else ahora - timedelta(days=v.PRIMERA_VEZ_D)
    if not historial.huecos(cuenta, d, ahora - timedelta(hours=FRESCO_H)):
        return 'ya estaba leído: no se gastó nada'
    nuevos, errores = historial.rellenar(cuenta, d, ahora)
    return f'{len(nuevos)} nuevos desde {d:%Y-%m-%d}' + (f' · NO PUDE LEER {errores}' if errores else '')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cuenta')
    ap.add_argument('--desde')
    ap.add_argument('--traer', action='store_true')
    a = ap.parse_args()
    cuenta = a.cuenta.lstrip('@')
    if a.traer:
        print('# traer:', traer(cuenta, a.desde, datetime.now()), file=sys.stderr)
    print(json.dumps(en_memoria(cuenta, a.desde), ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
