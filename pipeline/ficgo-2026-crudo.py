#!/usr/bin/env python3
"""ficgo-2026-crudo.py — programación oficial de FICGO 2026 → crudo (6 dic 2026).

Fuente: ficgofestival.com/programacion-2026, embed de Wix con los arreglos FUNCS
(8 funciones, 45 obras) y ARTS (lanzamiento del 9 dic). Se leen tal cual del script.
TÍTULOS: el festival no nombra los programas: «A + N Obras» (precedente Under).
SECCIÓN: el rótulo de cada función («Noche de Inauguración», «Función al aire libre»…).
DURACIÓN del programa: la franja que publica el festival (inicio–fin).
ACCESO: «Todas las funciones son con entrada libre» (misma página).
"""
import io, json, os, re, sys, math

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))
from lib import provenance  # noqa: E402

SRC = f'{REPO}/fuentes/ficgo-2026/programacion-embed.html'
OUT = f'{REPO}/festivals/staging/ficgo-2026-crudo.json'
URL = 'https://www.ficgofestival.com/programacion-2026'


def minutos(h):
    m = re.match(r'(\d+):(\d+)\s*(am|pm)', h.strip())
    hh, mm = int(m[1]) % 12, int(m[2])
    return (hh + (12 if m[3] == 'pm' else 0)) * 60 + mm


def dur(s):
    m = re.match(r'(\d+)(?::(\d+))?\s*min', s)
    return int(m[1]) + (1 if m[2] and int(m[2]) >= 30 else 0)


def main():
    s = io.open(SRC, encoding='utf-8').read()
    F = json.loads(re.search(r'const FUNCS = (\[.*?\]);\s*\n', s, re.S)[1])
    assert len(F) == 8 and sum(len(f['films']) for f in F) == 45, 'la fuente cambió'
    src = {'url': URL, 'date': '2026-12-06', 'tipo': 'festival'}
    corr = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        'festivals', 'staging', 'ficgo-2026-correcciones.json')
    dirs = json.load(open(corr, encoding='utf-8')).get('direccion', {})
    out = []
    for f in F:
        ini, fin = [x.strip() for x in f['hora'].split('–')]
        a = minutos(ini)
        obras = []
        for o in f['films']:
            d = {'titulo': o['t'], 'director': o['dir'].replace('; ', ', '),
                 'pais': o['pais'].replace('; ', ', '), 'duracion_min': dur(o['dur'])}
            if o['o'] != o['t']:
                d['titulo_original'] = o['o']
            c = dirs.get(d['titulo'])
            if c:
                if c['lamina'] != d['director']:
                    sys.exit(f"✗ corrección de dirección de {d['titulo']!r}: el programa ya no dice {c['lamina']!r} sino {d['director']!r}")
                d['director'], d['_director_lamina'] = c['director'], c['lamina']
            obras.append(d)
        out.append({'titulo': f"{obras[0]['titulo']} + {len(obras) - 1} Obras",
                    'dia': f"2026-12-{f['date']:02d}", 'hora': f'{a // 60:02d}:{a % 60:02d}',
                    'sede': f['lugar'], 'ciudad': f['mun'], 'seccion': f['evento'],
                    'duracion_min': minutos(fin) - a, 'acceso': 'Entrada libre',
                    'obras': obras, '_src': {**src, 'funcion': f['n']}})
    # ARTS: un solo evento, escrito en JS sin comillas en las claves
    assert len(re.findall(r'evento:"Lanzamiento (?:oficial )?FICGO 2026"', s)) == 1  # la web lo renombró el 10 dic
    out.append({'titulo': 'Lanzamiento FICGO 2026', 'dia': '2026-12-09', 'hora': '09:00',
                'sede': 'Casa de la Cultura Brisas de Diciembre', 'ciudad': 'Tolú',
                'seccion': 'Lanzamiento', 'tipo': 'evento', 'event_kind': 'evento',
                'duracion_min': 180, 'acceso': 'Entrada libre',
                'sinopsis': 'Muestra final de Bullerengue y exposición fotográfica.', '_src': src})
    out.sort(key=lambda x: (x['dia'], x['hora']))
    json.dump({'_provenance': provenance('ficgofestival.com/programacion-2026 (embed, arreglos FUNCS y ARTS)'),
               'funciones': out}, io.open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'{len(out)} funciones → {OUT}')


if __name__ == '__main__':
    main()
