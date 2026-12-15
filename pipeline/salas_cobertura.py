#!/usr/bin/env python3
"""Qué salas vigilar: las sedes ordenadas por cuántos festivales las usan.

Por qué existe (15 dic 2026, Juan): el vigía de salas tenía 4 salas escritas a
mano. La lista sale del ALMACÉN (`catalogo/sedes.json`), no de memoria: una
sala entra por los festivales que la usan, y se mide qué parte de las funciones
publicadas de Colombia cubren las primeras N.

Uso:  python3 pipeline/salas_cobertura.py [--min 2] [--md]
Cuenta `sedes[*].festivales` (festivales que la usaron) y las funciones de
`festivals/*.json` cuyo `venue` coincide con el nombre o un alias de la sede
(se ignora el sufijo « - Ciudad»). Solo sedes dentro de Colombia.
"""
import argparse, glob, json, os, re, collections

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COL = (-4.3, 13.5, -79.1, -66.8)  # lat min, lat max, lng min, lng max


def nombre_plano(s):
    s = re.sub(r'\s+-\s+[^-]+$', '', s.strip())
    return re.sub(r'\s+', ' ', s).lower()


def calcular():
    S = json.load(open(f'{RAIZ}/catalogo/sedes.json', encoding='utf-8'))['sedes']
    al = {}
    for sid, s in S.items():
        for a in [s['nombre']] + s.get('alias', []):
            al[nombre_plano(a)] = sid
    fn = collections.Counter()
    total = 0
    for f in glob.glob(f'{RAIZ}/festivals/*-20*.json'):
        try:
            d = json.load(open(f, encoding='utf-8'))
        except Exception:
            continue
        films = d.get('films') or []
        films = list(films.values()) if isinstance(films, dict) else films
        for x in films:
            v = (x.get('venue') or '').strip() if isinstance(x, dict) else ''
            sid = al.get(nombre_plano(v)) if v else None
            if sid:
                fn[sid] += 1
    filas = []
    for sid, s in S.items():
        la, ln = s.get('lat'), s.get('lng')
        if la is None or not (COL[0] <= la <= COL[1] and COL[2] <= ln <= COL[3]):
            continue
        filas.append((sid, s['nombre'], s.get('ciudad', ''), len(s.get('festivales', [])), fn[sid]))
    filas.sort(key=lambda r: (-r[3], -r[4]))
    total = sum(r[4] for r in filas)
    return filas, total


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--min', type=int, default=2, help='mínimo de festivales para listar')
    ap.add_argument('--md', action='store_true')
    a = ap.parse_args()
    filas, total = calcular()
    acc = 0
    print('| Sala | Ciudad | Festivales | Funciones | Acumulado |' if a.md else 'festivales funciones acum  sala · ciudad')
    if a.md: print('|---|---|---:|---:|---:|')
    for sid, n, c, nf, fu in filas:
        if nf < a.min: continue
        acc += fu
        pct = acc * 100 // max(total, 1)
        print(f'| {n} | {c} | {nf} | {fu} | {pct}% |' if a.md else f'{nf:5d} {fu:7d} {pct:3d}%  {n} · {c}')
    print(f'\n{sum(1 for r in filas if r[3]>=a.min)} salas con ≥{a.min} festivales; {total} funciones casadas en Colombia')
