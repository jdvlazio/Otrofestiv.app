# -*- coding: utf-8 -*-
"""Publicador ÚNICO: build → `festivals/<id>.json`, validando al escribir.

DOS TRABAJOS, Y EL SEGUNDO ES EL QUE DUELE.

1 · APLICA EL CONTRATO. Filtra las claves privadas (conservando `_src`,
    `_pendiente`, `_inherited` y `_nota`, que la app y los guardianes SÍ leen),
    coacciona los tipos de `pipeline/contrato.json` y aborta si algo no cumple.
    Validar al escribir es más barato que validar después: el dato malo no
    llega a existir.

2 · SE NIEGA A BORRAR LO QUE YA ESTÁ EN PRODUCCIÓN. El 17 ago 2026 republiqué
    FICDEH desde su build y el validador se puso rojo: el build estaba
    ATRASADO —le faltaban las 415 banderas y 13 salas que se habían arreglado
    sobre el JSON publicado y nunca volvieron aguas arriba—. Correr su
    publicador habría borrado dos correcciones que estaban EN VIVO, en silencio.
    Ese silencio es el bug: publicar no puede ser una operación que pierda datos
    sin decirlo.

    Por eso compara con lo publicado y ABORTA si el build tiene menos. Con
    `--forzar` se publica igual, pero hay que escribirlo a mano y queda dicho.

3 · SOLO PUBLICA LO QUE CORRIÓ EL RUNNER. El build tiene que llevar el sello
    de pipeline/correr.py con el SHA del plan que hay ahora. Sin sello —una
    cadena hecha a mano— o con el sello de un plan que luego cambió, no se
    publica. Montando QAFF Bogotá (2 sep 2026) se hicieron a mano cuatro pasos
    que tenían comando y cada uno produjo el defecto que el comando evita; con
    esto, ese camino no llega a festivals/. --forzar sigue siendo el escape.

4 · NINGUNA OBRA SIN AFICHE EN SILENCIO (8 oct 2026). Ficcali salió con 23 obras
    sin afiche —El Coloso, Minotauro, En construcción, todas en TMDB— porque la
    lista `sin_ficha` del enriquecido existía y nadie la miró; lo vio Juan en la
    app. La doctrina de [afiche-cobertura] («no se prohíbe publicar sin afiche:
    se prohíbe hacerlo en silencio») era opcional, festival por festival, y por
    eso no alcanzó. Desde hoy la exige el publicador: toda obra publicada sin
    `poster` tiene que estar cubierta por un porqué escrito, en `sin_afiche` de
    `-correcciones.json` (por título de obra o de su programa) o en la
    `_cobertura.destino` de un sidecar. Lo que nadie miró no se publica.

    python3 pipeline/publicar.py <id>
    python3 pipeline/publicar.py <id> --forzar   # sí, quiero perder esos datos / publicar sin sello
    python3 pipeline/publicar.py <id> --ensayo   # corre TODAS las compuertas, no escribe nada
"""
import json, os, subprocess, sys, collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# `_acceso` lo LEE [boleteria-muda]: es la declaración de que fuimos a mirar
# cómo se entra y el festival no lo publica. Si el publicador lo borra, el
# guardián no lo ve y el festival vuelve a estar mudo.
CONSERVAR = {'_src', '_pendiente', '_inherited', '_nota', '_acceso'}


def _slot(f):
    """Lo que una persona necesita para NO equivocarse de puerta ni de hora."""
    return (f.get('day', ''), f.get('time', ''),
            (f.get('venue') or '').split(' - ')[0], f.get('sala', ''),
            'libre' if f.get('is_free') else 'pago')


def diff_contra_produccion(viejo, nuevo):
    """Qué cambia de lo que ya está en la calle, obra por obra.

    POR QUÉ SE IMPRIME SIEMPRE. La compuerta de pérdida de abajo cuenta CAMPOS:
    ve que no desaparezcan datos, pero no ve que una función se mueva de hora o
    de sede, que es el error que manda a alguien a la puerta equivocada. El 18
    sep 2026 tres funciones de FICMA cambiaron de hora entre dos publicaciones y
    lo único que lo mostró fue un diff que hice a mano, una vez, por casualidad.
    Lo que se revisa por casualidad no se revisa.

    No es una compuerta: es un informe. Frenar una publicación porque una hora
    cambió sería frenar justo lo que hay que publicar durante un festival. Pero
    queda escrito en el log y en la cara de quien publica."""
    def indice(films):
        ix = {}
        for f in films or []:
            ix.setdefault(norm_t(f.get('title', '')), []).append(f)
        return ix

    def norm_t(t):
        import unicodedata
        t = ''.join(c for c in unicodedata.normalize('NFD', (t or '').lower())
                    if unicodedata.category(c) != 'Mn')
        return ' '.join(t.split())

    va, vb = indice(viejo.get('films')), indice(nuevo.get('films'))
    altas = sorted(set(vb) - set(va))
    bajas = sorted(set(va) - set(vb))
    movidas = []
    for t in sorted(set(va) & set(vb)):
        sa = sorted(_slot(f) for f in va[t])
        sb = sorted(_slot(f) for f in vb[t])
        if sa != sb:
            movidas.append((vb[t][0].get('title', t), sa, sb))
    return altas, bajas, movidas


def limpio(d):
    return {k: v for k, v in d.items() if not k.startswith('_') or k in CONSERVAR}


def _cobertura(films):
    """Cuántas veces aparece cada campo, DENTRO DE LOS PROGRAMAS TAMBIÉN.

    La unidad de la comparación: si un campo baja, alguien perdió datos entre
    una publicación y la siguiente.

    Y `film_list` cuenta. Contando solo el primer nivel, convertir dos
    funciones sueltas en el programa que de verdad son —dos películas en una
    sesión, con un solo conversatorio, que es un modelo que la app tiene desde
    hace muchas ediciones— parecía una PÉRDIDA: los directores y los años no
    desaparecían, se movían a la lista de obras y el contador no sabía mirar
    ahí. Pasó con Jardín 2026 el 21 sep y bloqueó una publicación correcta.

    Es simétrico —los dos lados se cuentan igual—, así que la comparación
    sigue siendo válida y además deja de mentir sobre los festivales que usan
    programas, que son casi todos los de cortos."""
    # `_conservado` es una NOTA, no un dato: dice que un campo se arrastró de la
    # publicación anterior. Cuando el campo llega por fin de su fuente, la nota
    # se va y el dato se queda; contarla frenaba esa mejora como pérdida
    # (FICPA, 13 oct: la sinopsis oficial de «Tuktu» reemplazó a la conservada).
    NOTAS = {'_conservado'}
    c = collections.Counter()
    for f in films:
        for k, v in f.items():
            if k == 'film_list' or k in NOTAS:
                continue
            if v not in (None, '', [], {}):
                c[k] += 1
        for it in (f.get('film_list') or []):
            for k, v in it.items():
                if k not in NOTAS and v not in (None, '', [], {}):
                    c[k] += 1
    return c


def _n_cob(s):
    import unicodedata
    s = unicodedata.normalize('NFD', str(s or '')).lower()
    return ''.join(c for c in s if c.isalnum())


def _cruce_con_lo_publicado(fid, films):
    """Trabajo 5 (27 oct 2026): lo que otro festival nuestro YA publicó de una
    obra no se publica vacío, y un porqué que dice «no está en otro festival
    nuestro» se contrasta con el cruce. «Lolita en Honda» (Mamut, 28 sep) y
    cuatro cortos de Miradas (27 oct) pasaron porque el cruce existía y nadie
    lo miraba al publicar. FALLA CERRADO: si no puede leer los otros
    festivales, no se publica (eso no lo salta --forzar).

    Escape por obra: `no_heredar` de -correcciones.json {título: {"_por_que"}}
    (un homónimo, un afiche ajeno que la hoja de contacto rechazó)."""
    try:
        idx = lib.obras_publicadas_estricto(REPO, excluir=(fid,))
    except lib.CruceIlegible as e:
        sys.exit(f'✗ NO se publica {fid}: no se pudo cruzar con los otros festivales — {e}')
    corr = {}
    cp = f'{REPO}/festivals/staging/{fid}-correcciones.json'
    if os.path.exists(cp):
        corr = json.load(open(cp, encoding='utf-8'))
    no_her = {lib.norm(k) for k, v in (corr.get('no_heredar') or {}).items()
              if str((v.get('_por_que') if isinstance(v, dict) else v) or '').strip()}
    out = [f'«{t[:50]}» sin {k}: {", ".join(de)} lo tiene(n)'
           for t, k, de in lib.cruce_faltantes(fid, films, idx, no_her)]
    out += [f'«{t[:50]}»: su `sin_afiche` dice que no está en otro festival nuestro, '
            f'y está en {", ".join(de)}'
            for t, de in lib.razones_que_mienten(fid, films, corr.get('sin_afiche'), idx)]
    return out


def _sin_afiche_mudas(fid, films):
    """Las obras publicadas sin `poster` que ninguna declaración cubre.

    Cubre: `sin_afiche` de -correcciones.json ({título o título del programa:
    {"_por_que"}}) y `_cobertura.destino` de cualquier sidecar del festival
    (lo que ya vigila [afiche-cobertura]). Los eventos no llevan afiche de obra."""
    import glob
    cubre = {}
    cp = f'{REPO}/festivals/staging/{fid}-correcciones.json'
    if os.path.exists(cp):
        for k, v in (json.load(open(cp, encoding='utf-8')).get('sin_afiche') or {}).items():
            cubre[_n_cob(k)] = v if isinstance(v, dict) else {'_por_que': v}
    for sp in glob.glob(f'{REPO}/festivals/staging/{fid}-*.json'):
        try:
            cob = (json.load(open(sp, encoding='utf-8')) or {}).get('_cobertura') or {}
        except Exception:
            continue
        for k, v in (cob.get('destino') or {}).items():
            cubre.setdefault(_n_cob(k), v)
    mudas, vistas = [], set()
    for f in films:
        if f.get('event_kind') or f.get('type') == 'event':
            continue
        inner = f.get('film_list') or []
        for o in (inner or [f]):
            t = o.get('title')
            if not t or o.get('poster') or _n_cob(t) in vistas:
                continue
            vistas.add(_n_cob(t))
            e = cubre.get(_n_cob(t)) or (cubre.get(_n_cob(f.get('title'))) if inner else None)
            if not e or not str(e.get('_por_que') or '').strip():
                mudas.append(f'«{t[:50]}»' + (f' (en «{f["title"][:30]}»)' if inner else ''))
    return mudas


# ── ENSAYO (20 nov 2026, lección del Under) ─────────────────────────────────
# Cada compuerta de abajo cortaba en el primer fallo, y los requisitos de un
# festival nuevo aparecían de a uno: cada arreglo destapaba el siguiente. Con
# `ensayo=True` cada compuerta anota lo suyo y sigue, y al final no se escribe
# nada. La regla de cada compuerta es la misma en los dos modos: _frena solo
# decide si cortar o anotar.
_ENSAYO = None


def _frena(que, msg=1):
    """Una compuerta no pasa: corta (publicación) o anota y sigue (ensayo)."""
    if _ENSAYO is None:
        sys.exit(msg)
    if isinstance(msg, str):
        print(msg)
    _ENSAYO.append(que)


def publicar(fid, forzar=False, ensayo=False):
    global _ENSAYO
    _ENSAYO = [] if ensayo else None
    if ensayo:
        forzar = False   # el ensayo mide lo que frenaría de verdad
    build = f'{REPO}/festivals/staging/{fid}-build.json'
    out_p = f'{REPO}/festivals/{fid}.json'
    if not os.path.exists(build):
        sys.exit(f'✗ falta {build} — correr antes pipeline/ensamblar.py {fid}')
    b = json.load(open(build, encoding='utf-8'))

    # ── ¿este build lo produjo el runner, con este plan? ────────────────────
    ok_sello, motivo = lib.sello_valido(fid, b)
    if not ok_sello and not forzar:
        _frena('sello del runner', f'✗ NO se publica {fid}: {motivo}.\n'
                 f'  El camino es: python3 pipeline/correr.py {fid}\n'
                 f'  (o --forzar, a mano, si de verdad querés publicar un build sin correr)')
    if not ok_sello:
        print(f'⚠ --forzar: se publica SIN sello del runner — {motivo}')
    else:
        print(f'  sello: {motivo}')

    # ── lo cerrado y lo dejado fuera no entran, ni con --forzar ─────────────
    import no_entra
    _no = no_entra.revisar_festival(fid, b.get('films', []))
    if _no:
        _frena('lo que no entra a la app', f'✗ NO se publica {fid}: esto no entra a la app:\n  · ' + '\n  · '.join(_no))

    # ── ¿se buscó TODO lo que el festival publicó? (inventario de fuentes, ≤ 24 h) ──
    import fuentes_descubrir
    _fin = (b.get('festivalEndStr') or '9999')[:10]
    if _fin >= fuentes_descubrir.ahora()[:10]:
        _ip = fuentes_descubrir.ruta(fid)
        _pf = (['sin inventario de fuentes'] if not os.path.exists(_ip)
               else fuentes_descubrir.problemas(json.load(open(_ip, encoding='utf-8')), horas=24))
        if _pf and not forzar:
            _frena('inventario de fuentes', f'✗ NO se publica {fid}: la obtención de fuentes no está completa:\n  · ' + '\n  · '.join(_pf)
                     + f'\n  python3 pipeline/fuentes_descubrir.py {fid}  (y --marcar cada fuente nueva)')

    # ── toda sede con pin verificado y con fuente, ni con --forzar (27 nov 2026) ──
    # Juan: «sin esperar, sin desfallecer, sin ignorar». La cascada de
    # geocodificar.py (almacén → Google → dirección → variantes → WEB → persona)
    # no deja una sede «sin información»: la que llega a una persona llega con
    # lo que ya se buscó escrito. El Auditorio Juan Carlos Escobar estuvo meses
    # sin dirección y una búsqueda web la dio en un minuto.
    import geocodificar
    _, _geo = geocodificar._leer_geo(fid)
    _sp = [f'{s} — ' + ('paso 5: falta la búsqueda web' if paso == 5 else 'paso 6: ya se buscó, la decide Juan')
           for s, paso, g in geocodificar.pendientes(_geo) if g.get('n', 0) > 0]
    _sp += [f'{v} — sin coordenadas' for v, x in (b.get('venues') or {}).items() if x.get('lat') is None]
    if _sp:
        _frena('sedes sin pin verificado', f'✗ NO se publica {fid}: sedes sin pin verificado:\n  · ' + '\n  · '.join(_sp)
               + f'\n  python3 pipeline/geocodificar.py {fid} --pendientes')

    # ── toda dirección publicada en una lámina, leída y cargada (3 dic 2026) ──
    # FICC Moravia ponía la dirección exacta de cada sede DENTRO de la lámina de
    # cada función; leí pies y programación general y no abrí las demás. Este
    # guardián abre todas las láminas de la cuenta del festival y frena si una
    # quedó sin leer o si su dirección no es la del almacén. Ni con --forzar.
    import direcciones_laminas as _dl
    _cta = _dl.cuenta_de(fid)
    if _cta:
        _r = subprocess.run([sys.executable, f'{REPO}/pipeline/direcciones_laminas.py', fid],
                            capture_output=True, text=True)
        if _r.returncode:
            _frena('direcciones en láminas', f'✗ NO se publica {fid}:\n' + _r.stdout.strip()
                   + f'\n  python3 pipeline/direcciones_laminas.py {fid}')

    # ── todo post guardado del festival está en la bandeja (3 dic 2026) ──
    # 22 posts de festivales vigilados estaban guardados y nunca entraron a la
    # bandeja: nadie los decidió. Los que falten ENTRAN aquí como pendientes y
    # la publicación frena una vez, para que se fichen antes de dar el dato por
    # completo. Volver a correr pasa: no tranca el arreglo.
    import fichas as _fichas
    from datetime import datetime as _dt
    _falt = _fichas.cobertura(_dt.now(), fid)
    if _falt:
        _frena('posts fuera de la bandeja', f'✗ NO se publica {fid}: {len(_falt)} post(s) guardados nunca '
               'entraron a la bandeja (ya entraron como pendientes): ' + ', '.join(sc for _, sc in _falt)
               + '\n  python3 pipeline/fichas.py --fichar ' + ' '.join(sc for _, sc in _falt))

    rep = collections.Counter()
    out = {k: v for k, v in b.items() if k not in ('films', 'venues', 'sections')}
    out = limpio(out)
    out['_provenance'] = b.get('_provenance', {})
    out['sections'] = {k: limpio(v) for k, v in (b.get('sections') or {}).items()}
    out['venues'] = {k: limpio(v) for k, v in (b.get('venues') or {}).items()}
    out['films'] = [lib.normaliza(limpio(f), rep) for f in b['films']]
    # palmarés y avisos viajan EN el dato (Etapa 2·A, #1174): su fuente es un
    # sidecar del festival, así el próximo armado no los borra (19 oct 2026)
    for campo in ('palmares', 'avisos'):
        sp = f'{REPO}/festivals/staging/{fid}-{campo}.json'
        if os.path.exists(sp):
            out[campo] = json.load(open(sp, encoding='utf-8'))[campo]
    # sinopsis de obra / descripción de programa o actividad (lib.separar_descripcion)
    for f in out['films']:
        lib.separar_descripcion(f)
    for f in out['films']:
        for it in (f.get('film_list') or []):
            if isinstance(it, dict):
                lib.normaliza(it, rep)

    # ── el contrato, ANTES de escribir ──────────────────────────────────────
    fallos = []
    C = lib.contrato()['campos']
    for f in out['films']:
        for k, spec in C.items():
            v = f.get(k)
            if spec.get('obligatorio') and not f.get('unscheduled') and v in (None, ''):
                fallos.append(f"«{f.get('title','?')}»: falta {k}")
            if v in (None, '', [], {}):
                continue
            if spec.get('formato'):
                import re as _re
                if not _re.search(spec['formato'], str(v)):
                    fallos.append(f"«{f.get('title','?')}»: {k}={v!r} no cumple {spec['formato']}")
            if spec.get('enum') and v not in spec['enum']:
                fallos.append(f"«{f.get('title','?')}»: {k}={v!r} fuera de {spec['enum']}")
    if fallos:
        print(f'✗ {len(fallos)} incumplimiento(s) del contrato — NO se publica:')
        for x in fallos[:8]:
            print('   ', x)
        _frena(f'contrato ({len(fallos)})')

    # ── ninguna obra sin afiche EN SILENCIO (trabajo 4 del docstring) ───────
    mudas = _sin_afiche_mudas(fid, out['films'])
    if mudas and not forzar:
        print(f'✗ NO se publica {fid}: {len(mudas)} obra(s) sin afiche que NADIE miró — '
              f'cada una lleva su ficha en `fichas` o su porqué en `sin_afiche` '
              f'(festivals/staging/{fid}-correcciones.json), por título de obra o de su programa:')
        for x in mudas[:12]:
            print('   ·', x)
        if len(mudas) > 12:
            print(f'   … y {len(mudas) - 12} más')
        _frena(f'obras sin afiche ni porqué ({len(mudas)})')
    if mudas:
        print(f'⚠ --forzar: se publican {len(mudas)} obra(s) sin afiche y sin porqué')

    # ── ni con una duración que contradice a TMDB en silencio (20 nov 2026) ──
    # Funza, «Basta Mamá»: la franja de 125 min (película + conversatorio) entró
    # como duración de una obra de 77. El ensamblador lo avisaba y nadie lo leía.
    import duraciones
    _dur = duraciones.distintas(fid, out['films'])
    if _dur and not forzar:
        print(f'✗ NO se publica {fid}: {len(_dur)} obra(s) con una duración que contradice a TMDB:')
        for x in _dur[:12]:
            print('   ·', duraciones.linea(x))
        _frena(f'duración distinta de TMDB ({len(_dur)})')
    if _dur and forzar:
        print(f'⚠ --forzar: se publican {len(_dur)} duración(es) que contradicen a TMDB')

    # ── ni sin lo que OTRO festival nuestro ya publicó (trabajo 5) ──────────
    cruce = _cruce_con_lo_publicado(fid, out['films'])
    if cruce and not forzar:
        print(f'✗ NO se publica {fid}: el cruce con nuestros festivales publicados lo contradice:')
        for x in cruce[:15]:
            print('   ·', x)
        if len(cruce) > 15:
            print(f'   … y {len(cruce) - 15} más')
        print(f'  → re-correr el enriquecido (hereda afiche, ficha y sinopsis con su procedencia), '
              f'o declarar el porqué en `no_heredar` de festivals/staging/{fid}-correcciones.json')
        _frena(f'cruce con lo publicado ({len(cruce)})')
    if cruce:
        print(f'⚠ --forzar: se publican {len(cruce)} contradicción(es) con el cruce')

    # cada obra apunta a la suya del catálogo (docs/CATALOGO-OBRAS.md, fase 3b);
    # ANTES de la compuerta de pérdida, que cuenta campos: puestos después, la
    # compuerta leía «work_id: 65 → 0» (FICPA, 12 oct) y frenaba con razón
    import catalogo
    _obs = catalogo.obras()
    if _obs:
        if os.path.exists(out_p):
            catalogo.heredar_ids(out, json.load(open(out_p, encoding='utf-8')))   # un rearmado no pierde la identidad
        _nuevas = catalogo.enlazar(out, fid, _obs)
        # UNA SINOPSIS POR OBRA (Juan, 23 nov 2026): la elegida del almacén manda
        import sinopsis_unicas
        for _t, _a, _b in sinopsis_unicas.aplicar(out):
            print(f'  · sinopsis del almacén: «{_t[:50]}»')
        # …Y UN AFICHE POR OBRA
        import afiches_unicos
        for _t, _a, _b in afiches_unicos.aplicar(out):
            print(f'  · afiche del almacén: «{_t[:50]}»')
        # …Y UN DIRECTOR, UN AÑO Y UN PAÍS
        import ficha_unica
        for _t, _k, _a, _b in ficha_unica.aplicar(out):
            print(f'  · {_k} del almacén: «{_t[:40]}» {_a} → {_b}')
        # LA OBRA ES LA FUENTE (paso 7): en un festival nuevo, sus datos salen del almacén
        import obra_fuente
        if obra_fuente.enrolado(fid):
            _vis = {x['work_id']: [x['valor']['archivo']] + list(x.get('vistas') or []) for x in catalogo.decisiones() if x['campo'] == 'afiche'}
            _img = sorted({str(o.get('title')) for o in obra_fuente._obras(out) if o.get('poster') and o['work_id'] in _vis and o['poster'] not in _vis[o['work_id']]})
            if _img:
                print(f'  ⚠ {len(_img)} afiche(s) nuevos sin comparar con el del almacén — afiches_unicos.py --revisar: ' + ' · '.join(_img[:5]))
                if _ENSAYO is not None:
                    _ENSAYO.append(f'afiches nuevos sin comparar ({len(_img)})')
            for _t, _k, _a, _b in obra_fuente.componer(out, fid=fid):
                print(f'  · {_k} del almacén: «{str(_t)[:40]}» {str(_a)[:40]} → {str(_b)[:40]}')
            _pf = obra_fuente.problemas(fid, out)
            if _pf:
                print(f'  ⚠ {len(_pf)} dato(s) de obra que no salen del almacén — obra_fuente.py {fid} --sembrar: ' + ' · '.join(f'«{t}» {k}: {q}' for t, k, q in _pf[:4]))
                if _ENSAYO is not None:
                    _ENSAYO.append(f'datos de obra sin dueño en el almacén ({len(_pf)})')
        # [obra-unica]: lo que quedó distinto de otro festival frena el push; se dice acá
        import obra_unica
        _fs = {**obra_unica._festivales(), fid: out}
        _div = [x for x in obra_unica.divergencias(_fs, catalogo.decisiones()) if any(fid in v for v in x[4].values())]
        for _x in _div:
            print('  ⚠ ' + obra_unica.texto(_x))
        for _h in obra_unica.que_hacer(_div):
            print('    → ' + _h)
        if _div and _ENSAYO is not None:
            _ENSAYO.append(f'datos de obra que difieren de otro festival ({len(_div)})')
        import sello_obra
        _sin = [x for x in sello_obra.faltan(_fs) if x[0] in sello_obra.publicadas({fid: out})]
        if _sin:
            print(f'  ⚠ {len(_sin)} obra(s) sin sello — otro agente las lee y sello_obra.py --sellar: ' + ' · '.join(x[1] for x in _sin[:6]))
            if _ENSAYO is not None:
                _ENSAYO.append(f'obras sin sello de verificación ({len(_sin)})')
        if _nuevas:
            print(f'  ⚠ {len(_nuevas)} obras que el catálogo no tiene todavía (el push queda frenado hasta sumarlas):')
            for t in _nuevas[:10]:
                print(f'    · {t}')
            print('  → TMDB_API_KEY=… python3 pipeline/catalogo_construir.py --escribir  (re-arma TODO el catálogo: se commitea todo lo que cambie)')
            if _ENSAYO is not None:   # no corta acá, pero frena el push: en el ensayo cuenta
                _ENSAYO.append(f'obras nuevas para el catálogo ({len(_nuevas)})')
    # ── ni sin sinopsis en español en silencio (pipeline/sinopsis.py, 19 nov) ──
    # Va DESPUÉS de traer la sinopsis del almacén: se mide lo que se va a publicar
    # (FICFUSA, 24 nov: contaba 20 por frenar, con 14 reales). Frena solo lo que
    # SUPERA la deuda congelada del festival: republicar un festival vivo con su
    # deuda vieja sigue funcionando; empeorarla, no.
    import sinopsis
    _exc = sinopsis.excede(fid, out['films'])
    if _exc and not forzar:
        _pend, _techo = _exc
        print(f'✗ NO se publica {fid}: {len(_pend)} obra(s) sin sinopsis en español '
              f'(su deuda congelada es {_techo}). Cada una se traduce, se busca '
              f'o lleva `sin_sinopsis` con su porqué y sus fuentes en '
              f'festivals/staging/{fid}-correcciones.json:')
        for x in _pend[:12]:
            print('   ·', sinopsis.linea(x))
        if len(_pend) > 12:
            print(f'   … y {len(_pend) - 12} más   (python3 pipeline/sinopsis.py {fid})')
        _frena(f'sinopsis en español ({len(_pend)}, techo {_techo})')
    if _exc:
        print(f'⚠ --forzar: se publican {len(_exc[0])} obra(s) sin sinopsis (techo {_exc[1]})')

    # ── ¿esta publicación PIERDE datos? ─────────────────────────────────────
    if os.path.exists(out_p):
        viejo = json.load(open(out_p, encoding='utf-8'))
        # lo publicado ANTES de la separación cuenta sus descripciones como
        # `synopsis`: se le aplica la misma regla, o la migración parecería pérdida
        for f in (viejo.get('films') or []):
            lib.separar_descripcion(f)
        # lo que el almacén quita a propósito no es pérdida (misma función en los dos lados)
        import sinopsis_unicas
        sinopsis_unicas.aplicar(viejo)
        _alt, _baj, _mov = diff_contra_produccion(viejo, out)
        if _alt or _baj or _mov:
            print(f'· cambios contra lo publicado: +{len(_alt)} obra(s), '
                  f'-{len(_baj)}, {len(_mov)} movida(s)')
            for _t, _sa, _sb in _mov[:10]:
                for _a, _b in zip(_sa + [None] * len(_sb), _sb + [None] * len(_sa)):
                    if _a != _b:
                        _f = lambda x: ('—' if x is None else
                                        f'{x[0][-2:]}·{x[1]}·{x[2][:22]}'
                                        + (f'·{x[3]}' if x[3] else '') +
                                        ('' if x[4] == 'libre' else '·PAGO'))
                        print(f'    ~ {_t[:40]:42} {_f(_a)}  →  {_f(_b)}')
            for _t in _baj[:6]:
                print(f'    - {_t[:60]}')
            for _t in _alt[:6]:
                print(f'    + {_t[:60]}')
            if len(_alt) > 6 or len(_baj) > 6 or len(_mov) > 10:
                print('    … (recortado)')
        # La cobertura se compara sobre las funciones que NO se movieron: una
        # función trasladada (título en `_mov`) cambia de sede y con ella pierde
        # o gana los campos que son de la sede (sala, dirección). Eso no es
        # perder datos: es la corrección misma. Lo que sí es pérdida es que una
        # función quieta amanezca sin un campo que ayer tenía.
        # LO RETIRADO A PROPÓSITO no es pérdida (14 oct 2026): se le quita a la
        # copia de producción exactamente lo declarado en <fid>-quitar.json
        # (lib.quitados), y se compara parejo. Cualquier otra baja sigue frenando
        # UNA BAJA REGISTRADA NO ES PÉRDIDA (20 oct 2026, hallazgo de Onboarding):
        # una función que el registro de ids (<fid>-funciones-ids.json, que escribe
        # ensamblar.py) marcó `ausente`, `partida_en` o `fusionada_en` salió A
        # PROPÓSITO y con su porqué. Contarla obligaba a --forzar (MIDBO, «86 → 85»),
        # y un --forzar de rutina es el que un día tapa una pérdida de verdad. Se
        # descuenta de los dos lados; toda baja SIN registro sigue frenando.
        _rp = os.path.join(REPO, 'festivals', 'staging', f'{fid}-funciones-ids.json')
        _regf = (json.load(open(_rp, encoding='utf-8')).get('funciones') or {}) if os.path.exists(_rp) else {}
        _ids_nuevos = {f.get('id') for f in out['films'] if f.get('id')}
        _bajas = [f for f in viejo.get('films') or []
                  if f.get('id') and f['id'] not in _ids_nuevos
                  and any((_regf.get(f['id']) or {}).get(k) for k in ('ausente', 'partida_en', 'fusionada_en'))]
        for f in _bajas:
            print(f'    · baja registrada, no pérdida: {f.get("title", "")[:50]} ({f["id"]})')
        if _bajas:
            viejo = {**viejo, 'films': [f for f in viejo['films'] if f not in _bajas]}
        _qt = lib.quitados(fid)
        if _qt:
            for _f in viejo.get('films') or []:
                for _o in [_f] + (_f.get('film_list') or []):
                    for _t, _c in _qt:
                        if _o.get('title') == _t:
                            for _x in lib.RETIRABLES.get(_c, (_c,)):
                                _o.pop(_x, None)
        _movidos = {t for t, _a, _b in _mov}
        # …y también DENTRO de los programas (19 oct 2026, MIDBO): una obra que sale
        # de un programa a su propia función se cuenta en la lista del programa de
        # ayer y no en la función de hoy (que es «movida»): la cuenta pareja
        # excluye la obra movida en los dos lados, esté arriba o en un film_list
        _quietas = lambda fs: [{**f, 'film_list': [o for o in f['film_list'] if o.get('title') not in _movidos]}
                               if f.get('film_list') else f
                               for f in fs if f.get('title') not in _movidos]
        ca, cb = _cobertura(_quietas(viejo.get('films') or [])), _cobertura(_quietas(out['films']))
        perdidos = {k: (ca[k], cb[k]) for k in ca if cb[k] < ca[k]}
        menos_films = len(viejo.get('films') or []) - len(out['films'])
        # UNA SEDE QUE SE VACIÓ NO ES UNA SEDE PERDIDA (19 sep 2026). «Poniéndole
        # voz…» se movió de la Secretaría de la Mujer a Palogrande porque el
        # festival lo corrigió en IG y en el formulario; la Secretaría quedó sin
        # funciones y salió del build, y esta compuerta lo leyó como pérdida.
        # Contar sedes no distingue «se cayó una sede» de «se trasladó su única
        # función». La regla: una sede que desaparece es TRASLADO si todas las
        # obras que tenía siguen publicadas (en otra sede); es pérdida si con
        # ella se fue alguna obra.
        _titulos_nuevos = {f.get('title') for f in out['films']}
        _sedes_idas = set(viejo.get('venues') or {}) - set(out['venues'])
        _trasladadas = {v for v in _sedes_idas if all(
            f.get('title') in _titulos_nuevos
            for f in (viejo.get('films') or []) if f.get('venue') == v)}
        for v in sorted(_trasladadas):
            print(f'    · sede vaciada, no perdida: {v[:50]} (sus obras siguen, en otra sede)')
        menos_sedes = len(_sedes_idas - _trasladadas) - max(0, len(out['venues']) - len(viejo.get('venues') or {}))
        if (perdidos or menos_films > 0 or menos_sedes > 0) and not forzar:
            print(f'✗ publicar {fid} PERDERÍA datos que ya están en producción:')
            if menos_films > 0:
                print(f'    funciones: {len(viejo["films"])} → {len(out["films"])}')
            if menos_sedes > 0:
                print(f'    sedes: {len(viejo["venues"])} → {len(out["venues"])}')
            for k, (a, bb) in sorted(perdidos.items(), key=lambda x: x[1][0] - x[1][1], reverse=True)[:8]:
                print(f'    {k}: {a} → {bb}')
            print('  El build está ATRASADO respecto a producción: alguien arregló el JSON\n'
                  '  publicado y no volvió aguas arriba. Arreglá el build, o --forzar si de\n'
                  '  verdad querés perder eso.')
            _frena('pérdida contra producción')
        if perdidos and forzar:
            print('⚠ --forzar: se publican MENOS datos de los que había:', dict(perdidos))

    if ensayo:
        if _ENSAYO:
            print(f'✗ ensayo de {fid}: {len(_ENSAYO)} compuerta(s) frenarían la publicación:')
            for x in _ENSAYO:
                print('   ·', x)
        else:
            print(f'✓ ensayo de {fid}: publicar.py pasaría')
        return _ENSAYO
    json.dump(out, open(out_p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    kb = os.path.getsize(out_p) // 1024
    print(f'✓ {out_p}  {kb} KB · {len(out["films"])} funciones · {len(out["venues"])} sedes')
    if rep:
        print('  contrato aplicado:', dict(rep))
    sin_src = sum(1 for f in out['films'] if not f.get('_src'))
    print(f'  films sin _src: {sin_src}')
    # LOS IDS QUE NACIERON POR UN CAMBIO DOBLE (Juan, 18 oct 2026): visibles al
    # publicar, con la función vieja y la nueva — no solo en un registro
    for _x in b.get('_avisos_id') or []:
        print(f'  {_x}')
    return out


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if '--ensayo' in sys.argv:
        sys.exit(1 if publicar(sys.argv[1], ensayo=True) else 0)
    publicar(sys.argv[1], forzar='--forzar' in sys.argv)
