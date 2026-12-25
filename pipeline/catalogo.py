#!/usr/bin/env python3
"""catalogo.py — el catálogo único de obras: lectura, huella e invariantes.

Diseño en docs/CATALOGO-OBRAS.md (aprobado por Juan, 12 oct 2026). Este módulo
es la FASE 0: no construye el catálogo ni toca el pipeline; define cómo se lee,
cómo se reconoce una obra (huella) y los cinco invariantes que validate.py
vigila. Mientras catalogo/obras/ esté vacío, los guardianes pasan sin más; con
`autoprueba()` se demuestra que cada uno atrapa su caso roto (un guardián que
nunca falló no es de fiar).

    catalogo/obras/<id>.json     una obra por archivo
    catalogo/decisiones/w_*.json decisiones humanas (prioridad máxima)
    catalogo/fusiones.json       ids absorbidos → superviviente (nunca se borra)
    catalogo/procedencia/<id>.json  de dónde salió cada campo
"""
import glob
import io
import json
import os
import re
import secrets
import time

from lib import sinacento

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(REPO, 'catalogo')
_B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'          # Crockford: sin I, L, O, U
ID = re.compile(r'^w_[0-9A-HJKMNP-TV-Z]{12}$')
_ARTICULOS = {'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'the', 'a', 'an', 'o', 'os', 'as', 'le', 'les', 'il', 'der', 'die', 'das'}


# ── identidad ────────────────────────────────────────────────────────────────
def nuevo_id():
    """Opaco y ordenable por fecha (ULID recortado): 6 caracteres de tiempo + 6 al
    azar. Nunca se deriva del título: un título cambia, el id no."""
    t, s = int(time.time() * 1000), ''
    for _ in range(6):
        s = _B32[t % 32] + s
        t //= 32
    return 'w_' + s + ''.join(secrets.choice(_B32) for _ in range(6))


def huella(titulo):
    """La clave de CANDIDATURA de OpenRefine (fingerprint): minúsculas, sin
    tildes, sin puntuación, sin artículo inicial, tokens únicos y ordenados.
    Sirve para proponer coincidencias, NUNCA como identidad."""
    t = re.sub(r'[^a-z0-9 ]+', ' ', sinacento(titulo or '').lower())   # sinacento devuelve MAYÚSCULAS
    toks = t.split()
    # el artículo al principio («La niña santa») o al final, como lo catalogan
    # los archivos («Niña santa, La»)
    if len(toks) > 1 and toks[0] in _ARTICULOS:
        toks = toks[1:]
    if len(toks) > 1 and toks[-1] in _ARTICULOS:
        toks = toks[:-1]
    return ' '.join(sorted(set(toks)))


def apellido(director):
    """El apellido del primer director, para bloquear la comparación."""
    primero = re.split(r',| y | & |/', director or '')[0].strip()
    partes = sinacento(primero).lower().split()
    return partes[-1] if partes else ''


def misma_persona_larga(director, suyos):
    """Un nombre está ENTERO y EN ORDEN dentro del otro, desde el mismo primer nombre:
    «Isabella Cárdenas» en «Isabella Cárdenas Marín», «Ingrid Bonilla» en «Ingrid Paola
    Bonilla Rodríguez». No casan hermanos, ni «Andrés Jiménez Quintero» con «Andrés
    Quintero Campos» (24 nov 2026, dobles apellidos). Iniciales finales no cuentan."""
    for x in re.split(r',|;|/|&|\s(?:y|e|and)\s', director or ''):
        for y in suyos:
            a, b = ([t for t in re.findall(r'[a-z0-9]+', sinacento(n).lower()) if len(t) > 1] for n in (x, y))
            corto, largo = sorted((a, b), key=len)
            resto = iter(largo)
            if len(corto) > 1 and corto[0] == largo[0] and all(t in resto for t in corto):
                return True
    return False


# ── lectura ──────────────────────────────────────────────────────────────────
def obras(raiz=DIR):
    out = {}
    for p in sorted(glob.glob(os.path.join(raiz, 'obras', '*.json'))):
        o = json.load(io.open(p, encoding='utf-8'))
        out[o.get('id') or os.path.basename(p)[:-5]] = dict(o, _archivo=os.path.basename(p))
    return out


def no_es_obra(f):
    """Una función que no es (ni contiene) una obra: una actividad, o un programa
    que todavía no lista sus cortos (FICICA, 15 oct 2026: «muy pronto»). Su título
    es el del programa, no el de una película, y no entra al catálogo."""
    return f.get('type') == 'event' or (bool(f.get('is_programa')) and not f.get('film_list'))


def obras_de(f):
    """Las obras de una función: ella misma o las de su programa. Dentro de un
    EVENTO (inauguración, clausura, sala de VR) también hay obras (24 nov 2026: 83
    sin enlazar; «La última ronda en Venecia» conservaba su sinopsis larga en la
    noche inaugural de Al Este). Ahí cuenta la que trae dirección y año, o ya está
    enlazada: un taller o un videomapping no tienen año y no entran."""
    if f.get('type') == 'event':
        return [o for o in f.get('film_list') or [] if o.get('title') and o.get('type') != 'event'
                and (o.get('work_id') or (o.get('director') and o.get('year')))]
    if no_es_obra(f):
        return []
    return [o for o in (f.get('film_list') or [f]) if o.get('type') != 'event']


def _lista(raiz, nombre):
    p = os.path.join(raiz, nombre)
    return json.load(io.open(p, encoding='utf-8')) if os.path.exists(p) else []


# decisiones que no son un valor de la obra
SIN_VALOR = ('no-es', 'no-alta-tmdb', 'ficha-ok')


# UN ARCHIVO POR OBRA (25 nov 2026): con todas en decisiones.json, dos ramas que
# agregaban al final chocaban siempre, y BOGOSHORTS lo pasó de 3 MB. Este módulo es el
# único que sabe dónde viven; todos leen y escriben por aquí. `reemplaza` es una posición:
# en disco, dentro del archivo de su obra; en memoria, dentro de la lista entera.
SIN_OBRA = '_sin-obra'          # ficha-ok no es de una obra


def _nombre_dec(w):
    if w and not re.fullmatch(r'w_[A-Z0-9]+', w):
        raise ValueError(f'work_id inválido: {w!r}')
    return w or SIN_OBRA


def decisiones(raiz=DIR):
    if os.path.exists(os.path.join(raiz, 'decisiones.json')):
        raise ValueError('catalogo/decisiones.json ya no existe: cada obra tiene su archivo en '
                         'catalogo/decisiones/ (si vino de un merge, python3 pipeline/integrar.py lo reparte)')
    if glob.glob(os.path.join(raiz, 'obras', '*.json')) and not os.path.isdir(os.path.join(raiz, 'decisiones')):
        raise ValueError('falta catalogo/decisiones/: hay obras y ninguna decisión')
    out = []
    for p in sorted(glob.glob(os.path.join(raiz, 'decisiones', '*.json'))):
        with io.open(p, encoding='utf-8') as fh:
            xs = json.load(fh)
        for x in xs:
            if _nombre_dec(x['work_id']) != os.path.basename(p)[:-5]:
                raise ValueError(f'{os.path.basename(p)} trae una decisión de {x["work_id"]}')
        out += [dict(x, reemplaza=x['reemplaza'] + len(out)) if x.get('reemplaza') is not None else x for x in xs]
    return out


def archivos_decisiones(decs, raiz=DIR):
    """{ruta: texto | None} de lo que deja la lista en disco (None = se borra)."""
    por, lugar = {}, []
    for d in decs:
        xs = por.setdefault(_nombre_dec(d['work_id']), [])
        lugar.append((d['work_id'], len(xs)))
        xs.append(d)
    for xs in por.values():
        for i, d in enumerate(xs):
            if d.get('reemplaza') is not None:
                w, n = lugar[d['reemplaza']]
                if w != d['work_id']:
                    raise ValueError(f'{d["work_id"]} reemplaza una decisión de otra obra ({w})')
                xs[i] = dict(d, reemplaza=n)
    out = {os.path.join(raiz, 'decisiones', k + '.json'): json.dumps(v, ensure_ascii=False, indent=1) for k, v in por.items()}
    for p in glob.glob(os.path.join(raiz, 'decisiones', '*.json')):
        out.setdefault(p, None)
    return out


def escribir_decisiones(decs, raiz=DIR):
    """Solo toca los archivos que cambian → cuántos."""
    todo, n = archivos_decisiones(decs, raiz), 0
    os.makedirs(os.path.join(raiz, 'decisiones'), exist_ok=True)
    for p, t in todo.items():
        if t is None:
            os.remove(p)
        else:
            if os.path.exists(p):
                with io.open(p, encoding='utf-8') as fh:
                    if fh.read() == t:
                        continue
            with io.open(p, 'w', encoding='utf-8') as fh:
                fh.write(t)
        n += 1
    return n


def fusiones(raiz=DIR):
    return _lista(raiz, 'fusiones.json')


def redirige(work_id, fus):
    """El id vigente de una obra, siguiendo las fusiones (una cadena A→B→C)."""
    m, vistos = {f['absorbido']: f['superviviente'] for f in fus}, set()
    while work_id in m and work_id not in vistos:
        vistos.add(work_id)
        work_id = m[work_id]
    return work_id


def indice(obs):
    """(festival, huella) → work_ids, y tmdb → work_ids: para resolver miles de
    presentaciones sin recalcular la huella de cada obra cada vez."""
    por_h, por_t = {}, {}
    for wid, o in obs.items():
        hs = {huella(o['titulo_original'])} | {huella(a['titulo']) for a in o.get('aliases') or []}
        for fid in o.get('presentaciones') or []:
            for h in hs:
                por_h.setdefault((fid, h), set()).add(wid)
        t = (o.get('xref') or {}).get('tmdb')
        if t:
            por_t.setdefault(t, set()).add(wid)
    return por_h, por_t


def obra_de(obs, fid, titulo, tmdb=None, ix=None, director=''):
    """El work_id de una obra de un festival: la que lo lista en sus
    presentaciones y cuyo título (original o alias) tiene la misma huella; o la
    que lleva su tmdb. Ninguna o más de una → None (no se adivina)."""
    por_h, por_t = ix or indice(obs)
    hits = por_h.get((fid, huella(titulo))) or (por_t.get(tmdb) if tmdb else None) or set()
    # dos obras del MISMO festival con la misma huella («La Bestia» y «Bestia»,
    # Anibia 2026: el artículo inicial no cuenta): desempata su tmdb, si lo hay
    if len(hits) > 1 and tmdb:
        hits = hits & (por_t.get(tmdb) or set())
    # o su dirección: dos «The End» en TIFF (Pelechian y Lindroth von Bahr, 23 nov 2026)
    elif len(hits) > 1 and apellido(director):
        hits = {w for w in hits if apellido(director) in {apellido(d) for d in obs[w].get('directores') or []}}
    return next(iter(hits)) if len(hits) == 1 else None


def reconocer(obs, titulo, director='', anio=None, duracion=None, excluir=None):
    """Una obra que llega de un festival NUEVO → (work_id, 'coincide') o (None, None).
    Las reglas del constructor (§4.1), más el mismo nombre con más o menos apellidos
    (`misma_persona_larga`), que el constructor todavía no aplica: misma huella de título (original
    o alias) Y mismo apellido de director Y año ±1; o, si a un lado le falta
    director, la huella corroborada por año ±1 o duración ±3. Más de una obra
    posible = no se adivina. `excluir` deja fuera un festival (para probar
    contra lo publicado sin verse a sí mismo)."""
    h, ap = huella(titulo), apellido(director)
    if not h:
        return None, None
    hits, largos = set(), set()   # largos: la misma persona con más o menos apellidos, si nadie casa exacto
    for wid, o in obs.items():
        pres = [p for p in o.get('presentaciones') or [] if p != excluir]
        if not pres:
            continue
        if h not in {huella(o['titulo_original'])} | {huella(a['titulo']) for a in o.get('aliases') or []}:
            continue
        a_ok = anio is None or o.get('anio') is None or abs(anio - o['anio']) <= 1
        aps = {apellido(d) for d in o.get('directores') or []}
        if ap and aps - {''}:
            if a_ok and ap in aps:
                hits.add(wid)
            elif a_ok and misma_persona_larga(director, o.get('directores') or []):
                # con más o menos apellidos, la duración no puede contradecir
                ds = [v['duracion_min'] for v in o.get('versiones') or [] if v.get('duracion_min')]
                if not (duracion and ds) or any(abs(d - duracion) <= 3 for d in ds):
                    largos.add(wid)
        elif (anio and o.get('anio') and abs(anio - o['anio']) <= 1) or \
                (duracion and any(v.get('duracion_min') and abs(v['duracion_min'] - duracion) <= 3
                                  for v in o.get('versiones') or [])):
            hits.add(wid)
    if largos and any(not misma_persona_larga(director, obs[w].get('directores') or []) for w in hits):   # no se adivina
        return None, None
    hits = hits or largos
    return (hits.pop(), 'coincide') if len(hits) == 1 else (None, None)


def homonimas_sin_corroborar(obs, titulo, director='', anio=None, duracion=None, excluir=None):
    """Las obras del almacén con la MISMA huella de título que `reconocer` no
    pudo dar por iguales porque a la obra que llega le falta con qué
    corroborar: sin director, y el año o la duración (si vienen) no
    alcanzaron. No se adivina —un título solo cuelga homónimos (lección
    Tribeca)—, pero tampoco se calla: quien monta lo ve y declara el director
    (Moravia, 1 dic 2026: «La creciente» y «El silencio de los palafitos»
    llegaron sin director y estaban guardadas; «La creciente» traía 120 min,
    la casilla de la función, y la obra dura 89)."""
    if (director or '').strip():
        return []
    if reconocer(obs, titulo, director, anio, duracion, excluir)[0]:
        return []
    h = huella(titulo)
    if not h:
        return []
    return [wid for wid, o in obs.items()
            if [p for p in o.get('presentaciones') or [] if p != excluir]
            and h in {huella(o['titulo_original'])} | {huella(a['titulo']) for a in o.get('aliases') or []}]


def enlazar(d, fid, obs, ix=None):
    """Pone `work_id` a cada obra del festival (también las de un programa de
    cortos; las actividades no). Devuelve los títulos que no resolvieron: obras
    nuevas que el catálogo todavía no tiene (catalogo_construir.py --escribir)."""
    ix = ix or indice(obs)
    faltan = []
    for f in d.get('films', []):
        # en un evento se prueba también la que no trae año: si el festival ya la
        # lista en otra función, es la misma; si no aparece, no falta (puede no ser obra)
        propias = obras_de(f)
        for o in ((f.get('film_list') or []) if f.get('type') == 'event' else propias):
            if o.get('type') == 'event' or not o.get('title') or (f.get('type') == 'event' and not o.get('director')):
                continue
            # un renombre (`titulos_anteriores`, PR #1040) sigue siendo la misma
            # obra: «También nuestra» → «También nosotras» (FICPA, 13 oct)
            # LA IDENTIDAD YA DADA (24 nov 2026): si trae su id, es esa obra —salvo que la
            # dirección diga otra cosa (dos obras del mismo título que se acaban de separar)
            ya = o.get('work_id')
            if ya in obs and fid in (obs[ya].get('presentaciones') or []):
                aps = {apellido(x) for x in obs[ya].get('directores') or []} - {''}
                suyos = {huella(t) for t in [obs[ya]['titulo_original']] + [x['titulo'] for x in obs[ya].get('aliases') or []]}
                if huella(o['title']) in suyos and (not aps or not apellido(o.get('director') or '') or apellido(o['director']) in aps):
                    continue
            w = next((x for x in (obra_de(obs, fid, t, o.get('tmdb_id'), ix, o.get('director') or '')
                                  for t in [o['title']] + list(o.get('titulos_anteriores') or [])) if x), None)
            if w:
                o['work_id'] = w
            elif ya in obs and fid in (obs[ya].get('presentaciones') or []):
                continue                          # no se pierde la identidad por no reconocer el texto
            else:
                o.pop('work_id', None)
                if any(o is x for x in propias) and (f.get('type') != 'event' or o.get('year')):
                    faltan.append(o['title'])
    return faltan


def heredar_ids(nuevo, viejo):
    """Un rearmado llega sin `work_id`: los toma de lo ya publicado cuando la función es
    inequívocamente la misma (24 nov 2026). Si solo cambió el texto de UNA obra de esa
    función y la dirección coincide, sigue siendo la misma. Devuelve cuántos heredó."""
    def fn(f):
        return (f.get('day'), f.get('time'), f.get('venue'), f.get('sala'))

    def items(f):
        return [o for o in (f.get('film_list') or [f]) if isinstance(o, dict) and o.get('title')]
    por_id, por_fn = {}, {}
    for f in (viejo or {}).get('films') or []:
        if f.get('id'):
            por_id.setdefault(f['id'], []).append(f)
        por_fn.setdefault(fn(f), []).append(f)
    n = 0
    for f in (nuevo or {}).get('films') or []:
        c = por_id.get(f.get('id')) if f.get('id') else None
        if not c and all(fn(f)[:3]):
            c = por_fn.get(fn(f))
        if not c or len(c) != 1:
            continue
        v = [o for o in items(c[0]) if o.get('work_id')]
        faltan = []
        for o in items(f):
            if o.get('work_id'):
                continue
            hs = [x for x in v if huella(x['title']) == huella(o['title']) and (not apellido(x.get('director') or '') or not apellido(o.get('director') or '')
                                                                                or apellido(x['director']) == apellido(o['director']))]
            if len({x['work_id'] for x in hs}) == 1:
                o['work_id'] = hs[0]['work_id']
                n += 1
            elif not hs:
                faltan.append(o)
        ya = {o.get('work_id') for o in items(f)}
        libres = [x for x in v if x['work_id'] not in ya]
        if len(faltan) == 1 and len({x['work_id'] for x in libres}) == 1 and apellido(faltan[0].get('director') or '') \
                and apellido(faltan[0]['director']) == apellido(libres[0].get('director') or ''):
            faltan[0]['work_id'] = libres[0]['work_id']
            n += 1
    return n


# ── los cinco invariantes (funciones puras: datos → lista de problemas) ───────
def xref_repetido(obs):
    """Un tmdb / imdb / wikidata pertenece a UNA obra (regla distinct values de
    Wikidata). Dos obras con el mismo es un duplicado sin fusionar."""
    visto, prob = {}, []
    for wid, o in obs.items():
        for k, v in (o.get('xref') or {}).items():
            if v in (None, ''):
                continue
            clave = (k, v)
            if clave in visto:
                prob.append(f'{k}={v} en {visto[clave]} y en {wid}')
            visto[clave] = wid
    return prob


def duracion_en_obra(obs):
    """La duración es de la VERSIÓN, no de la obra (EN 15907 la saca del Work a
    propósito): una obra con duración suelta elige un número «verdadero» que no
    existe —Llueve sobre Babel: 111, 113 y 120 min en cuatro festivales—."""
    return [f'{wid}: «{k}» en la obra (va en versiones[])' for wid, o in obs.items()
            for k in ('duracion_min', 'duration', 'duracion', 'runtime') if k in o]


def decision_pisada(obs, decs):
    """Ningún valor de la obra contradice una decisión humana vigente. Es la
    cicatriz «arreglo aguas abajo se pierde»: una regeneración no la deshace."""
    reemplazadas = {d.get('reemplaza') for d in decs if d.get('reemplaza') is not None}
    prob = []
    for i, d in enumerate(decs):
        if i in reemplazadas or d['campo'] in SIN_VALOR or 'valor' not in d:
            continue
        o = obs.get(d['work_id'])
        if o is None:
            prob.append(f'decisión {i}: la obra {d["work_id"]} no existe')
            continue
        actual = o
        for parte in d['campo'].split('.'):
            actual = actual.get(parte) if isinstance(actual, dict) else None
        if actual != d['valor']:
            prob.append(f'{d["work_id"]}.{d["campo"]}: la obra dice {actual!r}, la decisión del {d["fecha"]} dice {d["valor"]!r}')
    return prob


def presentacion_sin_obra(festivales, obs, fus, exigir=False):
    """Toda obra de un festival apunta a una obra vigente del catálogo
    (`work_id`), directo o por fusión. Hasta la fase 3 el campo no existe en los
    festivales: `exigir=False` solo revisa los que YA lo llevan."""
    prob = []
    for fid, d in festivales.items():
        for f in d.get('films', []):
            for o in obras_de(f):
                w = o.get('work_id')
                if w is None:
                    if exigir:
                        prob.append(f'{fid}: «{o.get("title")}» sin work_id')
                    continue
                if redirige(w, fus) not in obs:
                    prob.append(f'{fid}: «{o.get("title")}» apunta a {w}, que no existe')
    return prob


def candidatos_abiertos(raiz=DIR):
    """Un onboarding no publica con pares de obras sin resolver: un candidato es
    una pregunta para Juan, no una respuesta."""
    return [f'{c.get("a")} ~ {c.get("b")}: {c.get("por_que", "")}'
            for c in _lista(raiz, 'candidatos.json') if not c.get('resuelto')]


def ids_validos(obs):
    return [f'{wid}: id con forma inválida' for wid in obs if not ID.match(wid)] + \
           [f'{o["_archivo"]}: el archivo no se llama como su id' for wid, o in obs.items()
            if o.get('_archivo') and o['_archivo'] != f'{wid}.json']


# ── el dato que no viaja (14 oct 2026) ──────────────────────────────────────
# El catálogo existe para que lo que un festival ya resolvió llegue al siguiente
# (§5 del diseño), y la fase 3b solo hizo viajar el id de TMDB: La paga salió
# «Drama» en Cinemancia 2025 y vacía en FILCMAR y MUBI, y nadie lo vio. Esto
# cuenta, por campo, las presentaciones VACÍAS de una obra que otro festival
# nuestro SÍ publicó con ese campo. El techo es lo medido: el guardián
# falla si sube (un montaje nuevo que no heredó) y avisa si baja (bajar el techo:
# es un trinquete, la deuda solo se achica).
# `poster` subió de 26 a 44 el mismo 14 oct al dejar de contar un fotograma
# como afiche (_tiene): no empeoró nada, se mide lo que es.
# 15 oct 2026, BHFF: subieron genre, synopsis, director, poster y lbSlug SIN que
# BHFF tuviera esos huecos (su único hueco propio es un title_en): BHFF trae
# datos que festivales viejos no tenían, y al compartir obras deja a la vista
# huecos que ya existían en ellos. El trinquete no distingue «el nuevo no
# heredó» de «el nuevo es más completo» — por eso, abajo, el techo por festival.
CAMPOS_QUE_VIAJAN = ('genre', 'title_en', 'synopsis', 'synopsis_en', 'year',
                     'country', 'duration', 'director', 'poster', 'lbSlug')
# POR FESTIVAL (15 oct 2026). Un techo GLOBAL dejaba que un montaje nuevo con
# huecos (BHFF) obligara a subirlo, y al subirlo tapaba cualquier retroceso de
# otro festival. Cada festival tiene el suyo en catalogo/techo.json; uno que no
# está ahí tiene techo 0: entrar con huecos se declara a propósito midiendo
# (`python3 pipeline/catalogo.py --medir <fest>`), y ese número queda en el diff.
TECHO_ARCHIVO = os.path.join(DIR, 'techo.json')


def techo(archivo=TECHO_ARCHIVO):
    """{festival: {campo: n}} — lo medido por festival; lo que falta es 0."""
    return json.load(io.open(archivo, encoding='utf-8')) if os.path.exists(archivo) else {}


def _tiene(o, campo):
    """Un fotograma 16:9 (posterSource `editorial`) no es un afiche: ni cuenta
    como que la obra lo tiene ni viaja (14 oct 2026, «Acto de ver»)."""
    if campo == 'poster':
        return bool(o.get('poster')) and o.get('posterSource') != 'editorial'
    return bool(o.get(campo))


def dato_que_no_viaja(festivales):
    """{campo: [(festival, título), …]} — presentaciones vacías en un campo que
    otra presentación de la misma obra (mismo work_id) sí tiene."""
    por_obra = {}
    for fid, d in festivales.items():
        for f in (d or {}).get('films', []):
            for o in obras_de(f):
                if o.get('work_id'):
                    por_obra.setdefault(o['work_id'], []).append((fid, o))
    huecos = {c: [] for c in CAMPOS_QUE_VIAJAN}
    for regs in por_obra.values():
        if len(regs) < 2:
            continue
        for c in CAMPOS_QUE_VIAJAN:
            if any(_tiene(o, c) for _, o in regs):
                huecos[c] += [(fid, o.get('title')) for fid, o in regs if not _tiene(o, c)]
    return huecos


def _por_festival(festivales):
    """{festival: {campo: n}} — el hueco medido, contado por festival."""
    h = {}
    for c, v in dato_que_no_viaja(festivales).items():
        for fid, _ in v:
            h.setdefault(fid, {}).setdefault(c, 0)
            h[fid][c] += 1
    return h


def techo_superado(festivales, tope=None):
    """Los (festival, campo) cuyo hueco pasa SU techo → problemas (vacía = sano).
    El techo de un festival no cubre a otro."""
    tope = techo() if tope is None else tope
    regs = dato_que_no_viaja(festivales)
    out = []
    for fid, cs in sorted(_por_festival(festivales).items()):
        for c, n in sorted(cs.items()):
            t = (tope.get(fid) or {}).get(c, 0)
            if n > t:
                ej = [tt for f, tt in regs[c] if f == fid][-3:]
                out.append(f'{fid} · {c}: {n} > techo {t} (p. ej. ' + ', '.join(f'«{x}»' for x in ej) + ')')
    return out


def techo_holgado(festivales, tope=None):
    """Los (festival, campo) que bajaron de su techo: hay que bajarlo (trinquete)."""
    tope = techo() if tope is None else tope
    h = _por_festival(festivales)
    return [f'{fid} · {c} {(h.get(fid) or {}).get(c, 0)} < {t}'
            for fid, cs in sorted(tope.items()) for c, t in sorted(cs.items())
            if (h.get(fid) or {}).get(c, 0) < t]


def medir(festivales, solo=None, archivo=TECHO_ARCHIVO):
    """Escribe el techo. Sin `solo`, SOLO BAJA (el trinquete). Con `solo`, fija
    lo medido de esos festivales aunque suba: entrar con huecos a propósito."""
    actual, h = techo(archivo), _por_festival(festivales)
    nuevo = {}
    for fid in sorted(set(actual) | set(h)):
        med, viejo = h.get(fid) or {}, actual.get(fid) or {}
        if solo and fid in solo:
            cs = med
        else:
            cs = {c: min(t, med.get(c, 0)) for c, t in viejo.items()}
        cs = {c: n for c, n in sorted(cs.items()) if n}
        if cs:
            nuevo[fid] = cs
    io.open(archivo, 'w', encoding='utf-8').write(
        '{\n' + ',\n'.join(f' {json.dumps(f)}: {json.dumps(cs, ensure_ascii=False)}'
                            for f, cs in nuevo.items()) + '\n}\n')
    return nuevo


# ── autoprueba: cada invariante atrapa su caso roto ──────────────────────────
def fusiones_invalidas(obs, fus):
    """Cada fusión termina en una obra vigente, sin ciclos, y lo absorbido ya no
    es obra (24 dic 2026: una fusión en ciclo o a un id inexistente pasaba todo
    validate.py; `redirige` corta el ciclo en silencio)."""
    m, prob = {f.get('absorbido'): f.get('superviviente') for f in fus}, []
    for a in m:
        w, vistos = a, []
        while w in m and w not in vistos:
            vistos.append(w)
            w = m[w]
        if w in vistos:
            prob.append(f'{a}: fusión en ciclo ({" → ".join(vistos + [w])})')
        elif w not in obs:
            prob.append(f'{a}: la fusión termina en {w}, que no es una obra')
        if a in obs:
            prob.append(f'{a}: absorbida en una fusión pero sigue como obra')
    return prob


def presentaciones_desfasadas(festivales, obs):
    """`presentaciones` de cada obra = los festivales que la enlazan, ni más ni
    menos; y ninguna obra sin festival (24 dic 2026: una obra huérfana o una
    presentación fantasma solo las veía catalogo_construir.py --comprobar, que no
    corre en el CI)."""
    reales = {}
    for fid, d in festivales.items():
        for f in d.get('films', []):
            for o in obras_de(f):
                if o.get('work_id'):
                    reales.setdefault(o['work_id'], set()).add(fid)
    prob = []
    for wid, o in obs.items():
        dice, hay = set(o.get('presentaciones') or []), reales.get(wid, set())
        if not hay:
            prob.append(f'{wid}: ningún festival la enlaza (obra huérfana)')
        elif dice != hay:
            prob.append(f'{wid}: presentaciones {sorted(dice)} pero la enlazan {sorted(hay)}')
    return prob


def procedencia_faltante(obs, raiz=DIR):
    """Toda obra tiene su procedencia y toda procedencia su obra."""
    proc = {os.path.basename(p)[:-5] for p in glob.glob(os.path.join(raiz, 'procedencia', 'w_*.json'))}
    return [f'{w}: sin procedencia/{w}.json' for w in sorted(set(obs) - proc)] + \
           [f'procedencia/{w}.json: sin obra' for w in sorted(proc - set(obs))]


def _contra(v, s, raiz, ruta, prob):
    """Un subconjunto de JSON Schema (lo que usa esquema.json): $ref, type, enum,
    required, additionalProperties false, properties, items, pattern, minLength,
    minimum, maximum, not/anyOf/required. Sin dependencias: el CI no tiene jsonschema."""
    if '$ref' in s:
        s = raiz['$defs'][s['$ref'].split('/')[-1]]
    T = {'string': str, 'integer': int, 'array': list, 'object': dict, 'null': type(None), 'number': (int, float), 'boolean': bool}
    if 'type' in s:
        ts = s['type'] if isinstance(s['type'], list) else [s['type']]
        if not any(isinstance(v, T[t]) and not (t in ('integer', 'number') and isinstance(v, bool)) for t in ts):
            return prob.append(f'{ruta}: {type(v).__name__}, se espera {"/".join(ts)}')
    if 'enum' in s and v not in s['enum']:
        prob.append(f'{ruta}: {v!r} fuera de {s["enum"]}')
    if isinstance(v, str):
        if 'pattern' in s and not re.search(s['pattern'], v):
            prob.append(f'{ruta}: {v!r} no cumple {s["pattern"]}')
        if len(v) < s.get('minLength', 0):
            prob.append(f'{ruta}: vacío')
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        if v < s.get('minimum', v) or v > s.get('maximum', v):
            prob.append(f'{ruta}: {v} fuera de rango')
    if isinstance(v, dict):
        for k in s.get('required', []):
            if k not in v:
                prob.append(f'{ruta}: falta «{k}»')
        P = s.get('properties', {})
        for k, x in v.items():
            if k in P:
                _contra(x, P[k], raiz, f'{ruta}.{k}', prob)
            elif s.get('additionalProperties') is False:
                prob.append(f'{ruta}: campo «{k}» fuera del esquema')
        prohibidos = [r for a in (s.get('not') or {}).get('anyOf', []) for r in a.get('required', [])]
        for k in prohibidos:
            if k in v:
                prob.append(f'{ruta}: «{k}» no va en este nivel')
    if isinstance(v, list) and 'items' in s:
        for i, x in enumerate(v):
            _contra(x, s['items'], raiz, f'{ruta}[{i}]', prob)
    return prob


def fuera_de_esquema(obs, raiz=DIR):
    """Cada obra contra catalogo/esquema.json (24 dic 2026: nadie lo leía y 1.647
    obras no lo cumplían)."""
    esq = json.load(io.open(os.path.join(raiz, 'esquema.json'), encoding='utf-8'))
    prob = []
    for wid, o in obs.items():
        _contra({k: v for k, v in o.items() if not k.startswith('_')}, {'$ref': '#/$defs/obra'}, esq, wid, prob)
    return prob


def autoprueba():
    """Cebos en memoria (prefijo zzz, nunca en disco: un cebo en disco pisó un
    crudo real una vez). Devuelve la lista de invariantes CIEGOS: vacía = sanos."""
    a, b = 'w_000000ZZZ001', 'w_000000ZZZ002'
    sana = {a: {'id': a, 'titulo_original': 'zzz', 'directores': ['zzz'], 'xref': {'tmdb': 1}}}
    ciegos = []
    if xref_repetido(sana) or not xref_repetido({**sana, b: {'id': b, 'xref': {'tmdb': 1}}}):
        ciegos.append('xref_repetido')
    if duracion_en_obra(sana) or not duracion_en_obra({a: {**sana[a], 'duracion_min': 90}}):
        ciegos.append('duracion_en_obra')
    dec = [{'work_id': a, 'campo': 'xref.tmdb', 'valor': 1, 'motivo': 'zzz', 'fecha': '2026-10-12'}]
    if decision_pisada(sana, dec) or not decision_pisada(sana, [dict(dec[0], valor=2)]):
        ciegos.append('decision_pisada')
    fest_ok = {'zzz-2026': {'films': [{'title': 'zzz', 'work_id': a}]}}
    fest_mal = {'zzz-2026': {'films': [{'title': 'zzz', 'work_id': b}]}}
    fus = [{'absorbido': b, 'superviviente': a, 'fecha': '2026-10-12', 'motivo': 'zzz'}]
    if presentacion_sin_obra(fest_ok, sana, []) or not presentacion_sin_obra(fest_mal, sana, []) \
            or presentacion_sin_obra(fest_mal, sana, fus):
        ciegos.append('presentacion_sin_obra')
    if ids_validos(sana) or not ids_validos({'zzz': {}}):
        ciegos.append('ids_validos')
    if huella('La niña santa') != huella('Niña Santa, La') or huella('Rose') == huella('Rosa'):
        ciegos.append('huella')
    _w = 'w_000000ZZZ003'
    _f = {'zzz-2025': {'films': [{'title': 'zzz', 'work_id': _w, 'genre': 'Drama'}]},
          'zzz-2026': {'films': [{'title': 'zzz', 'work_id': _w}]}}
    if not techo_superado(_f, {}) or techo_superado(_f, {'zzz-2026': {'genre': 1}}) \
            or techo_superado({'zzz-2026': _f['zzz-2026']}, {}) \
            or not techo_superado(_f, {'zzz-2025': {'genre': 1}}):  # el techo ajeno no cubre
        ciegos.append('techo_superado')
    if techo_holgado(_f, {'zzz-2026': {'genre': 1}}) or not techo_holgado(_f, {'zzz-2026': {'genre': 2}}):
        ciegos.append('techo_holgado')
    if not ID.match(nuevo_id()):
        ciegos.append('nuevo_id')
    _fz = lambda a_, s_: {'absorbido': a_, 'superviviente': s_}
    if fusiones_invalidas(sana, [_fz(b, a)]) or not fusiones_invalidas(sana, [_fz(b, _w), _fz(_w, b)]) \
            or not fusiones_invalidas(sana, [_fz(b, _w)]) or not fusiones_invalidas(sana, [_fz(a, a)]):
        ciegos.append('fusiones_invalidas')
    _o = {a: dict(sana[a], presentaciones=['zzz-2026'])}
    if presentaciones_desfasadas(fest_ok, _o) or not presentaciones_desfasadas({}, _o) \
            or not presentaciones_desfasadas(fest_ok, {a: dict(sana[a], presentaciones=['zzz-2026', 'zzz-2025'])}):
        ciegos.append('presentaciones_desfasadas')
    _e = {'$defs': {'obra': {'type': 'object', 'additionalProperties': False, 'required': ['id'],
                             'properties': {'id': {'type': 'string', 'pattern': '^w_'}}}}}
    _ok = lambda o_: _contra(o_, {'$ref': '#/$defs/obra'}, _e, 'zzz', [])
    if _ok({'id': a}) or not _ok({'id': a, 'zzz': 1}) or not _ok({'id': 'x'}) or not _ok({}):
        ciegos.append('fuera_de_esquema')
    return ciegos


if __name__ == '__main__':
    import sys
    if '--medir' in sys.argv:
        _solo = [a for a in sys.argv[1:] if not a.startswith('--')]
        _fs = {os.path.basename(p)[:-5]: json.load(io.open(p, encoding='utf-8'))
               for p in glob.glob(os.path.join(REPO, 'festivals', '*.json'))}
        _n = medir(_fs, set(_solo) or None)
        print(f'✓ catalogo/techo.json — {len(_n)} festivales con hueco'
              + (f' · fijado: {", ".join(_solo)}' if _solo else ' · solo bajó'))
        sys.exit(0)
    c = autoprueba()
    print('✗ invariantes ciegos: ' + ', '.join(c) if c else '✓ los invariantes del catálogo atrapan sus cebos')
