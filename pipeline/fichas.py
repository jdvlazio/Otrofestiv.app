#!/usr/bin/env python3
"""Ficha de un post: TODO lo que dice, leído por máquina y cerrado dato por dato.

Por qué existe (3 dic 2026). El vigía bajaba un post y un agente decidía a ojo
si «traía dato». Medido ese día: de 233 posts en la bandeja, 194 quedaron
`sin_dato`; de esos, 135 no tenían ni una lámina bajada y solo 6 habían pasado
por el OCR. 67 decían «la app ya lo tiene» sin que nadie lo comparara. Un post
de FICC Moravia (DgddNlYKwu_) quedó `sin_dato` con «Dir: Cra 58 #84-40» pintado
en la lámina. Juan: «¿Para qué gastamos recursos en scraping si llega acá y
elegís a tu antojo?».

Qué hace con cada post:
  1. LEE TODO. Baja todas las láminas a fuentes/ig/<sc>/NN.jpg y las pasa por
     el OCR. De un video saca un cuadro por segundo con ffmpeg (no se
     reproduce nada: ni imagen ni audio) y los lee igual. También lee el pie.
  2. FICHA. De cada lámina y del pie saca cada dato que la app podría llevar:
     hora, fecha, obra, sede, dirección, precio, inscripción, premio,
     invitados/conversatorio, cambio (cancelación, reprogramación).
  3. COMPARA POR CÓDIGO contra el JSON publicado y el almacén de sedes. Lo que
     la app ya tiene igual queda `coincide`; lo demás queda `abierto`.
  4. CIERRE. Un dato abierto solo se cierra con `aplicado` (+ PR) o con
     `no_aplica` (+ motivo). bandeja.py no deja decidir un post con láminas sin
     leer ni con datos abiertos.

Comandos:
  fichas.py --fichar <sc>… [--festival <fid>]   lee y ficha (idempotente)
  fichas.py --ver <sc>                          la ficha, con lo abierto
  fichas.py --cerrar <sc> <id,id-id…> aplicado --pr N
  fichas.py --cerrar <sc> <id,id…> no_aplica --motivo "…"
  fichas.py --ilegible <sc> --motivo "…"        el post ya no existe / no baja
  fichas.py --cobertura [--festival <fid>]      todo post guardado de un
                                                festival vigilado está en la
                                                bandeja (los que falten entran)
Las fichas viven fuera del repo: ~/.otrofestiv/fichas/<sc>.json ($OTROFESTIV_FICHAS).
"""
import argparse
import glob
import io
import json
import os
import re
import subprocess
import sys
import unicodedata
from datetime import datetime, timedelta

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))
import bandeja  # noqa: E402
import direcciones_laminas as dl  # noqa: E402
import ocr  # noqa: E402

DIR = os.environ.get('OTROFESTIV_FICHAS') or os.path.expanduser('~/.otrofestiv/fichas')
VIGIA = f'{REPO}/fuentes/ig-vigia'
MAX_CUADROS = 120          # un cuadro por segundo; un reel de 2 min entra entero
ANTES = 14                 # días antes del inicio desde los que un post cuenta
CIERRES = ('aplicado', 'no_aplica')
CAMPOS = ('hora', 'fecha', 'obra', 'sede', 'direccion', 'precio', 'inscripcion',
          'premio', 'invitado', 'cambio')

_MES = {'enero': 1, 'ene': 1, 'febrero': 2, 'feb': 2, 'marzo': 3, 'mar': 3, 'abril': 4, 'abr': 4,
        'mayo': 5, 'may': 5, 'junio': 6, 'jun': 6, 'julio': 7, 'jul': 7, 'agosto': 8, 'ago': 8,
        'septiembre': 9, 'setiembre': 9, 'sep': 9, 'sept': 9, 'octubre': 10, 'oct': 10,
        'noviembre': 11, 'nov': 11, 'diciembre': 12, 'dic': 12}
_MESES = '|'.join(sorted(_MES, key=len, reverse=True))
# «7:00 p. m.», «7 PM», «19:00», «7:30pm», «19h30», «7 p.m»
RE_HORA = re.compile(r'(?<![\d:#/-])(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(a\.?\s?m\b\.?|p\.?\s?m\b\.?|hrs?\b|h\b)?', re.I)
# «3 de diciembre», «DIC 3», «3 dic»
RE_FECHA_A = re.compile(rf'(?<!\d)(\d{{1,2}})\s*(?:de\s+)?({_MESES})\b', re.I)
RE_FECHA_B = re.compile(rf'\b({_MESES})\.?\s+(\d{{1,2}})(?!\d|\s*[:.]\s*\d)', re.I)
RE_CLAVE = {
    'precio': re.compile(r'\$\s?\d|\b(entrada libre|entrada gratuita|gratis|gratuit[oa]|boleter[ií]a|boletas?|aporte voluntario|sin costo|'
                         r'valor\b|precio|taquilla|tuboleta|preventa)', re.I),
    'inscripcion': re.compile(r'(inscr[ií]b|inscripci[oó]n|reg[ií]strate|registro previo|previa inscripci|cupos? limitad|'
                              r'reserva tu|formulario|link en (la )?bio|forms\.gle|bit\.ly|https?://)', re.I),
    'premio': re.compile(r'\b(ganador[ae]?s?|premio|premiaci[oó]n|palmar[eé]s|menci[oó]n|mejor (pel[ií]cula|corto|documental|'
                         r'direcci[oó]n|animaci[oó]n|ficci[oó]n|largometraje|cortometraje|actor|actriz|guion|fotograf[ií]a|'
                         r'montaje|sonido)|jurado)', re.I),
    'invitado': re.compile(r'\b(conversatorio|conversaci[oó]n con|invitad[oa]s? especial|con la presencia|en compa[ñn][ií]a de|'
                           r'q\s?&\s?a|director[a]? presente|charla|masterclass|clase magistral|taller\b|panel\b|foro\b|modera)', re.I),
    'cambio': re.compile(r'\b(cancelad[oa]|se cancela|reprogram|aplazad[oa]|se aplaza|cambio de (hora|horario|sede|lugar|fecha|sala)|'
                         r'nuev[oa] (hora|horario|sede|lugar|fecha|funci[oó]n)|se traslada|ya no (ser[aá]|se)|fe de erratas|correcci[oó]n)', re.I),
}
RE_LUGAR = re.compile(r'^\s*(?:📍|lugar\s*:|sede\s*:|d[oó]nde\s*:)\s*(.{3,80})', re.I)


def plano(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]+', ' ', s)).strip()


# El OCR a veces devuelve letras cirílicas idénticas a las latinas: «6:00 р.м.»
# se leía como las 6 de la mañana porque «р.м» no es «p.m».
_CIRILICO = str.maketrans('АВЕКМНОРСТХаеморсух', 'ABEKMHOPCTXaemopcyx')


def _latin(s):
    return (s or '').translate(_CIRILICO)


_RE_SOLA = re.compile(r'^\s*(\d{1,2}):00\s*[|.]?\s*$')


def eje(lineas):
    """Índices de las líneas que son el EJE de una grilla horaria (9:00, 10:00,
    11:00… una por línea, de hora en hora): no son la hora de ninguna función."""
    out, i = set(), 0
    while i < len(lineas):
        j, prev = i, None
        while j < len(lineas):
            m = _RE_SOLA.match(lineas[j])
            if not m or (prev is not None and int(m.group(1)) != prev + 1):
                break
            prev = int(m.group(1))
            j += 1
        if j - i >= 3:
            out.update(range(i, j))
        i = max(j, i + 1)
    return out


def horas(linea):
    """Horas de una línea, a HH:MM. Un número suelto no es hora: exige minutos o am/pm/h."""
    out = []
    linea = _latin(linea)
    for m in RE_HORA.finditer(linea):
        h, mi, suf = int(m.group(1)), m.group(2), (m.group(3) or '').lower().replace('.', '').replace(' ', '')
        if mi is None and suf not in ('am', 'pm'):
            continue
        if mi is not None and not suf and '.' in m.group(0):
            continue                      # «3.50» sin am/pm: no es una hora
        mi = int(mi or 0)
        if h > 23 or mi > 59:
            continue
        if suf == 'pm' and h < 12:
            h += 12
        if suf == 'am' and h == 12:
            h = 0
        out.append(f'{h:02d}:{mi:02d}')
    return out


def fechas(linea, anio):
    out = []
    for m in RE_FECHA_A.finditer(linea):
        out.append((m.start(), int(m.group(1)), _MES[m.group(2).lower()]))
    for m in RE_FECHA_B.finditer(linea):
        out.append((m.start(), int(m.group(2)), _MES[m.group(1).lower()]))
    res = []
    for _, d, mes in sorted(out):   # en el orden en que la lámina las dice
        if 1 <= d <= 31:
            f = f'{anio}-{mes:02d}-{d:02d}'
            if f not in res:
                res.append(f)
    return res


def archivo_de(fid):
    """'bogoshorts2026' → festivals/bogoshorts-2026.json"""
    cands = [fid, re.sub(r'(?<=[a-z])(\d+)$', r'-\1', fid)]
    for c in cands:
        p = f'{REPO}/festivals/{c}.json'
        if os.path.exists(p):
            return p
    return None


def app_de(fid):
    """Lo que la app tiene publicado: funciones, títulos y sedes."""
    p = archivo_de(fid) if fid else None
    if not p:
        return None
    d = json.load(io.open(p, encoding='utf-8'))
    funcs, titulos = [], {}
    for f in d.get('films', []):
        nombres = [f.get('title'), f.get('title_en')] + list(f.get('titulos_anteriores') or [])
        hijos = [x for x in (f.get('film_list') or []) if isinstance(x, dict)]
        pases = [f] + [dict(f, **s) for s in (f.get('screenings') or []) if isinstance(s, dict)]
        for s in pases:
            funcs.append({'title': f.get('title'), 'day': s.get('day'), 'time': s.get('time'),
                          'venue': s.get('venue') or '', 'is_free': f.get('is_free'),
                          'registro': bool(f.get('registration_url') or f.get('requires_registration')),
                          'hijos': [h.get('title') for h in hijos]})
        for n in nombres + [h.get('title') for h in hijos] + [h.get('title_en') for h in hijos]:
            if n and len(plano(n)) >= 4:
                titulos[plano(n)] = f.get('title')
    fid_guion = os.path.basename(p)[:-5]
    sedes = dl.sedes_del_festival(fid_guion)
    for v in d.get('venues', []) if isinstance(d.get('venues'), list) else list(d.get('venues') or {}):
        sedes.setdefault(v, {'sid': None, 'address': None, 'alias': [], 'nombre_almacen': None})
    pal = f'{REPO}/festivals/staging/{fid_guion}-palmares.json'
    return {'fid': fid_guion, 'anio': int((d.get('festivalStartStr') or str(d.get('year') or datetime.now().year))[:4]),
            'funcs': funcs, 'titulos': titulos, 'sedes': sedes,
            'palmares': plano(json.dumps(json.load(io.open(pal, encoding='utf-8')).get('palmares') or [], ensure_ascii=False)) if os.path.exists(pal) else ''}


# ── 1. leer todo ─────────────────────────────────────────────────────────────

def cuadros_de(post, bajar=True):
    """Un cuadro por segundo de cada video del post. ffmpeg solo decodifica a
    archivos: no abre ventana ni saca sonido. → ([rutas], [motivos de fallo])"""
    sc = post['shortCode']
    urls = [u for u in (post.get('videoUrls') or []) if u]
    if post.get('videoUrl'):
        urls.append(post['videoUrl'])
    urls += [h['videoUrl'] for h in post.get('childPosts') or [] if h.get('videoUrl')]
    rutas, fallos = [], []
    for i, url in enumerate(dict.fromkeys(urls), 1):
        patron = f'{dl.LAMINAS}/{sc}/v{i:02d}-%03d.jpg'
        ya = sorted(glob.glob(f'{dl.LAMINAS}/{sc}/v{i:02d}-*.jpg'))
        if not ya and bajar:
            os.makedirs(os.path.dirname(patron), exist_ok=True)
            r = subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-an', '-i', url,
                                '-vf', 'fps=1', '-frames:v', str(MAX_CUADROS), '-q:v', '3', patron],
                               capture_output=True, text=True, timeout=300)
            ya = sorted(glob.glob(f'{dl.LAMINAS}/{sc}/v{i:02d}-*.jpg'))
            if not ya:
                fallos.append(f'video {i}: ffmpeg no sacó cuadros ({(r.stderr or "").strip()[:80]})')
        elif not ya:
            fallos.append(f'video {i}: sin cuadros en disco')
        rutas += ya
    return rutas, fallos


def leer(post, bajar=True):
    """{'laminas': [{n, ruta, lineas}], 'sin_leer': [texto]} — pie incluido como n='pie'."""
    partes, sin_leer, rutas = [], [], []
    for n, (ruta, url) in enumerate(dl.laminas_de(post, bajar), 1):
        if ruta is None:
            sin_leer.append(f'lámina {n}: no está en disco y no bajó ({url[:60]}…)')
        else:
            rutas.append((str(n), ruta))
    cuadros, fallos = cuadros_de(post, bajar)
    sin_leer += fallos
    rutas += [('v' + os.path.basename(r)[1:-4], r) for r in cuadros]
    leidas = ocr.leer([r for _, r in rutas])
    visto = set()
    for n, ruta in rutas:
        lin = leidas.get(ruta)
        if lin is None:
            sin_leer.append(f'lámina {n}: el OCR no la leyó ({os.path.relpath(ruta, REPO)})')
            continue
        if n.startswith('v'):
            # cuadros seguidos de un video repiten el mismo texto: se guarda una vez
            firma = plano(' '.join(lin))
            if not firma or firma in visto:
                continue
            visto.add(firma)
        partes.append({'n': n, 'ruta': os.path.relpath(ruta, REPO), 'lineas': lin})
    pie = [x for x in (post.get('caption') or '').split('\n') if x.strip()]
    partes.append({'n': 'pie', 'ruta': None, 'lineas': pie})
    return {'laminas': partes, 'sin_leer': sin_leer}


# ── 2 y 3. fichar y comparar ─────────────────────────────────────────────────

def _titulos_en(texto, app):
    t = f' {plano(texto)} '
    return sorted({oficial for n, oficial in app['titulos'].items() if f' {n} ' in t})


def _sede_de(texto, app):
    return dl.atar(texto, app['sedes']) if app['sedes'] else None


def datos_de(parte, app):
    """Los datos de UNA lámina (o del pie), ya comparados contra la app."""
    lin = parte['lineas']
    todo = '\n'.join(lin)
    out = []

    def dato(campo, valor, linea, estado, contra):
        out.append({'campo': campo, 'valor': valor, 'linea': linea.strip()[:160],
                    'estado': estado, 'contra': contra})

    obras = _titulos_en(todo, app) if app else []
    dias = fechas(todo, app['anio']) if app else []
    sede_ctx = _sede_de(todo, app) if app else None
    funcs = app['funcs'] if app else []
    for o in obras:
        dato('obra', o, next((x for x in lin if plano(o) in plano(x)), o), 'coincide', 'está en la app')
    grilla = eje(lin)
    for i, l in enumerate(lin):
        for h in ([] if i in grilla else horas(l)):
            ctx = ' '.join(lin[max(0, i - 3):i + 4])
            cand = [f for f in funcs if f['time'] == h and (not dias or f['day'] in dias)]
            # título cortado por la lámina («Manifiesto y aper…»): vale como comienzo del título
            cerca = [plano(x) for x in [l] + lin[i + 1:i + 3]]
            cerca = [re.sub(r'^(\d+ )+', '', x) for x in cerca]
            mias = [f for f in cand if f['title'] in obras or any(x in obras for x in f['hijos'])
                    or (len(plano(f['title'] or '')) >= 4 and plano(f['title']) in plano(todo))
                    or any(len(x) >= 8 and plano(f['title'] or '').startswith(x) for x in cerca)]
            if not app:
                dato('hora', h, l, 'abierto', 'festival sin JSON publicado: no hay contra qué comparar')
            elif mias:
                f = mias[0]
                dato('hora', h, l, 'coincide', f'«{f["title"]}» {f["day"]} {f["time"]} · {f["venue"]}')
            else:
                tiene = [f'{f["day"]} {f["time"]}' for f in funcs if f['title'] in obras][:4]
                que = (f'la app tiene {", ".join(obras)} en: {"; ".join(tiene) or "ninguna función"}' if obras
                       else 'ninguna función de la app a esa hora' + (f' el {", ".join(dias)}' if dias else '')
                       + ' con un título que esté en la lámina')
                dato('hora', h, ctx if len(l) < 12 else l, 'abierto', que)
        k = dl.clave(l)
        if k:
            ctx = ' '.join(lin[max(0, i - 4):i + 1])
            dueñas = [n for n, s in (app['sedes'] if app else {}).items()
                      if dl.misma(k, dl.clave(s['address'] or '') or '')]
            if dueñas:
                dato('direccion', k, l, 'coincide', f'{dueñas[0]}: {app["sedes"][dueñas[0]]["address"]}')
            else:
                n = _sede_de(ctx, app) if app else None
                dato('direccion', k, l, 'abierto',
                     f'{n}: el almacén tiene «{app["sedes"][n]["address"] or "—"}»' if n else 'ninguna sede con esa dirección')
        m = RE_LUGAR.match(l)
        if m and app:
            n = _sede_de(m.group(1), app)
            dato('sede', m.group(1).strip(), l, 'coincide' if n else 'abierto',
                 f'es «{n}»' if n else 'no se parece a ninguna sede del festival')
        for campo, rx in RE_CLAVE.items():
            if not rx.search(l):
                continue
            estado, contra = 'abierto', 'sin comparación automática: mirar la lámina y cerrar'
            mias = [f for f in funcs if f['title'] in obras]
            if campo == 'invitado':
                pl = plano(l)
                if pl == plano(rx.search(l).group(0)):
                    continue              # la palabra sola («TALLER») es un rótulo, no un dato
                dueño = next((of for n, of in (app['titulos'] if app else {}).items()
                              if len(pl) >= 8 and (pl in n or n in plano(' '.join(lin[i:i + 2])))), None)
                if dueño:
                    estado, contra = 'coincide', f'es la actividad «{dueño}», que está en la app'
            if campo == 'precio' and re.search(r'libre|gratuit|gratis|sin costo', l, re.I) and mias \
                    and all(f['is_free'] for f in mias):
                estado, contra = 'coincide', 'la app la marca gratis: ' + ', '.join(sorted({f['title'] for f in mias}))
            elif campo == 'inscripcion' and mias and all(f['registro'] for f in mias):
                estado, contra = 'coincide', 'la app ya pide inscripción: ' + ', '.join(sorted({f['title'] for f in mias}))
            elif campo == 'premio' and app and app['palmares'] and obras \
                    and all(plano(o) in app['palmares'] for o in obras):
                estado, contra = 'coincide', 'esas obras ya están en el palmarés cargado'
            dato(campo, rx.search(l).group(0), l, estado, contra)
    for d in dias:
        en_app = any(f['day'] == d for f in funcs)
        dato('fecha', d, next((x for x in lin if fechas(x, app['anio']) and d in fechas(x, app['anio'])), d),
             'coincide' if en_app else 'abierto',
             'día con funciones en la app' if en_app else 'la app no tiene nada ese día')
    if sede_ctx and not any(x['campo'] == 'sede' for x in out):
        dato('sede', sede_ctx, sede_ctx, 'coincide', 'sede del festival')
    return out


def ruta_ficha(sc):
    return os.path.join(DIR, f'{sc}.json')


def cargar(sc):
    p = ruta_ficha(sc)
    return json.load(io.open(p, encoding='utf-8')) if os.path.exists(p) else None


def guardar(f):
    os.makedirs(DIR, exist_ok=True)
    tmp = ruta_ficha(f['shortCode']) + '.tmp'
    io.open(tmp, 'w', encoding='utf-8').write(json.dumps(f, ensure_ascii=False, indent=1))
    os.replace(tmp, ruta_ficha(f['shortCode']))


def fichar(post, fid, ahora, bajar=True):
    """Lee y ficha un post. Re-correrla conserva los cierres ya hechos."""
    lectura = leer(post, bajar)
    app = app_de(fid)
    vieja = cargar(post['shortCode']) or {}
    cierres = {(d['lamina'], d['campo'], d['valor']): d for d in vieja.get('datos', [])
               if d['estado'] in CIERRES}
    datos, vistos = [], set()
    for parte in lectura['laminas']:
        for d in datos_de(parte, app):
            d['lamina'] = parte['n']
            if str(parte['n']).startswith('v'):
                # un video son muchos cuadros del mismo texto: el dato se ficha una vez
                llave = (str(parte['n']).split('-')[0], d['campo'], d['valor'], d['estado'])
                if llave in vistos:
                    continue
                vistos.add(llave)
            previo = cierres.get((d['lamina'], d['campo'], d['valor']))
            if previo and d['estado'] == 'abierto':
                d.update({k: previo[k] for k in ('estado', 'pr', 'motivo', 'cerrado') if k in previo})
            d['id'] = len(datos) + 1
            datos.append(d)
    f = {'shortCode': post['shortCode'], 'festival': fid, 'fichado': ahora.isoformat(timespec='seconds'),
         'esperadas': len(dl.urls_de(post)) or 1,
         'laminas': lectura['laminas'], 'sin_leer': lectura['sin_leer'], 'datos': datos}
    if vieja.get('ilegible'):
        f['ilegible'] = vieja['ilegible']
    guardar(f)
    return f


def _ids(texto):
    """'3,7-9' → [3, 7, 8, 9]"""
    out = []
    for x in texto.split(','):
        a, _, b = x.partition('-')
        out.extend(range(int(a), int(b or a) + 1))
    return out


def abiertos(f):
    return [d for d in f['datos'] if d['estado'] == 'abierto']


def impedimento(sc, decision=None):
    """Por qué este post NO se puede decidir todavía (None si se puede).
    La llama bandeja.decidir y bandeja.aplicado."""
    f = cargar(sc)
    if f is None:
        return f'sin ficha: `python3 pipeline/fichas.py --fichar {sc}` (lee TODAS las láminas)'
    if f['sin_leer'] and not f.get('ilegible'):
        return (f'{len(f["sin_leer"])} lámina(s) sin leer ({f["sin_leer"][0]}). Volver a traer el post y '
                f're-fichar; si ya no existe: `fichas.py --ilegible {sc} --motivo "…"`')
    ab = abiertos(f)
    if decision == 'sin_dato' and ab:
        return (f'{len(ab)} dato(s) abiertos — no es «sin dato»: '
                + '; '.join(f'#{d["id"]} {d["campo"]}={d["valor"]} (lám. {d["lamina"]})' for d in ab[:5])
                + f'. Cerrar cada uno: `fichas.py --cerrar {sc} <ids> aplicado --pr N` | `no_aplica --motivo "…"`')
    if decision == 'sin_dato' and any(d['estado'] == 'aplicado' for d in f['datos']):
        return 'tiene datos aplicados: no es «sin dato», es palmares o programacion'
    if decision == 'aplicado' and ab:
        return (f'{len(ab)} dato(s) siguen abiertos: '
                + '; '.join(f'#{d["id"]} {d["campo"]}={d["valor"]}' for d in ab[:5]))
    return None


def cerrar(f, ids, cierre, pr, motivo, ahora):
    if cierre not in CIERRES:
        raise ValueError(f'cierre inválido: {cierre} (uno de {", ".join(CIERRES)})')
    if cierre == 'aplicado' and not pr:
        raise ValueError('aplicado exige --pr')
    if cierre == 'no_aplica' and len((motivo or '').strip()) < 12:
        raise ValueError('no_aplica exige --motivo (qué dice la lámina y por qué no entra a la app)')
    por_id = {d['id']: d for d in f['datos']}
    for i in ids:
        if i not in por_id:
            raise ValueError(f'no hay dato #{i} en {f["shortCode"]}')
        if por_id[i]['estado'] == 'coincide':
            raise ValueError(f'#{i} ya coincide con la app: no se cierra a mano')
    for i in ids:
        d = por_id[i]
        d.update({'estado': cierre, 'cerrado': ahora.isoformat(timespec='seconds')})
        if pr:
            d['pr'] = int(pr)
        if motivo:
            d['motivo'] = motivo.strip()
    return f


# ── 4. cobertura ─────────────────────────────────────────────────────────────

def _ts(post):
    t = post.get('timestamp')
    if isinstance(t, (int, float)):
        return datetime.utcfromtimestamp(t).isoformat()
    return str(t or '')


def festivales():
    """id → {cuenta, inicio, fin}: config.js + las cuentas anotadas aparte."""
    import ig_vigia
    fests = dict(ig_vigia.festivales_config(io.open(ig_vigia.CONFIG, encoding='utf-8').read()))
    ctas = json.load(io.open(ig_vigia.CUENTAS, encoding='utf-8'))
    for fid, c in ctas.get('festivales', {}).items():
        if fid in fests and not fests[fid]['cuenta']:
            fests[fid]['cuenta'] = c
    for p in ctas.get('preonboarding', []):
        fests.setdefault(p['id'], {'cuenta': p['cuenta'], 'inicio': p['inicio'], 'fin': p['fin']})
    return fests


def cobertura(ahora, solo=None, ruta_bandeja=None, vigia=None, escribir=True, fests=None):
    """Posts guardados de un festival vigilado que NO están en la bandeja.
    Los mete (quedan `pendiente`) y los devuelve: [(fid, sc)]."""
    import ig_vigia
    ruta_bandeja = ruta_bandeja or bandeja.RUTA
    fests = festivales() if fests is None else fests
    hoy = ahora.date()
    b, anteriores = bandeja.cargar(ruta_bandeja), bandeja.ediciones()
    por_cuenta = {}
    for fid, f in fests.items():
        if not f.get('cuenta') or (solo and fid != solo.replace('-', '')):
            continue
        ini = datetime.strptime(f['inicio'], '%Y-%m-%d').date()
        fin = datetime.strptime(f['fin'], '%Y-%m-%d').date()
        if ini - timedelta(days=ig_vigia.CAMINO) <= hoy and (hoy <= fin or bandeja.se_mira(fid, f['fin'], hoy, b, anteriores)):
            por_cuenta.setdefault(f['cuenta'].lower(), []).append((fid, f['fin'], ini - timedelta(days=ANTES)))
    faltan = []
    for p in sorted(glob.glob(f'{vigia or VIGIA}/*.json')):
        try:
            post = json.load(io.open(p, encoding='utf-8'))
        except Exception:
            continue
        dueños = [(post.get('ownerUsername') or '').lower()]
        for co in post.get('coauthorProducers') or []:
            dueños.append((co.get('username') if isinstance(co, dict) else str(co)).lower())
        for cta in dueños:
            for fid, fin, desde in por_cuenta.get(cta, []):
                if _ts(post)[:10] < desde.isoformat():
                    continue
                en = b['posts'].get(post['shortCode'])
                if en is None or fid not in en['festivales']:
                    faltan.append((fid, post['shortCode']))
                    if escribir:
                        bandeja.ingresar(ruta_bandeja, fid, fin, post, ahora)
                        b = bandeja.cargar(ruta_bandeja)
    return faltan


def post_guardado(sc):
    p = f'{VIGIA}/{sc}.json'
    if not os.path.exists(p):
        raise ValueError(f'{sc} no está en fuentes/ig-vigia/ — traerlo primero')
    return json.load(io.open(p, encoding='utf-8'))


def pinta(f):
    print(f'── {f["shortCode"]} ({f["festival"]}) · {len(f["laminas"]) - 1} lámina(s) leída(s) de '
          f'{f["esperadas"]} + pie · {len(f["datos"])} dato(s), {len(abiertos(f))} abierto(s)')
    for s in f['sin_leer']:
        print(f'   ✗ SIN LEER: {s}')
    for d in f['datos']:
        marca = {'coincide': '✓', 'abierto': '✗', 'aplicado': '→', 'no_aplica': '·'}[d['estado']]
        extra = f' PR {d["pr"]}' if d.get('pr') else (f' — {d["motivo"]}' if d.get('motivo') else '')
        print(f'   {marca} #{d["id"]:<3} lám.{d["lamina"]:<4} {d["campo"]:<11} {d["valor"]:<22} '
              f'{d["estado"]}{extra}\n         «{d["linea"]}»\n         {d["contra"]}')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--fichar', nargs='+', metavar='SHORTCODE')
    g.add_argument('--ver', metavar='SHORTCODE')
    g.add_argument('--cerrar', nargs=3, metavar=('SHORTCODE', 'IDS', 'CIERRE'))
    g.add_argument('--ilegible', metavar='SHORTCODE')
    g.add_argument('--cobertura', action='store_true')
    ap.add_argument('--festival')
    ap.add_argument('--pr')
    ap.add_argument('--motivo')
    ap.add_argument('--sin-bajar', action='store_true')
    ap.add_argument('--hoy', help='ISO, para pruebas')
    a = ap.parse_args(argv)
    ahora = datetime.fromisoformat(a.hoy) if a.hoy else datetime.now()
    try:
        if a.fichar:
            b = bandeja.cargar(bandeja.RUTA)
            mal = 0
            for sc in a.fichar:
                fid = a.festival or (b['posts'].get(sc) or {}).get('festival')
                f = fichar(post_guardado(sc), fid, ahora, not a.sin_bajar)
                pinta(f)
                mal += bool(f['sin_leer'])
            return 1 if mal else 0
        if a.ver:
            f = cargar(a.ver)
            if f is None:
                raise ValueError(f'{a.ver} no tiene ficha')
            pinta(f)
            for p in f['laminas']:
                print(f'\n── lámina {p["n"]}' + (f' · {p["ruta"]}' if p['ruta'] else ''))
                for x in p['lineas']:
                    print('   ', x)
            return 0
        if a.cerrar:
            sc, ids, cierre = a.cerrar
            f = cargar(sc)
            if f is None:
                raise ValueError(f'{sc} no tiene ficha')
            guardar(cerrar(f, _ids(ids), cierre, a.pr, a.motivo, ahora))
            pinta(f)
            return 0
        if a.ilegible:
            f = cargar(a.ilegible)
            if f is None:
                raise ValueError(f'{a.ilegible} no tiene ficha: fichar primero (deja constancia de qué no bajó)')
            if not f['sin_leer']:
                raise ValueError(f'{a.ilegible} se leyó entero: no es ilegible')
            if len((a.motivo or '').strip()) < 12:
                raise ValueError('--motivo obligatorio: qué se intentó y por qué ya no se puede leer')
            f['ilegible'] = {'motivo': a.motivo.strip(), 'fecha': ahora.isoformat(timespec='seconds')}
            guardar(f)
            pinta(f)
            return 0
        faltan = cobertura(ahora, a.festival)
        for fid, sc in faltan:
            print(f'✗ {sc} ({fid}) estaba guardado y NO en la bandeja — ya entró como pendiente')
        if faltan:
            print(f'Cobertura: {len(faltan)} post(s) nunca habían entrado. Ficharlos y decidirlos.', file=sys.stderr)
            return 1
        print('✓ cobertura: todo post guardado de un festival vigilado está en la bandeja')
        return 0
    except ValueError as e:
        print(f'✗ {e}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
