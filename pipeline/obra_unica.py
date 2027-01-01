#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""obra_unica.py — el guardián: lo publicado de una obra ES lo decidido, en todos los festivales.

POR QUÉ (24 nov 2026, revisión senior): tras unificar sinopsis, afiche, director,
año, país y género, NADA impedía que volvieran a divergir: se mutaron seis campos a
mano en festivals/ y ningún chequeo reaccionó. Dos reglas, sobre lo publicado:
  · con decisión en el almacén: todo festival que publica el dato publica ESE;
  · sin decisión: todos los que lo publican coinciden. Si no, hay que decidir.
Vacío no es divergencia (es herencia, [dato-que-no-viaja]). La duración no entra:
es de la copia de cada festival.

    python3 pipeline/obra_unica.py [<festival>]          # lo que diverge
    python3 pipeline/obra_unica.py --decidir <work_id> <campo> <valor> --motivo "…" --quien "…"
        (afiche nuevo: además --veredicto oficial|oficial-festival|fotograma;
         si la imagen es de un festival y no de la obra: --solo <festival>[,<festival>])
        campo: directores («A, B») · anio · paises («CO,FR») · generos · sinopsis.en · sinopsis.es · afiche · xref.tmdb · xref.letterboxd («-» = no tiene, solo con --borrar)
        --bajar: además lo lleva a todos los festivales que publican la obra (bajar.py)
    python3 pipeline/obra_unica.py --decidir-lote <archivo.json> [--bajar]
        [{"work_id", "campo", "valor", "motivo", "quien", "veredicto"?, "solo"? (lista), "borrar"?}] — entran todas o ninguna
Lo decidido sin --bajar se baja después: bajar.py --escribir [--obra <work_id>].
La decisión guarda en `antes` qué publicaba cada festival.
El primer inglés de una obra que solo publica español se decide igual (sinopsis.en):
--bajar lo lleva a cada festival. Igual el primer enlace de TMDB o de Letterboxd.
Igual la primera sinopsis en español y el primer afiche de una obra que no tenía.
"""
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))

CAMPO = {'director': 'directores', 'year': 'anio', 'country': 'paises', 'genre': 'generos',
         'synopsis': 'sinopsis.es', 'synopsis_en': 'sinopsis.en', 'poster': 'afiche', 'tmdb_id': 'xref.tmdb', 'lbSlug': 'xref.letterboxd'}
# Divergencias conocidas y explicadas, por obra Y campo: {(work_id, campo): motivo}.
# El guardián también falla si una excepción ya no hace falta.
EXCEPCIONES = {}


def elegidos(decs):
    """{work_id: {campo publicado: valor}} — lo que dicen las decisiones vigentes."""
    import afiches_unicos
    import ficha_unica
    out = ficha_unica.elegidos(decs)
    for w, e in afiches_unicos.elegidos(decs).items():
        out.setdefault(w, {})['poster'] = e['valor']['archivo']
    for x in decs:
        if x['campo'] == 'sinopsis.es':
            out.setdefault(x['work_id'], {})['synopsis'] = x['valor']
    return out


def publicado(festivales):
    """{work_id: {campo: {valor: [festivales]}}} con el título al lado."""
    import catalogo
    vals, tit = {}, {}
    for fid, d in sorted(festivales.items()):
        for f in (d or {}).get('films', []):
            for o in catalogo.obras_de(f):
                w = o.get('work_id')
                if not w:
                    continue
                tit.setdefault(w, o.get('title'))
                for k in CAMPO:
                    x = (o.get('synopsis_es') or o.get(k)) if k == 'synopsis' else o.get(k)   # como la app: locSynopsis
                    if x not in (None, ''):
                        fs = vals.setdefault(w, {}).setdefault(k, {}).setdefault(str(x), [])
                        if fid not in fs:
                            fs.append(fid)
    return vals, tit


def divergencias(festivales, decs, excepciones=None):
    """→ [(work_id, título, campo, elegido|None, {valor: [festivales]})]. Sin excepciones."""
    exc = EXCEPCIONES if excepciones is None else excepciones
    vals, tit = publicado(festivales)
    eleg, out = elegidos(decs), []
    for w, campos in sorted(vals.items()):
        for k, v in campos.items():
            if (w, k) in exc:
                continue
            if k in eleg.get(w, {}):
                malos = {x: f for x, f in v.items() if x != str(eleg[w][k])}
                if malos:
                    out.append((w, tit[w], k, eleg[w][k], malos))
            elif len(v) > 1:
                out.append((w, tit[w], k, None, v))
    return out


def excepciones_de_mas(festivales, decs):
    """Excepciones que ya no ocultan nada: hay que borrarlas."""
    vivas = {(x[0], x[2]) for x in divergencias(festivales, decs, {})}
    return [f'{w} {k}' for w, k in EXCEPCIONES if (w, k) not in vivas]


def autoprueba():
    """Cada campo, alterado en memoria, tiene que verse: con decisión y sin ella. [] = ve todo."""
    base = {'title': 'X', 'type': 'film', 'work_id': 'w_1', 'director': 'A', 'year': 2025, 'country': 'Colombia', 'genre': 'Drama',
            'synopsis': 's', 'synopsis_en': 'e', 'poster': '/assets/a/x.jpg',
            'tmdb_id': 7, 'lbSlug': 'x'}
    decs = [{'work_id': 'w_1', 'campo': 'directores', 'valor': ['A']}, {'work_id': 'w_1', 'campo': 'anio', 'valor': 2025},
            {'work_id': 'w_1', 'campo': 'paises', 'valor': ['CO']}, {'work_id': 'w_1', 'campo': 'generos', 'valor': ['Drama']},
            {'work_id': 'w_1', 'campo': 'sinopsis.es', 'valor': 's'}, {'work_id': 'w_1', 'campo': 'sinopsis.en', 'valor': 'e'},
            {'work_id': 'w_1', 'campo': 'afiche', 'valor': {'archivo': '/assets/a/x.jpg', 'veredicto': 'oficial'}},
            {'work_id': 'w_1', 'campo': 'xref.tmdb', 'valor': 7}, {'work_id': 'w_1', 'campo': 'xref.letterboxd', 'valor': 'x'}]
    ciego = []
    for k in CAMPO:
        for ds, que in ((decs, 'decidido'), ([], 'sin decidir')):
            otro = dict(base, **{k: 1999 if k == 'year' else 'otro'})
            fs = lambda b: {'f-1': {'films': [dict(base)]}, 'f-2': {'films': [{'title': 'P', 'type': 'film', 'film_list': [b]}]}}
            if [x[2] for x in divergencias(fs(otro), ds, {})] != [k] or divergencias(fs(dict(base)), ds, {}):
                ciego.append(f'{k} ({que})')
    return ciego


def _festivales():
    import glob
    import json
    return {os.path.basename(p)[:-5]: json.load(open(p, encoding='utf-8')) for p in glob.glob(f'{REPO}/festivals/*.json')}


def que_hacer(xs):
    """Cómo se sale, según haya decisión o no."""
    out = []
    if any(x[3] is not None for x in xs):
        out.append('decidido y publicado distinto → python3 pipeline/bajar.py --escribir --obra <work_id>; '
                   'un afiche NUEVO se compara antes (afiches_unicos.py --revisar) y, si se queda el de siempre, --decidir con el mismo valor')
    if any(x[3] is None for x in xs):
        out.append('sin decidir → python3 pipeline/obra_unica.py --decidir <work_id> <campo> <valor> --motivo "…" --quien "…" --bajar')
    return out


def texto(x):
    w, t, k, e, v = x
    return f'«{t}» {w} {CAMPO[k]}' + (f' (decidido: {str(e)[:60]})' if e is not None else ' (sin decidir)') + ': ' + \
        ' | '.join(f'{str(a)[:60]} [{", ".join(f[:4])}]' for a, f in v.items())


def decidir(decs, vals, w, campo, valor, motivo, quien, fecha, veredicto=None, borrar=False, solo=None):
    """Agrega (o cambia) la decisión, guardando en `antes` qué publicaba cada festival.
    Una que dice «no tiene» QUITA el dato en todos: solo con `borrar`."""
    pub = next((k for k, c in CAMPO.items() if c == campo), None)
    if not pub:
        raise SystemExit(f'✗ campo desconocido: {campo}')
    vacio = not valor.strip() or (campo.startswith('xref.') and valor == '-')
    if vacio and not borrar:
        raise SystemExit(f'✗ {w} {campo}: sin valor, se borraría en todos los festivales. Si es lo que se quiere, --borrar')
    if vacio and not (campo.startswith('xref.') or campo == 'sinopsis.es'):
        raise SystemExit(f'✗ {campo} no se puede borrar: se decide otro valor')
    if borrar and not vacio:
        raise SystemExit(f'✗ {w} {campo}: --borrar va sin valor')
    if campo.startswith('xref.') and vacio:
        valor = '-'
    if not str(motivo).strip() or not str(quien).strip():
        raise SystemExit(f'✗ {w} {campo}: falta el motivo o quién decide')
    v = {'directores': lambda s: [x.strip() for x in s.split(',') if x.strip()], 'paises': lambda s: [x.strip().upper() for x in s.split(',') if x.strip()],
         'anio': int, 'xref.tmdb': lambda s: None if s == '-' else int(s), 'xref.letterboxd': lambda s: None if s == '-' else s, 'generos': lambda s: [s]}.get(campo, lambda s: s)(valor)
    # la VIGENTE: con `reemplaza`, la última manda
    d = next((x for x in reversed(decs) if x['work_id'] == w and x['campo'] == campo), None)
    if campo == 'afiche':
        if valor.startswith('/assets/') and not os.path.exists(REPO + valor):
            raise SystemExit(f'✗ no existe {valor}')
        import afiches_unicos
        if veredicto and veredicto not in afiches_unicos._FUENTE:
            raise SystemExit(f'✗ veredicto desconocido: {veredicto}')
        v = dict(d['valor'], **({'veredicto': veredicto} if veredicto else {})) if d and d['valor']['archivo'] == valor else {'archivo': valor, 'veredicto': veredicto or sys.exit('✗ falta --veredicto oficial|oficial-festival|fotograma')}
        if solo:
            if set(solo) - set(vals.get(w, {}).get(pub, {}).get(valor, [])):
                raise SystemExit(f'✗ --solo {",".join(solo)}: ese festival no publica {valor}')
            v = {**v, 'solo': sorted(solo)}
    if campo == 'paises':
        from herencia import _pais_es
        if not _pais_es(v):
            raise SystemExit(f'✗ código de país desconocido en {v}')
    antes = {f: a for a, fs in vals.get(w, {}).get(pub, {}).items() for f in fs}
    # El PRIMER inglés: una obra que solo publica español no tiene `antes` en inglés. Negarlo
    # obligó (26 nov 2026) a escribir el inglés en los festivales con un script suelto y
    # registrarlo después. La decisión entra y ficha_unica --aplicar lo completa en cada festival.
    # Igual el primer enlace (23 dic 2026): negarlo llevó a cargar 179 de Letterboxd en los festivales a mano.
    # Y la primera sinopsis en español o el primer afiche (1 ene 2027, repaso mensual: 48 obras sin
    # texto tenían ya ficha y no había cómo cargarlo). El inglés pide español: publicado, o decidido antes.
    hay_es = bool(vals.get(w, {}).get('synopsis')) or any(x['work_id'] == w and x['campo'] == 'sinopsis.es' and x.get('valor') for x in decs)
    primero = not antes and not vacio and w in vals and (campo in ('sinopsis.es', 'afiche') or campo.startswith('xref.') or campo == 'sinopsis.en' and hay_es)
    if not antes and not primero:
        raise SystemExit(f'✗ {w} no publica {pub} en ningún festival' + (' (ni sinopsis en español de la que salga el inglés)' if campo == 'sinopsis.en' else ''))
    if d is None:
        d = {'work_id': w, 'campo': campo}
        decs.append(d)
    if 'original' in d:
        raise SystemExit('✗ esa sinopsis tiene síntesis verificada: se cambia con sinopsis_cortas.py')
    import deshacer
    if d.get('valor') != v:
        deshacer.recordar(d)
    d.update(valor=v, motivo=motivo, fecha=fecha, quien=quien, antes={**antes, **(d.get('antes') or {})})
    if campo == 'afiche':
        if quien.startswith('Juan'):
            d['a_mano'] = True
        d['vistas'] = sorted(set(d.get('vistas') or []) | set(antes.values()) - {valor})
    if campo == 'sinopsis.es':
        import sinopsis_unicas
        d['vistas'] = sorted(set(d.get('vistas') or []) | {sinopsis_unicas.huella(s) for s in antes.values()})
    return d


def decidir_lote(decs, vals, lote, fecha):
    """Cada entrada pasa por `decidir`. Si una falla no entra ninguna. → [work_id]"""
    import copy
    if not isinstance(lote, list) or not lote:
        raise SystemExit('✗ el lote es una lista de decisiones')
    nuevas, mal, vistas = copy.deepcopy(decs), [], set()
    for i, e in enumerate(lote, 1):
        try:
            if not isinstance(e, dict):
                raise SystemExit('✗ no es una decisión')
            falta = [k for k in ('work_id', 'campo', 'motivo', 'quien') if not str(e.get(k) or '').strip()]
            de_mas = sorted(set(e) - {'work_id', 'campo', 'valor', 'motivo', 'quien', 'veredicto', 'solo', 'borrar'})
            if falta or de_mas:
                raise SystemExit('✗ ' + ' · '.join([f'falta {k}' for k in falta] + [f'sobra {k}' for k in de_mas]))
            if (e['work_id'], e['campo']) in vistas:
                raise SystemExit('✗ repetida en el lote')
            vistas.add((e['work_id'], e['campo']))
            v = e.get('valor')
            v = '' if v is None else ', '.join(map(str, v)) if isinstance(v, list) else str(v)
            decidir(nuevas, vals, e['work_id'], e['campo'], v, e['motivo'], e['quien'], fecha, veredicto=e.get('veredicto'), borrar=e.get('borrar') is True, solo=e.get('solo'))
        except (SystemExit, ValueError) as x:
            mal.append(f'{i}. {e.get("work_id") if isinstance(e, dict) else e} {e.get("campo") if isinstance(e, dict) else ""}: {x}')
    if mal:
        raise SystemExit(f'✗ {len(mal)} de {len(lote)} no se pueden decidir; no entró ninguna:\n  ' + '\n  '.join(mal))
    decs[:] = nuevas
    return sorted({e['work_id'] for e in lote})


if __name__ == '__main__':
    import json
    import datetime
    import catalogo
    a = sys.argv[1:]
    fs, decs = _festivales(), catalogo.decisiones()
    if a[:1] in (['--decidir'], ['--decidir-lote']):
        import bajar
        arg = lambda n: a[a.index(n) + 1] if n in a and a.index(n) + 1 < len(a) else sys.exit(f'✗ falta {n}')
        hoy, borrar = datetime.date.today().isoformat(), '--borrar' in a
        if a[0] == '--decidir':
            if len(a) < 3 or (len(a) < 4 or a[3].startswith('--')) and not borrar:
                sys.exit(__doc__)
            v = '' if len(a) < 4 or a[3].startswith('--') else a[3]
            d = decidir(decs, publicado(fs)[0], a[1], a[2], v, arg('--motivo'), arg('--quien'), hoy,
                        veredicto=arg('--veredicto') if '--veredicto' in a else None, borrar=borrar,
                        solo=arg('--solo').split(',') if '--solo' in a else None)
            ws = [a[1]]
            print(json.dumps(d, ensure_ascii=False))
        else:
            with open(arg('--decidir-lote'), encoding='utf-8') as fh:
                ws = decidir_lote(decs, publicado(fs)[0], lote := json.load(fh), hoy)
            borrar = any(e.get('borrar') is True for e in lote)
            print(f'{len(lote)} decisiones, {len(ws)} obras')
        guardar = lambda: catalogo.escribir_decisiones(decs)
        if '--bajar' in a:                                    # entran juntas, o ninguna
            bajar.correr(decs, obra=ws, borrar=borrar, escribir=True, guardar_decs=guardar)
        else:
            guardar()
            print('✓ decidido. Para llevarlo a los festivales: python3 pipeline/bajar.py --escribir' + (f' --obra {ws[0]}' if len(ws) == 1 else ' --archivados'))
    else:
        xs = [x for x in divergencias(fs, decs) if not a or any(a[0] in f for f in x[4].values())]
        print('\n'.join([texto(x) for x in xs] + [''] + que_hacer(xs)) if xs else '✓ lo publicado es lo decidido')
        sys.exit(1 if xs else 0)
