#!/usr/bin/env python3
"""ficcmoravia-2026-verificar.py — segunda lectura del crudo de FICC Moravia contra las láminas.

Camino distinto del crudo (transcrito a ojo): la OCR del sistema (pipeline/ocr.py)
lee las láminas 01–08, las agrupa por el día de la semana de su cabecera (MIÉRCOLES = 02 dic) y exige
que la hora de inicio de cada función («6:00 P.M») esté pintada en una lámina de su
día. Sale con error si algo no casa.
"""
import io, json, os, re, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))
from ocr import leer  # noqa: E402

crudo = json.load(io.open(f'{REPO}/festivals/staging/ficcmoravia-2026-crudo.json', encoding='utf-8'))['funciones']
rutas = [f'{REPO}/fuentes/ficcmoravia-2026/lamina-{n:02d}.jpg' for n in range(1, 9)]
# vigía 3 dic: el post del día (p/Dgf54dmjHcj, lám. 1) corre Hidrocorpografía a «3:00 A 6:30 P.M.»
rutas.append(f'{REPO}/fuentes/ficcmoravia-2026/post-Dgf54dmjHcj-01.jpg')
lec = leer(rutas)
# El número del día lo lee mal la OCR («O2#», o nada): se agrupa por el día de la semana.
SEMANA = {'RCOLES': '02', 'UEVES': '03', 'IERNES': '04', 'BADO': '05'}  # raíces: la OCR leyó «STUEVES»
# Cada día ocupa una o dos láminas: el día se lee en la cabecera («03» + «DICIEMBRE»).
por_dia = {}
for r in rutas:
    t = lec.get(r, [])
    cab = t if 'post-' in r else t[:4]   # en la pieza del post el día va a media lámina, no en la cabecera
    sem = next((d for x in cab for k, d in SEMANA.items() if k in x.upper()), None)
    if sem:
        d = sem
        por_dia[d] = por_dia.get(d, '') + re.sub(r'\s+', '', ' '.join(t)).upper()
fallos, ok = [], 0
for f in crudo:
    h, m = map(int, f['hora'].split(':'))
    h12 = f'{(h - 1) % 12 + 1}:{m:02d}'
    dia = f['dia'][-2:]
    txt = por_dia.get(dia, '')
    if h12 in txt:
        ok += 1
    else:
        fallos.append(f'{f["titulo"]}: las láminas del día {dia} no muestran la hora {h12}')
if fallos:
    sys.exit('✗ ' + '\n✗ '.join(fallos))
print(f'✓ {ok} funciones verificadas contra las láminas de su día ({", ".join(sorted(por_dia))})')
