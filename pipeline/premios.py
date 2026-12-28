#!/usr/bin/env python3
"""Almacén de premios: qué premió cada festival, de dónde salió y qué falta.

Por qué existe (28 dic 2026). Juan preguntó cómo se manejaban los premios y no
había dónde mirarlo: 10 palmarés decían «src/config.js, movido al dato» como
fuente, dos no tenían almacén, y nada comparaba lo publicado con lo anunciado.

Los premios viven en UN archivo por festival, festivals/staging/<fid>-palmares.json,
y publicar.py los lleva a la app. Ese archivo dice:
  palmares:   [{categoria, nivel, titulo, obra, autoria, fuente}]
              `fuente` = URL donde se leyó ese premio (no viaja a la app); si fue
              una historia: «Historia de Instagram de @cuenta, fecha»
  anunciadas: [{categoria, fuente}]    lo que el festival dijo que iba a premiar;
              obligatorio desde el 29 dic 2026 ([] = se buscó y no lo dijo)
  sin_publicar: [{categoria, por_que}] anunciada que el festival nunca publicó
Aquí no se copia nada: esta es la vista de todos juntos y su guardián.

  premios.py                 cada festival terminado: premios, fuente, qué falta
  premios.py --festival fid  el detalle, premio por premio
  premios.py --obra "título" todos los premios de una obra, en todos los festivales
  premios.py --guardian      almacén = app, todo premio con fuente, nada anunciado
                             sin respuesta (sale 1; lo corre validate.py)
"""
import argparse
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import historial  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUFIJO = '-palmares.json'
URL = re.compile(r'https?://\S+')
HISTORIA = re.compile(r'^Historia de Instagram de @[\w.]+, \d')    # una historia no deja URL
CORTE = '2026-12-29'      # desde aquí el almacén también dice qué categorías se anunciaron
INTERNOS = ('fuente',)    # claves del almacén que no viajan a la app
# Deuda medida el 28 dic 2026: palmarés que entraron sin URL. Solo puede achicarse:
# un festival que ya la tiene completa y sigue aquí también es un error.
SIN_FUENTE = frozenset({'anibia-2026', 'cineautopsia-2026', 'filcmar-2026', 'girardota-2026',
                        'jardin-2026', 'popayan-2026', 'qaff-2026'})
SIN_ALMACEN = frozenset({'ficdeh-2026', 'finca-2026'})


def para_app(palmares):
    """El palmarés como lo lee la app: sin las claves internas del almacén."""
    return [{k: v for k, v in p.items() if k not in INTERNOS} for p in palmares]


def almacen(raiz=REPO):
    out = {}
    for p in sorted(glob.glob(os.path.join(raiz, 'festivals', 'staging', '*' + SUFIJO))):
        with open(p, encoding='utf-8') as f:
            out[os.path.basename(p)[:-len(SUFIJO)]] = json.load(f)
    return out


def en_app(raiz=REPO):
    out = {}
    for p in sorted(glob.glob(os.path.join(raiz, 'festivals', '*.json'))):
        with open(p, encoding='utf-8') as f:
            d = json.load(f)
        if isinstance(d, dict) and d.get('films') is not None:
            out[os.path.basename(p)[:-5]] = d.get('palmares') or []
    return out


def fines(raiz=REPO):
    out = {}
    for fid in en_app(raiz):
        with open(os.path.join(raiz, 'festivals', f'{fid}.json'), encoding='utf-8') as f:
            out[fid] = (json.load(f).get('festivalEndStr') or '')[:10]
    return out


def fuente_de(premio, reg):
    """URL(s) del premio. Si el premio trae `fuente` manda esa, aunque sea null
    (= se sabe que no la tiene); si no, vale la del palmarés entero."""
    x = premio['fuente'] if 'fuente' in premio else (reg.get('_provenance') or {}).get('fuente')
    if isinstance(x, str) and HISTORIA.match(x):
        return [x]
    return URL.findall(json.dumps(x or '', ensure_ascii=False).replace('"', ' '))


def sin_respuesta(reg):
    """Categorías anunciadas que ni se premiaron ni se declararon sin publicar."""
    hay = {historial._plano(p['categoria']) for p in reg.get('palmares') or []}
    hay |= {historial._plano(p['categoria']) for p in reg.get('sin_publicar') or [] if (p.get('por_que') or '').strip()}
    return [a['categoria'] for a in reg.get('anunciadas') or [] if historial._plano(a['categoria']) not in hay]


def forma(reg):
    """Qué está mal escrito en un almacén, o None."""
    if not isinstance(reg, dict) or not isinstance(reg.get('_provenance') or {}, dict):
        return 'el almacén debe ser un objeto con `_provenance` (objeto) y `palmares` (lista)'
    for campo, pide in (('palmares', ('categoria', 'titulo')), ('anunciadas', ('categoria', 'fuente')), ('sin_publicar', ('categoria', 'por_que'))):
        lista = reg.get(campo) or []
        if not isinstance(lista, list):
            return f'`{campo}` debe ser una lista'
        for x in lista:
            if not isinstance(x, dict) or not all(isinstance(x.get(k), str) for k in pide):
                return f'en `{campo}` cada fila lleva {" y ".join(pide)} como texto: {json.dumps(x, ensure_ascii=False)[:120]}'
    return None


def problemas(alm, app, deuda=SIN_FUENTE, sin_almacen=SIN_ALMACEN, fines=None):
    out = []
    for fid, premios in app.items():
        if premios and fid not in alm and fid not in sin_almacen:
            out.append(f'{fid}: la app muestra {len(premios)} premios que no están en el almacén')
        if fid in sin_almacen and (fid in alm or not premios):
            out.append(f'{fid}: ya tiene almacén; sacarlo de SIN_ALMACEN')
    for fid, reg in alm.items():
        mala = forma(reg)
        if mala:
            out.append(f'{fid}: {mala}')
            continue
        premios = reg.get('palmares') or []
        if fid not in app:
            out.append(f'{fid}: hay almacén y ningún festival de la app se llama así')
        if fid in app and para_app(premios) != app[fid]:
            out.append(f'{fid}: el almacén tiene {len(premios)} premios y la app {len(app[fid])}, o no dicen lo mismo — republicar')
        if premios and 'anunciadas' not in reg and (fines or {}).get(fid, '') >= CORTE:
            out.append(f'{fid}: falta `anunciadas`: qué categorías dijo el festival que iba a premiar, para saber si están todas')
        vistos = set()
        for p in premios:
            k = tuple(str(p.get(c) or '').strip().casefold() for c in ('categoria', 'nivel', 'titulo', 'autoria', 'premio'))
            if k in vistos:
                out.append(f'{fid}: premio repetido «{p["titulo"]}» en «{p["categoria"]}»')
            vistos.add(k)
        faltan = [p['titulo'] for p in premios if not fuente_de(p, reg)]
        if faltan and fid not in deuda:
            out.append(f'{fid}: {len(faltan)} premio(s) sin la URL donde se leyeron: {", ".join(faltan[:4])}')
        if not faltan and fid in deuda:
            out.append(f'{fid}: ya tiene todas sus fuentes; sacarlo de SIN_FUENTE')
        for a in reg.get('anunciadas') or []:
            if not URL.search(a.get('fuente') or ''):
                out.append(f'{fid}: categoría anunciada «{a["categoria"]}» sin fuente')
        for c in sin_respuesta(reg):
            out.append(f'{fid}: el festival anunció «{c}» y no está ni premiada ni en `sin_publicar`')
    return out


def estado(alm, ahora, raiz=REPO):
    """Una fila por festival TERMINADO de la app: la vista central."""
    import bandeja
    b = bandeja.cargar(bandeja.RUTA)['festivales']
    arch = {re.sub(r'-', '', a): a for a in [*en_app(raiz), *alm]}
    filas = []
    for fid, f in sorted(bandeja.en_app(raiz).items(), key=lambda x: x[1]['fin']):
        if f['fin'] >= ahora.date().isoformat():
            continue
        reg = alm.get(arch.get(fid, ''), {})
        c = (b.get(fid) or {}).get('cierre') or {}
        filas.append({'festival': fid, 'fin': f['fin'], 'premios': f['premios'],
                      'con_fuente': sum(bool(fuente_de(p, reg)) for p in reg.get('palmares') or []),
                      'faltan': sin_respuesta(reg), 'cierre': c.get('motivo') or 'abierto',
                      'ig_leido_hasta': max((r['hasta'][:10] for r in historial.lecturas_de(f['cuenta'])), default=None) if f.get('cuenta') else None})
    return filas


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument('--festival')
    g.add_argument('--obra')
    g.add_argument('--guardian', action='store_true')
    a = ap.parse_args(argv)
    alm = almacen()
    if a.guardian:
        mal = problemas(alm, en_app(), fines=fines())
        for m in mal:
            print('✗', m)
        if not mal:
            print(f'✓ almacén de premios: {sum(len(r["palmares"]) for r in alm.values())} premios de {len(alm)} festivales, iguales en la app')
        return 1 if mal else 0
    if a.festival or a.obra:
        n = 0
        for fid, reg in alm.items():
            if a.festival and fid.replace('-', '') != a.festival.replace('-', ''):
                continue
            for p in reg['palmares']:
                if a.obra and historial._plano(a.obra) not in {historial._plano(p['titulo']), historial._plano(p.get('obra'))}:
                    continue
                n += 1
                print(f"{fid} · {p['categoria']} · {p['nivel']} · {p['titulo']} · {(fuente_de(p, reg) or ['SIN FUENTE'])[0]}")
            for c in sin_respuesta(reg) if a.festival else ():
                print(f'{fid} · FALTA · {c}')
        if not n:
            print('ninguno')
        return 0 if n else 1
    from datetime import datetime
    for f in estado(alm, datetime.now()):
        print(f"{f['fin']}  {f['festival']:<24} {f['premios']:>3} premios ({f['con_fuente']} con fuente)  {f['cierre']:<24}"
              f" IG leído hasta {f['ig_leido_hasta'] or 'sin registro'}" + (f"  FALTAN: {', '.join(f['faltan'])}" if f['faltan'] else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
