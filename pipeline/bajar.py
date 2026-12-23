#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""bajar.py — lo decidido de cada obra en el almacén, a todos los festivales, con un comando.

POR QUÉ (23 dic 2026): llevar una decisión a lo publicado eran cinco comandos que había
que recordar, y ese día se cargaron 179 enlaces de Letterboxd editando los festivales a
mano. `bajar()` es la ÚNICA implementación: la usan publicar.py (al armar un festival) y
este comando (sobre lo ya publicado), así que un re-armado da lo mismo.

    python3 pipeline/bajar.py                      # qué cambiaría; no escribe
    python3 pipeline/bajar.py --escribir           # lo escribe, re-arma el catálogo y mide
    python3 pipeline/bajar.py --obra <work_id>     # solo esa obra
    --archivados   también los festivales que ya terminaron
    --borrar       permite quitar datos publicados (una decisión que dice «no tiene»)

Solo toca campos DECIDIDOS: ni duración, ni título impreso, ni nada de la función. Un
festival que ya terminó no se reescribe, salvo con `--archivados` o con `--obra`: recién
decidida una obra, [obra-unica] exige el dato en todos los que la publican.
El afiche nuevo no baja solo: se compara antes (afiches_unicos.py --revisar).
Los sellos que la bajada deja viejos se avisan; no se rehacen (sello_obra.py --sellar).
"""
import copy
import datetime
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))


def bajar(d, fid, decs=None, obs=None, viejo=None, obra=None):
    """Lo decidido, en el festival `d` (en el lugar). Con `obs` (las obras del catálogo) antes
    enlaza cada obra a la suya, heredando los ids de `viejo`, lo ya publicado. Con `obra` (una o varias), solo lo suyo.
    → {'nuevas': [título], 'cambios': [(título, campo, antes, después)], 'avisos': [(qué, texto)]}"""
    import afiches_unicos
    import catalogo
    import ficha_unica
    import obra_fuente
    import sinopsis_unicas
    todas = catalogo.decisiones() if decs is None else decs
    decs = [x for x in todas if x['work_id'] in ([obra] if isinstance(obra, str) else obra)] if obra else todas
    nuevas, avisos = [], []
    if obs:
        if viejo:
            catalogo.heredar_ids(d, viejo)            # un rearmado no pierde la identidad
        nuevas = catalogo.enlazar(d, fid, obs)
    cambios = [(t, 'sinopsis', a, b) for t, a, b in sinopsis_unicas.aplicar(d, decs=decs)]
    cambios += [(t, 'afiche', a, b) for t, a, b in afiches_unicos.aplicar(d, decs)]
    cambios += ficha_unica.aplicar(d, decs, solo_decidido=True)
    if obra_fuente.enrolado(fid):                     # en un festival nuevo, sus datos salen del almacén
        vis = {x['work_id']: [x['valor']['archivo']] + list(x.get('vistas') or []) for x in decs if x['campo'] == 'afiche'}
        img = sorted({str(o.get('title')) for o in obra_fuente._obras(d) if o.get('poster') and o['work_id'] in vis and o['poster'] not in vis[o['work_id']]})
        if img:
            avisos.append((f'afiches nuevos sin comparar ({len(img)})',
                           f'{len(img)} afiche(s) nuevos sin comparar con el del almacén — afiches_unicos.py --revisar: ' + ' · '.join(img[:5])))
        cambios += obra_fuente.componer(d, decs, fid)
        pf = obra_fuente.problemas(fid, d, todas)
        if pf:
            avisos.append((f'datos de obra sin dueño en el almacén ({len(pf)})',
                           f'{len(pf)} dato(s) de obra que no salen del almacén — obra_fuente.py {fid} --sembrar: '
                           + ' · '.join(f'«{t}» {k}: {q}' for t, k, q in pf[:4])))
    return {'nuevas': nuevas, 'cambios': cambios, 'avisos': avisos}


def linea(x):
    t, k, a, b = x
    return f'{k} del almacén: «{str(t)[:40]}» {str(a)[:40]} → {str(b)[:40]}'


def terminados(hoy=None):
    """{festival} que ya terminaron, por `festivalEndStr` de src/config.js."""
    import almacen_al_dia
    hoy = hoy or datetime.date.today().isoformat()
    return {f for f, (_, fin) in almacen_al_dia.config().items() if fin and fin[:10] < hoy}


def _obras_con(obs, decs):
    """El catálogo como quedará al re-armarlo: cada obra, con lo que se decidió de ella."""
    out = {w: copy.deepcopy(o) for w, o in obs.items()}
    for x in decs:
        o = out.get(x['work_id'])
        if o is None:
            continue
        if x['campo'] in ('directores', 'anio', 'paises', 'afiche'):
            o[x['campo']] = x['valor']
        elif x['campo'].startswith('xref.'):
            o.setdefault('xref', {})[x['campo'][5:]] = x['valor']
    return out


def medir(antes, despues, decs):
    """Lo que la bajada haría crecer: → (diferencias de [obra-al-dia], sellos) nuevos."""
    import catalogo
    import obra_al_dia
    import sello_obra
    obs = catalogo.obras()
    dif = set(obra_al_dia.problemas(despues, _obras_con(obs, decs))) - set(obra_al_dia.problemas(antes, obs))
    ya = {x[0] for x in sello_obra.faltan(antes)}
    return sorted(dif), [x for x in sello_obra.faltan(despues) if x[0] not in ya]


def recorrer(festivales, decs, obra=None, saltar=()):
    """La bajada en memoria. → ({festival: datos nuevos}, {festival: resultado}, [saltados])"""
    nuevos, res, saltados = {}, {}, []
    for fid, d in sorted(festivales.items()):
        if not isinstance(d, dict):
            continue
        if fid in saltar:
            saltados.append(fid)
            continue
        n = copy.deepcopy(d)
        r = bajar(n, fid, decs, obra=obra)
        if n != d:
            nuevos[fid], res[fid] = n, r
    return nuevos, res, saltados


def correr(decs=None, obra=None, archivados=False, borrar=False, escribir=False, guardar_decs=None):
    """El comando. Con `escribir` guarda, re-arma el catálogo y mide. → cuántos datos cambian.
    `guardar_decs`: se llama justo antes de escribir (lo decidido y lo bajado entran juntos)."""
    import subprocess
    import catalogo
    from obra_unica import _festivales
    from sinopsis_unicas import _guardar
    if escribir and not os.environ.get('TMDB_API_KEY'):
        sys.exit('✗ falta TMDB_API_KEY (la pide catalogo_construir.py): no se escribió nada')
    decs = catalogo.decisiones() if decs is None else decs
    fs = _festivales()
    nuevos, res, saltados = recorrer(fs, decs, obra, () if archivados or obra else terminados())
    quita = []
    for fid, r in res.items():
        print(f'{fid} · {len(r["cambios"])}')
        for x in r['cambios'][:200 if obra else 12]:
            print('   · ' + linea(x))
        if not obra and len(r['cambios']) > 12:
            print(f'   … y {len(r["cambios"]) - 12} más')
        for _, a in r['avisos']:
            print('   ⚠ ' + a)
        quita += [f'{fid} «{t}» {k}' for t, k, a, b in r['cambios'] if a not in (None, '') and b in (None, '')]
    if saltados:
        n = sum(len(r['cambios']) for r in recorrer({f: fs[f] for f in saltados}, decs)[1].values())
        print(f'({len(saltados)} festivales ya terminados, sin tocar: {n} datos pendientes ahí; --archivados los incluye)')
    tot = sum(len(r['cambios']) for r in res.values())
    if nuevos:
        dif, sel = medir(fs, {**fs, **nuevos}, decs)
        print(f'[obra-al-dia]: {len(dif)} diferencia(s) nuevas · sellos que quedan por rehacer: {len(sel)}')
        for x in dif[:10]:
            print('   · ' + x)
        for w, t, q in sel[:40]:
            print(f'   · {w} «{t}»: {q}')
    if quita and not borrar:
        print(f'✗ {len(quita)} dato(s) publicados se borrarían: ' + ' · '.join(quita[:6]) + '. Si es lo que se quiere, --borrar')
        if escribir:
            sys.exit('✗ no se escribió nada')
    if not escribir:
        print(f'{tot} datos (solo muestra; --escribir para guardarlo)')
        return tot
    if guardar_decs:
        guardar_decs()
    for fid, d in nuevos.items():
        _guardar(os.path.join(REPO, 'festivals', fid + '.json'), d)
    print(f'✓ {tot} datos en {len(nuevos)} festival(es)')
    for c in (['catalogo_construir.py', '--escribir'], ['catalogo.py', '--medir']):
        if subprocess.run([sys.executable, os.path.join(REPO, 'pipeline', c[0]), *c[1:]], cwd=REPO).returncode:
            sys.exit(f'✗ falló {c[0]}: los festivales ya están escritos; corregir y correrlo de nuevo')
    return tot


if __name__ == '__main__':
    a = sys.argv[1:]
    obra = a[a.index('--obra') + 1] if '--obra' in a and a.index('--obra') + 1 < len(a) else None
    de_mas = [x for x in a if x not in ('--obra', '--escribir', '--archivados', '--borrar') and x != obra]
    if de_mas or ('--obra' in a and (not obra or obra.startswith('--'))):
        sys.exit(__doc__)
    if obra:
        import catalogo
        if obra not in catalogo.obras():
            sys.exit(f'✗ no existe la obra {obra}')
    correr(obra=obra, archivados='--archivados' in a, borrar='--borrar' in a, escribir='--escribir' in a)
