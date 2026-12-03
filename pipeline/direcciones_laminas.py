#!/usr/bin/env python3
"""Guardián: ninguna dirección publicada en una lámina queda sin leer ni sin cargar.

Por qué existe (3 dic 2026, FICC Moravia): Juan avisó que el festival publicaba
la dirección exacta de cada sede DENTRO de la lámina de cada función. Leí los
pies de foto y las láminas de programación general y di el trabajo por hecho;
las direcciones (Cra. 58 #85B, Cra. 58 #84-40…) estaban en láminas que nunca
abrí. Una instrucción así no se puede cumplir «con cuidado»: se cumple con una
máquina que mira TODAS las imágenes y falla si algo quedó atrás.

Qué hace, para un festival:
  1. Toma todos los posts de su cuenta guardados en fuentes/ig-vigia/.
  2. Baja las láminas que falten a fuentes/ig/<sc>/NN.jpg y las lee todas con
     Vision (pipeline/ocr.py, con caché).
  3. Busca líneas de dirección (Cra/Cl/Av/Dg/Tv… con «#»), en láminas y pies.
  4. Cada dirección se ata a una sede del festival por el nombre cercano.

FALLA (código 1) si:
  · una lámina no se pudo bajar ni leer (no se puede afirmar que no hay nada);
  · la sede tiene en el almacén otra dirección, o ninguna;
  · una dirección no se pudo atar a ninguna sede y no está en
    pipeline/direcciones-revisadas.json con su motivo.

Uso:  python3 pipeline/direcciones_laminas.py <festival-id> [--cuenta X] [--sin-bajar]
"""
import argparse
import glob
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, 'pipeline'))
import ocr  # noqa: E402

VIGIA = f'{REPO}/fuentes/ig-vigia'
LAMINAS = f'{REPO}/fuentes/ig'
SEDES = f'{REPO}/catalogo/sedes.json'
REVISADAS = f'{REPO}/pipeline/direcciones-revisadas.json'

_VIA = {'cra': 'cra', 'cr': 'cra', 'ca': 'cra', 'kr': 'cra', 'kra': 'cra', 'carrera': 'cra',
        'cl': 'cl', 'cll': 'cl', 'calle': 'cl', 'av': 'av', 'avenida': 'av',
        'dg': 'dg', 'diagonal': 'dg', 'tv': 'tv', 'transversal': 'tv', 'cq': 'cq', 'circular': 'cq'}
# «DIR: CRA 58 #84-40», «CL: 82A # 52-25», «DIRECCIÓN: CA 58 #85B»
RE_DIR = re.compile(r'\b(carrera|calle|avenida|diagonal|transversal|circular|kra|cra|cll|cr|ca|kr|cl|av|dg|tv|cq)'
                    r'\.?\s*:?\s*(\d+\s*[a-z]?(?:\s*bis)?)\s*(?:n[°ºo.]?|#|no\.?)\s*(\d+\s*[a-z]?(?:\s*[-–]\s*\d+)?)',
                    re.I)
_VACIAS = {'de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'sede', 'lugar', 'dir', 'direccion',
           'medellin', 'bogota', 'cali', 'parque', 'barrio', 'auditorio', 'centro', 'colegio'}


def plano(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9#\- ]+', ' ', s)


def clave(texto):
    """Dirección → forma comparable: «Cra. 58 #84-40» → 'cra 58 84-40'."""
    m = RE_DIR.search(plano(texto).replace('no ', '# '))
    if not m:
        return None
    via = _VIA[m.group(1).lower()]
    a = re.sub(r'\s+', '', m.group(2))
    b = re.sub(r'\s+', '', m.group(3)).replace('–', '-')
    return f'{via} {a} {b}'


def misma(leida, cargada):
    """La cargada coincide si dice lo mismo o lo amplía («85b» ⊂ «85b-20»)."""
    if not cargada or not leida:
        return False
    v1, a1, b1 = leida.split(' ')
    v2, a2, b2 = cargada.split(' ')
    return v1 == v2 and a1 == a2 and (b1 == b2 or b2.startswith(b1 + '-') or b1.startswith(b2 + '-'))


def tokens(s):
    return {t for t in plano(s).split() if len(t) >= 3 and t not in _VACIAS and not t.isdigit()}


def cuenta_de(fid):
    import ig_vigia
    clave_cfg = fid.replace('-', '')
    cfg = ig_vigia.festivales_config(io.open(f'{REPO}/src/config.js', encoding='utf-8').read())
    if cfg.get(clave_cfg, {}).get('cuenta'):
        return cfg[clave_cfg]['cuenta']
    c = json.load(io.open(f'{REPO}/pipeline/ig-vigia-cuentas.json', encoding='utf-8'))
    if clave_cfg in c.get('festivales', {}):
        return c['festivales'][clave_cfg]
    for p in c.get('preonboarding', []):
        if p['id'] == clave_cfg:
            return p['cuenta']
    return None


def urls_de(post):
    hijos = [h.get('displayUrl') for h in post.get('childPosts') or [] if h.get('displayUrl')]
    if hijos:
        return hijos
    imgs = [u for u in post.get('images') or [] if u]
    return imgs or ([post['displayUrl']] if post.get('displayUrl') else [])


def laminas_de(post, bajar=True, fid=None):
    """[(ruta|None, url)] — None si no está en disco y no se pudo bajar.

    Una carpeta puede venir numerada desde 00 (bajadas viejas) o desde 01: se
    mira cuál es antes de buscar, o se lee la lámina vecina y la última «falta».
    También vale la copia que el onboarding dejó en fuentes/<festival>/ig/<sc>/.
    """
    sc = post['shortCode']
    urls = urls_de(post)
    carpetas = [f'{LAMINAS}/{sc}'] + ([f'{REPO}/fuentes/{fid}/ig/{sc}'] if fid else [])
    out = []
    for i, url in enumerate(urls, 1):
        ruta = None
        for c in carpetas:
            base0 = bool(glob.glob(f'{c}/00.*')) and not glob.glob(f'{c}/{len(urls):02d}.*')
            n = i - 1 if base0 else i
            alt = sorted(glob.glob(f'{c}/{n:02d}.jp*g') + glob.glob(f'{c}/{n:02d}.png') +
                         glob.glob(f'{c}/{n:02d}.webp') + ([] if base0 else glob.glob(f'{c}/{n}.jpg')))
            if alt:
                ruta = alt[0]
                break
        if ruta is None and bajar:
            ruta = f'{LAMINAS}/{sc}/{i:02d}.jpg'
            if glob.glob(f'{LAMINAS}/{sc}/00.*'):
                ruta = f'{LAMINAS}/{sc}/{i - 1:02d}.jpg'
            try:
                os.makedirs(os.path.dirname(ruta), exist_ok=True)
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
                data = urllib.request.urlopen(req, timeout=30).read()
                open(ruta, 'wb').write(data)
            except Exception:
                ruta = None
        out.append((ruta, url))
    return out


def sedes_del_festival(fid):
    """{nombre: {sid, address}} desde staging + almacén."""
    geo = f'{REPO}/festivals/staging/{fid}-venues-geo.json'
    almacen = json.load(io.open(SEDES, encoding='utf-8'))['sedes']
    out = {}
    if os.path.exists(geo):
        for nombre, v in json.load(io.open(geo, encoding='utf-8')).items():
            sid = v.get('_matriz')
            s = almacen.get(sid, {}) if sid else {}
            out[nombre] = {'sid': sid, 'address': s.get('address') if sid else v.get('address'),
                           'alias': s.get('alias') or [], 'nombre_almacen': s.get('nombre')}
    for sid, s in almacen.items():
        if fid in (s.get('festivales') or []) and not any(x['sid'] == sid for x in out.values()):
            out[s['nombre']] = {'sid': sid, 'address': s.get('address'), 'alias': s.get('alias') or [],
                                'nombre_almacen': s['nombre']}
    return out


def atar(contexto, sedes):
    """La sede cuyo nombre comparte más palabras distintivas con el contexto."""
    ctx = tokens(contexto)
    mejor, puntos = None, 0
    for nombre, s in sedes.items():
        nombres = [nombre, s.get('nombre_almacen') or ''] + list(s['alias'])
        p = max(len(tokens(n) & ctx) for n in nombres)
        if p > puntos:
            mejor, puntos = nombre, p
    return mejor


def hallazgos(fid, cuenta, bajar=True):
    posts = []
    for f in glob.glob(f'{VIGIA}/*.json'):
        try:
            p = json.load(io.open(f, encoding='utf-8'))
        except Exception:
            continue
        if (p.get('ownerUsername') or '').lower() == cuenta.lower():
            posts.append(p)
    sin_leer, encontradas, rutas = [], [], {}
    for p in posts:
        for ruta, url in laminas_de(p, bajar, fid):
            if ruta is None:
                sin_leer.append((p['shortCode'], url))
            else:
                rutas[ruta] = p['shortCode']
    leidas = ocr.leer(list(rutas))
    for ruta, sc in rutas.items():
        lin = leidas.get(ruta)
        if lin is None:
            sin_leer.append((sc, ruta))
            continue
        for i, l in enumerate(lin):
            k = clave(l)
            if k:
                ctx = ' '.join(lin[max(0, i - 4):i + 1])
                encontradas.append({'sc': sc, 'donde': os.path.relpath(ruta, REPO), 'linea': l,
                                    'clave': k, 'contexto': ctx})
    for p in posts:
        cap = p.get('caption') or ''
        for parrafo in re.split(r'\n+', cap):
            k = clave(parrafo)
            if k:
                encontradas.append({'sc': p['shortCode'], 'donde': 'pie', 'linea': parrafo.strip()[:120],
                                    'clave': k, 'contexto': parrafo})
    return posts, sin_leer, encontradas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('festival')
    ap.add_argument('--cuenta')
    ap.add_argument('--sin-bajar', action='store_true')
    a = ap.parse_args()
    cuenta = a.cuenta or cuenta_de(a.festival)
    if not cuenta:
        sys.exit(f'✗ {a.festival}: no sé qué cuenta de IG vigilar (instagram: en config.js o ig-vigia-cuentas.json)')
    posts, sin_leer, encontradas = hallazgos(a.festival, cuenta, not a.sin_bajar)
    sedes = sedes_del_festival(a.festival)
    revisadas = {}
    if os.path.exists(REVISADAS):
        revisadas = json.load(io.open(REVISADAS, encoding='utf-8')).get(a.festival, {})
    fallas = []
    for sc, x in sin_leer:
        fallas.append(f'lámina sin leer: post {sc} — {x[:80]}')
    vistas = set()
    for e in encontradas:
        nombre = atar(e['contexto'], sedes)
        llave = (nombre, e['clave'])
        if llave in vistas:
            continue
        vistas.add(llave)
        if nombre is None:
            # sin nombre cerca, pero la dirección ya es de una sede: está cargada
            dueña = [n for n, s in sedes.items() if misma(e['clave'], clave(s['address'] or '') or '')]
            if dueña:
                print(f'  ✓ {dueña[0]}: {sedes[dueña[0]]["address"]}  ({e["sc"]}, por dirección)')
                continue
            if e['clave'] not in revisadas:
                fallas.append(f'dirección sin sede: «{e["linea"]}» ({e["sc"]} {e["donde"]}) — '
                              f'cargarla o anotarla con motivo en pipeline/direcciones-revisadas.json')
            continue
        cargada = clave(sedes[nombre]['address'] or '')
        if not misma(e['clave'], cargada):
            # `atar` elige por palabras compartidas, y una lámina sin nombre de sede
            # puede caer en la sede equivocada. Si la dirección ES la de otra sede del
            # festival, está cargada: el cruce era falso (Under, 3 dic 2026: la lámina
            # de Perpetua Lab quedó atada a Librería Antimateria).
            dueña = [n for n, s in sedes.items()
                     if n != nombre and misma(e['clave'], clave(s['address'] or '') or '')]
            if dueña:
                print(f'  ✓ {dueña[0]}: {sedes[dueña[0]]["address"]}  ({e["sc"]}, por dirección)')
                continue
            fallas.append(f'{nombre}: la lámina dice «{e["linea"]}» ({e["sc"]} {e["donde"]}); '
                          f'el almacén {sedes[nombre]["sid"]} tiene «{sedes[nombre]["address"] or "—"}»')
        else:
            print(f'  ✓ {nombre}: {sedes[nombre]["address"]}  ({e["sc"]})')
    print(f'@{cuenta}: {len(posts)} posts, {len(encontradas)} menciones de dirección, '
          f'{len(sin_leer)} láminas sin leer')
    if fallas:
        print(f'✗ direcciones en láminas — {len(fallas)} pendiente(s):')
        for f in fallas:
            print('   ·', f)
        sys.exit(1)
    print('✓ direcciones en láminas: todas leídas y cargadas')


if __name__ == '__main__':
    main()
