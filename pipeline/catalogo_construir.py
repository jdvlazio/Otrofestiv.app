#!/usr/bin/env python3
"""catalogo_construir.py — fase 1 del catálogo único (docs/CATALOGO-OBRAS.md).

MODO SIMULACIÓN por defecto: lee los 32 festivales publicados, agrupa sus obras
y escribe INFORMES en una carpeta de trabajo (--salida), nunca en catalogo/.
Nada se publica ni se fusiona solo.

El reconocimiento tiene TRES salidas (EIDR / DAMA-DMBOK):
  · COINCIDE   — mismo tmdb_id o slug de Letterboxd; o misma huella de título + mismo apellido de
                 director + año ±1 (o año ausente en uno de los dos lados).
  · CANDIDATO  — va a Juan: misma huella y una fuente sin director; o mismo
                 director y año con título parecido (≥ 0,85, traducciones/akas);
                 o misma huella y director pero años a más de 1 de distancia.
  · NO COINCIDE — todo lo demás (homónimos, remakes).
Un candidato NUNCA se une solo: queda en candidatos.json hasta que Juan decida.

    python3 pipeline/catalogo_construir.py --salida <carpeta>
    TMDB_API_KEY=… python3 pipeline/catalogo_construir.py --escribir
    python3 pipeline/catalogo_construir.py --comprobar   # ¿está al día? no escribe

--escribir (fase 3) materializa catalogo/obras/, procedencia/ y decisiones/.
Re-correrlo es idempotente: cada grupo conserva el id de la obra que ya lo
contenía (catalogo.obra_de), y las decisiones ya guardadas mandan.
"""
import datetime
import difflib
import glob
import io
import json
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalogo  # noqa: E402
from catalogo import huella, apellido  # noqa: E402
from sinopsis_unicas import defectos as _defectos  # noqa: E402  (una defectuosa, solo si no hay otra)
from lib import sinacento, banderas, tmdb_ficha  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UMBRAL = 0.85


def registros():
    """Cada obra publicada, con su festival. Las de dentro de los programas de
    cortos también; las actividades no."""
    out, fus = [], catalogo.fusiones()
    for p in sorted(glob.glob(f'{REPO}/festivals/*.json')):
        fid = os.path.basename(p)[:-5]
        try:
            d = json.load(io.open(p, encoding='utf-8'))
        except Exception:
            continue
        for f in d.get('films', []):
            for o in catalogo.obras_de(f):
                if not o.get('title'):
                    continue
                dur = re.match(r'\d+', str(o.get('duration') or ''))
                anio = o.get('year')
                out.append({'wid': catalogo.redirige(o['work_id'], fus) if o.get('work_id') else None,
                            'fest': fid, 'titulo': o['title'], 'director': (o.get('director') or '').strip(),
                            'anio': int(anio) if str(anio or '').isdigit() else None,
                            'duracion': int(dur.group()) if dur else None,
                            'pais': o.get('country'), 'tmdb': o.get('tmdb_id'),
                            'lb': o.get('lbSlug') if re.fullmatch(r'[a-z0-9-]+', str(o.get('lbSlug') or '')) else None,   # «⚠️ LB PENDIENTE» no es un slug
                            'poster': o.get('poster'), 'posterSource': o.get('posterSource'),
                            'sinopsis': o.get('synopsis'),
                            'sinopsis_en': o.get('synopsis_en'), 'title_en': o.get('title_en'),
                            'genero': (o.get('genre') or '').strip() or None,
                            'anteriores': list(o.get('titulos_anteriores') or [])})
    return out


class Uniones:
    """Grupos de registros. Dos candados, sobre el GRUPO entero (no sobre el par, que
    se esquiva con un tercero): los declarados aparte nunca quedan juntos, y dos
    obras que ya tienen identidad distinta solo las junta una persona."""
    def __init__(self, n, wids=None, aparte=()):
        self.p = list(range(n))
        self.w = [{w} if w else set() for w in (wids or [None] * n)]
        self.m = [{i} for i in range(n)]
        self.x = [set() for _ in range(n)]
        for a, b in aparte:
            self.x[a].add(b)
            self.x[b].add(a)

    def raiz(self, i):
        while self.p[i] != i:
            self.p[i] = self.p[self.p[i]]
            i = self.p[i]
        return i

    def vetado(self, a, b):
        a, b = self.raiz(a), self.raiz(b)
        return a != b and bool(self.x[a] & self.m[b])

    def choca(self, a, b):
        """¿Unirlos juntaría dos obras que ya tienen identidad distinta?"""
        a, b = self.w[self.raiz(a)], self.w[self.raiz(b)]
        return bool(a and b and a != b)

    def une(self, a, b):
        """→ False si está vetado."""
        a, b = self.raiz(a), self.raiz(b)
        if a == b:
            return True
        if self.vetado(a, b):
            return False
        self.p[a] = b
        self.w[b] |= self.w[a]
        self.m[b] |= self.m[a]
        self.x[b] |= self.x[a]
        return True


def _anio_ok(a, b):
    return a is None or b is None or abs(a - b) <= 1


def _identidad():
    p = os.path.join(REPO, 'catalogo', 'revision-fase2.json')
    return json.load(io.open(p, encoding='utf-8')).get('identidad', []) if os.path.exists(p) else []


def _miembros(R, x):
    """Los registros de una declaración: [work_id] · [festival, título] · [festival, título, dirección]."""
    if len(x) == 1:
        w = catalogo.redirige(x[0], catalogo.fusiones())     # ya fusionada: la que sobrevivió
        return [i for i, r in enumerate(R) if r.get('wid') == w]
    return [i for i, r in enumerate(R) if (r['fest'], r['titulo']) == (x[0], x[1])
            and (len(x) < 3 or apellido(r['director']) == apellido(x[2]))]


def construir(R):
    """Grupos de registros que son la misma obra, y los pares que debe mirar una persona.

    0. LA IDENTIDAD YA DADA (24 nov 2026, revisión senior): el work_id publicado manda.
    Antes se reagrupaba todo por título y dirección en cada corrida: una letra cambiada
    partía la obra en un id nuevo y su decisión dejaba de aplicarle. Separar o juntar
    obras con identidad propia exige declararlo en catalogo/revision-fase2.json."""
    for r in R:
        r['_h'], r['_ap'] = huella(r['titulo']), apellido(r['director'])
    decl, aparte, juntas, no_es = _identidad(), set(), [], []
    for d in decl:
        ia, ib = _miembros(R, d['a']), _miembros(R, d['b'])
        if not ia or not ib:
            sys.exit(f'✗ decisión de identidad sobre una obra que no está publicada: {d["a"]} / {d["b"]}')
        if d['misma']:
            juntas += [(ia[0], x) for x in ia[1:] + ib]
        else:
            aparte |= {(x, y) for x in ia for y in ib if x != y}
            no_es.append((ia[0], ib[0]))
    U, candidatos = Uniones(len(R), [r.get('wid') for r in R], aparte), []

    def une(i, j, por, debil=False):
        if U.raiz(i) == U.raiz(j):
            return
        # sin dirección en un lado, no puede servir de puente entre dos direcciones
        ap = lambda k: {R[m]['_ap'] for m in U.m[U.raiz(k)]} - {''}
        if U.vetado(i, j):
            return                                # declarado: no se vuelve a preguntar
        if U.choca(i, j):
            candidatos.append((i, j, 'dos obras con identidad propia: ' + por))
        elif debil and (not ap(i) or not ap(j)) and (U.x[U.raiz(i)] or U.x[U.raiz(j)]):
            candidatos.append((i, j, 'sin dirección, y ese título es de dos obras declaradas distintas: ' + por))
        elif debil and ap(i) and ap(j) and not ap(i) & ap(j):
            candidatos.append((i, j, 'una fuente sin dirección y dos direcciones posibles: ' + por))
        else:
            U.une(i, j)

    # 0a. lo que una persona declaró la misma
    for i, j in juntas:
        if not U.une(i, j):
            sys.exit(f'✗ declaradas la misma y distintas a la vez: {R[i]["titulo"]} / {R[j]["titulo"]}')
    # 0b. mismo work_id: primero los que además comparten dirección; después el resto, a un
    #     único grupo posible (si una declaración lo partió en dos, no se adivina a cuál va)
    por_wid = defaultdict(list)
    for i, r in enumerate(R):
        if r.get('wid'):
            por_wid[r['wid']].append(i)
    for ids in por_wid.values():
        for n, j in enumerate(ids):
            for k in ids[:n]:
                if R[k]['_ap'] == R[j]['_ap']:
                    U.une(k, j)
        raices = list(dict.fromkeys(U.raiz(x) for x in ids))
        nucleos = [x for x in raices if any(U.vetado(x, y) for y in raices)]
        for j in raices:
            if not nucleos:
                U.une(raices[0], j)
            elif j not in nucleos:
                candidatos.append((nucleos[0], j, 'un id que se separó en dos: no se sabe a cuál pertenece'))
        tms = {R[x]['tmdb']: x for x in ids if R[x]['tmdb']}
        for x, y in zip(list(tms.values()), list(tms.values())[1:]):
            if U.raiz(x) == U.raiz(y):
                candidatos.append((x, y, 'un mismo id con dos fichas de TMDB'))
    # 1. mismo tmdb_id
    por_tmdb = defaultdict(list)
    for i, r in enumerate(R):
        if r['tmdb']:
            por_tmdb[r['tmdb']].append(i)
    for ids in por_tmdb.values():
        for j in ids[1:]:
            une(ids[0], j, 'mismo tmdb')
    # 1b. mismo slug de Letterboxd: también es un xref (salvo dos tmdb distintos)
    por_lb = defaultdict(list)
    for i, r in enumerate(R):
        if r['lb']:
            por_lb[r['lb']].append(i)
    for ids in por_lb.values():
        for j in ids[1:]:
            if not (R[ids[0]]['tmdb'] and R[j]['tmdb'] and R[ids[0]]['tmdb'] != R[j]['tmdb']):
                une(ids[0], j, 'mismo Letterboxd')
    # 2. misma huella + mismo apellido + año compatible
    por_h = defaultdict(list)
    for i, r in enumerate(R):
        if r['_h']:
            por_h[r['_h']].append(i)
    for h, ids in por_h.items():
        for x in range(len(ids)):
            for y in range(x + 1, len(ids)):
                a, b = R[ids[x]], R[ids[y]]
                if a['tmdb'] and b['tmdb'] and a['tmdb'] != b['tmdb']:
                    continue                      # dos fichas distintas: no es la misma
                if U.vetado(ids[x], ids[y]) or U.raiz(ids[x]) == U.raiz(ids[y]):
                    continue
                if a['fest'] == b['fest']:
                    # un festival casi nunca repite título para dos obras; si la dirección no
                    # coincide, no se adivina («The End», TIFF 2026)
                    if a['_ap'] and b['_ap'] and a['_ap'] != b['_ap']:
                        candidatos.append((ids[x], ids[y], 'mismo festival y título, dirección distinta'))
                    else:
                        une(ids[x], ids[y], 'mismo festival y título', debil=True)
                    continue
                if a['_ap'] and b['_ap']:
                    if a['_ap'] != b['_ap']:
                        # «Isabella Cárdenas» / «Isabella Cárdenas Marín»: una obra que NACE no se
                        # duplica en silencio (24 nov 2026). Entre dos con identidad, son homónimos.
                        if (not a.get('wid') or not b.get('wid')) and _anio_ok(a['anio'], b['anio']) and catalogo.misma_persona_larga(a['director'], re.split(r',|;|/|&|\s(?:y|e|and)\s', b['director'] or '')):
                            candidatos.append((ids[x], ids[y], 'mismo título y la misma persona con nombre más largo'))
                        continue                  # homónimos
                    if _anio_ok(a['anio'], b['anio']):
                        une(ids[x], ids[y], 'mismo título, director y año')
                    else:
                        candidatos.append((ids[x], ids[y], f'mismo título y director, años {a["anio"]} y {b["anio"]}'))
                elif (a['duracion'] and b['duracion'] and abs(a['duracion'] - b['duracion']) <= 3) or \
                        (a['anio'] and b['anio'] and abs(a['anio'] - b['anio']) <= 1):
                    # sin director en un lado, pero duración o año lo corroboran (regla de lib.ya_publicada)
                    une(ids[x], ids[y], 'mismo título y duración o año', debil=True)
                else:
                    candidatos.append((ids[x], ids[y], 'mismo título; una fuente sin director'))
    # 3. mismo director + año, título parecido (traducción / aka): solo candidato
    por_bloque = defaultdict(list)
    for i, r in enumerate(R):
        if r['_ap'] and r['anio']:
            por_bloque[(r['_ap'], r['anio'])].append(i)
    for ids in por_bloque.values():
        for x in range(len(ids)):
            for y in range(x + 1, len(ids)):
                a, b = R[ids[x]], R[ids[y]]
                if U.raiz(ids[x]) == U.raiz(ids[y]) or a['_h'] == b['_h']:
                    continue
                s = difflib.SequenceMatcher(None, a['_h'], b['_h']).ratio()
                if s >= UMBRAL:
                    candidatos.append((ids[x], ids[y], f'mismo director y año, títulos parecidos ({s:.2f})'))
    # los candidatos que ya quedaron unidos, o que ya se decidió que no son la
    # misma obra, no se preguntan (salvo «un mismo id con dos fichas»: ahí ESTÁN unidos)
    no_es = {tuple(sorted((U.raiz(x), U.raiz(y)))) for x, y in no_es}
    vistos, cand = set(), []
    for x, y, por in candidatos:
        k = tuple(sorted((U.raiz(x), U.raiz(y))))
        if (k[0] == k[1] and 'dos fichas' not in por) or k in vistos or k in no_es or U.vetado(x, y):
            continue
        vistos.add(k)
        cand.append((x, y, por))
    grupos = defaultdict(list)
    for i in range(len(R)):
        grupos[U.raiz(i)].append(i)
    return list(grupos.values()), cand


def _dir(s):
    return re.sub(r'[^a-z ]', '', sinacento(s or '').lower()).strip()


def contradicciones(R, grupo):
    """Lo que la misma obra dice distinto en cada festival."""
    out = {}
    for campo, norma in (('director', _dir), ('anio', lambda v: v), ('pais', lambda v: v)):
        vals = {R[i]['fest']: R[i][campo] for i in grupo if R[i][campo] not in (None, '')}
        if len({norma(v) for v in vals.values()}) > 1:
            out[campo] = vals
    durs = {R[i]['fest']: R[i]['duracion'] for i in grupo if R[i]['duracion']}
    if durs and max(durs.values()) - min(durs.values()) > 3:
        out['duracion (va a versiones)'] = durs
    tm = {R[i]['fest']: R[i]['tmdb'] for i in grupo if R[i]['tmdb']}
    if len(set(tm.values())) > 1:
        out['tmdb'] = tm
    return out


# ── fase 3: materializar ────────────────────────────────────────────────────
def _iso(pais):
    """«Colombia, Francia» → ['CO', 'FR'] (por la bandera: dos letras regionales).

    `banderas()` devuelve UN texto («🇨🇴🇫🇷»), no una lista: recorrerlo daba una
    letra por carácter y cada bandera son dos (17 oct 2026: 1.348 obras con el
    país partido en letras). Se toman las letras regionales de a pares."""
    L = [chr(ord(c) - 0x1F1E6 + 65) for c in banderas(pais or '') if 0x1F1E6 <= ord(c) <= 0x1F1FF]
    return [L[i] + L[i + 1] for i in range(0, len(L) - 1, 2)]


def _directores(s):
    return [d.strip() for d in re.split(r',| y | & |/', s or '') if d.strip()]


def _tildes(s):
    return sum(1 for c in s if ord(c) > 127)


# v2 (14 oct 2026): el año pasó a ser el del primer estreno; una entrada de la
# caché sin `v` se calculó con la regla vieja y se vuelve a pedir
_CACHE_V = 2


def _tmdb(tid, key, cache):
    # sin dirección en la caché no hay con qué comprobar: se vuelve a pedir (si hay clave)
    if tid not in cache or cache[tid].get('v') != _CACHE_V or (key and not cache[tid].get('directores')):
        # por id: una ficha vacía por la red escribía año, país y director de
        # festival como si TMDB no los tuviera (lib.tmdb_ficha, 14 oct 2026)
        m = tmdb_ficha(tid, key, append_to_response='credits,release_dates') if key else {}
        # EL AÑO ES EL DEL PRIMER ESTRENO (14 oct 2026): `release_date` es el
        # estreno principal de TMDB, que puede ser el comercial de otro país
        # años después del festival — «Mu-Ki-Ra» salía 2027 (España) siendo de
        # 2026 (Colombia, abril). Se toma la fecha más temprana de todas
        _f = sorted(d.get('release_date', '')[:4] for r in (m.get('release_dates') or {}).get('results', [])
                    for d in r.get('release_dates', []) if (d.get('release_date') or '')[:4].isdigit())
        _a = _f[0] if _f else (m.get('release_date') or '')[:4]
        cache[tid] = {'v': _CACHE_V, 'anio': int(_a) if _a.isdigit() else None,
                      'paises': [c['iso_3166_1'] for c in m.get('production_countries') or []],
                      'directores': [c['name'] for c in (m.get('credits') or {}).get('crew', []) if c.get('job') == 'Director']}
    return cache[tid]


def materializar(R, grupos, key, cache):
    """Un grupo → una obra, con la supervivencia de §4.2 y procedencia por campo."""
    obs_viejas = catalogo.obras()
    rev = json.load(io.open(os.path.join(REPO, 'catalogo', 'revision-fase2.json'), encoding='utf-8'))
    hoy = rev['fecha']
    nuevas, proc, usados = {}, {}, set()
    fus = catalogo.fusiones()
    dados, otras = {r['wid'] for r in R if r.get('wid')}, []
    ficha_ok = {d['valor'] for d in catalogo.decisiones() if d['campo'] == 'ficha-ok'}
    # un id que quedó en dos grupos (se separó la obra) es del que comparte su ficha,
    # después del de más funciones: las decisiones van con la obra de siempre
    dueno = {}
    for g in grupos:
        for w in {R[i]['wid'] for i in g if R[i].get('wid')}:
            x = (obs_viejas.get(w) or {}).get('xref') or {}
            nota = lambda h: (any(R[i]['tmdb'] and R[i]['tmdb'] == x.get('tmdb') for i in h) or
                              any(R[i]['lb'] and R[i]['lb'] == x.get('letterboxd') for i in h), sum(R[i].get('wid') == w for i in h))
            if w not in dueno or nota(g) > nota(dueno[w]):
                dueno[w] = g
    for g in grupos:
        regs = [R[i] for i in g]
        suyos = [r['wid'] for r in regs if r.get('wid')]
        # con sus títulos anteriores: un renombre conserva el id (FICPA, 13 oct)
        # su identidad publicada primero (la de más funciones, y solo si le toca a este
        # grupo); si no tiene, la que el catálogo le conoce y no es ya de otra obra
        mios = [w for w in sorted(set(suyos), key=lambda w: (-suyos.count(w), w)) if dueno[w] is g]
        viejos = mios or ([] if suyos else sorted({w for w in (catalogo.obra_de(obs_viejas, r['fest'], t, r['tmdb'], director=r['director'])
                                                               for r in regs for t in [r['titulo']] + r['anteriores']) if w and w not in dados}))
        wid = viejos[0] if viejos else None
        for w in viejos[1:]:            # dos obras de ayer son hoy la misma: un id nunca se borra, se redirige
            # la fecha es la de HOY, no la de la revisión (rev['fecha'], 12 oct): Moravia
            # fusionó el 1 dic y quedó escrito «2026-10-12» (Juan: «no tiene sentido»)
            fus.append({'absorbido': w, 'superviviente': wid, 'fecha': datetime.date.today().isoformat(),
                        'motivo': 'el constructor las reconoce como la misma obra'})
        if not wid or wid in usados:
            wid = catalogo.nuevo_id()
            while wid in usados or wid in obs_viejas:
                wid = catalogo.nuevo_id()
        usados.add(wid)
        pr = {}
        titulos = defaultdict(list)
        for r in regs:
            titulos[r['titulo']].append(r['fest'])
        titulo = max(titulos, key=lambda t: (len(titulos[t]), _tildes(t), -len(t)))
        pr['titulo_original'] = {'fuente': 'festival:' + ','.join(sorted(titulos[titulo])), 'regla': 'el título que más festivales imprimen'}
        tm = sorted({r['tmdb'] for r in regs if r['tmdb']})
        t = _tmdb(tm[0], key, cache) if len(tm) == 1 else None
        # ¿LA FICHA ES DE ESTA OBRA? (24 nov 2026): tres apuntaban a otra película y nadie lo
        # vio. Si ninguna dirección acreditada comparte un nombre con la de TMDB, se para;
        # un colectivo o un seudónimo se declara POR FICHA (decisión `ficha-ok`, valor = el
        # tmdb, con su motivo): una obra nueva no tiene id todavía, y si cambia de ficha se vuelve a mirar
        if t and t['directores'] and tm[0] not in ficha_ok:
            _pal = lambda xs: {w for x in xs for w in _dir(x).split() if len(w) > 2}
            nuestras = _pal(r['director'] for r in regs)
            if nuestras and not nuestras & _pal(t['directores']):
                otras.append(f'«{titulo}» {wid} ({", ".join(sorted({r["director"] for r in regs if r["director"]}))}) tiene la ficha {tm[0]}, de {", ".join(t["directores"])}')
        dirs = max((_directores(r['director']) for r in regs), key=lambda d: (len(d) > 0, _tildes(' '.join(d)), len(' '.join(d))))
        pr['directores'] = {'fuente': 'festival', 'regla': 'la grafía más completa que acreditan los festivales'}
        if t and t['directores'] and [_dir(x) for x in t['directores']] != [_dir(x) for x in dirs]:
            if sorted(_dir(x) for x in t['directores']) != sorted(_dir(x) for x in dirs):
                dirs = t['directores']
                pr['directores'] = {'fuente': f'tmdb:{tm[0]}', 'regla': 'tmdb-manda'}
        anios = sorted({r['anio'] for r in regs if r['anio']})
        anio = anios[0] if anios else None
        pr['anio'] = {'fuente': 'festival', 'regla': 'anio-mas-temprano' if len(anios) > 1 else 'único'}
        if t and t['anio']:
            anio = t['anio']
            pr['anio'] = {'fuente': f'tmdb:{tm[0]}', 'regla': 'tmdb-manda'}
        paises = []
        for r in regs:
            paises += [c for c in _iso(r['pais']) if c not in paises]
        pr['paises'] = {'fuente': 'festival', 'regla': 'pais-union'}
        if t and t['paises']:
            paises = t['paises']
            pr['paises'] = {'fuente': f'tmdb:{tm[0]}', 'regla': 'tmdb-manda'}
        o = {'id': wid, 'titulo_original': titulo, 'anio': anio, 'paises': paises, 'directores': dirs}
        al = [{'titulo': x, 'tipo': 'festival'} for x in sorted(set(titulos) | {a for r in regs for a in r['anteriores']}) if x != titulo]
        al += [{'titulo': x, 'idioma': 'en', 'tipo': 'traduccion'} for x in sorted({r['title_en'] for r in regs if r.get('title_en')}) if x != titulo]
        if al:
            o['aliases'] = al
        sin = {k: v for k, v in (('es', next((r['sinopsis'] for r in sorted(regs, key=lambda r: bool(r['sinopsis'] and _defectos(r['sinopsis']))) if r['sinopsis']), None)),
                                 ('en', next((r['sinopsis_en'] for r in regs if r['sinopsis_en']), None))) if v}
        if sin:
            o['sinopsis'] = sin
        # EL GÉNERO, tal como lo publicó cada festival (14 oct 2026). No estaba en
        # la obra: el «Drama» de La paga en Cinemancia 2025 no llegaba a FILCMAR
        # ni a MUBI, que salían sin género porque TMDB no lo tiene. Se guardan
        # TODOS los distintos, del más publicado al menos: los festivales no
        # coinciden («Drama» / «Ficción», «Animation», hasta un país), y elegir
        # uno acá sería decidir por ellos. Quien lo hereda decide (enriquecer.py)
        _gen = {}
        for r in regs:
            if r.get('genero'):
                _gen[r['genero']] = _gen.get(r['genero'], 0) + 1
        if _gen:
            o['generos'] = sorted(_gen, key=lambda g: -_gen[g])
            pr['generos'] = {'fuente': 'festival', 'regla': 'todos los publicados, del más al menos frecuente'}
        # EL AFICHE QUE VIAJA (14 oct 2026): el primero que fuera AFICHE. Antes
        # se guardaba el primer póster a secas, y un fotograma 16:9 (posterSource
        # `editorial`, «Acto de ver» en Cinemancia 2025) quedaba como afiche de
        # la obra. Un /assets/ que ya no está en disco tampoco vale. El
        # veredicto dice de dónde vino: oficial (TMDB o la casa), del festival
        # (lámina `custom`) o fotograma — que nunca se hereda (enriquecer.py)
        _VER = {'editorial': 'fotograma', 'custom': 'oficial-festival'}
        _vale = [r for r in regs if r['poster'] and r.get('posterSource') != 'editorial'
                 and not (str(r['poster']).startswith('/assets/')
                          and not os.path.exists(REPO + r['poster']))]
        _fot = [r for r in regs if r['poster'] and r.get('posterSource') == 'editorial']
        if _vale:
            o['afiche'] = {'archivo': _vale[0]['poster'],
                           'veredicto': _VER.get(_vale[0].get('posterSource'), 'oficial')}
        elif _fot:
            o['afiche'] = {'archivo': _fot[0]['poster'], 'veredicto': 'fotograma'}
        lb = next((r['lb'] for r in regs if r['lb']), None)
        o['xref'] = {k: v for k, v in (('tmdb', tm[0] if len(tm) == 1 else None), ('letterboxd', lb)) if v}
        durs = sorted({r['duracion'] for r in regs if r['duracion']})
        if durs:
            o['versiones'] = [{'etiqueta': f'{d} min', 'duracion_min': d} for d in durs]
        o['presentaciones'] = sorted({r['fest'] for r in regs})
        nuevas[wid], proc[wid] = o, pr
    if otras:
        sys.exit('✗ fichas de TMDB de otra obra (corregir el tmdb_id —en lo ya publicado, decisión `xref.tmdb` y ficha_unica.py --aplicar --escribir—, o declarar en decisiones/ {"campo": "ficha-ok", "valor": <tmdb>, "work_id": "", "motivo": …}):\n  ' + '\n  '.join(otras))
    # las decisiones de la revisión, por título → por work_id
    decs = [d for d in catalogo.decisiones()]
    ya = {(d['work_id'], d['campo']) for d in decs}
    for d in rev['datos']:
        wids = [w for w, o in nuevas.items() if huella(d['obra']) in {huella(o['titulo_original'])} | {huella(a['titulo']) for a in o.get('aliases', [])}]
        if len(wids) > 1:            # las decisiones salieron de la hoja de contradicciones: obras en varios festivales
            wids = [w for w in wids if len(nuevas[w]['presentaciones']) > 1]
        if len(wids) != 1:
            sys.exit(f'✗ la decisión sobre «{d["obra"]}» no apunta a UNA obra ({len(wids)})')
        if (wids[0], d['campo']) not in ya:
            decs.append({'work_id': wids[0], 'campo': d['campo'], 'valor': d['valor'], 'motivo': d['motivo'],
                         'fecha': hoy, 'quien': rev['quien']})
    for d in rev['identidad']:
        if not d['misma']:
            a, b = (x[0] if len(x) == 1 else catalogo.obra_de(nuevas, *x[:2], director=x[2] if len(x) > 2 else '') for x in (d['a'], d['b']))
            if not a or not b:
                sys.exit(f'✗ revision-fase2.json: {d["a"]} / {d["b"]} no apunta a una obra — usar su work_id')
            if (a, 'no-es') not in ya:
                decs.append({'work_id': a, 'campo': 'no-es', 'valor': b, 'motivo': d['motivo'], 'fecha': hoy, 'quien': rev['quien']})
    # prioridad máxima: la decisión humana
    reemplazadas = {d.get('reemplaza') for d in decs}
    for i, d in enumerate(decs):
        if i in reemplazadas or d['campo'] in catalogo.SIN_VALOR or d['work_id'] not in nuevas:
            continue
        o = nuevas[d['work_id']]
        partes = d['campo'].split('.')
        for k in partes[:-1]:
            o = o.setdefault(k, {})
        o[partes[-1]] = d['valor']
        proc[d['work_id']][d['campo']] = {'fuente': 'humano', 'regla': 'decisión', 'motivo': d['motivo'], 'fecha': d['fecha']}
    return nuevas, proc, decs, fus


def salidas(R, grupos):
    """Lo que --escribir deja en disco, SIN escribirlo: {ruta: texto | None}
    (None = se borra) y las presentaciones sin obra única. --escribir lo vuelca
    y --comprobar lo compara (21 oct 2026)."""
    key = os.environ.get('TMDB_API_KEY')
    cp = os.path.expanduser('~/.cache/otrofestiv/catalogo-tmdb.json')   # fuera del repo
    cache = {int(k): v for k, v in json.load(io.open(cp, encoding='utf-8')).items()} if os.path.exists(cp) else {}
    antes = set(cache)
    try:
        obs, proc, decs, fus = materializar(R, grupos, key, cache)
    finally:
        if key:
            os.makedirs(os.path.dirname(cp), exist_ok=True)
            json.dump(cache, io.open(cp, 'w', encoding='utf-8'), ensure_ascii=False)
    if not key and set(cache) - antes:
        sys.exit(f'falta TMDB_API_KEY: {len(set(cache) - antes)} obra(s) sin caché de TMDB (source ~/.zshrc)')
    out = {}
    dump = lambda x: json.dumps(x, ensure_ascii=False, indent=1)
    for sub in ('obras', 'procedencia'):
        for p in glob.glob(f'{REPO}/catalogo/{sub}/w_*.json'):
            if os.path.basename(p)[:-5] not in obs:
                out[p] = None            # una obra que ya no existe se redirige por fusión, no queda colgando
    for wid, o in obs.items():
        out[f'{REPO}/catalogo/obras/{wid}.json'] = dump(o)
        out[f'{REPO}/catalogo/procedencia/{wid}.json'] = dump(proc[wid])
    out[f'{REPO}/catalogo/fusiones.json'] = dump(fus)
    out.update(catalogo.archivos_decisiones(decs, f'{REPO}/catalogo'))
    # la presentación apunta a su obra (fase 3b): solo se agrega `work_id`
    ix, sin_resolver = catalogo.indice(obs), []
    for p in sorted(glob.glob(f'{REPO}/festivals/*.json')):
        fid = os.path.basename(p)[:-5]
        crudo = io.open(p, encoding='utf-8').read()
        d = json.loads(crudo)
        sin_resolver += [(fid, t) for t in catalogo.enlazar(d, fid, obs, ix)]
        # el mismo formato que ya tiene el archivo: el diff es solo `work_id`
        compacto = json.dumps(json.loads(crudo), ensure_ascii=False, separators=(',', ':')) == crudo.rstrip('\n')
        nuevo = json.dumps(d, ensure_ascii=False, **({'separators': (',', ':')} if compacto else {'indent': 1}))
        out[p] = nuevo + ('\n' if crudo.endswith('\n') else '')
    return out, obs, decs, sin_resolver


def _actual(p):
    return io.open(p, encoding='utf-8').read() if os.path.exists(p) else None


def distintas(out):
    """Las rutas donde el disco no es lo que el constructor dejaría."""
    return sorted(os.path.relpath(p, REPO) for p, t in out.items() if _actual(p) != t)


def escribir(R, grupos):
    if not os.environ.get('TMDB_API_KEY'):
        sys.exit('falta TMDB_API_KEY (source ~/.zshrc)')
    out, obs, decs, sin_resolver = salidas(R, grupos)
    for p, t in out.items():
        if t is None:
            os.remove(p)
        elif _actual(p) != t:
            os.makedirs(os.path.dirname(p), exist_ok=True)
            io.open(p, 'w', encoding='utf-8').write(t)
    print(f'✓ {len(obs)} obras, {len(decs)} decisiones; {len(sin_resolver)} presentaciones sin obra única')
    for x in sin_resolver[:20]:
        print('  ·', x)


def comprobar():
    """¿El catálogo y los work_id están al día con los festivales? No escribe nada.
    El catálogo es DERIVADO: si un cambio de datos no lo re-arma, queda a la deriva y
    el próximo que corre --escribir para SU festival se lleva el arrastre ajeno
    (FICCALI #1218/#1219, 21 oct 2026: 32 archivos de otros festivales)."""
    R = registros()
    grupos, cand = construir(R)
    if cand:
        return [f'{len(cand)} candidatos sin resolver (catalogo_construir.py --salida <carpeta>)']
    out = salidas(R, grupos)[0]
    return distintas(out)


def main():
    if '--comprobar' in sys.argv:
        d = comprobar()
        if d:
            sys.exit(f'✗ el catálogo NO está al día con los festivales ({len(d)} archivo(s)):\n    '
                     + '\n    '.join(d[:12]) + '\n  Corré: python3 pipeline/catalogo_construir.py --escribir  y commiteá TODO lo que cambie')
        return print('✓ el catálogo está al día con los festivales')
    if '--escribir' in sys.argv:
        R = registros()
        grupos, cand = construir(R)
        if cand:
            sys.exit(f'✗ {len(cand)} candidatos sin resolver: primero la revisión (--salida)')
        return escribir(R, grupos)
    if '--salida' not in sys.argv:
        sys.exit('uso: catalogo_construir.py --salida <carpeta>  (simulación: nunca escribe catalogo/)')
    sal = sys.argv[sys.argv.index('--salida') + 1]
    if os.path.abspath(sal).startswith(os.path.join(REPO, 'catalogo')):
        sys.exit('✗ la simulación no escribe en catalogo/')
    os.makedirs(sal, exist_ok=True)
    R = registros()
    grupos, cand = construir(R)
    multi = [g for g in grupos if len({R[i]['fest'] for i in g}) > 1]
    contra = [(g, contradicciones(R, g)) for g in multi]
    contra = [(g, c) for g, c in contra if c]
    fmt = lambda i: {k: R[i][k] for k in ('fest', 'titulo', 'director', 'anio', 'duracion', 'tmdb')}
    json.dump([{'a': fmt(x), 'b': fmt(y), 'por_que': por} for x, y, por in cand],
              io.open(f'{sal}/candidatos.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump([{'obra': R[g[0]]['titulo'], 'festivales': sorted({R[i]['fest'] for i in g}), 'difiere': c}
               for g, c in sorted(contra, key=lambda gc: -len(gc[0]))],
              io.open(f'{sal}/contradicciones.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
    resumen = {'registros': len(R), 'obras': len(grupos), 'en_varios_festivales': len(multi),
               'con_contradicciones': len(contra), 'candidatos': len(cand),
               'sin_tmdb': sum(1 for g in grupos if not any(R[i]['tmdb'] for i in g)),
               'por_motivo': {m: sum(1 for *_, p in cand if p.startswith(m)) for m in
                              ('mismo título y director', 'mismo título; una fuente', 'mismo director y año')}}
    json.dump(resumen, io.open(f'{sal}/resumen.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(resumen, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
