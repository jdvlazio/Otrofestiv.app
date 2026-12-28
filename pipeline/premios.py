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
              `en_fuente` = el título como lo escribió la fuente, si es otro que ni
              la ficha de la obra conoce (tampoco viaja a la app)
  anunciadas: [{categoria, fuente}]    lo que el festival dijo que iba a premiar;
              obligatorio desde el 29 dic 2026 ([] = se buscó y no lo dijo)
  sin_publicar: [{categoria, por_que}] anunciada que el festival nunca publicó
  lecturas: lo escribe --cotejar, nadie más: qué lecturas coincidieron y la huella
              de los premios cotejados. Obligatorio desde el 29 dic 2026.

Triple lectura. Un palmarés no se publica con una sola lectura. Son tres y
tienen que coincidir premio por premio:
  1. la transcripción: el propio almacén
  2. la máquina: el texto del post (pie y láminas, por OCR) o de la página, donde
     tienen que estar juntos la obra y la categoría
  3. los ojos: otro lector que mira las láminas SIN ver el almacén y escribe
     {"lector": "…", "premios": [{categoria, premio, nivel, titulo, fuente}]}
     categoria = la sección o competencia; premio = el nombre del premio, verbatim
     (null si solo hay uno de los dos); nivel = ganadora | mencion
Lo que la máquina no alcanza a leer se declara: --a-ojo "Título=por qué", o
"Título|Premio=por qué" si la obra ganó más de uno. Una diferencia con los ojos no
se declara: se mira la fuente y se corrige el que esté mal, o el lector vuelve a leer.
Si se toca un premio después de cotejar, la huella cambia y hay que repetirlo.
Aquí no se copia nada: esta es la vista de todos juntos y su guardián.

  premios.py                 cada festival terminado: premios, fuente, qué falta
  premios.py --festival fid  el detalle, premio por premio
  premios.py --obra "título" todos los premios de una obra, en todos los festivales
  premios.py --cotejar fid --ojos lectura.json [--a-ojo "Título=por qué" …]
  premios.py --guardian      almacén = app, todo premio con fuente, nada anunciado
                             sin respuesta (sale 1; lo corre validate.py)
"""
import argparse
import difflib
import glob
import hashlib
import html
import json
import os
import re
import sys
import unicodedata
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import historial  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUFIJO = '-palmares.json'
URL = re.compile(r'https?://\S+')
HISTORIA = re.compile(r'^Historia de Instagram de @[\w.]+, \d')    # una historia no deja URL
CORTE = '2026-12-29'      # desde aquí el almacén también dice qué categorías se anunciaron
INTERNOS = ('fuente', 'en_fuente')    # claves del almacén que no viajan a la app
# Deuda medida el 28 dic 2026: palmarés que entraron sin URL. Solo puede achicarse:
# un festival que ya la tiene completa y sigue aquí también es un error.
SIN_FUENTE = frozenset()        # saldada el 28 dic 2026
SIN_ALMACEN = frozenset()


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


def _sin_cola(u):
    """La URL sin la puntuación de la frase; un «)» que la URL abrió es suyo."""
    while u[-1:] in ',.;' or (u[-1:] == ')' and u.count(')') > u.count('(')):
        u = u[:-1]
    return u


def fuente_de(premio, reg):
    """URL(s) del premio. Si el premio trae `fuente` manda esa, aunque sea null
    (= se sabe que no la tiene); si no, vale la del palmarés entero."""
    x = premio['fuente'] if 'fuente' in premio else (reg.get('_provenance') or {}).get('fuente')
    if isinstance(x, str) and HISTORIA.match(x):
        return [x]
    return [_sin_cola(u) for u in URL.findall(json.dumps(x or '', ensure_ascii=False).replace('"', ' '))]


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
        if premios and ('lecturas' in reg or (fines or {}).get(fid, '') >= CORTE) and sin_triple(reg):
            out.append(f'{fid}: {sin_triple(reg)}')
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


# ── triple lectura ───────────────────────────────────────────────────────────

VACIAS = set('a al and best de del el en for la las lo los mejor mejores of o por premio premios the y e do da dos das melhor prize award to um uma un una'.split())
SOLO_NIVEL = set('ganador ganadora ganadores winner vencedor oficial mencion mention mencao honor honorifica honrosa especial special jurado jury'.split())
NIVELES = ('ganadora', 'mencion')


def _n(s):
    """Palabras sin tildes ni signos, en cualquier alfabeto."""
    s = ''.join(c for c in unicodedata.normalize('NFKD', str(s or '')) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', s.casefold()))


def huella(reg):
    """Cambia si cambia cualquier premio o su fuente."""
    return hashlib.sha256(json.dumps(reg.get('palmares') or [], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def _parecido(a, b):
    a, b = _n(a), _n(b)
    return bool(a and b) and (a == b or difflib.SequenceMatcher(None, a, b).ratio() >= .88)


def _titulos(premio, reg):
    """Los títulos con que la fuente pudo nombrar la obra. `_otros` = los que la
    app ya le conoce (inglés, anteriores); lo pone --cotejar y no se guarda."""
    otros = [x for k in ('titulo', 'obra') for x in (reg.get('_otros') or {}).get(_n(premio.get(k)), [])]
    return [x for x in dict.fromkeys([premio.get('titulo'), premio.get('obra'), premio.get('en_fuente'), *otros]) if x]


def otros_titulos(fid, raiz=REPO):
    out = {}
    with open(os.path.join(raiz, 'festivals', f'{fid}.json'), encoding='utf-8') as f:
        obras = [o for x in json.load(f)['films'] for o in [x, *(h for h in x.get('film_list') or [] if isinstance(h, dict))]]
    for o in obras:
        t = [x for x in [o.get('title'), o.get('title_en'), *(o.get('titulos_anteriores') or [])] if x]
        for x in t:
            out.setdefault(_n(x), []).extend(y for y in t if y != x)
    return out


def _donde(frase, t):
    """Tramos (inicio, fin) de la frase en las palabras `t`, con a lo sumo un tropiezo de OCR."""
    f = _n(frase).split()
    if not f:
        return []
    out = [(i, i + len(f)) for i in range(len(t) - len(f) + 1) if t[i:i + len(f)] == f]
    junta = ''.join(f)
    if out or len(junta) < 6:
        return out
    for i in range(len(t)):
        junto = ''
        for n, w in enumerate(t[i:i + 14]):
            junto += w
            if len(junto) > len(junta) * 1.2:
                break
            if len(junto) >= len(junta) * .8 and difflib.SequenceMatcher(None, junta, junto).ratio() >= .88:
                out.append((i, i + n + 1))
                break
    return out


def _claves(texto):
    w = list(dict.fromkeys(_n(texto).split()))
    return [x for x in w if x not in VACIAS] or w


def _rotulo(premio):
    """Lo que se busca junto a la obra: el nombre del premio, o la categoría si
    el nombre no dice nada («Ganador», «Mención de Honor»)."""
    cl = _claves(premio.get('premio'))
    return premio['premio'] if set(cl) - SOLO_NIVEL else premio['categoria']


def _nombre(premio):
    c, x = premio['categoria'], premio.get('premio')
    return f'{c} · {x}' if x and _n(x) != _n(c) else c


def _pagina(url):
    """Texto de una página web, o None si no se deja leer por máquina."""
    try:
        q = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(q, timeout=25) as r:
            if 'html' not in (r.headers.get('Content-Type') or ''):
                return None
            t = r.read(6_000_000).decode(r.headers.get_content_charset() or 'utf-8', 'replace')
    except (OSError, ValueError):
        return None
    return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'(?is)<(script|style)\b.*?</\1>', ' ', t)))


def textos_de(url, posts, pagina=_pagina):
    """[(dónde, texto)] de una fuente: pie y cada lámina, o la página."""
    m = re.search(r'instagram\.com/(?:[\w.]+/)?(?:p|reels?|tv)/([\w-]+)', url)
    if m:
        p = posts.get(m.group(1))
        return [('pie', p['pie']), *p['textos'].items()] if p else []
    t = None if HISTORIA.match(url) else pagina(url)
    return [('página', t)] if t else []


def _tramos(rotulo, t, minimo):
    """[(inicio, fin, palabras halladas)] donde aparece el rótulo."""
    cl = _claves(rotulo)
    largo = len(_n(rotulo).split())      # el rótulo seguido, no palabras sueltas de dos premios
    pos = sorted({(i, k) for k, w in enumerate(cl) for i, _ in _donde(w, t)})
    out = []
    for n, (i, _) in enumerate(pos):
        cerca = [(j, k) for j, k in pos[n:n + 3 * len(cl)] if j <= i + largo]
        hay = len({k for _, k in cerca})
        if hay >= len(cl) * minimo:
            out.append((i, cerca[-1][0] + 1, hay))
    return out


def _vecina(premio, reg, rotulos, t):
    """{'antes', 'despues'}: a qué lado de la obra está su premio, sin que el de
    otra se meta en medio ni sea ese mismo rótulo leído más completo."""
    obra = next((d for x in _titulos(premio, reg) if len(_n(x)) > 3 for d in [_donde(x, t)] if d), [])
    mio = _rotulo(premio)
    otras = [x for r in rotulos if _n(r) != _n(mio) for x in _tramos(r, t, .99)] if obra else []
    suya = [(i, f) for i, f, n in (_tramos(mio, t, .6) if obra else ())
            if not any(a < f and i < z and m > n for a, z, m in otras)]
    lados = set()
    for a, z in obra:
        antes, despues = max((f for i, f in suya if i < a), default=None), min((i for i, _ in suya if i >= z), default=None)
        if antes is not None and not any(antes <= i < a for i, _, _ in otras):
            lados.add('antes')
        if despues is not None and not any(z <= i and f <= despues for i, f, _ in otras):
            lados.add('despues')
    return lados


def maquina(premio, reg, posts, pagina=_pagina):
    """None si la obra está junto a su premio en la fuente; si no, qué no vio."""
    ts = [x for u in fuente_de(premio, reg) for x in textos_de(u, posts, pagina)]
    if not any((t or '').strip() for _, t in ts):
        return 'la máquina no tiene texto de esa fuente'
    if all(len(_n(x)) <= 3 for x in _titulos(premio, reg)):
        return 'el título es demasiado corto para que la máquina lo distinga'
    premios, hay = reg.get('palmares') or [], False
    rotulos = sorted({_rotulo(p) for p in premios})
    for _, t in ts:
        t = _n(t).split()
        if not any(_donde(x, t) for x in _titulos(premio, reg)):
            continue
        hay = True
        lados = _vecina(premio, reg, rotulos, t)
        # el texto pone el premio siempre al mismo lado: el que cumplen más
        votos = [_vecina(p, reg, rotulos, t) for p in premios] if lados else []
        n = {l: sum(l in v for v in votos) for l in ('antes', 'despues')}
        if any(n[l] == max(n.values()) for l in lados):
            return None
    if hay:
        return f'encuentra la obra, pero no junto a «{_rotulo(premio)}»'
    if [d for d, _ in ts] == ['pie']:
        return 'no está en el pie y la máquina no ha leído las láminas de ese post: fichas.py --fichar'
    return 'no encuentra la obra en la fuente'


def _afin(a, b):
    """Qué tanto dicen lo mismo dos premios (0 a 1), contando sección y nombre."""
    a, b = (set(_claves(f"{x['categoria']} {x.get('premio') or ''}")) for x in (a, b))
    return 2 * len(a & b) / (len(a) + len(b)) if a and b else 0


def ojos_contra(reg, ojos):
    """Diferencias entre el almacén y la lectura independiente, en los dos sentidos."""
    if not isinstance(ojos, dict) or not str(ojos.get('lector') or '').strip():
        return ['la lectura independiente no dice quién la hizo (`lector`)']
    leidos = ojos.get('premios')
    mala = forma({'palmares': leidos})
    if mala or not leidos:
        return [f'la lectura independiente está vacía o mal escrita{": " + mala if mala else ""}']
    if any(o.get('nivel') not in NIVELES for o in leidos):
        return [f'la lectura independiente debe decir en cada premio su `nivel`: {" o ".join(NIVELES)}']
    mios = reg.get('palmares') or []
    titulo = lambda p, o: any(_parecido(x, o['titulo']) for x in _titulos(p, reg))
    pares = sorted(((_afin(p, o), i, j) for i, p in enumerate(mios) for j, o in enumerate(leidos)
                    if titulo(p, o) and p.get('nivel') == o['nivel']), key=lambda x: (-x[0], x[1], x[2]))
    casa, usado, out = {}, set(), []
    for af, i, j in pares:
        if i not in casa and j not in usado and af >= .5:
            casa[i] = j
            usado.add(j)
    for i, p in enumerate(mios):
        if i not in casa:
            otra = next((o for j, o in enumerate(leidos) if j not in usado and titulo(p, o)), None)
            out.append(f'«{p["titulo"]}», {p.get("nivel")} en «{_nombre(p)}»: la otra lectura '
                       + (f'dice {otra["nivel"]} en «{_nombre(otra)}»' if otra else 'no lo tiene'))
            continue
        o = leidos[casa[i]]
        # si lo que leyó el otro se parece igual o más a OTRO premio del festival, no lo confirma
        otro = next((q for q in mios if q.get('nivel') == p.get('nivel') and _afin(q, p) < 1 and _afin(q, o) >= _afin(p, o)), None)
        if otro:
            out.append(f'«{p["titulo"]}» en «{_nombre(p)}»: la otra lectura dice «{_nombre(o)}», que también puede ser «{_nombre(otro)}»')
    return out + [f'la otra lectura trae «{o["titulo"]}», {o["nivel"]} en «{_nombre(o)}», y el almacén no'
                  for j, o in enumerate(leidos) if j not in usado]


def cotejar(reg, ojos, a_ojo, posts, dia, pagina=_pagina):
    """(lecturas, diferencias). Sin diferencias, `lecturas` se guarda en el almacén."""
    premios = reg.get('palmares') or []
    declarados = {tuple(_n(x) for x in k.split('|', 1)): str(v).strip() for k, v in a_ojo.items()}
    if not premios:
        return None, ['el almacén no tiene premios que cotejar']
    bajadas = {}

    def una_vez(url):
        if url not in bajadas:
            bajadas[url] = pagina(url)
        return bajadas[url]
    mal, vistos, usados, valen = ojos_contra(reg, ojos), 0, [], set()
    fallas = [(p, maquina(p, reg, posts, una_vez)) for p in premios]
    for p, falla in fallas:
        if not falla:
            vistos += 1
            continue
        t = _n(p['titulo'])
        solo = sum(bool(f) and _n(q['titulo']) == t for q, f in fallas) == 1
        k = next((k for k in [(t, _n(p.get('premio'))), (t, _n(p['categoria'])), *([(t,)] if solo else [])] if declarados.get(k)), None)
        if k:
            valen.add(k)
            usados.append({'titulo': p['titulo'], 'categoria': _nombre(p), 'maquina': falla, 'por_que': declarados[k]})
        else:
            mal.append(f'«{p["titulo"]}» en «{_nombre(p)}»: {falla}'
                       + ('' if solo else f' (si se declara: --a-ojo "{p["titulo"]}|{p.get("premio") or p["categoria"]}=por qué")'))
    mal += [f'--a-ojo «{"|".join(k)}» no hacía falta, no trae por qué o no es un premio de este festival'
            for k in declarados if k not in valen]
    if mal:
        return None, mal
    return {'dia': dia, 'huella': huella(reg), 'premios': len(premios), 'maquina': vistos, 'a_ojo': usados,
            'ojos': str(ojos['lector']).strip()}, []


def sin_triple(reg):
    """Por qué el palmarés no cuenta con triple lectura, o None."""
    l = reg.get('lecturas')
    if not isinstance(l, dict) or not l.get('ojos'):
        return 'falta la triple lectura: premios.py --cotejar'
    return None if l.get('huella') == huella(reg) else 'un premio cambió después de la triple lectura: volver a --cotejar'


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
    g.add_argument('--cotejar', metavar='FID')
    ap.add_argument('--ojos', help='JSON de la lectura independiente')
    ap.add_argument('--a-ojo', dest='a_ojo', nargs='+', action='extend', default=[], metavar='TÍTULO=POR QUÉ')
    a = ap.parse_args(argv)
    alm = almacen()
    if a.cotejar:
        from datetime import date
        fid = next((f for f in alm if f.replace('-', '') == a.cotejar.replace('-', '')), None)
        if not fid or forma(alm[fid]):
            print(f'✗ {a.cotejar}: {forma(alm[fid]) if fid else "no tiene almacén"}', file=sys.stderr)
            return 2
        try:
            with open(a.ojos or '', encoding='utf-8') as f:
                ojos = json.load(f)
        except (OSError, ValueError) as e:
            print(f'✗ --ojos: no pude leer la lectura independiente ({e})', file=sys.stderr)
            return 2
        declarados = {k: v for k, _, v in (x.partition('=') for x in a.a_ojo)}
        lect, mal = cotejar({**alm[fid], '_otros': otros_titulos(fid)}, ojos, declarados, historial.posts(), date.today().isoformat())
        for m in mal:
            print('✗', m)
        if mal:
            print(f'{fid}: {len(mal)} diferencia(s). No se publica hasta mirar la fuente y resolverlas.', file=sys.stderr)
            return 1
        with open(os.path.join(REPO, 'festivals', 'staging', fid + SUFIJO), 'w', encoding='utf-8') as f:
            json.dump({**alm[fid], 'lecturas': lect}, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print(f'✓ {fid}: {lect["premios"]} premios, las tres lecturas coinciden ({lect["maquina"]} por máquina, {len(lect["a_ojo"])} a ojo)')
        return 0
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
