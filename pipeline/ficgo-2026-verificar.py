#!/usr/bin/env python3
"""ficgo-2026-verificar.py — lo publicado contra el embed oficial, sin pasar por el crudo.

Lee FUNCS del embed (fuentes/ficgo-2026/programacion-embed.html) y, por cada función,
busca en festivals/ficgo-2026.json el programa de ese día y hora: misma sede, mismas
obras (título y director, por palabras) y mismo número. También al revés: ningún
programa publicado que no esté en el embed (salvo el lanzamiento, que viene de ARTS).
"""
import io, json, os, re, sys, unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcion

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EMB = f'{REPO}/fuentes/ficgo-2026/programacion-embed.html'
PUB = f'{REPO}/festivals/staging/ficgo-2026-build.json'  # lo que se va a publicar: corre antes de publicar.py (10 dic)


def pal(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return {w for w in re.findall(r'[a-z0-9]+', s) if len(w) > 1}


def hhmm(h):
    m = re.match(r'(\d+):(\d+)\s*(am|pm)', h.strip())
    return f"{int(m[1]) % 12 + (12 if m[3] == 'pm' else 0):02d}:{m[2]}"


F = json.loads(re.search(r'const FUNCS = (\[.*?\]);\s*\n', io.open(EMB, encoding='utf-8').read(), re.S)[1])
pub = json.load(io.open(PUB, encoding='utf-8'))['films']
# Las afirmaciones (docs/FUNCION.md) corrigen a propósito lo que dice el embed: se
# compara el embed contra lo publicado SIN ellas, y cada una tiene que estar aplicada.
for a in funcion.cargar('ficgo-2026') or []:
    x = next((x for x in pub if x.get('id') == a['funcion']), None)
    if x is None or x.get(a['casilla']) != a['valor']:
        sys.exit(f"✗ afirmación sin aplicar: {a['funcion']} {a['casilla']}={a['valor']}")
    x[a['casilla']] = a['contra']
fallos, vistos = [], set()
for f in F:
    clave = (f"2026-12-{f['date']:02d}", hhmm(f['hora'].split('–')[0]))
    p = [x for x in pub if (x['day'], x['time']) == clave and pal(f['lugar']) <= pal(x['venue'])]
    if len(p) != 1:
        fallos.append(f'función {f["n"]} {clave}: {len(p)} programas publicados'); continue
    p = p[0]; vistos.add(id(p))
    if not pal(f['lugar']) <= pal(p['venue']):
        fallos.append(f'función {f["n"]}: sede «{f["lugar"]}» ≠ «{p["venue"]}»')
    fl = p.get('film_list') or []
    if len(fl) != len(f['films']):
        fallos.append(f'función {f["n"]}: {len(f["films"])} obras en el embed, {len(fl)} publicadas')
    for o in f['films']:
        hit = [x for x in fl if pal(o['t']) <= pal(x['title']) | pal(x.get('title_original'))]
        if not hit:
            fallos.append(f'función {f["n"]}: «{o["t"]}» no está publicada'); continue
        d1, d2 = pal(o['dir']), pal(hit[0].get('director'))
        if not (d1 <= d2 or (d2 and d2 <= d1)):  # un nombre de menos basta (Erika David)
            fallos.append(f'función {f["n"]}: «{o["t"]}» director «{o["dir"]}» ≠ «{hit[0].get("director")}»')
for x in pub:
    if id(x) not in vistos and x.get('type') != 'event':
        fallos.append(f'publicado sin función en el embed: {x["title"]} {x["day"]} {x["time"]}')
if fallos:
    sys.exit('✗ ' + '\n✗ '.join(fallos))
print(f'✓ las {len(F)} funciones del embed ({sum(len(f["films"]) for f in F)} obras) cuadran con lo publicado: día, hora, sede, títulos y directores')
