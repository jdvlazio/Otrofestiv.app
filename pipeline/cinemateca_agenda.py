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

FALLA (código 1) si no pudo bajar o si no reconoce ningún evento: una agenda
vacía es un parser roto o una página cambiada, nunca «no hay nada».

Uso:  python3 pipeline/cinemateca_agenda.py [--sede 11] [--categoria festivales] [--json]
      sedes: 11 Cinemateca · 80 Fontanar · 112 El Tunal (CEFE)
"""
import argparse
import html
import json
import re
import subprocess
import sys

URL = 'https://cinematecadebogota.gov.co/agenda/{}'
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sede', default='11')
    ap.add_argument('--categoria', help='filtra por texto de la categoría (ej. festivales)')
    ap.add_argument('--json', action='store_true')
    a = ap.parse_args()
    ev = eventos(bajar(a.sede))
    if not ev:
        sys.exit(f'✗ cinemateca: la agenda {a.sede} bajó pero no reconocí ningún evento (¿cambió la página?)')
    total = len(ev)
    if a.categoria:
        ev = [e for e in ev if a.categoria.lower() in e['categoria'].lower()]
    if a.json:
        print(json.dumps(ev, ensure_ascii=False, indent=1))
        return
    for e in ev:
        print(' · '.join(x for x in (e['categoria'], e['titulo'], e['subtitulo'], e['sala'],
                                     f"{e['fecha']} {e['hora']}".strip(), e['url']) if x))
    print(f'— agenda {a.sede}: {len(ev)} evento(s) mostrados de {total}', file=sys.stderr)


if __name__ == '__main__':
    main()
