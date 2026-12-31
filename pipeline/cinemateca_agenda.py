#!/usr/bin/env python3
"""La agenda de la Cinemateca de Bogotá, leída de verdad.

Por qué existe (3 dic 2026): el descubridor de festivales reportó «error de
certificado» tres corridas seguidas y la fuente se dio por caída. No lo estaba:
cinematecadebogota.gov.co entrega su certificado SIN el intermedio de Sectigo,
así que urllib, los lectores web y cualquier cliente estricto fallan, y `curl`
del sistema (que completa la cadena con el llavero de macOS) la lee bien. Además
la página pesa más de 3 MB de HTML de depuración: ni leyéndola cabe en contexto.

Qué hace: baja la agenda con curl y la reduce a una línea por evento
(categoría · título · subtítulo · sala · primera función · enlace).

«Sin eventos» y «no entendí la página» son cosas distintas (31 dic 2026: tres
sedes con la agenda en blanco dieron error cuatro corridas seguidas). Una sede sin
eventos trae la cuadrícula llena de casillas vacías, todas con la misma forma: solo
si TODAS la tienen se informa «sin eventos publicados» (código 0). FALLA (código 1)
si no pudo bajar, si no hay casillas, si hay contenido pero ninguna película, o si
una casilla con función no se pudo leer. Las exposiciones, talleres y charlas no se
listan, pero se cuentan.

Uso:  python3 pipeline/cinemateca_agenda.py [--sede 11] [--categoria festivales] [--json]
      sedes (el menú del propio sitio): 11 Centro · 12 El Tunal ·
      80 Fontanar del Río · 112 CEFE Chapinero
"""
import argparse
import html
import json
import re
import subprocess
import sys

URL = 'https://cinematecadebogota.gov.co/agenda/{}'
SEDES = {'11': 'Centro', '12': 'El Tunal', '80': 'Fontanar del Río', '112': 'CEFE Chapinero'}
RE_VACIA = re.compile(r'\s*<div class="views-field views-field-nothing"><span class="field-content">\s*</span></div>\s*</div>')
RE_ITEM = re.compile(r'<div class="views-view-responsive-grid__item-inner">(.*?)(?=<div class="views-view-responsive-grid__item">|\Z)', re.S)


def _texto(s):
    s = re.sub(r'<!--.*?-->', '', s or '', flags=re.S)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def _campo(bloque, clase):
    m = re.search(r'views-field-%s"><(?:div|span) class="field-content">(.*?)</(?:div|span)></div>' % clase, bloque, re.S)
    return _texto(m.group(1)) if m else ''


def bajar(sede):
    r = subprocess.run(['curl', '-sL', '--fail', '--max-time', '120', URL.format(sede)],
                       capture_output=True)
    if r.returncode or len(r.stdout) < 10000:
        sys.exit(f'✗ cinemateca: no pude bajar la agenda {sede} (curl {r.returncode}, {len(r.stdout)} bytes)')
    return r.stdout.decode('utf-8', 'ignore')


def eventos(pagina):
    out = []
    for b in RE_ITEM.findall(pagina):
        enlace = re.search(r'href="(/node/peliculas/\d+[^"]*)"', b)
        titulo = _campo(b, 'title')
        if not enlace or not titulo:
            continue
        cls = lambda c: _texto((re.search(r"class='%s'>(.*?)</div>" % c, b, re.S) or [None, ''])[1])
        out.append({'categoria': _campo(b, 'field-taxonomy-1'), 'titulo': titulo,
                    'subtitulo': _campo(b, 'field-subtitle'), 'sala': cls('funcion-sala'),
                    'fecha': cls('funcion-fecha'), 'hora': cls('funcion-hora'),
                    'url': 'https://cinematecadebogota.gov.co' + html.unescape(enlace.group(1))})
    return out


def revisar(pagina, ev):
    """(error, otros): por qué no se puede confiar en la lectura, y cuántas casillas no son de cine."""
    casillas = [re.sub(r'<!--.*?-->', '', b, flags=re.S) for b in RE_ITEM.findall(pagina)]
    llenas = [b for b in casillas if not RE_VACIA.match(b)]
    if not casillas:
        return 'no encontré la cuadrícula de eventos (¿cambió la página?)', 0
    if llenas and not ev:
        return f'hay {len(llenas)} casilla(s) con contenido y no reconocí ninguna película (¿cambió la página?)', 0
    funciones = sum('funcion-fecha' in b for b in llenas)
    if funciones > len(ev):
        return f'{funciones} casillas con función y solo pude leer {len(ev)} (¿cambió la página?)', 0
    return None, len(llenas) - len(ev)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sede', default='11')
    ap.add_argument('--categoria', help='filtra por texto de la categoría (ej. festivales)')
    ap.add_argument('--json', action='store_true')
    a = ap.parse_args()
    sede = f"{a.sede} ({SEDES.get(a.sede, 'sede sin nombre conocido')})"
    pagina = bajar(a.sede)
    ev = eventos(pagina)
    error, otros = revisar(pagina, ev)
    if error:
        sys.exit(f'✗ cinemateca: la agenda {sede} bajó, pero {error}')
    if not ev:
        if a.json:
            print('[]')
        print(f'— agenda {sede}: sin eventos publicados (todas las casillas en blanco)', file=sys.stderr)
        return
    total = len(ev)
    if a.categoria:
        ev = [e for e in ev if a.categoria.lower() in e['categoria'].lower()]
    if a.json:
        print(json.dumps(ev, ensure_ascii=False, indent=1))
        return
    for e in ev:
        print(' · '.join(x for x in (e['categoria'], e['titulo'], e['subtitulo'], e['sala'],
                                     f"{e['fecha']} {e['hora']}".strip(), e['url']) if x))
    print(f'— agenda {sede}: {len(ev)} evento(s) mostrados de {total}'
          f' · {otros} de exposiciones, talleres o charlas sin listar', file=sys.stderr)


if __name__ == '__main__':
    main()
