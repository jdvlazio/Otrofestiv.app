#!/usr/bin/env python3
"""Vigía de Instagram por Apify: trae SOLO los posts nuevos de las cuentas de
los festivales vivos y los deja en fuentes/ig-vigia/.

Por qué Apify: sin sesión solo leemos posts cuyo enlace ya conocemos
(ig_sin_sesion.py); para saber QUÉ publicó una cuenta hace falta listar su
perfil, y eso con la cuenta de Juan está prohibido (memoria ig-sin-sesion).
Apify lo lista desde sus servidores. Plan gratis: US$5 al mes → todo aquí
está pensado para gastar lo mínimo.

Qué cuentas y cada cuánto (tiers):
  - en camino (empieza en ≤ CAMINO días) y en curso → cada corrida
  - terminado y sin cierre firme (palmarés tardío) → una vez al día, durante la
    ventana de ESE festival (bandeja.ventana)
  - el resto no se mira.
Las cuentas salen de `instagram:` en src/config.js y, para las que no lo
traen, de pipeline/ig-vigia-cuentas.json (que también lista pre-onboardings).

Historial (~/.otrofestiv/ig-vigia-estado.json): por cuenta, la fecha del
último post visto y de la última consulta. Cada corrida pide a Apify solo lo
publicado desde la consulta anterior, y descarta lo ya visto: nada se lee
(ni se paga) dos veces.

Fallo mudo: Apify a veces marca como exitosa una corrida bloqueada. Un ítem
con `error`, o una corrida de 3+ cuentas que vuelve sin ningún ítem, se
reporta como NO_PUDE_LEER — nunca como «sin novedades». La cuenta que falla
se reintenta sola una vez; si sigue fallando NO se marca consultada (la
próxima corrida pide de nuevo desde la última lectura buena) y a los 3 fallos
seguidos sale en ALERTA_FALLOS_SEGUIDOS. SIN_CUENTA_IG lista los festivales
del config, vivos o a ≤45 días, que no tienen cuenta: no se están mirando.

Uso:
  python3 pipeline/ig_vigia.py            # corre y reporta JSON
  python3 pipeline/ig_vigia.py --simular  # dice qué consultaría, sin gastar
  python3 pipeline/ig_vigia.py --hoy 2026-10-21T13:00   # reloj fijo (tests)
"""
import argparse
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import bandeja  # noqa: E402
CONFIG = os.path.join(RAIZ, 'src', 'config.js')
CUENTAS = os.path.join(RAIZ, 'pipeline', 'ig-vigia-cuentas.json')
ESTADO = os.path.expanduser('~/.otrofestiv/ig-vigia-estado.json')
SALIDA = os.path.join(RAIZ, 'fuentes', 'ig-vigia')

CAMINO = 7        # días antes del inicio en que se empieza a mirar
DIARIO_H = 20     # horas mínimas entre consultas de un festival terminado
TARDE_H = 68      # terminado y fuera de su ventana, sin cierre: cada 3 días
LIMITE = 5        # posts máximos por cuenta y corrida (26 oct: 10→5 para no pasar el plan gratis; 3 corridas al día bastan)
PRIMERA_VEZ_D = 3  # sin historial: mirar solo los últimos N días
# Pre-onboarding (24 nov 2026, Juan: los títulos se suman en cuanto salen, no al
# final). Festicine Antioquia anunció su selección y nadie la leyó: la cuenta se
# miraba solo los últimos 3 días. La ventana sigue en CAMINO (Juan: 7 días bastan,
# sin gastar de más); la primera lectura trae una sola vez su HISTORIAL.
HISTORIAL_D = 90
HISTORIAL_LIMITE = 40
SIN_BANDEJA = {'posts': {}, 'festivales': {}}
HISTORIAL = set()  # cuentas por montar; la llena main() (solo Bright Data trae historial)
ACTOR = 'apify~instagram-post-scraper'
# RESPALDO (2 nov 2026): lobstr.io, plan gratis de 100 posts/mes, sin cuenta de
# Instagram (lee solo lo público). Entra cuando a Apify le queda menos de
# APIFY_PISO_USD del mes o cuando una llamada a Apify falla por HTTP (el 502
# del 2 nov tumbó la corrida entera). Devuelve hasta 10 láminas por carrusel;
# las demás se bajan por el embed como siempre.
APIFY_PISO_USD = 1.0
LOBSTR_CRAWLER = 'd25fddae52eb78eb385e60bc2adb6d1e'   # Instagram Post Scraper
LOBSTR_SQUID = 'otrofestiv-vigia'
# lobstr NO respeta `hours_back` (2 nov: con 3 h devolvió posts de hace 15 y 20 h)
# y cobra cada post devuelto: se topa por cuenta y corrida más bajo que Apify
LOBSTR_LIMITE = 2
BRIGHTDATA_DATASET = 'gd_lk5ns7kz21pck8jpis'   # Instagram Posts
ACTOR_FB = 'apify~facebook-posts-scraper'
BRIGHTDATA_DATASET_FB = 'gd_lkaxegm826bjpoo9m5'   # Facebook - Pages Posts by Profile URL (colecta directa, sin discover)
# «Sin novedades» de Bright Data. El texto real (14 nov 2026, @festicinerio y
# @cineoriente) es «There are no public posts in the profile for the specified
# period» con error_code «dead_page» —el código miente: la cuenta existe—. El
# regex viejo pedía «no posts» literal y mandaba esas cuentas a Apify en cada
# corrida. Se reconoce el sentido, no una frase exacta.
SIN_NOVEDADES = re.compile(r'\bno\b[\w ]{0,30}\b(posts?|results|data)\b|not found any|\b0 posts'
                           r'|specified period|no_items', re.I)


def es_sin_novedades(txt):
    return bool(SIN_NOVEDADES.search(str(txt or '')))

_ENTRADA = re.compile(r"\n\s{2}'?([a-z0-9]+)'?\s*:\s*\{")


def festivales_config(texto):
    """id → {cuenta, inicio, fin} desde src/config.js (solo los que tienen fechas)."""
    out = {}
    pos = [(m.group(1), m.end()) for m in _ENTRADA.finditer(texto)]
    for i, (fid, ini) in enumerate(pos):
        seg = texto[ini:pos[i + 1][1] if i + 1 < len(pos) else len(texto)]
        s = re.search(r"festivalStartStr:'(\d{4}-\d\d-\d\d)", seg)
        e = re.search(r"festivalEndStr:'(\d{4}-\d\d-\d\d)", seg)
        if not (s and e):
            continue
        ig = re.search(r"instagram:'([^']+)'", seg)
        out[fid] = {'cuenta': ig.group(1) if ig else None,
                    'inicio': s.group(1), 'fin': e.group(1)}
    return out


def vigilados(config, cuentas, ahora, band=None):
    """Lista de {id, cuenta, tier} que tocan hoy. tier: 'vivo' (en curso o
    empieza mañana: cada corrida) | 'camino' | 'terminado' (una vez al día)."""
    fests = dict(config)
    for fid, cta in cuentas.get('festivales', {}).items():
        if fid in fests and not fests[fid]['cuenta']:
            fests[fid]['cuenta'] = cta
    for p in cuentas.get('preonboarding', []):
        fests.setdefault(p['id'], {'cuenta': p['cuenta'], 'inicio': p['inicio'], 'fin': p['fin'], 'pre': True})
    hoy = ahora.date()
    band, anteriores = band or SIN_BANDEJA, cuentas.get('palmares_anterior', {})
    out = []
    for fid, f in sorted(fests.items()):
        if not f['cuenta']:
            continue
        ini = datetime.strptime(f['inicio'], '%Y-%m-%d').date()
        fin = datetime.strptime(f['fin'], '%Y-%m-%d').date()
        if ini - timedelta(days=1) <= hoy <= fin:
            out.append({'id': fid, 'cuenta': f['cuenta'], 'tier': 'vivo', 'fin': f['fin']})
        elif ini - timedelta(days=CAMINO) <= hoy < ini - timedelta(days=1):
            # En camino: una vez al día. Apify cobra cada consulta aunque no haya
            # posts nuevos (~US$0,003 por cuenta): mirar 3 veces al día una cuenta
            # que publica una selección por semana era casi todo el gasto (26 oct).
            out.append({'id': fid, 'cuenta': f['cuenta'], 'tier': 'camino', 'fin': f['fin'], 'pre': bool(f.get('pre'))})
        elif fin < hoy and bandeja.se_mira(fid, f['fin'], hoy, band, anteriores):
            # Terminado: solo se mira por el palmarés, hasta su cierre en la bandeja.
            out.append({'id': fid, 'cuenta': f['cuenta'], 'tier': 'terminado', 'fin': f['fin'],
                        'tarde': hoy > bandeja.vence(fid, f['fin'], band['festivales'].get(fid), anteriores)})
    return out


def sin_cuenta(config, cuentas, ahora, dias=45, band=None):
    """Festivales del config vivos, terminados y aún en su ventana, o que
    empiezan en ≤`dias` días SIN cuenta de IG: el vigía no los puede mirar y
    nadie se entera (25 oct: Villa de Leyva y Miradas quedaron afuera)."""
    extra = dict(cuentas.get('festivales', {}))
    extra.update({p['id']: p['url'] for p in cuentas.get('facebook', [])})
    hoy = ahora.date()
    out = []
    for fid, f in sorted(config.items()):
        if f['cuenta'] or extra.get(fid):
            continue
        ini = datetime.strptime(f['inicio'], '%Y-%m-%d').date()
        fin = datetime.strptime(f['fin'], '%Y-%m-%d').date()
        if ini - timedelta(days=dias) <= hoy and (hoy <= fin or bandeja.se_mira(fid, f['fin'], hoy, band or SIN_BANDEJA, cuentas.get('palmares_anterior', {}))):
            out.append(fid)
    return out


def paginas_fb(cuentas, ahora, band=None):
    """Páginas de Facebook a mirar hoy (festivales que no usan IG: Funza, 25 oct).
    En ig-vigia-cuentas.json: "facebook": [{"id","url","inicio","fin"}]. Mismos
    tiers que IG (en camino / en curso / terminado, en su ventana)."""
    hoy = ahora.date()
    out = []
    for p in cuentas.get('facebook', []):
        ini = datetime.strptime(p['inicio'], '%Y-%m-%d').date()
        fin = datetime.strptime(p['fin'], '%Y-%m-%d').date()
        if ini - timedelta(days=CAMINO) <= hoy and (hoy <= fin or bandeja.se_mira(p['id'], p['fin'], hoy, band or SIN_BANDEJA, cuentas.get('palmares_anterior', {}))):
            out.append(p)
    return out


def apify_fb(urls, desde_iso, token):
    cuerpo = json.dumps({'startUrls': [{'url': u} for u in urls], 'resultsLimit': LIMITE,
                         'onlyPostsNewerThan': desde_iso}).encode()
    url = (f'https://api.apify.com/v2/acts/{ACTOR_FB}/run-sync-get-dataset-items'
           f'?token={token}&timeout=280')
    req = urllib.request.Request(url, cuerpo, {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


def clasificar_fb(items, paginas, estado):
    """Agrupa por página los posts nuevos (por inputUrl/facebookUrl) y marca las que fallaron.

    Una página que trajo algún post (o «sin posts nuevos») está LEÍDA aunque la
    misma respuesta traiga además una fila de error suya: Bright Data lo hace.
    Un error sin URL (Apify «content isn't available» de UNA página) se carga
    solo a las páginas que no llegaron; antes iba a '*' y tumbaba las 7 (6 dic 2026)."""
    norm = lambda u: (u or '').rstrip('/').lower()
    por_url = {norm(p['url']): p['id'] for p in paginas}
    nuevos = {p['id']: [] for p in paginas}
    leidas, errores, huerfanos = set(), {}, []
    for it in items:
        pid = por_url.get(norm(it.get('inputUrl'))) or por_url.get(norm(it.get('facebookUrl')))
        if it.get('error') == 'no_items':
            if pid:
                leidas.add(pid)
            continue  # sin posts nuevos desde la fecha: no es un fallo
        if it.get('error'):
            msg = str(it.get('errorDescription') or it.get('error'))
            if pid:
                errores.setdefault(pid, msg)
            else:
                huerfanos.append(msg)
            continue
        if not pid:
            continue
        leidas.add(pid)
        ult = estado.get('fb:' + pid, {}).get('ultimo_post')
        ts = (it.get('time') or '').replace('Z', '').split('.')[0][:19]
        if ult and ts <= ult:
            continue
        nuevos[pid].append(it)
    sin_leer = {pid: m for pid, m in errores.items() if pid not in leidas}
    if huerfanos:
        for p in paginas:
            if p['id'] not in leidas and p['id'] not in sin_leer:
                sin_leer[p['id']] = huerfanos[0]
    if not items and paginas:
        sin_leer['*'] = 'la fuente devolvió 0 ítems'
    return nuevos, sin_leer


def toca(v, estado, ahora):
    """¿Se consulta esta cuenta en esta corrida? (camino y terminados: una vez al día)."""
    if v['tier'] == 'vivo':
        return True
    ult = estado.get(v['cuenta'], {}).get('consultado')
    # Fuera de su ventana y sin cierre: cada 3 días. Se pide desde la última
    # lectura, así que no se pierde ningún post y cuesta un tercio.
    horas = TARDE_H if v.get('tarde') else DIARIO_H
    return not ult or ahora - datetime.fromisoformat(ult) >= timedelta(hours=horas)


def desde(cuentas, estado, ahora, historial=()):
    """Fecha mínima a pedir: la consulta anterior más vieja entre las cuentas
    (menos 1 h de margen). Lo publicado antes ya se vio; lo repetido en el
    margen lo descarta `clasificar` por la fecha del último post visto."""
    fechas = []
    for c in cuentas:
        u = estado.get(c, {}).get('consultado')
        fechas.append(datetime.fromisoformat(u) - timedelta(hours=1) if u
                      else ahora - timedelta(days=HISTORIAL_D if c in historial else PRIMERA_VEZ_D))
    return min(fechas).strftime('%Y-%m-%dT%H:%M:%S')


def apify_por_cuenta(cuentas, estado, ahora, token):
    """Una llamada por cuenta, cada una desde SU última consulta (26 oct). Con
    una sola llamada desde la fecha más vieja del grupo, Apify devolvía —y
    cobraba— posts de las cuentas recientes que ya teníamos. Apify cobra por
    ítem devuelto, no por llamada: partirlas no cuesta más. En paralelo."""
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=5) as ex:
        lotes = ex.map(lambda c: apify([c], desde([c], estado, ahora), token), cuentas)
    return [it for lote in lotes for it in lote]


CRUDAS = {}       # cuenta → fechas de TODO lo que devolvió la última lectura (también lo repetido)


def clasificar(items, cuentas, estado):
    """Separa por cuenta los posts nuevos y detecta las cuentas que no se leyeron."""
    nuevos = {c: [] for c in cuentas}
    CRUDAS.update({c: [] for c in cuentas})
    errores = {}
    for it in items:
        if it.get('error') == 'no_items':
            continue  # «Empty or private data»: no hay posts nuevos desde la fecha pedida, NO es un bloqueo (25 oct: FICPA «fallaba» a diario por no publicar)
        if it.get('error'):
            c = (it.get('username') or it.get('inputUrl') or '').rstrip('/').split('/')[-1]
            errores[c] = it.get('errorDescription') or it.get('error')
            continue
        c = it.get('ownerUsername')
        if it.get('_cuenta') in CRUDAS:
            CRUDAS[it['_cuenta']].append(it.get('timestamp'))
        if c not in nuevos:
            # Post colaborativo: lo publica otra cuenta CON el festival como
            # coautor (25 oct: la cancelación de «Las pesadillas del siervo»
            # en Ficcali salió así y el vigía la descartó). Cuenta como del
            # festival. Solo etiquetado (sin coautoría) sigue descartado.
            coautores = {x.get('username') for x in it.get('coauthorProducers') or []}
            c = next((x for x in cuentas if x in coautores), None)
            if not c:
                continue
        if not it.get('_cuenta'):
            CRUDAS[c].append(it.get('timestamp'))
        ult = estado.get(c, {}).get('ultimo_post')
        ts = (it.get('timestamp') or '').replace('Z', '').split('.')[0]
        if ult and ts <= ult:
            continue
        nuevos[c].append(it)
    sin_leer = {c: str(errores[c]) for c in cuentas if c in errores}
    if not items and len(cuentas) >= 3:
        # ninguna de varias cuentas publicó nada: más probable un bloqueo mudo
        sin_leer['*'] = f'Apify devolvió 0 ítems para {len(cuentas)} cuentas'
    return nuevos, sin_leer


def apify(cuentas, desde_iso, token):
    """Un error HTTP de Apify (502, 429…) ya no tumba la corrida (2 nov): vuelve
    como ítem de error por cuenta, que `clasificar` manda a NO_PUDE_LEER y el
    respaldo de lobstr reintenta."""
    try:
        return _apify(cuentas, desde_iso, token)
    except Exception as ex:  # noqa: BLE001 — urllib, timeout, JSON roto: todo es «no se leyó»
        return [{'error': 'http', 'errorDescription': f'Apify: {ex}', 'username': c} for c in cuentas]


def _apify(cuentas, desde_iso, token, limite=LIMITE):
    cuerpo = json.dumps({'username': cuentas, 'resultsLimit': limite,
                         'onlyPostsNewerThan': desde_iso, 'skipPinnedPosts': True}).encode()
    url = (f'https://api.apify.com/v2/acts/{ACTOR}/run-sync-get-dataset-items'
           f'?token={token}&timeout=280')
    req = urllib.request.Request(url, cuerpo, {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


def brightdata_fb(paginas, estado, ahora, clave, espera=8, intentos=100):
    """Bright Data para Facebook (14 nov 2026): los posts de cada página desde su
    última consulta, con la forma de un ítem de Apify FB para `clasificar_fb`.
    La página sin posts en el rango es «sin novedades»; otra fila sin post es un
    error de ESA página."""
    norm = lambda u: (u or '').rstrip('/').lower()
    try:
        entrada = [{'url': p['url'], 'num_of_posts': LIMITE,
                    'start_date': datetime.fromisoformat(desde(['fb:' + p['id']], estado, ahora)).strftime('%m-%d-%Y')}
                   for p in paginas]
        res = _brightdata(clave, BRIGHTDATA_DATASET_FB, '', entrada, espera, intentos)
    except Exception as ex:  # noqa: BLE001
        return [{'error': 'http', 'errorDescription': f'Bright Data FB: {ex}', 'inputUrl': p['url']} for p in paginas]
    out, vistas = [], set()
    for x in res:
        u = (x.get('input') or {}).get('url') or ''
        vistas.add(norm(u))
        if x.get('post_id'):
            out.append(brightdata_fb_a_apify(x))
        elif es_sin_novedades(x.get('error') or x.get('warning')):
            out.append({'error': 'no_items', 'inputUrl': u})
        else:
            out.append({'error': 'http', 'inputUrl': u,
                        'errorDescription': f"Bright Data FB: {x.get('error') or x.get('warning') or 'fila sin post'}"})
    return out


def brightdata_fb_a_apify(x):
    """Un post de Bright Data FB con la forma de un ítem de Apify FB."""
    return {'inputUrl': (x.get('input') or {}).get('url'), 'facebookUrl': x.get('page_url') or x.get('user_url'),
            'url': x.get('url'), 'postId': x.get('post_id'), 'time': x.get('date_posted') or '',
            'text': x.get('content') or '', 'media': x.get('attachments') or [], '_via': 'brightdata'}


def fuentes_fb(token, saldo_apify):
    """Misma cascada que IG: Bright Data primero; Apify solo si queda sobre el piso."""
    out = []
    bd = os.environ.get('BRIGHTDATA_API_KEY')
    if bd:
        out.append(('brightdata', lambda ps, es, ah: brightdata_fb(ps, es, ah, bd)))
    if saldo_apify is None or saldo_apify >= APIFY_PISO_USD:
        out.append(('apify', lambda ps, es, ah: _apify_fb_seguro(ps, es, ah, token)))
    return out


def _apify_fb_seguro(paginas, estado, ahora, token):
    try:
        return apify_fb([p['url'] for p in paginas], desde(['fb:' + p['id'] for p in paginas], estado, ahora), token)
    except Exception as e:  # noqa: BLE001 — una falla de FB no tumba la corrida de IG
        return [{'error': 'http', 'errorDescription': f'Apify FB: {e}', 'inputUrl': p['url']} for p in paginas]


def cascada_fb(paginas, estado, ahora, fuentes):
    """Cada página con la primera fuente que la lee. Devuelve (nuevos, sin_leer, vía)."""
    nuevos = {p['id']: [] for p in paginas}
    via, pend, sin_leer = {}, list(paginas), {}
    for nombre, leer in fuentes:
        if not pend:
            break
        if nombre == 'apify' and any(f == 'brightdata' for f, _ in fuentes):
            guardia_apify(via, sin_leer, [p['id'] for p in pend])
        n, s = clasificar_fb(leer(pend, estado, ahora), pend, estado)
        for p in pend:
            if p['id'] not in s and '*' not in s:
                nuevos[p['id']] = n[p['id']]
                via[p['id']] = nombre
        sin_leer = {p['id']: f'{nombre}: {s.get(p["id"]) or s.get("*")}' for p in pend
                    if p['id'] in s or '*' in s}
        pend = [p for p in pend if p['id'] in sin_leer]
    if not fuentes:
        sin_leer = {p['id']: f'Apify bajo el piso de US${APIFY_PISO_USD:g} y sin Bright Data' for p in paginas}
    elif pend and all(n != 'apify' for n, _ in fuentes):
        sin_leer = {p['id']: f'{sin_leer[p["id"]]} · Apify saltado (bajo el piso de US${APIFY_PISO_USD:g})'
                    for p in pend}
    return nuevos, sin_leer, via


def vigilar_fb(cuentas_json, estado, ahora, token, informe, saldo_apify=None, fuentes=None):
    paginas = paginas_fb(cuentas_json, ahora, bandeja.cargar(bandeja.RUTA))
    informe['facebook_consultadas'] = [f"{p['id']} {p['url']}" for p in paginas]
    informe['nuevos_facebook'] = []
    if not paginas:
        return
    fuentes = fuentes_fb(token, saldo_apify) if fuentes is None else fuentes
    nuevos, sin_leer, informe['via_facebook'] = cascada_fb(paginas, estado, ahora, fuentes)
    for p in paginas:
        k = 'fb:' + p['id']
        e = estado.setdefault(k, {})
        if p['id'] in sin_leer:
            informe['NO_PUDE_LEER'][k] = sin_leer[p['id']]
            e['fallos'] = e.get('fallos', 0) + 1
            continue
        e['fallos'] = 0
        e['consultado'] = ahora.isoformat(timespec='seconds')
        for it in sorted(nuevos[p['id']], key=lambda x: x.get('time', '')):
            ts = (it.get('time') or '').replace('Z', '').split('.')[0][:19]
            json.dump(it, open(os.path.join(SALIDA, f"fb-{it.get('postId')}.json"), 'w'), ensure_ascii=False)
            e['ultimo_post'] = max(e.get('ultimo_post', ''), ts)
            informe['nuevos_facebook'].append({'festival': p['id'], 'fecha': ts, 'post': it.get('url'),
                                               'imagenes': len(it.get('media') or []),
                                               'texto': (it.get('text') or '')[:300]})
            anotar_enlaces(informe, [p['id']], it.get('url'), it.get('text') or '')


def apify_saldo(token):
    """USD que le quedan a Apify en el mes, o None si no se pudo saber."""
    try:
        with urllib.request.urlopen(f'https://api.apify.com/v2/users/me/limits?token={token}', timeout=30) as r:
            d = json.load(r)['data']
        return d['limits']['maxMonthlyUsageUsd'] - d['current']['monthlyUsageUsd']
    except Exception:  # noqa: BLE001
        return None


def _lobstr(metodo, ruta, clave, cuerpo=None):
    req = urllib.request.Request(f'https://api.lobstr.io/v1/{ruta}', method=metodo,
                                 data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
                                 headers={'Authorization': f'Token {clave}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def lobstr_a_apify(x):
    """Un resultado de lobstr con la forma de un ítem de Apify: así `clasificar`,
    el informe y ig_posts.py lo leen sin saber de dónde vino."""
    hijos = [x[f'child_post_{i}'] for i in range(1, 11) if isinstance(x.get(f'child_post_{i}'), dict)]
    ts = x.get('timestamp_datetime') or ''
    return {'shortCode': x.get('shortcode'), 'url': x.get('url'), 'timestamp': ts,
            'ownerUsername': x.get('owner_username'), 'caption': x.get('caption') or '',
            'coauthorProducers': [{'username': c.get('username')} for c in x.get('coauthors') or []],
            'displayUrl': x.get('display_url'), 'type': x.get('media_type'),
            'childPosts': [{'displayUrl': h.get('display_url')} for h in hijos],
            'laminas_total': x.get('carousel_media_count') or len(hijos),
            '_via': 'lobstr'}


def completar_laminas(it, leer=None):
    """lobstr corta el carrusel en 10 láminas (2 nov: MIDBO publicó uno de 20).
    Si el post tiene más, se piden todas al embed público —gratis, sin cuenta—.
    Si el embed falla, queda lo que trajo lobstr y `laminas_incompletas` lo dice."""
    total = it.get('laminas_total') or 0
    if total <= len(it.get('childPosts') or []):
        return it
    try:
        if leer is None:
            from ig_carrusel import laminas as leer
        it['childPosts'] = [{'displayUrl': l['url']} for l in leer(it['shortCode'])['laminas']]
    except BaseException:  # noqa: BLE001 — ig_carrusel sale con SystemExit
        it['laminas_incompletas'] = f"{len(it['childPosts'])} de {total} (el embed no las sirvió)"
    return it


def lobstr_por_cuentas(cuentas, desde_iso, clave, ahora, espera=5, intentos=60):
    """Una corrida de lobstr para estas cuentas, desde `desde_iso`. Reusa un
    solo squid (lo vacía y le pone las tareas de hoy). Cobra 1 crédito por post
    devuelto; `max_results` lo topa. Un fallo devuelve ítems de error, como Apify."""
    import time
    try:
        sq = next((q for q in _lobstr('GET', 'squids?limit=100', clave).get('data', [])
                   if q.get('name') == LOBSTR_SQUID), None)
        if not sq:
            sq = _lobstr('POST', 'squids', clave, {'crawler': LOBSTR_CRAWLER, 'name': LOBSTR_SQUID})
        horas = max(1, int((ahora - datetime.fromisoformat(desde_iso)).total_seconds() // 3600) + 1)
        _lobstr('POST', f"squids/{sq['id']}/empty", clave, {'type': 'url'})
        _lobstr('POST', f"squids/{sq['id']}", clave, {'params': {
            'hours_back': horas, 'max_results': LOBSTR_LIMITE, 'enrich_comments': False, 'skip_pinned_posts': True}})
        _lobstr('POST', 'tasks', clave, {'squid': sq['id'], 'tasks': [{'url': c} for c in cuentas]})
        run = _lobstr('POST', 'runs', clave, {'squid': sq['id']})
        for _ in range(intentos):
            time.sleep(espera)
            # GET runs/<id> no trae `is_done` (solo la lista de corridas): se mira
            # `ended_at`/`status` (2 nov: la corrida terminó en 5 s y se esperó 6 min)
            g = _lobstr('GET', f"runs/{run['id']}", clave)
            if g.get('is_done') or g.get('ended_at') or g.get('status') in ('done', 'error', 'aborted'):
                break
        else:
            raise TimeoutError('la corrida de lobstr no terminó')
        res, pag = [], 1
        while True:
            r = _lobstr('GET', f"results?squid={sq['id']}&run={run['id']}&page={pag}&page_size=100", clave)
            res += r.get('data', [])
            if not r.get('next'):
                break
            pag += 1
        return [completar_laminas(lobstr_a_apify(x)) for x in res]
    except Exception as ex:  # noqa: BLE001
        return [{'error': 'http', 'errorDescription': f'lobstr: {ex}', 'username': c} for c in cuentas]


def _brightdata(clave, dataset, extra, entrada, espera=8, intentos=100):
    """Dispara una colecta en Bright Data, espera el snapshot y devuelve sus filas."""
    import subprocess
    import time

    def api(metodo, ruta, cuerpo=None):
        a = ['curl', '-sS', '--max-time', '60', '-X', metodo, f'https://api.brightdata.com/datasets/v3/{ruta}',
             '-H', f'Authorization: Bearer {clave}', '-H', 'Content-Type: application/json']
        if cuerpo is not None:
            a += ['-d', json.dumps(cuerpo)]
        out = subprocess.run(a, capture_output=True, text=True, check=True).stdout
        try:
            return json.loads(out)
        except json.JSONDecodeError:
            raise RuntimeError(out.strip()[:200])
    sid = api('POST', f'trigger?dataset_id={dataset}&include_errors=true{extra}&format=json', entrada).get('snapshot_id')
    if not sid:
        raise RuntimeError('sin snapshot_id')
    for _ in range(intentos):
        p = api('GET', f'progress/{sid}')
        if p.get('status') in ('ready', 'failed'):
            break
        time.sleep(espera)
    if p.get('status') != 'ready':
        raise RuntimeError(f"snapshot {p.get('status')}")
    res = api('GET', f'snapshot/{sid}?format=json')
    return res if isinstance(res, list) else [res]


def _cuenta_de(x):
    """La cuenta que se PIDIÓ en una fila de Bright Data (un colaborativo lo firma otra)."""
    u = ((x.get('discovery_input') or x.get('input') or {}).get('url') or '').rstrip('/').split('/')[-1]
    return u or x.get('user_posted') or ''


def brightdata_confirmado(clave, entrada, espera=8, intentos=100):
    """Un «no hay posts» se pregunta DOS veces. 28 dic 2026: la misma consulta de
    @quibdoafricafilmfestival (21–26 sep, los días de sus ganadores) dio 0 posts y
    minutos después 9; el vigía daba el 0 por bueno y no volvía sobre esos días."""
    def pedir(e):
        return _brightdata(clave, BRIGHTDATA_DATASET, '&type=discover_new&discover_by=url', e, espera, intentos)
    res = pedir(entrada)
    con = {_cuenta_de(x) for x in res if x.get('shortcode')}
    malas = {_cuenta_de(x) for x in res if not x.get('shortcode') and not es_sin_novedades(x.get('error') or x.get('warning'))}
    vacias = [e for e in entrada if e['url'].rstrip('/').split('/')[-1] not in con | malas]
    if not vacias:
        return res
    otra = {e['url'].rstrip('/').split('/')[-1] for e in vacias}
    try:
        dos = pedir(vacias)
    except Exception as ex:  # noqa: BLE001 — solo fallan las vacías, no el lote (se pagaría dos veces)
        dos = [{'error': f'segunda pregunta: {ex}', 'input': {'url': e['url']}} for e in vacias]
    # ni un post ni un «no hay posts»; una fila sin cuenta solo vale si se pidió una sola
    mudas = set() if dos and len(vacias) == 1 else otra - {_cuenta_de(x) for x in dos}
    dos += [{'error': 'respuesta vacía dos veces', 'input': {'url': e['url']}} for e in vacias
            if e['url'].rstrip('/').split('/')[-1] in mudas]
    return [x for x in res if _cuenta_de(x) not in otra] + dos


def desde_dia(c, estado, ahora, nuevas=()):
    """Desde qué día se le pide una cuenta a Bright Data: el de su último post
    conocido. Volver a recibirlo (1 crédito) prueba que la fuente sí miró."""
    d, u = desde([c], estado, ahora, nuevas), estado.get(c, {}).get('ultimo_post')
    return datetime.fromisoformat(min(d, u) if u and c not in nuevas else d)


def brightdata_por_cuentas(cuentas, estado, ahora, clave, espera=8, intentos=100):
    """Bright Data, «Instagram Posts – discover by url»: los posts de cada perfil
    desde su última consulta (`start_date`, por DÍA: lo repetido lo descarta
    `clasificar`). 1 crédito por post; plan gratis 5.000/mes con freno duro al
    agotarse (devuelve error, nunca cobra). Trae TODAS las láminas."""
    try:
        nuevas = {c for c in cuentas if c in HISTORIAL and not estado.get(c, {}).get('consultado')}
        entrada = [{'url': f'https://www.instagram.com/{c}/', 'num_of_posts': HISTORIAL_LIMITE if c in nuevas else LIMITE,
                    'start_date': desde_dia(c, estado, ahora, nuevas).strftime('%m-%d-%Y')}
                   for c in cuentas]
        res = brightdata_confirmado(clave, entrada, espera, intentos)
        items = [{**brightdata_a_apify(x), '_cuenta': _cuenta_de(x)} for x in res if x.get('shortcode')]
        # una fila sin post es un error de ESE perfil (privado, bloqueo…): no se leyó;
        # la que avisa que no hay posts en el rango es «sin novedades»
        malos = {}
        for x in res:
            if x.get('shortcode'):
                continue
            u = _cuenta_de(x)
            txt = str(x.get('error') or x.get('warning') or '')
            if u and not es_sin_novedades(txt):
                malos[u] = txt or 'fila sin post'
        return items + [{'error': 'http', 'errorDescription': f'Bright Data: {malos[c]}', 'username': c}
                        if c in malos else {'error': 'no_items', 'username': c} for c in cuentas]
    except Exception as ex:  # noqa: BLE001
        return [{'error': 'http', 'errorDescription': f'Bright Data: {ex}', 'username': c} for c in cuentas]


def brightdata_a_apify(x):
    """Un post de Bright Data con la forma de un ítem de Apify."""
    laminas = [p.get('url') for p in x.get('post_content') or [] if isinstance(p, dict)]
    return {'shortCode': x.get('shortcode'), 'url': x.get('url'), 'timestamp': x.get('date_posted') or '',
            'ownerUsername': x.get('user_posted'), 'caption': x.get('description') or '',
            'coauthorProducers': [{'username': c.get('username') if isinstance(c, dict) else c}
                                  for c in x.get('coauthor_producers') or []],
            'displayUrl': x.get('thumbnail') or (laminas[0] if laminas else None),
            'type': x.get('content_type'),
            'childPosts': [{'displayUrl': u} for u in laminas] if len(laminas) > 1 else [],
            'videoUrls': [u for u in x.get('videos') or [] if isinstance(u, str)],
            '_via': 'brightdata'}


def fuentes_ig(token, saldo_apify):
    """La CASCADA (Juan, 2 nov 2026): de mayor a menor cupo gratis. Si una se
    agota o falla, la cuenta pasa a la siguiente. Bright Data ~5.000 posts/mes ·
    Apify US$5/mes (se salta bajo APIFY_PISO_USD) · lobstr 100 posts/mes."""
    out = []
    bd = os.environ.get('BRIGHTDATA_API_KEY')
    if bd:
        out.append(('brightdata', lambda cs, es, ah: brightdata_por_cuentas(cs, es, ah, bd)))
    if saldo_apify is None or saldo_apify >= APIFY_PISO_USD:
        out.append(('apify', lambda cs, es, ah: apify_por_cuenta(cs, es, ah, token)))
    lo = os.environ.get('LOBSTR_API_KEY')
    if lo:
        out.append(('lobstr', lambda cs, es, ah: lobstr_una_vez_al_dia(cs, es, ah, lo)))
    return out


def lobstr_una_vez_al_dia(cuentas, estado, ahora, clave):
    """lobstr cobra cada post que devuelve aunque sea viejo (no respeta
    `hours_back`) y tiene 100 al mes. Del 2 al 9 nov 2026 se gastó entero en 8
    días: Bright Data no leía @semanadelcinecolombiano y cada corrida (3 al día)
    caía a lobstr. Por eso: una sola vez al día por cuenta. La cuenta que ya lo
    usó hoy queda sin leer (sale en NO_PUDE_LEER) hasta mañana."""
    hoy = ahora.date().isoformat()
    van = [c for c in cuentas if (estado.get(c) or {}).get('lobstr_dia') != hoy]
    fuera = [{'error': 'cupo', 'errorDescription': 'lobstr: ya se usó hoy con esta cuenta (1 vez al día)',
              'username': c} for c in cuentas if c not in van]
    for c in van:
        estado.setdefault(c, {})['lobstr_dia'] = hoy
    return (lobstr_por_cuentas(van, desde(van, estado, ahora), clave, ahora) if van else []) + fuera


class ApifyIndebido(RuntimeError):
    """Se iba a leer con Apify algo que Bright Data ya leyó o que no falló de verdad."""


def guardia_apify(via, sin_leer, pendientes):
    """GUARDIÁN (14 nov 2026): Apify solo lee lo que Bright Data no pudo leer DE
    VERDAD. Antes de cada lectura de Apify: ninguna pendiente puede venir leída
    por Bright Data, y cada una tiene que traer un fallo previo que no sea «sin
    novedades». Si no, se frena la corrida en vez de gastar Apify en silencio
    (así se fue el cupo de noviembre)."""
    malas = [c for c in pendientes
             if via.get(c) == 'brightdata' or c not in sin_leer or es_sin_novedades(sin_leer[c])]
    if malas:
        raise ApifyIndebido(f'Apify iba a leer {malas} sin que Bright Data fallara de verdad')


def cascada(cuentas, estado, ahora, fuentes):
    """Cada cuenta se lee con la primera fuente que la sirve. Devuelve
    (nuevos, sin_leer, vía por cuenta). Una cuenta sin novedades NO pasa a la
    siguiente fuente: «no publicó» no es «no se pudo leer»."""
    nuevos = {c: [] for c in cuentas}
    via, pendientes, sin_leer = {}, list(cuentas), {}
    for nombre, leer in fuentes:
        if not pendientes:
            break
        if nombre == 'apify' and any(f == 'brightdata' for f, _ in fuentes):
            guardia_apify(via, sin_leer, pendientes)
        n, s = clasificar(leer(pendientes, estado, ahora), pendientes, estado)
        for c in pendientes:
            if c not in s and '*' not in s:
                nuevos[c], via[c] = n[c], nombre
        sin_leer = {c: f'{nombre}: {s.get(c) or s.get("*")}' for c in pendientes if c in s or '*' in s}
        pendientes = list(sin_leer)
    if not fuentes:
        sin_leer = {c: 'ninguna fuente de Instagram configurada' for c in cuentas}
    return nuevos, sin_leer, via


# ── Enlaces escritos en los posts (14 nov 2026) ──────────────────────────
# @bogoshorts publicó 5 bit.ly en un pie (catálogos, programación y la
# boletería de la Cinemateca) y ninguno entró al inventario de fuentes: el
# vigía guardaba el texto pero nadie abría sus enlaces. Ahora cada URL del pie
# se resuelve (acortadores) y entra a festivals/staging/<fid>-fuentes.json como
# `sin-revisar`, con el post como origen; FUENTES_NUEVAS lo lista en el informe.
_URL = re.compile(r'(?:https?://|(?<![\w@.])(?:www\.)?(?:[a-z0-9-]+\.)+(?:ly|ee|gl|co|com|org|net|gov|edu|io|me|ai|link|bio|app|site|info|tv|to|cl|ar|mx|pe|ec|br)/)[^\s<>"\'()\[\]{}]*', re.I)


def extraer_urls(texto):
    """Todas las URLs del pie, con o sin esquema (bit.ly/xxx → https://bit.ly/xxx), sin duplicar."""
    out = []
    for m in _URL.finditer(texto or ''):
        u = m.group(0).rstrip('.,;:!?…»”’')
        if not u.lower().startswith('http'):
            u = 'https://' + u
        if u not in out:
            out.append(u)
    return out


def resolver(url, timeout=6):
    """Sigue las redirecciones (bit.ly, linktr.ee…); si falla, la URL tal cual."""
    try:
        req = urllib.request.Request(url, method='HEAD', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.geturl() or url
    except Exception:
        return url


def fid_inventario(fid):
    """cinetoro2026 → cinetoro-2026 (mismo nombre que usa fuentes_descubrir.vivos)."""
    return fid if re.search(r'-\d{4}$', fid) else re.sub(r'([a-z]+)(\d+)$', r'\1-\2', fid)


def registrar_enlaces(fid, post, texto, resolver=resolver, t=None):
    """Registra en el inventario de `fid` las URLs del pie; devuelve las nuevas.
    Si el festival aún no tiene inventario no se lo inventa: devuelve None."""
    import fuentes_descubrir as fd
    f = fid_inventario(fid)
    if not os.path.exists(fd.ruta(f)):
        return None
    cosas = {}
    for u in extraer_urls(texto):
        try:
            n = fd.normal(resolver(u))
        except ValueError:
            continue
        cosas.setdefault(n, {'tipo': fd.clasificar(n) or 'enlace-post', 'visto_en': post, 'enlace_en_post': u})
    return fd.registrar(f, cosas, t) if cosas else []


def anotar_enlaces(informe, fids, post, texto):
    for fid in fids:
        r = registrar_enlaces(fid, post, texto)
        if r is None and extraer_urls(texto):
            informe.setdefault('ENLACES_SIN_INVENTARIO', {}).setdefault(fid, []).extend(extraer_urls(texto))
        elif r:
            informe.setdefault('FUENTES_NUEVAS', {}).setdefault(fid_inventario(fid), []).extend(r)


def salas_que_tocan(cuentas_json, vig, estado, ahora):
    """Salas con cuenta de IG que se consultan en esta corrida: una vez al día,
    y nunca si esa cuenta ya se mira como festival."""
    de_festival = {v['cuenta'] for v in vig}
    return [s for s in cuentas_json.get('salas', [])
            if s.get('cuenta') and s['cuenta'] not in de_festival and toca({**s, 'tier': 'sala'}, estado, ahora)]


def vigilar_salas(salas, estado, ahora, fuentes, informe):
    """Cuentas de SALAS (15 dic 2026): sirven para enterarse de un festival que
    la sala anuncia. Van aparte de los festivales: no entran en la bandeja ni
    abren ficha, y solo gastan la fuente que reciben (main pasa Bright Data)."""
    cuentas = [s['cuenta'] for s in salas]
    informe['nuevos_salas'] = []
    informe['NO_PUDE_LEER_SALAS'] = {}
    if not cuentas:
        return
    if not fuentes:
        informe['NO_PUDE_LEER_SALAS'] = {c: 'falta BRIGHTDATA_API_KEY' for c in cuentas}
        return
    nuevos, sin_leer, _ = cascada(cuentas, estado, ahora, fuentes)
    for s in salas:
        c = s['cuenta']
        e = estado.setdefault(c, {})
        if c in sin_leer or '*' in sin_leer:
            e['fallos'] = e.get('fallos', 0) + 1
            informe['NO_PUDE_LEER_SALAS'][c] = f"{sin_leer.get(c) or sin_leer['*']} ({e['fallos']} seguidas)"
            continue
        e['fallos'] = 0
        e['consultado'] = ahora.isoformat(timespec='seconds')
        for it in sorted(nuevos[c], key=lambda x: x.get('timestamp', '')):
            ts = it['timestamp'].replace('Z', '').split('.')[0]
            e['ultimo_post'] = max(e.get('ultimo_post', ''), ts)
            informe['nuevos_salas'].append({'sala': s['nombre'], 'ciudad': s['ciudad'], 'cuenta': c, 'fecha': ts,
                                            'post': f"https://www.instagram.com/p/{it['shortCode']}/",
                                            'texto': it.get('caption') or ''})


def anotar_lectura(c, nuevos, via, estado, ahora, informe, crudas=None):
    """Historial (28 dic 2026): deja escrito qué rango de la cuenta quedó leído. Si
    la respuesta vino llena, lo anterior pudo no llegar: se pide ya (solo a Bright
    Data, gratis), y si no se puede queda como hueco (HUECOS), no callado."""
    import historial
    e = estado.get(c, {})
    crudas = CRUDAS.get(c, []) if crudas is None else crudas
    nueva = c in HISTORIAL and not e.get('consultado')
    d = desde_dia(c, estado, ahora, HISTORIAL) if via == 'brightdata' else datetime.fromisoformat(desde([c], estado, ahora))
    if via == 'brightdata' and not crudas and e.get('ultimo_post') and not nueva:
        # se pidió desde un post conocido y ni ese volvió: no prueba nada. Mañana
        # se pide otra vez desde el mismo post.
        informe.setdefault('SIN_CONFIRMAR', []).append(c)
        return []
    tope = LOBSTR_LIMITE if via == 'lobstr' else HISTORIAL_LIMITE if via == 'brightdata' and nueva else LIMITE
    if not historial.anotar(c, d.isoformat(), ahora.isoformat(timespec='seconds'), via, crudas, tope, ahora)['cortada']:
        return []
    tengo = {it['shortCode'] for it in nuevos}
    mas, errores = historial.rellenar(c, d, ahora, (('brightdata', historial._brightdata),))
    if errores:
        informe.setdefault('HUECOS', {})[c] = errores
    mas = [it for it in mas if it['shortCode'] not in tengo]
    if not errores:
        informe.setdefault('HUECOS_RELLENADOS', {})[c] = len(mas)
    return mas


def guardar_estado(estado):
    os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
    json.dump(estado, open(ESTADO, 'w'), ensure_ascii=False, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--simular', action='store_true')
    ap.add_argument('--hoy')
    a = ap.parse_args()
    ahora = datetime.fromisoformat(a.hoy) if a.hoy else datetime.now()
    estado = json.load(open(ESTADO)) if os.path.exists(ESTADO) else {}
    band = bandeja.cargar(bandeja.RUTA)
    vig = vigilados(festivales_config(open(CONFIG).read()), json.load(open(CUENTAS)), ahora, band)
    ahora_toca = [v for v in vig if toca(v, estado, ahora)]
    HISTORIAL.update(v['cuenta'] for v in vig if v.get('pre'))
    faltan = sin_cuenta(festivales_config(open(CONFIG).read()), json.load(open(CUENTAS)), ahora, band=band)
    cuentas = sorted({v['cuenta'] for v in ahora_toca})
    informe = {'hora': ahora.isoformat(timespec='minutes'),
               'consultadas': [f"{v['id']} @{v['cuenta']} ({v['tier']})" for v in ahora_toca],
               'saltadas_hoy_ya_vistas': [v['id'] for v in vig if v not in ahora_toca],
               'SIN_CUENTA_IG': faltan}
    salas = salas_que_tocan(json.load(open(CUENTAS)), vig, estado, ahora)
    informe['salas_consultadas'] = [f"{s['nombre']} @{s['cuenta']}" for s in salas]
    if salas and not a.simular:
        bd = os.environ.get('BRIGHTDATA_API_KEY')
        vigilar_salas(salas, estado, ahora,
                      [('brightdata', lambda cs, es, ah: brightdata_por_cuentas(cs, es, ah, bd))] if bd else [], informe)
        guardar_estado(estado)  # ya: sin festivales en curso, main termina abajo
    if not cuentas:
        print(json.dumps(informe, ensure_ascii=False, indent=1))
        return
    d = desde(cuentas, estado, ahora)
    informe['desde'] = d
    if a.simular:
        print(json.dumps(informe, ensure_ascii=False, indent=1))
        return
    token = os.environ.get('APIFY_TOKEN')
    if not token:
        sys.exit('Falta APIFY_TOKEN (hacer `source ~/.zshrc`).')
    saldo = apify_saldo(token)
    informe['apify_saldo_usd'] = None if saldo is None else round(saldo, 2)
    nuevos, sin_leer, informe['via'] = cascada(cuentas, estado, ahora, fuentes_ig(token, saldo))
    os.makedirs(SALIDA, exist_ok=True)
    informe['nuevos'] = []
    informe['ALERTA_FALLOS_SEGUIDOS'] = {}
    for c in cuentas:
        e = estado.setdefault(c, {})
        if c in sin_leer or '*' in sin_leer:
            # NO se marca consultada: la próxima corrida vuelve a pedir desde
            # la última lectura buena y no se pierde lo publicado en el hueco.
            e['fallos'] = e.get('fallos', 0) + 1
            if e['fallos'] >= 3:
                informe['ALERTA_FALLOS_SEGUIDOS'][c] = e['fallos']
            continue
        e['fallos'] = 0
        try:
            nuevos[c] += anotar_lectura(c, nuevos[c], informe['via'][c], estado, ahora, informe)
        except Exception as ex:  # noqa: BLE001 — sin registro queda como hueco; la corrida sigue
            informe.setdefault('HUECOS', {})[c] = [f'no se pudo anotar la lectura: {ex}']
        e['consultado'] = ahora.isoformat(timespec='seconds')
        for it in sorted(nuevos[c], key=lambda x: x.get('timestamp', '')):
            ts = it['timestamp'].replace('Z', '').split('.')[0]
            json.dump(it, open(os.path.join(SALIDA, f"{it['shortCode']}.json"), 'w'), ensure_ascii=False)
            e['ultimo_post'] = max(e.get('ultimo_post', ''), ts)
            informe['nuevos'].append({'cuenta': c, 'fecha': ts, 'post': f"https://www.instagram.com/p/{it['shortCode']}/",
                                      'laminas': len(it.get('childPosts') or it.get('images') or []) or 1,
                                      'texto': (it.get('caption') or '')[:300]})
            # Bandeja (16 nov 2026): todo post leído entra como «pendiente» y el
            # guardián de bandeja.py frena hasta que se decida (y se aplique).
            for v in ahora_toca:
                if v['cuenta'] == c:
                    bandeja.ingresar(bandeja.RUTA, v['id'], v['fin'], it, ahora)
                    # Ficha (3 dic 2026): se leen TODAS las láminas ya, mientras la
                    # dirección de la imagen sirve (vence en horas). Lo que no se
                    # pudo leer sale en el informe, no se calla.
                    try:
                        import fichas
                        _f = fichas.fichar(it, v['id'], ahora)
                        if _f['sin_leer']:
                            informe.setdefault('LAMINAS_SIN_LEER', {})[it['shortCode']] = _f['sin_leer']
                        _ab = fichas.abiertos(_f)
                        if _ab:
                            informe.setdefault('DATOS_ABIERTOS', {})[it['shortCode']] = [
                                f'#{d["id"]} {d["campo"]}={d["valor"]} (lám. {d["lamina"]})' for d in _ab]
                    except Exception as e:
                        informe.setdefault('LAMINAS_SIN_LEER', {})[it['shortCode']] = [f'la ficha falló: {e}']
            anotar_enlaces(informe, [v['id'] for v in ahora_toca if v['cuenta'] == c],
                           f"https://www.instagram.com/p/{it['shortCode']}/", it.get('caption') or '')
    informe['NO_PUDE_LEER'] = sin_leer
    # Bright Data es la fuente principal: si no lee una cuenta varias corridas
    # seguidas, el respaldo se gasta en silencio aunque la cuenta «se lea».
    informe['BRIGHTDATA_NO_LEE'] = {}
    if os.environ.get('BRIGHTDATA_API_KEY'):
        for c in cuentas:
            e = estado.setdefault(c, {})
            e['bd_fallos'] = 0 if informe['via'].get(c) == 'brightdata' else e.get('bd_fallos', 0) + 1
            if e['bd_fallos'] >= 3:
                informe['BRIGHTDATA_NO_LEE'][c] = e['bd_fallos']
    vigilar_fb(json.load(open(CUENTAS)), estado, ahora, token, informe, saldo)
    guardar_estado(estado)
    print(json.dumps(informe, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
