#!/usr/bin/env python3
"""Historial único de posts: qué se ha leído, de quién y hasta cuándo.

Por qué existe (28 dic 2026). Había 1.981 posts en tres carpetas y ningún sitio
que dijera qué RANGO de una cuenta estaba leído. Festicinerio se cerró con
Instagram leído hasta el 16 nov y publicó el 23. Ese mismo 28 dic una lectura
de Itagüí pidió desde el 26 sep, topó en 20 posts y solo trajo desde el 8 oct:
el hueco no lo avisó nadie. Y 247 de 305 posts releídos no quedaron guardados.

Qué guarda (en fuentes/, compartido por todas las copias del repo):
  · fuentes/ig-vigia/<sc>.json      el post, una sola vez, venga de donde venga
  · fuentes/ig/<sc>/NN.jpg          sus láminas · fuentes/_ocr/ lo que dicen
  · fuentes/historial/consultas.jsonl   cada LECTURA de una cuenta: el rango que
    de verdad quedó cubierto. Una lectura que topa su límite cubre solo desde el
    post más viejo que trajo; lo anterior queda como hueco. También si trajo una
    página justa: la fuente se detiene ahí sin decirlo.
La decisión de cada post sigue en la bandeja: aquí se muestra, no se copia.

  historial.py --buscar "texto" [--cuenta c]     en pies y láminas, gratis
  historial.py --cuenta <c> --desde AAAA-MM-DD   qué está leído y qué huecos hay
  historial.py --rellenar <c> --desde AAAA-MM-DD lee SOLO los huecos (Bright
                                                 Data; Apify si aquel falla)
  historial.py --importar archivo.json…          mete lecturas hechas a mano
  historial.py --huecos                          festivales vigilados con huecos
                                                 (sale 1 si hay)
  historial.py --estado                          totales
"""
import argparse
import fcntl
import glob
import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FUENTES = os.environ.get('OTROFESTIV_FUENTES') or os.path.join(REPO, 'fuentes')
TOPE = 100         # posts por hueco: llegar a él también se anota como corte
PAGINA = 12        # Bright Data a veces trae solo la primera página del perfil y
                   # no avisa (@quibdoafricafilmfestival, 28 dic: pedido desde el
                   # 10 sep, 12 posts, el más viejo del 3 oct)
FIJADOS = 3        # un perfil puede fijar hasta 3 posts viejos: en una página llena no
                   # se sabe cuáles son, y el «más viejo» podría ser uno de ellos
RONDAS = 8
MARGEN = timedelta(minutes=1)   # más ancho escondía lo publicado en ráfaga entre dos lecturas
ANTES = 7          # días antes del inicio desde los que se exige lectura


def _posts_dir():
    return os.path.join(FUENTES, 'ig-vigia')


def _consultas():
    return os.path.join(FUENTES, 'historial', 'consultas.jsonl')


def _plano(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def ts(x):
    """Fecha de un post → 'AAAA-MM-DDTHH:MM:SS' (número, ISO con Z o con espacio)."""
    if isinstance(x, (int, float)):
        return datetime.utcfromtimestamp(x).isoformat()[:19]
    return str(x or '').replace('Z', '').replace(' ', 'T').split('.')[0][:19]


def _local(x):
    """Los posts vienen en UTC y las lecturas se anotan en hora de Colombia: sin
    convertir, un post de la tarde quedaba «después» de la lectura que lo trajo."""
    return _iso(datetime.fromisoformat(ts(x)) - timedelta(hours=5))


def _iso(d):
    return d.isoformat(timespec='seconds')


# ── lecturas de una cuenta ───────────────────────────────────────────────────

def _llena(n, tope):
    return n >= min(tope or PAGINA, PAGINA)


def _suelo(fechas):
    """Hasta dónde prueba una página llena, descontando los posibles fijados."""
    return sorted(fechas)[min(FIJADOS, len(fechas) - 1)]


def anotar(cuenta, desde, hasta, via, traidos, tope=None, ahora=None):
    """Deja constancia de una lectura. `traidos`: fechas de TODOS los posts que
    devolvió la fuente, no solo los nuevos. Si llegó al tope o llenó una página,
    solo cuenta la parte reciente (`_suelo`): lo anterior se pregunta aparte."""
    fechas = [_local(f) for f in traidos if f]
    cortada = _llena(len(fechas), tope)
    return _registrar(cuenta, max(ts(desde), _suelo(fechas)) if cortada else ts(desde), ts(hasta), via, fechas, cortada, ahora)


def _registrar(cuenta, desde, hasta, via, fechas, cortada, ahora=None):
    r = {'cuenta': cuenta.lower(), 'desde': desde, 'hasta': hasta, 'via': via, 'posts': len(fechas),
         'ultimo_post': max(fechas, default=None), 'cortada': cortada,
         'cuando': _iso(ahora or datetime.now())}
    if r['desde'] > r['hasta']:
        raise ValueError(f'lectura al revés: {r["desde"]} → {r["hasta"]}')
    p = _consultas()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'a', encoding='utf-8') as f:
        fcntl.flock(f, fcntl.LOCK_EX)      # varias sesiones escriben aquí
        f.write(json.dumps(r, ensure_ascii=False) + '\n')
    return r


def lecturas_de(cuenta):
    if not os.path.exists(_consultas()):
        return []
    out = []
    with open(_consultas(), encoding='utf-8') as f:
        for n, l in enumerate(f, 1):
            try:
                r = json.loads(l)
            except ValueError:      # una línea rota no prueba nada, y no tumba al vigía
                print(f'⚠ {_consultas()}:{n} rota', file=sys.stderr)
                continue
            if r['cuenta'] == cuenta.lower():
                out.append(r)
    return out


def huecos(cuenta, desde, hasta):
    """[(ini, fin)] de lo NO leído de una cuenta entre dos momentos (datetime)."""
    out, cur = [], desde
    for r in sorted(lecturas_de(cuenta), key=lambda r: r['desde']):
        a, b = datetime.fromisoformat(r['desde']), datetime.fromisoformat(r['hasta'])
        if b <= cur:
            continue
        if a >= hasta:
            break
        if a - cur > MARGEN:
            out.append((cur, a))
        cur = max(cur, b)
    if hasta - cur > MARGEN:
        out.append((cur, hasta))
    return out


def ultimo_post(cuenta):
    return max((r['ultimo_post'] for r in lecturas_de(cuenta) if r['ultimo_post']), default=None)


def falta_leer(cuentas, fin, ahora):
    """Por qué NO se puede decir que estas cuentas no publicaron (None si se
    puede): cada una leída sin huecos desde el fin del festival hasta hoy."""
    ini = datetime.strptime(fin[:10], '%Y-%m-%d') - timedelta(days=2)   # hay galas antes del último día
    hoy = ahora.replace(hour=0, minute=0, second=0, microsecond=0)
    for c in cuentas:
        h = huecos(c, ini, hoy)
        if h:
            tramos = ', '.join(f'{a:%Y-%m-%d} → {b:%Y-%m-%d}' for a, b in h)
            return (f'@{c} no está leída entera desde el cierre: falta {tramos}. '
                    f'`python3 pipeline/historial.py --rellenar {c} --desde {ini:%Y-%m-%d}`')
    return None


# ── posts ────────────────────────────────────────────────────────────────────

def normalizar(x):
    """Un post de Bright Data, Apify o lobstr, con la forma única; None si no es un post."""
    import ig_vigia as v
    if not isinstance(x, dict):
        return None
    if x.get('shortCode'):
        return x
    if x.get('shortcode') and 'owner_username' in x:
        return v.lobstr_a_apify(x)
    if x.get('shortcode') and 'user_posted' in x:
        return v.brightdata_a_apify(x)
    return None


def guardar_post(it):
    """True si era nuevo. Un post ya guardado no se pisa."""
    p = os.path.join(_posts_dir(), f"{it['shortCode']}.json")
    if os.path.exists(p):
        return False
    os.makedirs(_posts_dir(), exist_ok=True)
    tmp = f'{p}.{os.getpid()}.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(it, f, ensure_ascii=False)
    os.replace(tmp, p)
    return True


def _filas(d):
    if isinstance(d, list):
        for x in d:
            yield from _filas(x)
    elif isinstance(d, dict):
        yield d


def importar(datos, ahora=None):
    """Mete lecturas hechas a mano. El rango leído sale de `discovery_input` de
    Bright Data (qué se pidió) y solo si llega la respuesta ENTERA (una lista): una
    fila suelta no dice cuántas más venían, y daría por leído lo que se cortó."""
    nuevos, vistos, pedidos = 0, 0, {}
    for x in _filas(datos):
        it = normalizar(x)
        if not it:
            continue
        vistos += 1
        nuevos += guardar_post(it)
        d = x.get('discovery_input') or {}
        if isinstance(datos, list) and d.get('start_date') and d.get('url'):
            k = (d['url'].rstrip('/').split('/')[-1], d['start_date'], d.get('end_date') or '', int(d.get('num_of_posts') or 0))
            pedidos.setdefault(k, []).append(it.get('timestamp'))
    dia = lambda s: datetime.strptime(s, '%m-%d-%Y')
    cierre = lambda s: dia(s) - timedelta(hours=5)      # la fuente corta en UTC
    hechas = 0
    for (cta, ini, fin, tope), fechas in pedidos.items():
        # sin fecha final no se sabe hasta cuándo se leyó: vale hasta el último post
        ultimo = max(map(_local, fechas))
        hasta = max(ultimo, min(_iso(cierre(fin)), _iso(ahora or datetime.now()))) if fin else ultimo
        r = {'desde': _iso(dia(ini)), 'hasta': hasta}
        previa = [l for l in lecturas_de(cta) if l['via'] == 'importada' and l['hasta'] == ts(hasta) and l['posts'] == len(fechas)]
        if previa or r['desde'] >= r['hasta']:
            continue
        # nadie preguntó por lo anterior al post más viejo: no se da por leído
        anotar(cta, max(r['desde'], min(map(_local, fechas))), hasta, 'importada', fechas, tope, ahora)
        hechas += 1
    return {'posts': vistos, 'nuevos': nuevos, 'lecturas': hechas}


def posts():
    """sc → {cuenta, coautores, fecha, pie, url, textos: {lámina: texto}} de todo lo guardado."""
    out = {}
    for p in glob.glob(os.path.join(_posts_dir(), '*.json')):
        if os.path.basename(p).startswith('fb-'):
            continue
        try:
            with open(p, encoding='utf-8') as f:
                it = json.load(f)
        except ValueError:
            print(f'⚠ post roto: {p}', file=sys.stderr)
            continue
        out[it['shortCode']] = {'cuenta': it.get('ownerUsername') or '', 'fecha': ts(it.get('timestamp')),
                                'coautores': [c.get('username') if isinstance(c, dict) else c for c in it.get('coauthorProducers') or []],
                                'pie': it.get('caption') or '', 'textos': {}}
    for p in glob.glob(os.path.join(FUENTES, 'ig', '*', 'post.json')):   # leídos por el embed
        with open(p, encoding='utf-8') as f:
            d = json.load(f)
        if d.get('shortcode') and d['shortcode'] not in out and d.get('fecha'):
            out[d['shortcode']] = {'cuenta': d.get('cuenta') or '', 'fecha': ts(d['fecha']), 'coautores': [],
                                   'pie': d.get('pie') or '', 'textos': {}}
    for p in glob.glob(os.path.join(FUENTES, '_ocr', '*.json')):
        with open(p, encoding='utf-8') as f:
            d = json.load(f)
        m = re.search(r'/ig/([\w-]+)/([^/]+)\.\w+$', d.get('origen') or '')
        if m and d.get('lineas'):
            e = out.setdefault(m.group(1), {'cuenta': '', 'fecha': '', 'coautores': [], 'pie': '', 'textos': {}})
            e['textos'][m.group(2)] = ' / '.join(d['lineas'])
    return out


def buscar(texto, cuenta=None, todos=None):
    """[(sc, post, dónde)] — cada palabra del texto en el pie o en UNA lámina."""
    q = _plano(texto).split()
    out = []
    for sc, p in (posts() if todos is None else todos).items():
        if cuenta and cuenta.lower() not in {str(c).lower() for c in [p['cuenta'], *p['coautores']]}:
            continue
        donde = [n for n, t in [('pie', p['pie']), *p['textos'].items()]
                 if all(f' {w}' in f' {_plano(t)}' for w in q)]
        if q and donde:
            out.append((sc, p, donde))
    return sorted(out, key=lambda x: x[1]['fecha'])


# ── pagar solo por lo que falta ──────────────────────────────────────────────

def _brightdata(cuenta, a, b, tope):
    import ig_vigia as v
    clave = os.environ.get('BRIGHTDATA_API_KEY')
    if not clave:
        raise RuntimeError('falta BRIGHTDATA_API_KEY')
    # `end_date` va por día y en UTC: se pasa a UTC y se pide un día más
    res = v.brightdata_confirmado(clave,
                        [{'url': f'https://www.instagram.com/{cuenta}/', 'num_of_posts': tope,
                          'start_date': f'{a:%m-%d-%Y}', 'end_date': f'{b + timedelta(days=1, hours=5):%m-%d-%Y}'}])
    items = [normalizar(x) for x in res if x.get('shortcode')]
    if not items:
        malos = [str(x.get('error') or x.get('warning') or 'fila sin post') for x in res]
        if not malos or not all(map(v.es_sin_novedades, malos)):
            raise RuntimeError(malos[0] if malos else 'respuesta vacía')
    return items


def _apify(cuenta, a, b, tope):
    import ig_vigia as v
    token = os.environ.get('APIFY_TOKEN')
    saldo = v.apify_saldo(token) if token else None
    if not token or (saldo is not None and saldo < v.APIFY_PISO_USD):
        raise RuntimeError('Apify sin clave o bajo el piso')
    res = v._apify([cuenta], _iso(a), token, tope)
    malos = [x for x in res if x.get('error') and x['error'] != 'no_items']
    if malos or not res:
        raise RuntimeError(str((malos or [{'error': 'respuesta vacía'}])[0].get('error')))
    return [x for x in res if x.get('shortCode')]


def _bajar_hasta(cuenta, a, b, via, leer, tope, nuevos):
    """Lee el hueco de lo reciente a lo viejo. Una página llena solo prueba hasta
    `_suelo`; el tramo anterior se pregunta aparte, y esa pregunta tiene que
    devolver otra vez el post conocido: si no, la fuente no estaba mirando."""
    ini, fin, visto = _iso(a), _iso(b), None
    for _ in range(RONDAS):
        items = leer(cuenta, a, datetime.fromisoformat(fin), tope)
        nuevos += [i for i in items if guardar_post(i)]
        fechas = [_local(i['timestamp']) for i in items if i.get('timestamp')]
        if visto and visto not in fechas:
            raise RuntimeError(f'no devolvió ni el post ya conocido del {visto[:10]}: no es creíble')
        llena = _llena(len(items), tope)
        # un post fijado, mucho más viejo que lo pedido, no prueba nada
        dentro = [f for f in fechas if _iso(a - timedelta(days=2)) <= f <= fin]
        suelo = _suelo(fechas) if llena and fechas else min(dentro, default=ini)
        if llena and suelo >= fin:      # se pide por día: más de una página en un día repite la misma
            raise RuntimeError(f'página llena sin bajar del {fin[:10]}: el hueco sigue')
        if suelo <= ini or suelo == visto:
            _registrar(cuenta, ini, fin, via, dentro, llena)
            return
        _registrar(cuenta, suelo, fin, via, dentro, llena)
        fin = visto = suelo
    raise RuntimeError(f'{RONDAS} rondas y no se llegó al {a:%Y-%m-%d}')


def rellenar(cuenta, desde, hasta, fuentes=None, tope=TOPE):
    """Lee solo los huecos. Devuelve (posts nuevos, [errores]). Sin huecos no gasta."""
    fuentes = fuentes or (('brightdata', _brightdata), ('apify', _apify))
    nuevos, errores = [], []
    for a, b in huecos(cuenta, desde, hasta):
        fallos = []
        for via, leer in fuentes:
            try:
                _bajar_hasta(cuenta, a, b, via, leer, tope, nuevos)
            except Exception as e:  # noqa: BLE001 — red, saldo, forma: todo es «no se leyó»
                fallos.append(f'{via}: {e}')
                continue
            break
        else:
            errores.append(f'{a:%Y-%m-%d} → {b:%Y-%m-%d}: ' + ' · '.join(fallos))
    return nuevos, errores


# ── guardián ─────────────────────────────────────────────────────────────────

def con_huecos(ahora, vigilados):
    """[(fid, cuenta, huecos)] de los festivales que el vigía mira hoy. Un hueco
    de menos de un día (el turno que aún no corre) no se reclama."""
    out = []
    for v in vigilados:
        ini = datetime.strptime(v['inicio'][:10], '%Y-%m-%d') - timedelta(days=ANTES)
        h = huecos(v['cuenta'], ini, ahora - timedelta(days=4 if v.get('tarde') else 1))
        if h:
            out.append((v['id'], v['cuenta'], h))
    return out


def _vigilados(ahora):
    import bandeja
    import fichas
    import ig_vigia as v
    with open(v.CONFIG, encoding='utf-8') as f:
        cfg = v.festivales_config(f.read())
    with open(v.CUENTAS, encoding='utf-8') as f:
        ctas = json.load(f)
    inicio = {fid: f['inicio'] for fid, f in fichas.festivales().items()}
    return [{**x, 'inicio': inicio[x['id']]} for x in v.vigilados(cfg, ctas, ahora, bandeja.cargar(bandeja.RUTA))]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument('--buscar')
    g.add_argument('--rellenar', metavar='CUENTA')
    g.add_argument('--importar', nargs='+', metavar='ARCHIVO')
    g.add_argument('--huecos', action='store_true')
    g.add_argument('--estado', action='store_true')
    ap.add_argument('--cuenta')
    ap.add_argument('--desde')
    ap.add_argument('--hasta')
    a = ap.parse_args(argv)
    ahora = datetime.now()
    hasta = datetime.fromisoformat(a.hasta) if a.hasta else ahora
    if a.importar:
        for p in a.importar:
            with open(p, encoding='utf-8') as f:
                print(os.path.basename(p), importar(json.load(f), ahora))
        return 0
    if a.buscar:
        for sc, p, donde in buscar(a.buscar, a.cuenta):
            print(f"{p['fecha'][:10] or '¿fecha?':<11}@{p['cuenta'] or '¿?'}  https://www.instagram.com/p/{sc}/  en {', '.join(donde[:6])}")
        return 0
    if a.huecos:
        mal = con_huecos(ahora, _vigilados(ahora))
        for fid, c, h in mal:
            print(f"✗ {fid} @{c}: sin leer " + ', '.join(f'{x:%Y-%m-%d %H:%M} → {y:%Y-%m-%d %H:%M}' for x, y in h)
                  + f"\n    python3 pipeline/historial.py --rellenar {c} --desde {h[0][0]:%Y-%m-%d}")
        if not mal:
            print('✓ historial sin huecos en los festivales vigilados')
        return 1 if mal else 0
    c = a.rellenar or a.cuenta
    if c:
        if not a.desde:
            ap.error('--desde es obligatorio')
        c, d = c.lstrip('@'), datetime.fromisoformat(a.desde)
        if a.rellenar:
            nuevos, errores = rellenar(c, d, hasta)
            for i in sorted(nuevos, key=lambda i: ts(i.get('timestamp'))):
                print(ts(i.get('timestamp'))[:10], f"https://www.instagram.com/p/{i['shortCode']}/", (i.get('caption') or '')[:140].replace('\n', ' '))
            for e in errores:
                print('✗ no pude leer', e, file=sys.stderr)
            print(f'{len(nuevos)} posts nuevos guardados')
        h = huecos(c, d, hasta)
        for x, y in h:
            print(f'✗ sin leer: {x:%Y-%m-%d %H:%M} → {y:%Y-%m-%d %H:%M}')
        if not h:
            print(f'✓ @{c} leída entera desde {a.desde} · último post {(ultimo_post(c) or "ninguno")[:10]}')
        return 1 if h else 0
    t = posts()
    import bandeja
    dec = bandeja.cargar(bandeja.RUTA)['posts']
    print(json.dumps({'posts': len(t), 'con texto de láminas': sum(bool(p['textos']) for p in t.values()),
                      'solo láminas, sin pie ni fecha': sum(not p['fecha'] for p in t.values()),
                      'con decisión en la bandeja': len(t.keys() & dec.keys()),
                      'cuentas': len({p['cuenta'] for p in t.values()})}, ensure_ascii=False, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
