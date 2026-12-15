#!/usr/bin/env python3
"""Qué salas vigilar: las sedes ordenadas por cuántos festivales las usan.

Por qué existe (15 dic 2026, Juan): el vigía de salas tenía 4 salas escritas a
mano. La lista sale del ALMACÉN (`catalogo/sedes.json`), no de memoria.

Uso:  python3 pipeline/salas_cobertura.py [--min 2] [--md]

- Un festival cuenta UNA vez aunque tenga dos ediciones (cinemancia 2025 y 2026).
- El `venue` de una función se busca solo entre las sedes que el almacén le
  atribuye a ESE festival: «Alianza Francesa» es un lugar distinto en cada ciudad.
- Lo que no se pudo casar, o casa con dos sedes, se cuenta y se imprime.
- Solo sedes dentro de Colombia.
«Vigilada» = está en `salas` de ig-vigia-cuentas.json (por web o por Instagram).
"""
import argparse
import collections
import glob
import json
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COL = (-4.3, 13.5, -79.1, -66.8)  # lat min, lat max, lng min, lng max


def limpio(s):
    return re.sub(r'\s+', ' ', s or '').strip().lower()


def sin_ciudad(s):
    """«Alianza Francesa - Bogotá» → «alianza francesa»."""
    return re.sub(r'\s+[-–]\s+[^-–]+$', '', limpio(s))


def festival_base(fid):
    """cinemancia-2025 y cinemancia-2026 son el mismo festival."""
    return re.sub(r'-\d+$', '', fid)


def en_colombia(s):
    la, ln = s.get('lat'), s.get('lng')
    return la is not None and COL[0] <= la <= COL[1] and COL[2] <= ln <= COL[3]


def sede_de(venue, fid, sedes):
    """Ids de las sedes de `fid` que se llaman así: primero el nombre exacto,
    después sin la ciudad. Más de una = ambiguo; ninguna = no casa."""
    suyas = [(sid, [s['nombre']] + s.get('alias', [])) for sid, s in sedes.items() if fid in s.get('festivales', [])]
    v, vs = limpio(venue), sin_ciudad(venue)
    for casa in (lambda n: limpio(n) == v, lambda n: limpio(n) == vs, lambda n: sin_ciudad(n) == vs):
        hits = [sid for sid, ns in suyas if any(casa(n) for n in ns)]
        if hits:
            return hits
    return []


def funciones(d):
    """Los `venue` de cada función publicada, una entrada por función."""
    films = d.get('films') or []
    for x in (films.values() if isinstance(films, dict) else films):
        if x.get('is_cancelled'):
            continue
        for f in (x.get('screenings') or [x]):
            v = f.get('venue') or x.get('venue')
            if v:
                yield v


def calcular(sedes, festivales):
    """(filas, sin_casar). filas: (sid, nombre, ciudad, [festivales], funciones)."""
    fn, sin = collections.Counter(), collections.Counter()
    for fid, d in festivales.items():
        memo = {}
        for v in funciones(d):
            hits = memo.setdefault(v, sede_de(v, fid, sedes))
            if len(hits) == 1:
                fn[hits[0]] += 1
            else:
                sin[(fid, v, 'ambigua' if hits else 'no está')] += 1
    filas = [(sid, s['nombre'], s.get('ciudad', ''), sorted({festival_base(f) for f in s.get('festivales', [])}), fn[sid])
             for sid, s in sedes.items() if en_colombia(s)]
    filas.sort(key=lambda r: (-len(r[3]), -r[4], r[1]))
    return filas, sin


def cargar():
    sedes = json.load(open(f'{RAIZ}/catalogo/sedes.json', encoding='utf-8'))['sedes']
    ids = {f for s in sedes.values() for f in s.get('festivales', [])}
    fests = {}
    for p in sorted(glob.glob(f'{RAIZ}/festivals/*.json')):
        fid = os.path.basename(p)[:-5]
        if fid in ids:
            fests[fid] = json.load(open(p, encoding='utf-8'))
    cu = json.load(open(f'{RAIZ}/pipeline/ig-vigia-cuentas.json', encoding='utf-8'))
    return sedes, fests, ids - set(fests), {s['sede'] for s in cu.get('salas', []) if s.get('sede')}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--min', type=int, default=2, help='mínimo de festivales para listar')
    ap.add_argument('--md', action='store_true')
    a = ap.parse_args()
    sedes, fests, faltan, vigiladas = cargar()
    filas, sin = calcular(sedes, fests)
    total = sum(r[4] for r in filas)
    print('| Sala | Ciudad | Festivales | Funciones | Vigilada |\n|---|---|---:|---:|---|' if a.md
          else 'festivales funciones vigilada  sala · ciudad')
    for sid, n, c, fe, fu in filas:
        if len(fe) < a.min:
            continue
        vg = 'sí' if sid in vigiladas else ''
        print(f'| {n} | {c} | {len(fe)} | {fu} | {vg} |' if a.md else f'{len(fe):10d} {fu:9d} {vg:8s}  {n} · {c} [{sid}]')
    lista = [r for r in filas if len(r[3]) >= a.min]
    def pct(rs):
        return f'{sum(r[4] for r in rs)} de {total} ({100 * sum(r[4] for r in rs) / max(total, 1):.0f}%)'
    print(f'\n{len(filas)} sedes en Colombia, {len(fests)} festivales leídos. {len(lista)} sedes con ≥{a.min} festivales: {pct(lista)} funciones.')
    print(f'Vigiladas: {pct([r for r in filas if r[0] in vigiladas])} funciones.')
    print(f'Sin casar con una sola sede: {sum(sin.values())} funciones.')
    for (fid, v, por), k in sin.most_common():
        print(f'  {k:4d}  {fid}: {v} ({por})')
    if faltan:
        print('En el almacén pero sin festivals/<id>.json:', ', '.join(sorted(faltan)))


if __name__ == '__main__':
    main()
