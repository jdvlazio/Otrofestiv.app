#!/usr/bin/env python3
"""Bandeja del vigía: todo post de IG que se lee termina decidido y, si trae
dato, aplicado (16 nov 2026).

Por qué existe: el vigía bajaba y REPORTABA posts, pero nada obligaba a que un
post leído llegara a la app. El palmarés de Villa de Leyva (DfzcCpZm2Uq) quedó
reportado como «APLICAR» y nadie lo aplicó.

Ciclo de un post:
  pendiente  → lo mete ig_vigia.py al traerlo
  decidido   → `--decidir <sc> palmares|programacion --evidencia "lámina N dice…"`
  aplicado   → `--aplicado <sc> --pr <n>`
  sin_dato   → `--decidir <sc> sin_dato --evidencia … --por-que …` (termina ahí)

Cierre de festival: cuando sale de su ventana,
`--cierre <fid> palmares_cargado|no_compite|sin_palmares_publicado|descartado --evidencia …`.
Un cierre exige prueba (23 dic 2026: FICGO y Moravia se cerraron sin ella):
  - no_compite → `--convocatoria <URL>` (web, FilmFreeway, Festhome o bases). No
    encontrar «premio» o «jurado» en los posts no prueba nada. Si no hay
    convocatoria: `--convocatoria ninguna` y la evidencia dice que se buscó en
    la web, FilmFreeway y Festhome.
  - palmares_cargado → solo si el JSON del festival trae premios; el guardián
    lo vuelve a comprobar en cada corrida.
  - sin_palmares_publicado → solo con la ventana vencida y tras leer las TRES
    fuentes (`--leido web=… "redes=@cuenta hasta AAAA-MM-DD, último post
    AAAA-MM-DD" prensa=…`), las redes hasta el mismo día del cierre; antes de SIGUE días exige además
    la edición anterior en `palmares_anterior` de ig-vigia-cuentas.json.
  - una salvedad en la evidencia («ojo», «no descartado») no cierra.
La ventana es por festival: lo que tardó la edición anterior en publicar
ganadores + MARGEN, y nunca menos de TERMINADO. Cuenta para TODO festival de la
app, haya o no un post suyo en la bandeja (28 dic 2026: Guatapé publicó ganadores
a los 9 días y Cortos Cali a los 10; el vigía miraba 8 y nadie avisó). Lo que sale de la ventana sin
cierre firme se sigue mirando hasta SIGUE días. El guardián reclama a TODO
festival terminado de la app, sin fecha de corte (28 dic 2026: con corte en
octubre y leyendo solo Instagram, siete palmarés publicados —FICCI, Tribeca,
Olhar…— nunca se cargaron).
Alarma por tiempo (28 dic 2026): desde el día siguiente al fin y hasta el cierre
firme, todo festival sale en rojo CADA DÍA; se apaga por ese día con
`--revisado <fid> --leido web=… redes=… prensa=…`. A los SIGUE días exige el cierre.
Quien se cierra como sin_palmares_publicado tiene una última revisión a los
ULTIMA días del cierre (también con --revisado); la suya es la última: no hay más. Un cierre equivocado se deshace
con `--reabrir <fid> --hasta AAAA-MM-DD --evidencia …`.

`--guardian` sale con código 1 si algo quedó colgado (ver `problemas`).
La bandeja vive fuera del repo: ~/.otrofestiv/bandeja.json, o $OTROFESTIV_BANDEJA.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta

RUTA = os.environ.get('OTROFESTIV_BANDEJA') or os.path.expanduser('~/.otrofestiv/bandeja.json')
TERMINADO = 15     # ventana mínima, en días después del fin (era 8: 28 dic)
MARGEN = 7         # días que se suman a lo que tardó la edición anterior
SIGUE = 45         # tope para lo que sale de la ventana sin cierre firme
ULTIMA = 30        # días tras un cierre sin_palmares_publicado: se mira una vez más
RECIENTE = 90      # solo si se cerró a tiempo; lo cerrado meses después ya se leyó entero
# Dónde se busca un palmarés: cuatro de los siete que faltaban salieron en la web
# o la prensa y no en Instagram (28 dic).
LEER = ('web', 'redes', 'prensa')
# Desde este día un cierre dice hasta CUÁNDO se leyeron las redes: Festicinerio se
# dio por no publicado con Instagram leído hasta el 16 nov y publicó el 23.
CORTE_LECTURA = '2026-12-29'
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUENTAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ig-vigia-cuentas.json')
SALVEDAD = re.compile(r'\bojo\b|\bno\b[^.;]{0,25}\bdescart|\bsin descartar|\bsalvedad|\bquiz[aá]s?\b|\btal vez\b'
                      r'|\bpodr[ií]an?\b|\bpuede que\b|\b(falta|sin|por) confirmar|\bno (es|est[aá]) segur', re.I)
PLAZO_H = 4        # horas que un post puede quedar pendiente o decidido sin aplicar
CON_DATO = ('palmares', 'programacion')
DECISIONES = CON_DATO + ('sin_dato',)
# descartado (21 dic): Juan decidió no montarlo; el vigía ya no lee su cuenta,
# así que nadie puede probar los otros tres. La evidencia nombra el radar.
CIERRES = ('palmares_cargado', 'no_compite', 'sin_palmares_publicado', 'descartado')
# Desde este día una decisión exige FICHA (pipeline/fichas.py): todas las
# láminas leídas por máquina y cada dato cerrado. Lo decidido antes no se toca.
CORTE_FICHA = '2026-12-03'


def _impedimento(sc, decision=None):
    """Por qué la ficha no deja decidir (None si deja). Punto único: las
    pruebas lo reemplazan; nadie más."""
    import fichas
    return fichas.impedimento(sc, decision)


def _iso(d):
    return d.isoformat(timespec='seconds')


def cargar(ruta):
    if os.path.exists(ruta):
        with open(ruta) as f:
            b = json.load(f)
    else:
        b = {}
    b.setdefault('posts', {})
    b.setdefault('festivales', {})
    return b


def guardar(ruta, b):
    os.makedirs(os.path.dirname(os.path.abspath(ruta)), exist_ok=True)
    tmp = ruta + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(b, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def ingresar(ruta, fid, fin, item, ahora):
    """Mete un post traído por ig_vigia.py. Idempotente: un post ya en la
    bandeja no vuelve a «pendiente»; si es colaborativo suma el festival."""
    b = cargar(ruta)
    sc = item['shortCode']
    p = b['posts'].get(sc)
    if p is None:
        b['posts'][sc] = {
            'festival': fid, 'festivales': [fid], 'shortCode': sc,
            'url': f'https://www.instagram.com/p/{sc}/',
            'timestamp': item.get('timestamp'),
            'laminas': len(item.get('childPosts') or item.get('images') or []) or 1,
            'estado': 'pendiente', 'ingreso': _iso(ahora)}
    elif fid not in p['festivales']:
        p['festivales'].append(fid)
    if fid and fin:
        b['festivales'].setdefault(fid, {})['fin'] = fin
    guardar(ruta, b)
    return b['posts'][sc]


def decidir(b, sc, decision, evidencia, por_que, ahora):
    if sc not in b['posts']:
        raise ValueError(f'{sc} no está en la bandeja')
    if decision not in DECISIONES:
        raise ValueError(f'decisión inválida: {decision} (una de {", ".join(DECISIONES)})')
    if not (evidencia or '').strip():
        raise ValueError('--evidencia es obligatoria: qué dice la lámina («lámina N dice…»)')
    if decision == 'sin_dato' and not (por_que or '').strip():
        raise ValueError('sin_dato exige --por-que')
    freno = _impedimento(sc, decision)
    if freno:
        raise ValueError(f'{sc}: {freno}')
    p = b['posts'][sc]
    p.update({'estado': 'sin_dato' if decision == 'sin_dato' else 'decidido',
              'decision': decision, 'evidencia': evidencia.strip(), 'decidido': _iso(ahora)})
    if por_que:
        p['por_que'] = por_que.strip()
    return p


def aplicado(b, sc, pr, ahora):
    p = b['posts'].get(sc)
    if p is None:
        raise ValueError(f'{sc} no está en la bandeja')
    if p.get('decision') not in CON_DATO:
        raise ValueError(f'{sc} no está decidido como palmares/programacion (está «{p["estado"]}»)')
    if not pr:
        raise ValueError('--pr es obligatorio')
    freno = _impedimento(sc, 'aplicado')
    if freno:
        raise ValueError(f'{sc}: {freno}')
    p.update({'estado': 'aplicado', 'pr': int(pr), 'aplicado': _iso(ahora)})
    return p


def ediciones(ruta=None):
    """fid → {cierre, ganadores, fuente} de la edición ANTERIOR. `ganadores`
    null = se buscó y no se halló que los publicara."""
    with open(ruta or CUENTAS, encoding='utf-8') as f:
        return {k: v for k, v in json.load(f).get('palmares_anterior', {}).items() if not k.startswith('_')}


def _dia(s):
    return datetime.strptime(s[:10], '%Y-%m-%d').date()


def ventana(fid, anteriores):
    """Días después del fin en que se espera el palmarés de ESTE festival."""
    a = anteriores.get(fid) or {}
    if not a.get('ganadores'):
        return TERMINADO
    return max(TERMINADO, (_dia(a['ganadores']) - _dia(a['cierre'])).days + MARGEN)


def vence(fid, fin, f, anteriores):
    """Último día de la ventana. `hasta` (de --reabrir) solo puede alargarla."""
    v = _dia(fin) + timedelta(days=ventana(fid, anteriores))
    return max(v, _dia(f['hasta'])) if (f or {}).get('hasta') else v


def cierre_firme(f):
    c = (f or {}).get('cierre')
    return bool(c) and (c['motivo'] == 'descartado' or not SALVEDAD.search(c.get('evidencia') or ''))


def se_mira(fid, fin, hoy, b, anteriores):
    """¿Un festival ya terminado se sigue mirando hoy? Punto único: lo usan el
    vigía (Instagram y Facebook) y las fichas."""
    f = b['festivales'].get(fid)
    if cierre_firme(f):
        return False
    return hoy <= max(vence(fid, fin, f, anteriores), _dia(fin) + timedelta(days=SIGUE))


def en_app(raiz=REPO):
    """fid → {fin, premios} de todo festival de la app: la lista contra la que el
    guardián reclama cierres. Sale de src/config.js, no de los posts leídos."""
    import ig_vigia
    with open(os.path.join(raiz, 'src', 'config.js'), encoding='utf-8') as f:
        fests = ig_vigia.festivales_config(f.read())
    if not fests:
        raise ValueError(f'no leí ningún festival en {raiz}/src/config.js')
    premios, d = {}, os.path.join(raiz, 'festivals')
    for n in os.listdir(d) if os.path.isdir(d) else ():
        fid = n[:-5].replace('-', '')
        if n.endswith('.json') and fid in fests:
            with open(os.path.join(d, n), encoding='utf-8') as f:
                premios[fid] = len(json.load(f).get('palmares') or [])
    with open(CUENTAS, encoding='utf-8') as f:
        aparte = json.load(f).get('festivales', {})
    return {fid: {'fin': f['fin'], 'premios': premios.get(fid, 0), 'cuenta': f['cuenta'] or aparte.get(fid)}
            for fid, f in fests.items()}


def _registro_corto(fid, fin, cuenta, leido, ahora):
    """La lectura de Instagram se comprueba contra el historial, no contra lo que
    alguien escribió. «ilegible» (la cuenta no abre) no tiene qué comprobar."""
    import historial
    redes = next((x.partition('=')[2] for x in leido or () if x.lower().startswith('redes=')), '')
    if not cuenta or not fin or redes.strip().lower().startswith('ilegible:'):
        return None
    return historial.falta_leer([cuenta], fin, ahora)


def _sin_prueba(motivo, evidencia, convocatoria):
    if motivo != 'no_compite':
        return None
    c = (convocatoria or '').strip()
    if c.lower() == 'ninguna':
        faltan = [n for n, p in (('la web', r'\bweb\b|https?://'), ('FilmFreeway', 'filmfreeway'), ('Festhome', 'festhome'))
                  if not re.search(p, evidencia, re.I)]
        return f'«ninguna» exige haber buscado también en {", ".join(faltan)}, y decirlo en --evidencia' if faltan else None
    if not re.match(r'https?://[^\s/]+\.[^\s/]+', c) or re.search(r'//([\w-]+\.)*(instagram|facebook)\.com', c, re.I):
        return ('no_compite exige --convocatoria con el enlace leído (web, FilmFreeway, Festhome o bases): '
                'que los posts no digan «premio» no prueba que no compita')
    return None


def _redes_al_dia(redes, dia):
    """Por qué la lectura de redes no alcanza (None si alcanza): tiene que llegar
    hasta el día en que se declara y decir la fecha del último post leído. Si no
    hay red que leer: «ilegible: qué cuentas se probaron y qué respondieron»."""
    if re.match(r'ilegible:\s*\S.{14,}', redes, re.I):
        return None
    hastas = re.findall(r'hasta (?:el )?(\d{4}-\d\d-\d\d)', redes)
    posts = re.findall(r'[uú]ltimo post (?:del? )?(?:el )?(\d{4}-\d\d-\d\d)', redes)
    if not hastas or len(hastas) != len(posts):
        return ('redes exige, por cada cuenta, «@cuenta hasta AAAA-MM-DD, último post AAAA-MM-DD» '
                '(o «ilegible: qué cuentas se probaron»)')
    try:
        pares = [(_dia(h), _dia(u)) for h, u in zip(hastas, posts)]
    except ValueError:
        return 'redes trae una fecha que no existe'
    for h, u in pares:
        if h != dia:
            return f'las redes se leyeron hasta el {h} y la declaración es del {dia}: se leen hasta ese día antes de declararlo'
        if u > h:
            return f'el último post ({u}) es posterior a la lectura ({h})'
    return None


def lecturas(leido, ahora):
    """['web=…', 'redes=…', 'prensa=…'] → dict; ValueError si falta una o si las
    redes no se leyeron hasta hoy."""
    d = {k.strip().lower(): v.strip() for k, _, v in (x.partition('=') for x in leido or ())}
    faltan = [k for k in LEER if not d.get(k)]
    if faltan or set(d) - set(LEER):
        raise ValueError('--leido exige las tres fuentes, web=… redes=… prensa=…, con qué se leyó en cada una'
                         + (f' (falta {", ".join(faltan)})' if faltan else ''))
    corta = _redes_al_dia(d['redes'], ahora.date())
    if corta:
        raise ValueError(corta)
    return d


def revisado(b, fid, leido, ahora):
    """Se buscó en las tres fuentes y todavía no hay ganadores."""
    f = b['festivales'].get(fid)
    if not (f or {}).get('fin'):
        raise ValueError(f'{fid} no es un festival de la app ni de la bandeja')
    f['revision'] = {'fecha': _iso(ahora), 'leido': lecturas(leido, ahora)}
    return f


def reabrir(b, fid, hasta, evidencia, ahora):
    if not (evidencia or '').strip():
        raise ValueError('--evidencia es obligatoria: por qué el cierre estaba mal')
    f = b['festivales'].get(fid)
    if not f or not f.get('cierre'):
        raise ValueError(f'{fid} no tiene cierre que reabrir')
    if not re.fullmatch(r'\d{4}-\d\d-\d\d', hasta or '') or _dia(hasta) < ahora.date():
        raise ValueError('--hasta es obligatorio: hasta qué día se mira (AAAA-MM-DD, de hoy en adelante)')
    f.setdefault('cierres_anulados', []).append({**f.pop('cierre'), 'anulado': _iso(ahora), 'por_que': evidencia.strip()})
    f['hasta'] = hasta
    return f


def cierre(b, fid, motivo, evidencia, ahora, convocatoria=None, anteriores=None, leido=None, premios=0):
    if motivo not in CIERRES:
        raise ValueError(f'cierre inválido: {motivo} (uno de {", ".join(CIERRES)})')
    if not (evidencia or '').strip():
        raise ValueError('--evidencia es obligatoria para el cierre')
    if motivo == 'descartado' and 'radar #' not in evidencia:
        raise ValueError('descartado exige en --evidencia quién y cuándo, y el «radar #N»')
    duda = motivo != 'descartado' and SALVEDAD.search(evidencia)
    if duda:
        raise ValueError(f'la evidencia trae una salvedad («{duda.group(0)}»): no cierra, el festival se sigue mirando')
    falta = _sin_prueba(motivo, evidencia, convocatoria)
    if falta:
        raise ValueError(falta)
    if motivo == 'palmares_cargado' and not premios:
        raise ValueError(f'el JSON de {fid} no trae premios: primero se cargan')
    if motivo == 'sin_palmares_publicado':
        leido = lecturas(leido, ahora)
        anteriores = ediciones() if anteriores is None else anteriores
        fin = (b['festivales'].get(fid) or {}).get('fin')
        # Juan, 28 dic 2026: quien no publica sus ganadores en su web o sus redes no
        # se carga y no se le escribe. Pasado SIGUE se cierra sin más averiguación.
        agotado = fin and ahora.date() > _dia(fin) + timedelta(days=SIGUE)
        if fid not in anteriores and not agotado:
            raise ValueError(f'falta la edición anterior de {fid} en palmares_anterior (ig-vigia-cuentas.json): '
                             'cuándo cerró y cuándo publicó ganadores, o null si se buscó y no se halló')
        if fin and ahora.date() <= vence(fid, fin, b['festivales'][fid], anteriores):
            raise ValueError(f'{fid} sigue en su ventana hasta el {vence(fid, fin, b["festivales"][fid], anteriores)}: todavía puede publicar')
    f = b['festivales'].setdefault(fid, {})
    f['cierre'] = {'motivo': motivo, 'evidencia': evidencia.strip(), 'fecha': _iso(ahora)}
    if motivo == 'no_compite':
        f['cierre']['convocatoria'] = convocatoria.strip()
    if motivo == 'sin_palmares_publicado':
        f['cierre']['leido'] = leido
    return f


def problemas(b, ahora, anteriores=None, app=None):
    """Lista de textos: todo lo que deja al guardián en rojo. `app` (de `en_app`)
    suma los festivales que nunca metieron un post en la bandeja."""
    out = []
    limite = timedelta(hours=PLAZO_H)
    for sc, p in sorted(b['posts'].items()):
        tag = f"{sc} ({p.get('festival')})"
        if p['estado'] == 'pendiente':
            if ahora - datetime.fromisoformat(p['ingreso']) > limite:
                out.append(f'PENDIENTE >{PLAZO_H} h: {tag} {p["url"]}')
            continue
        if not (p.get('evidencia') or '').strip():
            out.append(f'DECISIÓN SIN EVIDENCIA: {tag}')
        if p['estado'] == 'sin_dato' and not (p.get('por_que') or '').strip():
            out.append(f'SIN_DATO SIN POR QUÉ: {tag}')
        if p['estado'] == 'decidido' and ahora - datetime.fromisoformat(p['decidido']) > limite:
            out.append(f'DECIDIDO {p["decision"]} SIN APLICAR >{PLAZO_H} h: {tag} {p["url"]}')
        # una decisión nueva tiene que seguir sosteniéndose contra su ficha:
        # atrapa el registro editado a mano y la ficha que se re-leyó después
        if (p.get('decidido') or '') >= CORTE_FICHA and p['estado'] in ('sin_dato', 'aplicado'):
            freno = _impedimento(sc, 'sin_dato' if p['estado'] == 'sin_dato' else 'aplicado')
            if freno:
                out.append(f'{p["estado"].upper()} QUE LA FICHA NO SOSTIENE: {tag} — {freno}')
    hoy = ahora.date()
    anteriores = ediciones() if anteriores is None else anteriores
    fests = {fid: dict(f) for fid, f in b['festivales'].items()}
    for fid, a in (app or {}).items():
        fests.setdefault(fid, {})['fin'] = a['fin'] or fests[fid].get('fin')      # manda la app: el festival pudo correrse
    for fid, f in sorted(fests.items()):
        fin = f.get('fin')
        if not fin:
            continue
        if cierre_firme(f):
            c = f['cierre']
            if c['motivo'] == 'palmares_cargado' and app is not None and not (app.get(fid) or {}).get('premios'):
                out.append(f'CERRADO COMO CARGADO Y SIN PREMIOS: {fid} — el JSON del festival no trae palmarés')
            if c['motivo'] == 'sin_palmares_publicado' and set(c.get('leido') or ()) != set(LEER):
                out.append(f'CIERRE SIN LEER TODO: {fid} — volver a cerrar con --leido web=… redes=… prensa=…')
            elif c['motivo'] == 'sin_palmares_publicado' and (c.get('fecha') or '') >= CORTE_LECTURA:
                corta = _redes_al_dia(c['leido']['redes'], _dia(c['fecha']))
                if corta:
                    out.append(f'CIERRE CON LECTURA CORTA: {fid} — {corta}')
            if c['motivo'] == 'sin_palmares_publicado' and c.get('fecha'):
                toca = _dia(c['fecha']) + timedelta(days=ULTIMA)
                rev = (f.get('revision') or {}).get('fecha')
                if (_dia(c['fecha']) - _dia(fin)).days <= RECIENTE and hoy >= toca and not (rev and _dia(rev) >= toca):
                    out.append(f'ÚLTIMA REVISIÓN: {fid} se cerró sin ganadores el {c["fecha"][:10]}; se mira una vez más — '
                               f'--revisado {fid} --leido … (si aparecieron: cargarlos y --reabrir)')
            continue
        ult = vence(fid, fin, f, anteriores)
        rev = (f.get('revision') or {}).get('fecha')
        if hoy <= _dia(fin):
            continue
        mira = se_mira(fid, fin, hoy, b, anteriores)
        if mira and rev and _dia(rev) == hoy:
            continue
        que = ('CIERRE CON SALVEDAD' if f.get('cierre') else
               'SIN CIERRE' if not mira else
               'PALMARÉS SIN CONFIRMAR COMPLETO' if (app or {}).get(fid, {}).get('premios') else 'SIN GANADORES')
        out.append(f'{que}: {fid} terminó hace {(hoy - _dia(fin)).days} días (fin {fin}, se esperaba hasta el {ult}) y hoy nadie lo ha mirado — '
                   + (f'--revisado {fid} --leido …, o ' if mira else '')
                   + f'--cierre {fid} {"|".join(CIERRES)} --evidencia …')
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bandeja', default=RUTA)
    ap.add_argument('--raiz', default=REPO, help='copia del repo de donde sale la lista de festivales')
    ap.add_argument('--hoy', help='ISO, para pruebas')
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--pendientes', action='store_true')
    g.add_argument('--decidir', nargs=2, metavar=('SHORTCODE', 'DECISION'))
    g.add_argument('--aplicado', metavar='SHORTCODE')
    g.add_argument('--cierre', nargs=2, metavar=('FID', 'MOTIVO'))
    g.add_argument('--reabrir', metavar='FID')
    g.add_argument('--revisado', metavar='FID')
    g.add_argument('--guardian', action='store_true')
    ap.add_argument('--evidencia')
    ap.add_argument('--leido', nargs='+', metavar='FUENTE=QUÉ', help='web=… redes=… prensa=…')
    ap.add_argument('--por-que', dest='por_que')
    ap.add_argument('--pr')
    ap.add_argument('--convocatoria', help='URL donde se leyó la convocatoria, o «ninguna»')
    ap.add_argument('--hasta', help='AAAA-MM-DD, con --reabrir')
    a = ap.parse_args(argv)
    ahora = datetime.fromisoformat(a.hoy) if a.hoy else datetime.now()
    b = cargar(a.bandeja)
    try:
        if a.pendientes:
            res = [p for p in b['posts'].values() if p['estado'] in ('pendiente', 'decidido')]
            print(json.dumps(res, ensure_ascii=False, indent=1))
            return 0
        if a.guardian:
            mal = problemas(b, ahora, app=en_app(a.raiz))
            for m in mal:
                print('✗', m)
            if mal:
                print(f'Guardián de la bandeja: {len(mal)} pendiente(s).', file=sys.stderr)
                return 1
            print('✓ bandeja al día')
            return 0
        if a.decidir:
            r = decidir(b, a.decidir[0], a.decidir[1], a.evidencia, a.por_que, ahora)
        elif a.aplicado:
            r = aplicado(b, a.aplicado, a.pr, ahora)
        elif a.reabrir:
            r = reabrir(b, a.reabrir, a.hasta, a.evidencia, ahora)
        else:
            # sin posts en la bandeja no había `fin` y la ventana no se revisaba
            fid = a.revisado or a.cierre[0]
            app = en_app(a.raiz).get(fid, {})
            if app.get('fin') and not (b['festivales'].get(fid) or {}).get('fin'):
                b['festivales'].setdefault(fid, {})['fin'] = app['fin']
            if a.revisado or a.cierre[1] == 'sin_palmares_publicado':
                lecturas(a.leido, ahora)
                corto = _registro_corto(fid, app.get('fin'), app.get('cuenta'), a.leido, ahora)
                if corto:
                    raise ValueError(corto)
            if a.revisado:
                r = revisado(b, fid, a.leido, ahora)
            else:
                r = cierre(b, fid, a.cierre[1], a.evidencia, ahora, a.convocatoria, leido=a.leido, premios=app.get('premios'))
    except ValueError as e:
        print(f'✗ {e}', file=sys.stderr)
        return 2
    guardar(a.bandeja, b)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
