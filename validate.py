#!/usr/bin/env python3
"""
validate.py — Otrofestiv pre-deploy validator
Ejecutar antes de cada git push. Falla con exit(1) si algún check falla.

Checks implementados:
  1. Shadow variable t=  — const t= + t() en mismo scope de función
  2. _SCHED_PURE_FNS     — todas las funciones referenciadas existen en main thread
  3. Worker-local overlap — worker-local fns no duplican _SCHED_PURE_FNS
  4. JSON festival fields — cada festivals/*.json tiene los campos requeridos
  5. FESTIVAL_CONFIG      — cada entrada tiene los campos pre-fetch requeridos
  6. Critical HTML divs   — los 8 divs estructurales existen en el HTML
  7. DOCTYPE position     — el archivo empieza con <!DOCTYPE (sin texto previo)
  8. Dead code            — no hay _CALC_WORKER_SRC en el archivo

Uso:
  python3 validate.py           # valida index.html y festivals/*.json
  python3 validate.py --strict  # falla si hay warnings además de errors
"""

import atexit, re, json, os, subprocess, sys, tempfile

# Las pruebas del pipeline son lo más lento del validador: corren en paralelo con
# todo lo demás y [funcion-tests] recoge el resultado. En serie, con el computador
# cargado, se pasaban del límite y daban un rojo falso (22 dic 2026).
_PRUEBAS_SALIDA = tempfile.TemporaryFile()
_PRUEBAS_PIPELINE = subprocess.Popen(
    [sys.executable, '-m', 'unittest', 'discover', '-s', 'tests/pipeline'],
    stdout=_PRUEBAS_SALIDA, stderr=subprocess.STDOUT,
    # como en CI, sin la configuración global de quien corre: dos tests pasaban
    # aquí y caían allá por el usuario de git (25 nov 2026)
    env={**os.environ, 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_NOSYSTEM': '1'})
atexit.register(lambda: _PRUEBAS_PIPELINE.poll() is None and _PRUEBAS_PIPELINE.kill())

# ── Config ────────────────────────────────────────────────────────────────────
INDEX_HTML   = 'index.html'
FESTIVALS_DIR = 'festivals/'

# Campos requeridos en cada festivals/*.json (fuente de verdad del festival)
REQUIRED_JSON_FIELDS = [
    'name', 'storageKey', 'festivalEndStr',
    'festivalDates', 'days', 'dayKeys', 'timezoneOffset'
]

# Campos requeridos en FESTIVAL_CONFIG del HTML (bootstrap pre-fetch)
REQUIRED_BOOTSTRAP_FIELDS = [
    'name', 'city', 'dates', 'dates_en', 'year', 'storageKey', 'festivalEndStr'
]

# Divs estructurales críticos
CRITICAL_DIVS = [
    'id="ag-view"',
    'id="hdr-programa"',
    'id="nav-row"',
    'id="main-nav"',
    'class="topbar"',
    'id="otrofestiv-splash"',
    'id="ag-result"',
]

# ── Helpers ───────────────────────────────────────────────────────────────────
errors   = []
warnings = []
passed   = []

def fail(check, msg):
    errors.append(f'  ✗ [{check}] {msg}')

def warn(check, msg):
    warnings.append(f'  ⚠ [{check}] {msg}')

def ok(check, msg):
    passed.append(f'  ✓ [{check}] {msg}')

# ── Load files ────────────────────────────────────────────────────────────────
if not os.path.exists(INDEX_HTML):
    print(f'ERROR: {INDEX_HTML} not found')
    sys.exit(1)

content = open(INDEX_HTML, encoding='utf-8').read()
# p8 Step 0: el código de la app se movió a src/main.js (módulo). Para que los
# checks (que asumen single-file: split HTML-part / script-part) sigan
# funcionando, se inyecta main.js donde estaba el bloque inline — el `content`
# en memoria queda "as if inline". Los checks no requieren cambios.
_MAIN_JS = 'src/main.js'
# EL SHIM ESTABA INCOMPLETO Y POR ESO 7 GUARDIANES QUEDARON CIEGOS (auditoria de
# guardianes, 25 ago 2026). La Fase 8 inyectaba SOLO main.js y anoto «los checks
# no requieren cambios» — pero el codigo se partio en 37 modulos y el territorio
# real paso a ser src/view y src/controller. Los checks que leen `content`
# seguian mirando index.html + main.js: event-delegation no veia los 98
# data-action de view/controller (un typo = boton muerto, en verde); shadow-t
# vigilaba 1 de 467 llamadas a t(). Se plantaron 8 bugs reales en src/ y validate
# dio verde en los 8.
# Ahora el shim inyecta TODOS los modulos: `content` vuelve a representar el
# codigo de la app, que es lo que el shim prometia desde el principio.
# El DICCIONARIO no es territorio: es la referencia contra la que se compara.
# Inyectarlo hacia que [i18n-hardcoded] viera sus propios 425 valores como
# «strings hardcodeados en JS» — el guardian acusandose a si mismo.
# Ni el DICCIONARIO ni el ADAPTADOR son territorio: son las referencias contra
# las que cada check compara. Inyectarlos hacia que se acusaran a si mismos —
# i18n-hardcoded veia sus propios 425 valores como «strings en JS», y
# storage-encapsulation veia los localStorage legitimos del adaptador.
# LOS DUEÑOS NO SON TERRITORIO. Cada uno de estos archivos ES la referencia
# contra la que compara algun check; inyectarlos los hace acusarse a si mismos:
#   i18n.js        → i18n-hardcoded veia sus 425 valores como «strings en JS»
#   storage.js     → storage-encapsulation veia los localStorage del adaptador
#   viewstate.js   → viewstate-shadow veia las declaraciones del propio bridge
#   state-bridge.js→ idem para state-mirror
_SRC_NO_INYECTAR = {_MAIN_JS, 'src/i18n/i18n.js', 'src/storage/storage.js',
                    'src/state/viewstate.js', 'src/state/state-bridge.js'}
_SRC_MODS = sorted(
    os.path.join(_r, _f)
    for _r, _d, _fs in os.walk('src') for _f in _fs
    if _f.endswith('.js') and os.path.join(_r, _f).replace(os.sep, '/') not in _SRC_NO_INYECTAR
)
_SRC_EXTRA = '\n'.join(
    '\n/* ---- ' + _m + ' ---- */\n' + open(_m, encoding='utf-8').read() for _m in _SRC_MODS
)
if os.path.exists(_MAIN_JS):
    _main_src = open(_MAIN_JS, encoding='utf-8').read() + '\n' + _SRC_EXTRA
    # El src de main.js lleva ?v=BUILD (cache-busting del fix iOS) — matchear con o
    # sin el query para que la inyección siga funcionando en cada build. Replacement
    # como función para no interpretar backslashes del código JS como group refs.
    content = re.sub(
        r'<script type="module" src="/src/main\.js(?:\?v=\d+)?"></script>',
        lambda _m: '<script>\n' + _main_src + '\n</script>',
        content
    )
    # Store gate (5 jul 2026): el tag estático fue reemplazado por un loader
    # inline que inyecta el módulo dinámicamente (s.src="/src/main.js?v=...").
    # Si el patrón viejo no matcheó, inyectar main.js en el punto del s.src —
    # queda dentro del <script> del loader, y los checks single-file siguen
    # viendo el JS de la app como antes.
    if _main_src not in content:
        content = re.sub(
            r's\.src="/src/main\.js\?v=\d+";',
            lambda _m: '\n' + _main_src + '\n',
            content
        )
# p8 Step 1: FESTIVAL_CONFIG/VENUES/NOTICES + constantes estáticas se movieron a
# src/config.js (`export const`, importado por main.js). CHECK 5 (bootstrap) lo
# busca ahí. Se lee aparte para NO contaminar los checks que escanean `content`.
_CONFIG_JS = 'src/config.js'
_config_src = open(_CONFIG_JS, encoding='utf-8').read() if os.path.exists(_CONFIG_JS) else ''
# p8 Wave 6: HTML generado por innerHTML migró a src/view/*.js. Para checks que
# escanean markup generado (html-divs), se concatena el surface de view aparte
# (NO en `content` — contaminaría shadow-t/state-mirror que asumen main-only).
_VIEW_DIR = os.path.join('src', 'view')
_view_all = ''
if os.path.isdir(_VIEW_DIR):
    for _f in sorted(os.listdir(_VIEW_DIR)):
        if _f.endswith('.js'):
            _view_all += '\n' + open(os.path.join(_VIEW_DIR, _f), encoding='utf-8').read()
# p8 Step 7a: el worker (_SCHED_PURE_FNS + _mkCalcWorker) migró a
# src/controller/calc.js. Los checks sched-pure-fns/worker-overlap lo escanean ahí.
_CALC_JS = os.path.join('src', 'controller', 'calc.js')
_calc_src = open(_CALC_JS, encoding='utf-8').read() if os.path.exists(_CALC_JS) else ''
# p8 Wave 7: handlers/controller migran a src/controller/*.js. Checks que buscan
# cuerpos de fns de controller (controller-pattern) los escanean ahí.
_CTRL_DIR = os.path.join('src', 'controller')
_controller_all = ''
if os.path.isdir(_CTRL_DIR):
    for _f in sorted(os.listdir(_CTRL_DIR)):
        if _f.endswith('.js'):
            _controller_all += '\n' + open(os.path.join(_CTRL_DIR, _f), encoding='utf-8').read()
script_start = content.find('<script>')
script_end   = content.rfind('</script>')
if script_start == -1 or script_end == -1:
    print('ERROR: could not find <script> tags in index.html')
    sys.exit(1)
script = content[script_start:script_end]

# ── CHECK 1: Shadow variable t= ───────────────────────────────────────────────
# Detecta funciones donde una variable local llamada `t` (o arrow param `t=>`)
# pisa la función global t() de i18n — causó 3 bugs esta semana.
# ── [shadow-t] RESTITUIDO con territorio completo (30 ago 2026) ───────────────
# Se habia BORRADO el 25 ago con dos razones. La primera era cierta: estaba CIEGO
# —miraba solo main.js, no src/view ni src/controller, donde vive el codigo desde
# la Fase 8—. La segunda era FALSA: «la clase de bug NO OCURRE, cero sombreados
# llaman t() adentro». La medicion estaba mal. Con el territorio completo hay
# UNO, y es el que reventaba: sheets-controller.js hacia
# `[...prioritized].map(t=>{ … t('misc_cambiar') … })`, asi que la hoja del tope
# de prioridades moria con «t is not a function» ANTES del classList.add('open').
# No abria NUNCA, en todos los festivales, y el usuario se pasaba del tope porque
# lo que debia frenarlo se caia. Lo encontro un recorrido de usuario, no un test.
# LECCION: un guardian ciego se REAPUNTA, no se borra — y la medicion que
# justifica un borrado se verifica igual que un arreglo.
#
# Busca el patron REAL, no cualquier sombreado: un binding local llamado `t`
# (parametro de arrow o const/let) que en su cuerpo llame `t('clave')`. Los ~42
# sombreados inofensivos —los que NO llaman t() adentro— no se reportan: un
# guardian que grita 42 veces por un bug no avisa de nada.
check = 'shadow-t'
try:
    import re as _sh
    _mal = []
    for _r, _d, _fs in os.walk('src'):
        for _f in _fs:
            if not _f.endswith('.js'):
                continue
            _p = os.path.join(_r, _f)
            _ls = open(_p, encoding='utf-8').read().split('\n')
            for _i, _ln in enumerate(_ls):
                if not _sh.search(r'\.(map|forEach|filter|find|some|every)\(\s*t\s*=>'
                                  r'|\bconst\s+t\s*=|\blet\s+t\s*=|\(\s*t\s*\)\s*=>', _ln):
                    continue
                _prof = 0
                for _j in range(_i, min(_i + 60, len(_ls))):
                    _seg = _ls[_j][_ls[_j].find('=>') + 2:] if _j == _i else _ls[_j]
                    _prof += _seg.count('{') - _seg.count('}')
                    if _j > _i and _sh.search(r"[^\w.'\"]t\(\s*['\"]", _seg):
                        _mal.append(f'{_p}:{_i+1} sombrea `t` y en L{_j+1} llama t(\'clave\')')
                        break
                    if _j > _i and _prof <= 0:
                        break
    if _mal:
        fail(check, 'la t() de i18n queda pisada y se la llama igual: ' + ' · '.join(_mal[:3]))
    else:
        ok(check, 'ningun binding local `t` pisa la t() de i18n y la llama adentro')
except Exception as _e:
    warn(check, f'no se pudo verificar shadow-t: {_e}')

check = 'sched-pure-fns'
_sched_hay = content + _calc_src  # p8 7a: _SCHED_PURE_FNS vive en controller/calc.js
sched_start = _sched_hay.find('const _SCHED_PURE_FNS = [')
if sched_start == -1:
    fail(check, '_SCHED_PURE_FNS no encontrado (main ni controller/calc.js)')
else:
    sched_end = _sched_hay.find('];', sched_start)
    sched_block = _sched_hay[sched_start:sched_end]
    # REFERENCIAS desde el 26 oct (sin eval, CSP); nombres entre comillas antes
    _blk = re.sub(r'/\*.*?\*/|//[^\n]*', '', sched_block[sched_block.find('[') + 1:], flags=re.S)
    fn_names = re.findall(r"\b([A-Za-z_$][\w$]*)\b", _blk)
    if len(fn_names) < 10:
        fail(check, f'_SCHED_PURE_FNS leída con {len(fn_names)} funciones: el parser no la entiende (guardián ciego)')
    # p8 Step 5: las pure fns se movieron a src/domain/*.js (import en main.js). El
    # worker las consume vía fn.toString() — el binding importado debe ser
    # resoluble en main. Se buscan en content + módulos domain. `export function
    # NAME(` contiene `function NAME(`.
    _domain_src = ''
    for _dm in ('time', 'film', 'schedule', 'festival'):
        _dp = os.path.join('src', 'domain', f'{_dm}.js')
        if os.path.exists(_dp):
            _domain_src += '\n' + open(_dp, encoding='utf-8').read()
    _haystack = content + _domain_src
    missing_fns = [f for f in fn_names if f'function {f}(' not in _haystack]
    if missing_fns:
        for f in missing_fns:
            fail(check, f"'{f}' en _SCHED_PURE_FNS pero no definida en main thread ni domain")
    # El hueco que este check NO veía (17 ago 2026): la fn existía en el dominio
    # pero calc.js no la IMPORTABA. la lista del build del worker resuelve en el
    # scope del módulo → ReferenceError → el worker moría y TODO cálculo caía al
    # fallback síncrono, en silencio, con este guardián en verde. screeningPlannable
    # vivió así desde su extracción (16 ago) hasta el traspaso de Onboarding (17).
    # Cada nombre de la lista debe aparecer en un import de calc.js — salvo los
    # definidos worker-local (_venueFns) o dentro del propio calc.js.
    # por NOMBRE, no por substring (un nombre contenido en otro pasaba; auditoría 26 oct)
    _calc_imports = {x.strip().split(' as ')[-1] for _g in re.findall(r'import\s*\{([^}]*)\}', _calc_src) for x in _g.split(',') if x.strip()}
    _calc_local = set(re.findall(r'function (\w+)\(', _calc_src))
    _sin_import = [f for f in fn_names
                   if f not in _calc_imports and f not in _calc_local]
    if _sin_import:
        fail(check, 'en _SCHED_PURE_FNS pero SIN import en calc.js (el worker muere al construirse y nadie lo ve): '
                    + ', '.join(_sin_import))
    elif not missing_fns:
        ok(check, f'las {len(fn_names)} funciones de _SCHED_PURE_FNS existen Y están importadas en calc.js')

# ── CHECK 3: Worker-local no duplica _SCHED_PURE_FNS ─────────────────────────
# Si una función está en ambos lados, el worker-local gana y el main thread
# queda ignorado — exactamente el bug que Sprint 3 resolvió.
check = 'worker-overlap'
mk_pos = _sched_hay.find('function _mkCalcWorker()')  # p8 7a: en controller/calc.js
if mk_pos == -1:
    fail(check, '_mkCalcWorker() no encontrado (main ni controller/calc.js)')
else:
    mk_end_search = _sched_hay.find('\n// Worker activo', mk_pos)
    if mk_end_search == -1:
        mk_end_search = mk_pos + 4000
    mk_body = _sched_hay[mk_pos:mk_end_search]
    worker_local_fns = set(re.findall(r'function (\w+)\s*\(', mk_body))
    if sched_start != -1:
        overlap = worker_local_fns & set(fn_names)
        if overlap:
            for f in overlap:
                fail(check, f"'{f}' definida como worker-local Y en _SCHED_PURE_FNS — ambigüedad")
        else:
            ok(check, f'sin overlap entre worker-local ({len(worker_local_fns)} fns) y _SCHED_PURE_FNS')

# ── CHECK 3.5: worker-deps — cierre de dependencias del Worker ───────────────
# El Worker corre SOLO con _SCHED_PURE_FNS (extraídas vía .toString()) + las fns
# worker-local. Si una pure fn llama a OTRA función de dominio que no está en ese
# conjunto, el Worker lanza ReferenceError en runtime — caso real (jun 2026):
# _festDate ganó una llamada a minToStr (fix AM/PM) que no estaba en _SCHED_PURE_FNS
# → "Calcular mi Plan" roto en Tribeca. [worker-overlap] solo valida unicidad de
# nombres, no dependencias; este check cierra ese hueco: toda fn de dominio llamada
# por una pure fn debe estar disponible en el Worker.
def _extract_fn_src(src, name):
    """Devuelve el source de `function NAME(...){...}` balanceando llaves
    (saltando strings y comentarios). None si no existe."""
    m = re.search(r'\bfunction\s+' + re.escape(name) + r'\s*\(', src)
    if not m:
        return None
    i = src.index('(', m.start()); depth = 1; i += 1
    while i < len(src) and depth > 0:
        if src[i] == '(': depth += 1
        elif src[i] == ')': depth -= 1
        i += 1
    while i < len(src) and src[i] != '{':
        i += 1
    if i >= len(src):
        return None
    depth = 0
    while i < len(src):
        c = src[i]; n = src[i + 1] if i + 1 < len(src) else ''
        if c == '/' and n == '*':
            i += 2
            while i < len(src) - 1 and not (src[i] == '*' and src[i + 1] == '/'):
                i += 1
            i += 2; continue
        if c == '/' and n == '/':
            while i < len(src) and src[i] != '\n':
                i += 1
            continue
        if c in ('"', "'", '`'):
            q = c; i += 1
            while i < len(src):
                if src[i] == '\\':
                    i += 2; continue
                if src[i] == q:
                    i += 1; break
                i += 1
            continue
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return src[m.start():i + 1]
        i += 1
    return None

check = 'worker-deps'
if sched_start != -1 and mk_pos != -1:
    # Solo funciones de NIVEL MÓDULO (columna 0): `export function NAME` o `function NAME`
    # al inicio de línea. Las anidadas (helpers dentro de otra fn, ej. backtrack/bb
    # dentro de computeScenarios) viajan con su padre vía .toString() → no son deps
    # externas y no deben contarse.
    domain_fn_names = set(re.findall(r'^(?:export\s+)?function (\w+)\s*\(', _domain_src, re.M))
    worker_available = set(fn_names) | worker_local_fns
    dep_problems = []
    for f in fn_names:
        body = _extract_fn_src(_haystack, f)
        if not body:
            continue
        inner = body[body.find('{'):]  # saltar la firma (no contar el nombre propio)
        called = set(re.findall(r'\b(\w+)\s*\(', inner))
        for missing_fn in sorted((called & domain_fn_names) - worker_available):
            dep_problems.append((f, missing_fn))
    if dep_problems:
        for caller, missing_fn in dep_problems:
            fail(check, f"'{caller}' (pure fn del Worker) llama a '{missing_fn}' — fn de dominio NO disponible en el Worker (ni en _SCHED_PURE_FNS ni worker-local) → ReferenceError en runtime. Agregá '{missing_fn}' a _SCHED_PURE_FNS + su import en calc.js.")
    else:
        ok(check, f'cierre de deps OK — las {len(fn_names)} pure fns solo llaman fns disponibles en el Worker')

# ── CHECK 4: JSON festival fields ─────────────────────────────────────────────
# Cada festivals/*.json debe tener todos los campos de config.
# Añadir festival nuevo sin estos campos rompe el tab de días y el cálculo.
check = 'json-fields'
json_errors = 0
json_ok     = 0
if os.path.isdir(FESTIVALS_DIR):
    for fname in sorted(os.listdir(FESTIVALS_DIR)):
        if not fname.endswith('.json'):
            continue
        fpath = os.path.join(FESTIVALS_DIR, fname)
        try:
            data = json.load(open(fpath, encoding='utf-8'))
        except json.JSONDecodeError as e:
            fail(check, f'{fname}: JSON inválido — {e}')
            json_errors += 1
            continue
        missing = [k for k in REQUIRED_JSON_FIELDS if k not in data]
        if missing:
            fail(check, f'{fname}: faltan campos {missing}')
            json_errors += 1
        else:
            json_ok += 1
    if json_errors == 0:
        ok(check, f'todos los {json_ok} JSONs tienen los campos requeridos')
else:
    warn(check, f'directorio {FESTIVALS_DIR} no encontrado — skip')

# ── CHECK 4a: títulos sin comillas tipográficas ──────────────────────────────
check = 'title-normalization'
TYPO_CHARS = '‘’ʼʹ“”«»'
typo_errors = []
import json as _json2
for fname in sorted(os.listdir(FESTIVALS_DIR)):
    if not fname.endswith('.json'): continue
    fpath = os.path.join(FESTIVALS_DIR, fname)
    try:
        jd = _json2.load(open(fpath, encoding='utf-8'))
        bad = [f['title'] for f in jd.get('films',[])
               if any(ch in f.get('title','') for ch in TYPO_CHARS)]
        if bad:
            for t in bad:
                typo_errors.append(f'{fname}: "{t}" contiene comilla tipográfica')
    except Exception as e:
        typo_errors.append(f'{fname}: error — {e}')
if typo_errors:
    for e in typo_errors:
        fail(check, e)
    fail(check, 'Correr: python3 scripts/normalize-festival-titles.py')
else:
    ok(check, 'Sin comillas tipográficas en títulos de festival')

# ── CHECK 4b: prioLimit correcto en cada JSON ───────────────────────────────
check = 'prio-limit'
prio_errors = []
import json as _json
for fname in sorted(os.listdir(FESTIVALS_DIR)):
    jf = os.path.join(FESTIVALS_DIR, fname)
    if not fname.endswith('.json'): continue
    try:
        with open(jf) as jfh:
            jd = _json.load(jfh)
        day_keys = jd.get('dayKeys', [])
        prio = jd.get('prioLimit')
        if prio is None:
            prio_errors.append(f'{jf}: prioLimit no definido')
            continue
        expected = min(8, max(3, round(len(day_keys) / 2)))
        if prio != expected:
            prio_errors.append(f'{jf}: prioLimit={prio} pero debería ser {expected} ({len(day_keys)} días)')
    except Exception as e:
        prio_errors.append(f'{jf}: error — {e}')
if prio_errors:
    for e in prio_errors:
        fail(check, e)
    fail(check, 'Regla: prioLimit = round(días/2), cap [3,8]')
else:
    ok(check, f'prioLimit correcto en todos los festivales (regla: round(días/2), cap [3,8])')

# ── CHECK 4c: contenido sano — linter de CONTENIDO del catálogo ──────────────
# Retro FICDEH (26 jul 2026, pedida por Juan): los gates de arriba validan la
# FORMA del JSON; este valida el CONTENIDO extraído (duración imposible para su
# sección, sinopsis con metadata pegada, títulos bilingües, país con basura,
# director que no es persona). Cada regla nace de un bug REAL que solo cazó un
# ojo humano — esto mecaniza ese olfato. El detalle vive en scripts/
# lint-catalog.py (--ci = solo texto, sin PIL: el dedup perceptual de pósters
# corre en el checklist de onboarding, no acá). Warnings del linter NO bloquean.
check = 'contenido-sano'
import subprocess as _sp
_lint = _sp.run([sys.executable, 'scripts/lint-catalog.py', '--root', '--ci'],
                capture_output=True, text=True)
if _lint.returncode == 0:
    ok(check, 'contenido de catálogos sano (duraciones/sinopsis/países/directores — lint-catalog)')
else:
    for line in _lint.stdout.splitlines():
        if line.strip().startswith('✗'):
            fail(check, line.strip().lstrip('✗ '))
    fail(check, 'lint-catalog encontró contenido corrupto — correr: python3 scripts/lint-catalog.py --root')

# ── CHECK 5: FESTIVAL_CONFIG bootstrap ───────────────────────────────────────
# Cada entrada en FESTIVAL_CONFIG debe tener los campos que el splash necesita
# antes del fetch (name, city, dates, dates_en, year, storageKey, festivalEndStr).
check = 'fc-bootstrap'
# p8 Step 1: FESTIVAL_CONFIG vive en src/config.js. Fallback a `content` por si
# algún festival legacy lo dejara inline (transición).
_fc_source = _config_src if 'const FESTIVAL_CONFIG={' in _config_src else content
fc_start = _fc_source.find('const FESTIVAL_CONFIG={')
if fc_start == -1:
    fail(check, 'FESTIVAL_CONFIG no encontrado en src/config.js')
else:
    fc_end = _fc_source.find('};', fc_start) + 2
    fc_block = _fc_source[fc_start:fc_end]
    # Extract festival IDs
    fest_ids = re.findall(r"'([a-z0-9]+)':\s*\{", fc_block)
    fc_errors = 0
    # La entrada se lee ENTERA, hasta donde empieza el siguiente festival. Antes se
    # tomaban 400 caracteres fijos: un comentario dentro de la entrada empujaba los
    # campos fuera de la ventana y el guardián los reportaba como faltantes aunque
    # estuvieran ahí (pasó al declarar `priority` en finca2026, 8 ago 2026).
    _starts = {fid: fc_block.find(f"'{fid}':") for fid in fest_ids}
    _orden = sorted(_starts.values())
    for fest_id in fest_ids:
        entry_start = _starts[fest_id]
        _sig = next((x for x in _orden if x > entry_start), len(fc_block))
        entry       = fc_block[entry_start:_sig]
        missing = [k for k in REQUIRED_BOOTSTRAP_FIELDS
                   if k+':' not in entry and k+' :' not in entry]
        if missing:
            fail(check, f"FESTIVAL_CONFIG['{fest_id}']: faltan campos {missing}")
            fc_errors += 1
    if fc_errors == 0:
        ok(check, f'todos los {len(fest_ids)} festivales tienen bootstrap completo')

# ── CHECK 6: Critical HTML divs ───────────────────────────────────────────────
# Si alguno de estos divs desaparece (por un str_replace mal ejecutado),
# la app rompe silenciosamente en iOS Safari.
check = 'html-divs'
div_errors = 0
for div in CRITICAL_DIVS:
    if div not in content and div not in _view_all:
        fail(check, f'div faltante: {div}')
        div_errors += 1
if div_errors == 0:
    ok(check, f'todos los {len(CRITICAL_DIVS)} divs críticos presentes')

# ── CHECK 7: DOCTYPE position ─────────────────────────────────────────────────
# El archivo debe empezar con <!DOCTYPE. Si hay texto antes, el browser
# lo renderiza como contenido visible — empujó el topbar 115px en producción.
check = 'doctype'
if not content.startswith('<!DOCTYPE'):
    first = repr(content[:80])
    fail(check, f'index.html no empieza con <!DOCTYPE — primeros chars: {first}')
else:
    ok(check, 'archivo empieza correctamente con <!DOCTYPE html>')

# ── CHECK 8: Dead code ────────────────────────────────────────────────────────
# _CALC_WORKER_SRC fue reemplazado en Sprint 3.
# wl-add-sheet y openWLAdd fueron reemplazados por showActionToast.
check = 'dead-code'
dead_items = []
if '_CALC_WORKER_SRC' in content:
    dead_items.append('_CALC_WORKER_SRC (Sprint 3: reemplazado por _mkCalcWorker dinámico)')
if 'id="wl-add-sheet"' in content:
    dead_items.append('id="wl-add-sheet" (reemplazado por showActionToast)')
if 'function openWLAdd' in content:
    dead_items.append('function openWLAdd() (reemplazada por showActionToast)')
if dead_items:
    for item in dead_items:
        warn(check, f'código muerto detectado: {item}')
else:
    ok(check, 'sin código muerto conocido')

# ── CHECK 9b: apostrophe-safe onclicks ───────────────────────────────────────
# Detecta onclick inline que interpolan títulos escapados con &#39; — patrón roto.
# El escape correcto para onclick es \\' (backslash-quote) o mejor aún dataset.title.
check = 'apostrophe-onclick'
import re as _re
bad_onclick = _re.findall(r"onclick=\"[^\"]*&#39;[^\"]*\"", content)
if bad_onclick:
    for match in bad_onclick[:5]:
        warn(check, f"onclick con &#39; (rompe con apóstrofes): {match[:80]}")
else:
    ok(check, 'sin onclick con &#39; inseguro')

# ── CHECK: static-html-template ──────────────────────────────────────────────
# Detecta ${t('key')} o ${expr} en HTML estático (antes del primer <script>).
# En HTML estático no hay template literal — el browser lo renderiza como texto literal.
# Fix: usar data-i18n="key" con textContent fallback, o span con data-i18n.
check = 'static-html-template'
try:
    html_only = content[:content.find('<script>')]
    bad_tmpl = re.findall(r'\$\{[^}]{1,60}\}', html_only)
    if bad_tmpl:
        for b in bad_tmpl[:10]:
            fail(check, f'template literal en HTML estático (se renderiza como texto): {b}')
    else:
        ok(check, 'sin template literals en HTML estático')
except Exception as e:
    warn(check, f'no se pudo verificar: {e}')

# ── CHECK: bare-t-in-template ─────────────────────────────────────────────────
# Detecta t('key') como texto HTML literal dentro de template literals JS.
# Patrón específico: >t('key')< o >t('key'). — texto visible en el DOM.
# Causa: falta el ${} wrapper → renderiza como string literal "t('key')".
# Fix: >${t('key')}< siempre.
check = 'bare-t-in-template'
try:
    import re as _re_bare
    script_part = content[content.find('<script>'):content.rfind('</script>')]
    # Solo el patrón peligroso: t() como contenido de etiqueta HTML, no como expresión JS
    bad_bare = _re_bare.findall(r'>t\([\'"][a-z_]+[\'"]\)[.<]', script_part)
    if bad_bare:
        for b in bad_bare[:5]:
            fail(check, f't() sin ${{}} como texto HTML en template literal: {b}')
    else:
        ok(check, 'sin t() literal como texto HTML en template literals')
except Exception as e:
    warn(check, f'no se pudo verificar: {e}')


# Verifica que todas las keys usadas en t('key') existan en AMBOS diccionarios ES y EN.
check = 'i18n-complete'
try:
    # p8 Step 4: el _I18N se movió a src/i18n/i18n.js (export const). Se lee de ahí
    # (el find 'const _I18N = {' matchea dentro de 'export const _I18N = {').
    _i18n_path = 'src/i18n/i18n.js'
    _i18n_src = open(_i18n_path, encoding='utf-8').read() if os.path.exists(_i18n_path) else ''
    # Extract _I18N block desde i18n.js
    i18n_start = _i18n_src.find('const _I18N = {')
    depth = 0
    end = i18n_start
    for i, ch in enumerate(_i18n_src[i18n_start:]):
        if ch == '{': depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                end = i18n_start + i + 1
                break
    i18n_block = _i18n_src[i18n_start:end]

    def _parse_i18n(block):
        import re as _re
        return set(_re.findall(r'"([^"]+)":', block))

    def _extract_lang_block(block, lang):
        # Brace-counting to extract the full lang block robustly
        start = re.search(rf'{lang}\s*:\s*{{', block)
        if not start: return ''
        pos = start.end() - 1  # position of opening {
        depth = 0
        for i, ch in enumerate(block[pos:], pos):
            if ch == '{': depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    return block[pos+1:i]
        return ''
    es_keys = _parse_i18n(_extract_lang_block(i18n_block, 'es'))
    en_keys = _parse_i18n(_extract_lang_block(i18n_block, 'en'))

    # All t('key') calls. OJO — ESTE CHECK ESTUVO CIEGO (25 ago 2026): miraba
    # solo el <script> de index.html y el propio i18n.js, pero la Fase 8 se llevó
    # TODAS las llamadas a t() a src/**. Verificaba 4 claves de cientos, y dejó
    # pasar a producción un diálogo entero con las claves ES/EN ausentes: t() cae
    # al nombre de la clave y el botón habría dicho «plan_verla_otra_vez».
    # Su hermano [i18n-parity] tampoco lo cazó: compara ES contra EN, y las
    # claves faltaban en AMBOS, así que la paridad se cumplía. Ahora barre src/.
    _fuentes = [content[content.find('<script>'):content.rfind('</script>')], _i18n_src]
    for _r, _d, _fs in os.walk('src'):
        for _f in _fs:
            if _f.endswith('.js'):
                _fuentes.append(open(os.path.join(_r, _f), encoding='utf-8').read())
    # t('clave') y t('clave', {…}) — la forma con params también cuenta
    all_t_calls = set(re.findall(r"\bt\(\s*'([a-z][a-z0-9_]+)'\s*[,)]", '\n'.join(_fuentes)))
    # Filter out non-i18n false positives (CSS selectors, HTML tags, etc.)
    NON_KEYS = {'div','span','button','img','input','p','a','svg','ul','li','err','ok'}
    real_keys = {k for k in all_t_calls if k not in NON_KEYS and len(k) > 3 and '_' in k}

    missing_es = sorted(real_keys - es_keys)
    missing_en = sorted(real_keys - en_keys)
    es_not_en = sorted(es_keys - en_keys)

    if missing_es:
        for k in missing_es:
            fail(check, f"t('{k}') usado en código pero falta en diccionario ES")
    if missing_en:
        for k in missing_en:
            fail(check, f"t('{k}') usado en código pero falta en diccionario EN")
    if es_not_en:
        for k in es_not_en:
            warn(check, f"key '{k}' en ES pero no en EN")
    if not missing_es and not missing_en:
        ok(check, f'todos los t() calls tienen key en ES y EN ({len(real_keys)} keys verificadas)')
except Exception as e:
    warn(check, f'no se pudo verificar i18n: {e}')

# ── CHECK: i18n-parity ────────────────────────────────────────────────────────
# Paridad ES/EN en el runtime (src/i18n/i18n.js, fuente de verdad — NO los JSON).
# Falla si una key existe en un idioma y no en el otro. Sin esto el desync crece
# en silencio (el fallback de t() a ES enmascara keys EN faltantes).
check = 'i18n-parity'
try:
    _src = open('src/i18n/i18n.js', encoding='utf-8').read()
    _b0 = _src.find('const _I18N = {')
    _depth = 0; _end = _b0
    for _i, _ch in enumerate(_src[_b0:]):
        if _ch == '{': _depth += 1
        elif _ch == '}':
            _depth -= 1
            if _depth == 0: _end = _b0 + _i + 1; break
    _blk = _src[_b0:_end]
    def _lang_block(block, lang):
        m = re.search(rf'{lang}\s*:\s*{{', block)
        if not m: return ''
        pos = m.end() - 1; d = 0
        for i, ch in enumerate(block[pos:], pos):
            if ch == '{': d += 1
            elif ch == '}':
                d -= 1
                if d == 0: return block[pos+1:i]
        return ''
    _es = set(re.findall(r'"([^"]+)":', _lang_block(_blk, 'es')))
    _en = set(re.findall(r'"([^"]+)":', _lang_block(_blk, 'en')))
    _es_only = sorted(_es - _en); _en_only = sorted(_en - _es)
    for _k in _es_only:
        fail(check, f"key '{_k}' en ES pero falta en EN (src/i18n/i18n.js)")
    for _k in _en_only:
        fail(check, f"key '{_k}' en EN pero falta en ES (src/i18n/i18n.js)")
    if not _es_only and not _en_only:
        ok(check, f'paridad ES/EN OK — {len(_es)} keys en ambos (src/i18n/i18n.js)')
except Exception as e:
    warn(check, f'no se pudo verificar paridad i18n: {e}')

# ── CHECK: i18n-hardcoded ─────────────────────────────────────────────────────
# Detecta strings de UI conocidos hardcodeados en JS sin pasar por t().
# p8 Step 4: _I18N y t() se movieron a src/i18n/i18n.js. Se escanea SOLO el código
# de app (main.js) — NO el HTML estático de index.html, que usa data-i18n con texto
# fallback legítimo (ej. <button data-i18n="av_confirmar">Confirmar</button>), ni
# los diccionarios (ya fuera de main.js). _main_src se leyó al inicio.
# Cada string encontrado en auditoría Chrome debe añadirse a la lista.
check = 'i18n-hardcoded'
try:
    # p8 Wave 8: la UI renderizada migró a src/view + src/controller (main.js conserva
    # wiring/constantes). Se escanean los 3 — NO src/i18n/i18n.js (fuente de verdad) ni
    # el HTML estático de index.html (data-i18n con fallback legítimo).
    code_only = (_main_src if os.path.exists(_MAIN_JS) else '') + '\n' + _view_all + '\n' + _controller_all

    # Strings de UI que deben ir siempre por t() — nunca hardcodeados
    # Fuente: auditorías Chrome EN/ES. Añadir aquí cada nuevo hallazgo.
    UI_STRINGS_MUST_USE_T = [
        # MY PLAN — durante festival
        'En curso', 'AHORA', 'Termina en', '¿Retraso?', 'Cabe en tu hueco',
        # Checkin / unconfirmed
        'sin confirmar', 'anteriores sin confirmar', 'anterior sin confirmar',
        # Botones y CTAs
        'Verificando', 'Confirmar',
        # Subtítulos auth
        'Ingresa tu email y te enviamos',
        # Labels generales
        'sinopsis', 'Luego',
    ]

    # Eliminar comentarios de línea antes de buscar
    import re as _re2
    code_no_comments = _re2.sub(r'//[^\n]*', '', code_only)

    hardcoded_found = []
    for s in UI_STRINGS_MUST_USE_T:
        # Buscar como string literal: 'texto' o "texto" o dentro de template >texto<
        in_single = f"'{s}'" in code_no_comments
        in_double = f'"{s}"' in code_no_comments
        in_template = f'>{s}<' in code_no_comments or f'>{s} ' in code_no_comments
        if in_single or in_double or in_template:
            hardcoded_found.append(s)

    for s in hardcoded_found:
        fail(check, f"'{s}' hardcodeado en JS — debe usar t()")

    # ── Reverse-dictionary check (primario): un VALOR ES del diccionario que
    # aparece como literal hardcodeado en view/controller = leak (alguien escribió
    # el texto en vez de llamar t()). Captura español CON y SIN acentos — el
    # diccionario es la verdad de terreno. Solo multi-palabra (≥1 espacio, ≥6 chars)
    # para evitar colisiones con identificadores de modo / keys de 1 palabra.
    # Excluye object-keys ('x':) y fallbacks legítimos (t(...)||'x').
    _es_vals = {}
    try:
        _b = _i18n_src.find('const _I18N = {'); _d = 0; _e = _b
        for _i, _c in enumerate(_i18n_src[_b:]):
            if _c == '{': _d += 1
            elif _c == '}':
                _d -= 1
                if _d == 0: _e = _b + _i + 1; break
        _blk = _i18n_src[_b:_e]
        _ms = re.search(r'es\s*:\s*{', _blk); _p = _ms.end() - 1; _d2 = 0; _esb = ''
        for _i, _c in enumerate(_blk[_p:], _p):
            if _c == '{': _d2 += 1
            elif _c == '}':
                _d2 -= 1
                if _d2 == 0: _esb = _blk[_p+1:_i]; break
        for _k, _v in re.findall(r'"([^"]+)"\s*:\s*"((?:[^"\\]|\\.)*)"', _esb):
            _es_vals[_v.replace('\\"', '"')] = _k
    except Exception:
        pass

    reverse_leaks = []
    for _val, _key in _es_vals.items():
        if ' ' not in _val or len(_val) < 6:
            continue
        for _pat in (f'>{_val}<', f'>{_val} ', f"'{_val}'", f'"{_val}"', f'`{_val}`'):
            _idx = code_no_comments.find(_pat)
            if _idx < 0:
                continue
            _before = code_no_comments[max(0, _idx - 4):_idx]
            _after = code_no_comments[_idx + len(_pat) - 1: _idx + len(_pat) + 1]
            if _before.rstrip().endswith('||'):
                continue  # t(...)||'fallback' — t() sí se usa
            if _pat[0] in "'\"" and _after.startswith(':'):
                continue  # 'valor': — key de objeto, no UI
            reverse_leaks.append((_key, _val))
            break
    for _key, _val in reverse_leaks:
        fail(check, f"valor i18n '{_val[:50]}' hardcodeado en view/controller — usar t('{_key}')")

    if not hardcoded_found and not reverse_leaks:
        ok(check, f'{len(UI_STRINGS_MUST_USE_T)} whitelist + {len(_es_vals)} valores i18n verificados — sin hardcode')

    # ── Check dinámico: strings JS con español fuera de t() ──────────────────
    # Produce warnings (no falla el deploy) — puede tener falsos positivos
    # pero detecta nuevos strings hardcodeados antes de llegar a producción
    SAFE_LINE_MARKERS = [
        'includes(', 'PROGRAMA_CHIPS', 'FESTIVAL_DATES', 'DAY_SHORT',
        'DAYS_ES', 'DAYS_EN', 'var(--', 'replace(', 'toLowerCase(',
        'normTitle', '.json', 'regex', 'RegExp', 'https://',
        'console.', # mensajes a consola (developer-facing, no UI)
        'new Error(', 'errors:[', 'errors.push(', 'cert.violations', # errores internos
        'Adolfo', 'SÁB 16', 'MIÉ 15', # venue/date literals en FESTIVAL_DATES Leviza
        'canvas vacío', # error interno, no UI visible
        'PROYECCIÓN SORPRESA', 'Valle de Aburrá', 'Plaza Proclamación', # venue/nombres Leviza
        'Ciencia Ficción', 'Ciencia ficción', 'Película de TV', 'Animación', # géneros TMDB / PROGRAMA_CHIPS
        'Iberoamérica', 'Indígena', 'Muestra España', # chips de sección (data de festival)
        'Opción personalizada', # ya usa t() — falso positivo del dict
        'SÁB 18', # fecha FESTIVAL_DATES Leviza
    ]
    SPANISH_ACCENT = set('áéíóúñÁÉÍÓÚÑ')
    import re as _re3

    # Strings que son DATO de festival, no copy de UI: nombres de sección (regla
    # «secciones tal cual»: verbatim, jamás traducidos), sedes y ciudades. Se
    # derivan de festivals/*.json en vez de mantenerse a mano — SAFE_LINE_MARKERS
    # arriba es el fósil de esa época y acumula strings de festivales archivados.
    # Sin esto, cada festival nuevo consumía cupos de aviso con falsos positivos.
    _dataStr = set()
    try:
        import glob as _g3, json as _j3
        for _fp3 in _g3.glob('festivals/*.json'):
            try:
                _d3 = _j3.load(open(_fp3, encoding='utf-8'))
            except Exception:
                continue
            def _eat(v):
                if isinstance(v, str) and v.strip():
                    _dataStr.add(v.strip())
                    # los emisores prefijan emoji: «🌱 Pequeñas Perspectivas»
                    _dataStr.add(_re3.sub(r'^[^\w¡¿]+', '', v).strip())
            for _it3 in (_d3.get('films') or []) + (_d3.get('screenings') or []):
                if not isinstance(_it3, dict):
                    continue
                for _k3 in ('section', 'seccion', 'venue', 'sala', 'city', 'ciudad'):
                    _eat(_it3.get(_k3))
            for _k3 in ('sections', 'venues', 'cities'):
                _v3 = _d3.get(_k3)
                if isinstance(_v3, list):
                    for _e3 in _v3:
                        _eat(_e3 if isinstance(_e3, str) else (_e3 or {}).get('name'))
    except Exception:
        pass

    # src/config.js es el módulo de DECLARACIONES (FESTIVAL_CONFIG, FESTIVAL_DATES,
    # palmarés): todo lo que hay ahí es dato de festival —nombres, fechas, premios—
    # y nada de eso pasa por t() por diseño. Aportaba 93 de 103 avisos: con el tope
    # de 8 que tenía este check, esos falsos positivos SEPULTABAN los hallazgos
    # reales de view/controller/domain. Se excluye por archivo, no por strings a
    # mano (que es lo que hacía SAFE_LINE_MARKERS y no escalaba con cada festival).
    _cfgSrc = ''
    try:
        _cfgSrc = open('src/config.js', encoding='utf-8').read()
    except Exception:
        pass
    # Con y sin comentario final: el código que se revisa ya viene sin comentarios.
    _cfgLines = {x for l in _cfgSrc.split('\n')
                 for x in (l.strip(), _re3.sub(r'\s*//.*$', '', l).strip()) if x}

    # Extract only lines with Spanish chars from JS code
    dynamic_found = []
    _seen_dyn = set()
    for lnum, line in enumerate(code_no_comments.split('\n'), 1):
        if line.strip() in _cfgLines:
            continue
        if not any(c in line for c in SPANISH_ACCENT):
            continue
        if any(m in line for m in SAFE_LINE_MARKERS):
            continue
        stripped = line.strip()
        if stripped.startswith('//') or _re3.match(r'^\s*"[a-z_]+\s*:', stripped):
            continue
        # Look for single or double quoted strings with Spanish chars
        pat = "'([^'\\n]{4,60})'" + "|" + '"([^"\\n]{4,60})"'
        for m in _re3.finditer(pat, line):
            text = m.group(1) or m.group(2)
            if not any(c in text for c in SPANISH_ACCENT):
                continue
            if ' ' not in text:
                continue  # likely a key, not UI text
            if text in _es_vals:
                continue  # ya en diccionario — lo cubre el reverse-check (FAIL)
            if text in _dataStr or _re3.sub(r'^[^\w¡¿]+', '', text).strip() in _dataStr:
                continue  # nombre de sección/sede/ciudad: dato del festival, no copy
            # Detrás de una clave de DATO nunca hay copy de UI (el copy vive en
            # i18n.js). Palmarés, catálogos y config declaran datos con estas
            # claves: exentar por estructura, no por lista de strings a mano.
            _pre = line[max(0, m.start() - 60):m.start()]
            if _re3.search(r'(?:categoria|category|titulo|title|autoria|author|'
                           r'obra|premio|award|section|seccion|venue|sala|city|'
                           r'ciudad|name|nombre|director|fest|id|key|slug)'
                           r'["\']?\s*:\s*$', _pre):
                continue
            # Clave de un mapa («'obra de títeres':{…») o su headerLabel, que ya
            # viene en tablas separadas por idioma: tampoco es copy sin traducir.
            if _re3.match(r'\s*:', line[m.end():]) or _pre.endswith('headerLabel:'):
                continue
            # Skip if t() appears right before the quote
            pos = m.start()
            before = line[max(0, pos-3):pos]
            if before.endswith("t("):
                continue
            # el shim concatena main.js dos veces en `content`: deduplicar por
            # texto para no reportar el mismo hallazgo dos veces
            _entry = f'L{lnum}: "{text[:55]}"'
            if text not in _seen_dyn:
                _seen_dyn.add(text)
                dynamic_found.append(_entry)

    if dynamic_found:
        for item in dynamic_found[:12]:
            warn('i18n-dynamic', f'Posible string ES sin t(): {item}')
        if len(dynamic_found) > 12:
            # un tope que calla lo que recorta convierte el aviso #13 en invisible
            warn('i18n-dynamic', f'… y {len(dynamic_found) - 12} más no listados')

except Exception as e:
    warn(check, f'no se pudo verificar hardcoding: {e}')

# ── JS Syntax (Node.js) ───────────────────────────────────────────────────────
# ── CHECK: tasks-sync ─────────────────────────────────────────────────────────
# Detecta features con tasks.md donde cero tareas están completadas ([x]).
# Señal de desincronización: feature implementada sin documentar, o abandonada.
# Features con algún [x] + algunos [ ] = trabajo en progreso, no se advierte.
check = 'tasks-sync'
try:
    import glob as _glob
    stale = []
    for tf in sorted(_glob.glob('.specify/features/*/tasks.md')):
        with open(tf) as _f:
            _lines = _f.read().splitlines()
        done  = sum(1 for l in _lines if l.strip().startswith('- [x]') or l.strip().startswith('- [X]'))
        total = sum(1 for l in _lines if l.strip().startswith('- ['))
        if total > 0 and done == 0:
            feature = tf.split('/')[2]
            stale.append(f'{feature} (0/{total} completadas)')
    if stale:
        for s in stale:
            warn(check, f'tasks.md sin ninguna tarea completada — posible desincronización: {s}')
    else:
        ok(check, f'todos los tasks.md tienen al menos una tarea completada')
except Exception as e:
    warn(check, f'no se pudo verificar tasks: {e}')

check = 'js-syntax'
# ESTE CHEQUEO FUE UN SELLO VERDE INCONDICIONAL (auditoría de guardianes,
# 25 ago 2026). Dos fallas encadenadas:
#   1. `node --check archivo.js` trata el archivo como CommonJS. Ante un módulo
#      ESM se rinde y devuelve exit 0 SIEMPRE — incluso con `const a = ;` dentro.
#      Comprobado: `printf "import x from 'y';\nconst a = ;" > t.js` → exit 0.
#      Se arregla con `.mjs` (o --input-type=module), que sí parsea de verdad.
#   2. Miraba solo el <script> mayor de index.html. La Fase 8 se llevó el JS a
#      src/**: el territorio real quedó sin vigilar.
# Por qué importa: un error de sintaxis en CUALQUIER módulo mata la app entera
# al boot — es el «splash vacío sin errores» del grafo ESM (ver [boot-esm-torn]).
# Creíamos tener paracaídas y era una mochila vacía.
def _err_util(_stderr):
    # Node imprime el volcado y CIERRA con «Node.js v22.x» — tomar la última
    # línea daba un mensaje inútil («Node.js v22.18.0»). La que informa es la
    # del SyntaxError, con su número de línea.
    _ls = [l.strip() for l in _stderr.strip().split(chr(10)) if l.strip()]
    _e = next((l for l in _ls if 'Error' in l), '')
    _loc = next((l for l in _ls if ':' in l and l.split(':')[-1].strip().isdigit()), '')
    return ((_loc.split('/')[-1] + ' ') if _loc else '') + (_e or _ls[-1] if _ls else '?')

try:
    import subprocess, tempfile
    _fuentes = []
    for _r, _d, _fs in os.walk('src'):
        for _f in _fs:
            if _f.endswith('.js'):
                _fuentes.append(os.path.join(_r, _f))
    # OJO: `content` es una CONCATENACIÓN sintética (index.html + main.js
    # inyectado) que arma este script para otros chequeos. Parsearla como si
    # fuera un archivo no significa nada — hay que leer el index.html REAL.
    _idx_real = open(INDEX_HTML, encoding='utf-8').read()
    _scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', _idx_real, re.DOTALL)
    _inline = max(_scripts, key=len) if _scripts else ''
    _malos = []
    for _src in _fuentes:
        # .mjs: sin esto Node lo lee como CommonJS y aprueba cualquier cosa.
        with tempfile.NamedTemporaryFile(suffix='.mjs', mode='w', delete=False, encoding='utf-8') as _tf:
            _tf.write(open(_src, encoding='utf-8').read())
            _tp = _tf.name
        _r2 = subprocess.run(['node', '--check', _tp], capture_output=True)
        os.unlink(_tp)
        if _r2.returncode != 0:
            _malos.append(f'{_src}: ' + _err_util(_r2.stderr.decode()))
    # El inline de index.html es script CLÁSICO (no módulo): .js es lo correcto,
    # y ahí `node --check` sí detecta errores de verdad (probado).
    if _inline.strip():
        with tempfile.NamedTemporaryFile(suffix='.js', mode='w', delete=False, encoding='utf-8') as _tf:
            _tf.write(_inline); _tp = _tf.name
        _r2 = subprocess.run(['node', '--check', _tp], capture_output=True)
        os.unlink(_tp)
        if _r2.returncode != 0:
            _malos.append('index.html <script>: ' + _err_util(_r2.stderr.decode()))
    if _malos:
        fail(check, 'error de sintaxis JS (mata la app al boot): ' + ' · '.join(_malos[:3]))
    else:
        ok(check, f'sintaxis ESM válida en {len(_fuentes)} módulos de src/ + el inline de index.html')
except FileNotFoundError:
    warn(check, 'Node.js no disponible — skip sintaxis JS')


# ── CHECK 9c: i18n-interpolation ─────────────────────────────────────────────
# Keys cuyos valores contienen {placeholder} deben ser llamadas con t('key', {...}).
# Si se llaman como t('key') sin parámetros, el placeholder queda en el string final.
# Ejemplo del bug: warn_qa_tiempo = "~{n} min" pero t('warn_qa_tiempo') sin params.
check = 'i18n-interpolation'
try:
    import re as _re_interp
    # Extraer todas las keys con placeholders del diccionario ES (fuente de verdad)
    es_block = _extract_lang_block(i18n_block, 'es')
    keys_with_placeholders = {}
    for m in _re_interp.finditer(r'"([^"]+)"\s*:\s*"([^"]*\{[a-z]\w*\}[^"]*)"', es_block):
        key, val = m.group(1), m.group(2)
        placeholders = _re_interp.findall(r'\{([a-z]\w*)\}', val)
        if placeholders:
            keys_with_placeholders[key] = placeholders

    script_part = content[content.find('<script>'):content.rfind('</script>')]
    interp_errors = []
    for key, placeholders in keys_with_placeholders.items():
        # Buscar todas las llamadas a t('key') — con o sin parámetros
        all_calls = _re_interp.findall(rf"t\('{key}'([^)]*)\)", script_part)
        # `t('clave')` seguido de `.replace('{n}', …)` TAMBIEN sustituye — el
        # placeholder no queda literal, que es lo unico que este check protege.
        # Sin este matiz acusaba a ics_success, palm_viste y palm_resumen, que
        # sustituyen a mano y se ven bien en pantalla (auditoria 25 ago 2026).
        _con_replace = set(_re_interp.findall(rf"t\('{key}'\)\s*\.replace\(", script_part))
        _bare_sin_replace = len(_re_interp.findall(rf"t\('{key}'\)(?!\s*\.replace\()", script_part))
        bare_calls = [c for c in all_calls if c.strip() == ''][:_bare_sin_replace]
        if bare_calls:
            interp_errors.append(
                f"t('{key}') llamado sin params pero la key contiene {{{','.join(placeholders)}}} — "
                f"usar t('{key}', {{{', '.join(f'{p}: ...' for p in placeholders)}}})"
            )

    if interp_errors:
        for e in interp_errors:
            fail(check, e)
    else:
        ok(check, f'{len(keys_with_placeholders)} keys con placeholders — todas llamadas con params')
except Exception as e:
    warn(check, f'no se pudo verificar interpolación i18n: {e}')

# ── CHECK 10: js-open-pel coverage ───────────────────────────────────────────
# Todo elemento con data-title que sea una card tappable debe tener js-open-pel.
# Sin esa clase, el listener delegado no lo encuentra y el tap queda mudo.
# Clases de cards tappables conocidas: int-item, mplan-list-item, plist-item,
# saved-item, poster-card, plist-event, ctx-suggest-card, suggestion-item.
check = 'js-open-pel-coverage'
TAPPABLE_CARDS = [
    'int-item',
    'mplan-list-item',
    'plist-item',
    'plist-event',
    'ctx-suggest-card',
    'suggestion-item',
]
# Excluir variantes que deliberadamente no abren sheet (botones de acción, etc.)
CARD_EXCLUSIONS = [
    'plist-heart',   # corazón — stopPropagation intencional
    'ag-fi-btn',     # quitar de agenda
    'saved-check',   # marcar vista
    'int-prio-btn',  # estrella prioridad
    'mplan-tc',      # tiempo en mplan
    'mplan-nav',     # navegación días
]
import re as _re2
pel_errors = []
# Buscar divs/elementos de card sin js-open-pel que tienen data-title
lines_html = content.split('\n')
for i, line in enumerate(lines_html, 1):
    if 'data-title=' not in line:
        continue
    # Debe ser apertura de tag con una clase de card tappable
    if not any(f'"{cls}' in line or f'"{cls} ' in line or f' {cls}"' in line or f' {cls} ' in line
               for cls in TAPPABLE_CARDS):
        continue
    # Si ya tiene js-open-pel, OK
    if 'js-open-pel' in line:
        continue
    # Si es un botón o elemento de acción, ignorar
    if any(exc in line for exc in CARD_EXCLUSIONS):
        continue
    if '<button' in line or ('onclick=' in line and 'event.stopPropagation' in line):
        continue
    # Post-7c: si tiene data-action, el delegated listener resuelve el handler explícitamente
    if 'data-action=' in line:
        continue
    # Extraer clase para mejor reporte
    cls_match = _re2.search(r'class="([^"]{1,60})"', line)
    cls_str = cls_match.group(1)[:50] if cls_match else '?'
    pel_errors.append(f'L{i}: clase "{cls_str}" tiene data-title pero falta js-open-pel — tap mudo')

if pel_errors:
    for e in pel_errors:
        fail(check, e)
    fail(check, 'Fix: añadir js-open-pel a la clase del elemento, o envolver el poster en <div class="js-open-pel" data-title="...">')
else:
    ok(check, f'Todas las cards tappables tienen js-open-pel')

# ── CHECK 11: version.json format ────────────────────────────────────────────
# version.json debe tener claves 'android' e 'ios' con builds numéricas.
# Formato legacy {"build":"..."} ya no es válido — pipeline staged rollout lo requiere.
check = 'version-json'
try:
    import json as _json
    _vj = _json.load(open('version.json'))
    if 'android' not in _vj or 'ios' not in _vj:
        fail(check, "version.json debe tener claves 'android' e 'ios' (formato legacy {\"build\":...} ya no válido)")
    elif not _vj['android'] or not _vj['ios']:
        fail(check, "version.json: 'android' e 'ios' no pueden estar vacíos")
    elif not _vj['android'].isdigit() or not _vj['ios'].isdigit():
        fail(check, "version.json: los builds deben ser strings numéricas (ej. '202605141911')")
    elif int(_vj['ios']) > int(_vj['android']):
        fail(check, f"version.json: ios ({_vj['ios']}) no puede ser mayor que android ({_vj['android']})")
    else:
        ok(check, f"version.json válido — android:{_vj['android']} ios:{_vj['ios']}")
except FileNotFoundError:
    fail(check, 'version.json no encontrado')
except Exception as _e:
    fail(check, f'version.json inválido: {_e}')

# ── onclick syntax ─────────────────────────────────────────────────────────────
# Extrae todos los onclick="..." estáticos (sin template vars ${...}) y valida
# que sean JS sintácticamente válido. Detecta bugs como } sobrante o typos.
check = 'onclick-syntax'
try:
    import re as _re, tempfile as _tf, os as _os
    _html = content  # p8: content ya incluye main.js inyectado
    _all_oc = _re.findall(r'onclick="([^"]+)"', _html)
    _static = [(i, oc) for i, oc in enumerate(_all_oc) if '${' not in oc]
    _oc_errors = []
    for _i, _oc in _static:
        _code = f'(function(){{{_oc}}})'
        with _tf.NamedTemporaryFile(suffix='.js', mode='w', delete=False) as _f:
            _f.write(_code)
            _tmpname = _f.name
        _r = subprocess.run(['node', '--check', _tmpname], capture_output=True, text=True)
        _os.unlink(_tmpname)
        if _r.returncode != 0:
            _oc_errors.append(f'onclick #{_i}: {_oc[:60]}')
    if _oc_errors:
        for _e in _oc_errors:
            fail(check, _e)
    else:
        ok(check, f'{len(_static)} onclick handlers estáticos con sintaxis válida')
except Exception as _e:
    warn(check, f'no se pudo verificar onclicks: {_e}')

# ── Storage encapsulation ────────────────────────────────────────────────────
# Toda lectura/escritura a localStorage debe pasar por el namespace `storage`.
# p8 Step 3: el adapter `storage` se movió a src/storage/storage.js (importado por
# main.js). Los markers STORAGE ADAPTER START/END viven AHÍ — salieron de `content`
# (index.html + main.js inyectado). Este check (actualizado) verifica:
#   1. Los markers STORAGE ADAPTER existen en src/storage/storage.js.
#   2. En `content` (main.js + index.html) NO hay localStorage.* salvo excepciones
#      documentadas (el adapter ya no vive ahí: cualquier localStorage en content
#      debe ser una excepción explícita).
# Excepciones (Fase 5 spec.md):
#   - 'otrofestiv_hint_cambiar', 'otrofestiv_display_name'  → onboarding/Supabase
#   - _BUILD_KEY    → SW staged rollout (clave 'orf_build')
#   - cacheKey      → caches dinámicos (poster TMDB)
#   - 'otrofestiv_lang_v2' → detección de idioma pre-paint (index.html, pre-módulo; storage no existe)
check = 'storage-encapsulation'
try:
    import re as _re
    # 1. adapter markers en storage.js
    _storage_path = 'src/storage/storage.js'
    _storage_src = open(_storage_path, encoding='utf-8').read() if os.path.exists(_storage_path) else ''
    if '// ── STORAGE ADAPTER START' not in _storage_src or '// ── STORAGE ADAPTER END' not in _storage_src:
        fail(check, 'No se encontraron marcadores STORAGE ADAPTER START/END en src/storage/storage.js')
    else:
        # 2. localStorage en content — todo debe ser excepción whitelisted
        _lines = content.split('\n')
        _ls_call = _re.compile(r'localStorage\.(getItem|setItem)\(([^,)]*)')
        _allowed_args = {
            "'otrofestiv_hint_cambiar'",
            "'otrofestiv_display_name'",
            '_BUILD_KEY',
            'cacheKey',
            "'otrofestiv_lang_v2'",
        }
        _violations = []
        for _i, _line in enumerate(_lines, 1):
            for _m in _ls_call.finditer(_line):
                _arg = _m.group(2).strip()
                if _arg in _allowed_args:
                    continue
                _violations.append(f'L{_i}: localStorage.{_m.group(1)}({_arg[:50]}) fuera del adapter (storage.js)')
        if _violations:
            for _v in _violations:
                fail(check, _v)
            fail(check, 'Fix: usar storage.getXxx()/setXxx() (src/storage/storage.js). Si es excepción legítima, añadir a whitelist en validate.py + spec.md.')
        else:
            ok(check, f'adapter en storage.js; cero localStorage en content fuera de las {len(_allowed_args)} excepciones whitelisted')
except Exception as _e:
    warn(check, f'no se pudo verificar storage encapsulation: {_e}')

# ── [state-mirror] ────────────────────────────────────────────────────────────
# p8 Step 2 (D-INFRA-4): el MIRROR fue eliminado. state (src/state/state.js) posee
# _data; main.js instala un STATE BRIDGE (Object.defineProperty sobre globalThis)
# que rutea cada bare-global del roster a state.get/set. Con el bridge, TODO
# `watchlist = x` o `watchlist.has()` atraviesa state automáticamente — el
# invariante "writes via state" es estructural. Este check (repurposed) verifica:
#   1. El STATE BRIDGE expone exactamente los 20 keys del roster.
#   2. NINGÚN roster key se redeclara (let/const/var) en main.js fuera del worker
#      (una redeclaración shadowearía el bridge → el write NO llegaría a state).
#   3. state.js no contiene mirror (_MIRROR_TARGETS/_MIRROR_READERS).
check = 'state-mirror'
try:
    import re as _re
    # El roster se LEE de state.js, no se copia. Tenía una copia hardcodeada acá y
    # derivó en cuanto el roster creció (FESTIVAL_POSTPONED, 10 ago 2026): el
    # guardián acusaba de «key NO-roster» a una key que SÍ estaba en el roster.
    # Un guardián con su propia copia de la verdad no vigila: compite.
    _st = open('src/state/state.js', encoding='utf-8').read()
    _blk = _st[_st.index('const _ROSTER'):]
    _blk = _blk[:_blk.index(']')]
    _roster = _re.findall(r"'([^']+)'", _blk)
    if len(_roster) < 15:
        raise ValueError('no pude leer _ROSTER de state.js (leí %d keys)' % len(_roster))
    _lines = content.split('\n')
    _problems = []

    # ── 1. STATE BRIDGE markers + _BRIDGE_KEYS expone los 19 ──
    # p8 Step 8a: el STATE BRIDGE se reubicó a src/state/state-bridge.js (Wave 8:
    # relocate). Los markers + _BRIDGE_KEYS viven allá; este check los escanea ahí.
    _bridge_path = 'src/state/state-bridge.js'
    _bridge_lines = (
        open(_bridge_path, encoding='utf-8').read().split('\n')
        if os.path.exists(_bridge_path) else []
    )
    if not _bridge_lines:
        _problems.append(f'{_bridge_path} no encontrado (STATE BRIDGE)')
    _bs = _be = None
    for _i, _line in enumerate(_bridge_lines, 1):
        if '// ── STATE BRIDGE START' in _line: _bs = _i
        elif '// ── STATE BRIDGE END' in _line: _be = _i
    if _bs is None or _be is None:
        _problems.append(f'No se encontraron marcadores STATE BRIDGE START/END en {_bridge_path}')
    else:
        _bridge_block = '\n'.join(_bridge_lines[_bs - 1:_be])
        _bk_keys = set(_re.findall(r"'([A-Za-z_][A-Za-z0-9_]*)'", _bridge_block))
        for _k in _roster:
            if _k not in _bk_keys:
                _problems.append(f'STATE BRIDGE no expone roster key: {_k}')
        for _k in _bk_keys:
            if _k not in _roster:
                _problems.append(f'STATE BRIDGE expone key NO-roster: {_k}')

    # ── 2. anti-shadowing: ninguna redeclaración let/const/var de roster ──
    # Whitelist: template literals del worker (_workerGlobals/_handler) tienen
    # copias `let FILMS=[], ...` — contexto JS separado, sin acceso al bridge.
    _worker_ranges = []
    _i = 0
    while _i < len(_lines):
        if _re.search(r'const\s+(_workerGlobals|_handler)\s*=\s*`', _lines[_i]):
            _start = _i + 1
            _j = _i + 1
            while _j < len(_lines):
                if _re.match(r'^\s*`\s*;', _lines[_j]):
                    _worker_ranges.append((_start, _j + 1)); _i = _j; break
                _j += 1
        _i += 1

    def _in_worker(_ln):
        return any(_a <= _ln <= _b for (_a, _b) in _worker_ranges)

    for _name in _roster:
        # let/const/var <name>  |  let a=.., <name>  (multi-decl, name no primero)
        # La parte de «declaracion multiple» (let a=1, b=2) NO puede cruzar
        # parentesis ni corchetes, y el nombre tiene que ir SEGUIDO de = ; o ,
        # para contar como declaracion. Sin eso, `const _visDays=new Set([
        # DAY_KEYS[vs],DAY_KEYS[ve]])` se leia como si declarara DAY_KEYS (la coma
        # del array hacia de separador) y `const totalDays=Math.max(1,DAY_KEYS.length)`
        # igual. Falsos positivos que aparecieron apenas el check empezo a ver todo
        # el codigo (auditoria de guardianes, 25 ago 2026).
        _re_decl = _re.compile(
            r'\b(?:let|const|var)\s+(?:[\w$]+\s*(?:=[^,;()\[\]{}]*?)?\s*,\s*)*' + _re.escape(_name) + r'\s*[=;,]'
        )
        for _i, _line in enumerate(_lines, 1):
            _st = _line.lstrip()
            if _st.startswith('//') or _st.startswith('*'):
                continue
            if _re_decl.search(_line) and not _in_worker(_i):
                _problems.append(f'L{_i}: redeclaración de roster `{_name}` (shadowea el bridge) → "{_line.strip()[:70]}"')

    # ── 3. state.js sin mirror ──
    _state_path = 'src/state/state.js'
    if os.path.exists(_state_path):
        _state_src = open(_state_path, encoding='utf-8').read()
        if _re.search(r'const\s+_MIRROR_(TARGETS|READERS)\b', _state_src):
            _problems.append('state.js todavía declara el mirror (const _MIRROR_TARGETS/_MIRROR_READERS) — D-INFRA-4 lo elimina')
    else:
        _problems.append('src/state/state.js no encontrado')

    if _problems:
        for _p in _problems[:20]:
            fail(check, _p)
        if len(_problems) > 20:
            fail(check, f'... y {len(_problems) - 20} problemas más')
        fail(check, 'Fix: roster vive en state (bridge). NO redeclarar con let/const/var en main.js. Worker boundary: verificar markers.')
    else:
        ok(check, f'STATE BRIDGE expone {len(_roster)} roster keys; cero shadowing fuera de {len(_worker_ranges)} worker templates; state.js sin mirror')
except Exception as _e:
    warn(check, f'no se pudo verificar state bridge: {_e}')

# ── [viewstate-shadow] ────────────────────────────────────────────────────────
# p8 Step 8b (Wave 8: relocate): los 29 lets NO-roster (view-state + festival-data
# + calc-cache + auth/splash/posters) se reubicaron a src/state/viewstate.js, que
# instala el `_lets` bridge (Object.defineProperty sobre globalThis) en import-phase.
# main.js + módulos los leen/escriben vía globalThis. Este check verifica:
#   1. viewstate.js expone exactamente estos 29 keys (markers VIEWSTATE BRIDGE).
#   2. NINGUNO se redeclara (let/const/var) en main.js (una redecl shadowearía el
#      bridge → el write de main.js NO llegaría a los demás módulos).
check = 'viewstate-shadow'
try:
    import re as _re
    _vs_keys = [
        'DAY_KEYS', 'cachedResult', 'activeDay', 'activeView', 'activeVenue',
        'activeSec', 'selectedIdx', 'activeMNav', 
        'programaViewMode', 'cartelaMode', 'miPlanViewMode',
        '_sbUser', '_sb', 'LB_SLUGS', 'POSTERS', 'CUSTOM_POSTERS',
        '_splashSelectedFestId', 'programaChip', '_programaChipMatchFn',
        '_dismissedNotices', '_currentChips', '_activeMiPlanFilm', '_expandedFilm',
        'activeMiPlanDay', 'miPlanViewStart', '_ctaRemovedVisible',
    ]
    _problems = []

    # ── 1. viewstate.js expone los 29 keys (entre markers) ──
    _vs_path = 'src/state/viewstate.js'
    _vs_lines = (
        open(_vs_path, encoding='utf-8').read().split('\n')
        if os.path.exists(_vs_path) else []
    )
    if not _vs_lines:
        _problems.append(f'{_vs_path} no encontrado (VIEWSTATE BRIDGE)')
    _vbs = _vbe = None
    for _i, _line in enumerate(_vs_lines, 1):
        if '// ── VIEWSTATE BRIDGE START' in _line: _vbs = _i
        elif '// ── VIEWSTATE BRIDGE END' in _line: _vbe = _i
    if _vbs is None or _vbe is None:
        _problems.append(f'No se encontraron marcadores VIEWSTATE BRIDGE START/END en {_vs_path}')
    else:
        _vblock = '\n'.join(_vs_lines[_vbs - 1:_vbe])
        # keys del _lets: aparecen como `<key>:` en el objeto + en defineProperty
        _exposed = set(_re.findall(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\[", _vblock, _re.M))
        for _k in _vs_keys:
            if _k not in _exposed:
                _problems.append(f'VIEWSTATE BRIDGE no expone key: {_k}')

    # ── 2. anti-shadowing: ninguna redeclaración let/const/var en main.js ──
    _main_lines = _main_src.split('\n')
    for _name in _vs_keys:
        _re_decl = _re.compile(
            r'\b(?:let|const|var)\s+(?:[\w$]+\s*(?:=[^,;()\[\]{}]*?)?\s*,\s*)*' + _re.escape(_name) + r'\s*[=;,]'
        )
        for _i, _line in enumerate(_main_lines, 1):
            _st = _line.lstrip()
            if _st.startswith('//') or _st.startswith('*'):
                continue
            if _re_decl.search(_line):
                _problems.append(f'main.js L{_i}: redeclaración de viewstate `{_name}` (shadowea el bridge) → "{_line.strip()[:70]}"')

    if _problems:
        for _p in _problems[:20]:
            fail(check, _p)
        if len(_problems) > 20:
            fail(check, f'... y {len(_problems) - 20} problemas más')
        fail(check, 'Fix: viewstate vive en state/viewstate.js (bridge). NO redeclarar con let/const/var en main.js.')
    else:
        ok(check, f'VIEWSTATE BRIDGE expone {len(_vs_keys)} keys; cero shadowing en main.js')
except Exception as _e:
    warn(check, f'no se pudo verificar viewstate bridge: {_e}')

# ── [validate-film-tests] ─────────────────────────────────────────────────────
# Gate de cobertura: si domain/film.js exporta validateFilm (validación de datos
# del JSON de festival), DEBE estar cubierta por ≥5 tests en tests/. Sin esto, no
# mergear — la validación es crítica y debe tener red de seguridad.
check = 'validate-film-tests'
try:
    import glob as _glob
    _film_path = 'src/domain/film.js'
    _film_src = open(_film_path, encoding='utf-8').read() if os.path.exists(_film_path) else ''
    if 'export function validateFilm' not in _film_src:
        ok(check, 'validateFilm no exportada — sin requisito de tests')
    else:
        _vf_test_src = ''
        for _tf in _glob.glob('tests/**/*.js', recursive=True):
            try:
                _s = open(_tf, encoding='utf-8').read()
            except Exception:
                continue
            if 'validateFilm' in _s:
                _vf_test_src += '\n' + _s
        _n_tests = _vf_test_src.count('test(')
        if 'validateFilm' not in _vf_test_src:
            fail(check, 'validateFilm está exportada pero NO tiene tests en tests/ — no mergear')
        elif _n_tests < 5:
            fail(check, f'validateFilm cubierta por solo {_n_tests} test() (mínimo 5 requerido) — no mergear')
        else:
            ok(check, f'validateFilm cubierta por {_n_tests} tests')
except Exception as _e:
    warn(check, f'no se pudo verificar tests de validateFilm: {_e}')

# ── [no-underscore-actions] ───────────────────────────────────────────────────
# Convención (Tier-1): el nombre público de toda acción es la KEY de data-action,
# y NUNCA empieza con `_` (el prefijo `_` = interno, no entry-point de HTML). La
# función detrás puede conservar `_` (es impl); el arrow del registry da el alias
# público limpio. Este check bloquea regresiones: cero `data-action="_..."` en src/.
check = 'no-underscore-actions'
try:
    import glob as _glob, re as _re2
    _ua_hits = []
    for _f in sorted(_glob.glob('src/**/*.js', recursive=True)):
        try:
            _lines = open(_f, encoding='utf-8').read().split('\n')
        except Exception:
            continue
        for _i, _ln in enumerate(_lines, 1):
            if _re2.search(r'data-action="_', _ln):
                _ua_hits.append(f'{_f}:{_i}')
    if _ua_hits:
        for _h in _ua_hits[:20]:
            fail(check, f'data-action con prefijo `_` (entry point público no debe tener `_`): {_h}')
        fail(check, 'Fix: quitar `_` de la key del data-action (la fn interna puede conservarlo).')
    else:
        ok(check, 'cero data-action="_..." en src/ — entry points públicos sin prefijo `_`')
except Exception as _e:
    warn(check, f'no se pudo verificar data-action: {_e}')

# ── [view-purity] ─────────────────────────────────────────────────────────────
# Verifica que las Views Tier 1 (Fase 6a) cumplan el contrato de función pura:
#   - Reciben state como primer parámetro
#   - Hacen destructure de state.snapshot() al inicio
#   - NO leen globals del roster directamente (deben estar en el destructure)
#   - NO tienen side effects: innerHTML=, outerHTML=, classList.X(), appendChild,
#     insertAdjacentHTML, setTimeout, requestAnimationFrame
# Nivel: WARNING (Fase 6a). Promote a FAIL en Fase 7 cuando Controllers migren.
check = 'view-purity'
try:
    import re as _re
    # p8 Step 6a/6c: PURE_FNS movidos a src/view/*.js (components, programa). Se
    # concatenan para que _find_fn_body los halle ahí (regex acepta `export`).
    _components_src = ''
    for _vp in ('components.js', 'programa.js', 'helpers.js', 'agenda.js'):
        _vpath = os.path.join('src', 'view', _vp)
        if os.path.exists(_vpath):
            _components_src += '\n' + open(_vpath, encoding='utf-8').read()
    # p8 Step 7d-1: renderAvDayHTML (pure builder que lee avAddOpen UI-state) vive
    # en controller/sheets-controller.js → escanear controller/* para hallarlo.
    _html = content + _components_src + _controller_all
    _lines = _html.split('\n')
    # PURE_FNS — funciones puras tracked por el check. Renamed de TIER1_FNS en
    # p6b porque ahora cubre múltiples tiers: Tier 1 originales (6a) + Group A
    # reclasificadas (6b) + Group B pure halves (6b, suffix HTML) + Group I
    # pure halves de Tier 3 (6c).
    #
    # NO incluidos (impure legítimos, documentado en spec 6c):
    # - renderAgenda, render (Group II Tier 3 — branchy multi-dispatcher,
    #   side effects branch-específicos)
    # - renderSbar (reclasificada Group II durante 6c — usa createElement +
    #   appendChild + handlers programáticos, no innerHTML para contenido)
    #
    # Caso especial: renderPeliculaViewHTML retorna TUPLA {html, hasEntries}
    # (no string puro). Es deviation E1a documentada en code comment de la
    # función. Sigue siendo pura — el check valida ausencia de side effects,
    # no la forma del return.
    PURE_FNS = [
        # Tier 1 originales (Fase 6a)
        'makeProgramPoster', 'makeEventPoster',
        '_renderSavedAgendaHTML',
        'renderContextualHeader', 'renderMiPlanCalendar',
        # Group A reclasificadas (Fase 6b — pure-ish, no side effects)
        'renderSavedAgendaHTML', 'renderFlowProgress',
        'renderPrioStrip', 'renderFilmAlternatives',
        # Group B pure halves (Fase 6b — split de Tier 2 mixed)
        'renderRatingStarsHTML', 'renderNoticesBannerHTML',
        'renderProgramaChipsHTML', '_renderSplashRailHTML',
        '_renderFestivalSelectorHTML', 'renderAvDayHTML',
        'renderFilmListHTML',
        # Group I pure halves (Fase 6c — split de Tier 3 orchestrators)
        'renderAvBlocksHTML', 'renderProgramaListHTML',
        '_renderExploreListaHTML', 'renderPeliculaViewHTML',
    ]
    ROSTER = ['_activeFestId', 'FILMS', 'FESTIVAL_DATES', 'FESTIVAL_END',
              'FESTIVAL_STORAGE_KEY', 'PRIO_LIMIT', 'TZ_OFFSET', 'FESTIVAL_TRANSPORT',
              'watchlist', 'watched', 'prioritized', 'filmRatings', 'filmDelays',
              'filmDelaysHistory', 'savedAgenda', 'availability', 'lastRemovedSlots',
              '_lang', '_simTime']

    def _find_fn_body(name):
        """Returns (start_line_idx, end_line_idx, body_lines) o None."""
        for i, line in enumerate(_lines):
            if _re.match(r'^\s*(?:export\s+)?(?:async\s+)?function\s+' + _re.escape(name) + r'\s*\(', line):
                # Walk braces from the first { after the signature
                depth = 0
                started = False
                for j in range(i, len(_lines)):
                    for ch in _lines[j]:
                        if ch == '{':
                            depth += 1
                            started = True
                        elif ch == '}':
                            depth -= 1
                            if started and depth == 0:
                                return (i, j, _lines[i:j+1])
        return None

    def _strip_strings_and_comments(line):
        """Remove single/double/backtick strings, // comments, /* */ from a line."""
        out = []
        i = 0
        in_str = None
        while i < len(line):
            ch = line[i]
            if in_str:
                if ch == '\\' and i+1 < len(line):
                    i += 2
                    continue
                if ch == in_str:
                    in_str = None
                i += 1
                continue
            if ch == '/' and i+1 < len(line) and line[i+1] == '/':
                break  # rest is comment
            if ch in ('"', "'", '`'):
                in_str = ch
                i += 1
                continue
            out.append(ch)
            i += 1
        return ''.join(out)

    _warnings_collected = []
    for _fn in PURE_FNS:
        _result = _find_fn_body(_fn)
        if not _result:
            # FAIL y no aviso: dos nombres de funciones retiradas en #659 vivieron
            # meses acá como «NOT FOUND» sin que el check mirara nada.
            fail(check, f'{_fn}: no existe en src/ — actualizá PURE_FNS')
            continue
        _start, _end, _body = _result

        # Stripped body sin strings/comments (para análisis sintáctico real)
        _stripped = '\n'.join(_strip_strings_and_comments(l) for l in _body)

        # 1. Buscar destructure de state.snapshot() en las primeras N líneas
        _destruct_m = _re.search(r'const\s*\{([^}]+)\}\s*=\s*state\.snapshot\(\)',
                                  '\n'.join(_body[:6]))
        _destructured_keys = set()
        if _destruct_m:
            _destructured_keys = {k.strip().split(':')[0].strip()
                                  for k in _destruct_m.group(1).split(',') if k.strip()}

        # 2. Para cada roster global referenciado en el body stripped:
        #    si NO está en destructure → warning
        for _g in ROSTER:
            # busca refs al global en el código real (no strings)
            if _re.search(r'(?<![.\w])' + _re.escape(_g) + r'\b', _stripped):
                if _g not in _destructured_keys:
                    _warnings_collected.append(
                        f'{_fn}: read directo de "{_g}" — usar state.snapshot() destructure')

        # 3. Side effects
        _se_patterns = [
            (r'\.innerHTML\s*=(?!=)', 'innerHTML='),
            (r'\.outerHTML\s*=(?!=)', 'outerHTML='),
            (r'\.classList\.(add|remove|toggle|replace)\(', 'classList mutation'),
            (r'\.appendChild\(', 'appendChild'),
            (r'insertAdjacentHTML\(', 'insertAdjacentHTML'),
            (r'\bsetTimeout\(', 'setTimeout'),
            (r'\brequestAnimationFrame\(', 'requestAnimationFrame'),
        ]
        for _pat, _kind in _se_patterns:
            if _re.search(_pat, _stripped):
                _warnings_collected.append(f'{_fn}: side-effect "{_kind}" — debe ser pura (return string, no DOM ops)')

    if _warnings_collected:
        for _w in _warnings_collected:
            warn(check, _w)
    else:
        ok(check, f'{len(PURE_FNS)} funciones puras: state param + destructure + cero side effects')
except Exception as _e:
    warn(check, f'no se pudo verificar view purity: {_e}')

# ── [controller-pattern] ──────────────────────────────────────────────────────
# Verifica que los 18 action handlers (Fase 7a) sigan el shape canónico:
#   - State reads (destructure de state.snapshot()) al top, NO después de mutations
#   - State mutations (state.set/update/batchUpdate) ANTES de la primera render call
#
# Whitelist: modal callbacks (closures dentro de showActionModal/etc.) NO se
# validan — son closures internas con su propia estructura. Solo el outer
# handler nombrado se evalúa.
#
# Nivel: WARNING. Promote a FAIL en 7d-2 (post-Tribeca) cuando el pipeline
# subscribe→render cubra TODOS los slices. En 7d (scope narrow D7=A) solo 7
# slices limpios shed sus renders; los handlers de slices diferidos (savedAgenda,
# availability, lastRemovedSlots) conservan render manual legítimamente.
check = 'controller-pattern'
try:
    import re as _re
    # p8 Wave 7: content (main.js) + controller/*.js (handlers migrados ahí).
    _html = content + _controller_all
    _lines = _html.split('\n')
    CONTROLLER_FNS = [
        # Pequeños (6)
        'removeBlock', 'clearDelay', 'setDelay', 'undoDelay',
        'savePVRating',
        # Medianos (8)
        'removeFromAgenda', 'confirmConflictReplace', 'toggleFullDay',
        'addBlock', 'markWatchedFromPlan', 'setLang', 'confirmAvBlock',
        'togglePriority',
        # Grandes (4)
        'toggleWatched', 'confirmReplace', 'addSuggestion', 'toggleWL',
    ]

    RENDER_CALLS = _re.compile(
        r'\b(render(Agenda|FilmListHTML|ContextualHeader|MiPlanCalendar|Sbar|'
        r'PeliculaView|ProgramaList|FlowProgress|PrioStrip|NoticesBanner|'
        r'ProgramaChips|AvBlocks|AvDay|FilmAlternatives|Unconfirmed|'
        r'SavedAgendaHTML|RatingStars)|_renderProgramaContent|'
        r'_reRenderIntereses|_rerenderFilmList|runCalc)\s*\('
    )
    STATE_MUTATIONS = _re.compile(r'\bstate\.(set|update|batchUpdate)\s*\(')

    def _find_fn_body_7a(name):
        # p8 Wave 7: acepta `export function` (handlers migrados a controller/*.js).
        pat = _re.compile(rf'^(?:export\s+)?(?:async\s+)?function\s+{_re.escape(name)}\s*\(')
        for _i, _line in enumerate(_lines):
            if pat.match(_line):
                depth = 0; started = False
                for _j in range(_i, len(_lines)):
                    for _ch in _lines[_j]:
                        if _ch == '{':
                            depth += 1; started = True
                        elif _ch == '}':
                            depth -= 1
                            if started and depth == 0:
                                return (_i+1, _j+1, _lines[_i:_j+1])
        return None

    _cp_warnings = []
    for _fn in CONTROLLER_FNS:
        _result = _find_fn_body_7a(_fn)
        if not _result:
            fail(check, f'{_fn}: no existe en src/ — actualizá CONTROLLER_FNS')
            continue
        _start, _end, _body = _result
        # Skip modal closures: find positions of showActionModal/showDestructiveModal/
        # showConflictModal/btn.onclick= en el body. El contenido dentro de su `() => {...}`
        # callback se whitelistea (no se valida).
        _body_text = '\n'.join(_body)
        # Sustituir contenido de modal callbacks por placeholders neutros
        # Pattern: `showActionModal(...)`, `showDestructiveModal(...)`, `showConflictModal(...)`
        # con `()=>{...}` adentro. Y `btn.onclick=()=>{...}`. Estos son closures internas.
        _stripped = _re.sub(
            r'(show(?:Action|Destructive|Conflict)Modal\s*\([^)]*?\(\s*\)\s*=>\s*\{[\s\S]*?\}\s*\)|'
            r'\.onclick\s*=\s*\(\s*\)\s*=>\s*\{[\s\S]*?\})',
            '/* MODAL_CALLBACK_WHITELIST */',
            _body_text
        )

        # Find first state mutation position
        _mut_match = STATE_MUTATIONS.search(_stripped)
        # Find first render call position
        _render_match = RENDER_CALLS.search(_stripped)

        # Check 1: state mutation AFTER first render call
        # Excepción: si hay `return;` ENTRE el render y la mutation, están en
        # branches distintos (early-return + fall-through) — mutuamente exclusivos
        if _mut_match and _render_match and _mut_match.start() > _render_match.start():
            _between = _stripped[_render_match.end():_mut_match.start()]
            _has_early_return = bool(_re.search(r'\breturn\s*;', _between))
            if not _has_early_return:
                _cp_warnings.append(f'{_fn}: state.set/update AFTER render call — debe ser mutate → render')

        # Check 2: roster read directo (NO via state.snapshot/get) DESPUÉS de primera mutation
        # Solo se valida si el handler hace mutations
        if _mut_match:
            _after_mut = _stripped[_mut_match.end():]
            _roster_after = ['savedAgenda', 'FILMS', 'watched', 'watchlist', 'prioritized',
                             'filmRatings', 'filmDelays', 'availability', '_activeFestId',
                             '_lang', 'PRIO_LIMIT']
            # Heurística simple: el handler tiene destructure al top si tiene
            # `const {...} = state.snapshot()` antes de la primera mutation
            _has_top_destructure = bool(_re.search(
                r'^\s*(?://[^\n]*\n\s*)*\s*const\s*\{[^}]+\}\s*=\s*state\.snapshot\(\)',
                _stripped[:_mut_match.start()]
            ))
            if not _has_top_destructure:
                # Si hay reads del roster, podría faltar destructure
                _reads_after = [g for g in _roster_after
                                if _re.search(r'(?<![.\w])' + _re.escape(g) + r'\b', _stripped)]
                if _reads_after:
                    # No fail — solo informativo en 7a (la mayoría son OK al usar el global mirror)
                    pass

    if _cp_warnings:
        for _w in _cp_warnings:
            warn(check, _w)
    else:
        ok(check, f'{len(CONTROLLER_FNS)} action handlers siguen el pattern canónico (mutate → render, modal callbacks whitelisted)')
except Exception as _e:
    warn(check, f'no se pudo verificar controller pattern: {_e}')

# ── [event-delegation] ────────────────────────────────────────────────────────
# Tracking de migración onclick inline → data-action delegated.
# Reporta:
#   - Cuántos onclick="..." quedan (baseline 142 antes de 7c-1)
#   - Typos: data-action="X" usado pero X no existe en ACTION_REGISTRY
#   - Dead entries: ACTION_REGISTRY entries sin call site (excepto composite
#     helpers, que son foundation up-front)
#
# Nivel: FAIL desde 7c-4 — migración completa (onclick=0). Cualquier onclick
# inline nuevo o typo de data-action rompe el build.
check = 'event-delegation'
try:
    import re as _re
    _html = content  # p8: content ya incluye main.js inyectado
    # Onclick remaining (excluyendo el ejemplo en mi comentario del CONTROLLER LAYER block)
    _onclick_count = len(_re.findall(r'\bonclick="', _html))
    # Parsear ACTION_REGISTRY entries
    _reg_start = _html.find('const ACTION_REGISTRY = {')
    _reg_end = _html.find('};', _reg_start) if _reg_start >= 0 else -1
    if _reg_start < 0 or _reg_end < 0:
        fail(check, 'ACTION_REGISTRY no encontrado en index.html')
    else:
        _reg_block = _html[_reg_start:_reg_end]
        # Match `keyname: ` (al inicio de línea, con indentación)
        _registry_keys = set(_re.findall(r'^\s+([_a-zA-Z][_a-zA-Z0-9]*)\s*:\s*\(', _reg_block, _re.M))
        # data-action usados en HTML. Valores dinámicos (template ternary
        # `${cond?'fnA':'fnB'}`) se resuelven extrayendo los literales quoted —
        # ambas ramas deben existir en el registry.
        _used_actions = set()
        for _a in _re.findall(r'data-action="([^"]+)"', _html):
            if '${' in _a:
                _used_actions.update(_re.findall(r"'([_a-zA-Z][_a-zA-Z0-9]*)'", _a))
            else:
                _used_actions.add(_a)
        # Typo detection
        _typos = _used_actions - _registry_keys
        # Dead entries (entries en registry sin uso en HTML)
        _dead = _registry_keys - _used_actions
        # Composite helpers se esperan dead en 7c-1 (foundation up-front)
        _composite_helpers = {
            'scrollToAgSec', 'clearExpandedFilm', 'setAvAddOpen',
            'closePelAndRemove', 'closePelAndRate', 'navTo',
            'closeAuthAndReset', 'dismissToastAction', 'toggleCtxOlder',
            'toggleWatchedAndClose', 'toggleWLAndClose',
        }
        _dead_non_composite = _dead - _composite_helpers

        if _typos:
            for _typo in sorted(_typos):
                fail(check, f'data-action="{_typo}" usado en HTML pero NO existe en ACTION_REGISTRY')
        elif _onclick_count > 0:
            fail(check, f'{_onclick_count} onclick inline restantes — event-delegation '
                        f'requiere onclick=0 (migración completa en 7c-4)')
        else:
            ok(check, f'onclick=0 (migración completa), '
                      f'{len(_used_actions)} data-actions usados, '
                      f'{len(_registry_keys)} entries en registry, '
                      f'{len(_dead_non_composite)} dead non-composite')
except Exception as _e:
    warn(check, f'no se pudo verificar event delegation: {_e}')

# ── CHECK: [dom-ready-guard] ──────────────────────────────────────────────────
# main.js se INYECTA como módulo (store-gate) → DOMContentLoaded/load ya
# dispararon cuando el módulo evalúa. Un addEventListener('DOMContentLoaded'|'load')
# DESNUDO registra para un evento pasado → nunca corre (fue el bug de idioma:
# UI estática en ES mientras el contenido salía en el idioma real). El patrón
# correcto es onDomReady/onWindowLoad (src/util/ready.js), que ejecutan ya si el
# DOM alcanzó el estado. Este check prohíbe el listener desnudo en src/.
check = 'dom-ready-guard'
try:
    import re as _re2
    _READY_RE = _re2.compile(r"addEventListener\(\s*['\"](?:DOMContentLoaded|load)['\"]")
    _offenders = []
    for _root, _dirs, _files in os.walk('src'):
        for _fn in _files:
            if not _fn.endswith('.js'): continue
            _fp = os.path.join(_root, _fn)
            if _fp.replace('\\', '/') == 'src/util/ready.js': continue  # la casa de los helpers
            # sin-inline.js escucha 'load' EN CAPTURA para las <img data-load> (no la
            # carga de la página): un evento de imagen, que ocurre siempre después (26 oct)
            if _fp.replace('\\', '/') == 'src/controller/sin-inline.js': continue
            _txt = open(_fp, encoding='utf-8').read()
            for _m in _READY_RE.finditer(_txt):
                _lstart = _txt.rfind('\n', 0, _m.start()) + 1
                _prefix = _txt[_lstart:_m.start()]
                if '//' in _prefix or '*' in _prefix: continue  # match dentro de comentario
                _ln = _txt[:_m.start()].count('\n') + 1
                _offenders.append(f'{_fp}:{_ln}')
    if _offenders:
        fail(check, 'addEventListener(DOMContentLoaded|load) desnudo — usar onDomReady/onWindowLoad (src/util/ready.js), el módulo se inyecta tarde: ' + ', '.join(_offenders))
    else:
        ok(check, 'sin listeners DOMContentLoaded/load desnudos en src/ (usan los guards de ready.js)')
except Exception as _e:
    warn(check, f'no se pudo verificar dom-ready-guard: {_e}')

# ── CHECK: [ciudad-separada] ──────────────────────────────────────────────────
# La CIUDAD vive DENTRO de la frase de sede (auditoría 18 ago 2026: con
# display:block partía la frase en tres renglones y dejaba el punto huérfano).
# Al volverse inline, el separador « · » se volvió obligatorio — y se le puso a
# dos de los tres emisores. El tercero (la lista del Programa) quedó pegando la
# ciudad al nombre de la sede: «Centro Colombo AmericanoMedellín», en TODOS los
# festivales multiciudad, hasta que Juan lo vio el 25 ago. Este check exige que
# todo <span class="plist-city"> venga precedido de un separador.
check = 'ciudad-separada'
try:
    import re as _re4
    _malos = []
    for _root, _dirs, _files in os.walk('src'):
        for _fn in _files:
            if not _fn.endswith('.js'): continue
            _fp = os.path.join(_root, _fn)
            _txt = open(_fp, encoding='utf-8').read()
            for _m in _re4.finditer(r'<span class="plist-city">', _txt):
                # los ~14 chars previos deben traer un separador (· o -) o un <br>
                _antes = _txt[max(0, _m.start() - 14):_m.start()]
                # datosFila([...]) (y sedeFila, que la envuelve) pone el « · » entre todos sus datos: la ciudad ya va separada
                if _re4.search(r'(datosFila|sedeFila)\(\[', _txt[_txt.rfind('\n', 0, _m.start()):_m.start()]): continue
                if ('\u00b7' not in _antes) and ('&middot;' not in _antes) and ('<br' not in _antes):
                    _ln = _txt[:_m.start()].count('\n') + 1
                    _malos.append(f'{_fp}:{_ln}')
    if _malos:
        fail(check, 'ciudad pegada a la sede — falta el separador « · » antes de <span class="plist-city">: ' + ', '.join(_malos))
    else:
        ok(check, 'la ciudad va separada de la sede en todos los emisores')
except Exception as _e:
    warn(check, f'no se pudo verificar ciudad-separada: {_e}')

# ── CHECK: [refresco-huella-cruda] ────────────────────────────────────────────
# La ingesta MUTA el JSON recién bajado (explodeScreenings devuelve los MISMOS
# objetos que data.films; la duración de programas, sealSharedSlots y NOTICES
# escriben sobre él). Si la huella del refresco en caliente se toma DESPUÉS de
# esas mutaciones, nunca vuelve a coincidir con la de un JSON fresco y el
# refresco cree ver un cambio en cada tick: los pósters titilan (Juan lo vio en
# su teléfono, 24 ago 2026). La huella y la copia cruda van ANTES de todo.
check = 'refresco-huella-cruda'
try:
    _ld = open('src/controller/loader.js', encoding='utf-8').read()
    _i = _ld.find('export function _ingerirDatosFestival')
    if _i < 0:
        fail(check, 'no existe _ingerirDatosFestival — el dueño único de la ingesta desapareció')
    else:
        _cuerpo = _ld[_i:_ld.find('\nexport ', _i + 10)]
        # SIN COMENTARIOS: el porqué de este check NOMBRA a explodeScreenings y a
        # sealSharedSlots, así que buscar sobre el texto crudo encontraba la
        # mención en la prosa y acusaba al código ya arreglado. Un guardián tiene
        # que mirar código, no su propia explicación.
        _codigo = '\n'.join(_l for _l in _cuerpo.split('\n') if not _l.lstrip().startswith('//'))
        _pos_hash = _codigo.find('_rawHash')
        _pos_mut  = min([p for p in (_codigo.find('explodeScreenings'), _codigo.find('sealSharedSlots')) if p > 0] or [-1])
        if _pos_hash < 0:
            fail(check, 'la ingesta ya no toma la huella cruda (_rawHash) — el refresco quedaría ciego')
        elif _pos_mut > 0 and _pos_hash > _pos_mut:
            fail(check, 'la huella (_rawHash) se toma DESPUÉS de mutar el JSON — el refresco verá un cambio en cada tick y los pósters van a titilar')
        elif 'cfg._rawFilms=data.films' in _codigo.replace(' ', ''):
            fail(check, '_rawFilms guarda la REFERENCIA al JSON que la ingesta muta — el lado viejo del diff se inventará cambios; debe ser copia')
        else:
            ok(check, 'la huella y la copia crudas se toman antes de que la ingesta mute el JSON')
except Exception as _e:
    warn(check, f'no se pudo verificar refresco-huella-cruda: {_e}')

# ── CHECK: [update-canales-sin-sw] ────────────────────────────────────────────
# Los 4 canales de version.json (cold start, visibilitychange, online, poll) NO
# dependen del service worker: son fetch + location.href. Vivieron años dentro
# de if('serviceWorker' in navigator) → el wrapper iOS (WKWebView sin
# WKAppBoundDomains, SIN esa API) quedaba sin NINGÚN mecanismo de actualización
# (24 ago 2026: el palmarés de FINCA no llegaba con la app en la mano). Este
# check prohíbe que los canales vuelvan a caer dentro de un guard de SW, y exige
# que existan. Cazado también por T102 (Playwright, borra la API de verdad).
check = 'update-canales-sin-sw'
try:
    import re as _re3
    _mainjs = open('src/main.js', encoding='utf-8').read()
    # Marcadores EJECUTABLES, no comentarios: '_checkVersionJson({offer:true})'
    # es la llamada del poll (canal #4) — 'updPoll' era mal marcador, vive
    # también en comentarios y sobrevivía a la muerte del canal.
    _CANALES = ['_checkVersionJson(', '_offerUpdate(', '_checkVersionJson({offer:true})']
    _faltan = [c for c in _CANALES if c not in _mainjs]
    _presos = []
    for _m in _re3.finditer(r"if\s*\(\s*(?:'serviceWorker'\s+in\s+navigator|_HAS_SW)\s*\)\s*\{", _mainjs):
        _d = 0; _i = _m.end() - 1
        while _i < len(_mainjs):
            if _mainjs[_i] == '{': _d += 1
            elif _mainjs[_i] == '}':
                _d -= 1
                if _d == 0: break
            _i += 1
        _bloque = _mainjs[_m.start():_i]
        for _c in _CANALES + ['setInterval(', "addEventListener('visibilitychange'", "addEventListener('online'"]:
            if _c in _bloque:
                _ln = _mainjs[:_m.start()].count('\n') + 1
                _presos.append(f'{_c} dentro del guard de SW (linea {_ln})')
    if _faltan:
        fail(check, 'canal(es) de version.json AUSENTES de src/main.js (iOS sin update): ' + ', '.join(_faltan))
    elif _presos:
        fail(check, 'canal(es) de version.json PRESOS del guard de SW — el wrapper iOS no tiene esa API y se queda sin updates: ' + '; '.join(_presos))
    else:
        ok(check, 'los 4 canales de version.json viven fuera del guard de SW (el wrapper iOS los corre)')
except Exception as _e:
    warn(check, f'no se pudo verificar update-canales-sin-sw: {_e}')

# ── CHECK: [synopsis-helper] ──────────────────────────────────────────────────
# REGLA: la sinopsis localizada se resuelve SOLO vía locSynopsis(f) (src/i18n/i18n.js).
# Prohibido rehacer a mano el ternario `_lang==='en'?...synopsis_en...` en view/
# controller — era una de las fuentes de inconsistencia de idioma (misma lógica
# copiada en 3 sitios que divergían). Flagea cualquier línea de src/ que combine
# `_lang` con `synopsis_en|synopsis_es`, salvo la casa del helper (i18n.js).
check = 'synopsis-helper'
try:
    import re as _re3
    _SYN_RE = _re3.compile(r"(?:synopsis|description)_(?:en|es)")
    _offenders = []
    for _root, _dirs, _files in os.walk('src'):
        for _fn in _files:
            if not _fn.endswith('.js'): continue
            _fp = os.path.join(_root, _fn).replace('\\', '/')
            if _fp == 'src/i18n/i18n.js': continue  # la casa de locSynopsis
            for _i, _line in enumerate(open(_fp, encoding='utf-8'), 1):
                if _SYN_RE.search(_line) and '_lang' in _line:
                    _offenders.append(f'{_fp}:{_i}')
    if _offenders:
        fail(check, 'ternario de sinopsis a mano — usar locSynopsis(f) de i18n.js: ' + ', '.join(_offenders))
    else:
        ok(check, 'sinopsis localizada solo vía locSynopsis (sin ternarios _lang+synopsis_* a mano)')
except Exception as _e:
    warn(check, f'no se pudo verificar synopsis-helper: {_e}')

# ── CHECK: [section-display-raw] ──────────────────────────────────────────────
# REGLA INAMOVIBLE: todo display de nombre de sección pasa por _secLabel()/
# _secLabelFull(). Flagea `X.section` (incl. optional chaining `X?.section`)
# interpolado como TEXTO VISIBLE de HTML — es decir, dentro de `>${ ... }` (texto
# de un elemento) — cuando NO va envuelto en _secLabel. Los usos como CLAVE
# (SECTION_COLORS[f.section], indexOf, data-s="${f.section}", f.section===x) no
# matchean porque no están en posición de texto (no van precedidos de `>`).
check = 'section-display-raw'
try:
    # Detector puro (testeable): interpolación `>${...X.section...}` sin _secLabel.
    _SEC_DISPLAY_RE = re.compile(r'>\s*\$\{([^{}]*\b\w+\??\.section\b[^{}]*)\}')
    def _scan_section_display_raw(text):
        hits = []
        for m in _SEC_DISPLAY_RE.finditer(text):
            expr = m.group(1)
            if '_secLabel' in expr:            # _secLabel() o _secLabelFull() → OK
                continue
            hits.append((m.start(), expr.strip()))
        return hits

    # ── Negative test OBLIGATORIO: el detector DEBE disparar en el caso malo y
    #    NO disparar en los correctos. Si falla, no se confía en el check. ──────
    _BAD       = '<div class="plist-sec">${f.section||\'\'}</div>'          # debe disparar
    _BAD_OPT   = '<div class="int-item-sec">${f?.section||\'\'}</div>'      # optional chaining → debe disparar
    _GOOD_WRAP = '<div class="plist-sec">${_secLabelFull(f.section||\'\')}</div>'  # envuelto → NO
    _GOOD_KEY  = 'const c=SECTION_COLORS[f.section]; if(f.section===activeSec){}'  # clave → NO
    _GOOD_ATTR = '<div data-s="${f.section}" class="x">hola</div>'          # atributo (clave) → NO
    _self_ok = (
        len(_scan_section_display_raw(_BAD))     >= 1 and
        len(_scan_section_display_raw(_BAD_OPT)) >= 1 and
        len(_scan_section_display_raw(_GOOD_WRAP))  == 0 and
        len(_scan_section_display_raw(_GOOD_KEY))   == 0 and
        len(_scan_section_display_raw(_GOOD_ATTR))  == 0
    )
    if not _self_ok:
        fail(check, 'SELF-TEST FALLÓ — el detector no distingue display vs clave; '
                    'no se confía en este check hasta arreglarlo')
    else:
        # Escanear los archivos de display reales (view + controller), por archivo
        # para reportar file:line.
        _scan_dirs = [os.path.join('src', 'view'), os.path.join('src', 'controller')]
        _raw_hits = []
        for _d in _scan_dirs:
            if not os.path.isdir(_d):
                continue
            for _fn in sorted(os.listdir(_d)):
                if not _fn.endswith('.js'):
                    continue
                _p = os.path.join(_d, _fn)
                _txt = open(_p, encoding='utf-8').read()
                for _off, _expr in _scan_section_display_raw(_txt):
                    _ln = _txt.count('\n', 0, _off) + 1
                    _raw_hits.append(f'{_p}:{_ln} → {_expr}')
        if _raw_hits:
            warn(check, f'{len(_raw_hits)} display(s) de sección sin _secLabel '
                        f'(usar _secLabel/_secLabelFull): ' + ' | '.join(_raw_hits))
        else:
            ok(check, 'self-test OK; 0 displays de sección crudos (todos vía _secLabel/_secLabelFull)')
except Exception as _e:
    warn(check, f'no se pudo verificar section-display-raw: {_e}')

# ── CHECK: [responsive-contract] ──────────────────────────────────────────────
# Guard cross-engine (WebKit/iOS vs Blink/Android). Caza la CLASE de bug que rompía
# la consistencia iOS/Android, de forma determinista en cada PR:
#   1. backdrop-filter sin -webkit- pareado → blur muerto en WKWebView viejo.
#   2. 100vh → shift al scrollear en mobile (usar dvh).
#   3. woff2 de @font-face que no existe en disco → el 404 que hacía caer la fuente
#      al fallback (Arial en iOS, Roboto en Android) → divergencia visual.
check = 'responsive-contract'
try:
    import re as _re_rc
    _rc = []
    _std = len(_re_rc.findall(r'(?<!-webkit-)backdrop-filter:[a-z]', content))
    _wk  = len(_re_rc.findall(r'-webkit-backdrop-filter:[a-z]', content))
    if _std != _wk:
        _rc.append(f'backdrop-filter sin -webkit- pareado ({_std} estándar vs {_wk} -webkit-)')
    _vh = _re_rc.findall(r'\b100vh\b', content)
    if _vh:
        _rc.append(f'{len(_vh)} uso(s) de 100vh — usar dvh (evita el shift mobile)')
    _fonts = sorted(set(_re_rc.findall(r'/fonts/[A-Za-z0-9._-]+\.woff2', content)))
    for _fp in _fonts:
        if not os.path.exists('.' + _fp):
            _rc.append(f'woff2 referenciado no existe en disco: {_fp}')
    if _rc:
        fail(check, '; '.join(_rc))
    else:
        ok(check, f'cross-engine OK — backdrop-filter pareado ({_wk}×), 0×100vh, {len(_fonts)} woff2 self-hosted presentes')
except Exception as _e:
    warn(check, f'no se pudo verificar responsive-contract: {_e}')

# ── [poster-editorial-parity] póster de obra/corto solo vía la fuente única ────
# UN solo póster propio en todas las superficies (regla de Juan, 17 jul 2026):
# el thumb/card de una obra se construye SOLO en view/helpers.js (itemPosterParts
# / _mkCortoItemHtml) — si "c-film-thumb" aparece en el markup de otro módulo,
# alguien está armando el póster a mano y reintroduce la inconsistencia
# (still crudo sin banda) que este check entierra.
check = 'poster-editorial-parity'
try:
    import glob as _glob
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        if _sf.endswith('view/helpers.js'):
            continue
        _c = open(_sf, encoding='utf-8').read()
        if 'c-film-thumb' in _c:
            _off.append(_sf)
    if _off:
        fail(check, 'markup de póster de corto fuera de la fuente única (usar itemPosterParts/_mkCortoItemHtml de helpers.js): ' + ', '.join(_off))
    else:
        ok(check, 'póster de obra/corto construido solo en view/helpers.js (fuente única)')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-editorial-parity: {_e}')

# ── [design-banned-classes] clases retiradas del sistema — no pueden volver ────
# La auditoría del 17-18 jul migró estas anatomías huérfanas a los componentes
# canónicos (emptyState / meta-banner / notice-banner-row / mplan-warn-row /
# familia día). Si alguna reaparece en src/, alguien reinventó la isla.
check = 'design-banned-classes'
try:
    import glob as _glob
    _BANNED = ['empty-msg', 'venue-fn-empty', 'mplan-empty', 'ag-warn"', "ag-warn'",
               'ag-excl-note', 'ag-excl-incompat', 'int-section-hdr', 'pel-sheet-divider',
               'fs-divider', 'hr-bdr']
    _hits = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        _c = open(_sf, encoding='utf-8').read()
        for _b in _BANNED:
            for _i, _ln in enumerate(_c.splitlines(), 1):
                if _b in _ln and not _ln.strip().startswith('//') and not _ln.strip().startswith('*'):
                    _hits.append(f"{_sf}:{_i} '{_b}'")
    if _hits:
        fail(check, 'clase retirada del sistema reintroducida (usar el componente canónico): ' + '; '.join(_hits[:5]))
    else:
        ok(check, f'{len(_BANNED)} clases retiradas siguen fuera de src/')
except Exception as _e:
    warn(check, f'no se pudo verificar design-banned-classes: {_e}')

# ── [vocab-obra] el paraguas no promete formato: obra, no película ────────────
# Regla de Juan (17 ago 2026): «No siempre son películas. Esto es regla.» El
# catálogo lleva talleres, conversatorios y eventos; llamarlos «película» promete
# un formato que la app no controla. Misma familia que [vocab] actividad/función:
# ACTIVIDAD es el paraguas de lo que ocurre, OBRA el de lo que se programa.
# Se caza la palabra en el VALOR de una clave (lo que el usuario lee), no en el
# nombre de la clave: hay claves históricas (misc_pelicula, plan_pelicula_hoy)
# cuyo texto ya dice «obra» y renombrarlas sería un cambio sin lector.
# EXENTO: los nombres de FORMATO, donde «cortometraje / short film» es el dato
# correcto y no un paraguas.
check = 'vocab-obra'
try:
    _i18n_v = open('src/i18n/i18n.js', encoding='utf-8').read()
    _EXENTAS = {'label_cortometraje', 'label_cortos', 'label_largometraje'}
    _malas = []
    for _m in re.finditer(r'"([a-z0-9_]+)":\s*"([^"]*)"', _i18n_v):
        _k, _v = _m.group(1), _m.group(2)
        if _k in _EXENTAS:
            continue
        if re.search(r'\b[Pp]el[íi]culas?\b|\b[Ff]ilmes?\b', _v):
            _malas.append(f"{_k}: «{_v[:40]}»")
    if _malas:
        fail(check, 'string(s) que prometen formato en vez del paraguas «obra»: '
                    + '; '.join(_malas[:5]) + ' — el catálogo también lleva talleres y eventos')
    else:
        ok(check, 'ningún string user-facing llama «película» a lo que puede ser un taller')
except Exception as _e:
    warn(check, f'no se pudo verificar vocab-obra: {_e}')

# ── [i18n-voseo] la voz de la casa es voseo — tuteo prohibido en CTAs ES ───────
# Lote 2 (18 jul) unificó el voseo; este guard caza las formas de tuteo más
# comunes reintroducidas en el bloque ES. Lista corta y de baja falsa-alarma.
check = 'i18n-voseo'
try:
    _i18n = open('src/i18n/i18n.js', encoding='utf-8').read()
    # bloque ES = hasta la primera aparición del bloque EN ("en": {)
    _es_end = _i18n.find('"plan_hint_opciones": "Tap')
    _es = _i18n[:_es_end] if _es_end > 0 else _i18n
    import re as _re
    # LOS \b DE ESTOS PATRONES FUERON BYTES 0x08 (BACKSPACE) LITERALES desde que
    # el check nacio hasta el 25 ago 2026: un heredoc interpreto el escape al
    # escribirlo. Un regex que exige un backspace literal no matchea NUNCA — el
    # guardian estuvo verde toda su vida sin vigilar nada (auditoria de
    # guardianes, lote 1). Si editas estos patrones, hacelo con un editor que
    # muestre escapes, y muta («Ingresa tu correo» en el bloque ES) al terminar.
    _TUTEO = [r'"[^"]*\bIngresa\b', r'"[^"]*\bAjusta\b', r'"[^"]*\bPermite el\b',
              r'"[^"]*\bAgrega\b(?!́)', r'"[^"]*\bMarca\b(?!́)', r'"[^"]*\bterminas\b',
              r'"[^"]*\bAñad', r'"[^"]*\bañad']
    _v = []
    for _pat in _TUTEO:
        for _m in _re.finditer(_pat, _es):
            _v.append(_m.group(0)[:50])
    if _v:
        fail(check, 'tuteo/vocabulario retirado en bloque ES (la casa vosea; Agregar es EL verbo): ' + '; '.join(_v[:5]))
    else:
        ok(check, 'bloque ES sin tuteo ni "añadir" — voseo íntegro')
except Exception as _e:
    warn(check, f'no se pudo verificar i18n-voseo: {_e}')

# ── [chrome-glass] el chrome es vidrio, no muro (decisión Juan 18 jul 2026) ────
# .topbar::before y .main-nav (mobile fixed) llevan velo translúcido + blur para
# que el contenido pase como color difuminado. Alpha ≤ 0.6 y backdrop-filter
# presente — si alguien lo vuelve opaco, el glass muere en silencio (pasó: vivió
# meses al 72/88% sin que se percibiera).
check = 'chrome-glass'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    for _name, _pat in (('topbar::before', r'\.topbar::before\{[^}]*\}'),
                        ('main-nav fixed', r'\.main-nav\{position:fixed[^}]*\}')):
        _m = _re.search(_pat, _html, _re.S)
        if not _m:
            _errs.append(f'{_name}: regla no encontrada'); continue
        _rule = _m.group(0)
        if 'backdrop-filter' not in _rule:
            _errs.append(f'{_name}: sin backdrop-filter')
        _a = _re.search(r'background:rgba\([^)]*?,\s*(0?\.\d+|1)\)', _rule)
        if not _a:
            _errs.append(f'{_name}: fondo sin alpha rgba')
        elif float(_a.group(1)) > 0.6:
            _errs.append(f'{_name}: alpha {_a.group(1)} > 0.6 (muro, no vidrio)')
    # El chrome es UNA lámina: prohibido border opaco en sus piezas (las líneas
    # de mode-bar y nav-row se retiraron el 18 jul — no pueden volver).
    for _name, _pat in (('programa-mode-bar', r'\.programa-mode-bar\{[^}]*\}'),
                        ('nav-row', r'\.nav-row\{[^}]*\}'),
                        ('main-nav fixed', r'\.main-nav\{position:fixed[^}]*\}'),
                        ('fs-header', r'\.fs-header\{[^}]*\}'),
                        ('pv-header', r'\.pv-header\{[^}]*\}'),
                        ('search-bar', r'\.search-bar\{[^}]*\}')):
        _m = _re.search(_pat, _html, _re.S)
        if _m and _re.search(r'border(?:-top|-bottom)?:\s*1px solid var\(--bdr', _m.group(0)):
            _errs.append(f'{_name}: línea de borde reintroducida en el chrome')
    if _errs:
        fail(check, 'chrome glass roto: ' + '; '.join(_errs))
    else:
        ok(check, 'topbar y main-nav translúcidos (alpha ≤ 0.6), blur, sin líneas de borde')
except Exception as _e:
    warn(check, f'no se pudo verificar chrome-glass: {_e}')

# ── [no-animated-blur] el desenfoque NO se anima: se anima su opacidad ─────────
# Lección del 28 jul 2026, encontrada sobre una grabación de pantalla del iPhone
# de Juan: el WKWebView de iOS NO interpola backdrop-filter — salta al valor
# final en ~4 frames, y se siente como si no hubiera transición. Playwright y
# WebKit de escritorio SÍ interpolan, así que el bug es INVISIBLE en CI y en el
# navegador del Mac: costó tres intentos fallidos descubrirlo.
# El patrón correcto: blur FIJO en la capa + animar su opacity — el compositor
# mezcla nítido y desenfocado, la progresión es real en todos los motores y
# encima es más barato (el blur se calcula una vez, no por frame).
# ── [aviso-antes-sinopsis] los meta-banner van SIEMPRE antes de la sinopsis ────
# El mismo aviso ("función compartida") vivía en dos sitios: tras la función en
# la ficha de película y tras la sinopsis en la de corto — se movió uno y en el
# otro solo se cambió el texto. Un concepto en dos lugares es un concepto que el
# usuario aprende dos veces. Ver docs/DESIGN.md §8.4.4.
check = 'aviso-antes-sinopsis'
try:
    # DOS ARREGLOS DE LA AUDITORÍA (25 ago 2026, lote 1):
    #  1. Buscaba 'meta-banner-label' — una clase que NINGÚN emisor usa (solo
    #     existe como CSS muerto): los banners reales llevan 'meta-banner'. Un
    #     banner real tras la sinopsis pasaba en verde.
    #  2. Solo leía sheets-controller.js; agenda.js también emite meta-banner.
    _mal = []
    _fuentes_avso = ['src/controller/sheets-controller.js', 'src/view/agenda.js']
    _src = '\n'.join(open(_f, encoding='utf-8').read() for _f in _fuentes_avso)
    for _blk in _src.split('document.getElementById('):
        # rfind: si en el bloque hay un banner ANTES de la sinopsis (legítimo) y
        # otro DESPUÉS (el bug), find() veía solo el primero y aprobaba. Lo que
        # importa es el ÚLTIMO banner del bloque.
        _ib = _blk.rfind('meta-banner')
        _is = _blk.find('pel-sheet-synopsis')
        if _ib != -1 and _is != -1 and _ib > _is:
            _mal.append(_blk[:60].strip().replace('\n', ' '))
    if _mal:
        fail(check, 'meta-banner DESPUÉS de la sinopsis (§8.4.4: los avisos van antes): ' + '; '.join(_mal[:3]))
    else:
        ok(check, 'los meta-banner van antes de la sinopsis en toda superficie')
except Exception as _e:
    warn(check, f'no se pudo verificar aviso-antes-sinopsis: {_e}')

check = 'no-animated-blur'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    for _m in _re.finditer(r'([^{}]+)\{([^}]*)\}', _html):
        _sel = _m.group(1).strip().splitlines()[-1].strip()
        _body = _m.group(2).replace('\n', ' ')
        for _tr in _re.findall(r'transition:([^;}]*)', _body):
            if 'backdrop-filter' in _tr:
                _errs.append(f'{_sel[:55]}: anima backdrop-filter (usar blur fijo + opacity)')
    if _errs:
        fail(check, 'desenfoque animado: ' + '; '.join(_errs[:4]))
    else:
        ok(check, 'ningún backdrop-filter en transition — el velo se anima por opacidad')
except Exception as _e:
    warn(check, f'no se pudo verificar no-animated-blur: {_e}')

# ── [sheet-spring] TODO bottom-sheet abre spring y cierra ease-in ──────────────
# Decisión Juan 18 jul 2026: la curva canónica vive en los tokens --sheet-in /
# --sheet-out. Antes 7 de 8 sheets tenían curvas bespoke (el spring existía solo
# en pel-sheet). Un sheet nuevo con cubic-bezier propio = isla reintroducida.
# También exige el skeleton shimmer de pósters (poster-skel) presente.
check = 'sheet-spring'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    for _m in _re.finditer(r'([^{}]+)\{[^}]*translateY\(100%\)[^}]*\}', _html):
        _sel, _rule = _m.group(1).strip().splitlines()[-1].strip(), _m.group(0)
        if 'transition' in _rule and 'var(--sheet-out)' not in _rule:
            _errs.append(f'{_sel}: cierre sin var(--sheet-out)')
        if 'border-top:1px solid var(--bdr' in _rule:
            _errs.append(f'{_sel}: línea en el arco del sheet (retiradas 18 jul)')
    for _m in _re.finditer(r'([^{}]+)\{[^}]*transform:translateY\(0\)[^}]*\}', _html):
        _sel, _rule = _m.group(1).strip().splitlines()[-1].strip(), _m.group(0)
        if '.open' in _sel and 'var(--sheet-in)' not in _rule:
            _errs.append(f'{_sel}: apertura sin var(--sheet-in)')
    if '@keyframes poster-skel' not in _html:
        _errs.append('falta @keyframes poster-skel (skeleton de pósters)')
    if _errs:
        fail(check, 'motion fuera del canon: ' + '; '.join(_errs[:6]))
    else:
        ok(check, 'sheets con --sheet-in/--sheet-out y skeleton de pósters presente')
except Exception as _e:
    warn(check, f'no se pudo verificar sheet-spring: {_e}')

# ── [sin-azul] Actividades: morado, jade y plata; el azul no vuelve ──
# Decisión Juan 30 dic 2026. Un solo dueño del color por actividad
# (src/view/actividades.js) y el mismo hex en los tokens del calendario.
check = 'sin-azul'
try:
    import glob as _glob, re as _re
    _hits = []
    for _sf in ['index.html'] + _glob.glob('src/view/*.js') + _glob.glob('src/controller/*.js'):
        _c = open(_sf, encoding='utf-8').read().lower().replace(', ', ',')
        _hits += [f'{_sf} {_h}' for _h in ('107,155,209', '#6b9bd1', '--event-blue') if _h in _c]
    _act = open('src/view/actividades.js', encoding='utf-8').read()
    _html = open('index.html', encoding='utf-8').read()
    _fam = dict(_re.findall(r"(\w+):'(#[0-9A-F]{6})'", _act.split('FAMILIA={')[1].split('}')[0]))
    _pap = dict(_re.findall(r"(\w+):'(#[0-9A-F]{6})'", _act.split('PAPEL={')[1].split('}')[0]))
    for _k in ('charla', 'taller', 'encuentro'):
        if f'--{_k}: {_fam.get(_k)};' not in _html: _hits.append(f'--{_k} ≠ FAMILIA')
    for _k in ('obra', 'prio', 'charla', 'taller', 'encuentro'):
        if f'--bol-{_k}: {_pap.get(_k)};' not in _html: _hits.append(f'--bol-{_k} ≠ PAPEL')
    if _hits:
        fail(check, 'azul de vuelta o color de actividad con dos dueños: ' + '; '.join(_hits[:5]))
    else:
        ok(check, 'actividades en morado, jade y plata, con un solo dueño y sin azul')
except Exception as _e:
    fail(check, f'no se pudo verificar sin-azul: {_e}')

# ── [cool-neutrals] Negro total: ningún tono cálido en superficies ──
# Decisión Juan 30 dic 2026 (reemplaza [warm-neutrals], 18 jul): fondo negro y
# grises con sesgo azul mínimo (B≥G≥R). Un café de la paleta vieja = mancha tierra.
check = 'cool-neutrals'
try:
    import glob as _glob, re as _re
    _OLD = ['#0B0A08', '#151311', '#1B1917', '#1D1B18', '#1F1D1A', '#201E1B', '#24211E',
            '#2B2825', '#37332E', '#100E0C', '#2A2622', '#8A847B', '#F0EDE8',
            '240,237,232', '11,10,8', '14,13,12', '#1A1A1A', '#1C1C1C', '#2A2A2A']
    _hits = []
    for _sf in ['index.html', 'manifest.json', 'sw.js'] + _glob.glob('src/**/*.js', recursive=True):
        for _i, _ln in enumerate(open(_sf, encoding='utf-8').read().splitlines(), 1):
            _c = _ln.lower().replace(', ', ',')
            _hits += [f'{_sf}:{_i} {_h}' for _h in _OLD
                      if _re.search(r'(?<![\d.])' + _re.escape(_h.lower()) + r'(?!\d)', _c)]
    _html = open('index.html', encoding='utf-8').read()
    for _t in ['bg', 'surf', 'surf-2', 'surf-3', 'card-a', 'card-b', 'card-p',
               'bdr', 'bdr-btn', 'bdr-l', 'white', 'gray', 'gray2', 'gray3']:
        _m = _re.search(r'--' + _t + r':\s*#([0-9A-Fa-f]{6});', _html)
        _v = [int(_m.group(1)[k:k+2], 16) for k in (0, 2, 4)] if _m else None
        if not _v or not _v[0] <= _v[1] <= _v[2]:
            _hits.append(f'--{_t} cálido o ausente')
    if _hits:
        fail(check, 'tono cálido o de la paleta vieja (usar el token): ' + '; '.join(_hits[:5]))
    else:
        ok(check, 'paleta Negro total: superficies y textos sin sesgo cálido (B≥G≥R)')
except Exception as _e:
    warn(check, f'no se pudo verificar cool-neutrals: {_e}')

# ── [poster-ambient] el color ambiental sale SOLO del sampler único ────────────
# posterAmbient (view/helpers.js) es el único que muestrea color (getImageData)
# y el único que produce el tinte --amb, siempre DOMADO (clamp sat/lum). Un
# getImageData en otro módulo o un --amb puesto a mano = color crudo sin domar.
check = 'poster-ambient'
try:
    import glob as _glob
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        if _sf.endswith('view/helpers.js'):
            continue
        _c = open(_sf, encoding='utf-8').read()
        for _i, _ln in enumerate(_c.splitlines(), 1):
            if _ln.strip().startswith('//'):
                continue
            if 'getImageData' in _ln:
                _off.append(f'{_sf}:{_i} getImageData')
            if "setProperty('--amb'" in _ln and 'sheets-controller' not in _sf:
                _off.append(f'{_sf}:{_i} --amb a mano')
    _html = open('index.html', encoding='utf-8').read()
    if '.pel-sheet.amb{' not in _html:
        _off.append('index.html: falta la regla .pel-sheet.amb')
    _helpers = open('src/view/helpers.js', encoding='utf-8').read()
    if 'function posterAmbient' not in _helpers or '_clampAmb' not in _helpers:
        _off.append('helpers.js: posterAmbient/_clampAmb ausentes')
    if _off:
        fail(check, 'color ambiental fuera del sampler único: ' + '; '.join(_off[:5]))
    else:
        ok(check, 'sampler único posterAmbient con clamp; --amb solo del hook')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-ambient: {_e}')

# ── [sheet-meta-legible] metadata informativa nunca en --gray2 ─────────────────
# Reporte Juan 18 jul 2026: duración/director/año de la ficha en #555 eran
# ilegibles sobre el tinte ambiental. Regla: lo que se LEE para decidir
# (metadata de obra) va en --gray o más claro; --gray2 es UI pasiva.
# Ampliado 3 sep 2026 (auditorías A-7 y A-3) con dos salidas que se leen para
# ACTUAR, no solo para decidir: el escape de la hoja de ciudad medía 2,30 y el
# enlace de Letterboxd 1,54. Se re-apunta este guardián en vez de crear otro:
# la regla «esto no va en --gray2» ya tiene dueño. Ojo: acá el estático no
# alcanza —el enlace de LB vive bajo una opacidad que ningún grep ve—, así que
# el contraste PINTADO lo mide T166.
check = 'sheet-meta-legible'
try:
    _html = open('index.html', encoding='utf-8').read()
    _INFO = ['.pel-sheet-flags-dur{', '.pel-sheet-metaline{', '.pv-question-hint{',
             '.lugar-opt.escape{', '.c-lb-text{']
    _bad = []
    for _sel in _INFO:
        _i = _html.find(_sel)
        _rule = _html[_i:_html.find('}', _i)] if _i >= 0 else ''
        if not _rule:
            _bad.append(f'{_sel} no encontrada')
        elif 'var(--gray2)' in _rule:
            _bad.append(f'{_sel} en --gray2 (ilegible sobre tinte)')
    if _bad:
        fail(check, 'metadata informativa degradada: ' + '; '.join(_bad))
    else:
        ok(check, f'{len(_INFO)} superficies de lectura en --gray o más claro')
except Exception as _e:
    warn(check, f'no se pudo verificar sheet-meta-legible: {_e}')

# ── [pressed-canon] feedback al presionar unificado (auditoría 18 jul 2026) ────
# Había 6 escalas distintas (.88/.9/.94/.95/.96/.97) + opacidades mezcladas + un
# duplicado de int-prio-btn. Canon: controles con caja = scale(.96); cards y
# links = solo opacity (sin scale). Un :active con scale != .96 = isla nueva.
check = 'pressed-canon'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    _scales = set(_re.findall(r':active\{[^}]*transform:scale\((\.\d+)\)', _html))
    _bad = sorted(s for s in _scales if s != '.96')
    if _bad:
        fail(check, f'escala :active fuera del canon (.96): {", ".join(_bad)}')
    else:
        ok(check, 'pressed unificado: controles scale(.96), cards/links solo opacity')
except Exception as _e:
    warn(check, f'no se pudo verificar pressed-canon: {_e}')

# ── [filter-drop-canon] dropdowns de filtro con anatomía única ─────────────────
# Auditoría overlays 18 jul: sección y lugar duplicaban ~11 líneas de cssText
# inline que divergieron. Ahora ambos usan la clase .filter-drop; el build solo
# aporta posición (top/right). Un dropdown que re-declare anatomía inline
# (background/border/box-shadow en cssText de overlays.js) = isla nueva.
check = 'filter-drop-canon'
try:
    _html = open('index.html', encoding='utf-8').read()
    _ov = open('src/controller/overlays.js', encoding='utf-8').read()
    _errs = []
    if '.filter-drop{' not in _html:
        _errs.append('falta la clase .filter-drop en index.html')
    import re as _re
    for _m in _re.finditer(r"cssText\s*=\s*\[([^\]]*)\]", _ov):
        if 'box-shadow' in _m.group(1) or 'background:var(--surf)' in _m.group(1).replace(' ', ''):
            _errs.append('dropdown con anatomía inline en overlays.js (usar .filter-drop)')
    if _errs:
        fail(check, 'filter-drop roto: ' + '; '.join(_errs[:4]))
    else:
        ok(check, 'sección y lugar comparten .filter-drop (sin anatomía inline)')
except Exception as _e:
    warn(check, f'no se pudo verificar filter-drop-canon: {_e}')

# ── [poster-morph] viaje del póster: FLIP en el compositor, NUNCA View Transition ──
# Decisión Juan 19 jul (el póster viaja) + 29 jul (el motor es FLIP). La VT del
# root produjo TRES fallos solo-en-device (§8.4.2): snapshots que tapan el DOM
# (velo invisible→golpe), póster fantasma (#443/#444) y texto congelado de la
# ficha anterior. PROHIBIDO reintroducir startViewTransition en la apertura.
# ── [poster-radius] un póster = un radio, en TODAS sus superficies ─────────────
# El póster viaja de la card del grid a la ficha (FLIP). Había TRES radios en un
# solo viaje —card 12px, ficha 8px, thumb de corto 4px, más un 10px hardcodeado
# en el JS del vuelo— así que cambiaba de redondez a mitad de trayecto. Un póster
# es el mismo objeto donde sea que aparezca. Ver docs/DESIGN.md §8.4.5.
check = 'poster-radius'
try:
    import re as _re3
    _html = open('index.html', encoding='utf-8').read()
    _SUPERFICIES = ['.poster-card', '.pel-sheet-poster', '.psp-editorial',
                    '.c-film-thumb', '.pel-sheet-poster-ph', '.pel-sheet-poster-stage']
    _visto = {k: False for k in _SUPERFICIES}
    _mal = []
    # Toda regla cuyo selector nombre una superficie de póster y fije border-radius
    # debe fijarlo al token. Se recorren TODAS (hay selectores agrupados).
    for _m in _re3.finditer(r'([^{}]+)\{([^}]*)\}', _html):
        _sel, _body = _m.group(1), _m.group(2)
        _br = _re3.search(r'border-radius:\s*([^;}]+)', _body)
        if not _br:
            continue
        for _s2 in _SUPERFICIES:
            if _re3.search(_re3.escape(_s2) + r'(?![\w-])', _sel):
                if 'var(--r-poster)' in _br.group(1):
                    _visto[_s2] = True
                else:
                    _mal.append(f"{_s2}: {_br.group(1).strip()}")
    _falta = [k for k, v in _visto.items() if not v]
    if _falta:
        _mal.append('sin --r-poster: ' + ', '.join(_falta))
    _js = open('src/main.js', encoding='utf-8').read()
    if _re3.search(r"borderRadius\s*=\s*['\"]\d", _js):
        _mal.append('radio hardcodeado en el vuelo (main.js) — usar el token')
    if _mal:
        fail(check, 'radio de poster desalineado: ' + '; '.join(_mal[:5]))
    else:
        ok(check, 'las 6 superficies de poster comparten --r-poster')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-radius: {_e}')

# ── [dtab-sin-linea] el dia activo se marca SOLO con color, sin linea ambar ────
# Decidido 18 may 2026 (964cc6b) y revertido POR ERROR el 18 jul (534b150) al
# "unificar el lenguaje de activo con .pmode-tab.on": se deshizo una decision
# anterior sin saber que existia. Este guardian es la memoria de esa decision.
check = 'dtab-sin-linea'
try:
    import re as _re4
    _html = open('index.html', encoding='utf-8').read()
    _m = _re4.search(r'\.dtab\.on\{([^}]*)\}', _html)
    if not _m:
        fail(check, 'no existe la regla .dtab.on')
    elif 'border-bottom-color' in _m.group(1) or 'border-bottom:' in _m.group(1):
        fail(check, 'linea ambar bajo el dia activo reintroducida — el activo va SOLO por color')
    else:
        ok(check, 'dia activo marcado solo por color, sin linea')
except Exception as _e:
    warn(check, f'no se pudo verificar dtab-sin-linea: {_e}')

check = 'poster-morph'
try:
    _html = open('index.html', encoding='utf-8').read()
    _mn = open('src/main.js', encoding='utf-8').read()
    _sc = open('src/controller/sheets-controller.js', encoding='utf-8').read()
    _errs = []
    # El poster NO viaja. Dos intentos, CINCO defectos solo-en-device (DESIGN.md
    # 8.4.5). Este guardian impide que cualquiera de los dos motores vuelva.
    if 'startViewTransition' in (_mn + _sc):
        _errs.append('startViewTransition reintroducido — prohibido (3 fallos device)')
    if 'poster-flight' in (_mn + _html):
        _errs.append('clon en vuelo (.poster-flight) reintroducido — prohibido (2 fallos device)')
    # Lo que SI debe seguir: la costura unica de apertura y el stagger sobre el DOM.
    if '_openPelMorph' not in _mn or '_morphOpen' not in _mn:
        _errs.append('falta la costura unica de apertura (_morphOpen/_openPelMorph)')
    if 'vt-in' not in _html or '@keyframes vtRise' not in _html:
        _errs.append('falta el stagger de la meta (vt-in / vtRise)')
    if 'prefers-reduced-motion:reduce' not in _html.replace(' ', ''):
        _errs.append('falta el guard @media reduce-motion')
    if _errs:
        fail(check, 'apertura de ficha rota: ' + '; '.join(_errs[:4]))
    else:
        ok(check, 'la card sube completa: sin View Transition ni clon en vuelo')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-morph: {_e}')

# ── [festival-chooser-canon] elegir festival = LA MISMA estructura en las 2 superficies ─
# Feedback real de usuario (20 jul 2026): "¿cómo vuelvo al menú donde estaban los
# festivales?". Había DOS implementaciones de la misma decisión: el riel de afiches del
# splash y una lista de texto en el sheet → no se reconocían como el mismo lugar.
# 2ª iteración (Juan: "¿por qué no replicaste la estructura del splash?"): el sheet ya
# ni siquiera tiene render propio — DELEGA en el riel del splash y solo cambia la acción.
# Requisitos que NO pueden desaparecer: (1) una sola fábrica de card (_festivalCardHTML)
# usada por el riel; (2) el sheet DELEGA en _renderSplashRailHTML (si alguien le vuelve a
# escribir un render propio, son dos otra vez); (3) el sheet NO vuelve a la lista de texto
# (fs-festival-row); (4) el sheet conserva su bloque de info de 4 líneas (#fs-info con las
# clases .splash-info-*); (5) el chevron del header va DENTRO de la píldora, junto al
# nombre (si se saca, el nombre vuelve a leerse como título y el control desaparece).
check = 'festival-chooser-canon'
try:
    _cmp = open('src/view/components.js', encoding='utf-8').read()
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    if '_festivalCardHTML' not in _cmp:
        _errs.append('falta la fábrica única _festivalCardHTML')
    _i = _cmp.find('function _renderSplashRailHTML')
    if _i < 0:
        _errs.append('falta _renderSplashRailHTML')
    elif '_festivalCardHTML' not in _cmp[_i:_i + 2600]:
        _errs.append('_renderSplashRailHTML no usa la fábrica única (card duplicada)')
    _j = _cmp.find('function _renderFestivalSelectorHTML')
    if _j < 0:
        _errs.append('falta _renderFestivalSelectorHTML')
    elif '_renderSplashRailHTML' not in _cmp[_j:_j + 700]:
        _errs.append('el sheet dejó de delegar en el riel del splash (render propio = dos implementaciones)')
    if 'fs-festival-row' in _cmp:
        _errs.append('el sheet volvió a la lista de texto (fs-festival-row)')
    _fi = _html.find('id="fs-info"')
    if _fi < 0:
        _errs.append('falta el bloque de info del sheet (#fs-info)')
    else:
        _blk = _html[_fi:_fi + 500]
        for _cls in ('splash-info-name', 'splash-info-tag', 'splash-info-city', 'splash-info-dates'):
            if _cls not in _blk:
                _errs.append(f'#fs-info perdió la línea {_cls} (las 4 del splash son el canon)')
                break
    # El chevron debe ir dentro de la píldora, pegado al nombre.
    _pill = _html.find('class="hdr-fest-pill"')   # el marcado, no la regla CSS
    if _pill < 0:
        _errs.append('falta la píldora del selector en el header (hdr-fest-pill)')
    elif 'hdr-fest-chev' not in _html[_pill:_pill + 700]:
        _errs.append('el chevron salió de la píldora (vuelve a leerse como control de fecha)')
    if _errs:
        fail(check, 'chooser de festival roto: ' + '; '.join(_errs[:4]))
    else:
        ok(check, 'elegir festival = muro de afiches con fábrica única (splash + sheet)')
except Exception as _e:
    warn(check, f'no se pudo verificar festival-chooser-canon: {_e}')

# ── [diary-poster-grid] el Diario compartible es un muro de afiches, no una lista ─
# Decisión Juan 19 jul: GRID de pósters con chip de estrellas. Desde #1066 (10 oct)
# lo dibuja shareGrilla (story.js), carrusel 4:5 con el lenguaje de la historia;
# shareDiary solo lo delega. Requisitos que NO pueden desaparecer:
# (1) el afiche sale de sus dueños (_modeloAfiche → posterModel/itemPosterParts);
# (2) se dibuja (_afiche); (3) respaldo generativo para lo no dibujable
# (_cargarConRespaldo) — sin él, un afiche caído deja hueco; (4) mejor nota primero.
check = 'diary-poster-grid'
try:
    _sh = open('src/controller/share.js', encoding='utf-8').read()
    _st = open('src/controller/story.js', encoding='utf-8').read()
    _del = _sh[_sh.find('function shareDiary'):_sh.find('function sharePlan')] if 'function shareDiary' in _sh else ''
    _dia = _st[_st.find('async function shareGrilla'):] if 'async function shareGrilla' in _st else ''
    _errs = []
    if 'shareGrilla' not in _del:
        _errs.append('shareDiary ya no delega en shareGrilla')
    if '_modeloAfiche' not in _dia:
        _errs.append('no resuelve el afiche por su dueño (_modeloAfiche)')
    if '_afiche(' not in _dia:
        _errs.append('no dibuja el póster (_afiche) — ¿regresó a la lista tipográfica?')
    if '_cargarConRespaldo' not in _dia:
        _errs.append('falta el respaldo generativo (_cargarConRespaldo) para afiches no dibujables')
    if 'b.rating-a.rating' not in _dia:
        _errs.append('el muro no ordena por calificación (mejor nota primero)')
    if _errs:
        fail(check, 'diario-grid roto: ' + '; '.join(_errs[:3]))
    else:
        ok(check, 'Diario compartible = carrusel de afiches con respaldo generativo')
except Exception as _e:
    warn(check, f'no se pudo verificar diary-poster-grid: {_e}')

# ── [button-canon] botones: anatomías con regla dueña + estado .on único ───────
# Auditoría 18 jul 2026: el primario amber tenía 9 anatomías, el cancel 4, y el
# estado activo 3 nombres. Ahora: (1) fondo amber+texto negro de botón SOLO en
# la regla dueña PRIMARIO; (2) w-display prohibido en botones; (3) el estado
# activo se llama .on — classList con 'active'/'selected' en src/ = isla nueva.
check = 'button-canon'
try:
    import re as _re, glob as _glob
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    for _m in _re.finditer(r'([^{}]+)\{([^}]*)\}', _html):
        _sel = _m.group(1).strip().splitlines()[-1].strip()
        _body = _m.group(2)
        # El botón es el ÚLTIMO componente del selector: en '.auth-btn .auth-avatar'
        # lo que se estiliza es el avatar, no el botón que lo contiene.
        _last = _sel.split()[-1] if _sel.split() else _sel
        _is_btn = ('-btn' in _last or '-cta' in _last or 'button' in _last) and '::' not in _sel
        if not _is_btn:
            continue
        # Fondo del primario: un botón con fondo ámbar Y texto negro ES un CTA
        # primario, y su fondo debe ser --amber-cta (el degradado del canon).
        # Se parsean las props en vez de buscar una secuencia literal: antes el
        # check exigía 'background:var(--amber);color:var(--black)' pegados, así
        # que cualquier prop en medio (border-color, width…) lo esquivaba — los
        # 2 primarios de sheet pasaban invisibles.
        _flat = _body.replace('\n', '').replace(' ', '')
        _props = dict(_p.split(':', 1) for _p in _flat.split(';') if ':' in _p)
        _bg, _fg = _props.get('background', ''), _props.get('color', '')
        if _fg == 'var(--black)' and _bg.startswith('var(--amber') and _bg != 'var(--amber-cta)':
            _errs.append(f'{_sel[:60]}: CTA primario con fondo plano (canon: var(--amber-cta))')
        if 'font-weight:var(--w-display)' in _body:
            _errs.append(f'{_sel[:60]}: w-display en botón (canon: w-bold)')
    for _sf in _glob.glob('src/**/*.js', recursive=True) + ['index.html']:
        _c = open(_sf, encoding='utf-8').read()
        for _i, _ln in enumerate(_c.splitlines(), 1):
            if _ln.strip().startswith('//'):
                continue
            if _re.search(r"classList\.(add|toggle|remove)\(\s*['\"](active|selected)['\"]", _ln):
                _errs.append(f'{_sf}:{_i} estado activo con nombre viejo (usar .on)')
    if _errs:
        fail(check, 'canon de botones roto: ' + '; '.join(_errs[:5]))
    else:
        ok(check, 'primario en regla dueña, sin w-display en botones, estado .on único')
except Exception as _e:
    warn(check, f'no se pudo verificar button-canon: {_e}')

# ── [poster-dos] dos tamaños de póster: lista y ficha ────────────────────────
# Juan, 1 ene 2027: pósters más protagonistas, que crecen con el teléfono. Siete
# lugares escribían 56, 72 o 44 a mano; acá se frena el próximo. Lo DIBUJADO lo
# mide tests/poster-dos.spec.js.
check = 'poster-dos'
try:
    import re as _re
    _html = _re.sub(r'/\*.*?\*/', '', open('index.html', encoding='utf-8').read(), flags=_re.S)
    _lista = ['.lb-poster', '.plist-poster', '.plist-poster-stack', '.int-item-poster', '.c-film-thumb', '.search-item-poster', '.prio-limit-thumb', '.venue-fn-poster', '.recap-top-poster']
    _ficha = ['.pel-sheet-poster', '.pel-sheet-poster-ph', '.pel-sheet-poster-stage', '.psp-escalera', '.psp-editorial', '.pv-poster-wrap', '.pv-poster-img']
    _errs = []
    for _t in ('xs-w: clamp(56px,17vw,72px)', 'lg-w: clamp(96px,25vw,112px)'):
        if _html.count('--poster-' + _t) != 1:
            _errs.append(f'--poster-{_t} cambió')
    if len(_re.findall(r'--poster-(?:xs|lg)-[wh]:', _html)) != 4:
        _errs.append('un token de póster se redefine en otro lado')
    _vistos = set()
    for _m in _re.finditer(r'([^{}]+)\{([^{}]*)\}', _html):
        for _s in (_x.strip() for _x in _m.group(1).split(',')):
            _fin = _s.split()[-1] if _s else ''
            _tok = 'xs' if _fin in _lista else 'lg' if _fin in _ficha else None
            _w = _re.search(r'(?<![\w-])width:([^;]+)', _m.group(2))
            if not _tok or not _w:
                continue
            _vistos.add(_fin)
            if _w.group(1).strip() != f'var(--poster-{_tok}-w)':
                _errs.append(f'{_s}: ancho {_w.group(1)} a mano (usar --poster-{_tok}-w)')
    _falta = set(_lista + _ficha) - _vistos
    if _falta:
        _errs.append('sin regla de ancho: ' + ', '.join(sorted(_falta)))
    if _errs:
        fail(check, '; '.join(_errs[:6]))
    else:
        ok(check, f'{len(_vistos)} pósters en dos tamaños')
except Exception as _e:
    fail(check, f'no se pudo verificar: {_e}')

# ── [boton-alto] dos medidas de botón: 44 y 26 ───────────────────────────────
# Juan, 31 dic 2026: «Ir a las dos» medía 58 al lado de un «Agendar» de 44, y
# [button-canon] no lo vio porque mira color, no tamaño. Acá se frena la pastilla
# nueva que se arma su propio alto; lo DIBUJADO lo mide tests/boton-alto.spec.js.
check = 'boton-alto'
try:
    import re as _re
    _html = _re.sub(r'/\*.*?\*/', '', open('index.html', encoding='utf-8').read(), flags=_re.S)
    _reglas = [([_s.strip() for _s in _m.group(1).split(',')], _m.group(2)) for _m in _re.finditer(r'([^{}]+)\{([^{}]*)\}', _html)]
    _con_alto = {_s for _ss, _b in _reglas for _s in _ss
                 if _re.search(r'height:var\(--btn-h(-sm)?\)', _b) or 'padding:var(--sp-btn)' in _b}
    _errs = []
    if not (_re.search(r'--btn-h:44px', _html) and _re.search(r'--btn-h-sm:26px', _html)):
        _errs.append('--btn-h / --btn-h-sm cambiaron de 44 / 26')
    _n = 0
    for _ss, _b in _reglas:
        for _s in _ss:
            if not _re.fullmatch(r'\.[\w-]*(btn|cta|swap)[\w-]*', _s) or 'border-radius:var(--r-pill)' not in _b:
                continue
            if _s == '.ag-fi-btn':  # solo icono: es el círculo de 30 (.icon-btn-circle)
                continue
            if _s == '.av-type-btn' and 'height:36px' in _b:  # elegir, no acción: igual a .av-day-chip (2 ene 2027)
                continue
            _n += 1
            if _s not in _con_alto and 'height:44px' not in _b:
                _errs.append(f'{_s}: pastilla con alto propio (usar --btn-h o --btn-h-sm)')
    if '.checkin-result-btn' not in _con_alto:  # solo texto, sin pastilla: el patrón de arriba no lo ve
        _errs.append('.checkin-result-btn: «Cerrar» sin --btn-h')
    if _n < 8:
        _errs.append(f'solo encontró {_n} botones: el guardián se quedó ciego')
    if _errs:
        fail(check, '; '.join(_errs[:6]))
    else:
        ok(check, f'{_n} botones en pastilla, todos de 44 o 26')
except Exception as _e:
    fail(check, f'no se pudo verificar: {_e}')

# ── [reload-sin-reloj] recargar borra la fecha congelada ─────────────────────
# El 20 ago 2026 main amaneció rojo por dos tests que hacían page.reload(): la
# recarga borra `_simTime` (vive en memoria), la app pasa a usar la fecha REAL y
# el test queda a merced del día en que corra. T65 tardó media hora en entenderse
# porque el síntoma engañaba —parecía roto el marcado «Ya pasó» y lo roto era la
# premisa—. Es la única de las tres bombas de ese día que se caza LEYENDO.
#
# Después de recargar hay exactamente dos formas correctas:
#   · reentrar(page, festId, simTime)  — re-elige festival y re-congela (helpers)
#   · page.clock.install(...)          — congela el reloj del navegador, sobrevive
#   · derivar la premisa del dato en tiempo de ejecución (lo que hace P09 hoy)
#
# La bomba NO es recargar: es recargar con la premisa CLAVADA. Un test que fija
# 'ficdeh2026' o un simTime literal y después recarga queda a merced del día en
# que corra; uno que elige el festival vigente al vuelo, no. Por eso el check
# mira las dos cosas juntas — si solo mirara el reload, obligaría a reescribir
# tests que ya son correctos, y un guardián que crea trabajo inútil se ignora.
check = 'reload-sin-reloj'
try:
    import glob as _g6, re as _re
    _malos = []
    for _f in sorted(_g6.glob('tests/*.spec.js')):
        _ls = open(_f, encoding='utf-8').read().splitlines()
        for _i, _l in enumerate(_ls):
            if '.reload(' not in _l:
                continue
            _ventana = ' '.join(_ls[_i:_i + 5])
            if ('reentrar(' in _ventana or 'clock.install' in _ventana
                    or 'selectFestival(' in _ventana):
                continue
            # clock.install ANTES del goto también vale: el reloj ya está congelado
            _antes = _ls[max(0, _i - 45):_i]
            if any('clock.install' in _p for _p in _antes):
                continue
            # ¿La premisa está clavada? Solo entonces la recarga es una bomba.
            _fijo = any(_re.search(r"enterFestival\(page,\s*'[a-z0-9]+'", _p) for _p in _antes)
            if not _fijo:
                continue
            _malos.append(f'{_f}:{_i + 1}')
    if _malos:
        fail(check, 'page.reload() sin re-congelar la fecha (usar reentrar() o clock.install): '
                    + ', '.join(_malos[:5]))
    else:
        ok(check, 'toda recarga en tests re-congela la fecha o instala reloj')
except Exception as _e:
    warn(check, f'no se pudo verificar reload-sin-reloj: {_e}')

# ── [aviso-color] el color de un aviso significa algo, y está decidido ────────
# Juan, 18 ago 2026: «Plan desactualizado» salió en blanco por inercia (herencia
# del banner de prioridades) y él preguntó lo obvio — ¿no debería ser ámbar, como
# los otros avisos? La app YA tenía el precedente (.dato-alerta, .ctx-aviso.amb)
# pero nadie lo había escrito: DESIGN.md define el ámbar como «acento, hora, CTA,
# estado activo», nunca como advertencia. Resultado: 13 clases de aviso con 6
# tokens de color repartidos a ojo. La regla (§8.6) y este guardián cierran eso:
# cada aviso declara a qué familia semántica pertenece, y una clase nueva no
# entra sin decidirlo.
check = 'aviso-color'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    # familia semántica → token permitido
    _ROSTER = {
        # ATENCIÓN — «esto te pide algo ahora»
        '.dato-alerta': 'amber', '.ctx-aviso.amb': 'amber', '.prio-stale': 'amber',
        '.delay-warn.warn-amber': 'amber', '.mplan-warn-row': 'amber-60',
        # CONTEXTO — informa, no exige
        '.ctx-aviso': 'gray',
        # ESTADO del festival/función — verde en curso, rojo lo grave
        '.ctx-aviso.grn': 'green', '.delay-warn': 'red', '.aviso-pill.sev-red': 'red',
        # SUPERFICIE — el color ES el componente (pastilla/toast), no un texto teñido
        '.aviso-pill': 'amber', '.prio-toast.warn': 'yellow-12',
        # MATIZ de ficha
        '.aviso-txt': 'white',
    }
    _errs = []
    _vistos = set()
    for _m in _re.finditer(r'^(\.[a-zA-Z0-9_.\-]+)\{([^}]*)\}', _html, _re.M):
        _sel, _cuerpo = _m.group(1), _m.group(2)
        if not _re.search(r'(aviso|alerta|stale|warn)', _sel):
            continue
        _c = _re.search(r'color:var\(--([a-z0-9-]+)\)', _cuerpo)
        if not _c:
            continue
        _vistos.add(_sel)
        if _sel not in _ROSTER:
            _errs.append(f'{_sel} es un aviso nuevo sin familia semántica declarada '
                         f'(§8.6: ámbar pide atención · gris informa · verde/rojo estado)')
        elif _c.group(1) != _ROSTER[_sel]:
            _errs.append(f'{_sel}: color --{_c.group(1)} pero su familia manda --{_ROSTER[_sel]}')
    _muertas = [k for k in _ROSTER if k not in _vistos]
    if _muertas:
        _errs.append('en el roster pero ya no existe(n) en el CSS: ' + ', '.join(sorted(_muertas)))
    if _errs:
        fail(check, '; '.join(_errs[:4]))
    else:
        ok(check, f'{len(_vistos)} avisos, cada uno con su familia de color declarada')
except Exception as _e:
    warn(check, f'no se pudo verificar aviso-color: {_e}')

# ── [cancelada-no-difumina] cancelada y pasada no pueden usar el mismo recurso ─
# Juan, 21 ago 2026, mirando FICDEH en el teléfono: el badge CANCELADA se pisaba
# con el rótulo de sección del póster propio. Al medirlo aparecieron DOS fallas,
# no una:
#   1. El badge vivía en `top:5px`. En la anatomía §6.0 el rótulo de sección vive
#      justo ahí. No era un caso raro: chocaban SIEMPRE, en todo póster nuestro.
#   2. Cancelada se decía con `opacity:.45` — el mismo recurso que «ya pasó». Dos
#      verdades distintas con la misma cara: una función caída se leía como una
#      función vieja.
# El arreglo: el badge se ancla a la retícula (la sección no puede pasar de 4,4u,
# así que 4,65u SIEMPRE está libre) y cancelada se dice en gris, que es un canal
# que no estaba ocupado. Este guardián cuida las dos mitades — la segunda importa
# más, porque volver a difuminar una cancelada no se ve roto, se ve normal.
check = 'cancelada-no-difumina'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    # agenda.js también pinta canceladas (auditoría 25 ago, lote 1): el mismo
    # `_cancelled ? opacity` plantado allá pasaba en verde.
    _prog = open('src/view/programa.js', encoding='utf-8').read() + '\n' + open('src/view/agenda.js', encoding='utf-8').read()
    _errs = []

    _m = _re.search(r'^\.poster-past-badge\{([^}]*)\}', _html, _re.M)
    if not _m:
        _errs.append('.poster-past-badge ya no existe en el CSS')
    else:
        _cuerpo = _m.group(1)
        _top = _re.search(r'top:([^;}]+)', _cuerpo)
        if not _top:
            _errs.append('.poster-past-badge sin `top` — el badge queda donde caiga')
        elif 'var(--poster-badge-top)' not in _top.group(1):
            _errs.append(f'.poster-past-badge ancla en `top:{_top.group(1).strip()}` en vez de '
                         'var(--poster-badge-top): un número a ojo vuelve a caer sobre el rótulo '
                         'de sección en cuanto el rótulo cambie de tamaño')
    if '--poster-badge-top:' not in _html:
        _errs.append('falta el token --poster-badge-top (sale de la retícula: 4,65u de 12u)')
    if not _re.search(r'\.is-cancelled[^{]*\{[^}]*filter:grayscale', _html):
        _errs.append('cancelada dejó de decirse en gris — sin `filter:grayscale` el estado '
                     'no se distingue de una función normal')

    # La mitad que de verdad protege la decisión: nadie vuelve a difuminar una cancelada.
    # Solo cuenta cuando CANCELADA es la CONDICIÓN y el difuminado la consecuencia.
    # Un `allPast?'opacity:.5'` que convive en la misma línea con un badge de
    # cancelada es legítimo: ahí quien difumina es «ya pasó», que es su dueño.
    if _re.search(r"_cancell?ed[^?\n]{0,40}\?[^:\n]{0,60}opacity:", _prog):
        _errs.append('una función cancelada vuelve a difuminarse en programa.js: el '
                     'difuminado ya significa «ya pasó» y no puede decir dos cosas')

    if _errs:
        fail(check, '; '.join(_errs[:3]))
    else:
        ok(check, 'el badge se ancla a la retícula y cancelada se dice en gris, no difuminada')
except Exception as _e:
    warn(check, f'no se pudo verificar cancelada-no-difumina: {_e}')

def _re_fecha(k):
    """¿La clave de día es una fecha ISO? Leviza y otros legacy usan rótulos
    ('DOM 17'), y ahí el concepto de «día que falta» no aplica."""
    import re as _r
    return bool(_r.fullmatch(r'\d{4}-\d{2}-\d{2}', str(k)))

# ── [calendario-sin-huecos] el día existe aunque esté vacío ───────────────────
# Juan, 24 ago 2026: «el día debería existir, vacío. No hay programación pero el
# día existe. Menos conflictos, más claridad».
#
# CineAutopsia corre del 21 al 29 de agosto y su calendario NO declaraba el 24.
# Con el festival EN CURSO eso hacía que «Hoy» abriera el VIE 21 —ya pasado— y
# «Mañana» el SÁB 29: `findIndex` del día de hoy daba -1 y los fallbacks caían a
# los extremos del array (arreglado aparte, pero el dato era la causa).
#
# La convención ya existía y nadie la había escrito: Tercer Tiempo declara SIETE
# días con DOS vacíos (14 y 19 jul) y cero huecos; FICDEH tampoco tiene huecos.
# CineAutopsia fue la excepción. Un día vacío declarado se atenúa solo y no
# rompe nada —`dayFullyPassed` ya tiene su caso explícito—; un día AUSENTE deja
# un agujero por el que se cuela la aritmética de índices.
check = 'calendario-sin-huecos'
try:
    import json as _json, glob as _glob, os as _os
    from datetime import date as _date, timedelta as _td
    _errs = []
    for _p in sorted(_glob.glob('festivals/*.json')):
        try:
            _d = _json.load(open(_p, encoding='utf-8'))
        except Exception:
            continue
        _keys = [k for k in (_d.get('dayKeys') or []) if _re_fecha(k)]
        if len(_keys) < 2:
            continue
        try:
            _ini = _date.fromisoformat(_keys[0]); _fin = _date.fromisoformat(_keys[-1])
        except ValueError:
            continue
        _esperados, _x = [], _ini
        while _x <= _fin:
            _esperados.append(_x.isoformat()); _x += _td(days=1)
        _faltan = [k for k in _esperados if k not in _keys]
        if _faltan:
            _errs.append(f'{_os.path.basename(_p)}: el calendario salta {len(_faltan)} día(s) '
                         f'({", ".join(_faltan[:3])}). Un día sin programación se DECLARA vacío, '
                         'no se omite — si no, «Hoy» cae en un día que ya pasó')
    if _errs:
        fail(check, '; '.join(_errs[:3]))
    else:
        ok(check, 'ningún festival salta días: los vacíos se declaran')
except Exception as _e:
    warn(check, f'no se pudo verificar calendario-sin-huecos: {_e}')

# ── [calendario-entero] un día que se dibuja tiene que existir para el reloj ───
# Juan, 23 ago 2026: «CineAutopsia no marcó el Vie 21 como pasado, sigue vivo».
# La tira de días se arma con `dayKeys` —que el JSON PISA, porque es contenido—
# pero el reloj lee `FESTIVAL_DATES` (= `festivalDates`), que estaba archivado
# como IDENTIDAD y por tanto el JSON solo podía rellenarlo si config lo tenía
# vacío. El calendario quedó partido en dos dueños: 8 días dibujados, 4
# conocidos. `dayFullyPassed` corta en seco con `if(!dateStr) return false`, así
# que los cuatro huérfanos no se atenuaban NUNCA, sus funciones no contaban como
# pasadas, y `todayDay` habría fallado el 25/26/27 con el festival en curso.
# La regla que faltaba: todo día que se dibuja tiene que tener fecha. Este
# guardián la exige en las DOS fuentes, porque el bug no vivía en ninguna de las
# dos por separado — vivía en que no coincidían.
check = 'calendario-entero'
try:
    import re as _re, json as _json, glob as _glob, os as _os
    _errs = []
    _cfg = open('src/config.js', encoding='utf-8').read()
    for _m in _re.finditer(r"'([a-zA-Z0-9]+)':\s*\{(.*?)\n  \},", _cfg, _re.S):
        _fid, _body = _m.group(1), _m.group(2)
        _dk = _re.search(r"dayKeys:\[(.*?)\]", _body, _re.S)
        _fd = _re.search(r"festivalDates:\{(.*?)\}", _body, _re.S)
        if not _dk or not _fd:
            continue
        _keys = set(_re.findall(r"'([^']+)'", _dk.group(1)))
        _dates = set(_re.findall(r"'([^']+)'\s*:", _fd.group(1)))
        _huerf = _keys - _dates
        if _huerf:
            _errs.append(f'{_fid}: {len(_huerf)} día(s) en dayKeys sin fecha en festivalDates '
                         f'({", ".join(sorted(_huerf)[:3])}) — se dibujan pero el reloj no los ve')
    for _p in sorted(_glob.glob('festivals/*.json')):
        try:
            _d = _json.load(open(_p, encoding='utf-8'))
        except Exception:
            continue
        _keys = set(_d.get('dayKeys') or [])
        _dates = set((_d.get('festivalDates') or {}).keys())
        if not _keys or not _dates:
            continue
        _huerf = _keys - _dates
        if _huerf:
            _errs.append(f'{_os.path.basename(_p)}: {len(_huerf)} día(s) en dayKeys sin fecha '
                         f'en festivalDates ({", ".join(sorted(_huerf)[:3])})')
        # ── La mitad que SÍ habría cazado el bug ──────────────────────────────
        # Dentro de config el calendario cuadraba, y dentro del JSON también. Lo
        # que no cuadraba era una fuente contra la otra, y ahí no miraba nadie.
        # El apareo replica el del loader: 'cineautopsia2026' → cineautopsia-2026.
        _fid = _os.path.basename(_p)[:-5].replace('-', '')
        _cm = _re.search(r"'" + _re.escape(_fid) + r"':\s*\{(.*?)\n  \},", _cfg, _re.S)
        if not _cm:
            continue
        _cfd = _re.search(r"festivalDates:\{(.*?)\}", _cm.group(1), _re.S)
        if not _cfd:
            continue
        _cdates = set(_re.findall(r"'([^']+)'\s*:", _cfd.group(1)))
        if _cdates != _dates:
            _solo_json = sorted(_dates - _cdates)
            _errs.append(f'{_fid}: el calendario NO coincide entre config ({len(_cdates)} días) '
                         f'y su JSON ({len(_dates)} días)'
                         + (f' — el JSON tiene además {", ".join(_solo_json[:3])}' if _solo_json else '')
                         + '. El dueño es el JSON: config quedó viejo y hay que regenerarlo')
    # Y la clasificación en sí: si `festivalDates` vuelve a ser IDENTIDAD, el JSON
    # deja de poder corregir un config viejo y el calendario se parte otra vez —
    # sin que ningún dato quede mal, que es lo que lo hizo invisible la primera vez.
    _ld = open('src/controller/loader.js', encoding='utf-8').read()
    _ident = _re.search(r'_identFields\s*=\s*\[(.*?)\]', _ld, _re.S)
    if _ident and 'festivalDates' in _ident.group(1):
        _errs.append('festivalDates volvió a _identFields: el JSON ya no puede corregir un '
                     'config viejo y el calendario se vuelve a partir en dos dueños')

    # ── El ORDEN, que es lo que de verdad rompía ──────────────────────────────
    # `dayFullyPassed` lee FESTIVAL_DATES y FILMS. Los dos se publican en el
    # `state.batchUpdate` del loader. Preguntarle ANTES —como hacía el DOM build
    # de la tira— es preguntarle por el festival anterior: devolvía false por
    # `if(!dateStr)` y NINGÚN día se atenuaba, en ningún festival, nunca. El
    # comentario del loader ya avisaba de FESTIVAL_END y aun así se coló, porque
    # nadie miró la OTRA cosa que la función lee primero.
    # El ancla es la LÍNEA QUE PUBLICA EL CALENDARIO, no `state.batchUpdate` a
    # secas: hay dos batchUpdate en el loader y el primero (transition+clear) va
    # ANTES de la tira, así que anclar ahí daba un chequeo que no medía nada —
    # pasaba en verde con el bug puesto. Lo cacé mutando; sin mutar, habría
    # quedado un guardián decorativo.
    _bu = _ld.find('FESTIVAL_DATES: cfg.festivalDates')
    if _bu < 0:
        _errs.append('no encuentro dónde se publica FESTIVAL_DATES en loader.js: '
                     'no puedo verificar el orden')
    else:
        for _c in _re.finditer(r'dayFullyPassed\s*\(', _ld):
            _linea = _ld[_ld.rfind('\n', 0, _c.start()) + 1:_c.start()]
            if _linea.lstrip().startswith(('//', '*')) or 'import' in _linea:
                continue
            if _c.start() < _bu:
                _n = _ld[:_c.start()].count('\n') + 1
                _errs.append(f'loader.js:{_n} pregunta dayFullyPassed antes de que se publique '
                             'el calendario: ahí FESTIVAL_DATES y FILMS son todavía los del '
                             'festival anterior, y la respuesta es siempre false')
                break

    if _errs:
        fail(check, '; '.join(_errs[:3]))
    else:
        ok(check, 'todo día dibujable tiene fecha, y el calendario tiene un solo dueño')
except Exception as _e:
    warn(check, f'no se pudo verificar calendario-entero: {_e}')

# ── [aplazado-caduca] un aplazado se va a pasados, pero sigue siendo aplazado ──
# Juan, 23 ago 2026: «FICMA hace ruido donde está». Un aplazado nunca contaba
# como pasado —deliberado: cuando FICMA se aplazó por el terremoto era noticia
# viva y esconderlo habría tapado justo lo que había que leer— pero esa razón
# CADUCA: pasadas sus fechas anunciadas es ruido en la zona de los vigentes.
#
# La bisagra vive en el RIEL (`_postponedElapsed`), no en el clasificador. Y ahí
# está la tentación que este guardián existe para frenar: «simplificar» haciendo
# que `_classifyFestival` devuelva 'past' para un aplazado con fechas vencidas.
# Se vería idéntico en el riel y rompería en silencio todo lo que el estado
# aplazado protege — que no cuente como en curso, que no se preseleccione, que
# su plan no se rehidrate, que su banner siga explicando por qué no hay festival.
# Eso es el bug del sismo otra vez, y no se ve hasta que alguien abre la app.
check = 'aplazado-caduca'
try:
    import re as _re
    _c = open('src/view/components.js', encoding='utf-8').read()
    _errs = []

    if 'function _postponedElapsed' not in _c:
        _errs.append('falta _postponedElapsed: la bisagra que manda un aplazado vencido a pasados')
    else:
        _m = _re.search(r'function _postponedElapsed\(cfg\)\{(.*?)\n\}', _c, _re.S)
        _body = _m.group(1) if _m else ''
        if 'festivalEndStr' not in _body:
            _errs.append('_postponedElapsed no mira festivalEndStr — la bisagra es la fecha '
                         'que el festival había anunciado, no otra cosa')

    # El clasificador NO puede aprender la bisagra: ahí rompería en silencio.
    _cl = _re.search(r'export function _classifyFestival\(cfg\)\{(.*?)\n\}', _c, _re.S)
    if not _cl:
        _errs.append('no encuentro _classifyFestival')
    else:
        _cb = _cl.group(1)
        if '_postponedElapsed' in _cb:
            _errs.append('_classifyFestival llama a _postponedElapsed: un aplazado dejaría de '
                         'ser aplazado y perdería sus protecciones (preselección, punto verde, '
                         'banner). La bisagra es de PRESENTACIÓN, no de estado')
        if not _re.search(r"kind===?'postponed'\s*\)\s*return\s*'postponed'", _cb.replace('"', "'")):
            _errs.append("_classifyFestival dejó de devolver 'postponed' para un aplazado")

    # Y alguien tiene que USARLA: una bisagra que nadie llama existe y no hace
    # nada. Se cuentan las referencias fuera de su propia definición — partir el
    # archivo por el nombre de la función me dio el trozo equivocado y el chequeo
    # falló sobre código correcto.
    _usos = len(_re.findall(r'_postponedElapsed\s*\(', _c)) - 1  # -1: la definición
    if _usos < 2:
        _errs.append(f'_postponedElapsed se usa {_usos} vez/veces: hacen falta las dos '
                     '—el orden (_sortFestivals) y la partición del riel—')

    if _errs:
        fail(check, '; '.join(_errs[:3]))
    else:
        ok(check, 'el aplazado vencido baja a pasados sin dejar de ser aplazado')
except Exception as _e:
    warn(check, f'no se pudo verificar aplazado-caduca: {_e}')

# ── [icono-texto] un botón con icono Y texto se alinea, o el icono flota ──────
# Juan, 18 ago 2026: el «+» de «Agendar» iba 3px más alto que la palabra. La
# causa: .excl-include-btn no tenía display:inline-flex ni align-items:center,
# así que el SVG se apoyaba en la línea BASE del texto en vez de centrarse con
# él. [button-canon] no lo vio porque mira color, fondo y peso — nunca miró
# geometría interna. Este chequeo cierra ese hueco: si el markup pone un ICONS.x
# SEGUIDO DE TEXTO dentro de un botón, su regla CSS debe alinearlos. Los
# contenedores de icono SOLO (chevrons, cierres) no entran: no hay nada que
# alinear con nada.
check = 'icono-texto'
try:
    import re as _re, glob as _glob
    _html = open('index.html', encoding='utf-8').read()
    _src = ''
    for _f in _glob.glob('src/**/*.js', recursive=True):
        _src += open(_f, encoding='utf-8').read()
    # markup: class="… X …" … > ${ICONS.algo} <algo que NO cierra el tag>
    _con_texto = set()
    # SOLO elementos <button>: una fila de texto con icono se alinea por su
    # cuenta (line-height, vertical-align) y no es lo que rompe aquí.
    for _m in _re.finditer(r'<button[^>]*class="([^"]*)"[^>]*>\s*\$\{ICONS\.\w+\}\s*([^<]{2,40})', _src):
        _resto = _m.group(2).strip()
        if not _resto or _resto.startswith('</'):
            continue  # icono solo
        for _c in _m.group(1).split():
            if '${' in _c:
                continue
            _con_texto.add(_c)
    _errs = []
    for _c in sorted(_con_texto):
        _r = _re.search(r'^\.' + _re.escape(_c) + r'\{([^}]*)\}', _html, _re.M)
        if not _r:
            continue
        _b = _r.group(1)
        if 'flex' not in _b or 'align-items:center' not in _b:
            _errs.append(f'.{_c} lleva icono+texto sin alinear (falta inline-flex + align-items:center)')
    if _errs:
        fail(check, '; '.join(_errs[:5]))
    else:
        ok(check, f'{len(_con_texto)} botones con icono+texto, todos alineados')
except Exception as _e:
    warn(check, f'no se pudo verificar icono-texto: {_e}')

# ── [dato-linea] la línea de dato tiene UN dueño; la familia no crece ─────────
# Auditoría 18 ago 2026: la app tenía 89 clases distintas de «texto pequeño gris»
# (.hint, .cnt-line, .excl-reason, .plist-meta, .suggestion-meta…) — ninguna era
# dueña, así que cada pantalla inventaba su tamaño y su ritmo, y las líneas se
# veían sueltas. Nace .dato-linea (t-base, ritmo sp-1) como canon. Este guardián
# NO exige migrar las 89 de golpe: congela el número para que nadie sume la 90
# sin decidirlo, y verifica que el canon siga existiendo con su anatomía.
check = 'dato-linea'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    _errs = []
    # 1) el canon existe y conserva su anatomía (t-base + ritmo entre hermanas)
    _canon = _re.search(r'^\.dato-linea\{([^}]*)\}', _html, _re.M)
    if not _canon:
        _errs.append('.dato-linea no existe — el canon de línea de dato desapareció')
    else:
        _body = _canon.group(1)
        if 'font-size:var(--t-base)' not in _body:
            _errs.append('.dato-linea sin t-base (a 11px las líneas se leen «pequeñas»)')
        if not _re.search(r'^\.dato-linea\+\.dato-linea\{[^}]*margin-top:var\(--sp-1\)', _html, _re.M):
            _errs.append('.dato-linea perdió su ritmo sp-1 entre hermanas')
    # 2) la familia de líneas grises sueltas no crece
    _fam = 0
    for _m in _re.finditer(r'^(\.[a-z0-9-]+)\{([^}]*)\}', _html, _re.M):
        _b = _m.group(2)
        # el canon NO es una variante de sí mismo (se contaba y disparaba solo)
        if _m.group(1) == '.dato-linea':
            continue
        if 'font-size' not in _b or 'background' in _b:
            continue
        if _re.search(r'font-size:var\(--t-(xs|sm|label|caption|base)\)', _b) and \
           _re.search(r'color:var\(--(gray|gray2|white-60|white-40)\)', _b):
            _fam += 1
    # 88 heredadas + .diary-full (nombre completo bajo la sigla en la TAPA del
    # Diario: tipografía de bloque de título, no una línea de dato) + .palm-cap
    # (pie de afiche del palmarés: el nombre DEBAJO de una imagen, en el riel y
    # en las menciones — no es una línea de dato en una ficha, y usarla como tal
    # la ataría a t-base, que a 62px de ancho no cabe). Baja cuando se migren
    # las heredadas.
    # Techo PEGADO a la familia real (auditoría 25 ago, lote 2): a 90 con la
    # familia en 89, la variante #90 entraba sin ruido. Un techo con holgura es
    # un guardián dormido — si migrás una heredada, bajalo otra vez.
    # 88 (2 sep 2026): la línea «día · hora» de plan-confirm y prio-limit pasó a
    # tener UN solo bloque que declara las dos — una hermana menos suelta, no una
    # migración a .dato-linea. El techo baja con ella; el propio guardián lo pide.
    _TECHO = 88
    if _fam > _TECHO:
        _errs.append(f'familia de líneas de texto gris: {_fam} > techo {_TECHO} — '
                     f'usá .dato-linea en vez de crear otra variante (o bajá el techo si migraste)')
    if _errs:
        fail(check, '; '.join(_errs))
    else:
        ok(check, f'canon vivo (t-base + ritmo sp-1) y familia en {_fam} (techo {_TECHO})')
except Exception as _e:
    warn(check, f'no se pudo verificar dato-linea: {_e}')

# ── [modal-orden] el botón de escape va SIEMPRE último ───────────────────────
# Hallazgo de Juan (2 sep 2026), medido con rects a 390x844: «SACAR DE MI PLAN»
# ponía Sacar arriba (y=423) y Cancelar abajo (y=471); «¿REEMPLAZAR FUNCIÓN?»
# los ponía al revés (Cancelar y=460, «Sí, reemplazar» y=497). En móvil el
# pulgar aprende una posición, y acá cambiaba según el modal.
# `.conflict-modal-btns` es `flex-direction:column`, así que el orden del DOM ES
# el orden vertical: basta leerlo. Y con Cancelar último, el toque accidental
# más probable —el de abajo, donde descansa el pulgar— es el inofensivo.
check = 'modal-orden'
try:
    import re as _re, glob as _glob
    _mal = []
    for _f in _glob.glob('src/**/*.js', recursive=True):
        _src = open(_f, encoding='utf-8').read()
        for _m in _re.finditer(r'conflict-modal-btns"?>(.*?)</div>', _src, _re.S):
            _btns = _re.findall(r'conflict-modal-btn ([a-z$\{\}]+)"', _m.group(1))
            if not _btns:
                continue
            if 'cancel' in _btns and _btns[-1] != 'cancel':
                _mal.append(f'{_f}: {" → ".join(_btns)}')
    if _mal:
        fail(check, 'el botón de escape no va último — el pulgar aprende una '
                    'posición y esta cambia según el modal: ' + '; '.join(_mal))
    else:
        ok(check, 'en todos los modales el escape va último')
except Exception as _e:
    warn(check, f'no se pudo verificar modal-orden: {_e}')

# ── [star-semantics] la estrella es CALIFICACIÓN; prioridad = bookmark ─────────
# Decisión Juan 18 jul 2026: ★/ICONS.star SOLO para rating (convención cine);
# prioridad usa ICONS.bookmark. Una línea de PRIORIDAD (togglePriority/
# togglePelPrio/cta_priorizar/lbl_prioridades) con ICONS.star, starFill o ★
# reintroduce la colisión que confundía prioridad con calificación.
check = 'star-semantics'
try:
    import glob as _glob
    _hits = []
    _PRIO = ('togglePriority', 'togglePelPrio', 'cta_priorizar', 'cta_priorizada',
             'lbl_prioridades', 'toast_priorizada', 'prio_stale_banner', 'lbl_prio_corto',
             'toast_prioridad_quitada')
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        for _i, _ln in enumerate(open(_sf, encoding='utf-8').read().splitlines(), 1):
            if _ln.strip().startswith('//') or _ln.strip().startswith('*'):
                continue
            if any(_p in _ln for _p in _PRIO) and ('ICONS.star' in _ln or '★' in _ln):
                _hits.append(f'{_sf}:{_i}')
    if _hits:
        fail(check, 'estrella en contexto de PRIORIDAD (usar ICONS.bookmark): ' + '; '.join(_hits[:6]))
    else:
        ok(check, 'estrella reservada a calificación; prioridad con bookmark')
except Exception as _e:
    warn(check, f'no se pudo verificar star-semantics: {_e}')

# ── [icon-single-source] glifos migrados no reaparecen inline en view/controller ─
# Auditoría iconos 18 jul: todo glifo de UI sale de ICONS (components.js). Estos
# paths ya se migraron; un <svg> inline con ellos fuera de components.js = copia
# reintroducida (la fuente diverge). Excepciones legítimas (NO en esta lista):
# starSVG/rating (polígono estrella con half-fill), LB_SVG (logo marca),
# generadores de póster — todos en components.js o con su propia identidad.
check = 'icon-single-source'
try:
    import glob as _glob
    _SIGS = {
        'chevronD': 'M19.5 8.25l-7.5 7.5-7.5-7.5',
        'clock': 'polyline points="12 6 12 12 16 14"',
        'pin': 'M15 10.5a3 3 0 11-6 0',
        'alert': 'M12 9v3.75m-9.303',
        'moon': 'M21.752 15.002',
        'x-close': 'M6 18L18 6M6 6l12 12',
        'check-glyph': 'M4.5 12.75l6 6 9-13.5',
    }
    _hits = []
    for _sf in _glob.glob('src/view/*.js') + _glob.glob('src/controller/*.js'):
        if _sf.endswith('components.js'):
            continue
        _c = open(_sf, encoding='utf-8').read()
        for _i, _ln in enumerate(_c.splitlines(), 1):
            if _ln.strip().startswith('//'):
                continue
            if '<svg' in _ln:
                for _name, _sig in _SIGS.items():
                    if _sig in _ln:
                        _hits.append(f'{_sf}:{_i} {_name} inline (usar ICONS)')
    if _hits:
        fail(check, 'glifo migrado reintroducido inline: ' + '; '.join(_hits[:6]))
    else:
        ok(check, 'glifos de ICONS no duplicados inline en view/controller')
except Exception as _e:
    warn(check, f'no se pudo verificar icon-single-source: {_e}')

# ── [country-flags] si hay país, hay bandera (regla Juan 18 jul 2026) ─────────
# El bug Voces del Territorio: countryToFlags partía solo por "/" y el string con
# comas caía al globo 🌍. Este guardián evita la recaída a nivel de DATOS.
#
# Ya no lee una tabla escrita a mano: usa lib.banderas(), el MISMO motor y la
# MISMA tabla generada que el app (src/domain/banderas.js sobre paises.js). Antes
# comparaba contra un literal del controlador con reglas propias, y eso era
# justamente el fallo que perseguía: la tabla del app decía «Países Bajos» y
# Cinemancia escribió «Países bajos», así que el guardián daba verde y la ficha
# de «Koki, Ciao» mostraba un globo, con el festival en curso (Juan, 4 sep 2026).
#
# Y mira TODOS los festivales, no solo los vivos: un archivado se sigue abriendo
# desde el splash, y la lista de vivos ya envejeció una vez.
check = 'country-flags'
try:
    import glob as _g2, json as _json, sys as _sys
    _sys.path.insert(0, 'pipeline')
    import lib as _lib
    # «Varios», «Iberoamérica», la URSS: no llevan bandera A PROPÓSITO, y están
    # declaradas en el generador. Perseguirlas sería pedir que alguien invente
    # una bandera para un Estado que no existe.
    _SINB = set(_json.load(open('pipeline/paises.json', encoding='utf-8'))['sin_bandera'])
    _declarado = lambda _c: all(_lib.norm(_x) in _SINB or not _lib.norm(_x)
                                for _x in __import__('re').split(r'[,/()]', _c))
    # Una bandera son DOS «regional indicator». Un número impar es media
    # bandera: se dibuja como una letra en un recuadro. Lo escribí yo mismo hoy
    # derivando banderas de un film_list, iterando el string carácter a carácter
    # en vez de por pares — «🇨🇴🇨🇺» salió «🇨🇴🇺». No rompe nada y no da error.
    _IND = __import__('re').compile('[\U0001F1E6-\U0001F1FF]')
    _bad, _mudos, _rotas = [], [], []
    for _af in sorted(_g2.glob('festivals/*.json')):
        _fid = _af.split('/')[-1]
        try:
            _d = _json.load(open(_af, encoding='utf-8'))
        except Exception:
            continue
        _vistos = set()
        def _walk_films(_films):
            for _f in _films or []:
                _c = (_f.get('country') or '').strip()
                # SIN el `and not flags`. Ese atajo daba por buena la obra que ya
                # traía bandera en el dato, y hay superficies que NO la usan: la
                # ficha de un corto la vuelve a derivar del país (`data-cc`). El
                # país tiene que mapear AUNQUE la bandera ya esté; si no, el
                # guardián verde y el globo en pantalla conviven.
                if _c and _c not in _vistos and not _lib.banderas(_c) and not _declarado(_c):
                    _vistos.add(_c)
                    _bad.append(f"{_fid}: '{_f.get('title','?')[:30]}' país sin bandera: {_c}")
                _fl = _f.get('flags')
                if isinstance(_fl, str) and len(_IND.findall(_fl)) % 2:
                    _rotas.append(f"{_fid}: '{_f.get('title','?')[:30]}' flags={_fl!r}")
                _walk_films(_f.get('film_list'))
        _walk_films(_d.get('films'))
        # SEGUNDA MITAD. Lo de arriba comprueba que el país SE PUEDA mapear; no
        # que la bandera EXISTA en el dato. FICDEH pasó en verde todo el festival
        # con 415 films mostrando su país y ninguna bandera: los países estaban
        # mapeados y el pipeline nunca emitió `flags`, que es lo único que pinta
        # la ficha (`flagFmt(f.flags)`, sin derivar). Un guardián que verifica que
        # algo SE PUEDA hacer no verifica que se haya hecho (Juan, 13 ago 2026).
        _cc = [f for f in (_d.get('films') or []) if (f.get('country') or '').strip()]
        _sin = [f for f in _cc if not f.get('flags')]
        if _cc and len(_sin) == len(_cc):
            _mudos.append(f'{_fid}: {len(_cc)} films con país y NINGUNO con flags')
    if _rotas:
        fail(check, 'bandera partida por la mitad (indicador suelto): ' + '; '.join(_rotas[:5]))
    elif _bad:
        fail(check, 'país que saldría con globo (mapear en scripts/generate-paises.js '
                    'o declararlo sin bandera): ' + '; '.join(_bad[:6]))
    elif _mudos:
        fail(check, 'festival que muestra país sin una sola bandera: ' + '; '.join(_mudos))
    else:
        ok(check, 'todo país de los 18 festivales produce bandera (nunca globo)')
except Exception as _e:
    fail(check, f'no se pudo verificar country-flags: {_e}')

# ── [paises-generados] la tabla de países no se toca a mano ───────────────────
# Había DOS tablas escritas a mano —_COUNTRY_FLAGS en el app y BANDERAS en
# lib.py— y divergieron en todo: contenido, normalización y hasta el modo de
# partir un string. Ahora se generan las dos de scripts/generate-paises.js. Este
# guardián comprueba que sigan siendo lo que el generador produce: sin él, la
# fuente única dura hasta el primer arreglo apurado a mano.
check = 'paises-generados'
try:
    import subprocess as _sp
    _r = _sp.run(['node', 'scripts/generate-paises.js', '--check'],
                 capture_output=True, text=True, timeout=60)
    if _r.returncode:
        fail(check, (_r.stderr or _r.stdout).strip().replace('\n', ' · ')[:300])
    else:
        ok(check, _r.stdout.strip().lstrip('✓ '))
except FileNotFoundError:
    warn(check, 'node no disponible en este entorno')
except Exception as _e:
    fail(check, f'no se pudo verificar paises-generados: {_e}')

# ── [banderas-paridad] los dos motores dan LO MISMO ───────────────────────────
# El algoritmo está escrito dos veces por fuerza —Python en el pipeline, JS en el
# app— y es exactamente ahí donde nacen estos bugs: mismo dato, dos respuestas.
# La tabla ya es única; esto comprueba lo otro, que se lea igual. Se prueba sobre
# los países REALES del repo más los casos que alguna vez se rompieron.
check = 'banderas-paridad'
try:
    import glob as _g3, json as _json3, subprocess as _sp3, sys as _sys3
    _sys3.path.insert(0, 'pipeline')
    import lib as _lib3
    _toks = set()
    for _af in sorted(_g3.glob('festivals/*.json')):
        try:
            _d = _json3.load(open(_af, encoding='utf-8'))
        except Exception:
            continue
        def _w(_o):
            if isinstance(_o, dict):
                for _k, _v in _o.items():
                    if _k.startswith('_'):
                        continue
                    if _k == 'country' and isinstance(_v, str) and _v.strip():
                        _toks.add(_v.strip())
                    else:
                        _w(_v)
            elif isinstance(_o, list):
                for _x in _o:
                    _w(_x)
        _w(_d)
    _toks |= {'Antigua y Barbuda', 'Guinea-Bissau', 'Colombia y México', 'Países bajos',
              'España (Austria)', 'Rep. Dominicana', 'URSS', 'Varios', ''}
    _lista = sorted(_toks)
    _js = ('const {countryToFlags}=await import("./src/domain/banderas.js");'
           'const t=JSON.parse(process.argv[1]);'
           'console.log(JSON.stringify(t.map(x=>countryToFlags(x))));')
    _r = _sp3.run(['node', '--input-type=module', '-e', _js, _json3.dumps(_lista)],
                  capture_output=True, text=True, timeout=60)
    if _r.returncode:
        raise RuntimeError((_r.stderr or '?').strip()[:200])
    _des = _json3.loads(_r.stdout)
    # El app pinta 🌍 donde el pipeline devuelve vacío: es el mismo veredicto.
    _dif = [f'«{t}» pipeline={p or "(vacío)"} app={a}'
            for t, p, a in zip(_lista, [_lib3.banderas(x) for x in _lista], _des)
            if (p or '🌍') != a]
    if _dif:
        fail(check, f'{len(_dif)} país(es) con distinta respuesta según el motor: '
                    + '; '.join(_dif[:5]))
    else:
        ok(check, f'los dos motores coinciden en los {len(_lista)} países del repo')
except FileNotFoundError:
    warn(check, 'node no disponible en este entorno')
except Exception as _e:
    fail(check, f'no se pudo verificar banderas-paridad: {_e}')

# ── [poster-radio-unico] toda superficie de póster usa var(--r-poster) ────────
# El póster se ve IGUAL en toda la app. Hasta ago 2026 convivían TRES radios
# —12px, 8px y 4px— sin razón de diseño detrás: deriva pura, 16 declaraciones
# repartidas en 2000 líneas de CSS. Nadie las eligió; se fueron copiando.
# El radio es proporcional (--r-poster, clamp elíptico) justamente porque el rango
# de tamaños va de 32px a 96px: un valor fijo no puede servir a los dos extremos.
# Un radio suelto no rompe nada y no da error — por eso hace falta el guardián.
#
# Se juzga por NOMBRE de selector (poster/thumb): un póster nuevo se va a llamar
# así. Los overlays que van ENCIMA del póster —badges, checks— no son superficie
# de imagen y llevan el radio de su propio componente; van en la excepción, con
# nombre, para que agregar uno sea una decisión y no un descuido.
check = 'poster-radio-unico'
try:
    _html = open('index.html', encoding='utf-8').read()
    # Encima del póster, no el póster: conservan su radio propio.
    # La boleta con fotograma (31 oct) lleva DENTRO un marco de foto y las
    # muescas del troquel: son piezas del dibujo, no la superficie del póster.
    _ENCIMA = {'.poster-now', '.poster-past-badge',
               '.poster-ed .edb-foto', '.poster-ed .edb-muesca'}
    _malos = []
    # Hueco cazado el 18 ago: la regex exigía que el selector EMPEZARA con
    # punto, así que «#ag-result .lb-poster{border-radius:var(--r-sm)}» pasaba
    # en verde con 4px mientras el resto de la app usaba el radio proporcional.
    # Un guardián que solo mira la puerta de adelante no es un guardián.
    for _m in re.finditer(r'^([#.][a-zA-Z0-9_.\-]+(?: +[.#][a-zA-Z0-9_.\-]+)*)\{([^}]*)\}', _html, re.M):
        if not re.search(r'(poster|thumb|keyart|palm-(ka|po)|strip-p|sm-art|splash-card-(tpl|art))(?![\w-]*-sheet)', _m.group(1)):
            continue
        _sel, _cuerpo = _m.group(1), _m.group(2)
        if _sel in _ENCIMA:
            continue
        _br = re.search(r'border-radius:([^;}]+)', _cuerpo)
        if not _br:
            continue
        _val = _br.group(1).strip()
        if _val != 'var(--r-poster)':
            _linea = _html[:_m.start()].count('\n') + 1
            _malos.append(f'{_sel} (L{_linea}): {_val}')
    # 2 ene 2027: la lista de Programa llevaba el radio escrito en el style= de
    # helpers.js y este guardián solo leía el CSS. Ninguna <img> trae radio propio.
    import glob as _glob
    for _js in sorted(_glob.glob('src/**/*.js', recursive=True)):
        for _m in re.finditer(r'<img[^>]*?border-radius:([^;"]+)', open(_js, encoding='utf-8').read()):
            if _m.group(1).strip() != 'var(--r-poster)':
                _malos.append(f'<img> en {_js}: {_m.group(1).strip()}')
    if _malos:
        fail(check, 'superficie(s) de póster con radio propio en vez de var(--r-poster): '
                    + ' · '.join(_malos[:5]) + (f' +{len(_malos)-5} más' if len(_malos) > 5 else ''))
    else:
        _n = len(re.findall(r'border-radius:var\(--r-poster\)', _html))
        ok(check, f'{_n} superficies de póster con el mismo radio proporcional')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-radio-unico: {_e}')

# ── [poster-single-owner] decisión y marco editorial SOLO en view/helpers.js ──
# posterModel/posterParts (films) e itemPosterParts (obras) son los ÚNICOS dueños
# de la decisión editorial-vs-imagen y del marco. Si _isEditorialPoster( o
# editorialFrame( aparece en otro módulo de src/, alguien re-derivó la decisión
# a mano — el patrón que causó 7 copias divergentes del marco (jul 2026).
check = 'poster-single-owner'
try:
    import glob as _glob
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        if _sf.endswith('view/helpers.js'):
            continue
        _c = open(_sf, encoding='utf-8').read()
        for _tok in ('_isEditorialPoster(', 'editorialFrame('):
            for _i, _ln in enumerate(_c.splitlines(), 1):
                if _tok in _ln and not _ln.strip().startswith('//') and 'import' not in _ln:
                    _off.append(f"{_sf}:{_i} {_tok[:-1]}")
    if _off:
        fail(check, 'decisión/marco editorial fuera de la fuente única (usar posterParts/itemPosterParts): ' + '; '.join(_off[:6]))
    else:
        ok(check, 'decisión y marco editorial construidos solo en view/helpers.js')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-single-owner: {_e}')

# ── [avisos-en-banda] los avisos que MATIZAN viven en la banda AVISOS ─────────
# Q&A, programa e inscripción vivían DENTRO del bloque de FUNCIÓN y competían con el
# día, la hora y la sede (y "función" aparecía 3 veces en 4 líneas). Ahora tienen
# banda propia, construida por _avisosBand — dueño único. Un .meta-banner-label
# suelto en las fichas significa que alguien volvió a colgar un aviso fuera.
# Excepción legítima: el banner de entradas de festival mixto (lleva enlace, no es
# un matiz de la función) y el notice-banner-row de cancelada/reprogramada, que va
# DENTRO de FUNCIÓN porque la invalida.
check = 'avisos-en-banda'
try:
    # TODO src/, no solo sheets-controller (auditoría 25 ago, lote 2): el mismo
    # rótulo prohibido plantado en agenda.js pasaba en verde. Nada legítimo emite
    # esta clase — cero riesgo de auto-acusación.
    _bad = []
    for _r_ab, _d_ab, _fs_ab in os.walk('src'):
        for _f_ab in _fs_ab:
            if not _f_ab.endswith('.js'): continue
            _p_ab = os.path.join(_r_ab, _f_ab)
            for i, ln in enumerate(open(_p_ab, encoding='utf-8').read().splitlines(), 1):
                if 'meta-banner-label' in ln and not ln.strip().startswith('//'):
                    _bad.append(f'{_p_ab}:{i}')
    if _bad:
        fail(check, 'aviso con rótulo fuera de la banda AVISOS (usar _avisosBand): '
             + ', '.join(_bad[:5]))
    else:
        ok(check, 'los avisos que matizan la función se construyen solo en _avisosBand')
except Exception as _e:
    warn(check, f'no se pudo verificar avisos-en-banda: {_e}')

# ── [aviso-sin-caja] ningún aviso lleva recuadro sobre el texto ────────────────
# Regla de Juan (29 jul 2026): un aviso es una NOTA al margen, no una tarjeta. El
# recuadro competía con las superficies reales (sec-hdr, filas de función) y pesaba
# más que su contenido. Se quitó de .meta-banner, .notice-banner-row, .prio-stale y
# .notice-detail-*. La PASTILLA del badge sí se queda: ahí el fondo ES el componente,
# no una caja alrededor de un texto.
check = 'aviso-sin-caja'
try:
    import re as _re
    _html = open('index.html', encoding='utf-8').read()
    # .cta-ctx-c entra el 26 ago: vivía DENTRO de .mplan-wrap, que ya es el
    # contenedor con su borde y su radio, y dibujaba una segunda caja anidada.
    # Se escapó de la regla porque este guardián vigila selectores POR NOMBRE.
    _AVISOS = ('.meta-banner{', '.notice-banner-row{', '.prio-stale{',
               '.notice-detail-amber{', '.notice-detail-green{', '.cta-ctx-c{')
    _off = []
    for _sel in _AVISOS:
        _i = _html.find(_sel)
        if _i < 0:
            continue
        _body = _html[_i + len(_sel):_html.index('}', _i)]
        # POR VALOR, no por nombre de propiedad (26 ago): buscar 'background' a
        # secas marcaba `background:none` —que es justo la AUSENCIA de caja— como
        # si fuera una. Un chequeo que confunde lo uno con lo otro no deja
        # escribir el arreglo. Un filete lateral (border-left) tampoco es caja:
        # no rodea nada, es la marca de accionable.
        def _pinta(_prop, _cuerpo):
            _m = _re.search(_prop + r'\s*:\s*([^;}]+)', _cuerpo)
            if not _m:
                return False
            _val = _m.group(1).strip().lower()
            return _val not in ('none', 'transparent', '0', '0px', 'initial', 'unset')
        if (_pinta('background', _body) or _pinta('border', _body)
                or _pinta('border-radius', _body)):
            _off.append(_sel[:-1])
    if _off:
        fail(check, 'aviso(s) con caja (fondo/borde/radio sobre el texto): ' + ', '.join(_off))
    else:
        ok(check, f'{len(_AVISOS)} avisos sin caja — solo el badge conserva su pastilla')
except Exception as _e:
    warn(check, f'no se pudo verificar aviso-sin-caja: {_e}')

# ── [screening-row-single-owner] la fila de función tiene UN solo constructor ───
# La fila "día · hora · sede [· Añadir]" es el mismo concepto en la ficha de película
# y en la de corto. Tenerla duplicada fue el bug de jul 2026: la ficha de corto no
# pintaba función NUNCA porque su constructor simplemente no la tenía, y el usuario
# que buscaba el corto de un amigo no sabía cuándo ni dónde verlo. `_screeningRows`
# es el dueño único; quien emita la clase .pel-sheet-screening a mano la re-derivó.
check = 'screening-row-single-owner'
try:
    import glob as _glob, re as _re
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        _c = open(_sf, encoding='utf-8').read()
        for _i, _ln in enumerate(_c.splitlines(), 1):
            _t = _ln.strip()
            # OJO: `pel-sheet-screenings` (plural) es el CONTENEDOR, no la fila —
            # el patrón antiguo, por prefijo, los confundía y solo pasaba por una
            # heurística de proximidad que se rompía al mover código. Se exige que
            # la clase termine ahí (comilla, espacio o interpolación).
            if _t.startswith('//') or not _re.search(r'class="pel-sheet-screening(?![a-z-])', _ln):
                continue
            _off.append(f"{_sf}:{_i}")
    if len(_off) > 1:
        fail(check, 'la fila de función se construye en más de un sitio (usar _screeningRows): ' + '; '.join(_off[:6]))
    else:
        ok(check, 'fila de función construida solo por _screeningRows (ficha de película + de corto)')
except Exception as _e:
    warn(check, f'no se pudo verificar screening-row-single-owner: {_e}')

# ── [plan-sync-en-puertas] el plan hidratado se re-deriva del catálogo ──────────
# Una entrada de savedAgenda es una copia congelada de la función al elegirla.
# Bug real (31 jul 2026, FINCA): plan guardado antes del anclaje mostraba fines y
# aviso de Q&A calculados sobre la copia vieja. Regla: TODA puerta por donde un
# plan persistido entra al estado vivo (hydrate del loader, _applyCloudRow de la
# nube) debe pasar por syncScheduleWithCatalog. Si alguien abre una puerta nueva
# que hidrate savedAgenda desde fuera (storage/nube), tiene que sumarla acá y
# llamar al sync — este check lo recuerda.
check = 'plan-sync-en-puertas'
try:
    _puertas = {
        'src/controller/loader.js': 'loadState(',        # hydrate local (BATCH 2)
        'src/controller/persistence.js': 'deriveCloudApply(',  # plan desde la nube
    }
    _sin = []
    for _pf, _marca in _puertas.items():
        _c = open(_pf, encoding='utf-8').read()
        # 18 oct 2026: las dos puertas pasan por sincronizarPlan (persistence.js),
        # dueño único del sync que además lleva retraso y boleta con la función movida.
        if _marca in _c and 'syncScheduleWithCatalog(' not in _c and 'sincronizarPlan(' not in _c:
            _sin.append(_pf)
    if _sin:
        fail(check, 'puerta de hidratación del plan sin sync contra el catálogo: ' + '; '.join(_sin))
    else:
        ok(check, 'las 2 puertas del plan (loader + nube) re-derivan contra el catálogo')
except Exception as _e:
    warn(check, f'no se pudo verificar plan-sync-en-puertas: {_e}')

# ── [plan-write-chokepoint] savedAgenda tiene UN camino de escritura ────────────
# PR 2 del plan de confiabilidad (31 jul 2026): toda MUTACIÓN del plan pasa por
# commitPlan (persistence.js), que certifica el resultado con verifyPlan —
# report-only en prod, duro en tests (__PLAN_STRICT__). Las únicas escrituras
# directas permitidas son las 2 puertas de HIDRATACIÓN (loader + nube), que
# normalizan vía syncScheduleWithCatalog. Un escritor nuevo que salte el
# chokepoint reabre la puerta a planes inválidos sin radar — este check lo veta.
check = 'plan-write-chokepoint'
try:
    import glob as _glob, re as _re
    # sitio permitido → nº exacto de escrituras directas esperadas
    # 18 oct 2026: las dos puertas de hidratación (loader + nube) escriben por
    # sincronizarPlan, en persistence.js → loader ya no escribe directo.
    _allowed = {'src/controller/persistence.js': 2,  # commitPlan + sincronizarPlan
                'src/controller/loader.js': 0}       # vía sincronizarPlan
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        _n = _sf.replace('\\', '/')
        _c = open(_sf, encoding='utf-8').read()
        _hits = len(_re.findall(r"state\.(?:set|update)\('savedAgenda'", _c))
        if _n in _allowed:
            if _hits != _allowed[_n]:
                _off.append(f"{_n}: {_hits} escrituras (esperadas {_allowed[_n]})")
        elif _hits:
            _off.append(f"{_n}: {_hits} escrituras fuera del chokepoint")
    if _off:
        fail(check, 'savedAgenda se escribe fuera de commitPlan: ' + '; '.join(_off))
    else:
        ok(check, 'savedAgenda: chokepoint único (commitPlan) + 2 puertas de hidratación')
except Exception as _e:
    warn(check, f'no se pudo verificar plan-write-chokepoint: {_e}')

# ── [plan-concepto] «Plan» es un nombre, y los nombres van en mayúscula ────────
# Decisión de Juan (16 ago 2026, opción B de la discusión de roles): «Mi Plan» es
# UN concepto de la app, no un sustantivo común, así que la palabra va en
# mayúscula siempre — incluso en posesivo («en tu Plan», «Fuera de tu Plan»).
# Antes convivían 20 strings con mayúscula y 36 con minúscula, y la misma frase
# se escribía de las dos formas según el día en que se agregó
# (plan_en_tu_plan «En tu Plan» vs toast_en_tu_plan «en tu plan»).
# Se eligió esta regla y no «depende del uso» justamente porque ESTA se puede
# verificar sola; la otra depende del criterio de quien escribe, y ya vimos cómo
# terminó. Cubre también el fallback estático de index.html: es lo que se ve en el
# primer frame, antes de que corra i18n.
# NO toca «Planear»/«planner»/«Planejar» ni los verbos (planeaste, planned,
# planejou): la regla es sobre la palabra suelta.
check = 'plan-concepto'
try:
    import re as _re
    _off = []
    _i18n = open('src/i18n/i18n.js', encoding='utf-8').read()
    for _m in _re.finditer(r'"([a-z_0-9]+)":\s*"([^"]*)"', _i18n):
        if _re.search(r'\b(plan|plano)\b', _m.group(2)):
            _ln = _i18n[:_m.start()].count('\n') + 1
            _off.append(f'i18n.js:{_ln} [{_m.group(1)}]')
    _idx = open('index.html', encoding='utf-8').read()
    for _m in _re.finditer(r'data-i18n="[a-z_0-9]+"[^>]*>([^<]*)', _idx):
        if _re.search(r'\bplan\b', _m.group(1)):
            _ln = _idx[:_m.start()].count('\n') + 1
            _off.append(f'index.html:{_ln}')
    if _off:
        fail(check, '«Plan» en minúscula — es el nombre del concepto, va en mayúscula: ' + '; '.join(_off[:8]))
    else:
        ok(check, '«Plan» en mayúscula en las 3 locales y en el fallback estático')
except Exception as _e:
    warn(check, f'no se pudo verificar: {_e}')

# ── [plannable-dueno-unico] nadie reimplementa «qué funciones son planificables» ─
# El 16 ago 2026 el plan volvió a cruzar ciudades con el filtro puesto, y NO fue
# por la regla: plannableScreens filtraba bien. Fue `squeezeExcluded` en
# handlers.js, que tenía su propia copia del predicado (FILMS.filter con 2 de los
# 4 filtros) y reinsertaba las excluidas AL GUARDAR — después del motor, y exenta
# del chequeo de conflicto por `_squeezed`. Una regla con dos implementaciones es
# una regla que se desincroniza; y este chequeo mira el CRUCE (quién combina
# título + pasada/bloqueada fuera del dueño), no la forma de una sola línea.
check = 'plannable-dueno-unico'
try:
    import glob as _glob, re as _re
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        _p = _sf.replace('\\', '/')
        if _p.endswith('src/domain/schedule.js'):
            continue  # la casa del dueño
        _src = open(_sf, encoding='utf-8').read()
        # FILMS.filter(...) que combine match por título con los filtros temporales.
        # El cuerpo se captura por BALANCE DE PARÉNTESIS, no por ventana de
        # caracteres: la versión anterior leía hasta 240 chars y el filtro del
        # panel de alternativas medía 337 — el guardián tenía un punto ciego
        # proporcional al largo del código, y justo la copia más grande (la que
        # ofrecía ciudades canceladas) pasaba por debajo (re-corrida del QA,
        # 16 ago 2026). Un guardián que depende del largo no vigila: muestrea.
        for _m in _re.finditer(r'FILMS\.filter\(', _src):
            _i = _m.end(); _depth = 1
            while _i < len(_src) and _depth:
                if _src[_i] == '(': _depth += 1
                elif _src[_i] == ')': _depth -= 1
                _i += 1
            _body = _src[_m.end():_i - 1]
            if '.title===' not in _body.replace(' ', ''):
                continue
            if 'screeningPassed' in _body or 'isScreeningBlocked' in _body:
                _ln = _src[:_m.start()].count('\n') + 1
                # Exención EXPLÍCITA: `// plannable-ok: <razón>` en las 4 líneas
                # previas. Las preguntas sobre el CATÁLOGO (qué días existe la
                # obra, por qué quedó fuera) son legítimamente otras y necesitan
                # ver lo que el dueño ya filtró — pero se declaran, no se asumen.
                _prev = '\n'.join(_src.splitlines()[max(0, _ln - 5):_ln - 1])
                if 'plannable-ok:' in _prev:
                    continue
                _off.append(f'{_sf}:{_ln}')
    if _off:
        fail(check, 'predicado de «función planificable» reimplementado fuera de plannableScreens (usar el dueño): ' + '; '.join(_off))
    else:
        ok(check, 'plannableScreens es el dueño único del predicado de planificable')
except Exception as _e:
    warn(check, f'no se pudo verificar: {_e}')

# ── [fin-inline-ratchet] la aritmética de fin fuera del dominio no puede CRECER ─
# PR 3 del plan de confiabilidad (31 jul 2026). El tech lead descartó el rewrite
# big-bang del intervalo canónico (generalidad especulativa); en su lugar, patrón
# ratchet de migraciones: los sitios existentes de `toMin(x)+duración` fuera de
# src/domain/ están auditados (todos usan el dueño correcto) y su CONTEO es un
# techo — código nuevo debe usar los dueños del dominio (delayedEndMin,
# screeningEndMin/Date, durationForTravel), no sumar a mano. Si esta cifra sube,
# el CI exige mover el cálculo al dominio (o, si es legítimo, documentarlo y
# ajustar el techo A CONCIENCIA en este check).
check = 'fin-inline-ratchet'
try:
    import glob as _glob, re as _re
    _TECHO = 4  # agenda.js:382,1536,1544 (huecos/slots) + helpers.js:347 (travelWarn)
    _hits = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        if _sf.replace('\\', '/').startswith('src/domain/'):
            continue
        for _i, _ln in enumerate(open(_sf, encoding='utf-8').read().splitlines(), 1):
            _code = _ln.split('//')[0]
            if _re.search(r'toMin\([^)]*\)\s*\+\s*(blockDuration|effectiveDuration|durationForTravel)', _code):
                _hits.append(f"{_sf}:{_i}")
    if len(_hits) > _TECHO:
        fail(check, f'aritmética de fin inline subió a {len(_hits)} (techo {_TECHO}) — usar los dueños del dominio: ' + '; '.join(_hits))
    else:
        ok(check, f'aritmética de fin inline: {len(_hits)}/{_TECHO} sitios auditados (ratchet)')
except Exception as _e:
    warn(check, f'no se pudo verificar fin-inline-ratchet: {_e}')

# ── [hooks-activos] las barreras de git están enchufadas ────────────────────────
# .githooks/ se versiona, pero core.hooksPath es config LOCAL de cada clon: un
# clon nuevo trae los hooks y no los usa hasta que alguien lo configura. Aviso, no
# error: en CI no aplica, y un clon de solo lectura no los necesita.
check = 'hooks-activos'
try:
    import subprocess as _sp
    _hp = _sp.run(['git', 'config', 'core.hooksPath'], capture_output=True, text=True).stdout.strip()
    if not os.path.isdir('.githooks'):
        warn(check, 'falta .githooks/ (pre-commit + pre-push)')
    elif _hp != '.githooks':
        warn(check, 'los hooks no están activos en este clon — enchufalos con: '
                    'git config core.hooksPath .githooks')
    else:
        ok(check, 'pre-commit y pre-push activos (core.hooksPath)')
except Exception as _e:
    warn(check, f'no se pudo verificar hooks-activos: {_e}')

# ── [peso-repo] el repo guarda el producto, no el material de trabajo ───────────
# 68,7 MB entraron de un tirón (8 ago 2026): un `git add -A` se llevó fuentes/ con
# los PDF y afiches originales de FICDEH y FICMA —uno de 35 MB, otro de 26—. La
# regla que los ignoraba venía en el PR del festival, que aún no estaba mergeado,
# así que en main no existía y nada los frenó.
# Dos reglas, calibradas con lo que el repo tiene de verdad: el archivo legítimo
# más pesado son 2,28 MB (un póster de Leviza) y hay CERO documentos ofimáticos.
# Esta es la única capa que bloquea el MERGE; el .gitignore y la disciplina de
# `git add` dependen de que alguien se acuerde.
check = 'peso-repo'
try:
    import subprocess as _sp
    TOPE_MB = 3.0
    EXT_TRABAJO = ('.pdf', '.xlsx', '.xls', '.docx', '.doc', '.numbers', '.pages', '.key', '.psd', '.ai')
    _out = _sp.run(['git', 'ls-files', '-s'], capture_output=True, text=True).stdout
    _pesados, _ofim = [], []
    for _ln in _out.splitlines():
        _f = _ln.split('\t', 1)[-1].strip().strip('"')
        if _f.lower().endswith(EXT_TRABAJO):
            _ofim.append(_f)
            continue
        try:
            _mb = os.path.getsize(_f) / 1024 / 1024
        except OSError:
            continue
        if _mb > TOPE_MB:
            _pesados.append(f'{_f} ({_mb:.1f} MB)')
    _prob = []
    if _ofim:
        _prob.append('documentos de trabajo versionados: ' + ', '.join(_ofim[:4]))
    if _pesados:
        _prob.append(f'archivos sobre {TOPE_MB:g} MB: ' + ', '.join(_pesados[:4]))
    if _prob:
        fail(check, ' · '.join(_prob) + ' — el material original va en fuentes/ (gitignored), no en el repo')
    else:
        ok(check, f'sin material de trabajo versionado (tope {TOPE_MB:g} MB por archivo)')
except Exception as _e:
    warn(check, f'no se pudo verificar peso-repo: {_e}')

# ── [sin-symlinks] ningún enlace simbólico versionado ──────────────────────────
# El 8 ago 2026 un symlink `fuentes` → /Users/Juanda/Documents/Otrofestiv-dev/fuentes
# entró al repo dentro del PR de FICMA. En el runner de Pages esa ruta absoluta no
# existe; el empaquetador lo sigue y muere con exit 1. Resultado: FICMA quedó en
# main sin llegar nunca a producción, y el log no decía «symlink» por ningún lado.
#
# Un symlink no sobrevive a salir de la máquina que lo creó, así que en un repo que
# se despliega no hay caso legítimo. La regla es absoluta a propósito: cualquier
# excepción futura tendría que discutirse, que es exactamente lo que no pasó acá.
# git guarda los symlinks con el modo 120000 — eso es lo que se busca.
check = 'sin-symlinks'
try:
    import subprocess as _sp
    _out = _sp.run(['git', 'ls-files', '-s'], capture_output=True, text=True).stdout
    _links = [_ln.split('\t', 1)[-1].strip().strip('"')
              for _ln in _out.splitlines() if _ln.startswith('120000')]
    if _links:
        fail(check, 'enlaces simbólicos versionados: ' + ', '.join(_links[:5])
                    + ' — no sobreviven al runner y tumban el deploy de Pages')
    else:
        ok(check, 'ningún symlink versionado')
except Exception as _e:
    warn(check, f'no se pudo verificar sin-symlinks: {_e}')

# ── [merge-driver] el driver `bump` está registrado en este clon ────────────────
# .gitattributes declara `merge=bump` para los archivos que llevan el número de
# build, pero registrar el driver es config LOCAL: git no ejecuta comandos que
# vengan del repo. Sin registrar, esos cuatro archivos vuelven a conflictuar en
# cada PR —los cinco conflictos del 8 ago 2026 fueron exactamente eso—.
# Aviso, no error: en CI no aplica y un clon de solo lectura no lo necesita.
# ── [doc-cadena] la documentación y los guardianes se citan mutuamente ─────────
# «Hemos escrito muchas cosas pero no todas se cumplen en cadena» (Juan, 9 ago 2026).
# Medido: la cadena docs→código estaba COMPLETA (61 de 61 etiquetas documentadas
# tienen ejecutor). El hueco era el otro sentido: de 100 guardianes reales, 46 no
# se mencionaban en NINGÚN documento. Un guardián invisible se cumple pero no se
# conoce: nadie puede leer la doc y saber que existe, así que se re-descubre a
# golpes o se duplica.
#
# El check va en las DOS direcciones, que es lo que hace que sea una cadena:
#   docs → código: una etiqueta citada sin ejecutor es una promesa vacía. ERROR:
#                  hoy son cero y tienen que seguir siéndolo.
#   código → docs: un guardián sin mención es deuda. Techo que solo BAJA, mismo
#                  patrón que module-size: lo viejo queda con número y lo NUEVO
#                  nace documentado o no entra.
check = 'doc-cadena'
try:
    import glob as _glob
    _docs = ' '.join(open(_f, encoding='utf-8').read() for _f in _glob.glob('docs/*.md') + ['CLAUDE.md'])
    _reales = {}
    for _m in re.finditer(r"^check = '([^']+)'", open('validate.py', encoding='utf-8').read(), re.M):
        _reales[_m.group(1)] = 'validate.py'
    # Cada archivo DECLARA sus guardianes a su manera, y el extractor tiene que
    # conocer las tres formas o inventa huérfanos. Ya pasó dos veces hoy: un `[i]`
    # de índice contado como guardián (54 falsos), y lint-catalog dado por vacío
    # porque emite `err('etiqueta', …)` y no `[etiqueta]`.
    #   validate.py            → check = 'x'
    #   validate-festivals.js  → '[x]' dentro del mensaje
    #   lint-catalog.py        → err('x', …) / warn('x', …)
    # En los dos archivos que se leen por REGEX se exige que la etiqueta lleve GUION.
    # Sin eso entraban `[emoji]`, `[fname]` e `[info]` —índices y palabras sueltas
    # dentro de mensajes— como si fueran guardianes. Todos los reales son kebab-case
    # de dos o más palabras; los de validate.py no necesitan la heurística porque su
    # declaración (`check = '…'`) es inequívoca.
    for _f, _pat in [('scripts/validate-festivals.js', r"""['"`][^'"`]*\[([a-z0-9][a-z0-9]*(?:-[a-z0-9]+)+)\]"""),
                     ('scripts/lint-catalog.py',       r"""(?:err|warn)\(\s*['"]([a-z0-9][a-z0-9]*(?:-[a-z0-9]+)+)['"]""")]:
        if not os.path.exists(_f):
            continue
        for _l in set(re.findall(_pat, open(_f, encoding='utf-8').read())):
            _reales.setdefault(_l, os.path.basename(_f))
    # Deuda al introducir la regla: guardianes que ya existían sin documentar.
    # Se DOCUMENTA y se saca de acá; nunca se agrega uno nuevo.
    # Deuda SALDADA el 5 sep 2026: los 45 están en docs/ARQUITECTURA.md §15.4e,
    # escritos leyendo el cuerpo de cada uno. Queda vacía a propósito: desde acá
    # un guardián sin línea en la doc es NUEVO, y el check lo nombra.
    _DEUDA_DOC = set()
    _sin_doc = sorted(k for k in _reales if ('[' + k + ']') not in _docs)
    _nuevos = [k for k in _sin_doc if k not in _DEUDA_DOC]
    # docs → código: etiqueta citada con backticks que no existe como guardián
    _citadas = set(re.findall(r'`\[([a-z0-9][a-z0-9-]{3,40})\]`', _docs))
    _promesas = sorted(c for c in _citadas if c not in _reales)
    if _promesas:
        fail(check, 'la doc cita guardián(es) que NO existen: ' + ', '.join('[' + p + ']' for p in _promesas[:5])
                    + ' — o se implementan o se saca la promesa')
    elif _nuevos:
        fail(check, 'guardián(es) NUEVO(s) sin una línea en la doc: ' + ', '.join('[' + n + ']' for n in _nuevos[:5])
                    + ' — un guardián invisible se cumple pero no se conoce')
    else:
        _saldada = sorted(k for k in _DEUDA_DOC if k in _reales and ('[' + k + ']') in _docs)
        _msg = f'{len(_reales)} guardianes · {len(_reales)-len(_sin_doc)} documentados · deuda {len(_sin_doc)}/{len(_DEUDA_DOC)}'
        if _saldada:
            warn(check, _msg + ' — ya documentados, sacalos de _DEUDA_DOC: ' + ', '.join(_saldada[:4]))
        else:
            ok(check, _msg)
except Exception as _e:
    warn(check, f'no se pudo verificar doc-cadena: {_e}')

# ── [stash-compartido] el stash NO se aísla por worktree ───────────────────────
# Los worktrees aíslan el árbol y el índice; la PILA DE STASH es una sola para todo
# el repositorio. Con dos chats trabajando en worktrees distintos, un `git stash pop`
# saca la entrada de arriba — que puede ser del OTRO. Pasó el 9 ago 2026: un pop en
# el worktree de app trajo `ficmontanas-hold-5` del worktree de onboarding y dejó
# CLAUDE.md, src/config.js y validate-festivals.js con marcadores de conflicto sin
# resolver, en medio de una verificación que no tenía nada que ver.
#
# No hay hook de git para stash (no existe pre-stash), así que la barrera no puede
# interceptar el comando: vigila el ESTADO, que es lo que hace daño. Una entrada de
# stash viva en un repo con varios worktrees es una trampa esperando a que alguien
# haga pop.
#
# En vez de stash: commiteá el WIP en tu rama y seguí. Un commit lleva tu nombre de
# rama y no lo puede sacar otro por accidente. Si aun así usás stash, aplicalo SIEMPRE
# por referencia exacta (`git stash apply stash@{N}`), nunca `pop`.
#
# Aviso y no error: la entrada puede ser legítima y del otro chat — no es nuestra
# para borrarla, y bloquear el push por algo ajeno sería peor que el problema.
check = 'stash-compartido'
try:
    import subprocess as _sp
    _wt = _sp.run(['git', 'worktree', 'list'], capture_output=True, text=True).stdout.strip().splitlines()
    _st = _sp.run(['git', 'stash', 'list'], capture_output=True, text=True).stdout.strip().splitlines()
    if len(_wt) > 1 and _st:
        _quien = ', '.join(s.split(':')[1].strip() if ':' in s else s for s in _st[:3])
        warn(check, f'{len(_st)} stash vivo(s) con {len(_wt)} worktrees — la pila es COMPARTIDA y un `pop` '
                    f'puede sacar el del otro chat ({_quien}). Usá un commit de WIP en tu rama; '
                    f'si tenés que aplicar uno, `git stash apply stash@{{N}}` por referencia exacta.')
    elif len(_wt) > 1:
        ok(check, f'{len(_wt)} worktrees y la pila de stash vacía')
    else:
        ok(check, 'un solo worktree — la pila de stash no se comparte')
except Exception as _e:
    warn(check, f'no se pudo verificar stash-compartido: {_e}')

check = 'merge-driver'
try:
    import subprocess as _sp
    _drv = _sp.run(['git', 'config', 'merge.bump.driver'],
                   capture_output=True, text=True).stdout.strip()
    if not os.path.isfile('.gitattributes'):
        warn(check, 'falta .gitattributes (declara merge=bump)')
    elif not _drv:
        warn(check, 'el driver `bump` no está registrado en este clon — enchufalo con: '
                    'sh scripts/install-hooks.sh')
    else:
        ok(check, 'driver `bump` registrado (conflictos de build se resuelven solos)')
except Exception as _e:
    warn(check, f'no se pudo verificar merge-driver: {_e}')

# ── [keyart-write-once] un afiche publicado nunca se sobreescribe ───────────────
# El SW cachea /assets/ cache-first en un caché que sobrevive a TODOS los deploys
# (ASSETS_CACHE, sw.js). Sobreescribir un keyArt in-place deja a los usuarios
# recurrentes viendo el afiche viejo para siempre: la URL no cambió, así que el
# SW nunca lo vuelve a pedir. Reinstalar la app tampoco alcanza — el caché del
# WebView persiste.
# La regla estaba escrita en config.js, compose-keyart.py y PIPELINE.md, y aun
# así el afiche de FICDEH 2026 se sobreescribió CUATRO veces con el mismo nombre:
# el aliado de comunicaciones en Medellín seguía viendo el anterior a 4 días de
# que abriera el festival. Una regla que solo vive en la documentación no se
# cumple; por eso ahora se verifica por huella.
check = 'keyart-write-once'
try:
    import glob as _glob, hashlib as _hl, os as _os
    _reg = 'assets/keyart/HUELLAS.txt'
    if not _os.path.exists(_reg):
        warn(check, 'falta assets/keyart/HUELLAS.txt (correr scripts/keyart-huellas.py)')
    else:
        _antes = {}
        for _ln in open(_reg, encoding='utf-8'):
            _ln = _ln.strip()
            if _ln and not _ln.startswith('#'):
                _h, _n = _ln.split(None, 1)
                _antes[_n] = _h
        _cambiados, _sinreg = [], []
        for _f in sorted(_glob.glob('assets/keyart/*.jpg')):
            _n = _os.path.basename(_f)
            _h = _hl.sha1(open(_f, 'rb').read()).hexdigest()[:16]
            if _n not in _antes:
                _sinreg.append(_n)
            elif _antes[_n] != _h:
                _cambiados.append(_n)
        if _cambiados:
            fail(check, 'keyArt SOBREESCRITO (los usuarios recurrentes verían el viejo para '
                        'siempre): ' + ', '.join(_cambiados) +
                        ' — usar un nombre nuevo (-v2) y actualizar src/config.js')
        elif _sinreg:
            fail(check, 'keyArt sin huella registrada: ' + ', '.join(_sinreg) +
                        ' — correr python3 scripts/keyart-huellas.py')
        else:
            ok(check, f'{len(_antes)} afiches con su huella intacta (write-once respetado)')
except Exception as _e:
    warn(check, f'no se pudo verificar keyart-write-once: {_e}')

# ── [keyart-2-3] el afiche del splash entra entero en la card ───────────────────
# La card del riel es 2:3 EXACTO con object-fit:cover, así que recorta todo
# keyArt que no lo sea. Medido en ago 2026: 7 de 10 se recortaban, hasta +19,5%
# (Tercer Tiempo perdía casi un quinto del afiche).
# REGLA PERMANENTE (Juan, 6 ago 2026): el afiche se ESTIRA en un eje hasta
# 400×600 — no se recorta, no se rellena con bandas, no se difumina. Se probaron
# las tres opciones con afiches reales; el estirado no se percibe ni en el peor
# caso (16,3% de compresión) y deja leer el afiche completo.
# Se aplica con `python3 scripts/compose-keyart.py <archivo>` (write-once:
# escribe a -v2, nunca sobreescribe, por el caché del SW).
check = 'keyart-2-3'
try:
    import re as _re
    _TOL = 0.02
    _cfg = open('src/config.js', encoding='utf-8').read()
    _paths = _re.findall(r"keyArt:\s*'(/assets/keyart/[^']+)'", _cfg)
    _mal, _sin = [], []
    for _p in _paths:
        _f = _p.lstrip('/')
        if not os.path.exists(_f):
            _sin.append(_f); continue
        # dimensiones del JPEG sin dependencias: SOF0..SOF15 del marcador
        with open(_f, 'rb') as _fh:
            _d = _fh.read()
        _i, _w, _h = 2, None, None
        while _i < len(_d) - 9:
            if _d[_i] != 0xFF:
                _i += 1; continue
            _m = _d[_i + 1]
            if 0xC0 <= _m <= 0xCF and _m not in (0xC4, 0xC8, 0xCC):
                _h = int.from_bytes(_d[_i + 5:_i + 7], 'big')
                _w = int.from_bytes(_d[_i + 7:_i + 9], 'big')
                break
            _i += 2 + int.from_bytes(_d[_i + 2:_i + 4], 'big')
        if not (_w and _h):
            continue
        _ex = (_w - _h * 2 / 3) / (_h * 2 / 3)
        if abs(_ex) > _TOL:
            _mal.append(f"{os.path.basename(_f)} {_w}×{_h} ({_ex:+.1%})")
    if _sin:
        fail(check, 'keyArt referenciado que no existe: ' + '; '.join(_sin))
    elif _mal:
        fail(check, 'keyArt que la card va a recortar (correr scripts/compose-keyart.py): ' + '; '.join(_mal))
    else:
        ok(check, f'los {len(_paths)} keyArt entran enteros en la card 2:3 (tolerancia {_TOL:.0%})')
except Exception as _e:
    warn(check, f'no se pudo verificar keyart-2-3: {_e}')

# ── [duracion-solo-dominio] aritmética de duración solo en el dominio ───────────
# La clase de bug del 31 jul 2026: sitios que calculan un fin de función a mano
# (parseInt(duration) en el ICS y en _gapSuggestion) ignoraban el anclaje y el
# Q&A — exportaban "18:00→18:05" donde el bloque real termina 19:51. Regla: fuera
# de src/domain/, nadie parsea `duration` para aritmética — se usa el par
# blockDuration/effectiveDuration (o durationForTravel). Excepción única:
# controller/loader.js, el SELLADOR — deriva la duración canónica una vez.
check = 'duracion-solo-dominio'
try:
    import glob as _glob, re as _re
    _off = []
    for _sf in _glob.glob('src/**/*.js', recursive=True):
        _n = _sf.replace('\\', '/')
        if _n.startswith('src/domain/') or _n.endswith('controller/loader.js'):
            continue
        for _i, _ln in enumerate(open(_sf, encoding='utf-8').read().splitlines(), 1):
            _code = _ln.split('//')[0]
            if _re.search(r'parseInt\([^)]*duration|parseDur\(', _code):
                _off.append(f"{_sf}:{_i}")
    if _off:
        fail(check, 'aritmética de duración fuera del dominio (usar blockDuration/effectiveDuration/durationForTravel): ' + '; '.join(_off[:6]))
    else:
        ok(check, 'toda aritmética de duración pasa por el dominio (única excepción: el sellador)')
except Exception as _e:
    warn(check, f'no se pudo verificar duracion-solo-dominio: {_e}')

# ── [badge-precio-minoria] el badge de precio marca la MINORÍA, nunca a mano ────
# FICDEH 2026 invirtió una premisa que la app daba por sentada: 81% de sus
# funciones son de entrada libre, así que el badge GRATIS pintaba 313 tarjetas y
# escondía las 71 accionables. La regla vive en ticketBadgeTarget() (view/
# helpers.js), que decide UNA vez por festival de qué lado cae la minoría.
# Regla: nadie decide badge de precio leyendo `is_free` por su cuenta — quien lo
# pinte consulta al dueño. Sin esto, cada superficie nueva reintroduce el sesgo
# "gratis es la excepción" y los festivales de entrada libre vuelven a romperse.
check = 'badge-precio-minoria'
try:
    import glob as _glob, re as _re
    _src = open('src/view/helpers.js', encoding='utf-8').read()
    if not _re.search(r'export function ticketBadgeTarget\(', _src):
        fail(check, 'falta ticketBadgeTarget() en src/view/helpers.js — es el dueño de la regla')
    else:
        _off = []
        for _sf in sorted(_glob.glob('src/**/*.js', recursive=True)):
            _n = _sf.replace('\\', '/')
            # el dueño, y el diccionario (que solo DECLARA las claves, no pinta)
            if _n.endswith('view/helpers.js') or _n.endswith('i18n/i18n.js'):
                continue
            _txt = open(_sf, encoding='utf-8').read()
            _consulta = 'ticketBadgeTarget' in _txt
            for _i, _ln in enumerate(_txt.splitlines(), 1):
                _code = _ln.split('//')[0]
                # pintar un badge/aviso de precio decidiendo is_free por su cuenta
                if _re.search(r'badge_gratis|badge_con_boleta|aviso_gratis|aviso_con_boleta', _code) \
                        and not _consulta:
                    _off.append(f"{_sf}:{_i}")
        if _off:
            fail(check, 'badge de precio sin consultar ticketBadgeTarget(): ' + '; '.join(_off[:6]))
        else:
            ok(check, 'el badge de precio lo decide ticketBadgeTarget() (marca la minoría)')
except Exception as _e:
    warn(check, f'no se pudo verificar badge-precio-minoria: {_e}')

# ── [tests-puerto-propio] cada corrida de tests con su servidor ─────────────────
# La causa raíz del "flaky" que llevábamos meses tapando con `retries`: Playwright
# MATA el servidor que él levantó al terminar, y con `reuseExistingServer` una
# segunda corrida reusa ese servidor en vez de levantar el suyo. Si la primera
# termina antes, la segunda se queda sin servidor a mitad de camino →
# ERR_CONNECTION_REFUSED y cascada de timeouts en specs sin relación entre sí.
# Medido: la misma suite da 21/21 sola y 1/21 con otra corrida solapada; dos
# suites completas solapadas daban 22 y 14 fallos, y 0 con puerto propio.
# Regla: el puerto sale de PW_PORT (scripts/test.sh elige uno libre) y ningún
# spec lo hardcodea — un solo `localhost:3000` incrustado ata esa corrida al
# puerto compartido y reabre el agujero.
check = 'tests-puerto-propio'
try:
    import glob as _glob, re as _re
    _cfg = open('playwright.config.js', encoding='utf-8').read()
    _prob = []
    if 'process.env.PW_PORT' not in _cfg:
        _prob.append('playwright.config.js no lee PW_PORT')
    if not os.path.exists('scripts/test.sh'):
        _prob.append('falta scripts/test.sh (elige el puerto libre)')
    for _tf in sorted(_glob.glob('tests/**/*.js', recursive=True)):
        for _i, _ln in enumerate(open(_tf, encoding='utf-8').read().splitlines(), 1):
            # Ojo: acá NO se puede cortar por '//' como en los otros checks — el
            # '//' de 'http://' se comía la línea entera y el guardián no veía
            # nada (cazado por mutación). Se descartan solo las líneas que SON
            # comentario.
            _code = '' if _ln.lstrip().startswith('//') else _ln
            if _re.search(r'localhost:\d+|127\.0\.0\.1:\d+', _code):
                _prob.append(f"{_tf}:{_i} hardcodea el puerto (usar baseURL)")
    if _prob:
        fail(check, 'aislamiento de corridas roto: ' + '; '.join(_prob[:5]))
    else:
        ok(check, 'cada corrida toma su puerto (PW_PORT) — dos suites simultáneas no se pisan')
except Exception as _e:
    warn(check, f'no se pudo verificar tests-puerto-propio: {_e}')

# ── [template-al-dia] la plantilla de onboarding no se queda atrás ──────────────
# Causa raíz de la tarea #81: el onboarding de FINCA usó 10 campos de film que la
# plantilla no enseñaba, y nadie lo notó hasta un mes después. Regla: todo campo
# que usan LOS DOS festivales más recientes (por festivalEndStr) debe estar en
# pipeline/festival-template.json o en la whitelist de omisiones DELIBERADAS.
# Un campo nuevo que dos onboardings seguidos necesitaron ya no es experimento:
# es vocabulario — y la plantilla es donde el próximo onboarding lo aprende.
check = 'template-al-dia'
try:
    import json as _json, glob as _glob
    # Omisiones deliberadas (documentar el porqué acá):
    #   tematica     — campo interno del festival (Juan: "no hagas nada con eso")
    #   qa_detail    — texto libre del festival; la plantilla enseña qa_type
    #   flags        — derivado por countryToFlags; solo se llena si el derivado falla
    #   screenings   — forma intermedia del ensamblador (el loader lo explota)
    #   info, is_recurring, is_programa — legacy / casos que la doctrina cubre aparte
    #   work_id      — lo pone publicar.py desde el catálogo, nunca el onboarding a mano
    _OMIT = {'tematica', 'qa_detail', 'flags', 'screenings', 'info', 'is_recurring',
             'is_programa', 'date', 'work_id'}
    _tpl = _json.load(open('pipeline/festival-template.json', encoding='utf-8'))
    _tf = set(_tpl.keys())
    for _f in _tpl.get('films', []):
        _tf |= set(_f.keys())
        for _it in (_f.get('film_list') or []): _tf |= set(_it.keys())
    _fests = []
    for _fp in _glob.glob('festivals/*.json'):
        try:
            _d = _json.load(open(_fp, encoding='utf-8'))
            if isinstance(_d, dict) and _d.get('festivalEndStr'):
                _fests.append((_d['festivalEndStr'], _fp, _d))
        except Exception:
            continue
    _fests.sort(reverse=True)
    _missing = {}
    for _end, _fp, _d in _fests[:2]:
        _used = set(_d.keys())
        for _f in _d.get('films', []):
            _used |= set(_f.keys())
            for _it in (_f.get('film_list') or []): _used |= set(_it.keys())
        for _k in _used:
            if _k.startswith('_') or _k in _tf or _k in _OMIT: continue
            _missing.setdefault(_k, []).append(_fp.split('/')[-1])
    _viol = {k: v for k, v in _missing.items() if len(v) >= 2}
    if _viol:
        fail(check, 'campo(s) usados por los 2 festivales más recientes y ausentes de la plantilla: '
             + '; '.join(f"{k} ({'+'.join(v)})" for k, v in sorted(_viol.items())))
    else:
        _solo = sorted(k for k, v in _missing.items() if len(v) == 1)
        ok(check, 'plantilla al día con los 2 festivales más recientes'
           + (f" ({len(_solo)} campo(s) usados por solo uno: {', '.join(_solo[:5])})" if _solo else ''))
except Exception as _e:
    warn(check, f'no se pudo verificar template-al-dia: {_e}')

# ── [slots-sin-decidir] toda proyección conjunta tiene modelo declarado ────────
# Doctrina (SCHEMA.md, 30 jul 2026): los festivales juntan proyecciones y hay DOS
# modelos canónicos — Programa (is_cortos+film_list) o Anclaje
# (sharedSlotIsOneScreening). Lo que NO puede pasar es el limbo: dos obras en el
# mismo día+hora+sede+sala sin decisión, tratadas como rivales (Cinemancia 2025
# quedó así: corto+largo a las 19:00 en la misma sala, declarados en conflicto).
# NO se auto-deriva (multisala: misma hora+sede puede ser otra sala = otra
# función) → el guardián OBLIGA a decidir contra el programa oficial: declarar el
# flag, o anotar el slot como funciones separadas en _SEPARATE.
# _festivalesVivos — quiénes están activos o por venir, DERIVADO de las fechas.
# Antes cada guardián llevaba su propia lista `_ACTIVE` escrita a mano, y esas
# listas envejecían calladas: al 20 ago 2026, [slots-sin-decidir] vigilaba a
# finca-2026 (cerrado el 19) y [activity-duration] a dos festivales cerrados en
# JULIO — verdes los dos, sin mirar CineAutopsia ni Vartex, que sí estaban vivos.
# El propio repo ya lo había escrito 800 líneas arriba: «un guardián con lista
# manual no es un guardián: es una foto que envejece». Esto lo hace una sola vez.
def _festivalesVivos():
    import re as _r2, datetime as _d2, glob as _g3
    _cfg = open('src/config.js', encoding='utf-8').read()
    # Fecha de Colombia, no del runner (misma regla que el resto del repo).
    _hoy = (_d2.datetime.now(_d2.timezone.utc) - _d2.timedelta(hours=5)).date().isoformat()
    _vivos = []
    for _fid, _end in _r2.findall(r"'([a-z0-9]+)':\s*\{.*?festivalEndStr:\s*'(\d{4}-\d{2}-\d{2})", _cfg, _r2.S):
        if _end >= _hoy:
            _vivos.append(_r2.sub(r'([a-zA-Z]+)(\d+)$', r'\1-\2', _fid))
    if not _vivos:   # entre temporadas: revisar el más reciente igual
        _vivos = [_g3.os.path.basename(_p)[:-5] for _p in sorted(_g3.glob('festivals/*.json'))[-1:]]
    return sorted(_vivos)

check = 'slots-sin-decidir'
try:
    import json as _json
    _ACTIVE = _festivalesVivos()   # derivado de las fechas, no escrito a mano
    # (festival, 'dia|hora|sede') REVISADOS contra el programa oficial y confirmados
    # como funciones SEPARADAS (p.ej. actividades paralelas en espacios distintos).
    _SEPARATE = {
        # Guatapé Film Fest 2026 (18 oct): la lámina pone dos actividades distintas
        # a la misma hora en el mismo lugar; son paralelas, no una función
        ('guatape-2026', '2026-10-22|14:00|Museo Comunitario - Guatapé'),          # taller + conversatorio de actores
        ('guatape-2026', '2026-10-23|14:00|Parque Educativo El Zócalo - Guatapé'),  # master class SENA + taller de actuación
        ('guatape-2026', '2026-10-23|14:00|Parque Principal - Guatapé'),            # dos conversatorios
        ('guatape-2026', '2026-10-24|14:00|Parque Educativo El Zócalo - Guatapé'),  # taller de actuación (2.ª jornada)
        # Miradas 2026 (28 oct): la Cinemateca pone los dos laboratorios del Centro Ático
        # a las 10:00 del sáb 7 en el laboratorio de la Cinemateca móvil; son dos talleres
        ('miradas-2026', '2026-11-07|10:00|Parque de los Deseos - Medellín'),       # IA generativa + postproducción móvil
        # MAMBE 2026 (2 nov): la programación actualizada (p/DfOE-FSAVWB, lámina 4) pone dos
        # talleres distintos a las 9:00 del jue 5 en Filmemoria, I.E. Juan Bautista La Salle
        ('mambe-2026', '2026-11-05|09:00|I.E. Juan Bautista La Salle - Florencia'),  # Cine Comunitario + Stenopeica
        # Funza 2026 (11 nov): la Feria de Experiencias Sociales (UNIMINUTO, pieza que el
        # festival le mandó a Juan) es a las 4:00 p. m. del 18, igual que la Apertura del
        # festival en el Centro Cultural Bacatá; son dos actividades, no una función
        ('funza-2026', '2026-11-18|16:00|Centro Cultural Bacatá - Funza'),          # Apertura + Feria de Experiencias Sociales
        # Al Este 2026 (12 nov): dos láminas distintas del Colombo (p/DfYe-5Slr8E y p/DfSV6Z3lpE1)
        # ponen «Los inocentes encantadores» y «Gioia mia» el 20.11 a las 19:00; son dos salas
        ('aleste-2026', '2026-11-20|19:00|Centro Colombo Americano - Medellín'),   # Fokus Wajda + Al Este Especial
        ('aleste-2026', '2026-11-26|17:00|Cinemateca de Bogotá - Bogotá'),   # Histeria + The Souffleur (IG DfsHqtAlpmC, dos láminas)
        ('cinetoro-2026', '2026-11-14|18:30|Coliseo Institución Educativa Fray José Joaquín Escobar - Toro'),   # Programa 7 + resultados del taller de Nicole Antebi (IG Dfu8yxaI1ws, lámina 1: dos entradas)
        # Provincia de Vélez 2026 (3 dic): el post de las batallas (p/Dgd0cVlkSH4, dos láminas) dice
        # «desde las 8:00 de la noche» en el mismo lugar donde la programación pone el largo de
        # las 8:00; son dos actividades de la misma noche, no una función. El orden real no está publicado
        ('provinciadevelez-2026', '2026-12-05|20:00|Parque Emilio Ulloa - Barbosa'),   # Tres lunas nuevas + Batalla Freestyle
        ('provinciadevelez-2026', '2026-12-06|20:00|Estación del Tren - Barbosa'),     # Ayuno y cenizas + Batalla Final · Premiación
    }
    _viol = []
    for _fname in _ACTIVE:
        try:
            _fd = _json.load(open('festivals/' + _fname + '.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        if _fd.get('sharedSlotIsOneScreening'):
            continue  # modelo declarado: el loader ancla estos grupos
        _slots = {}
        for _f in _fd.get('films', []):
            # Los Programas (is_cortos) CUENTAN: dos programas en la misma sala y
            # hora son el mismo limbo (MIDBO 2026, 28 oct: «Espejos» partido en dos
            # is_cortos porque la web rotuló un corto como Programa 2 y los otros
            # como Programa 4; el guardián no lo vio porque los saltaba).
            if _f.get('info') or not (_f.get('day') and _f.get('time') and _f.get('venue')):
                continue
            _k = f"{_f['day']}|{_f['time']}|{_f['venue']}|{_f.get('sala','')}"
            _slots.setdefault(_k, []).append(_f.get('title', '?'))
        for _k, _g in _slots.items():
            if len(_g) > 1 and (_fname, _k.rsplit('|',1)[0]) not in _SEPARATE:
                _viol.append(f"{_fname}: {_k} → " + ' + '.join(t[:22] for t in _g))
    if _viol:
        fail(check, 'slot(s) compartidos SIN modelo decidido (declarar sharedSlotIsOneScreening o anotar en _SEPARATE): ' + '; '.join(_viol[:4]))
    else:
        ok(check, 'toda proyección conjunta de festivales activos tiene modelo declarado (Programa o Anclaje)')
except Exception as _e:
    warn(check, f'no se pudo verificar slots-sin-decidir: {_e}')

# ── [activity-duration] toda actividad de un festival activo tiene duración ────
# Valor central de la app: TODA actividad (película, evento único o programa
# múltiple) muestra su duración — alimenta el cálculo del plan y la decisión del
# usuario. Bug detonante (17 jul 2026): "Muestra de Cortometrajes" de FantasoFest
# sin duración (contenedor '' + cortos sin minutaje; el PDF de prensa no publica
# runtimes). Enforce SOLO festivales activos/próximos (los archivados quedan como
# histórico). Excepción documentada = dato que la organización aún no entregó.
# ── [obra-sin-pais] toda obra de un festival vivo lleva su país (bandera) ──────
# Juan, 11 nov 2026: «siguen apareciendo en la app películas sin bandera, eso no
# debería estar ocurriendo». Basta Mamá salió sin país en Guatapé y en Funza, y en
# los festivales vivos había 21 obras así; ningún guardián lo frenaba. Misma
# mecánica que los afiches: o la obra trae `country`, o su porqué está declarado en
# festivals/staging/<fid>-correcciones.json → "sin_pais": {título: {"_por_que": …}}
# (por título de la obra o de su programa). Un programa sin obras nombradas
# («Foco Reygadas») también se declara: no hay obra a la que ponerle bandera.
def _obras_sin_pais(festival, sin_pais):
    out = []
    for _f in festival.get('films', []):
        if _f.get('type') != 'film':
            continue
        _lista = [x for x in (_f.get('film_list') or []) if isinstance(x, dict)]
        for _x in (_lista or [_f]):
            if _x.get('country') or _x.get('title') in sin_pais or _f.get('title') in sin_pais:
                continue
            out.append(_x.get('title') or '?')
    return sorted(set(out))

check = 'obra-sin-pais'
try:
    import json as _jsp, os as _osp
    _cebo = {'films': [{'type': 'film', 'title': 'Con', 'country': 'Colombia'},
                       {'type': 'film', 'title': 'Sin'},
                       {'type': 'film', 'title': 'Programa', 'film_list': [{'title': 'Corto sin'}, {'title': 'Corto con', 'country': 'Chile'}]},
                       {'type': 'event', 'title': 'Charla'},
                       {'type': 'film', 'title': 'Declarada'}]}
    if _obras_sin_pais(_cebo, {'Declarada': {}}) != ['Corto sin', 'Sin']:
        fail(check, 'el guardián no distingue el cebo')
    else:
        _sp = []
        for _fid in _festivalesVivos():
            _fp = f'festivals/{_fid}.json'
            if not _osp.path.exists(_fp):
                continue
            _cp = f'festivals/staging/{_fid}-correcciones.json'
            _decl = (_jsp.load(open(_cp, encoding='utf-8')).get('sin_pais') or {}) if _osp.path.exists(_cp) else {}
            _malas = _obras_sin_pais(_jsp.load(open(_fp, encoding='utf-8')), _decl)
            if _malas:
                _sp.append(f'{_fid}: {len(_malas)} ({", ".join(_malas[:4])})')
        if _sp:
            fail(check, 'obras sin país ni porqué en `sin_pais` de <fid>-correcciones.json — ' + ' · '.join(_sp))
        else:
            ok(check, 'toda obra de los festivales vivos lleva país o su porqué declarado')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [inventario-fuentes] lo publicado por el festival, revisado entero ──────
# Villa de Leyva subió su programa completo a un PDF de la home y FICFUSA tenía
# nueve formularios en el Linktree de su bio: nadie los vio porque mirábamos lo
# conocido. Todo festival vivo lleva su inventario (pipeline/fuentes_descubrir.py)
# con las raíces dadas y NADA sin revisar. Lo viejo lo frena publicar.py (24 h).
check = 'inventario-fuentes'
try:
    import json as _jif, os as _osif, sys as _sif
    _sif.path.insert(0, 'pipeline')
    import fuentes_descubrir as _fd
    _ciegos = _fd.autoprueba()
    if _ciegos:
        fail(check, f'el guardián no ve su cebo: {_ciegos}')
    else:
        _mal_if = []
        for _fid in _festivalesVivos():
            if not _osif.path.exists(f'festivals/{_fid}.json'):
                continue
            _ip = _fd.ruta(_fid)
            if not _osif.path.exists(_ip):
                _mal_if.append(f'{_fid}: sin inventario (correr pipeline/fuentes_descubrir.py {_fid} --raiz web=… --raiz bio=…)')
                continue
            _mal_if += [f'{_fid}: {x}' for x in _fd.problemas(_jif.load(open(_ip, encoding='utf-8')))]
        if _mal_if:
            fail(check, ' · '.join(_mal_if[:6]))
        else:
            ok(check, 'todo festival vivo tiene su inventario de fuentes revisado entero')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── EXCEPCIONES DECLARADAS EN EL DATO (20 nov 2026, lección del Under) ───────
# Una actividad sin duración publicada o un título que dice «instalación» sin ser
# una exposición se declaraban en listas de ESTE archivo: cada caso de un festival
# era un PR de código y una vuelta de CI (tres en la semana del Under). Desde hoy
# se declaran en festivals/staging/<id>-correcciones.json, como `sin_afiche` y
# `sin_sinopsis`, con su porqué OBLIGATORIO:
#     "sin_duracion":  {"<título>": {"_por_que": "el PDF da solo la hora de inicio"}}
#     "no_es_abierta": {"<título>": {"_por_que": "es el acto de abrir, con hora"}}
# Una declaración sin porqué no cuenta y pone rojo [excepcion-sin-porque]. Las
# listas de abajo siguen valiendo para los casos viejos.
def _excepciones_declaradas(clave):
    import glob as _g_ex, json as _j_ex
    _ok, _mal = set(), []
    for _cp in sorted(_g_ex.glob('festivals/staging/*-correcciones.json')):
        _fid = _cp.split('/')[-1][:-len('-correcciones.json')]
        try:
            _dd = (_j_ex.load(open(_cp, encoding='utf-8')) or {}).get(clave) or {}
        except Exception:
            continue
        for _t, _v in _dd.items():
            if isinstance(_v, dict) and str(_v.get('_por_que') or '').strip():
                _ok.add((_fid, _t))
            else:
                _mal.append(f'{_fid}: {clave} «{_t[:40]}» sin _por_que')
    return _ok, _mal


check = 'excepcion-sin-porque'
try:
    _mal_ex = _excepciones_declaradas('sin_duracion')[1] + _excepciones_declaradas('no_es_abierta')[1]
    if _mal_ex:
        fail(check, 'una excepción sin su porqué no cuenta: ' + '; '.join(_mal_ex))
    else:
        ok(check, 'toda excepción declarada en el dato (sin_duracion, no_es_abierta) lleva su porqué')
except Exception as _e:
    warn(check, f'no se pudo verificar excepcion-sin-porque: {_e}')

check = 'duracion-vs-tmdb'
# Funza, 20 nov 2026: «Basta Mamá» publicada con 125 min (la franja con su
# conversatorio) y dura 77. Dueño único: pipeline/duraciones.py — una obra cuya
# duración difiere de TMDB en más de 5 min y del 10 % se corrige o se declara en
# `duracion_distinta` de <id>-correcciones.json con su porqué. También la frena
# publicar.py; acá se vigila lo YA publicado de los festivales vivos.
try:
    import sys as _sys_du
    if 'pipeline' not in _sys_du.path:
        _sys_du.path.insert(0, 'pipeline')
    import duraciones as _dura
    import json as _j_du
    _dif, _mal_du = [], []
    for _fdu in _festivalesVivos():
        try:
            _ddu = _j_du.load(open(f'festivals/{_fdu}.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        _dif += [f'{_fdu}: {_dura.linea(_x)}' for _x in _dura.distintas(_fdu, _ddu.get('films'))]
        _mal_du += _dura.declaradas(_fdu)[1]
    if _dif or _mal_du:
        fail(check, f'{len(_dif)} duración(es) que contradicen a TMDB sin declarar · ' + ' · '.join((_mal_du + _dif)[:6])
             + ('' if len(_mal_du + _dif) <= 6 else f' … y {len(_mal_du + _dif) - 6} más'))
    else:
        ok(check, 'ninguna obra de un festival vivo contradice la duración de TMDB sin su porqué')
except Exception as _e:
    warn(check, f'no se pudo verificar duracion-vs-tmdb: {_e}')

check = 'activity-duration'
try:
    import json as _json
    _ACTIVE = _festivalesVivos()   # derivado de las fechas, no escrito a mano
    # (festival_file, título) cuyo dato de duración la organización NO publicó.
    # Al recibir el minutaje real: llenar el JSON y BORRAR la línea de aquí.
    _PENDING = {
        ('fantasofest-2026', 'Muestra de Cortometrajes'),  # PDF prensa sin runtimes; pedido a FantasoLab
        # Vartex 14 — vartexmedellin.co publica minutaje SOLO de la Muestra Local
        # (12 obras, ya en el JSON) y las 8 h del taller. Verificado sobre el HTML
        # vivo: el sitio no tiene sección de Internacional ni de Inauguración, y su
        # sección muestra-nacional lista las obras sin duración. Pedido al festival.
        ('vartex-2026', 'A La Rivera: Synthfonía de un escape'),   # live cinema de apertura; no anunciado
        ('vartex-2026', 'Muestra Fashion Film Internacional'),     # 2 obras del carrusel IG, sin minutaje
        ('vartex-2026', 'Muestra Fashion Film Nacional'),          # 20 obras listadas sin duración
        # QAFF — la Muestra Artística es exposición CONTINUA: el calendario Boom
        # publica un rango (14 SEP 09:00 → «17 OCT» 10:00, con el mes además mal
        # tipeado), no un minutaje de visita. No hay número honesto que poner.
        ('qaff-2026', 'Muestra Artística'),
        # Cinemancia — actividad de encuentro sin minutaje publicado (ni en el
        # Excel de 3 tabs ni en la web). Además es candidata a SALIR: el festival
        # pidió retirar las actividades con inscripción — decisión pendiente en
        # el chat de Cinemancia. NOTA: este error estaba EN MAIN (el guardián
        # llegó en #698 con este caso ya rojo); esta línea desbloquea a los dos.
        ('cinemancia-2026', 'Encuentro Internacional de Investigación-Creación en Música y Sonido Cinematográfico'),
        # Semana del Cine Colombiano (Cali) — el programa del lun 9 («Barrio Brother» y
        # otros cortos locales) no tiene minutaje publicado: pedido a Arturo Murgas (2 nov)
        ('semanacine-2026', 'Proyección de cortos locales'),
        # Cine para la Paz — la lámina del 20 y la del 21 (IG DfzeOb2lq6q) dan solo
        # la hora de inicio de la premiación, el concierto de cierre y la
        # conmemoración Samay Punlla; el resto de la parrilla trae franjas
        ('cineparalapaz-2026', 'Premiación'),
        ('cineparalapaz-2026', 'Cierre musical · Concierto andino: Yananty y Runa Taky'),
        ('cineparalapaz-2026', 'Samay Punlla · Conmemoración a las almas'),
        # Under — el PDF del festival (pág. 6) da solo la hora de inicio de estas
        # actividades, o ninguna en la proyección sorpresa (20 nov 2026)
        ('under-2026', 'Fiesta Under · El Vikingo Selektor'),   # «9:00 PM / FIESTA UNDER», sin hora de cierre
        ('under-2026', 'Orígenes de los lenguajes experimentales y laboratorio de creación'),   # charla-taller 3:00 PM, sin duración
        ('under-2026', 'Hacerlo sin permiso. Laboratorio de apropiación'),   # charla-taller 3:00 PM, sin duración
        ('under-2026', 'Proyección sorpresa'),   # sin hora ni duración en el PDF
    }
    # …y las declaradas en el dato (`sin_duracion` de -correcciones.json)
    _PENDING = _PENDING | _excepciones_declaradas('sin_duracion')[0]
    _viol = []
    for _fname in _ACTIVE:
        _fp = 'festivals/' + _fname + '.json'
        try:
            _fd = _json.load(open(_fp, encoding='utf-8'))
        except FileNotFoundError:
            continue
        _seen = set()
        for _a in _fd.get('films', []):
            _tt = _a.get('title')
            if _tt in _seen:
                continue
            _seen.add(_tt)
            # `info:true` = drop-in sin hora fija (SCHEMA.md): no entra al plan ni
            # a conflictos, así que la razón de ser de este guardián —«alimenta el
            # cálculo del plan»— no le aplica. Exigirle duración obliga a transcribir
            # la VENTANA de apertura como si fuera un compromiso: la maratón de
            # SiembraFest decía «600 min» por estar abierta de 8:00 a 18:00 (Juan,
            # 7 sep 2026). La ventana se cuenta en la sinopsis, que es donde se lee
            # como lo que es. Esto NO es una excepción pendiente de dato: es que el
            # campo no aplica — por eso va acá y no en _PENDING.
            if _a.get('info'):
                continue
            if not str(_a.get('duration', '')).strip():
                if (_fname, _tt) not in _PENDING:
                    _viol.append(f"{_fname}: '{_tt}'")
    if _viol:
        fail(check, 'actividad(es) sin duración en festival activo (obligatoria — alimenta el plan; si la organización no la publica, `sin_duracion` con su porqué en festivals/staging/<id>-correcciones.json): ' + '; '.join(_viol))
    else:
        _pend = len(_PENDING)
        ok(check, f'toda actividad de festivales activos tiene duración' + (f' ({_pend} excepción(es) pendiente(s) de dato de la organización)' if _pend else ''))
except Exception as _e:
    warn(check, f'no se pudo verificar activity-duration: {_e}')

# ── [festival-name-parity] name/shortName del JSON == FESTIVAL_CONFIG ─────────
# loadFestival mergea name/shortName/city/dates del JSON SOBRE FESTIVAL_CONFIG
# (loader.js _cfgFields): si el JSON trae el nombre mal escrito, toda superficie
# runtime (diario/plan compartido, ICS, share titles) lo hereda aunque config.js
# esté bien — el bug "TercerTiempo" pegado del export del Diario (17 jul 2026).
# El nombre oficial es un artefacto de diseño: UNA sola forma en todas partes.
check = 'festival-name-parity'
try:
    import json as _json
    _cfg = open('src/config.js', encoding='utf-8').read()
    # Un par (id, bloque) por entrada de FESTIVAL_CONFIG; name/shortName se buscan
    # DENTRO del bloque (robusto al orden/estilo de cada entrada, legacy incluidas).
    _entries = re.findall(r"'([a-z0-9]+)':\s*\{(.*?)\n  \}", _cfg, re.S)
    _pairs = []
    for _id, _blk in _entries:
        _n = re.search(r"\bname:'([^']+)'", _blk)
        _s = re.search(r"\bshortName:'([^']+)'", _blk)
        if _n:
            _pairs.append((_id, _blk, _n.group(1), _s.group(1) if _s else None))
    _mism = []
    for _id, _blk2, _name, _short in _pairs:
        _city = re.search(r"\bcity:'([^']*)'", _blk2)
        _dates = re.search(r"\bdates:'([^']*)'", _blk2)
        _year = re.search(r"\byear:(\d+)", _blk2)
        _fields = [('name', _name), ('shortName', _short),
                   ('city', _city.group(1) if _city else None),
                   ('dates', _dates.group(1) if _dates else None),
                   ('year', int(_year.group(1)) if _year else None)]
        _file = 'festivals/' + re.sub(r'([a-zA-Z]+)(\d+)$', r'\1-\2', _id) + '.json'
        try:
            _d = _json.load(open(_file, encoding='utf-8'))
        except FileNotFoundError:
            continue
        for _k, _cv in _fields:
            _jv = _d.get(_k)
            if _cv is not None and _jv is not None and _jv != _cv:
                _mism.append(f"{_file} {_k}={_jv!r} != config {_cv!r}")
    if _mism:
        fail(check, 'JSON pisa FESTIVAL_CONFIG en runtime con otro nombre: ' + '; '.join(_mism))
    else:
        ok(check, f'identidad (name/shortName/city/dates/year) consistente en {len(_pairs)} festivales (JSON == config)')
except Exception as _e:
    warn(check, f'no se pudo verificar festival-name-parity: {_e}')

# ── [pais-conocido] todo `country` del config tiene nombre en COUNTRY_NAMES ────
# La línea de ubicación del splash sale de festivalLocationLabel → countryName, y
# countryName devuelve '' cuando el ISO no está en la tabla. El resultado no es un
# error: es la ciudad sola. FINCA se publicó con country:'AR' sin su entrada y el
# splash dijo «BUENOS AIRES» —sin Argentina— durante toda su vitrina, sin que nada
# se quejara (lo vio Juan, 9 ago 2026).
# La tabla crece una línea por país, y esa línea es justo la que se olvida cuando
# el festival nuevo es del exterior. `country:''` es LEGÍTIMO y no se exige: es como
# un festival nacional dice «no tengo una sede única» (FICDEH, 11 ciudades).
check = 'pais-conocido'
try:
    _cfg = open('src/config.js', encoding='utf-8').read()
    # Hasta el CIERRE DEL OBJETO (`\n};`), no hasta la primera `}` — esa cierra la
    # primera entrada y dejaba la tabla en un solo país: el guardián acusaba de
    # faltantes a US, BR y AR estando los tres. Un check con un parser flojo no
    # avisa de menos: avisa mal, que es peor.
    _tabla = _cfg[_cfg.index('COUNTRY_NAMES'):]
    _tabla = _tabla[:_tabla.index('\n};')]
    _conocidos = set(re.findall(r"^\s*([A-Z]{2}):\s*\{", _tabla, re.M))
    _body = _cfg[_cfg.index('FESTIVAL_CONFIG'):]
    _ids = re.findall(r"\n  '([a-z0-9]+)':\s*\{", _body)
    _huerfanos = []
    for _i, _fid in enumerate(_ids):
        _ini = _body.index("'%s':" % _fid)
        _fin = _body.index("'%s':" % _ids[_i + 1]) if _i + 1 < len(_ids) else _ini + 2500
        _blk = _body[_ini:_fin]
        if re.search(r"group\s*:\s*['\"]test['\"]", _blk):
            continue
        _m = re.search(r"country:'([A-Z]{2})'", _blk)
        if _m and _m.group(1) not in _conocidos:
            _huerfanos.append(f'{_fid} → {_m.group(1)}')
    if not _conocidos:
        warn(check, 'no se pudo leer COUNTRY_NAMES')
    elif _huerfanos:
        fail(check, 'festival(es) con país sin nombre en COUNTRY_NAMES: ' + ', '.join(_huerfanos)
                    + ' — el splash mostraría solo la ciudad, sin error visible')
    else:
        ok(check, f'todo country del config tiene nombre ({len(_conocidos)} países en la tabla)')
except Exception as _e:
    warn(check, f'no se pudo verificar pais-conocido: {_e}')

# ── [claude-md-fresco] el archivo de CONTEXTO no puede estar desactualizado ─────
# CLAUDE.md se genera con scripts/generate-claude-md.js leyendo el repo, pero el
# script se corre A MANO y nadie lo verificaba. Resultado: el archivo que un
# ayudante lee PRIMERO —y del que saca su idea del proyecto— envejecía en silencio.
#
# El 15 ago 2026 costó caro: decía «Android: Closed testing — Alpha» meses después
# de que las dos apps estuvieran publicadas, y de ahí salió el diagnóstico falso de
# que «nadie pudo instalar la app» durante tres festivales. Un dato caduco en la
# doc de contexto no produce una duda: produce una conclusión falsa, con seguridad.
#
# Este check regenera el archivo en un temporal y compara SOLO lo que el script
# DERIVA del repo (el bloque de features) y exige que la lista de festivales NO
# esté copiada ahí (24 nov 2026). El resto del
# documento es prosa del template y no caduca sola. Si difieren: correr el script.
check = 'claude-md-fresco'
try:
    import subprocess as _sp, tempfile as _tf, shutil as _sh
    _md = 'CLAUDE.md'
    if not os.path.exists(_md):
        warn(check, 'no hay CLAUDE.md')
    else:
        _viejo = open(_md, encoding='utf-8').read()
        _bak = _tf.mktemp(suffix='.md')
        _sh.copy(_md, _bak)
        try:
            _r = _sp.run(['node', 'scripts/generate-claude-md.js'],
                         capture_output=True, text=True, timeout=60)
            _nuevo = open(_md, encoding='utf-8').read()
        finally:
            _sh.copy(_bak, _md)   # el check NO deja el archivo tocado
            os.remove(_bak)
        if _r.returncode != 0:
            warn(check, 'el generador falló: %s' % (_r.stderr or '')[:120])
        else:
            # Solo las secciones DERIVADAS. La línea del último commit cambia con
            # cada commit por definición: compararla haría fallar el check siempre.
            def _derivado(txt):
                out = []
                for _sec in ('### Features activas',):
                    if _sec in txt:
                        _t = txt[txt.index(_sec):]
                        _fin = _t.find('\n---')
                        _t = _t[:_fin if _fin > 0 else 1200]
                        out.append(_t)
                return '\n'.join(out)
            if 'node scripts/generate-claude-md.js --festivales' not in _viejo or re.search(r'^\| `[a-z]+20\d\d` \|', _viejo, re.M):
                fail(check, 'CLAUDE.md lleva una copia de la lista de festivales: se consulta en vivo (--festivales)')
            elif _derivado(_viejo).strip() != _derivado(_nuevo).strip():
                fail(check, 'CLAUDE.md desactualizado respecto al repo (features) '
                            '— correr: node scripts/generate-claude-md.js')
            else:
                ok(check, 'CLAUDE.md al día con el estado derivado del repo')
except Exception as _e:
    warn(check, f'no se pudo verificar claude-md-fresco: {_e}')

# ── [festival-aplazado] un `status` declarado viene COMPLETO y consistente ──────
# Nace del terremoto de Manizales (FICMA 17, 10 ago 2026). `status:{kind:'postponed'}`
# saca al festival de «en curso» (_classifyFestival lo devuelve ANTES de la aritmética
# de fechas) y pinta distintivo + banda con las palabras del propio festival. Un status
# a medias es el peor de los mundos: sin `note` la banda sale vacía (el festival
# desaparece de la explicación), sin `url` no hay comunicado que leer, sin `since` no
# hay registro de cuándo. Los tres se exigen. `kind` admite 'postponed' y 'moved'
# (QAFF 2026, que trasladó su edición entera a Bogotá y SÍ se hace, en sus fechas):
# un typo ('postponned') haría que _classifyFestival lo ignorara EN SILENCIO y el
# festival volvería a salir «en curso» — exactamente el bug que este estado evita.
check = 'festival-aplazado'
try:
    _cfg = open('src/config.js', encoding='utf-8').read()
    _body = _cfg[_cfg.index('FESTIVAL_CONFIG'):]
    _ids = re.findall(r"\n  '([a-z0-9]+)':\s*\{", _body)
    _malos = []
    _con_status = 0
    for _i, _fid in enumerate(_ids):
        _ini = _body.index("'%s':" % _fid)
        _fin = _body.index("'%s':" % _ids[_i + 1]) if _i + 1 < len(_ids) else len(_body)
        _blk = _body[_ini:_fin]
        _m = re.search(r"status\s*:\s*\{([^}]*)\}", _blk)
        if not _m:
            continue
        _con_status += 1
        _st = _m.group(1)
        _k = re.search(r"kind\s*:\s*'([^']*)'", _st)
        _KINDS = ('postponed', 'moved')
        if not _k or _k.group(1) not in _KINDS:
            _malos.append(f"{_fid}: kind {_k.group(1)!r} desconocido (solo {_KINDS}) — la banda NO se pintaría y el cambio quedaría sin explicar" if _k else f'{_fid}: status sin kind')
            continue
        for _campo, _por in [('note', 'la banda saldría vacía'), ('url', 'no habría comunicado que leer'), ('since', 'sin registro de cuándo')]:
            if not re.search(_campo + r"\s*:\s*'[^']+'", _st):
                _malos.append(f'{_fid}: status sin {_campo} — {_por}')
    if _malos:
        fail(check, 'status incompleto/inválido: ' + ' · '.join(_malos))
    else:
        ok(check, f'{_con_status} festival(es) con status declarado, todos completos' if _con_status else 'ningún festival con status declarado')
except Exception as _e:
    warn(check, f'no se pudo verificar festival-aplazado: {_e}')

# ── [i18n-sustantivo-pegado] la cuenta no lleva el sustantivo escrito ─────────
# Las cards de programa compuesto decían «2 obras · 93 min» EN INGLÉS: el
# sustantivo estaba pegado al template en dos sitios (_datoCompuesto y
# slotPosterParts) en vez de salir de t(). Ningún guardián podía verlo:
# [i18n-complete] comprueba que las CLAVES existan en los dos idiomas —un literal
# no es una clave— y el test de DOM solo alcanza lo que se renderiza (medido:
# _datoCompuesto no se pinta en ninguno de los tres festivales grandes, así que
# su regresión sería invisible desde el navegador).
# Este mira el CÓDIGO: una interpolación seguida de nuestro vocabulario en
# español —`${n} obras`— es cromo sin traducir. Los comentarios se ignoran.
check = 'i18n-sustantivo-pegado'
try:
    _malos = []
    for _f in _glob.glob('src/**/*.js', recursive=True):
        if '/i18n/' in _f:
            continue
        for _i, _ln in enumerate(open(_f, encoding='utf-8'), 1):
            _s = _ln.strip()
            if _s.startswith('//') or _s.startswith('*'):
                continue
            _m = re.search(r'\}\s(obras?|actividades?|funciones?|vistas?)\b', _ln)
            if _m:
                _malos.append(f'{_f}:{_i} «{_m.group(0).strip()}»')
    if _malos:
        fail(check, 'sustantivo en español pegado a una cuenta (no sale de t()): ' + '; '.join(_malos[:5]))
    else:
        ok(check, 'ninguna cuenta lleva el sustantivo escrito — todas pasan por t()')
except Exception as _e:
    warn(check, f'no se pudo verificar i18n-sustantivo-pegado: {_e}')

# ── [dbg-ver-sin-literal] el número de build no se escribe a mano ──────────────
# #dbg-ver (esquina del buscador) tenía el build TIPEADO en index.html. Nadie lo
# actualizaba —bump-version ni sabía que existía— así que mostró el build del 10
# de mayo durante cuatro meses a todo el que abriera el buscador. Un número de
# build existe para saber qué código corre de verdad (cicatriz del bundle
# congelado del v6/v7): uno viejo miente sobre lo único que tenía que decir.
# Ahora lo llena main.js con BUILD_VERSION. Este guardián impide que vuelva a
# nacer escrito: el nodo tiene que estar VACÍO en el HTML.
check = 'dbg-ver-sin-literal'
try:
    _html = open('index.html', encoding='utf-8').read()
    _m = re.search(r'id="dbg-ver"[^>]*>([^<]*)</span>', _html)
    if not _m:
        warn(check, 'no se encontró #dbg-ver en index.html (¿se renombró o se quitó?)')
    elif _m.group(1).strip():
        fail(check, f'#dbg-ver trae el build escrito a mano ({_m.group(1).strip()!r}) — se pudre solo; lo llena main.js con BUILD_VERSION')
    else:
        ok(check, '#dbg-ver nace vacío — el build lo pone el código que corre')
except Exception as _e:
    warn(check, f'no se pudo verificar dbg-ver-sin-literal: {_e}')

# ── [hora-unica] la hora se compara en minutos y se guarda en 24h (27 dic 2026) ──
# Tres listas ordenaban `time` como TEXTO y desordenaban a Tribeca («8:00 PM»).
# La conversión vive en la entrada (hora24/horas24) y el orden en porHora.
check = 'hora-unica'
try:
    import glob as _glob
    _bad = []
    for _p in sorted(_glob.glob('src/**/*.js', recursive=True)):
        for _i, _l in enumerate(open(_p, encoding='utf-8'), 1):
            if re.search(r"\.time\b[^;]{0,8}\.localeCompare\(|hour12|toLocaleTimeString", _l.split('//')[0]):
                _bad.append(f'{_p}:{_i}')
    if 'time:hora24(s.time)' not in open('src/domain/film.js', encoding='utf-8').read():
        _bad.append('film.js: explodeScreenings ya no pasa la hora por hora24')
    if _bad:
        fail(check, 'la hora se ordena con porHora y se muestra tal cual (24h): ' + '; '.join(_bad[:6]))
    else:
        ok(check, 'hora de 24h, ordenada por minutos')
except Exception as _e:
    warn(check, f'no se pudo verificar hora-unica: {_e}')

# ── [timezone-valid] todo festival tiene timezoneOffset válido (±HH:MM) ─────────
# Toda la lógica de "ahora" (now-line, contador, en-curso, hoy, pasó/futuro) se ancla
# a la zona del festival vía cfg.timezoneOffset (domain/time.js _festNow/_festDate).
# Sin él, o mal formateado, el fallback es Colombia (-05:00) → un festival en otra zona
# queda corrido SIN error visible (prep Argentina -03:00, 21 jul 2026). generate-config
# ya lo exige en la entrada; este guardián es la red en el OUTPUT: bloquea el merge si
# algún festival (no group:'test') no lo trae bien. Formato: signo + HH:MM (Argentina
# -03:00, Colombia -05:00, India +05:30). Argentina no usa DST → offset fijo correcto.
check = 'timezone-valid'
try:
    _cfg = open('src/config.js', encoding='utf-8').read()
    _entries = re.findall(r"'([a-z0-9]+)':\s*\{(.*?)\n  \}", _cfg, re.S)
    _bad = []
    _n_ok = 0
    for _id, _blk in _entries:
        if not re.search(r"\bname:'", _blk):  # entradas sin name = placeholders, se ignoran
            continue
        if re.search(r"group:\s*'test'", _blk):  # festivales de test no van a runtime
            continue
        _tz = re.search(r"\btimezoneOffset:'([^']*)'", _blk)
        if not _tz:
            _bad.append(f"{_id}: falta timezoneOffset")
        elif not re.match(r'^[+-]\d{2}:\d{2}$', _tz.group(1)):
            _bad.append(f"{_id}: timezoneOffset={_tz.group(1)!r} no es ±HH:MM")
        else:
            _n_ok += 1
    if _bad:
        fail(check, 'timezoneOffset inválido (el festival caería en hora de Colombia): ' + '; '.join(_bad[:5]))
    else:
        ok(check, f'{_n_ok} festivales con timezoneOffset válido (±HH:MM) — la hora se ancla al venue')
except Exception as _e:
    warn(check, f'no se pudo verificar timezone-valid: {_e}')

# ── [section-map-dupes] claves duplicadas en los mapas de sección ──────────────
# Un objeto JS con una clave repetida NO es error: la 2ª pisa a la 1ª en silencio
# (el bug 'Talks' de SECTION_COLORS, arreglado en P2.1). Con secciones de 3
# festivales nuevos en septiembre el riesgo se multiplica → este check lo caza.
check = 'section-map-dupes'
try:
    _cfg = open('src/config.js', encoding='utf-8').read()
    _dupes = []
    for _name in ['SECTION_COLORS', 'SECTION_EN', 'SECTION_ARCHETYPES']:
        _m = re.search(_name + r'\s*=\s*\{([^}]*)\}', _cfg, re.S)
        if not _m:
            continue
        _keys = re.findall(r"'([^']+)'\s*:", _m.group(1))
        _seen = set()
        for _k in _keys:
            if _k in _seen:
                _dupes.append(f"{_name}: '{_k}'")
            _seen.add(_k)
    _m = re.search(r"SECTION_ORDER_LIST\s*=\s*\[([^\]]*)\]", _cfg, re.S)
    if _m:
        _items = re.findall(r"'([^']+)'", _m.group(1))
        _seen = set()
        for _k in _items:
            if _k in _seen:
                _dupes.append(f"SECTION_ORDER_LIST: '{_k}'")
            _seen.add(_k)
    if _dupes:
        fail(check, 'clave(s) de sección duplicada(s) — una pisa a la otra en silencio: ' + '; '.join(_dupes))
    else:
        ok(check, 'sin claves de sección duplicadas en los 4 mapas')
except Exception as _e:
    warn(check, f'no se pudo verificar section-map-dupes: {_e}')

# ── [close-bg-registrado] toda hoja que promete cerrarse, cierra ───────────────
# `data-close-bg="X"` en el markup significa «tocando el fondo, cierro»: el
# listener delegado busca ACTION_REGISTRY['closeX'] y lo llama. Si ese nombre no
# está registrado, NO PASA NADA — y no hay error, ni warning, ni pista. Un fallo
# de los que no fallan.
# Pasó con la hoja de CIUDAD (30 ago 2026): declaraba data-close-bg="CitySheet",
# `closeCitySheet` existía en view/sheets.js desde siempre, y nunca se había
# enchufado al registro. Era la ÚNICA de las cuatro hojas que no cerraba tocando
# fuera —sus tres hermanas sí— y es la PRIMERA pantalla de un festival
# multiciudad: el usuario quedaba encerrado en su primera interacción.
# Lo encontró un recorrido de usuario. Ningún test miraba si la promesa se cumple.
check = 'close-bg-registrado'
try:
    import re as _cb
    _html_cb = open('index.html', encoding='utf-8').read()
    _main_cb = open(_MAIN_JS, encoding='utf-8').read() if os.path.exists(_MAIN_JS) else ''
    _decl = sorted(set(_cb.findall(r'data-close-bg="([A-Za-z]+)"', _html_cb)))
    _falta = [d for d in _decl if not _cb.search(r'\bclose%s\s*:' % d, _main_cb)]
    if _falta:
        fail(check, 'hoja(s) que prometen cerrarse y no tienen cerrador en ACTION_REGISTRY: '
             + ', '.join('data-close-bg="%s" → falta close%s' % (d, d) for d in _falta))
    else:
        ok(check, f'{len(_decl)} hoja(s) con data-close-bg tienen su cerrador registrado')
except Exception as _e:
    warn(check, f'no se pudo verificar close-bg-registrado: {_e}')

# ── [municipio-repetido] el departamento se dice solo cuando hace falta ───────
# «Barbosa» puede ser Antioquia o Santander (Juan, 24 dic 2026). Si el municipio
# existe en más de un departamento, el festival lleva `region`; si no, no la lleva:
# «Medellín, Antioquia» es ruido. Decide la lista del DANE, no la opinión de nadie.
check = 'municipio-repetido'
try:
    import unicodedata as _ud
    _ll = lambda s: _ud.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
    _rep = {_ll(k): v for k, v in json.load(open('pipeline/municipios-repetidos.json', encoding='utf-8'))['municipios'].items()}
    _cfg = open('src/config.js', encoding='utf-8').read()
    _bad, _n = [], 0
    for _m in re.finditer(r"^  '([A-Za-z0-9]+)':\s*\{(.*?)^  \},?$", _cfg, re.M | re.S):
        _b = re.sub(r'^\s*//.*$', '', _m.group(2), flags=re.M)
        _c, _p, _r = (re.search(_k + r":\s*'([^']*)'", _b) for _k in (r'\bcity', r'\bcountry', r'\bregion'))
        if not _c or not _p or _p.group(1) != 'CO':
            continue
        _n += 1
        _ops, _reg = _rep.get(_ll(_c.group(1))), _r.group(1) if _r else ''
        if _ops and _reg not in _ops:
            _bad.append(f"{_m.group(1)}: «{_c.group(1)}» existe en {', '.join(_ops)}: falta region con uno de esos")
        elif not _ops and _reg:
            _bad.append(f"{_m.group(1)}: «{_c.group(1)}» no se repite: sobra region:'{_reg}'")
    if _n < 40:
        fail(check, f'solo se leyeron {_n} festivales de Colombia: el chequeo quedó ciego')
    elif _bad:
        fail(check, '; '.join(_bad))
    else:
        ok(check, f'{_n} festivales de Colombia: departamento solo donde el municipio se repite')
except Exception as _e:
    fail(check, f'no se pudo verificar: {_e}')

# ── [module-size] ningún módulo crece en silencio ─────────────────────────────
# La modularidad se degrada cuando un archivo se vuelve un cajón de sastre. Este
# check pone un techo: los módulos nuevos deben quedar <800 líneas; los grandes
# actuales están grandfathered a su tamaño de HOY (allowlist) y solo pueden ENCOGER
# — crecerlos exige subir su techo acá, una decisión consciente y revisada, no un
# derrape silencioso. "Medir, no suponer" automatizado (auditoría jul 2026).
check = 'module-size'
try:
    import glob as _glob
    _CAP = 800
    # techos grandfathered (líneas de HOY). Bajar cuando el archivo encoja; subir SOLO
    # como decisión explícita y justificada en el PR. Cohesivos-pero-grandes conocidos:
    #   agenda.js (render agenda+miplan) · main.js (composición/bootstrap) ·
    #   i18n.js (diccionarios es/en, es DATA) · sheets-controller.js · handlers.js
    _ALLOW = {
        # components.js aloja ahora el motor de pósters (§6.0: _fitLines, _lineaSVG,
        # _buildPosterV16) y el dueño del color de sección. Entra a la lista con la
        # razón escrita, que es lo que este guardián pide, en vez de seguir
        # recortando comentarios que explican POR QUÉ el código es así.
        'src/view/components.js': 1641,  # +1: el import de mesa-perezosa (30 dic)  # +2: el emoji de la sección en su columna (29 dic)  # antes 1584,  +4: tituloCortes vive acá (lo usa seccionFila) (29 dic)  # antes 1580,  # +5: seccionFila: la sección no repite el título (28 dic)  # antes 1575,  # +1: la sala pegada a su sede sin punto colgado (28 dic)  # antes 1574,  # +4: datosFila, el dueño único de «sede · sala · 83 min» sin puntos colgados (28 dic)  # antes 1570,  # +8: la marca de Otrofestiv abajo a la derecha de la boleta (opción B, Juan 31 oct)  # antes 1562,  # +50: la Mesa de luz reemplaza a la Escalera (makeMesaDeLuzSVG) — spec mesa-de-luz (31 oct)  # antes 1512,  # +8: _lineasTitulo — el marco HTML de la boleta con fotograma corta el título igual que los SVG (31 oct)  # antes 1504,  # +183: escarapela y boleta (_posterForma) y la paleta Sala (_sala) — spec mesa-de-luz, aprobado por Juan (31 oct)  # antes 1321,  # +11: «concierto», «obra de títeres», «premiación» y «entrega» entran al vocabulario de actividad en los DOS mapas (es/en) — son los rótulos de la lámina del Guatapé Film Fest, y sin entrada sus cards decían el genérico EVENTO (18 oct)  # antes 1310,  # +7: claves y rótulos de los filtros Gratis y Con Q&A del desplegable de Sección (7 oct, Juan)  # antes 1303,  # +1: ícono `user` (Lucide) para el grupo Personas del buscador (7 oct)  # antes 1302,  # +14: «lanzamiento de libro», «show de danza», «acto», «fiesta» y «social al parque» entran al vocabulario de actividad en los DOS mapas (es/en) — son los rótulos que imprime la lámina del 9° Festival Audiovisual de Girardota, y sin entrada sus cards decían el genérico EVENTO (27 sep)  # antes 1288,  # +14: «conversatorio», «torneo», «visita guiada» y «evento» entran al vocabulario de actividad en los DOS mapas (es/en) — son las palabras que imprime la lámina de Itagüí 9, y sin entrada sus cards decían el genérico EVENTO, que es lo que [event-kind-conocido] existe para impedir (23 sep)  # antes 1274,  # +7: «clausura» entra al vocabulario de actividad — la ceremonia de cierre de Villa del Cine estaba marcada 'awards', que es el rótulo de los Award Screenings de TIFF (reproyecciones de premiadas) y sale en INGLÉS también en el mapa ES; las 5 líneas de comentario son ese porqué, que sin escribir se vuelve a escribir solo (19 sep)  # antes 1267,  # +42: hayBloqueos (dueño único de «¿hay restricción puesta?») y renderAvFilaHTML — la fila de entrada se pinta acá, junto a la lista, porque las dos son la MISMA superficie y con dos renders separados se desincronizaban (10 sep)  # antes 1225,  # +13: hayBloqueos — dueño único de «¿hay alguna restricción de tiempo puesta?»; la fila de entrada y el mensaje de «sin combinaciones» tienen que estar de acuerdo siempre (10 sep)  # antes 1225,  # +11: «apertura», «convite» y «experiencia» entran al vocabulario de actividad — SiembraFest 11 los nombra y sin entrada aquí sus cards decían EVENTO genérico (7 sep)  # antes 1226,  # +8: la banda de festival TRASLADADO (QAFF a Bogotá), hermana de la de aplazado y la de terminó (4 sep)  # antes 1204,  # +18: endedBannerHTML — la banda TERMINÓ, hermana de la de aplazado (4 sep)  # antes 1186,  # +18: el título de un evento no repite su TIPO (prefijo con separador + eco en medio) — 1 sep  # antes 1168,  # +2: «obras» sale de misc_peliculas, no de un literal — 1 sep  # antes 1166,  # +15: la Escalera escala a cualquier N (paso = fracción de la LÁMINA, no de la envolvente) + UID por póster (los clipPath fijos se pisaban entre sí en la grilla) — 26 ago  # antes 1151,  # +48: _buildPosterMini — la mini de 56px con marca determinista por obra (mejora 1 Apple Music) — 25 ago  # +20: el título tampoco repite el programa cuando el eco va al final (Cinemancia) — 24 ago  # +11: la pila reparte el presupuesto por uso real (el lazo del techo ahora SÍ vive) — 24 ago  # +2: el « + » de la pila sube a 0,6u (a 0,5u leía como suciedad, no como signo) — 24 ago  # +60: la pila de obras — un compuesto se apila, no se escribe como frase (mejora 1 de la auditoría de pósters) — 24 ago  # +10: makeProgramPoster con rótulo corto + suelo de sección 7 con su porqué — 24 ago  # +33: _seccionPartes + firma en el motor + sección a 2 líneas (regla de carga) — 24 ago  # +34: auditoría Forma A — luz por sección, título sin repetir la sección, _datoCompuesto — 24 ago  # +3: muere el badge EN REVISIÓN de la card (redundante con el divisor) — 23 ago  # +4: icono `award` de Lucide — la estrella ya significa calificación — 23 ago  # +5: el grupo de revisión NO se filtra al sheet «cambiar festival» — 23 ago  # +24: grupo «en revisión» en el riel — 23 ago  # +58: makeSharedSlotSVG — el póster de función compartida (Escalera mayor §6.0) — 21 ago  # +7: «foro» y «debate» entran al vocabulario (Cinemancia 2026) — 21 ago  # +24: _postponedElapsed — un aplazado baja a pasados cuando sus fechas anunciadas pasan — 23 ago · 1588→1610 (29 dic): tituloHTML, el título con jerarquía
        # helpers.js estaba EXACTAMENTE en 800 antes del rediseño de pósters
        # (§6.0): el marco de la forma B y el header con ajuste tipográfico no
        # entran sin pasarse. Se sube 15 con la razón escrita, que es lo que este
        # guardián pide. Baja cuando se migre algo fuera de helpers.
        'src/view/helpers.js': 1322,  # +12: _afiche y ponAfiche — la mesa del programa también en las tarjetas chicas (29 dic)  # antes 1310,  # +1: menciones con título / «Hasta» en lo abierto (28 dic)  # antes 1309,  # +4: tituloCortes (27 dic)  # antes 1305,  # +1: una cancelada nunca está «en curso» # antes 1304 · +8: conPosters — pintar obras de otro festival con SUS mapas de afiches, para el recap del año (22 dic)  # antes 1296,  # +3: diasDeCiudad cuenta también las actividades abiertas (19 nov)  # antes 1293,  # +26: ciudadDeSeleccion/diasDeCiudad — dueño único de los días de la ciudad elegida; la tira de días se recorta a ellos (Al Este, Juan 19 nov)  # antes 1267,  # +2: boleta con fotograma en editorialFrame (31 oct)  # antes 1265,  # +10: ventanaDias — «22 oct – 13 nov», la abierta de varios días (21 oct)  # antes 1254,  # +3: sala() lee la sala de LA FUNCIÓN (modelo de la función; BHFF Sala Capital / Sala 2) (16 oct)  # antes 1251,  # +45: filterCity + _satelites — municipios satélite (1 función y <50 km) se integran a la ciudad principal para filtrar y agrupar; FICPA dejaba de ser «4 ciudades» (13 oct)  # antes 1206,  # +26: funcionPaga/urlCompra/claveBoleta/faltaBoleta — dueños de Boleta (#1077) (12 oct)  # antes 1180,  # +10: secMatches — dueño único del predicado de Sección, que ahora acepta Gratis y Con Q&A (7 oct)  # antes 1170,  # +2: el badge EN LÍNEA en _metaBadges (Fantasmagoría 8, 30 sep)  # antes 1168,  # +2: el badge CON INVITACIÓN en _metaBadges, que anula el de precio (BIFF 12, 29 sep)  # antes 1166,  # +2: la píldora del distintivo (APERTURA/CLAUSURA/ESTRENO) en _metaBadges — el campo `premiere` lo llevaban 170 funciones de cuatro festivales sin que ninguna vista lo pintara (23 sep)  # antes 1164,  # +9: la Escalera pasa a dibujarse con las obras que TIENEN afiche —decisión de Juan, 16 sep, medida antes de tocarla: 112 → 143 programas con pila— y las nueve líneas son el porqué de revertir su propia regla anterior («solo completa»), que sin el porqué vuelve a escribirse sola  # antes 1155,  # +26: icsHuella + icsSeq — la versión de un evento (SEQUENCE) se decide comparando la firma de lo que puede cambiar SIN cambiar el UID (11 sep)  # antes 1129,  # +38: icsCampos — dueño único de «qué va en este evento»; el puente nativo recalculaba inicio y fin por su cuenta con un comentario que prometía que coincidían, y versionar el evento exige firmar lo MISMO que se manda (11 sep)  # antes 1091,  # +17: icsFantasmas + _icsEntrega — la memoria de entregas pasa a guardar título/día/hora para poder NOMBRAR lo colgado, no solo contarlo (11 sep)  # antes 1074,  # +50: icsUid/icsNuevas/_ics24h/_icsUtc — dueño único de «cómo se llama esta función en un calendario»; lo consultan el .ics, la resta de lo ya entregado y el puente nativo de iOS (10 sep)  # antes 1024,  # +4: el comentario del dueño del póster decía «siempre generativo, ignora f.poster» y su propia línea decía lo contrario — 4 líneas de porqué valen menos que 57 eventos sin su afiche (8 sep)  # antes 1020,  # +20: abiertaLabel/abiertaRango — la actividad ABIERTA dice su fase donde las demás dicen su duración; viven junto a durFmt, que es su par (7 sep)  # antes 1000,  # +6: la fusión de la rama de QAFF con main — las dos tocaron el archivo y el techo cuenta el resultado (4 sep)  # antes 994,  # +7: la cuenta del cruce marca el fin como estimado si la duración no está publicada (4 sep)  # antes 987,  # +18: hayEvento pasa a ser dueño único del sustantivo (obras vs actividades), con su porqué (2 sep)  # antes 969,  # +8: festivalCities marca la ciudad cuya programación cayó entera — dueño único de la hoja de apertura y del filtro de Lugar (Juan, 2 sep)  # antes 961,  # +7: el interruptor de Prensa entra a planInputSignature — apagarlo dejaba el Plan en un pase que ya no existía — 30 ago  # antes 954,  # +17: la LISTA pregunta al mismo dueño que el grid — 207 de 215 compuestos son is_cortos y el gate viejo los dejaba fuera — 26 ago  # antes 926,  # +28: getFilmPosterMini + cableado de lista/thumb/stack a la mini — 25 ago  # antes 898,  # +14: rótulo/firma en los llamadores + halo en el póster grande — 24 ago  # +1: el camino #8 pasa el dato compuesto — 24 ago  # +6: badge PRENSA en _metaBadges — 23 ago  # +17: legacyProgramParts — el programa «A + B» usa la forma C — 21 ago  # +5: la sección nunca se pinta con fill undefined — 19 ago
        'src/view/agenda.js': 2452,  # +7: el bloque corto dice el nombre en dos renglones (29 dic)  # antes 2434,  # +2: Intereses dice la hora si hay una sola función (29 dic)  # antes 2432,  # +3: _junto: «Sala 2» no se parte (27 dic)  # antes 2422,  # +4: más sedes en Intereses y lo ya planeado (27 dic)  # antes 2418,  # +6: la función que cruza la medianoche y la hora inicial del calendario (27 dic)  # antes 2412,  # +8: razón «con invitación» y días de tu lugar en Intereses (27 dic)  # antes 2404,  # +6: «OTRA SEDE» en la fila del Plan (26 dic)  # antes 2398,  # +18: función compacta, ajuste de hora plegado en la línea del aviso (16 dic)  # antes 2380,  # +3: el ojo de una vista en ámbar (12 oct)  # antes 2377,  # +28: fila de boleta, banda «N sin boleta» y su filtro (#1077) (12 oct)  # antes 2349,  # +3: la línea de invitación a la cuenta bajo «Compartir mi festival» (10 oct)  # antes 2346,  # +25: prioridades visibles en Planear, «Choca con tu disponibilidad» y prioridades primero en No incluidas (#1060, 10 oct)  # antes 2321,  # +1: import de recap.js — el recorrido de «Tu festival» vive en su módulo (#1055, 9 oct)  # antes 2320,  # +2: la tarjeta del Diario de un evento lleva solo el ojo (27 sep)  # antes 2318,  # +12: ojo «no la vi» y nota en el Diario (24 sep)  # antes 2306,  # +18: retraso v2 — barra con la espera, horas reales y control − / + en la tarjeta; bloque corrido en el calendario (25 sep)  # antes 2288,  # +13: «Salís HH:MM» en la fila y el contorno de lo que te perdés en el calendario (25 sep)  # antes 2275,  # +5: el Plan vivo de Sugerencias es lo que no TERMINÓ, no lo que «ya no llegás» — la función en curso no deja hueco (20 sep)  # antes 2270,  # +8: el aviso de lo que quedó colgado en el calendario — se nombra porque no se puede retractar (11 sep)  # antes 2262,  # +14: el botón de exportar con dos estados — con memoria de lo entregado y plan crecido ofrece la resta (10 sep)  # antes 2248,  # -1: la fila de Disponibilidad se delega a su dueño (renderAvFilaHTML) y renderAvBlocks pinta la superficie entera (10 sep)  # antes 2249,  # +18: la fila de Disponibilidad con DOS estados — vacía ofrece (la pregunta sale del sheet) y con bloques encabeza; el porqué medido va en el comentario porque es la razón por la que la usuaria de TIFF guardó un plan sin verla (10 sep)  # antes 2249,  # +18: la actividad ABIERTA en Planear (aparte del contador, vacío honesto) y en Mi Plan (carril bajo la cabecera + fila «Sin hora fija») (7 sep)  # antes 2231,  # +15: el titular del Plan nombra la ciudad cuando el filtro la restringe (4 sep)  # antes 2216,  # +8: la fila de Intereses deja de decir «Vista» dos veces — el dato muestra la sección (4 sep)  # antes 2208,  # +13: «qué viste» se pregunta al dueño único en las 4 puertas del modo Recuerdo (auditoría 4 sep)  # antes 2195,  # +4: la hora de salida se marca estimada cuando la duración no está publicada (4 sep)  # antes 2191,
        'src/controller/loader.js': 810,  # +2: de noche abre en el próximo día (27 dic)  # antes 808,  # +2: el sello RETIRADA exige programa recién bajado (26 dic)  # antes 806,  # +6: abrir con la copia guardada y decirlo (26 dic)  # antes 800, el tope general
        'src/view/programa.js': 840,  # +3: palmarés con afiches de verdad (28 dic)  # antes 837,  # +2: ganadorasDe, una cuenta para tira, globo y hoja (28 dic)  # antes 835,  # +1: menciones con título / «Hasta» en lo abierto (28 dic)  # antes 834,  # +5: los avisos plegados (27 dic)  # antes 829,  # +3: _quitarVelo, el velo de Lugar y Sección, 27 dic 2026 # antes 828  # +3: los días de la obra son los del lugar elegido (27 dic)  # antes 825,  # +13: la barra «En tu Plan» en la lista (26 dic)  # antes 812,  # +12: hoy abre en la próxima función (26 dic)  # antes 800, el tope general
        'src/main.js': 1902,  # +1: instalarMesas (30 dic)  # +1: del corto a su programa (29 dic)  # antes 1900,  +1: la acción alternarAvisos (27 dic)  # antes 1899,  # +2: las recientes del buscador (27 dic)  # antes 1897,  # +1: la acción searchTodas (26 dic)  # antes 1896,  # +2: la barra del Plan sigue a savedAgenda (26 dic)  # antes 1894,  # −17: la preselección del splash la decide el riel (24 dic)  # antes 1911,  # +2: los modos del equipo en la Cuenta (23 dic)  # antes 1909,  # +6: tocar el aviso del recap del año lo abre (22 dic)  # antes 1903,  # +5: _fichasYPortada en los tres canales vivos — la ficha no sube la versión, así que volver de segundo plano no la veía (19 oct)  # antes 1898,  # +4: refrescarFichas en el arranque — la portada se re-dibuja si el índice trae otra ficha (afiche, fechas, festival nuevo) sin publicar la app (Etapa 2·B1, 19 oct)  # antes 1894,  # +3: __otfAbrirAviso — destino del aviso tocado en iOS (15 oct)  # antes 1891,  # +11: __otfWatchDelay + setOwnDelayCb — retraso marcado en el reloj llega a Mi Plan (14 oct)  # antes 1880,  # +2: acciones toggleBoleta y toggleSoloSinBoleta (12 oct)  # antes 1878,  # +1: la acción invitarCuenta (10 oct)  # antes 1877,  # +1: la acción abrirCompartirPlan (#1064)  # antes 1876,  # +3: Android — tocar el aviso «Tu festival» abre Mi Plan (#1055 F3, 9 oct)  # antes 1873,  # +2: acción abrirCompartirFestival + import de story.js — «Tu festival» #1055 (9 oct)  # antes 1871,  # +3: acciones del buscador ampliado — persona, lugar y día (7 oct)  # antes 1868,  # +1: la Live Activity se corrige al volver a la app (28 sep)  # antes 1867,  # +13: botón atrás de Android (APK v9, @capacitor/app) — cierra la hoja o minimiza (28 sep)  # antes 1854,  # +5: «Cómo llegar» abre Google Maps en Android (28 sep)  # antes 1849,  # +2: acciones del ojo y la nota del Diario (24 sep)  # antes 1847,  # +1: acción quedarmeHastaFinal — «Ir a las dos» (25 sep)  # antes 1846,  # +16: ResizeObserver sobre .topbar — la variable sticky SIGUE al chrome en vez de fijarse en sitios a mano; la franja bajo TRASLADADO en QAFF (captura de Juan, 15 sep) era la variable vieja tras encoger el chrome  # antes 1830,  # +1: olvidarFantasmas en el despachador (11 sep)  # antes 1829,  # +14: `?simTime=` fija el reloj ANTES del arranque — sin eso lo que el boot decide mirando la hora quedaba fuera de toda prueba (4 sep)  # antes 1815,  # +6: el que abre la ficha no se veta a sí mismo con data-stop — el póster de Mi Plan no abría (4 sep)  # antes 1809,  # +10: #dbg-ver sale del BUILD_VERSION que corre, no de un literal de mayo — 31 ago  # antes 1799,  # +12: el listener de captura honra data-stop — «Agendar» en NO INCLUIDAS abría además la ficha y te dejaba ahí — 30 ago  # antes 1787,  # +7: closeCitySheet al ACTION_REGISTRY — la hoja de ciudad prometía cerrarse tocando el fondo y el registro no la tenía (fallo mudo) — 30 ago  # antes 1780,  # +4: el botón de DESHACER declara su intención (data-restaurar) — usa la misma acción que agendar y sin la marca preguntaría lo que no toca — 26 ago  # antes 1776,  # +4: sameEntry al TEST BRIDGE — el test pregunta al dueño, no reimplementa la identidad — 25 ago  # antes 1772,  # +4: los tres canales vivos también refrescan DATOS (capa 2, live-refresh) — 24 ago  # +15: canales de update fuera del guard de SW + guardián de que no vuelvan (bug iOS sin updates) — 24 ago  # +5: el clic de corto en el palmarés abre su ficha — 24 ago  # +41: canal #4 — poll en primer plano que OFRECE la actualización (doctrina T97) — 24 ago  # +1: accion togglePressScreenings — 23 ago  # +2: acciones openPalmares/closePalmares — 23 ago  # +5: acciones de la hoja de clave de revisión — 23 ago  # +29: vista previa por ?fest= — que el equipo de un festival revise su montaje sin publicarlo — 21 ago
        'src/i18n/i18n.js': 1850,  # +3: «Ver los N resultados», es/en/pt (29 dic)  # antes 1847,  # +8: qué es cada forma de compartir y «Ya pasaron» (28 dic)  # antes 1839,  # +6: avisos, sedes y «ya en tu Plan», en es/en/pt (27 dic)  # antes 1833,  # +6: «Quedan por fuera» y «Fin del día», en es/en/pt (27 dic)  # antes 1827,  # +6: «Quizás buscabas», «Recientes» y «Borrar», en es/en/pt (27 dic)  # antes 1821,  # +6: RETIRADA y «Tu boleta es para…», en es/en/pt (26 dic)  # antes 1815,  # +9: el aviso que nombra todas las que salen y «Ver las N obras», en es/en/pt (26 dic)  # antes 1806,  # +13: otra sede, se canceló y boleta que queda fuera, en es/en/pt (26 dic)  # antes 1793,  # +12: «Falta guardar tu último cambio» y «Sin señal. Ves lo guardado…» en es/en/pt (26 dic)  # antes 1781,  # +4: «Ver todos», «Todos los festivales» y «Ir a {año}» del splash 2027, menos las dos que se fueron (24 dic)  # antes 1777,  # +3: enlace a la política de privacidad, es/en/pt (23 dic)  # antes 1774,  # +9: Asistente, Coordinador y Voluntario en es/en/pt (23 dic)  # antes 1765,  # +2: el aviso del 5 de enero del recap, es/en (22 dic)  # antes 1763,  # +4: «Mi festival fue» y «h en sala» del recap, es/en (22 dic)  # antes 1759,  # +54: textos del recap «Tu 2026 en festivales» en es/en (22 dic)  # antes 1721,  # +3: fest_moved_label en es/en/pt (4 sep)  # antes 1718,  # +3: fest_ended_label en es/en/pt (4 sep)  # antes 1715,  # +3: res_en_ciudad en es/en/pt (4 sep)  # antes 1712,  # +6: badge_duracion + aviso_dur_estimada en es/en/pt (4 sep)  # antes 1709,  # +3: ics_dur_estimada en es/en/pt — el calendario dice de dónde salen los 90 min (4 sep)  # antes 1706,  # +3: cta_deshacer en es/en/pt — la vuelta atrás al quitar de Intereses, auditoría A-2 (3 sep)  # antes 1703,  # +6: pre_actividades_planear y pre_actividad_planear en es/en/pt — aprobado por Juan (2 sep)  # antes 1697,  # +3: export_compartir_sin_nombre en es/en/pt — compartir el Plan deja de exigir nombre (aprobado por Juan, 2 sep)  # antes 1694,  # +6: pre_obras_planear/pre_obra_planear — 1 sep  # antes 1688,  # +3: plan_falta_intereses — PLANEAR y MI PLAN dejan de tener el mismo titular — 31 ago  # antes 1685,  # +6: dia_sin_funciones_ciudad(+_sub) — el vacío del día con SOLO ciudad puesta no culpa a sección/sede — 30 ago  # antes 1679,  # +3: conflict_choca_intro_bloque — «función» no se le dice a un taller — 30 ago  # antes 1676,  # +3: bar_prensa_corto en es-en-pt — el filtro de Prensa gana etiqueta (una usuaria no lo encontraba) — 26 ago  # antes 1673,  # +12: vov_titulo/cuerpo/repetir/mudar en es-en-pt (los TRES: el revert anterior dejó la lección de que el PT se queda atrás) — 26 ago  # antes 1661,  # revert #746/#747 (25 ago): las claves del diálogo salieron con la función  # +6: update_disponible/update_cta es-en-pt — 24 ago  # +6: el día vacío dice que el festival no programa, no que ajustes filtros — 24 ago  # +9: Prensa e Industria en es/en/pt — 23 ago  # +36: las strings del palmarés en es/en/pt — 23 ago  # +12: cadenas de festival en revisión (es/en/pt) — 23 ago  # +3: av_recalcular en es/en/pt — 18 ago
        'src/controller/sheets-controller.js': 1975,  # +3: el aviso parcial trae el enlace y el corto en varios programas dice la función (29 dic)  # antes 1972,  # +4: _bandaCon y _lineaObra: compra y datos con una sola forma (29 dic)  # antes 1968,  +10: _unaVez: el aviso y su enlace, una sola vez (29 dic)  # antes 1958,  # +9: cerrarFichas y _secLink: la sección del corto también lleva a su lista (28 dic)  # antes 1949,  # +6: en lo que ya pasó manda «Vista» (28 dic)  # antes 1943,  # +2: los botones del choque nombran su obra (28 dic)  # antes 1941,  # +13: las horas de hoy en «¿Cuándo NO podés ir?» (27 dic)  # antes 1926,  # +3: la sala en la sede y las filas de una abierta, alineadas (27 dic)  # antes 1923,  # +1: los avisos de la ficha, solo de lo que falta (27 dic)  # antes 1922,  # +5: del corto se vuelve al programa al día y la sede empieza por lo que falta (27 dic)  # antes 1917,  # +8: la boleta de cada función en su fila (27 dic)  # antes 1909,  # +30: la hoja de choque muestra y saca TODAS las que chocan, cancelar no toca el Plan, y «Atrás» cierra las siete capas que faltaban (26 dic)  # antes 1875,  # +1: al reemplazar por una función mudada, la entrada vieja sale (26 dic)  # antes 1874,  # +1: el botón atrás cierra la vista por meses del splash (24 dic)  # antes 1873,  # +1: el botón atrás le habla primero al recap del año (22 dic)  # antes 1872,  # +3: engancha _tactoEstrellas (estrellas.js) en las dos hojas que califican (15 dic)  # antes 1869,  # +8: la abierta de varios días es UNA fila en la ficha (21 oct)  # antes 1859,  # +4: la fila INICIO en la banda de avisos — la obra empieza después de que abre la función (Parapeto, BHFF, 15 oct)  # antes 1855,  # +8: la línea de invitación a la cuenta en «¡Tu Plan está listo!» e invitarCuenta (10 oct)  # antes 1847,  # +6: programa y actividad muestran DESCRIPCIÓN y la leen de su campo, la obra SINOPSIS (7 oct)  # antes 1841,  # +4: la fila EN LÍNEA en la banda de avisos, con el link al canal (Fantasmagoría 8, 30 sep)  # antes 1837,  # +2: la fila «con invitación» en la banda de avisos, fuera de la de precio (BIFF 12, 29 sep)  # antes 1835,  # +3: la hoja de calificar no abre para un evento [califica-dueno] (27 sep)  # antes 1832,  # +5: la cuenta del Diario se repinta con el muro (24 sep)  # antes 1827,  # +76: «Ir a las dos» en la hoja de conflicto: oferta, segunda advertencia y deshacer (25 sep)  # antes 1751,  # +3: la fila del distintivo en la banda de avisos — misma píldora que la tarjeta + el texto entero del festival, que es la forma de esa banda (23 sep)  # antes 1748,  # +17: el pie de la ficha tiene dueño (pelFootHTML) y se repinta cuando Vista cambia con la ficha abierta (21 sep)  # antes 1731,  # −66: la tabla de países sale a la fuente única generada (esta rama); el techo BAJA con ella, que es lo que pide este guardián  # antes 1797,  # +14: el precio se dice de las funciones VIVAS — la banda listaba como CON BOLETA funciones que ella misma marca CANCELADA (4 sep)  # antes 1783,  # +6: el aviso se deriva de las FUNCIONES (la ficha de corto no tiene film propio)  # antes 1777,  # +6: Avisos dice cuando la duración no está publicada — es un rasgo de la función, como el Q&A (4 sep)  # antes 1771,  # +8: el día se muestra con su número en las 4 superficies — 9 de 15 festivales repiten nombre de día (2 sep)  # antes 1763,  # +22: la hoja «¡Tu Plan está listo!» adopta la fila canónica — era la única de las 6 listas de obras sin póster y la única encajada; entran el thumb por el dueño único, la línea «día · hora» y el rango del pie, y sale la fórmula de rango duplicada — 2 sep  # antes 1741,  # +7: el .map(t=>) que pisaba la t() de i18n y tumbaba la hoja del tope + el chip del día usa .on — 30 ago  # antes 1733,  # +15: la FICHA pregunta al mismo dueño que grilla y lista (era el 4º sitio con el gate is_programa) + la lista de obras deja de exigir is_cortos — 26 ago  # antes 1718,  # revert #746 (25 ago)  # +7: icono de prensa en la fila de función — 24 ago  # +29: openPalmares/closePalmares — el palmarés usa el patrón sheet del Diario — 23 ago  # +4: el nombre completo del festival en la tapa, vía festivalTagline (18 ago)
        # config.js es DATA de festival (FESTIVAL_CONFIG, VENUES, NOTICES y ahora
        # PALMARES). El palmarés de FICDEH son 19 entradas + el porqué de tres
        # correcciones sobre la fuente, que valen más escritas que ahorradas.
        'src/controller/persistence.js': 822,  # +5: lo quitado en otro teléfono no vuelve (27 dic)  # antes 817,  # +17: lo marcado sin cuenta se suma a la cuenta (27 dic)  # antes 800 (el general)
        'src/controller/handlers.js': 1360,  # +1: el corazón de la ficha, secundario en lo que ya pasó (28 dic)  # antes 1359,  # +7: nombrar lo que queda fuera al reemplazar el Plan (27 dic)  # antes 1352,  # +1: la ficha se abre encima del buscador (27 dic)  # antes 1351,  # +1: el corazón del corto responde (27 dic)  # antes 1350,  # +3: el aviso «Ya está en tu Plan» dice para cuándo es tu boleta (26 dic)  # antes 1347,  # +2: quitar una función no toca la otra de la misma obra (26 dic)  # antes 1345,  # +2: cambiar una función no toca la otra de la misma obra (26 dic)  # antes 1343,  # +14: el cambio pregunta antes de tocar el Plan y nombra todo lo que sale (26 dic)  # antes 1325,  # +21: la boleta que la opción nueva deja fuera, y la función mudada de ciudad (26 dic)  # antes 1304,  # +19: abrirAviso — el aviso de Boleta abre Mi Plan en su día con «sin boleta» (15 oct)  # antes 1285,  # +18: applyOwnCloudDelay — retraso tuyo que llega del reloj, sin re-escribir la nube (14 oct)  # antes 1267,  # +12: sacar una vista del Diario se puede deshacer (12 oct)  # antes 1255,  # +25: toggleBoleta y toggleSoloSinBoleta (#1077) (12 oct)  # antes 1230,  # +13: watchedMeta — en qué función se vio cada obra (botón del Plan la traía y la descartaba; desde la ficha se infiere solo con UNA función) — «Tu festival» #1055 (9 oct)  # antes 1217,  # +12: quitar de Mi Plan es un toque con «Deshacer» en el aviso; el modal queda solo para el taller que se lleva todas sus sesiones (7 oct, Juan)  # antes 1205,  # +22: diaryToggleVista/diaryNotaCerrar — el ojo del Diario saca lo deducido por el Plan (24 sep)  # antes 1183,  # +3: toggleWatched avisa a la ficha abierta en sus dos ramas (21 sep)  # antes 1180,  # +13: confirmReplace en Mi Plan REVALIDA y pregunta con la hoja de conflicto — dos funciones encimadas se escribían en silencio (20 sep)  # antes 1167,  # +6: Interés en una actividad ABIERTA va directo a Mi Plan y sale sin preguntar — para ella Interés y Plan son lo mismo (7 sep)  # antes 1161,  # +13: quitar de Intereses ofrece «Deshacer» y repone los 3 conjuntos, auditoría A-2 (3 sep)  # antes 1148,  # +11: las compañeras de función son la INTERSECCIÓN, no la unión — un toque metía 15 obras ajenas (recorrido de usuario) — 30 ago  # antes 1137,  # +4: el aviso de reprogramada declara {mudar:true} — T52/AV04 lo cazaron — 26 ago  # antes 1133,  # +28: «verla otra vez» rehecha — no-op por sameEntry, conflicto sin excluirse a sí misma, modal de 3 acciones y el taller ruteado entero (H6+H7 del informe) — 26 ago  # antes 1105,  # revert #746/#748 (25 ago): «verla otra vez» salió — ver el informe adversarial  # +4: {mudar:true} — «Actualizar» una reprogramada no pregunta (T52) — 25 ago  # antes 1145,  # +40: «verla otra vez» — el diálogo de obra repetida y el borrado por función — 25 ago  # antes 1105,  # +2: el límite de prioridades mide las vivas (prioLiveCount) (17 ago)  # +26: includeAnyway — agendar la que solo choca por el Q&A, marcada como decisión deliberada (17 ago)  # +12: _vueltaA — el toast nombra la sección REAL donde reaparece (la prioridad sobrevive al desmarcar) (16 ago)  # +6: los dos toasts dicen «también en Intereses», solo cuando de verdad sumaron (16 ago)  # +18: el squeeze y «+ Incluir» usan el dueño del predicado (el plan volvía a cruzar ciudades al GUARDAR) (16 ago)  # +8: el toast del programa dice cuántas obras y por qué (15 ago)  # +45: taller multi-día — addRecurringBlock/removeRecurringBlock (bloque entero en un solo commitPlan) (8 ago)  # +15: acciones del sheet de ciudad (7 ago)  # +20: anclaje de función en toggleWL, simétrico al quitar (29 jul)
    }
    # src/config.js NO tiene techo (Juan, 23 ago 2026). Es DATA de festival
    # —FESTIVAL_CONFIG, VENUES, NOTICES, PALMARES— y crece con cada onboarding,
    # por construcción y para siempre. Un techo sobre un archivo que legítimamente
    # crece sin fin es un techo que se sube sin fin: en un solo día subió cuatro
    # veces (747→807→885→925→926).
    #
    # Y cada subida tenía un costo oculto: el techo vive en validate.py, que SÍ es
    # código de app, así que todo PR de DATOS que agregara una línea a config.js
    # arrastraba un cambio de código y [frontera] lo marcaba como mixto. Le pasó
    # al PR del afiche de «Los bibliotecarios» y le iba a pasar a cada onboarding.
    # La medida no protegía nada y ensuciaba la frontera; se retira.
    #
    # Lo que sí lo vigila y sigue en pie: [frontera] (que no mezcle), los
    # validadores de festival, y que su contenido sea declarativo — este chequeo
    # medía LÍNEAS, que en un archivo de datos no dice nada sobre su salud.
    _SIN_TECHO = {'src/config.js'}
    _over = []
    for _f in _glob.glob('src/**/*.js', recursive=True):
        _f = _f.replace('\\', '/')
        if _f in _SIN_TECHO:
            continue
        _n = sum(1 for _ in open(_f, encoding='utf-8'))
        _ceil = _ALLOW.get(_f, _CAP)
        if _n > _ceil:
            if _f in _ALLOW:
                _over.append(f"{_f}: {_n} líneas > techo {_ceil} (creció — bajá el techo si es intencional)")
            else:
                _over.append(f"{_f}: {_n} líneas > {_CAP} (módulo nuevo demasiado grande — partir o allowlist con justificación)")
    if _over:
        fail(check, 'módulo(s) sobre su techo de líneas: ' + '; '.join(_over))
    else:
        ok(check, f'ningún módulo sobre su techo (nuevos <{_CAP}; {len(_ALLOW)} grandes grandfathered no crecieron)')
except Exception as _e:
    warn(check, f'no se pudo verificar module-size: {_e}')

# ── [test-salida-muda] una salida temprana en un test tiene que sonar ─────────
# Un `return;` suelto en el cuerpo de un test lo apaga SIN dejar rastro: el
# informe lo cuenta como verde y nadie se entera de que no midió nada. No es
# hipotético — T146 protegía que el desvanecido del dropdown fuera condicional,
# su festival de prueba encogió a 8 opciones, dejó de desbordar el panel, y el
# test se fue por su `return` durante quién sabe cuánto (medido y arreglado el
# 4 sep 2026, PR #847).
#
# Las dos formas honestas de no medir son ruidosas y las dos sirven:
#   · una AFIRMACIÓN — `expect(r.sinBoton, '…').toBeUndefined()` — cuando la
#     premisa es parte del contrato del test y su ausencia es un fallo;
#   · un `test.skip(cond, 'razón')` cuando el festival de turno legítimamente no
#     tiene el caso: sale contado como «skipped» en el informe, que es visible.
#
# LÍNEA BASE, no barrido: las 34 de hoy quedan grandfathered por archivo. Se
# congelan porque no todas son iguales —algunas son saltos legítimos entre
# festivales y forzarlas a afirmar las rompería—, y cada una pide un juicio
# propio. Lo que este check impide es que el número CREZCA: se medió que la
# clase estaba creciendo rápido (1 en julio, 20 en agosto, 13 en los primeros
# cuatro días de septiembre), así que un techo acá se cobra la misma semana.
#
# Los `return` DENTRO de un bucle o de un callback no cuentan: ahí saltar un
# elemento es lo correcto. Solo se miran los del cuerpo del test.
check = 'test-salida-muda'
try:
    import glob as _glob, re as _re

    def _cuerpos_anidados(_c):
        """Rangos [abre, cierra] de todo bloque interno: bucles, callbacks, if."""
        _r = []
        for _m in _re.finditer(r'=>\s*\{|\bfunction\s*\w*\s*\([^)]*\)\s*\{'
                               r'|\.(?:forEach|map|filter|some|every)\s*\('
                               r'|(?<![\w.])for\s*\(|\bif\s*\(', _c):
            _i = _m.end()
            if _c[_i - 1] == '{':
                _abre = _i - 1
            else:
                _p, _abre = 0, None
                while _i < len(_c):
                    _ch = _c[_i]
                    if _ch == '(':
                        _p += 1
                    elif _ch == ')':
                        if _p == 0:
                            break
                        _p -= 1
                    elif _ch == '{' and _p == 0:
                        _abre = _i
                        break
                    elif _ch == ';' and _p == 0:
                        break
                    _i += 1
                if _abre is None:
                    continue
            _d = 0
            for _j in range(_abre, len(_c)):
                if _c[_j] == '{':
                    _d += 1
                elif _c[_j] == '}':
                    _d -= 1
                    if _d == 0:
                        _r.append((_abre, _j))
                        break
        return _r

    def _salidas_mudas(_ruta):
        _s = open(_ruta, encoding='utf-8').read()
        _idx = [_m.start() for _m in _re.finditer(r"^\s*test\(\s*['\"]", _s, _re.M)]
        _out = []
        for _k, _a in enumerate(_idx):
            _b = _idx[_k + 1] if _k + 1 < len(_idx) else len(_s)
            _c = _s[_a:_b]
            _rg = _cuerpos_anidados(_c)
            for _m in _re.finditer(r'^\s*(?:if\s*\([^\n]*\)\s*)?return\s*;', _c, _re.M):
                _q = _m.start()
                # prof 0 = suelto en el cuerpo; 1 = dentro del callback del test.
                # Más que eso ya es un bucle o un if anidado: no cuenta.
                if sum(1 for _x, _y in _rg if _x < _q < _y) <= 1:
                    _out.append(_s[:_a + _q].count('\n') + 1)
        return _out

    # Línea base al 4 sep 2026. Solo puede BAJAR: cuando un test cambie su
    # `return` por una afirmación o un test.skip, bajá el número acá.
    # DRENADA COMPLETA (4 sep 2026): las 34 pasaron a ser afirmaciones de
    # premisa. Ninguna necesitó `test.skip`: todas apuntan a UN festival fijo,
    # así que el caso que miden o está en su fixture o el test no mide nada —
    # que es justo lo que ahora dicen en voz alta. La línea base queda VACÍA a
    # propósito: desde acá cualquier `return;` suelto en un test es nuevo.
    _BASE = {}
    _mal, _sobra, _total = [], [], 0
    for _f in sorted(_glob.glob('tests/**/*.spec.js', recursive=True)):
        _f = _f.replace('\\', '/')
        _hits = _salidas_mudas(_f)
        _total += len(_hits)
        _tope = _BASE.get(_f, 0)
        if len(_hits) > _tope:
            _nuevas = ', '.join(f'línea {_l}' for _l in _hits[_tope:])
            _mal.append(f'{_f}: {len(_hits)} salidas mudas > línea base {_tope} ({_nuevas})')
        elif len(_hits) < _tope:
            _sobra.append(f'{_f}: {len(_hits)} (la base dice {_tope})')
    if _mal:
        fail(check, 'un `return;` suelto apaga el test en silencio — usá '
                    '`expect(cond, "…").toBeUndefined()` o `test.skip(cond, "razón")`: '
                    + '; '.join(_mal))
    elif _sobra:
        ok(check, f'{_total} salidas mudas, ninguna nueva — bajá la línea base: '
                  + '; '.join(_sobra))
    else:
        ok(check, f'{_total} salidas mudas grandfathered, ninguna nueva')
except Exception as _e:
    warn(check, f'no se pudo verificar test-salida-muda: {_e}')

# ── [layer-direction] las dependencias apuntan hacia adentro ───────────────────
# La modularidad por capas solo se sostiene si las dependencias van en UNA
# dirección: domain (puro) ← state/storage ← controller/view ← main. Una capa
# interna que importa de una externa invierte el flujo y reintroduce el
# acoplamiento que la migración a módulos (Fase 6-8) eliminó. Este check congela
# esa dirección como contrato: medir, no suponer (auditoría jul 2026).
#   · domain/ no importa de controller/ ni view/  (0)
#   · state/ y storage/ no importan de controller/ ni view/  (0)
#   · view/ no importa de controller/  EXCEPTO la allowlist de lecturas de estado
#     derivado (getConsensusMap: cache vivo de la suscripción Realtime, controller-owned).
check = 'layer-direction'
try:
    import glob as _glob
    # (símbolo, módulo) permitidos como lectura view→controller. Estado derivado que
    # el controller posee y el view solo LEE — no es llamada a orquestador. Crecer
    # esta lista es una decisión consciente y revisada, no un accidente silencioso.
    _VIEW_CTRL_ALLOW = {('getConsensusMap', 'delays-cloud')}
    _viol = []
    def _imports_from(_src, _layers):
        # devuelve lista de (símbolos, módulo-base) importados de esas capas hermanas
        out = []
        for _m in re.finditer(r"import\s+(?:\{([^}]*)\}|[\w*]+)\s+from\s+'\.\./(" + '|'.join(_layers) + r")/([\w-]+)\.js'", _src):
            syms = [s.strip().split(' as ')[0].strip() for s in (_m.group(1) or '').split(',') if s.strip()]
            out.append((syms, _m.group(3)))
        return out
    # domain, state, storage → NO controller/view
    for _layer in ['domain', 'state', 'storage']:
        for _f in _glob.glob(f'src/{_layer}/*.js'):
            _s = open(_f, encoding='utf-8').read()
            if _imports_from(_s, ['controller', 'view']):
                _viol.append(f"{_f} importa de controller/view (capa interna → externa)")
    # view → controller solo lo allowlisted
    for _f in _glob.glob('src/view/*.js'):
        _s = open(_f, encoding='utf-8').read()
        for _syms, _mod in _imports_from(_s, ['controller']):
            for _sym in _syms:
                if (_sym, _mod) not in _VIEW_CTRL_ALLOW:
                    _viol.append(f"{os.path.basename(_f)} importa '{_sym}' de controller/{_mod} (no allowlisted)")
    if _viol:
        fail(check, 'dependencia contra la dirección de capas: ' + '; '.join(_viol))
    else:
        ok(check, 'dependencias apuntan hacia adentro (domain←state/storage←controller/view; view→controller solo allowlist)')
except Exception as _e:
    warn(check, f'no se pudo verificar layer-direction: {_e}')


# ── [id-festival] la clave de FESTIVAL_CONFIG va sin guiones ──────────────────
# tests/helpers.js y una decena de chequeos leen las claves con [a-z0-9]+: una con
# guion les es invisible y el festival queda sin revisar (Festicine Antioquia, 25 nov 2026).
check = 'id-festival'
_cfg_id = open('src/config.js', encoding='utf-8').read()
_cfg_id = _cfg_id[_cfg_id.index('FESTIVAL_CONFIG'):]
_mal_id = [_k for _k in re.findall(r"\n  '([^'\n]+)':\s*\{\s*\n(?:\s*//[^\n]*\n)*\s*(?:id|name|keyArt|group|fullName|shortName)\s*:", _cfg_id) if not re.fullmatch(r'[a-z0-9]+', _k)]
if _mal_id:
    fail(check, 'clave de festival con algo más que letras y números: ' + ', '.join(_mal_id))
else:
    ok(check, 'claves de festival sin guiones')

# ── [staging-provenance] todo sidecar nuevo declara cuándo se capturó ─────────
# El bug de las 48 salas de FICDEH vivió escondido porque nada decía de CUÁNDO
# era cada sidecar. Regla: todo JSON nuevo en festivals/staging/ lleva
# _provenance.capturado (lib.provenance() lo pone solo). Los que existían antes
# de la regla quedan congelados en esta lista — NO añadir nombres nuevos aquí:
# un sidecar nuevo sin fecha es un error, no un candidato a la lista.
check = 'staging-provenance'
try:
    import json as _json, glob as _glob, os as _os
    _LEGACY_SIN_FECHA = {
        'ficdeh-2026-actividades.json', 'ficdeh-2026-boleteria-tuboleta.json',
        'ficdeh-2026-build.json', 'ficdeh-2026-cinemateca-grid.json',
        'ficdeh-2026-confirmaciones-externas.json', 'ficdeh-2026-funciones-barrido.json',
        'ficdeh-2026-geo-auditoria.json', 'ficdeh-2026-posters-src.json',
        'ficdeh-2026-programacion-oficial.json', 'ficdeh-2026-programacion-raw.json',
        'ficdeh-2026-salas-medellin.json', 'ficdeh-2026-title-en-candidatos.json',
        'ficdeh-2026-venues-geo.json', 'ficdeh-2026.json',
        'ficma-2026-crudo.json', 'ficma-2026-franja-ocr.json',
        'ficma-2026-letterboxd.json', 'ficma-2026-ocr.json',
        'ficma-2026-title-en.json', 'ficma-2026-tmdb.json',
        'ficma-2026-venues-geo.json',
        'finca-2026-build.json', 'finca-2026-funciones.json',
        'finca-2026-posters-src.json', 'finca-2026.json',
    }
    _sin = []
    for _f in sorted(_glob.glob('festivals/staging/*.json')):
        _b = _os.path.basename(_f)
        if _b in _LEGACY_SIN_FECHA:
            continue
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            _sin.append(_b + ' (JSON inválido)'); continue
        _pr = _d.get('_provenance') if isinstance(_d, dict) else None
        if not (isinstance(_pr, dict) and (_pr.get('capturado') or _pr.get('recibido'))):
            _sin.append(_b)
    if _sin:
        fail(check, 'sidecar sin _provenance.capturado (usar lib.provenance()): ' + ', '.join(_sin))
    else:
        ok(check, 'todo sidecar nuevo declara cuándo se capturó (legacy congelado: '
                  f'{len(_LEGACY_SIN_FECHA)})')
except Exception as _e:
    warn(check, f'no se pudo verificar staging-provenance: {_e}')

# ── [premiere-sin-badge] un distintivo que la tarjeta no sabe resumir ────────
# `premiere` es texto libre: cada festival escribe el suyo («World Premiere»,
# «Estreno Latinoamericano», «Película de Apertura»). La tarjeta lo resume a UNA
# palabra —APERTURA / CLAUSURA / ESTRENO— con las reglas de `premiereBadgeKey`
# en src/domain/film.js, porque los distintivos van cortos (regla de Juan, 23
# sep 2026).
#
# Un valor que no case con ninguna regla NO pierde el dato: la ficha lo sigue
# mostrando entero en su banda de avisos. Pero se queda sin píldora, y eso es
# justo lo que se vuelve invisible sin que nadie se entere — que es como 170
# funciones llevaron su premiere sin pintar desde que se montó Tribeca. Sale
# como AVISO, con el valor y el festival, para añadir la regla o decidir que no
# la merece.
check = 'premiere-sin-badge'
try:
    import json as _jp, glob as _gp, os as _op, re as _rp
    _dom = open('src/domain/film.js', encoding='utf-8').read()
    _bloque = _rp.search(r'_PREMIERE_REGLAS\s*=\s*\[(.*?)\];', _dom, _rp.S)
    if not _bloque:
        raise RuntimeError('no encuentro _PREMIERE_REGLAS en src/domain/film.js — '
                           'si se renombró, este guardián estaría midiendo el aire')
    _reglas = [_rp.compile(_m.group(1), _rp.I)
               for _m in _rp.finditer(r'/([^/]+)/i', _bloque.group(1))]
    if not _reglas:
        raise RuntimeError('_PREMIERE_REGLAS existe pero sin reglas legibles')
    _sin = {}
    for _f in sorted(_gp.glob('festivals/*.json')):
        try:
            _d = _jp.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        for _x in (_d.get('films') or []):
            _v = _x.get('premiere')
            if isinstance(_v, str) and _v.strip() and not any(_r.search(_v) for _r in _reglas):
                _sin.setdefault(_v.strip(), set()).add(_op.path.basename(_f))
    if _sin:
        for _v, _fs in sorted(_sin.items()):
            warn(check, f'«{_v}» no casa con ninguna regla → sin píldora en la '
                        f'tarjeta ({", ".join(sorted(_fs))})')
    else:
        ok(check, f'todo `premiere` publicado se resume en una palabra '
                  f'({len(_reglas)} reglas)')
except Exception as _e:
    fail(check, f'no se pudo verificar premiere-sin-badge: {_e}')

# ── [nota-capturada-muda] lo que se capturó y nunca salió a la pantalla ───────
# EL HUECO QUE TAPA. `[campo-huerfano]` caza el campo que EMITIMOS y nadie lee.
# Éste caza el contrario: el que el parser SÍ leyó de la fuente y se quedó en un
# campo interno, sin llegar nunca al JSON publicado. No hay síntoma: el dato
# existe en staging, los guardianes pasan, y en la app falta una línea.
#
# Pasó dos veces el mismo día (22 sep 2026, Jardín), y la segunda porque arreglé
# la primera sin preguntar si había más:
#   · `_credito` — 4 talleres publicados sin decir quién los organiza.
#   · `_extra`   — 40 funciones, TODAS. Ahí estaban los ponentes de los paneles
#     (Francisco de Roux, León Valencia, la Defensora del Pueblo), de dónde
#     venían las muestras («Tecnológico de Artes Débora Arango», «Escuela de
#     cine ITM»), 13 conversatorios —que `durationForTravel` suma, así que los
#     cruces se calculaban mal— y la cola del crédito de «La casa del trueno»,
#     que salía con la coma colgando. Lo vio Juan mirando la app.
#
# LA REGLA. En un crudo, todo campo de función que empieza por guion bajo y
# lleva contenido tiene que estar declarado abajo, con su razón. Un campo nuevo
# con guion bajo es un dato capturado que no se publica: o se reparte a campos
# de verdad, o se declara por qué no. Lo que no vale es el silencio.
check = 'nota-capturada-muda'
try:
    import json as _jn, glob as _gn, os as _on
    # Internos POR DISEÑO, cada uno con quién lo consume:
    _INTERNO_OK = {
        '_src':                  'la procedencia de la función; la lee publicar.py',
        '_lamina':               'de qué lámina salió; material de trabajo del verificador',
        '_no_se_publica':        'exclusión explícita, con su razón en el parser',
        '_estreno':              'se consume en `premiere`',
        '_sinopsis_en_disputa':  'decisión declarada: dos fuentes se contradicen',
        '_sin_ficha_en_la_web':  'bandera del informe de cobertura',
        '_provenance':           'cabecera del sidecar',
        '_etapa':                'en qué punto del pipeline va',
        '_corrido':              'el sello del runner',
        '_sede_cruda':           'el nombre crudo antes de la tabla de sedes',
        '_errata_impresa':       'decisión declarada: el impreso se equivoca y se dice dónde',
        '_creditos_fuente':      'de dónde sale el crédito que la lámina no trae (Guatapé); lo lee el revisor',
        '_creditos_por_que':     'por qué ese crédito es de esta obra (Guatapé); lo lee el revisor',
        '_titulo_lamina':        'el título como lo imprime la lámina cuando se publica el de la obra; lo verifica el OCR',
        '_ficha_duplicada':      'decisión declarada: dos obras comparten línea técnica',
        '_qa_fuente':            'de dónde salió el conversatorio',
        '_nota':                 'decisión declarada del montador',
        '_src_ficha':            'procedencia de la ficha',
        '_sinopsis_src':         'procedencia de la sinopsis',
        '_pais_fuente':          'procedencia del país',
        '_duracion_fuente':      'procedencia de la duración',
        '_sinopsis_fuente':      'procedencia de la sinopsis',
        '_duracion_dibujada':    'la duración que el impreso DIBUJA, para contrastarla',
        '_obras_sin_duracion':   'informe de cobertura',
        '_sin_ficha_en_el_pdf':  'bandera del informe de cobertura',
        '_acceso_por_defecto':   'de dónde sale el acceso cuando la función calla',
        '_caleidoscopio':        'el número de tanda; se consume en «· Parte N» del título',
        '_duracion_de':          'de dónde sale la duración de una actividad que el festival no imprime',
    }
    # DEUDA: capturado, NO publicado, y sin decidir todavía CÓMO se muestra.
    # Está acá y no arriba a propósito: declarar algo «interno» para callar al
    # guardián es exactamente lo que el guardián existe para impedir. Sale como
    # aviso en cada corrida hasta que se decida con Juan.
    _DEUDA = {
        ('jardin-2026-crudo.json', '_rotulo'):
            'el rótulo del festival —«ACTO INAUGURAL» en «La creciente», «LECCIÓN '
            'INAUGURAL»—: la app no dice cuál es la función de apertura',
        ('jardin-2026-crudo.json', '_formato'):
            '«Cine foro» en «Volver»: se publica como proyección a secas',
        ('narrarelfuturo-2026-crudo.json', '_modera'):
            'quién modera dos conversatorios; el festival ya terminó',
    }
    _mudos, _deuda_viva = {}, []
    for _f in sorted(_gn.glob('festivals/staging/*-crudo.json')):
        try:
            _d = _jn.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        if not isinstance(_d, dict):
            continue
        for _fn in (_d.get('funciones') or []):
            if not isinstance(_fn, dict):
                continue
            for _k, _v in _fn.items():
                if not _k.startswith('_') or _k in _INTERNO_OK:
                    continue
                if _v in (None, '', [], {}, False):
                    continue
                _b = _on.path.basename(_f)
                if (_b, _k) in _DEUDA:
                    if (_b, _k) not in _deuda_viva:
                        _deuda_viva.append((_b, _k))
                    continue
                _mudos.setdefault(_b, set()).add(_k)
    for _b, _k in _deuda_viva:
        warn(check, f'{_b}:{_k} — {_DEUDA[(_b, _k)]}')
    if _mudos:
        fail(check, 'campo capturado que no se publica ni se declara — repartilo a '
                    'campos de verdad o declaralo en _INTERNO_OK: '
                    + '; '.join(f'{_b}: {", ".join(sorted(_ks))}'
                                for _b, _ks in sorted(_mudos.items())))
    else:
        ok(check, f'ningún crudo guarda dato en un campo mudo sin declarar '
                  f'({len(_INTERNO_OK)} internos, {len(_deuda_viva)} en deuda)')
except Exception as _e:
    warn(check, f'no se pudo verificar nota-capturada-muda: {_e}')


# ══ GUARDIANES DE LA LÓGICA DEL CRUCE Y DEL CONTRATO CON LA APP ══════════════
# Los guardianes anteriores revisan la FORMA del dato. Estos revisan el CRUCE
# que lo produjo y la JUNTA con la app. Nacieron el 13 ago 2026 montando TIFF:
# cinco defectos de cruce y dos de contrato pasaron por tres validadores y 420
# tests sin que nada se pusiera rojo — los cazó Juan mirando la pantalla.
# Documentados en docs/PIPELINE.md §1.6.


# ── [valor-inventado] un valor de config que la app no maneja ────────────────
# HERMANO DE [campo-contrato], y del mismo día. Aquél caza el NOMBRE mal escrito;
# éste caza el VALOR inventado. Los dos son la misma familia: el dato y la app
# hablando idiomas distintos sin que nada se ponga rojo.
#
# El 13 ago 2026 escribí `ticketing_model:'ticketed'` para TIFF. La app solo
# ramifica sobre 'paid' y 'mixed'; con cualquier otra cosa cae al return vacío.
# Resultado: 637 fichas con su enlace de Ticketmaster guardado y SIN botón de
# compra. No lo cazó nada — lo cazó Juan preguntando por qué no veía la
# boletería. El error de fondo: vi 'mixed' en otro festival y DEDUJE que
# existiría un valor para «todo de pago», en vez de leer qué acepta el código.
#
# Regla: para cada campo de FESTIVAL_CONFIG cuyo valor la app compara con ===,
# el conjunto de valores usados tiene que estar contenido en el de valores
# manejados. Los valores manejados se leen DEL CÓDIGO, no de una lista a mano:
# una lista escrita aquí envejecería igual que el bug que persigue.
check = 'valor-inventado'
try:
    import re as _re, glob as _glob
    _cfg = open('src/config.js', encoding='utf-8').read()
    _src = ' '.join(open(_x, encoding='utf-8').read()
                    for _x in _glob.glob('src/**/*.js', recursive=True)
                    if 'config.js' not in _x)
    _CAMPOS = ('ticketing_model', 'posterSource', 'event_kind', 'type')
    _viol = []
    for _campo in _CAMPOS:
        _maneja = set(_re.findall(_campo + r"\s*===?\s*'([^']+)'", _src))
        _maneja |= set(_re.findall(r"'([^']+)'\s*===?\s*[\w.]*" + _campo, _src))
        if not _maneja:
            continue          # la app no ramifica sobre él: nada que validar
        _usa = set(_re.findall(_campo + r":\s*'([^']+)'", _cfg))
        _malos = sorted(_usa - _maneja)
        if _malos:
            _viol.append(f'{_campo}={_malos} — la app solo maneja '
                         f'{sorted(_maneja)}')
    if _viol:
        fail(check, 'valor de config que la app NO maneja (cae al camino vacío): '
                    + '; '.join(_viol))
    else:
        ok(check, 'todo valor de config cae en una rama que la app maneja')
except Exception as _e:
    warn(check, f'no se pudo verificar valor-inventado: {_e}')


# ── [paridad-derivados] un campo DERIVADO existe siempre que exista su fuente ─
# EL HUECO QUE ESTE TAPA, y por qué costó tanto verlo.
#
# `flags` es un campo DERIVADO: no existe en ninguna fuente. Ningún PDF, ningún
# Excel, ninguna web de festival trae banderas — las calculamos del país. Y ahí
# está la trampa: UNA AUSENCIA QUE NUNCA FUE PRESENCIA NO SE NOTA. Si falta un
# título salta a la vista, porque la fuente lo tenía y lo perdimos. Si falta
# `flags` no hay nada río arriba de donde se haya caído.
#
# FICDEH corrió su festival entero con 415 films mostrando país y ninguna
# bandera. Su ensamblador era a medida —PDF, Excel, web y tuboleta— y
# sencillamente nunca escribió el campo; los otros doce festivales lo emiten
# porque sus ensambladores salieron de la plantilla. Nadie lo vio en meses.
#
# La regla: para cada par (fuente → derivado), un film que tenga la fuente
# tiene que tener el derivado. Los pares se declaran acá y se MIDIERON antes de
# entrar: los cuatro primeros se cumplen hoy en los 12 festivales publicados,
# 1.209 films sin una sola excepción. No es una aspiración, es un invariante
# que ya se sostiene y que a partir de ahora no se puede romper en silencio.
#
# OJO con la regla ingenua «campo presente en N-1 festivales»: daría falsos
# positivos con `is_cortos` y `film_list`, que faltan legítimamente donde el
# festival no tiene programas de cortos. La dependencia, no la frecuencia, es
# lo que distingue un hueco de una ausencia legítima.
check = 'paridad-derivados'
try:
    import json as _json, glob as _glob, os as _os, re as _re
    # (fuente, derivado, por qué)
    _PARES = [
        ('day', 'day_order', 'el orden del día lo calcula el ensamblador'),
        ('day', 'time', 'una función con día y sin hora no se puede planear'),
        ('poster', 'posterSource', 'sin fuente, getFilmPoster no sabe si es editorial'),
        ('synopsis', 'synopsis_lang', 'sin idioma declarado, locSynopsis no elige bien'),
    ]
    # `country → flags` es aparte: solo es hueco si la bandera SE PODÍA derivar.
    # Un país que no está en la tabla («Varios», o un idioma colado en el campo)
    # es otro problema, y de ese ya se ocupa [country-flags].
    # Se pregunta al MOTOR, no a un literal del controlador. Cuando la tabla se
    # movió a src/domain/paises.js este regex dejó de encontrar nada, `_TAB`
    # quedó vacío y esta mitad del guardián pasó a no comprobar absolutamente
    # nada — en verde. Un guardián que se queda sin su fuente no falla: calla.
    import sys as _sys4
    _sys4.path.insert(0, 'pipeline')
    import lib as _lib4
    _mapea = _lib4.banderas

    def _vacio(v):
        return v in (None, '', [], {})

    _viol = []
    for _f in sorted(_glob.glob('festivals/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _n = _os.path.basename(_f)
        for _src, _der, _por in _PARES:
            _mal = [x.get('title', '?') for x in (_d.get('films') or [])
                    if not _vacio(x.get(_src)) and _vacio(x.get(_der))]
            if _mal:
                _viol.append(f'{_n}: {len(_mal)} film(s) con «{_src}» y sin «{_der}» '
                             f'({_por}) — p.ej. «{str(_mal[0])[:28]}»')
        _sinf = []
        for _x in (_d.get('films') or []):
            _c = (_x.get('country') or '').strip()
            if not _c or not _vacio(_x.get('flags')):
                continue
            if _mapea(_c):
                _sinf.append(_x.get('title', '?'))
        if _sinf:
            _viol.append(f'{_n}: {len(_sinf)} film(s) con país mapeable y sin «flags» '
                         f'— p.ej. «{str(_sinf[0])[:28]}»')
    if _viol:
        fail(check, 'campo derivado ausente donde su fuente existe: ' + '; '.join(_viol[:4]))
    else:
        ok(check, f'{len(_PARES)+1} pares fuente→derivado sin un solo hueco')
except Exception as _e:
    warn(check, f'no se pudo verificar paridad-derivados: {_e}')


# ── [campo-contrato] el JSON y la app tienen que llamar igual a lo mismo ─────
# EL HUECO QUE ESTE GUARDIÁN TAPA. Todos los demás revisan el dato POR DENTRO:
# que el campo exista, que sea booleano, que las cuentas cierren. Ninguno miraba
# la JUNTA entre el dato y la app. Un JSON impecable y una vista impecable
# pueden no encontrarse nunca, y nada se pone rojo.
#
# Pasó con TIFF el 13 ago 2026: emití `ticketUrl` y sheets-controller lee
# `ticket_url`. Los 638 enlaces de boletería estaban en el JSON y no llegaban a
# ninguna ficha. No lo cazó ningún test —ni los nuestros ni los de la app—: lo
# cazó Juan abriendo la app y preguntando «¿dónde está el enlace?». Lo mismo con
# `tmdbId` contra `tmdb_id`.
#
# La regla es estrecha A PROPÓSITO, para no tener falsos positivos: si un campo
# NO lo lee la app pero SÍ existe su variante en el otro estilo de nombre
# (camelCase ↔ snake_case) y ESA sí se lee, es un error seguro. No es una
# heurística: es la misma cosa escrita de dos formas.
check = 'campo-contrato'
try:
    import json as _json, glob as _glob, os as _os, re as _re
    _src = ' '.join(open(_x, encoding='utf-8').read()
                    for _x in _glob.glob('src/**/*.js', recursive=True))

    # Metadato NUESTRO, no de render: lo consumen el pipeline y los validadores,
    # y que la app no lo lea es correcto. Se declara para que el aviso de «dato
    # muerto» signifique algo — si todo es ruido, nadie lo mira.
    _PIPELINE = {'synopsis_lang', 'tmdb_id', 'tmdbId', 'posterSource', 'day_order',
                 # section_tags: los sellos de TIFF («💎 Unhidden Gems», «🌊 TIFF
                 # Next Wave Selects»). Juan decidió el 13 ago NO mostrarlos. El
                 # dato se conserva porque registra lo que el festival publica
                 # —esas 18 obras llevan el sello de verdad— pero nadie lo pinta,
                 # y eso es deliberado, no un cabo suelto.
                 'section_tags'}

    def _lee(_k):
        # Palabra suelta, no solo `.campo`: la app también desestructura y usa
        # el nombre en literales. Buscar solo `.campo` daba huérfanos falsos
        # («sessions» se lee en 4 sitios y salía como muerto).
        return bool(_re.search(r'\b' + _re.escape(_k) + r'\b', _src))

    def _variantes(_k):
        _snake = _re.sub(r'(?<!^)(?=[A-Z])', '_', _k).lower()
        _camel = _re.sub(r'_([a-z])', lambda m: m.group(1).upper(), _k)
        return {_snake, _camel} - {_k}

    _viol, _huerf = [], []
    for _f in sorted(_glob.glob('festivals/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _campos = set()
        def _rec(_items):
            for _it in _items or []:
                if isinstance(_it, dict):
                    _campos.update(k for k in _it if not k.startswith('_'))
                    _rec(_it.get('film_list'))
        _rec(_d.get('films'))
        for _k in sorted(_campos):
            if _lee(_k):
                continue
            _gemelas = [_v for _v in _variantes(_k) if _lee(_v)]
            if _gemelas:
                _viol.append(f'{_os.path.basename(_f)}: emite «{_k}» y la app lee '
                             f'«{_gemelas[0]}» — el dato no llega')
            elif _k not in _PIPELINE:
                _huerf.append(f'{_os.path.basename(_f)}:{_k}')
    if _viol:
        fail(check, 'mismo dato con dos nombres distintos: ' + '; '.join(_viol[:4]))
    elif _huerf:
        warn(check, f'{len(_huerf)} campo(s) que nadie lee (dato muerto, no error): '
                    + ', '.join(_huerf[:6]))
    else:
        ok(check, 'todo campo publicado tiene quien lo lea')
except Exception as _e:
    warn(check, f'no se pudo verificar campo-contrato: {_e}')


# ── [flag-booleano] un flag de la app es booleano, no la palabra «true» ──────
# La app compara los flags de servicio con `=== true`, no por truthy, y a
# propósito: un badge de precio no se pinta por un valor accidental. El coste de
# esa decisión es que un `"true"` como STRING no rompe nada — simplemente el
# badge no aparece nunca, y nadie se entera hasta que un usuario no ve algo que
# debería estar.
#
# Lo levantó Main el 13 ago 2026 al implementar el badge PREMIUM de TIFF. El
# dato estaba bien, pero el contrato entre el JSON y la vista no lo vigilaba
# nadie. Vale para todos los flags, no solo para premium: basta con que un
# ensamblador lea un CSV o un Excel para que un booleano llegue como texto.
check = 'flag-booleano'
try:
    import json as _json, glob as _glob, os as _os
    _FLAGS = ('premium', 'is_free', 'requires_registration', 'has_qa', 'is_cortos',
              'is_programa', 'isCanadian', 'canadiense')
    _viol = []
    for _f in sorted(_glob.glob('festivals/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        def _mira(_items, _donde):
            for _it in _items or []:
                if not isinstance(_it, dict):
                    continue
                for _k in _FLAGS:
                    if _k in _it and not isinstance(_it[_k], (bool, type(None))):
                        _viol.append(f'{_os.path.basename(_f)} {_donde}'
                                     f'«{str(_it.get("title", "?"))[:28]}»: {_k}='
                                     f'{_it[_k]!r} ({type(_it[_k]).__name__}, no bool)')
                _mira(_it.get('film_list'), _donde + 'film_list/')
        _mira(_d.get('films'), '')
    if _viol:
        fail(check, 'flag que la app compara con === true y NO es booleano: '
                    + '; '.join(_viol[:4]))
    else:
        ok(check, 'todos los flags de servicio son booleanos de verdad')
except Exception as _e:
    warn(check, f'no se pudo verificar flag-booleano: {_e}')


# ── [cruce-inyectivo] un identificador externo, una sola obra ────────────────
# «The Age of Goodbyes» le prestó su lbSlug a otras cuatro obras porque sus
# títulos —«月宫», «咒语»— se normalizaban a cadena VACÍA y la vacía casaba con
# cualquier cosa. Y los dos cortos llamados «The End» (Pelechian 1992, Lindroth
# von Bahr 2026) colapsaron en uno solo al indexar por título.
# Regla: un lbSlug o un tmdb_id no puede quedar asignado a dos obras DISTINTAS.
# Se compara por obra, no por fila: una obra con doce funciones repite su slug
# doce veces y eso es sano.
check = 'cruce-inyectivo'
try:
    import json as _json, glob as _glob, os as _os
    _IDS = ('lbSlug', 'tmdb_id')
    _TIT = ('titulo', 'title', 'titulo_lb', 'nombre')
    _viol = []

    def _recorrer(nodo, ruta, archivo):
        if isinstance(nodo, dict):
            for k, v in nodo.items():
                # `_ya_publicada` son REFERENCIAS a la misma obra en otros
                # festivales (lib.ya_publicada): que repitan su tmdb_id es el
                # punto, no un cruce equivocado (29 sep 2026).
                if k == '_ya_publicada':
                    continue
                _recorrer(v, f'{ruta}.{k}', archivo)
        elif isinstance(nodo, list) and nodo and isinstance(nodo[0], dict):
            for idk in _IDS:
                if not any(idk in r for r in nodo if isinstance(r, dict)):
                    continue
                titk = next((t for t in _TIT
                             if any(t in r for r in nodo if isinstance(r, dict))), None)
                if not titk:
                    continue
                porid = {}
                for r in nodo:
                    if not isinstance(r, dict):
                        continue
                    i, t = r.get(idk), r.get(titk)
                    if i in (None, '', []) or not t:
                        continue
                    porid.setdefault(i, set()).add(t)
                for i, ts in porid.items():
                    if len(ts) > 1:
                        _viol.append(f'{archivo}{ruta}: {idk}={i} en {len(ts)} obras '
                                     f'({", ".join(sorted(ts)[:3])})')
            for r in nodo:
                _recorrer(r, ruta + '[]', archivo)

    for _f in sorted(_glob.glob('festivals/staging/*.json')):
        try:
            _recorrer(_json.load(open(_f, encoding='utf-8')), '', _os.path.basename(_f))
        except Exception:
            continue
    if _viol:
        fail(check, 'identificador externo compartido por obras distintas: '
                    + '; '.join(_viol[:4]))
    else:
        ok(check, 'ningún lbSlug/tmdb_id asignado a dos obras distintas')
except Exception as _e:
    warn(check, f'no se pudo verificar cruce-inyectivo: {_e}')


# ── [cuentas-cuadran] nada se cae del cruce en silencio ──────────────────────
# El ensamblador de TIFF se quedaba con la PRIMERA sección de cada obra y tiraba
# la segunda sin decir nada: 18 obras perdieron una etiqueta y el JSON se veía
# perfecto. Un dato que desaparece callado es peor que uno que falta a gritos.
# Regla: si un sidecar declara `_cuentas`, sus números tienen que cerrar —
# entradas = publicadas + suma de descartes—. Declarar los descartes obliga a
# mirarlos; que sumen impide inventarlos.
check = 'cuentas-cuadran'
try:
    import json as _json, glob as _glob, os as _os
    _malas, _con = [], 0
    for _f in sorted(_glob.glob('festivals/staging/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _c = _d.get('_cuentas') if isinstance(_d, dict) else None
        if not isinstance(_c, dict):
            continue
        _con += 1
        _ent, _pub = _c.get('entradas'), _c.get('publicadas')
        _des = _c.get('descartadas') or {}
        if not isinstance(_ent, int) or not isinstance(_pub, int):
            _malas.append(f'{_os.path.basename(_f)}: falta entradas/publicadas')
            continue
        _sum = sum(v for v in _des.values() if isinstance(v, int))
        if _ent != _pub + _sum:
            _malas.append(f'{_os.path.basename(_f)}: {_ent} entradas ≠ {_pub} publicadas '
                          f'+ {_sum} descartadas ({_ent - _pub - _sum} sin explicar)')
    if _malas:
        fail(check, 'las cuentas del cruce no cierran: ' + '; '.join(_malas[:3]))
    else:
        ok(check, f'{_con} sidecar(s) con cuentas declaradas y cerradas')
except Exception as _e:
    warn(check, f'no se pudo verificar cuentas-cuadran: {_e}')


# ── [sidecar-vacio] un enriquecimiento que no enriqueció es un fallo ─────────
# El script de TMDB de TIFF se pasó una hora reintentando un error de
# certificado SSL y terminó sin escribir nada, porque trataba un fallo de
# transporte como si fuera un tropiezo pasajero de la API. Un script que corre
# hasta el final y no produce dato TIENE que notarse.
# Regla: si un sidecar declara un conteo mayor que cero, la lista que lo
# acompaña no puede estar vacía ni ser toda nula.
check = 'sidecar-vacio'
try:
    import json as _json, glob as _glob, os as _os, re as _re
    _viol = []
    for _f in sorted(_glob.glob('festivals/staging/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        if not isinstance(_d, dict):
            continue
        _listas = {k: v for k, v in _d.items() if isinstance(v, list)}
        for _k, _v in _d.items():
            if not (_k.startswith('_') and isinstance(_v, int) and _v > 0):
                continue
            _base = _k.lstrip('_')
            # OJO con el `or`: una lista VACÍA es falsa, así que
            # `_listas.get(a) or _listas.get(b)` se saltaba justo el caso que
            # este guardián existe para cazar. Se pregunta por presencia, no
            # por verdad — el mismo error que el guardián persigue.
            if _base in _listas:
                _cand = _listas[_base]
            elif _base + 's' in _listas:
                _cand = _listas[_base + 's']
            else:
                continue
            if not _cand:
                _viol.append(f'{_os.path.basename(_f)}: {_k}={_v} pero «{_base}» vacía')
            elif all(x in (None, '', {}, []) for x in _cand):
                _viol.append(f'{_os.path.basename(_f)}: «{_base}» tiene {len(_cand)} '
                             'entradas y todas vacías')
    if _viol:
        fail(check, 'sidecar que declara dato y no lo tiene: ' + '; '.join(_viol[:3]))
    else:
        ok(check, 'ningún sidecar declara un conteo que su lista no respalda')
except Exception as _e:
    warn(check, f'no se pudo verificar sidecar-vacio: {_e}')


# ── [discrepancia-falsa] no acusar de distinto lo que es idéntico ────────────
# La auditoría de directores de TIFF reportó 22 discrepancias. Las 22 eran
# falsas: comparaba «Sue Kim» con «Sue Kim» —tokens de tres letras, conjuntos
# vacíos— y «濱口竜介» con su nombre latino. Una lista de discrepancias que
# contiene idénticos no es una auditoría, es ruido que esconde las de verdad.
# Regla: en cualquier lista de discrepancias o ambigüedades de un sidecar,
# ningún elemento puede tener dos valores que sean iguales al normalizar.
check = 'discrepancia-falsa'
try:
    import json as _json, glob as _glob, os as _os, unicodedata as _ud
    def _n(x):
        if isinstance(x, list):
            x = ' '.join(str(i) for i in x)
        x = _ud.normalize('NFKD', str(x or '').lower())
        x = ''.join(c for c in x if not _ud.combining(c))
        return re.sub(r'[^a-z0-9]+', '', x)
    _viol = []
    for _f in sorted(_glob.glob('festivals/staging/*.json')):
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        if not isinstance(_d, dict):
            continue
        for _k, _v in _d.items():
            if not (_k.startswith('_') and ('discrep' in _k or 'ambigu' in _k)):
                continue
            for _it in (_v if isinstance(_v, list) else []):
                if not isinstance(_it, dict):
                    continue
                _vals = [(kk, _n(vv)) for kk, vv in _it.items()
                         if not kk.startswith('_') and isinstance(vv, (str, list)) and _n(vv)]
                for _i in range(len(_vals)):
                    for _j in range(_i + 1, len(_vals)):
                        if _vals[_i][1] == _vals[_j][1]:
                            _viol.append(f'{_os.path.basename(_f)} {_k}: '
                                         f'«{_vals[_i][0]}» y «{_vals[_j][0]}» son iguales '
                                         f'({_vals[_i][1][:24]})')
    if _viol:
        fail(check, 'discrepancia reportada entre valores idénticos: '
                    + '; '.join(sorted(set(_viol))[:3]))
    else:
        ok(check, 'ninguna lista de discrepancias contiene valores idénticos')
except Exception as _e:
    warn(check, f'no se pudo verificar discrepancia-falsa: {_e}')


# ── [pipeline-circuito] el barrido que nadie consume ──────────────────────────
# El bug real: el barrido escribía programacion-canonica.json y el ensamblador
# leía programacion-oficial.json — dos nombres para lo mismo, y el nuevo quedó
# sin consumidor. Este guardián busca ESE patrón: dentro de un mismo festival,
# un sidecar que se escribe y nadie lee junto a otro del mismo propósito
# (comparten un token largo del nombre) que se lee y nadie escribe.
check = 'pipeline-circuito'
try:
    import re as _re, glob as _glob, os as _os
    _escribe, _lee = {}, {}
    for _sp in _glob.glob('pipeline/*.py'):
        for _ln in open(_sp, encoding='utf-8'):
            for _m in _re.findall(r"[a-z0-9\-{}]+\.json", _ln):
                _b = _m.replace('{fid}', '*').lstrip('-')
                _es_w = bool(_re.search(r"json\.dump|,\s*'w'", _ln))
                (_escribe if _es_w else _lee).setdefault(_b, set()).add(_os.path.basename(_sp))
    def _quien(_tabla, _b):
        # nombre exacto o patrón de herramienta genérica ('*-crudo.json').
        # EL PATRÓN PELADO '*.json' NO CUENTA (auditoría 25 ago, lote 3):
        # publicar.py referencia '{fid}.json' → normaliza a '*.json', y con
        # endswith('.json') TODO archivo tenía «lector» — el check era
        # tautológicamente verde. Se replantó su bug fundacional exacto
        # (sidecar escrito sin lector) y pasó. Un patrón solo vale si su
        # sufijo dice algo más que la extensión.
        _hit = set(_tabla.get(_b, set()))
        for _k, _v in _tabla.items():
            if _k.startswith('*') and _k[1:] != '.json' and _b.endswith(_k[1:]):
                _hit |= _v
        return _hit
    _pares = []
    _files = [_os.path.basename(_f) for _f in _glob.glob('festivals/staging/*.json')]
    for _a in _files:
        if _quien(_escribe, _a) and not _quien(_lee, _a):          # se escribe, nadie lee
            _fest = _a.split('-202')[0]
            _tok = {t for t in _re.split(r'[-.]', _a) if len(t) >= 6} - {_fest}
            for _b in _files:
                if _b == _a or not _b.startswith(_fest):
                    continue
                if _quien(_lee, _b) and not _quien(_escribe, _b) and \
                   _tok & {t for t in _re.split(r'[-.]', _b) if len(t) >= 6}:
                    _pares.append(f'{_a} (se escribe, nadie lee) ↔ {_b} (se lee, nadie escribe)')
    if _pares:
        fail(check, 'circuito roto entre productor y consumidor: ' + '; '.join(sorted(set(_pares))))
    else:
        ok(check, 'ningún sidecar escrito-sin-lector convive con su gemelo leído-sin-escritor')
except Exception as _e:
    warn(check, f'no se pudo verificar pipeline-circuito: {_e}')

# ── [solo-dias-oficiales] nada fuera de las fechas del afiche ──────────────────
# Regla de Juan (8 oct 2026); el 24 nov Vélez se armó desde el 30 nov con afiche
# «1–6 dic». Las fechas oficiales viven en `canales` de ig-vigia-cuentas.json.
check = 'solo-dias-oficiales'
try:
    import glob, sys as _sysd
    _sysd.path.insert(0, 'pipeline')
    import canales as _cn
    _cu = json.load(open('pipeline/ig-vigia-cuentas.json', encoding='utf-8'))
    _fu = {}
    for _p in sorted(glob.glob('festivals/*.json')):
        _d = _cn.fuera_de_fechas(_cu, os.path.basename(_p)[:-5], json.load(open(_p, encoding='utf-8')))
        if _d:
            _fu[os.path.basename(_p)[:-5]] = _d
    if _fu:
        fail(check, 'función o fecha fuera de las fechas oficiales del festival: ' + ' · '.join(f'{k} {", ".join(x)}' for k, x in _fu.items()))
    else:
        ok(check, 'ninguna función fuera de las fechas oficiales declaradas')
except Exception as _e:
    fail(check, f'no se pudo medir: {_e}')

# ── [sede-matriz] un lugar, un pin: la matriz de sedes ─────────────────────────
# 16 nov 2026 (Juan: «así como hay una de películas, las sedes deberían vivir en
# un archivo matriz»). catalogo/sedes.json la arma pipeline/sedes.py desde los
# venues-geo. Frena: (a) la matriz atrasada respecto de los venues-geo (un pin
# nuevo que no pasó por ella); (b) un pin de festival que se aparta más de
# TOLERANCIA_M de su lugar ya resuelto. Los lugares en `_divergentes` (dos pines
# viejos que no coinciden) se avisan: los resuelve una persona con --elegir.
check = 'sede-matriz'
try:
    import sys as _sysm
    _sysm.path.insert(0, 'pipeline')
    import sedes as _sm
    _mz = _sm.leer()
    if not _mz:
        fail(check, 'no existe catalogo/sedes.json — python3 pipeline/sedes.py --construir')
    else:
        _S = _mz['sedes']
        _sin = sorted(f'{_f}:{_k}' for _f, _k, _n, _v in _sm.pines()
                      if not any(_f in _e['festivales'] and _k in [_e['nombre']] + _e.get('alias', []) for _e in _S.values()))
        _ap, _ce, _ev = _sm.apartados(), _sm.cercanos(), _sm.sin_evidencia_nueva()
        _dv = _mz.get('_divergentes') or {}
        _p = []
        if _sin:
            _p.append(f'{len(_sin)} pin(es) que el almacén no tiene (python3 pipeline/sedes.py --construir): ' + ', '.join(_sin[:5]))
        if _ap:
            _p.append('pin(es) que se apartan de su lugar: ' + ', '.join(f'{a}:{b} a {d} m' for a, b, c, d in _ap[:5]))
        if _dv:
            _p.append(f'{len(_dv)} lugar(es) con pines que no coinciden (--evidencia con Maps, --elegir o --campus): ' + ', '.join(_S[x]['nombre'] for x in _dv))
        if _ce:
            _p.append(f'{len(_ce)} par(es) de lugares a <{_sm.CERCA_M} m sin decidir (--mismo / --distintos): ' + ', '.join(f'{_S[a]["nombre"]} ↔ {_S[b]["nombre"]}' for d, a, b in _ce[:4]))
        if _ev:
            _p.append(f'{len(_ev)} lugar(es) NUEVO(s) sin enlace de Google Maps (--evidencia): ' + ', '.join(_S[x]['nombre'] for x in _ev[:5]))
        _se = _sm.sin_enlace()
        if _se:   # desde #1507 todo pin vivo está enlazado: uno nuevo sin enlace frena
            _p.append(f'{len(_se)} pin(es) de festivales vivos sin enlace al almacén (python3 pipeline/sedes.py --construir && --enlazar): ' + ', '.join(f'{a}:{b}' for a, b in _se[:5]))
        _pf = _sm.publicadas_fuera()
        if _pf:   # 8 dic 2026: lo PUBLICADO también llama desde el almacén; un pin a mano en festivals/*.json frena
            _p.append(f'{len(_pf)} sede(s) publicada(s) fuera del almacén (corregir con sedes.py --evidencia y volver a ensamblar, nunca a mano en el JSON): ' + ', '.join(f'{a}:{b} ({c})' for a, b, c in _pf[:5]))
        _hu = _sm.huerfanas()
        if _hu:
            _p.append(f'{len(_hu)} lugar(es) que apuntan a una institución que no existe (sedes.py --instituciones): ' + ', '.join(_hu[:5]))
        _sc = [x['nombre'] for x in _S.values() if not _sm.limpia_ciudad(x.get('ciudad'))]
        if _sc:
            _p.append(f'{len(_sc)} lugar(es) sin ciudad válida (python3 pipeline/sedes.py --completar-ciudades): ' + ', '.join(_sc[:5]))
        _fn = _sm.funciones_sin_sede()   # 24 dic 2026: todos los festivales, vivos o no
        if _fn:
            _p.append(f'{len(_fn)} función(es) con sede inexistente o sin pin (no virtual): ' + ', '.join(f'{a}:{b} ({c})' for a, b, c in _fn[:5]))
        _np = _sm.almacen_sin_pin()
        if _np:
            _p.append(f'{len(_np)} lugar(es) del almacén sin lat/lng numéricos: ' + ', '.join(_np[:5]))
        if _p:
            fail(check, ' · '.join(_p))
        else:
            ok(check, f'{len(_S)} lugares; todo pin coincide con el suyo, ningún par cercano sin decidir, todo lugar nuevo con Maps '
                      f'({len((_mz.get("_deuda") or {}).get("sin_url") or [])} viejos y '
                      f'{len((_mz.get("_deuda") or {}).get("importados") or [])} importados de festivales pasados sin enlace: deuda que solo baja)')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sede-nombre] un lugar, un nombre en la app (26 nov 2026) ─────────────────
# El MAMM salía con tres nombres según el festival. El nombre decidido vive en
# catalogo/sedes.json (sedes.py --corto) y ensamblar.py lo publica; aquí se avisa
# si un festival vigente publica otro (se arregla volviendo a armarlo).
check = 'sede-nombre'
try:
    _cd = _sm.cortos_distintos()
    if _cd:
        warn(check, f'{len(_cd)} lugar(es) de festivales vigentes con otro nombre que el decidido (volver a armar): '
                    + ', '.join(f'{a}: «{c}» → «{d}»' for a, b, c, d in _cd[:6]))
    else:
        ok(check, f"{sum(1 for _x in _S.values() if _x.get('corto_decidido'))} lugares con nombre decidido; los festivales vigentes lo publican igual")
except Exception as _e:
    warn(check, f'el guardián no pudo correr: {_e}')

# ── [sedes-apiladas] + [sala-en-sede] — los guardianes de datos de sede ───────
# Aprobados tras FICDEH. (a) dos sedes del mismo festival a <60 m casi siempre
# son la MISMA con dos nombres (63 de 120 apiladas en el geocoding v1); si es
# real (dos secretarías en la Alcaldía) se declara con _nota en el venue.
# (b) la sala dentro del nombre de la sede parte el filtro de lugar (la
# Cinemateca aparecía 5 veces). Ambos como WARNING: los festivales archivados
# violan (b) y no se van a reescribir.
check = 'sedes-apiladas'
try:
    import json as _json, math as _math, glob as _glob, os as _os, itertools as _it
    _avisos = []
    # DERIVADO, no lista fija (auditoría 25 ago, lote 3): la lista congelada
    # {ficdeh, ficma, finca} vigilaba tres festivales YA TERMINADOS mientras el
    # mismo bug plantado en Cinemancia —vivo y publicado— pasaba en silencio.
    _ACTIVOS_AP = {_v + '.json' for _v in _festivalesVivos()}
    for _f in sorted(_glob.glob('festivals/*.json')):
        if _os.path.basename(_f) not in _ACTIVOS_AP:
            continue          # los archivados no se reescriben
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _vs = _d.get('venues')
        if not isinstance(_vs, dict):
            continue
        _ub = {k: v for k, v in _vs.items()
               if isinstance(v, dict) and v.get('lat') and not v.get('_nota')}
        for _a, _b in _it.combinations(_ub, 2):
            _dy = (_ub[_a]['lat'] - _ub[_b]['lat']) * 111320
            _dx = (_ub[_a]['lng'] - _ub[_b]['lng']) * 111320 * \
                  _math.cos(_math.radians(_ub[_a]['lat']))
            if _math.hypot(_dx, _dy) < 60:
                _avisos.append(f'{_os.path.basename(_f)}: «{_a}» y «{_b}» a '
                               f'{round(_math.hypot(_dx, _dy))} m — ¿misma sede con dos '
                               'nombres? (si es real, _nota en el venue)')
    if _avisos:
        for _w in _avisos[:8]:
            warn(check, _w)
        ok(check, f'{len(_avisos)} pares sospechosos (warnings)')
    else:
        ok(check, 'ningún par de sedes a <60 m sin _nota')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

check = 'sala-en-sede'
try:
    import json as _json, re as _re, glob as _glob, os as _os
    _avisos = []
    # Derivado de las fechas — misma corrección que _ACTIVOS_AP (25 ago, lote 3).
    _ACTIVOS = {_v + '.json' for _v in _festivalesVivos()}
    for _f in sorted(_glob.glob('festivals/*.json')):
        if _os.path.basename(_f) not in _ACTIVOS:
            continue          # los archivados no se reescriben
        try:
            _d = _json.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _vs = _d.get('venues')
        if not isinstance(_vs, dict):
            continue
        for _k, _v in _vs.items():
            _n = (_v.get('short') or _k) if isinstance(_v, dict) else _k
            if _re.search(r'\b[Ss]ala\s+\d|\bSALA\s+\d', _n):
                _avisos.append(f'{_os.path.basename(_f)}: «{_n}» lleva la SALA en el '
                               'nombre — va en el campo sala de la función')
    if _avisos:
        for _w in _avisos:
            warn(check, _w)
        ok(check, f'{len(_avisos)} sedes con sala en el nombre (warnings)')
    else:
        ok(check, 'ninguna sede activa lleva la sala en el nombre')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [boleteria-muda] un festival entero sin una palabra sobre cómo se entra ──
# EL HUECO QUE TAPA. Los guardianes de boletería que ya teníamos vigilan la
# COHERENCIA de lo emitido: que el badge lo decida ticketBadgeTarget(), que
# `ticketing_model` use el vocabulario real, que `ticketUrl` no se escriba en
# camelCase. Ninguno vigilaba la AUSENCIA. Un festival puede salir a producción
# sin una sola función que diga cómo se entra, y todo queda verde.
#
# Pasó con CineAutopsia el 17 ago 2026: la agenda de la Cinemateca publicaba el
# enlace de TuBoleta de los 6 programas de pago y decía «Entrada libre» en la
# clausura. Mi ensamblador no miró el campo y encima escribió `is_free: False`
# en los 7 —también en el libre—. El dato estaba en la fuente, en la misma
# página de la que saqué todo lo demás. Lo cazó Juan preguntando, igual que los
# 638 enlaces de TIFF y las 415 banderas de FICDEH.
#
# LA REGLA. Un festival vigente cuyas funciones NO dicen NADA —ni `ticket_url`,
# ni `is_free`, ni `registration_url`— está mudo, y el silencio no es un dato:
# es una omisión. Gratis se DECLARA (`is_free: true`), no se deja en blanco.
# Solo aplica a festivales vigentes: los archivados quedaron como quedaron y
# reescribir su pasado no le sirve a nadie.
#
# LO QUE ESTA REGLA NO DISTINGUIA (4 sep 2026, SiembraFest). «El silencio no es
# un dato» se escribio desde CineAutopsia, donde el dato SI estaba en la fuente y
# no lo miramos: eso es una omision nuestra y tiene que doler. Pero hay otro
# caso, y no es el mismo: el festival que NO LO PUBLICA. SiembraFest no dice como
# se entra en su PDF, ni en su web, ni en sus paginas de evento, ni en las
# ediciones anteriores archivadas —medido pagina por pagina— y no responde a los
# correos. Bajo la regla vieja ese festival se queda ROJO para siempre por algo
# que no esta en nuestra mano, y un guardian que no se puede satisfacer se acaba
# ignorando: asi mueren los guardianes.
#
# Se acepta el desconocido DECLARADO Y CON PRUEBA: `_acceso` en la raiz del JSON,
# con la FECHA en que se reviso y la LISTA de fuentes miradas. Sigue saliendo
# como AVISO, para volver a mirar. Lo que NO se acepta es el blanco: dejar el
# campo vacio y seguir es exactamente lo que paso con CineAutopsia. La diferencia
# entre las dos cosas es una frase escrita por alguien que fue a mirar.
# ── [campo-huerfano] un campo que nadie lee no es un dato: es peso muerto ────
# EL HUECO QUE TAPA. `[campo-contrato]` caza el campo mal ESCRITO (`ticketUrl`
# contra `ticket_url`): el dato quiere llegar a la app y se pierde por el
# nombre. Éste caza el campo que no tiene a dónde llegar — nadie lo lee, y
# nunca lo leyó.
#
# El 17 ago 2026 había NUEVE. Entre ellos 36 `trailer` que alguien buscó uno
# por uno, 23 `tematica` y 16 `qa_detail` que además duplicaba —peor y en un
# solo idioma— lo que `qa_type` ya pintaba en tres. Se emitían, se validaban,
# se versionaban, y no se veían en ninguna pantalla.
#
# Es el espejo exacto de `[boleteria-muda]`: allá el dato estaba en la fuente y
# no lo emitimos; aquí lo emitimos y nadie lo pinta. Las dos formas de que el
# trabajo se pierda entre la fuente y el ojo.
#
# LA REGLA. Todo campo de función que `src/` no mencione tiene que estar en una
# de las dos listas de abajo, con su dueño escrito. Antes de añadir un campo, la
# pregunta es QUIÉN LO VA A LEER; si la respuesta es «alguien algún día», no se
# emite.
# ── [contrato-vivo] el canon manda, y la doc se genera de él ────────────────
# `pipeline/contrato.json` es el canon EJECUTABLE de una función. Este guardián
# vigila las tres formas de que deje de serlo:
#
#   1. La doc se escribe a mano y diverge. Pasó: SCHEMA.md documentaba 24 campos
#      de 60 y juraba que `duration` era un número. Ahora se GENERA del contrato
#      y aquí se comprueba que esté regenerada.
#   2. Un campo aparece en los datos y NO está en el contrato. Sin esto, el
#      contrato envejece igual que envejeció la doc: callando.
#   3. Una excepción con fecha se vence y nadie la mira. Una excepción sin fecha
#      se vuelve permanente sola; la de aquí se vence sola, pero alguien tiene
#      que enterarse el día que pasa.
# ── [lib-unica] una función, un dueño ───────────────────────────────────────
# `pipeline/lib.py` existe para que la lógica común se escriba UNA vez. El 17
# ago 2026 se midió cuánto de eso era verdad: 7 de sus 17 funciones tenían
# copias sueltas, `norm()` estaba reescrita en SEIS scripts y solo 5 de 28
# scripts importaban lib.
#
# Y al comparar comportamiento con entradas reales apareció algo peor que un
# duplicado: **el mismo nombre significaba cosas distintas**. `norm()` devuelve
# un string en lib, un `set` en ficma-repesca y una `list` en ficma-tmdb;
# `slug()` quita acentos en lib y los conserva en ficma («rebelion» vs
# «rebelión»); `hora24()` devuelve la hora en lib y «» en ficma-parse cuando ya
# venía en 24h. Leer un script y suponer la semántica del otro era un bug
# esperando fecha.
#
# LA REGLA, en dos ramas: si la copia hace LO MISMO, se borra y se importa de
# lib. Si hace otra cosa, se RENOMBRA para que lo diga. Lo que no se permite es
# que dos cosas distintas compartan nombre.
# ── [pipeline-generico] el camino nuevo es UNO, no uno por festival ─────────
# Cada festival escribía su propio ensamblador y su propio publicador, y ahí es
# donde se perdían las cosas: los 6 enlaces de TuBoleta de CineAutopsia, las 415
# banderas de FICDEH, el `is_free:false` a mano en una función que era libre. No
# eran doce errores distintos — era el mismo error doce veces, porque las reglas
# vivían en la cabeza de quien escribía el ensamblador de turno.
#
# Desde el 17 ago 2026 hay UN ensamblador (pipeline/ensamblar.py) y UN publicador
# (pipeline/publicar.py). Lo propio del festival cabe en su `<id>.plan.json`.
# Este guardián vigila que la excepción no vuelva a ser la norma: los dos
# publicadores por-festival que quedan son deuda DECLARADA y la lista solo puede
# encoger. Un festival nuevo con publicador propio es una regla que se escapó.

# ── [boleteria-muda] un festival entero sin una palabra sobre cómo se entra ──
# EL HUECO QUE TAPA. Los guardianes de boletería que ya teníamos vigilan la
# COHERENCIA de lo emitido: que el badge lo decida ticketBadgeTarget(), que
# `ticketing_model` use el vocabulario real, que `ticketUrl` no se escriba en
# camelCase. Ninguno vigilaba la AUSENCIA. Un festival puede salir a producción
# sin una sola función que diga cómo se entra, y todo queda verde.
#
# Pasó con CineAutopsia el 17 ago 2026: la agenda de la Cinemateca publicaba el
# enlace de TuBoleta de los 6 programas de pago y decía «Entrada libre» en la
# clausura. Mi ensamblador no miró el campo y encima escribió `is_free: False`
# en los 7 —también en el libre—. El dato estaba en la fuente, en la misma
# página de la que saqué todo lo demás. Lo cazó Juan preguntando, igual que los
# 638 enlaces de TIFF y las 415 banderas de FICDEH.
#
# LA REGLA. Un festival vigente cuyas funciones NO dicen NADA —ni `ticket_url`,
# ni `is_free`, ni `registration_url`— está mudo, y el silencio no es un dato:
# es una omisión. Gratis se DECLARA (`is_free: true`), no se deja en blanco.
# Solo aplica a festivales vigentes: los archivados quedaron como quedaron y
# reescribir su pasado no le sirve a nadie.
# ── [campo-huerfano] un campo que nadie lee no es un dato: es peso muerto ────
# EL HUECO QUE TAPA. `[campo-contrato]` caza el campo mal ESCRITO (`ticketUrl`
# contra `ticket_url`): el dato quiere llegar a la app y se pierde por el
# nombre. Éste caza el campo que no tiene a dónde llegar — nadie lo lee, y
# nunca lo leyó.
#
# El 17 ago 2026 había NUEVE. Entre ellos 36 `trailer` que alguien buscó uno
# por uno, 23 `tematica` y 16 `qa_detail` que además duplicaba —peor y en un
# solo idioma— lo que `qa_type` ya pintaba en tres. Se emitían, se validaban,
# se versionaban, y no se veían en ninguna pantalla.
#
# Es el espejo exacto de `[boleteria-muda]`: allá el dato estaba en la fuente y
# no lo emitimos; aquí lo emitimos y nadie lo pinta. Las dos formas de que el
# trabajo se pierda entre la fuente y el ojo.
#
# LA REGLA. Todo campo de función que `src/` no mencione tiene que estar en una
# de las dos listas de abajo, con su dueño escrito. Antes de añadir un campo, la
# pregunta es QUIÉN LO VA A LEER; si la respuesta es «alguien algún día», no se
# emite.
# ── [contrato-vivo] el canon manda, y la doc se genera de él ────────────────
# `pipeline/contrato.json` es el canon EJECUTABLE de una función. Este guardián
# vigila las tres formas de que deje de serlo:
#
#   1. La doc se escribe a mano y diverge. Pasó: SCHEMA.md documentaba 24 campos
#      de 60 y juraba que `duration` era un número. Ahora se GENERA del contrato
#      y aquí se comprueba que esté regenerada.
#   2. Un campo aparece en los datos y NO está en el contrato. Sin esto, el
#      contrato envejece igual que envejeció la doc: callando.
#   3. Una excepción con fecha se vence y nadie la mira. Una excepción sin fecha
#      se vuelve permanente sola; la de aquí se vence sola, pero alguien tiene
#      que enterarse el día que pasa.
# ── [lib-unica] una función, un dueño ───────────────────────────────────────
# `pipeline/lib.py` existe para que la lógica común se escriba UNA vez. El 17
# ago 2026 se midió cuánto de eso era verdad: 7 de sus 17 funciones tenían
# copias sueltas, `norm()` estaba reescrita en SEIS scripts y solo 5 de 28
# scripts importaban lib.
#
# Y al comparar comportamiento con entradas reales apareció algo peor que un
# duplicado: **el mismo nombre significaba cosas distintas**. `norm()` devuelve
# un string en lib, un `set` en ficma-repesca y una `list` en ficma-tmdb;
# `slug()` quita acentos en lib y los conserva en ficma («rebelion» vs
# «rebelión»); `hora24()` devuelve la hora en lib y «» en ficma-parse cuando ya
# venía en 24h. Leer un script y suponer la semántica del otro era un bug
# esperando fecha.
#
# LA REGLA, en dos ramas: si la copia hace LO MISMO, se borra y se importa de
# lib. Si hace otra cosa, se RENOMBRA para que lo diga. Lo que no se permite es
# que dos cosas distintas compartan nombre.
# ── [pipeline-generico] el camino nuevo es UNO, no uno por festival ─────────
# Cada festival escribía su propio ensamblador y su propio publicador, y ahí es
# donde se perdían las cosas: los 6 enlaces de TuBoleta de CineAutopsia, las 415
# banderas de FICDEH, el `is_free:false` a mano en una función que era libre. No
# eran doce errores distintos — era el mismo error doce veces, porque las reglas
# vivían en la cabeza de quien escribía el ensamblador de turno.
#
# Desde el 17 ago 2026 hay UN ensamblador (pipeline/ensamblar.py) y UN publicador
# (pipeline/publicar.py). Lo propio del festival cabe en su `<id>.plan.json`.
# Este guardián vigila que la excepción no vuelva a ser la norma: los dos
# publicadores por-festival que quedan son deuda DECLARADA y la lista solo puede
# encoger. Un festival nuevo con publicador propio es una regla que se escapó.
# ── [arquetipo-existe] un arquetipo inventado se pinta gris y nadie avisa ────
# `[seccion-sin-arquetipo]` (validate-festivals) comprueba que la sección ESTÉ
# en SECTION_ARCHETYPES. Nadie comprobaba que el arquetipo asignado sea uno de
# los NUEVE que tienen color. Escribí «Apertura» e «Industria / Formación» —que
# suenan bien y no existen: son «Apertura / Gala» y «Charlas / Industria»— y las
# dos secciones de CineAutopsia cayeron al gris por defecto, con el texto encima
# ilegible. Verde en los dos validadores, roto en la pantalla; lo vio Juan.
# ── [poster-mirado] alguien tiene que ABRIR el archivo ──────────────────────
# «¿Cómo es posible crear un póster sin pasar por un guardián?» — Juan, 18 ago
# 2026, después de encontrar en pantalla un póster que era la franja gris del
# encabezado del PDF con dos stills ajenos debajo.
#
# La respuesta incómoda: TODOS los guardianes de póster miran el CAMPO y ninguno
# el ARCHIVO. `[poster-single-owner]` vigila quién lo escribe, `[posters-
# duplicados]` que dos obras no compartan URL, `[paridad-derivados]` que
# `posterSource` acompañe a `poster`. Un JPG con una banda plana ocupando un
# tercio de la imagen los pasa todos, porque ninguno lo abre.
#
# Éste lo abre. Tres cosas que se pueden medir sin opinar:
#   · que el archivo EXISTA (una ruta rota no se ve hasta que se ve),
#   · que tenga resolución de póster y no de miniatura,
#   · que no lleve una BANDA PLANA en un borde — el recorte que se comió el

# ── [programa-mismo-titulo] mismo título ⇒ MISMA OBRA ───────────────────────
# LA APP IDENTIFICA LAS OBRAS POR TÍTULO: `FILMS.find(f=>f.title===t)`, y de ahí
# salen el detalle, el Plan, el cruce de horarios y la watchlist. Que un título
# se repita es NORMAL y el modelo lo espera —la misma película proyectada dos o
# tres veces—, pero entonces las entradas tienen que ser LA MISMA OBRA.
#
# Cuando no lo son, la app enseña el contenido de la PRIMERA para todas, sin
# error ni aviso. Pasó en Jardín 2026 y Juan lo vio en la app, no el repo:
# Caleidoscopio se proyecta en dos tandas de cortos DISTINTOS —8 el viernes, 14
# el sábado, ninguno repetido— y las dos casillas llevaban por título la línea
# de la sección, junto con el acto de premiación. Tres tarjetas, los mismos
# ocho cortos en las tres. «Este error es fatal, no puede volver a ocurrir».
#
# QUÉ SE EXIGE Y POR QUÉ ESOS CAMPOS. Medido sobre los 21 festivales del repo:
# `director`, `country`, `year`, `genre`, `poster` y `synopsis` NO difieren
# nunca entre funciones del mismo título — son la identidad de la obra. Los que
# sí varían legítimamente quedan fuera: `duration` (6 casos, redondeos de un
# minuto) y `section` (2 casos). Así el guardián nace con CERO falsos positivos
# y cualquier rojo es una obra partida en dos.
check = 'programa-mismo-titulo'
try:
    import json as _jp, glob as _gp, collections as _cp
    # DEUDA DECLARADA, y solo puede encoger. «¿Qué es la ficción?» de Cinemancia
    # 2025 son CUATRO cosas con el mismo nombre —una ponencia y tres
    # proyecciones de 4, 5 y 6 obras— en un festival archivado. Hallazgo real
    # del día que nació, no falso positivo: se nombra para que no crezca.
    _DEUDA = {('cinemancia-2025', '¿Qué es la Ficción?')}  # en Título desde el 15 oct ([caja-titulo])
    _IDENT = ('director', 'country', 'year', 'genre', 'poster', 'synopsis')
    _malos, _vistos = [], 0
    for _f in sorted(_gp.glob('festivals/*.json')):
        _fest = _f.split('/')[-1][:-5]
        _por = _cp.defaultdict(list)
        for _x in (_jp.load(open(_f, encoding='utf-8')).get('films') or []):
            if _x.get('title'):
                _por[_x['title']].append(_x)
        for _t, _xs in _por.items():
            if len(_xs) < 2 or (_fest, _t) in _DEUDA:
                continue
            _vistos += 1
            _fl = {tuple(sorted((_i.get('title') or '')
                                for _i in (_x.get('film_list') or []))) for _x in _xs}
            if len(_fl) > 1:
                _cu = ' / '.join(str(len(_l)) for _l in sorted(_fl, key=len))
                _malos.append(f'{_fest}: «{_t[:38]}» tiene listas de obras distintas '
                              f'({_cu}) — la app mostrará la primera')
                continue
            for _c in _IDENT:
                _v = {str(_x.get(_c)) for _x in _xs}
                if len(_v) > 1:
                    _malos.append(f'{_fest}: «{_t[:38]}» difiere en {_c} '
                                  f'({" ≠ ".join(sorted(_v)[:2])[:56]}) — son dos obras '
                                  f'con un nombre')
                    break
    if _malos:
        fail(check, ' · '.join(_malos[:5]) + (f' (+{len(_malos) - 5})' if len(_malos) > 5 else ''))
    else:
        ok(check, f'{_vistos} título(s) repetido(s), todos la misma obra '
                  f'(deuda declarada: {len(_DEUDA)})')
except Exception as _e:
    warn(check, f'no se pudo verificar programa-mismo-titulo: {_e}')

#     encabezado del PDF, que es exactamente el error de hoy.
check = 'poster-mirado'
try:
    import json as _j8, glob as _g8, os as _os8
    try:
        from PIL import Image as _Img
    except ImportError:
        _Img = None
    if _Img is None:
        warn(check, 'sin Pillow: no se pueden abrir los pósters')
    else:
        # DEUDA DECLARADA (18 ago 2026), y solo puede encoger. Son festivales ya
        # montados, no errores nuevos: Leviza y Tercer Tiempo trajeron pósters
        # diminutos de su fuente, y el still de «Mutante» viene letterboxed de
        # origen. Un guardián que nace rojo por el pasado no lo mira nadie; uno
        # que nombra su deuda obliga a que no crezca.
        _DEUDA_POSTER = {'leviza-2026', 'tercertiempo-2026', 'fantasofest-2026'}
        _rotos, _chicos, _bandas = [], [], []
        for _f in sorted(_g8.glob('festivals/*.json')):
            _d = _j8.load(open(_f, encoding='utf-8'))
            _fest = _f.split('/')[-1]
            _viejo = _f.split('/')[-1][:-5] in _DEUDA_POSTER
            for _x in (_d.get('films') or []):
                for _o in [_x] + list(_x.get('film_list') or []):
                    _p = str(_o.get('poster') or '')
                    if not _p.startswith('/assets/'):
                        continue
                    _ruta = '.' + _p
                    if not _os8.path.exists(_ruta):
                        _rotos.append(f'{_fest}: {_p}')
                        continue
                    try:
                        _im = _Img.open(_ruta).convert('RGB')
                    except Exception:
                        _rotos.append(f'{_fest}: {_p} (ilegible)')
                        continue
                    _w, _h = _im.size
                    # El mínimo va por el LADO CORTO, no por el ancho: un póster
                    # vertical de 300×427 es legítimo y mi primera versión lo
                    # marcaba junto a 51 más. Lo que no vale es una miniatura.
                    if min(_w, _h) < 280 and not _viejo:
                        _chicos.append(f'{_o.get("title","?")[:28]} {_w}×{_h}')
                    # La banda plana solo se persigue en pósters EDITORIALES —los
                    # que recortamos nosotros—: en un afiche diseñado, una franja
                    # de color sólido es una decisión, no un descuido. Sin este
                    # matiz salían 41 avisos, casi todos de afiches ajenos.
                    if _o.get('posterSource') != 'editorial' or _viejo:
                        continue
                    _px = _im.load()
                    for _borde, _rango in (('arriba', range(0, _h // 5, 2)),
                                           ('abajo', range(_h - 1, _h - _h // 5, -2))):
                        _n = 0
                        for _y in _rango:
                            _fila = [_px[_x2, _y] for _x2 in range(0, _w, max(1, _w // 40))]
                            _prom = [sum(c[_i] for c in _fila) / len(_fila) for _i in range(3)]
                            _plano = all(max(abs(c[_i] - _prom[_i]) for c in _fila) < 12 for _i in range(3))
                            if _plano:
                                _n += 2
                            else:
                                break
                        if _n > _h * 0.10:
                            _bandas.append(f'{_o.get("title","?")[:26]} ({_borde}, {100*_n//_h}%)')
        _prob = []
        if _rotos:
            _prob.append(f'{len(_rotos)} póster(s) que apuntan a un archivo que no existe: ' + '; '.join(_rotos[:3]))
        if _chicos:
            _prob.append(f'{len(_chicos)} por debajo de 400×220: ' + '; '.join(_chicos[:3]))
        if _bandas:
            _prob.append(f'{len(_bandas)} con banda plana en un borde (¿se coló el encabezado?): '
                         + '; '.join(_bandas[:3]))
        if _prob:
            fail(check, ' · '.join(_prob))
        else:
            ok(check, 'todo póster local abre, mide como póster y no arrastra bandas planas')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-mirado: {_e}')

# ── [afiche-origen-apaisado] un fotograma apaisado NO se publica como 2:3 ─────
# EL FALLO DEL 21 SEP 2026, escrito como policía. 67 fotogramas apaisados de
# Villa del Cine salieron a producción estirados entre un 62% y un 74%, y lo
# vio Juan en la app: «FATAL! Otra vez teniendo problemas con los posters».
#
# Ninguno de los guardianes de póster podía cazarlo. `[poster-mirado]` —el
# único que abre el archivo— mide el PUBLICADO, y el publicado siempre mide
# 780×1170 porque `encuadrar-posters.py` lo lleva ahí: un fotograma estirado
# pasa su examen con nota. La deformación solo se ve comparando con el
# ORIGINAL, y el original no está en el JSON: está en el sidecar de pósters,
# en `_medida_original`, que hasta hoy no leía nadie.
#
# La regla es la de Juan, del mismo día: un afiche es vertical; un fotograma
# apaisado se publica como `editorial` —que la vista encuadra a 16:9 sin
# deformarlo— o no se publica. Así que: si el original es apaisado y el
# `posterSource` NO es `editorial`, está deformado. Es aritmética, no opinión.
#
# Se salta la obra cuyo sidecar no registre la medida original: no se puede
# juzgar lo que no se midió, y el guardián dice cuántas examinó para que un
# sidecar que deje de escribirla se note en el número.
check = 'afiche-origen-apaisado'
try:
    import json as _j9, glob as _g9
    _R_APAISADO = 1.06          # por encima de esto ya no es «vertical o cuadrada»
    _malos, _vistos, _ed = [], 0, 0
    for _sp in sorted(_g9.glob('festivals/staging/*-posters.json')):
        _fest = _sp.split('/')[-1].replace('-posters.json', '')
        try:
            _side = _j9.load(open(_sp, encoding='utf-8'))
        except Exception:
            continue
        for _tit, _v in (_side.get('posters') or {}).items():
            _mo = str(_v.get('_medida_original') or '')
            if 'x' not in _mo:
                continue
            try:
                _w, _h = (int(_n) for _n in _mo.split('x', 1))
            except ValueError:
                continue
            if not _h:
                continue
            _vistos += 1
            _r = _w / _h
            _src = _v.get('posterSource') or ''
            if _src == 'editorial':
                _ed += 1
                continue
            if _r > _R_APAISADO:
                _malos.append(f'{_fest}/«{_tit[:34]}»: original {_mo} (r={_r:.2f}) '
                              f'publicado como {_src or "sin posterSource"} — al '
                              f'lienzo 2:3 se deforma un {round((0.667 / _r - 1) * -100)}%')
    if _malos:
        fail(check, 'fotograma apaisado publicado como afiche 2:3: ' + ' · '.join(_malos[:6])
             + (f' (+{len(_malos) - 6})' if len(_malos) > 6 else ''))
    elif _vistos:
        ok(check, f'{_vistos} afiches con medida original registrada, '
                  f'ninguno apaisado fuera de editorial ({_ed} editorial 16:9)')
    else:
        warn(check, 'ningún sidecar de pósters registra `_medida_original`: '
                    'sin original no hay deformación que medir')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [afiche-es-afiche] lo que se publica como afiche ES un afiche ────────────
# Auditoría del 7 oct 2026: 10 imágenes en producción que no eran afiches, y
# ningún guardián las vio —todos miran medidas, bandas o etiquetas, y las
# etiquetas mienten (`oficial` en una tarjeta de SiembraFest, `tmdb` en un
# rectángulo verde)—. El criterio es UNO, pipeline/afiche_criterio.py:
#   (a) tarjeta de solo texto: se mide aquí mismo, sobre cada archivo publicado;
#   (b) tarjeta de sección de otro festival: exige OCR (macOS), así que se lee
#       el veredicto versionado en assets/AFICHES-AJENOS.json, con su huella:
#       un afiche ajeno sin veredicto, con la huella vencida o rechazado, falla.
check = 'afiche-es-afiche'
try:
    import json as _jae, glob as _gae, hashlib as _hae, sys as _sae, os as _osae
    _sae.path.insert(0, 'pipeline')
    from afiche_criterio import contenido_vertical as _cv, UMBRAL_CONTENIDO as _UC
    _reg = (_jae.load(open('assets/AFICHES-AJENOS.json', encoding='utf-8')).get('afiches') or {}) \
        if _osae.path.exists('assets/AFICHES-AJENOS.json') else {}
    _texto, _ajenos, _vistos, _cv_memo = [], [], 0, {}
    for _f in sorted(_gae.glob('festivals/*.json')):
        _fid = _f.split('/')[-1][:-5]
        try:
            _films = _jae.load(open(_f, encoding='utf-8')).get('films') or []
        except Exception:
            continue
        for _x in _films:
            for _o in (_x.get('film_list') or [_x]):
                _p = str(_o.get('poster') or '')
                if not _p.startswith('/assets/') or not _osae.path.exists('.' + _p):
                    continue
                if _p not in _cv_memo:
                    _vistos += 1
                    _cv_memo[_p] = _cv('.' + _p)
                if _cv_memo[_p] < _UC:
                    _texto.append(f'{_fid}/«{(_o.get("title") or "?")[:30]}» ({_cv_memo[_p]:.0%})')
                _carp = _p.split('/')[2]
                if _fid == _carp or _fid.startswith(_carp) or _carp.startswith(_fid):
                    continue
                _v = _reg.get(_p)
                if not _v:
                    _ajenos.append(f'{_fid}: {_p} sin veredicto (correr scripts/afiches-ajenos.py)')
                elif _v.get('sha1') != _hae.sha1(open('.' + _p, 'rb').read()).hexdigest():
                    _ajenos.append(f'{_fid}: {_p} cambió desde su veredicto')
                elif _v.get('veredicto') != 'afiche':
                    _ajenos.append(f'{_fid}: {_p} — {_v.get("veredicto")}')
    _malos = sorted(set(_texto)) + sorted(set(_ajenos))
    if _malos:
        fail(check, 'imagen publicada como afiche que no lo es: ' + ' · '.join(_malos[:6])
             + (f' (+{len(_malos) - 6})' if len(_malos) > 6 else ''))
    else:
        ok(check, f'{_vistos} afiches locales medidos, ninguno tarjeta de texto; '
                  f'{len(_reg)} ajenos con veredicto vigente')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sin-handler-inline] ningún on*="…" nuevo en el HTML (CSP, 26 oct 2026) ──
# La CSP no puede dejar 'unsafe-inline' mientras haya handlers escritos en el
# markup. index.html y src/ en 0 (controller/sin-inline.js): ninguno vuelve.
check = 'sin-handler-inline'
try:
    import re as _rhi, glob as _ghi
    # cualquier on<evento>, con o sin espacios en el `=` (auditoría senior, 26 oct)
    # también sin comillas (onerror=fn(this)); no las asignaciones `.onX=` de JS
    # ni comentarios (auditoría senior, 26 oct)
    # con comillas en cualquier lado; SIN comillas solo dentro de una etiqueta
    # (`<img … onerror=fn(this)>`), o `const ongoing =x` contaba (26 oct)
    _RE_HI = _rhi.compile(r'(?<![.\w])on[a-z]{3,}\s*=\s*\\?["\'`]|<[a-zA-Z][^<>]*?\son[a-z]{3,}\s*=\s*[A-Za-z_$]')
    _n_idx = len(_RE_HI.findall(open('index.html', encoding='utf-8').read()))
    # dos pasadas: con DOTALL, `//.*$` se comía el archivo entero desde el primer //
    _sin_coment = lambda t: _rhi.sub(r'^\s*//[^\n]*', '', _rhi.sub(r'/\*.*?\*/', '', t, flags=_rhi.S), flags=_rhi.M)
    _n_src = sum(len(_RE_HI.findall(_sin_coment(open(_f, encoding='utf-8').read()))) for _f in _ghi.glob('src/**/*.js', recursive=True))
    _TECHO_HI = 0   # 31 → 0 en el paso 2/4 (26 oct)
    if _n_idx:
        fail(check, f'index.html tiene {_n_idx} handler(s) on*= — van como data-* en controller/sin-inline.js')
    elif _n_src > _TECHO_HI:
        fail(check, f'src/ tiene {_n_src} handlers on*= en strings HTML > techo {_TECHO_HI}: usá data-* + delegación')
    else:
        ok(check, f'index.html sin handlers inline; src/ {_n_src} ≤ techo {_TECHO_HI}'
              + (' — BAJÁ el techo' if _n_src < _TECHO_HI else ''))
except Exception as _e:
    warn(check, f'no se pudo verificar sin-handler-inline: {_e}')

# ── [csp-hashes] script-src estricto y con los hashes al día (26 oct 2026) ──
# Los <script> inline van autorizados por hash (scripts/csp.js, dueño único). Un
# hash viejo = el navegador NO ejecuta ese script: el gate no carga la app y la
# pantalla queda en blanco. Y 'unsafe-inline'/'unsafe-eval' no vuelven.
check = 'csp-hashes'
try:
    import subprocess as _spc, re as _rcs
    _r = _spc.run(['node', 'scripts/csp.js', '--comprobar'], capture_output=True, text=True)
    # del <meta>, no del comentario que lo explica (que también dice «script-src»)
    _ss = (_rcs.search(r'http-equiv="Content-Security-Policy" content="[^"]*?script-src ([^;"]*)', open('index.html', encoding='utf-8').read()) or [None, ''])[1]
    if _r.returncode != 0:
        fail(check, 'los hashes de la CSP no coinciden con los <script> inline — correr: node scripts/csp.js')
    elif "'unsafe-inline'" in _ss or "'unsafe-eval'" in _ss:
        fail(check, "script-src volvió a tener 'unsafe-inline' o 'unsafe-eval'")
    else:
        ok(check, f"script-src estricto: {_ss.count('sha256-')} hash(es) al día, sin unsafe-*")
except Exception as _e:
    warn(check, f'no se pudo verificar csp-hashes: {_e}')

# ── [sin-eval] ni eval( ni new Function en src/ (CSP, 26 oct 2026) ─────────
# Era el único motivo de 'unsafe-eval' en la CSP: calc.js armaba el worker con
# la lista de calc.js. Ahora la lista guarda referencias. Sin esto, un eval nuevo
# rompería la app en cuanto la CSP lo prohíba.
check = 'sin-eval'
try:
    import re as _rev, glob as _gev
    # eval( también como window./globalThis./self.eval; Function( con o sin new
    # (auditoría senior, 26 oct). Alcance: src/, sw.js y los <script> inline de
    # index.html. Comentarios fuera: de bloque, de línea y al final de línea.
    _RE_EV = _rev.compile(r'(?<![\w$])eval\s*\(|(?<![\w$.])(?:new\s+)?Function\s*\(|\bset(?:Timeout|Interval)\s*\(\s*["\'`]')
    _sinc = lambda t: _rev.sub(r'(^|[^:\\])//[^\n]*', r'\1', _rev.sub(r'/\*.*?\*/', '', t, flags=_rev.S))
    _fuentes = [(_f, open(_f, encoding='utf-8').read()) for _f in _gev.glob('src/**/*.js', recursive=True) + ['sw.js']]
    _fuentes += [(f'index.html<script #{_i}>', _b) for _i, _b in enumerate(_rev.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', _rev.sub(r'<!--.*?-->', '', open('index.html', encoding='utf-8').read(), flags=_rev.S), flags=_rev.S))]
    _ev = []
    for _f, _raw in _fuentes:
        _t = _sinc(_raw)
        _ev += [f'{_f}:{_t[:_m.start()].count(chr(10)) + 1}' for _m in _RE_EV.finditer(_t)]
    if _ev:
        fail(check, 'eval/new Function/timer con string en src/ (la CSP no tiene unsafe-eval): ' + ', '.join(_ev[:5]))
    else:
        ok(check, 'sin eval, new Function ni timers con string en src/')
except Exception as _e:
    warn(check, f'no se pudo verificar sin-eval: {_e}')

# ── [script-externo-fijo] todo script de un CDN con versión exacta + integrity ──
# Supabase se cargaba como «supabase-js@2»: el CDN servía la última 2.x que saliera,
# sin revisión — una versión comprometida entraba sola a la app (25 oct 2026).
# Ahora va fija y con hash (si el archivo cambia, el navegador no lo ejecuta).
# El loader de Sentry es la única excepción: su contenido lo genera Sentry por
# clave y cambia sin versión, así que no admite hash.
check = 'script-externo-fijo'
try:
    import re as _rsx
    _html = open('index.html', encoding='utf-8').read()
    _sx = []
    for _m in _rsx.finditer(r'<script\b([^>]*)>', _html):
        _a = _m.group(1)
        _src = _rsx.search(r'\bsrc="(https?://[^"]+)"', _a)
        if not _src or 'sentry-cdn.com' in _src.group(1):
            continue
        _u = _src.group(1)
        if not _rsx.search(r'@\d+\.\d+\.\d+/', _u) or 'integrity="sha384-' not in _a:
            _sx.append(_u[:90])
    if _sx:
        fail(check, 'script externo sin versión exacta o sin integrity: ' + ' · '.join(_sx[:4]))
    else:
        ok(check, 'todo script de CDN con versión exacta e integrity (salvo el loader de Sentry)')
except Exception as _e:
    warn(check, f'no se pudo verificar script-externo-fijo: {_e}')

# ── [abierta-sin-info] una exposición no se reserva: va con info:true ─────────
# MAPISTAS (FILCMAR, 9 oct 2026) salió como cuatro funciones con hora y la app la
# anclaba en el plan los cuatro días. El modelo de la actividad abierta existe
# desde agosto (`info: true`, docs/SCHEMA.md «Campo info»), pero nada obligaba a
# usarlo: se elegía a mano en cada crudo, y en FILCMAR no se eligió. Este guardián
# mira lo que el nombre ya dice —exposición, expo, instalación, exhibición,
# muestra fotográfica, galería abierta— en los festivales vivos y exige `info`.
# Un falso positivo (una «expo» que sí es una charla con hora) se declara en
# _ABIERTA_NO con su porqué; no se afloja la palabra.
check = 'abierta-sin-info'
try:
    import json as _jab, re as _reab
    _PAL = _reab.compile(r'(?i)\b(expo|exposici[oó]n|exposiciones|instalaci[oó]n|exhibici[oó]n|muestra fotogr[aá]fica|galer[ií]a abierta)\b')
    _ABIERTA_NO = {   # (festival, título): porqué
        ('midbo-2026', 'Visita guiada a la exposición Escuchar lo que permanece'):
            'la visita es un recorrido guiado con hora (mié 4 nov 3 p. m., IG DfKdzHMEUck); '
            'la exposición en sí ya va como abierta con info:true',
        ('funza-2026', 'Apertura institucional'):
            'es la «instalación» del 1.er Encuentro Departamental: el acto de abrirlo, '
            'con hora, no una instalación artística (agenda de Funza, 19 nov 2026)',
    }
    _ABIERTA_DATO = _excepciones_declaradas('no_es_abierta')[0]   # declaradas en el dato
    _malas = []
    for _fab in _festivalesVivos():
        try:
            _dab = _jab.load(open(f'festivals/{_fab}.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        for _x in _dab.get('films') or []:
            if _x.get('type') != 'event' or _x.get('info'):
                continue
            _tt = _x.get('title') or ''
            # TAMBIÉN la descripción (21 oct 2026): «Una vez en un cuerpo: Habitar
            # la imagen» (Anibia) no dice exposición en el título; lo dice su texto
            _txt = ' '.join(str(_x.get(k) or '') for k in ('title', 'synopsis', 'synopsis_en', 'description'))
            if _PAL.search(_txt) and (_fab, _tt) not in _ABIERTA_NO and (_fab, _tt) not in _ABIERTA_DATO:
                _malas.append(f'{_fab}: «{_tt[:40]}» {_x.get("day","")} {_x.get("time","")}')
    if _malas:
        fail(check, 'actividad abierta publicada como función con hora (va con info:true, o se declara `no_es_abierta` con su porqué en festivals/staging/<id>-correcciones.json): '
             + ' · '.join(sorted(set(_malas))[:5]))
    else:
        ok(check, 'ninguna exposición/instalación de un festival vivo se publica como función reservable')
except Exception as _e:
    warn(check, f'no se pudo verificar abierta-sin-info: {_e}')

# ── [abierta-varios-dias] una abierta de varios días es UNA actividad ──────────
# «Una vez en un cuerpo: Habitar la imagen» (Anibia, 21 oct 2026) se publicó como
# 9 funciones de 8:00 a 17:00 con is_recurring: la ficha decía «Añadir las 9
# sesiones», como un taller. El modelo es una sola función `info` con `day` y
# `hasta` (domain/film.js expandVentanas). Frena: (1) una actividad `info` con el
# mismo título en 2+ días sin `hasta`; (2) un evento SIN `info`, mismo título y
# misma hora en 3+ días, de 6 h o más (el Taller Cine Atmosférico de FICCALI, 4 h ×3,
# sí es un taller) — nadie programa un taller de 9 h diarias:
# es una ventana abierta (Juan: «cuál actividad va de 8 a 5 todos los días?»).
# Un taller largo de verdad se declara en _VARIOS_NO con su porqué.
check = 'abierta-varios-dias'
try:
    import json as _jav, re as _reav
    from collections import defaultdict as _ddav
    _VARIOS_NO = {   # (festival, título): porqué
    }
    _malas = []
    for _fav in _festivalesVivos():
        try:
            _dav = _jav.load(open(f'festivals/{_fav}.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        _info, _larga = _ddav(set), _ddav(set)
        for _x in _dav.get('films') or []:
            if _x.get('type') != 'event':
                continue
            _tt = _x.get('title') or ''
            if (_fav, _tt) in _VARIOS_NO:
                continue
            _ses = _x.get('screenings') or [_x]
            _mins = int((_reav.match(r'\d+', str(_x.get('duration') or '')) or [0])[0] or 0)
            for _s in _ses:
                _d = _s.get('day') or _s.get('date')
                if not _d:
                    continue
                if _x.get('info') and not _x.get('hasta'):
                    _info[_tt].add(_d)
                elif not _x.get("info") and _mins >= 360:
                    _larga[(_tt, _s.get('time'))].add(_d)
        _malas += [f'{_fav}: «{t[:40]}» info en {len(d)} días sin `hasta`' for t, d in _info.items() if len(d) >= 2]
        _malas += [f'{_fav}: «{t[:40]}» {h} en {len(d)} días, sin info' for (t, h), d in _larga.items() if len(d) >= 3]
    if _malas:
        fail(check, 'abierta de varios días publicada como funciones sueltas (va UNA función info con day + hasta, '
             'o se declara en _VARIOS_NO): ' + ' · '.join(sorted(_malas)[:5]))
    else:
        ok(check, 'ninguna abierta de varios días publicada como funciones sueltas')
except Exception as _e:
    warn(check, f'no se pudo verificar abierta-varios-dias: {_e}')

# ── [programa-sin-desglosar] «A + B» en un título es dos obras, no una ──────────
# Ficcali publicó «Rodilla Negra + El Coloso» y Fantasmagoría «Kondor, El Mago +
# El Cigarro Mortal» como UNA obra: ninguna de las dos se buscaba en TMDB y las
# dos salían sin afiche (8–9 oct 2026). La tarjeta del festival junta dos obras en
# una función; en la app eso es un programa con `film_list`, cada obra con su
# ficha. Un título de proyección con « + » sin `film_list` es el error, en los
# festivales vivos. El falso positivo (un « + » que es parte del nombre de UNA
# obra) se declara en _DESGLOSE_NO con su porqué.
check = 'programa-sin-desglosar'
try:
    import json as _jpd
    _DESGLOSE_NO = {}   # (festival, título): porqué
    _malos_pd = []
    for _fpd in _festivalesVivos():
        try:
            _dpd = _jpd.load(open(f'festivals/{_fpd}.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        for _x in _dpd.get('films') or []:
            if _x.get('type') == 'event' or _x.get('event_kind') or _x.get('film_list'):
                continue
            _tt = _x.get('title') or ''
            if ' + ' in _tt and (_fpd, _tt) not in _DESGLOSE_NO:
                _malos_pd.append(f'{_fpd}: «{_tt[:45]}»')
    if _malos_pd:
        fail(check, 'función «A + B» publicada como UNA obra (va como programa con film_list, o se declara en _DESGLOSE_NO): '
             + ' · '.join(sorted(set(_malos_pd))[:5]))
    else:
        ok(check, 'ninguna función «A + B» de un festival vivo se publica como una sola obra')
except Exception as _e:
    warn(check, f'no se pudo verificar programa-sin-desglosar: {_e}')

# ── [proyeccion-que-es-actividad] el título dice que no es una película ────────
# Mamut publicó «Programa SHUB: Hocico de cerdo» como proyección: la lámina decía
# «Presentación Cuadernos de Cine Colombiano #35 · Conversación con…». Era una
# actividad (encuentro) y salía como obra sin afiche (9 oct 2026). Una obra cuyo
# título empieza por presentación, lanzamiento, conversatorio, charla, taller,
# panel, clase magistral o masterclass se clasifica a mano: o es evento, o se
# declara en _ACTIVIDAD_NO que sí es una obra («Charla» puede ser un título).
check = 'proyeccion-que-es-actividad'
try:
    import json as _jpa, re as _repa
    _PAL_ACT = _repa.compile(r'(?i)^(presentaci[oó]n|lanzamiento|conversatorio|charla|taller|panel|clase magistral|masterclass|m[aá]ster class)\b')
    _ACTIVIDAD_NO = {}   # (festival, título): porqué
    _malos_pa = []
    for _fpa in _festivalesVivos():
        try:
            _dpa = _jpa.load(open(f'festivals/{_fpa}.json', encoding='utf-8'))
        except FileNotFoundError:
            continue
        for _x in _dpa.get('films') or []:
            if _x.get('type') == 'event' or _x.get('event_kind'):
                continue
            for _o in [_x] + list(_x.get('film_list') or []):
                _tt = _o.get('title') or ''
                if _PAL_ACT.search(_tt) and (_fpa, _tt) not in _ACTIVIDAD_NO:
                    _malos_pa.append(f'{_fpa}: «{_tt[:45]}»')
    if _malos_pa:
        fail(check, 'obra cuyo título dice que es una actividad (va como evento con event_kind, o se declara en _ACTIVIDAD_NO): '
             + ' · '.join(sorted(set(_malos_pa))[:5]))
    else:
        ok(check, 'ninguna obra de un festival vivo se titula como una actividad')
except Exception as _e:
    warn(check, f'no se pudo verificar proyeccion-que-es-actividad: {_e}')

# ── [afiche-cobertura] una obra sin afiche lleva el porqué ESCRITO ───────────
# COBERTURA INVERSA, la doctrina que ya teníamos escrita y no habíamos aplicado
# a los afiches: verificar lo transcrito no verifica lo DESCARTADO. El 21 sep
# 2026 el paso de afiches de Villa del Cine recorría las fichas de la web en vez
# de la página donde están los afiches, y seis obras no se consultaron NUNCA.
# El paso terminó en verde: su cuenta era de aciertos, y lo que no miró no
# aparecía en ninguna parte. Dos días de «77 con afiche» que en realidad eran
# «77 con afiche y 6 que no busqué».
#
# La regla: el catálogo PUBLICADO es el denominador —otro archivo, escrito por
# otro paso, así que el sidecar no puede aprobarse a sí mismo—. Toda obra
# publicada SIN `poster` tiene que aparecer en `_cobertura.destino` de su
# sidecar con un `_por_que` escrito. No se prohíbe publicar sin afiche: se
# prohíbe hacerlo EN SILENCIO.
#
# Solo alcanza a los festivales cuyo sidecar declara `_cobertura`. Los que no
# la declaran quedan fuera a propósito: este estado nace hoy y se adopta
# festival por festival, no se inventa deuda retroactiva.
check = 'afiche-cobertura'
try:
    import json as _ja, glob as _ga, unicodedata as _ua, re as _re_m
    _re_cob = _re_m.compile(r'-(posters|afiches)\.json$')
    def _n_afi(_s):
        _s = _ua.normalize('NFD', str(_s or '')).lower()
        return ''.join(_c for _c in _s if _c.isalnum())
    _huerfanas, _cubiertos = [], 0
    # DOS fuentes de cobertura (8 oct 2026): `_cobertura.destino` de un sidecar
    # de afiches, y `sin_afiche` de -correcciones.json (título de obra o de su
    # programa → {_por_que}), que es lo que exige publicar.py desde ese día.
    _fuentes = {}
    for _sp in sorted(_ga.glob('festivals/staging/*-posters.json') + _ga.glob('festivals/staging/*-afiches.json')):
        _fest = _re_cob.sub('', _sp.split('/')[-1])
        try:
            _cob = (_ja.load(open(_sp, encoding='utf-8')) or {}).get('_cobertura')
        except Exception:
            continue
        if _cob:
            _fuentes.setdefault(_fest, {}).update(_cob.get('destino') or {})
    for _sp in sorted(_ga.glob('festivals/staging/*-correcciones.json')):
        _fest = _sp.split('/')[-1].replace('-correcciones.json', '')
        try:
            _sa = (_ja.load(open(_sp, encoding='utf-8')) or {}).get('sin_afiche')
        except Exception:
            continue
        if _sa:
            _fuentes.setdefault(_fest, {}).update({_k: (_v if isinstance(_v, dict) else {'_por_que': _v}) for _k, _v in _sa.items()})
    for _fest, _destino in sorted(_fuentes.items()):
        _cob = {'destino': _destino}
        _fp = f'festivals/{_fest}.json'
        if not _os8.path.exists(_fp):
            continue
        _cubiertos += 1
        _dst = {_n_afi(_k): _v for _k, _v in (_cob.get('destino') or {}).items()}
        _d = _ja.load(open(_fp, encoding='utf-8'))
        _ya = set()
        for _x in (_d.get('films') or []):
            for _o in (list(_x.get('film_list') or []) or
                       ([_x] if not _x.get('event_kind') else [])):
                _t = _o.get('title')
                if not _t or _n_afi(_t) in _ya or _o.get('poster'):
                    continue
                _ya.add(_n_afi(_t))
                _e = _dst.get(_n_afi(_t)) or (_dst.get(_n_afi(_x.get('title'))) if _x.get('film_list') else None)
                if not _e:
                    _huerfanas.append(f'{_fest}/«{_t[:34]}»: sin afiche y sin rastro '
                                      f'en _cobertura — nadie la miró')
                elif not str(_e.get('_por_que') or '').strip():
                    _huerfanas.append(f'{_fest}/«{_t[:34]}»: sin afiche, estado '
                                      f'{_e.get("estado")!r} y sin porqué escrito')
    if _huerfanas:
        fail(check, 'obra sin afiche y sin explicación: ' + ' · '.join(_huerfanas[:6])
             + (f' (+{len(_huerfanas) - 6})' if len(_huerfanas) > 6 else ''))
    elif _cubiertos:
        ok(check, f'{_cubiertos} festival(es) con cobertura inversa de afiches, '
                  f'toda obra sin afiche lleva su porqué')
    else:
        warn(check, 'ningún sidecar de pósters declara `_cobertura`')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')


# ── [sinopsis-cobertura] ninguna obra sin sinopsis en español en silencio ─────
# Pedido de Juan (19 nov 2026), tras CUAFF: 0 de 14 sinopsis en español y nada
# lo frenó. La regla vive en pipeline/sinopsis.py (dueño único, también la usa
# publicar.py): toda OBRA publicada lleva `synopsis` en español, o su porqué en
# `sin_sinopsis` con las fuentes revisadas. Lo ya publicado ese día quedó
# congelado en pipeline/sinopsis-deuda.json y solo puede bajar.
check = 'sinopsis-cobertura'
try:
    import sys as _sys_si
    if 'pipeline' not in _sys_si.path:
        _sys_si.path.insert(0, 'pipeline')
    import sinopsis as _sino
    import glob as _g_si, json as _j_si
    _subio, _bajo, _malas, _total = [], [], [], 0
    _techos = _sino.deuda()
    for _p in sorted(_g_si.glob('festivals/*.json')):
        _fid = _p.split('/')[-1][:-5]
        try:
            _d = _j_si.load(open(_p, encoding='utf-8'))
        except Exception:
            continue
        if not isinstance(_d, dict) or not isinstance(_d.get('films'), list):
            continue
        _n_p = len(_sino.pendientes(_fid, _d['films']))
        _total += _n_p
        _t = _techos.get(_fid, 0)
        if _n_p > _t:
            _subio.append(f'{_fid}: {_n_p} > techo {_t}')
        elif _n_p < _t:
            _bajo.append(f'{_fid}: {_t} → {_n_p}')
    # Una declaración sin porqué o sin fuentes no cuenta: avisarlo, o la obra
    # queda pendiente sin que nadie sepa por qué su `sin_sinopsis` no sirvió.
    for _cp in sorted(_g_si.glob('festivals/staging/*-correcciones.json')):
        try:
            _ss = (_j_si.load(open(_cp, encoding='utf-8')) or {}).get('sin_sinopsis') or {}
        except Exception:
            continue
        for _k, _v in _ss.items():
            _ok = isinstance(_v, dict) and str(_v.get('_por_que') or '').strip() \
                and [x for x in (_v.get('fuentes') or []) if str(x).strip()]
            if not _ok:
                _malas.append(f'{_cp.split("/")[-1]}: «{_k[:40]}» sin porqué o sin fuentes')
    if _subio or _malas:
        fail(check, 'obras sin sinopsis en español por encima de la deuda congelada — '
                    'traducir, buscar (python3 pipeline/sinopsis.py <id>) o declarar '
                    '`sin_sinopsis` con porqué y fuentes: ' + '; '.join(_subio + _malas))
    elif _bajo:
        warn(check, 'la deuda de sinopsis BAJÓ — congelarla: python3 pipeline/sinopsis.py '
                    '--congelar · ' + ', '.join(_bajo))
    else:
        ok(check, f'sinopsis: ninguna obra empeora la deuda congelada ({_total} pendientes heredadas)')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')



# ── [sinopsis-larga] la sinopsis se lee en un celular: 350 caracteres ──────────
# Decisión de Juan (23 nov 2026). Dueño: pipeline/sinopsis_cortas.py; cómo se
# redacta y verifica: pipeline/SINOPSIS-CORTA.md. Trinquete por festival.
check = 'sinopsis-larga'
try:
    import sys as _sys_sl
    if 'pipeline' not in _sys_sl.path:
        _sys_sl.path.insert(0, 'pipeline')
    import sinopsis_cortas as _scor, catalogo as _cat_sl
    _mal_sl = _scor.invalidas(_cat_sl.decisiones())
    _exc_sl = _scor.excedidos()
    if _mal_sl or _exc_sl:
        fail(check, '; '.join(_mal_sl[:6] + [f'{f}: {n} de más de {_scor.MAX} caracteres (techo {t}) — condensar con la skill sinopsis-corta: ' + ', '.join(x[:4])
                                             for f, n, t, x in _exc_sl[:6]]))
    else:
        ok(check, 'toda síntesis está verificada contra su original y ningún festival suma sinopsis largas')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')


# ── [config-esm] node --check da un VERDE FALSO ─────────────────────────────
# src/config.js es un MÓDULO ES, y `node --check` lo analiza como script: un
# archivo con la llave de un festival sin cerrar pasa ese chequeo y revienta en
# el navegador. Pasó el 20 ago 2026 al resolver un merge donde las dos ramas
# agregaban su festival en el mismo punto: la entrada de Cinemancia se quedó
# sin `},`, CineAutopsia terminó ANIDADO dentro de ella, y la app no arrancaba
# —splash vacío, «Uncaught SyntaxError»—. Ni validate.py ni `node --check` lo
# vieron: el primero parsea con regex, el segundo con la gramática equivocada.
#
# Este lo IMPORTA de verdad y cuenta los festivales. Es la única forma de saber
# que el archivo que carga el navegador es el que creemos.
# ── [fichas-campos] la app y la función publican la MISMA ficha ──────────────────
# Etapa 2·B1 (19 oct 2026): CAMPOS_FICHA vive en src/fichas.js (lo que la app
# aplica) y en la función publicar-datos (lo que entra al índice). Dos listas a
# mano divergen; si la función deja pasar un campo que la app no aplica, o al
# revés, un ajuste publicado no se ve y nadie se entera.
check = 'fichas-campos'
try:
    _fa = re.search(r"CAMPOS_FICHA=\[(.*?)\];", open('src/fichas.js', encoding='utf-8').read(), re.S)
    _fb = re.search(r"CAMPOS_FICHA = \[(.*?)\];", open('supabase/functions/publicar-datos/index.ts', encoding='utf-8').read(), re.S)
    _la = re.findall(r"['\"]([A-Za-z_]+)['\"]", _fa.group(1)) if _fa else []
    _lb = re.findall(r"['\"]([A-Za-z_]+)['\"]", _fb.group(1)) if _fb else []
    if not _la or not _lb:
        fail(check, 'no se encontró CAMPOS_FICHA en src/fichas.js o en la función publicar-datos')
    elif _la != _lb:
        fail(check, f'CAMPOS_FICHA difiere entre la app y la función: solo app {sorted(set(_la)-set(_lb))} · solo función {sorted(set(_lb)-set(_la))}')
    elif 'storageKey' in _la:
        fail(check, 'storageKey NO puede ser campo de ficha: es la llave de lo guardado por cada usuario')
    else:
        ok(check, f'la ficha tiene los mismos {len(_la)} campos en la app y en la función')
except Exception as _e:
    fail(check, f'no se pudo verificar fichas-campos: {_e}')

check = 'config-esm'
try:
    import subprocess as _sp9
    _js = ("import('./src/config.js').then(m=>{const C=m.FESTIVAL_CONFIG;"
           "const n=Object.keys(C).length;"
           "const anid=Object.entries(C).filter(([k,v])=>Object.keys(v||{})"
           ".some(x=>/^[a-z]+20\\d\\d$/.test(x))).map(([k])=>k);"
           "console.log(JSON.stringify({n,anid}));})"
           ".catch(e=>{console.log(JSON.stringify({error:String(e.message)}))})")
    _r = _sp9.run(['node', '-e', _js], capture_output=True, text=True, timeout=30)
    _out = [l for l in _r.stdout.splitlines() if l.strip().startswith('{')]
    if not _out:
        fail(check, f'src/config.js NO carga como módulo ES: {(_r.stderr or "").strip()[:120]}')
    else:
        import json as _j9
        _d = _j9.loads(_out[-1])
        if _d.get('error'):
            fail(check, f'src/config.js NO carga como módulo ES: {_d["error"][:120]}')
        elif _d.get('anid'):
            fail(check, f'festival ANIDADO dentro de otro (falta un «}}» en la entrada anterior): {_d["anid"]}')
        elif _d.get('n', 0) < 5:
            fail(check, f'FESTIVAL_CONFIG solo tiene {_d["n"]} festivales — ¿se cerró una entrada de más?')
        else:
            ok(check, f'src/config.js carga como módulo ES · {_d["n"]} festivales, ninguno anidado')
except Exception as _e:
    warn(check, f'no se pudo verificar config-esm: {_e}')


check = 'arquetipo-existe'
try:
    import re as _r7
    _cfg = open('src/config.js', encoding='utf-8').read()
    _i = _cfg.index('export const ARCHETYPE_COLORS'); _j = _cfg.index('\n};', _i)
    _validos = set(_r7.findall(r"'([^']+)':\s*'#", _cfg[_i:_j]))
    _k = _cfg.index('export const SECTION_ARCHETYPES'); _l = _cfg.index('\n};', _k)
    _malos = [f'{_a} → {_b!r}' for _a, _b in _r7.findall(r"'([^']+)':\s*'([^']+)'", _cfg[_k:_l])
              if _b not in _validos]
    if _malos:
        fail(check, f'sección con arquetipo que NO existe en ARCHETYPE_COLORS '
                    f'(cae a gris con texto ilegible): ' + '; '.join(_malos[:5]))
    else:
        ok(check, f'los {len(_validos)} arquetipos con color son los únicos usados')
except Exception as _e:
    warn(check, f'no se pudo verificar arquetipo-existe: {_e}')



# ── [tagline-titulo] el tagline del festival va en caja de título ────────────
# Juan (1 oct 2026): «Festival de Cine Fantástico y de Terror», «Festival de
# Cortometraje Colombiano» — «el uppercase debería prevalecer». Cada palabra
# principal con mayúscula; las cortas de enlace (de, del, la, y, por…) no.
check = 'tagline-titulo'
try:
    import re as _rt
    _cfg = open('src/config.js', encoding='utf-8').read()
    _MENORES = {'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'por', 'para', 'al', 'con', 'a', 'o', 'u', 'the', 'of', 'and', 'for', 'in'}
    _malos = []
    for _m in _rt.finditer(r"tagline:'([^']+)'|tagline:\{es:'([^']+)'", _cfg):
        _t = _m.group(1) or _m.group(2)
        _min = [w for w in _rt.findall(r"[A-Za-zÁÉÍÓÚÑáéíóúñü]+", _t)
                if w.lower() not in _MENORES and w[0].islower()]
        if _min:
            _malos.append(f'«{_t}» ({", ".join(_min)})')
    if _malos:
        fail(check, 'tagline con palabras principales en minúscula: ' + '; '.join(_malos))
    else:
        ok(check, 'todos los taglines en caja de título')
except Exception as _e:
    warn(check, f'no se pudo verificar tagline-titulo: {_e}')


# ── [sinopsis-mayuscula] la sinopsis empieza con mayúscula ──────────────────
# Juan (1 oct 2026): «empieza con minúscula, esto en español no es correcto».
# Llegaban así por dos caminos: cortar un rótulo por sus dos puntos («…“Colombia
# es Fantástica”: una mirada al cine…») y bajar a minúsculas un crédito en
# mayúscula sostenida. Desde entonces ensamblar.py (mayuscula_inicial) sube la
# PRIMERA letra; este guardián mira lo publicado. Deuda: los festivales ya
# cerrados que no se vuelven a ensamblar (solo puede encoger).
check = 'sinopsis-mayuscula'
try:
    import glob as _gm, json as _jm, os as _om
    _DEUDA_MIN = {('cinemancia-2026', 'Solo qu3r3mos un poco de amor'), ('vartex-2026', 'Busco casa')}
    _ANTES = ' «"“\'¿¡(—–-…'
    _malas = []
    for _f in sorted(_gm.glob('festivals/*.json')):
        _fid = _om.path.basename(_f)[:-5]
        try:
            _d = _jm.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        for _x in _d.get('films') or []:
            for _o in [_x] + (_x.get('film_list') or []):
                for _k in ('synopsis', 'synopsis_en'):
                    _s = (_o.get(_k) or '').lstrip(_ANTES)
                    if _s and _s[0].isalpha() and _s[0].islower() and (_fid, _o.get('title')) not in _DEUDA_MIN:
                        _malas.append(f'{_fid}: «{(_o.get("title") or "?")[:30]}» ({_k}: «{_s[:25]}…»)')
    if _malas:
        fail(check, 'sinopsis que empieza en minúscula — correr ensamblar.py: ' + '; '.join(_malas[:5]))
    else:
        ok(check, 'toda sinopsis publicada empieza con mayúscula')
except Exception as _e:
    warn(check, f'no se pudo verificar sinopsis-mayuscula: {_e}')


# ── [cosecha-tmdb] tener la ficha y no traerse la sinopsis ──────────────────
# Los guardianes de este repo miraban la FORMA del dato (tipo, enum, campo
# huérfano) y ninguno preguntaba lo obvio: si fuimos hasta TMDB y anotamos el
# `tmdb_id`, ¿por qué volvimos con las manos vacías? En CineAutopsia 32 obras
# tenían ficha y ninguna sinopsis: la consulta pedía `es-CO` (TMDB devuelve
# vacío en vez de caer a `es-ES`) y el ensamblador tiraba el campo. Dos capas
# verdes, la pantalla sin un solo texto. Este guardián mira la COSECHA.
check = 'cosecha-tmdb'
try:
    import glob as _g, json as _j, os as _os
    # Festivales ya publicados cuya deuda es histórica: solo puede ENCOGER.
    _DEUDA_SIN = {'ficci65': 0, 'aff2026': 0}
    # TMDB SIN NADA QUE COSECHAR: la ficha existe pero no tiene sinopsis en
    # ningún idioma (consultado es-ES y en-US). Cada entrada nombra la consulta;
    # si TMDB la llena, la obra vuelve a exigirse sola al re-enriquecer.
    _TMDB_VACIA = {('fantasmagoria-2026', 'La Flor del Miedo'):
                   'TMDB 1546267 «The Flower of Fear»: overview vacío en es-ES y en-US (30 sep); '
                   'la página de la edición tampoco la trae',
                   ('ficpa-2026', 'Carlitos'):
                   'TMDB 1193058 (Karol Tamayo): sin overview en es-ES ni en-US; la única traducción '
                   '(«es») dice «Cortometraje seleccionado en MIDBO 2023», que no es sinopsis (10 oct 2026)',
                   ('bhff-2026', 'Moviedreams'):
                   'TMDB 1776749: overview vacío en es-ES, es-MX y en-US (7 oct); la parrilla no trae sinopsis',
                   ('popayan-2026', 'Nascemos para semente'):
                   'TMDB 1700918: sin overview en español; en inglés dice «Born to Be Seed», que es el título '
                   '(23 nov 2026). Lo publicado era la lista de actores',
                   ('cinemancia-2025', 'Unas bolitas de mercurio'):
                   'TMDB 1508245: sin overview en ningún idioma (1 ene 2027)',
                   ('ficica-2026', 'Chro'):
                   'TMDB 1886759: sin overview en ningún idioma (1 ene 2027)',
                   ('bhff-2026', 'Esquirlas de Caracol'):
                   'TMDB 1718595: overview vacío en es-ES, es-MX y en-US (7 oct); la parrilla no trae sinopsis'}
    _malos = []
    for _f in sorted(_g.glob('festivals/*.json')):
        _fid = _os.path.basename(_f)[:-5]
        if _fid.endswith('-build') or '/staging/' in _f:
            continue
        try:
            _d = _j.load(open(_f, encoding='utf-8'))
        except Exception:
            continue
        _fichas = []
        for _x in _d.get('films') or []:
            _fichas.append(_x)
            _fichas += _x.get('film_list') or []
        # «Volver con las manos vacías» es volver SIN NINGÚN texto. Si TMDB solo
        # tiene la sinopsis en inglés —pasa con estrenos recientes y con cortos—,
        # traerse `synopsis_en` ES la cosecha completa: no hay más que traer. El
        # guardián miraba solo `synopsis` y acusaba de no cosechar a quien había
        # cosechado todo lo que existía. Medido antes de tocarlo: en todo el repo
        # esto excusa exactamente 2 obras, las dos de QAFF, y no afloja en ningún
        # otro festival.
        _huecos = [_x.get('title', '?') for _x in _fichas
                   if _x.get('tmdb_id') and not _x.get('synopsis')
                   and not _x.get('synopsis_en')
                   and (_fid, _x.get('title')) not in _TMDB_VACIA]
        if _huecos:
            _malos.append((_fid, _huecos))
    if _malos:
        fail(check, 'obra con ficha TMDB y sin sinopsis — el dato estaba en la '
                    'fuente y no lo cosechamos: ' +
                    '; '.join(f'{_i} ({len(_h)}: {", ".join(_h[:3])})'
                              for _i, _h in _malos))
    else:
        ok(check, 'toda ficha con tmdb_id trae su sinopsis')
except Exception as _e:
    warn(check, f'no se pudo verificar cosecha-tmdb: {_e}')

# ── [plan-contrato] el ÚNICO guardián de entrada del pipeline ─────────────
# Los otros 125 juzgan el JSON publicado: cada defecto de entrada llegaba
# disfrazado de síntoma de salida, uno por vuelta. Este pasa cada plan por
# lib.cargar_plan() —el mismo contrato que corre el ensamblador y el runner—.
# Falla el plan que RECLAMA el camino genérico (bloque `festival`) y no lo
# cumple. Un plan sin `festival` es legado o vacío: se nombra, no se reprueba,
# porque no pasa por el ensamblador genérico y nada suyo se pierde aquí.
# ── [plan-radar] todo plan dice a qué issue de radar mira ───────────────────────
# El 16 sep 2026 monté #NarrarElFuturo sin abrir su issue de radar, y publiqué
# una sala que decía «Sala» y seis conversatorios sin marcar: las dos cosas
# estaban escritas ahí ocho días antes. El radar vigila cada festival desde
# meses antes; lo que faltaba era el enganche, y un enganche que depende de que
# alguien se acuerde un día no pasa.
# Se acepta `radar: null` SOLO con `radar_nota` que diga por qué —FILCMAR se
# detectó montando el pre-onboarding, no por la corrida diaria, y no tiene
# issue—: no saber no es lo mismo que no mirar, y lo segundo se declara.
check = 'plan-radar'
try:
    import glob as _gr, json as _jr, os as _osr
    _sin, _n = [], 0
    for _pr in sorted(_gr.glob('pipeline/*.plan.json')):
        if _pr.endswith('festival.plan.example.json'):
            continue
        _dr = _jr.load(open(_pr, encoding='utf-8'))
        _rad = _dr.get('radar', (_dr.get('festival') or {}).get('radar'))
        if isinstance(_rad, int):
            _n += 1
        elif 'radar' in _dr and _dr.get('radar_nota'):
            _n += 1                                   # declarado sin issue, con motivo
        else:
            _sin.append(_osr.path.basename(_pr))
    if _sin:
        fail(check, 'plan(es) que no dicen a qué issue de radar miran — el radar registra el '
                    'festival meses antes y el onboarding se lo pierde: añadí "radar": <nº> '
                    '(o "radar": null con "radar_nota"): ' + ', '.join(_sin))
    else:
        ok(check, f'{_n} plan(es) declaran su issue de radar')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [keyart-fechas] el afiche no puede anunciar un mes que ya no es ──────────
# EL 18 SEP 2026, A UN DÍA DE QUE FICMA ABRIERA, el afiche del splash seguía
# diciendo «10 AL 17 DE AGOSTO»: las fechas de antes del sismo que aplazó el
# festival. Estuvo así ocho días. Y no lo cazó el repo — lo cazó Juan
# preguntando, después de que yo afirmara, sin abrir un solo archivo, que el
# festival no había publicado uno nuevo. Lo había publicado el 10 de septiembre
# y estaba en su web como og:image.
#
# El afiche es lo PRIMERO que se ve de un festival y nadie lo revisa, porque
# «es del festival». Un mes equivocado ahí manda a la gente a otra semana.
#
# CÓMO SE MIDE SIN OCR NI RED. `scripts/keyart-fechas.py` lee los afiches con
# Vision y escribe en assets/keyart/FECHAS.json qué meses llevan IMPRESOS. Este
# guardián solo compara esa tabla contra las fechas que el festival declara en
# FESTIVAL_CONFIG. Tabla generada + guardián que la lee: el patrón de siempre,
# porque dos copias del mismo hecho divergen.
#
# SOLO MIRA LOS FESTIVALES VIVOS. Un afiche de una edición pasada dice el mes de
# su edición y eso es correcto; el daño solo existe mientras el festival esté por
# venir o en curso. Un afiche SIN fechas impresas no contradice nada y pasa.
check = 'keyart-fechas'
try:
    import datetime as _dk, json as _jk, os as _osk, re as _rk
    _MESK = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
             'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
    _hoy = _dk.date.today()
    _cfgk = open('src/config.js', encoding='utf-8').read()
    _regk = {}
    if _osk.path.exists('assets/keyart/FECHAS.json'):
        _regk = _jk.load(open('assets/keyart/FECHAS.json', encoding='utf-8'))['afiches']
    _malk, _sink, _okk = [], [], 0
    for _mk in _rk.finditer(r"'([a-z0-9]+)':\s*\{(.*?)\n  \},", _cfgk, _rk.S):
        _fid, _body = _mk.group(1), _mk.group(2)
        _ka = _rk.search(r"keyArt:'([^']+)'", _body)
        _ini = _rk.search(r"festivalStartStr:'(\d{4}-\d{2}-\d{2})", _body)
        _fin = _rk.search(r"festivalEndStr:'(\d{4}-\d{2}-\d{2})", _body)
        if not (_ka and _ini and _fin):
            continue
        if _dk.date.fromisoformat(_fin.group(1)) < _hoy:
            continue                                   # edición pasada: su mes es el suyo
        _arch = _osk.path.basename(_ka.group(1))
        _rec = _regk.get(_arch)
        if _rec is None:
            _sink.append(f'{_fid} ({_arch})')
            continue
        # los meses que el festival ocupa de verdad, de su primer a su último día
        _a, _b = _dk.date.fromisoformat(_ini.group(1)), _dk.date.fromisoformat(_fin.group(1))
        _suyos = set()
        _d = _a
        while _d <= _b:
            _suyos.add(_MESK[_d.month - 1])
            _d += _dk.timedelta(days=1)
        _impresos = set(_rec.get('meses') or [])
        if _impresos and not (_impresos & _suyos):
            _malk.append(f"{_fid}: el afiche dice {'/'.join(sorted(_impresos))} y el "
                         f"festival es en {'/'.join(sorted(_suyos))} ({_arch})")
        else:
            _okk += 1
    if _malk:
        fail(check, 'afiche(s) del splash anunciando un mes que no es el del festival — '
                    'es lo primero que se ve y manda a la gente a otra semana: '
                    + '; '.join(_malk))
    elif _sink:
        fail(check, 'afiche(s) de festival vivo sin leer — corré '
                    'python3 scripts/keyart-fechas.py: ' + ', '.join(_sink))
    else:
        ok(check, f'{_okk} afiche(s) de festivales vivos: ninguno anuncia un mes ajeno')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [plan-verificador] montar un festival incluye probar que lo montado es cierto ──
# TODO EL DÍA 18 SEP 2026 SE FUE EN ESTO. FICMA publicó su parrilla completa a un
# día de abrir y la primera lectura salió con dos horas mal, un afiche vencido y
# una página que había cambiado esa misma tarde. Nada de eso lo cazó el repo: lo
# cazó Juan preguntando «¿estás seguro?». Cuando por fin escribí un verificador
# —`ficma-2026-verificar.py`, que contrasta cada función contra el badge de su
# propia página y contra lo publicado— encontró dos errores en diez segundos.
#
# LA REGLA. Un festival que se está montando AHORA tiene que tener ese paso en su
# plan. No alcanza con que exista el script: tiene que estar en un `cmd`, que es
# lo que correr.py ejecuta.
#
# POR QUÉ SOLO LOS QUE SE ESTÁN MONTANDO (arrancan en el futuro o arrancaron hace
# ≤2 días). El verificador es una herramienta del MOMENTO DE MONTAR: cruza la
# fuente contra lo publicado mientras las dos están frescas. Exigírselo hoy a un
# festival que va por la mitad sería pedir trabajo sobre un dato ya estable y
# congelar este guardián en «deuda pendiente», que es como mueren los guardianes.
# Lo que sí hace es atar TODO onboarding de acá en adelante.
check = 'plan-verificador'
try:
    import datetime as _dv, glob as _gv, json as _jv, os as _osv, re as _rv
    _hoy_v = _dv.date.today()
    _cfgv = open('src/config.js', encoding='utf-8').read()
    _inicio = {}
    for _mv in _rv.finditer(r"'([a-z0-9]+)':\s*\{(.*?)\n  \},", _cfgv, _rv.S):
        _s = _rv.search(r"festivalStartStr:'(\d{4}-\d{2}-\d{2})", _mv.group(2))
        if _s:
            _inicio[_mv.group(1)] = _dv.date.fromisoformat(_s.group(1))
    _faltan, _okv = [], 0
    for _pv in sorted(_gv.glob('pipeline/*.plan.json')):
        _fid = _osv.path.basename(_pv)[:-len('.plan.json')]
        _ini = _inicio.get(_fid.replace('-', ''))
        if not _ini or _ini < _hoy_v - _dv.timedelta(days=2):
            continue                       # sin registrar, o ya lleva días corriendo
        _cmds = ' '.join(_x.get('cmd', '') for _x in
                         (_jv.load(open(_pv, encoding='utf-8')).get('pasos') or []))
        if '-verificar.py' in _cmds:
            _okv += 1
        else:
            _faltan.append(_fid)
    if _faltan:
        fail(check, 'festival(es) montándose sin paso de verificación en su plan — el '
                    'verificador de FICMA encontró dos horas mal en diez segundos, y sin '
                    'un `cmd` que lo corra nadie lo corre: ' + ', '.join(_faltan))
    else:
        ok(check, f'{_okv} festival(es) en montaje con su paso de verificación declarado')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

check = 'plan-contrato'
try:
    import glob as _gp, os as _osp, sys as _sysp
    _sysp.path.insert(0, 'pipeline'); import lib as _libp
    _malos, _vacios, _ok = [], [], 0
    for _pp in sorted(_gp.glob('pipeline/*.plan.json')):
        if _pp.endswith('festival.plan.example.json'):
            continue
        try:
            _dp = _libp.cargar_plan(_pp)
            if _dp['_clase'] == 'generico': _ok += 1
            elif _dp['_clase'] == 'vacio': _vacios.append(_osp.path.basename(_pp))
        except AssertionError as _e:
            _malos.append(str(_e))
    for _m in _malos:
        fail(check, _m)
    if not _malos:
        ok(check, f'{_ok} plan(es) genérico(s) cumplen su contrato' + (f' · sin pipeline declarado: {_vacios}' if _vacios else ''))
    elif _vacios:
        warn(check, f'plan(es) sin `pasos` ni `festival`: {_vacios}')
except Exception as _e:
    # Un guardián que no puede correr NO avisa: falla. Si avisa, el push pasa
    # en verde con el contrato sin comprobar — es la trampa 7 de la auditoría
    # de guardianes («un tope que calla lo que recorta»), y aquí pasó en la
    # primera corrida: un NameError en lib.py salió como ⚠ y «OK para push».
    fail(check, f'el guardián no pudo correr: {_e}')

check = 'pipeline-generico'
try:
    import glob as _g5, os as _os5
    # CineAutopsia salió de esta lista: se montó entero con el camino genérico
    # y su publicador propio se borró. La lista solo encoge.
    # ficdeh-2026-publicar.py también salió (5 sep 2026): a pipeline/_historico/,
    # con los demás scripts que ningún plan invoca. La lista llegó a cero, que
    # es lo único a lo que podía llegar.
    _HEREDADOS = set()
    _propios = {_os5.path.basename(_p) for _p in _g5.glob('pipeline/*-publicar.py')}
    _nuevos = sorted(_propios - _HEREDADOS)
    _faltan = [_f for _f in ('pipeline/ensamblar.py', 'pipeline/publicar.py')
               if not _os5.path.exists(_f)]
    if _faltan:
        fail(check, 'falta el camino genérico: ' + ', '.join(_faltan))
    elif _nuevos:
        fail(check, 'publicador propio de un festival (usá pipeline/publicar.py y '
                    'declará lo del festival en su plan.json): ' + ', '.join(_nuevos))
    else:
        ok(check, f'un solo ensamblador y un solo publicador ({len(_HEREDADOS)} heredados declarados)')
except Exception as _e:
    warn(check, f'no se pudo verificar pipeline-generico: {_e}')


# ── [pipeline-huerfano] un script de festival que ningún plan invoca no vive en el camino ──
# Había 42 scripts `pipeline/<festival>-*.py` y 32 no los nombraba ningún
# `.plan.json` (medido 5 sep 2026): quedaron de montar un festival y nadie los
# borró, y quien entra al pipeline no sabe cuáles corren. La regla es la que
# ejecuta correr.py, literal: vivo = citado en un `cmd` de algún plan. La cita en
# un `_provenance` de festivals/ NO cuenta — es historia del dato, no invocación.
# Lo que no está vivo se ARCHIVA en pipeline/_historico/ (decisión de Juan: se
# archiva, no se borra), y esa carpeta queda fuera del glob por construcción.
check = 'pipeline-huerfano'
try:
    import glob as _g6, os as _os6, re as _re6, json as _json6
    _cmds = []
    def _walk6(_o):
        if isinstance(_o, dict):
            for _k, _v in _o.items():
                if _k == 'cmd' and isinstance(_v, str): _cmds.append(_v)
                else: _walk6(_v)
        elif isinstance(_o, list):
            for _v in _o: _walk6(_v)
    for _pl in _g6.glob('pipeline/*.plan.json'):
        _walk6(_json6.load(open(_pl, encoding='utf-8')))
    _C = '\n'.join(_cmds)
    _huerf = sorted(_os6.path.basename(_f) for _f in _g6.glob('pipeline/*.py')
                    if _re6.search(r'^pipeline/[a-z]+-20\d\d-.*\.py$', _f)
                    and _os6.path.basename(_f) not in _C)
    if not _cmds:
        fail(check, 'ningún plan.json con `cmd`: el guardián no puede distinguir vivo de huérfano')
    elif _huerf:
        fail(check, 'script(s) de festival que ningún plan invoca — nombralo en su plan.json o '
                    'archivalo en pipeline/_historico/: ' + ', '.join(_huerf))
    else:
        _n = sum(1 for _f in _g6.glob('pipeline/*.py') if _re6.search(r'^pipeline/[a-z]+-20\d\d-', _f))
        ok(check, f'{_n} script(s) de festival en el camino, todos invocados por un plan')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [raiz-limpia] la raíz del repo es del producto, no un escritorio ────────────
# Medido el 5 sep 2026: 81 archivos rastreados en la raíz, 21 del producto y
# 60 restos de una sesión de depuración (s1…s33.js, run1…8.js, leak.js, mocks)
# commiteados a main el 15 ago. Nadie los citaba; nadie los borró, porque lo
# que no falla no llama la atención. La regla: en la raíz vive solo lo que la
# app, el build o la config necesitan (ALLOWLIST). Lo de hoy queda como deuda
# declarada que SOLO BAJA — mismo patrón que [module-size] y [test-salida-muda].
check = 'raiz-limpia'
try:
    import subprocess as _sp7
    _RAIZ_OK = {'.gitattributes', '.gitignore', '.nojekyll', 'CLAUDE.md', 'CNAME', 'LICENSE', 'eslint.config.js', 'favicon-192.png', 'favicon.png', 'icon-192.png', 'icon-512.png', 'index.html', 'manifest.json', 'package-lock.json', 'package.json', 'playwright.config.js', 'privacy.html', 'robots.txt', 'sw.js', 'validate.py', 'version.json'}
    _RAIZ_DEUDA = set()   # los 60 se borraron el 5 sep 2026 (Juan); desde acá cualquier resto es nuevo
    _raiz = sorted(_f for _f in _sp7.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if _f and '/' not in _f)
    _nuevos = [_f for _f in _raiz if _f not in _RAIZ_OK and _f not in _RAIZ_DEUDA]
    _sobra = [_f for _f in _RAIZ_DEUDA if _f not in _raiz]
    if _nuevos:
        fail(check, 'archivo(s) NUEVO(s) en la raíz que no son del producto — van a scripts/, docs/, '
                    'festivals/staging/ o fuera del repo: ' + ', '.join(_nuevos))
    elif _sobra:
        ok(check, f'{len(_RAIZ_DEUDA)-len(_sobra)} resto(s) en la raíz, ninguno nuevo — bajá la deuda: ya no están ' + ', '.join(_sobra[:6]))
    else:
        ok(check, f'{len(_RAIZ_DEUDA)} resto(s) declarados en la raíz, ninguno nuevo')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [asset-huerfano] toda imagen de assets/ la nombra algo rastreado ────────────
# Medido el 5 sep 2026: 494 imágenes, 16 que NADA del repo menciona —dos son
# gemelas por tilde o doble guion de otra que sí se usa, el resto quedaron de
# obras que salieron del catálogo—. 2,6 MB que el SW cachea para siempre y que
# nadie va a ver. Verificado antes: getFilmPoster no construye rutas desde el
# slug; los pósters vienen de la ruta LITERAL del JSON o de TMDB, así que un
# nombre que ningún texto rastreado contiene es un archivo que nadie sirve.
# Las de hoy quedan como deuda que SOLO BAJA.
check = 'asset-huerfano'
try:
    import subprocess as _sp8, os as _os8, re as _re8
    _ASSET_DEUDA = set()   # las 16 se borraron el 5 sep 2026 tras triple verificación (texto, historia de git, pantalla)
    _tr = [_f for _f in _sp8.run(['git','ls-files'],capture_output=True,text=True).stdout.split('\n') if _f]
    # validate.py NO es corpus: la propia lista _ASSET_DEUDA nombra a las huérfanas y
    # el guardián se aprobaba a sí mismo (cazado al estrenarlo: «0 huérfanas» con 16).
    _txt = [_f for _f in _tr if _f != 'validate.py'
            and _re8.search(r'\.(js|json|html|md|css|py|yml|webmanifest|txt|sh)$', _f) and _os8.path.isfile(_f)]
    _corpus = '\n'.join(open(_f, encoding='utf-8', errors='ignore').read() for _f in _txt)
    _imgs = [_f for _f in _tr if _re8.search(r'^assets/.*\.(jpg|jpeg|png|webp)$', _f)]
    _huer = sorted(_f for _f in _imgs if _os8.path.basename(_f) not in _corpus and _f not in _corpus)
    _nuevas = [_f for _f in _huer if _f not in _ASSET_DEUDA]
    _sobran = [_f for _f in _ASSET_DEUDA if _f not in _huer]
    if _nuevas:
        fail(check, 'imagen(es) en assets/ que nada rastreado nombra — o se referencia o no se sube: ' + ', '.join(_nuevas[:8]))
    elif _sobran:
        ok(check, f'{len(_huer)} huérfana(s) declaradas, ninguna nueva — bajá la deuda: ' + ', '.join(_os8.path.basename(_x) for _x in _sobran[:6]))
    else:
        ok(check, f'{len(_huer)} huérfana(s) declaradas de {len(_imgs)} imágenes, ninguna nueva')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sidecar-dos-escritores] dos scripts que escriben el mismo sidecar ──────────
# Medido el 15 sep 2026, montando #NarrarElFuturo: dos parsers del mismo festival
# —uno de la web, otro de la agenda de la Cinemateca— apuntaban los dos a
# `<id>-crudo.json`. El segundo que corría BORRABA al primero, y se perdieron 8
# funciones y 27 obras sin un solo error en pantalla: el archivo existía, era
# válido, y simplemente tenía la mitad de los datos.
#
# `[pipeline-circuito]` vigila lo contrario (escrito sin lector). Esto vigila dos
# productores para una salida, que es mudo por naturaleza: nadie falla, solo se
# pierde lo del primero. El crudo lo puede escribir UN paso; si de verdad hacen
# falta dos fuentes, se funden en un paso de fusión que sea el único escritor.
check = 'sidecar-dos-escritores'
try:
    import glob as _g10, re as _r10, os as _o10, collections as _c10
    _esc = _c10.defaultdict(set)
    for _f in sorted(_g10.glob('pipeline/*.py')):
        _t = open(_f, encoding='utf-8', errors='ignore').read()
        # 1 · constantes que APUNTAN a staging: casi ningún script escribe la
        #     ruta entera, usan `ST = f'{REPO}/festivals/staging'`. La primera
        #     versión de este guardián solo miraba rutas literales y por eso era
        #     CIEGA justo al caso que lo motivó: reproduje el choque a propósito
        #     y pasó en verde. Un guardián que no falla con su propio caso no
        #     sirve, y casi lo doy por bueno.
        _consts = set(_r10.findall(r"^\s*(\w+)\s*=\s*f?['\"][^'\"]*festivals/staging[^'\"]*['\"]",
                                   _t, _r10.M))
        _alt = '|'.join(_r10.escape(c) for c in _consts) or r'(?!x)x'
        # 2 · asignaciones de salida que usan esa constante o la ruta literal
        for _m in _r10.finditer(
                rf"^\s*\w*(?:SALIDA|OUT|DEST|salida)\w*\s*=\s*f?['\"](?:\{{(?:{_alt})\}}/|[^'\"]*festivals/staging/)([^'\"]+)['\"]",
                _t, _r10.M | _r10.I):
            _esc[_r10.sub(r'\{[^}]*\}', '<id>', _m.group(1))].add(_o10.path.basename(_f))
    _choque = {k: v for k, v in _esc.items() if len(v) > 1}
    if _choque:
        fail(check, 'sidecar(s) con DOS escritores — el segundo borra al primero en silencio: '
                    + '; '.join(f'{k} ← {", ".join(sorted(v))}' for k, v in list(_choque.items())[:4]))
    else:
        ok(check, f'{len(_esc)} sidecar(s) de salida, cada uno con un solo escritor')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [staging-huerfano] un sidecar que nada vivo lee y la doctrina no ampara ─────
# Medido el 5 sep 2026: 8,4 MB en festivals/staging/, 2,4 de sidecars intermedios
# (letterboxd, lbslug, oficial, auditoria-3, fichas…) que ningún script vivo ni
# plan lee. Son DERIVADOS, no fuentes —las fuentes viven fuera del repo desde
# #522—, así que se borran, no se archivan. La EXCEPCIÓN es de doctrina, no de
# uso: PROTOCOLO declara el `-crudo.json` como salida no negociable del pipeline
# y el `-build.json` como su entrada; con `-correcciones.json` son fuente aunque
# hoy nadie los lea (TIFF quedó sin lector al archivar sus scripts y NO por eso
# es basura). validate.py no es corpus: se nombraría a sí mismo.
# Lo que sale del camino va a staging/_historico/ —no se borra— por coherencia
# con pipeline/_historico/: 29 de los 35 los nombra el script que los produjo,
# y ese script está archivado. Archivar la herramienta y tirar su dato deja las
# dos mitades inservibles.
check = 'staging-huerfano'
try:
    import glob as _g9, os as _os9, re as _re9
    # `-titulos-anteriores.json` lo lee ensamblar.py para CUALQUIER festival (con
    # f-string, por eso su nombre no está literal en el corpus) — 8 oct 2026
    _CANON = {'crudo.json', 'correcciones.json', 'build.json', 'titulos-anteriores.json',
              'fuentes.json',  # inventario de fuentes: fuentes_descubrir.py, [inventario-fuentes] y publicar.py (12 nov 2026)
              'quitar.json', 'duraciones.json',  # `-quitar.json` lo lee ensamblar.py (f-string), 14 oct 2026
              # el modelo de la función (docs/FUNCION.md): funcion.cargar y ensamblar, 16 oct 2026
              'afirmaciones.json', 'funciones-ids.json', 'conflictos.json',
              'funciones-decisiones.json',  # §11.3.4, 18 oct 2026
              'palmares.json', 'avisos.json',  # publicar.py los lleva al JSON (f-string), 19 oct 2026
              'encuadrados.json',  # la memoria de pipeline/encuadrar-posters.py (f-string), 25 nov 2026
              'sellos-funcion.json', 'acceso.json',  # pipeline/sello_funcion.py, 24 nov 2026
              'altas.json'}  # el registro de altas: pipeline/altas.py (f-string) y sus guardianes, 15 nov 2026
    _viv = ['pipeline/lib.py','pipeline/ensamblar.py','pipeline/correr.py','pipeline/publicar.py'] + \
           sorted(_f for _f in _g9.glob('pipeline/*.py') if _re9.search(r'^pipeline/[a-z]+(?:-[a-z]+)*-20\d\d-', _f))
    _corp = '\n'.join(open(_f, encoding='utf-8', errors='ignore').read() for _f in _viv if _os9.path.exists(_f)) + \
            '\n' + '\n'.join(open(_p, encoding='utf-8').read() for _p in _g9.glob('pipeline/*.plan.json'))
    _huer = []
    for _f in sorted(_g9.glob('festivals/staging/**/*', recursive=True)):
        if not _os9.path.isfile(_f): continue
        _b = _os9.path.basename(_f); _m = _re9.match(r'([a-z]+(?:-[a-z]+)*-\d{2,4})-(.+)$', _b)  # id de 2+ palabras: festicine-antioquia-2026 (20 oct)
        _suf = _m.group(2) if _m else _b
        if '/_historico/' in _f or _suf in _CANON or _b == 'README.md' or _b in _corp: continue
        _huer.append(_f)
    if _huer:
        fail(check, 'sidecar(s) en staging/ que nada vivo lee y no son crudo/correcciones/build — '
                    'o los lee un paso del plan o no se versionan: ' + ', '.join(_os9.path.basename(_x) for _x in _huer[:8]))
    else:
        ok(check, 'todo sidecar de staging/ es canónico o lo lee un paso vivo')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [almacen-premios] el palmarés de la app es el del almacén, y dice de dónde salió ──
# 28 dic 2026: dos palmarés no tenían almacén y siete no guardaron la URL.
check = 'almacen-premios'
try:
    import subprocess as _sp10
    _r10 = _sp10.run([sys.executable, 'pipeline/premios.py', '--guardian'], capture_output=True, text=True)
    if _r10.returncode:
        fail(check, (_r10.stdout or _r10.stderr).strip()[:900])
    else:
        ok(check, _r10.stdout.strip().lstrip('✓ '))
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [tmdb-ficha-ruidosa] una ficha pedida por id no vuelve vacía en silencio ──
# 14 oct 2026: con la red cortando, tres fichas declaradas a mano de Ficcali
# volvieron sin afiche, país ni sinopsis EN, sin aviso. lib.tmdb_ficha separa
# «llegó» / «no existe» (34) / «no respondió» (para). Su autoprueba corre aquí.
check = 'tmdb-ficha-ruidosa'
try:
    import sys as _syst
    _syst.path.insert(0, 'pipeline')
    import lib as _libt
    _mt = _libt.tmdb_ficha_autoprueba()
    if _mt:
        fail(check, 'lib.tmdb_ficha ciega en: ' + ', '.join(_mt))
    else:
        ok(check, 'una ficha por id llega, no existe, o para la corrida')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [catalogo-*] el catálogo único de obras (docs/CATALOGO-OBRAS.md) ─────────
# Fase 0 (12 oct 2026): el catálogo todavía está vacío, así que estos guardianes
# pasan sin más; lo que SÍ corre siempre es la autoprueba —cada invariante tiene
# que atrapar su cebo en memoria—, para que no nazcan ciegos («un guardián que
# nunca falló no es de fiar»). La lógica vive en pipeline/catalogo.py: aquí solo
# se llama, una función, un dueño.
_CAT = {}
try:
    import sys as _sysc, glob as _gc, json as _jc, os as _osc
    _sysc.path.insert(0, 'pipeline')
    import catalogo as _cat
    _obs, _decs, _fus = _cat.obras(), _cat.decisiones(), _cat.fusiones()
    _fests = {}
    for _p in _gc.glob('festivals/*.json'):
        try:
            _fests[_osc.path.basename(_p)[:-5]] = _jc.load(open(_p, encoding='utf-8'))
        except Exception:
            pass
    _CAT = {'catalogo-autoprueba': _cat.autoprueba(),
            'xref-unico': _cat.xref_repetido(_obs),
            'obra-sin-duracion': _cat.duracion_en_obra(_obs),
            'decision-pisada': _cat.decision_pisada(_obs, _decs),
            'presentacion-con-obra': _cat.presentacion_sin_obra(_fests, _obs, _fus, exigir=bool(_obs)),
            'candidato-sin-resolver': _cat.candidatos_abiertos(),
            'catalogo-ids': _cat.ids_validos(_obs),
            'dato-que-no-viaja': _cat.techo_superado(_fests),
            'catalogo-fusiones': _cat.fusiones_invalidas(_obs, _fus),
            'catalogo-presentaciones': _cat.presentaciones_desfasadas(_fests, _obs),
            'catalogo-procedencia': _cat.procedencia_faltante(_obs),
            'catalogo-esquema': _cat.fuera_de_esquema(_obs)}
except Exception as _e:
    _CAT = {'catalogo-autoprueba': [f'el guardián no pudo correr: {_e}']}


def _cat_rep(_chk, _bien):
    _p = _CAT.get(_chk)
    if _p is None:
        fail(_chk, 'el guardián no corrió (ver catalogo-autoprueba)')
    elif _p:
        fail(_chk, f'{len(_p)} problema(s): ' + ' · '.join(_p[:6]))
    else:
        ok(_chk, _bien)


check = 'catalogo-autoprueba'
_cat_rep(check, 'los invariantes del catálogo atrapan sus cebos')
check = 'xref-unico'
_cat_rep(check, 'cada tmdb/imdb/wikidata en una sola obra')
check = 'obra-sin-duracion'
_cat_rep(check, 'ninguna obra lleva duración suelta (va en la versión)')
check = 'decision-pisada'
_cat_rep(check, 'ninguna obra contradice una decisión vigente')
check = 'presentacion-con-obra'
_cat_rep(check, 'todo work_id de un festival apunta a una obra vigente')
check = 'candidato-sin-resolver'
_cat_rep(check, 'sin pares de obras pendientes de decisión')
check = 'catalogo-ids'
_cat_rep(check, 'toda obra con id válido y archivo con su nombre')
# 24 dic 2026 (auditoría por mutación): una fusión en ciclo o a un id que no
# existe, una obra huérfana, una presentación fantasma, una procedencia borrada
# o un campo fuera del esquema pasaban todo validate.py; solo los veía
# catalogo_construir.py --comprobar, que no corre en el CI.
check = 'catalogo-fusiones'
_cat_rep(check, 'toda fusión termina en una obra vigente, sin ciclos')
check = 'catalogo-presentaciones'
_cat_rep(check, 'cada obra lista justo los festivales que la enlazan; ninguna huérfana')
check = 'catalogo-procedencia'
_cat_rep(check, 'toda obra con su procedencia y toda procedencia con su obra')
check = 'catalogo-esquema'
_cat_rep(check, 'toda obra cumple catalogo/esquema.json')
# [dato-que-no-viaja] lo que un festival nuestro ya publicó de una obra y otro
# festival nuestro publica vacío (14 oct 2026: La paga, «Drama» en Cinemancia
# 2025 y sin género en FILCMAR y MUBI). Trinquete: falla si sube del techo
# medido POR FESTIVAL (catalogo/techo.json, 15 oct) y avisa si baja, para bajarlo.
check = 'dato-que-no-viaja'
_cat_rep(check, 'ningún campo de obra pierde más presentaciones que su techo')
try:
    _baja = _cat.techo_holgado(_fests)
    if _baja:
        warn(check, 'bajó el hueco — correr python3 pipeline/catalogo.py --medir: ' + ', '.join(_baja[:8]))
except Exception:
    pass

# ── [obra-unica] lo publicado de una obra es lo decidido, en todos los festivales ──
# 24 nov 2026 (revisión senior): pipeline/obra_unica.py. Con decisión, todos los
# festivales publican esa; sin decisión, coinciden o hay que decidir.
check = 'obra-unica'
try:
    import obra_unica as _ou
    _ciego = _ou.autoprueba()
    _div = _ou.divergencias(_fests, _decs)
    _sobra = _ou.excepciones_de_mas(_fests, _decs)
    if _ciego:
        fail(check, 'el guardián no ve cambios en: ' + ', '.join(_ciego))
    elif _div:
        fail(check, f'{len(_div)} divergencia(s) — python3 pipeline/obra_unica.py: ' + ' · '.join([_ou.texto(x) for x in _div[:4]] + _ou.que_hacer(_div)))
    elif _sobra:
        fail(check, 'excepción que ya no hace falta, bórrala de obra_unica.EXCEPCIONES: ' + ', '.join(_sobra))
    else:
        ok(check, 'lo publicado de cada obra es lo decidido en todos los festivales')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [ficha-obra] cada campo de la obra, por lista o por forma ──────────────────
# Juan, 24 nov 2026: «Qatar» se publicó como género. Dueño de la regla de cada
# campo: pipeline/ficha_obra.py (docs/OBRA.md). Trinquete por festival y regla;
# un festival nuevo parte de cero.
check = 'ficha-obra'
try:
    import ficha_obra as _fo
    _ciega = _fo.autoprueba()
    _exc = _fo.excedidos(_fests)
    if _ciega:
        fail(check, 'reglas ciegas: ' + ' · '.join(_ciega[:4]))
    elif _exc:
        fail(check, f'{len(_exc)} regla(s) sobre su deuda — python3 pipeline/ficha_obra.py <festival>: '
             + ' · '.join(f'{_f} {_r}: ' + ', '.join(_x[:3]) for _f, _r, _x in _exc[:5]))
    else:
        ok(check, 'ningún festival suma datos de obra fuera de regla')
        _hol = _fo.holgura(_fests)
        if _hol:
            warn(check, 'bajó la deuda — python3 pipeline/ficha_obra.py --congelar: ' + ', '.join(_hol[:6]))
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sinopsis-par] español e inglés (pipeline/sinopsis_par.py) ───────────────
# Juan, 24 nov 2026: había obras con sinopsis en inglés y sin español, y al revés.
check = 'sinopsis-par'
try:
    import sinopsis_par as _sp
    _ciega = _sp.autoprueba()
    _exc = _sp.excedidos(_fests)
    if _ciega:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega[:4]))
    elif _exc:
        fail(check, 'sinopsis en un solo idioma — traducirla con la skill sinopsis-corta: '
             + ' · '.join(f'{_f}: ' + ', '.join(_x[:4]) + (f' (+{len(_x) - 4})' if len(_x) > 4 else '') for _f, _x in _exc[:5]))
    else:
        ok(check, 'ninguna obra suma sinopsis en un solo idioma')
        _hol = _sp.holgura(_fests)
        if _hol:
            warn(check, 'bajó la deuda — python3 pipeline/sinopsis_par.py --congelar: ' + ', '.join(_hol[:6]))
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sello-obra] la sinopsis y la dirección son de ESA película (pipeline/sello_obra.py) ──
# Juan, 24 nov 2026: 31 obras publicaban datos de otra película, bien escritos.
check = 'sello-obra'
try:
    import sello_obra as _se
    import sello_fuente as _sfu
    _ciega, _fal, _gem = _se.autoprueba() + _sfu.autoprueba(), _se.faltan(_fests), _se.gemelas(_fests)
    if _ciega:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega[:4]))
    elif _fal or _gem:
        fail(check, f'{len(_fal)} obra(s) sin verificar y {len(_gem)} texto(s) en dos obras — otro agente las lee contra su fuente y sello_obra.py --sellar: '
             + ' · '.join(f'«{_t}» {_w}: {_q}' for _w, _t, _q in _fal[:5]) + ' ' + ' · '.join(sorted(_gem)[:3]))
    else:
        ok(check, f'{len(_se.sellos())} de {len(_se.publicadas(_fests))} obras selladas; el resto, en deuda y sin cambios')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [sello-funcion] la función, releída y con acceso citado (pipeline/sello_funcion.py) ──
# Juan, 24 nov 2026 (BOGOSHORTS). Sin red: frena un archivo inválido y avisa
# contradicciones y pendientes (un cambio urgente gratis→pago no se traba); la primera publicación la frena publicar-datos.py.
check = 'sello-funcion'
try:
    import glob as _gsf, json as _jsf, os as _osf
    import sello_funcion as _sf
    _ciega_sf, _mal_sf, _pend_sf = _sf.autoprueba(), [], []
    _con_sf = {_osf.path.basename(_p)[:-len(_s)] for _s in ('-sellos-funcion.json', '-acceso.json')
               for _p in _gsf.glob('festivals/staging/*' + _s)}
    _viv_sf = set(_festivalesVivos())
    for _fid in sorted(_con_sf | _viv_sf):
        _p = f'festivals/{_fid}.json'
        _d = _jsf.load(open(_p, encoding='utf-8')) if _osf.path.exists(_p) else None
        if _d is None and _fid not in _con_sf:
            continue
        try:
            _m, _q = _sf.revisar(_fid, _d, todas=False)
        except Exception as _e:     # dato ajeno a los sellos: lo frena su guardián
            _m, _q = [], [f'no se pudo revisar: {type(_e).__name__} {_e}']
        _mal_sf += [f'{_fid}: {_x}' for _x in _m]
        if _q and _fid in _viv_sf:
            _pend_sf.append(f'{_fid} {len(_q)} (' + _q[0][:90] + ')')
    if _ciega_sf:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega_sf))
    elif _mal_sf:
        fail(check, f'{len(_mal_sf)} sello(s) o acceso(s) inválidos: ' + ' · '.join(_mal_sf[:5]))
    elif _pend_sf:
        warn(check, 'funciones por sellar, acceso o inventario pendientes (sello_funcion.py informe <id>): ' + ', '.join(_pend_sf))
    else:
        ok(check, 'funciones selladas y acceso con fuente en los festivales vivos')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [obra-fuente] la obra es la fuente (pipeline/obra_fuente.py, paso 7) ────────
check = 'obra-fuente'
try:
    import obra_fuente as _of
    import catalogo as _cat_of
    _ciega, _dec = _of.autoprueba(), _cat_of.decisiones()
    _pf = [(_f, _x) for _f in sorted(_fests) if _of.enrolado(_f) for _x in _of.problemas(_f, _fests[_f], _dec)]
    _de_mas = sorted(_of.legado() - set(_fests))
    if _ciega:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega[:4]))
    elif _pf:
        fail(check, f'{len(_pf)} dato(s) de obra que no salen del almacén — obra_fuente.py <festival> --sembrar o --aplicar: '
             + ' · '.join(f'{_f} «{_x[0]}» {_x[1]}: {_x[2]}' for _f, _x in _pf[:5]))
    elif _of.legado() - _of.LEGADO_MAX:
        fail(check, 'al legado no entra ningún festival: ' + ', '.join(sorted(_of.legado() - _of.LEGADO_MAX)))
    elif _de_mas:
        fail(check, 'en el legado y sin publicar, quitar: ' + ', '.join(_de_mas[:5]))
    else:
        ok(check, f'{len(set(_fests) - _of.legado())} festival(es) se arman desde el almacén; {len(_of.legado())} en el legado')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [deuda-solo-baja] las listas de lo pendiente no crecen a mano (revisión senior, 25 nov 2026) ──
# Agregar una obra a `sin_comprobar` o a la deuda de sellos, o una diferencia a la de obra-al-dia,
# era la forma de colar un sello sin comprobar o un dato distinto. Se compara contra main.
check = 'deuda-solo-baja'
try:
    import subprocess as _spd, json as _jsd
    if _spd.run(['git', 'rev-parse', '-q', '--verify', 'origin/main'], capture_output=True).returncode:
        raise RuntimeError('no hay origin/main con qué comparar (en CI: traer main en el checkout)')

    def _de_main(_p):
        _r = _spd.run(['git', 'show', f'origin/main:{_p}'], capture_output=True, text=True)
        return _jsd.loads(_r.stdout) if _r.returncode == 0 and _r.stdout.strip() else None

    def _aqui(_p):
        with open(_p, encoding='utf-8') as _fh:
            return _jsd.load(_fh)
    _sub = []
    _a, _b = _de_main('pipeline/sello-obra-deuda.json') or {}, _aqui('pipeline/sello-obra-deuda.json')
    _sel_main = _de_main('catalogo/sellos.json') or {}
    if 'sin_comprobar' in _a:
        _sub += [f'sin_comprobar: {_w}' for _w in sorted(set(_b.get('sin_comprobar') or []) - set(_a['sin_comprobar']))]
    # una obra entra a la deuda solo si se le retiró el sello que tenía en main, con su motivo
    _ret = {_w for _w, _m in (_b.get('retirados') or {}).items() if str(_m).strip()}
    _sub += [f'obras sin sello: {_w} (sin retirar su sello de main con motivo)'
             for _w in sorted(set(_b.get('obras') or {}) - set(_a.get('obras') or {})) if not (_w in _ret and _w in _sel_main)]
    _sub += [f'obras sin sello: {_w} cambió de huella' for _w, _h in sorted((_b.get('obras') or {}).items())
             if _w in (_a.get('obras') or {}) and _a['obras'][_w] != _h and not (_w in _ret and _w in _sel_main)]
    _sub += [f'sin_original: {_w}' for _w in sorted(set(_b.get('sin_original') or []) - set(_a.get('sin_original') or []))]
    # un original de main no se edita: se corrige con sello_obra.py --corregir-original, que guarda el anterior
    _om, _oa = _de_main('catalogo/originales.json') or {}, _aqui('catalogo/originales.json')
    for _w, _o in sorted(_om.items()):
        _n = _oa.get(_w)
        _base = {k: _o.get(k) for k in ('texto', 'idioma', 'fuente')}
        if _n is None:
            _sub.append(f'original de {_w}: desapareció')
        elif {k: _n.get(k) for k in ('texto', 'idioma', 'fuente')} != _base:
            _ult = (_n.get('anteriores') or [{}])[-1]
            if {k: _ult.get(k) for k in ('texto', 'idioma', 'fuente')} != _base or not str(_ult.get('motivo') or '').strip():
                _sub.append(f'original de {_w}: editado a mano (se corrige con --corregir-original)')
    _c, _d = _de_main('pipeline/obra-al-dia-deuda.json'), _aqui('pipeline/obra-al-dia-deuda.json')
    if _c and _c.get('diferencias') is not None:
        _sub += [f'obra-al-dia: {_x[:80]}' for _x in sorted(set(_d.get('diferencias') or []) - set(_c['diferencias']))]
    if _sub:
        fail(check, f'{len(_sub)} entrada(s) nuevas o editadas en lo que solo baja: ' + ' · '.join(_sub[:5]))
    else:
        ok(check, 'las deudas de sellos y de obra-al-dia no crecieron y ningún original se editó a mano, frente a main')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [obra-al-dia] lo publicado de una obra es lo que dice la obra (pipeline/obra_al_dia.py) ──
# Revisión senior, 25 nov 2026: un país falso o el afiche de otra obra pasaban todo validate.py.
check = 'obra-al-dia'
try:
    import obra_al_dia as _oad
    _ciega = _oad.autoprueba()
    _mal = _oad.problemas(_fests) + _oad.titulo_y_duracion(_fests)
    if _ciega:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega[:4]))
    elif _mal:
        fail(check, f'{len(_mal)} festival(es) publican datos de obra distintos de su obra — decidir con obra_unica.py --decidir '
             'y aplicar, o arreglar el festival: ' + ' · '.join(_mal[:5]))
    else:
        ok(check, 'ningún festival publica de una obra más diferencias que las anotadas (solo bajan)')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [busqueda-completa] «sin fuente» solo después de buscar en TODOS los lugares (pipeline/buscar_sinopsis.py) ──
# Juan, 26 nov 2026: dos agentes declararon «sin fuente» tras 5 búsquedas. Dónde se busca lo decide
# el código; una obra en catalogo/sin-fuente.json necesita su registro completo y sin hallazgo.
check = 'busqueda-completa'
try:
    import buscar_sinopsis as _bs
    _ciega = _bs.autoprueba()
    _mal = _bs.problemas()
    if _ciega:
        fail(check, 'regla ciega: ' + ' · '.join(_ciega[:4]))
    elif _mal:
        fail(check, f'{len(_mal)} obra(s) declaradas sin fuente sin haber buscado en todo: ' + ' · '.join(_mal[:5]))
    else:
        ok(check, 'cada obra declarada sin fuente tiene su búsqueda completa en catalogo/busquedas/')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [caja-titulo] programas y secciones en Título (regla de Juan, 15 oct 2026) ──
# «Muestra de Cortos», «Colombia Viva»: las palabras son del festival y la caja
# de la app (pipeline/caja.py, el único dueño). Los títulos de obra no se miran.
# Se coló «Selección oficial de cortometrajes latinoamericanos» porque
# [caja-sostenida] solo veía mayúsculas sostenidas y solo en secciones.
check = 'caja-titulo'
try:
    import caja as _caja
    _ct = []
    for _p in sorted(_gc.glob('festivals/*.json')):
        _fid = _osc.path.basename(_p)[:-5]
        try:
            _d = _jc.load(open(_p, encoding='utf-8'))
        except Exception:
            continue
        _ct += [f'{_fid}: {_k} «{_a}» → «{_b}»' for _k, _a, _b in _caja.fuera_de_caja(_d, _fid)]
    # autoprueba: el cebo en minúscula se ve, el bueno no, y una obra no se toca
    _cebo = {'films': [{'title': 'Muestra de cortos', 'is_cortos': True, 'section': '🎬 Colombia viva',
                        'film_list': [{'title': 'Otra'}]},
                       {'title': 'Esperando abril + La otra', 'is_cortos': True,
                        'film_list': [{'title': 'Esperando abril'}, {'title': 'La otra'}]}]}
    _sano = {'films': [{'title': 'Muestra de Cortos', 'is_cortos': True, 'section': '🎬 Colombia Viva',
                        'film_list': [{'title': 'Otra'}]}]}
    if len(_caja.fuera_de_caja(_cebo, 'zzz')) != 2 or _caja.fuera_de_caja(_sano, 'zzz'):
        fail(check, 'el guardián no distingue el cebo (pipeline/caja.py)')
    elif _ct:
        fail(check, f'{len(_ct)} nombre(s) fuera de Título — python3 pipeline/caja-titulo.py --escribir: ' + ' · '.join(_ct[:5]))
    else:
        ok(check, 'programas y secciones en Título (obras intactas)')
except Exception as _e:
    fail(check, f'no pudo correr: {_e}')

# ── [funcion-tests] y [funcion-autoprueba] el modelo de la función (docs/FUNCION.md) ──
# Las reglas de cada casilla viven en pipeline/funcion.py (único dueño). Sus tests
# se escribieron antes que el código y se probaron por mutación (11 de 11
# atrapadas, 15 oct 2026). La autoprueba repite lo esencial en memoria.
check = 'funcion-tests'
try:
    # Arrancaron al principio (ver _PRUEBAS_PIPELINE): acá solo se recogen.
    _codigo = _PRUEBAS_PIPELINE.wait(timeout=300)
    _PRUEBAS_SALIDA.seek(0)
    _texto = _PRUEBAS_SALIDA.read().decode('utf-8', 'replace')
    if _codigo:
        fail(check, 'tests del modelo de la función en rojo: ' + (_texto.strip().splitlines() or ['?'])[-1])
    else:
        ok(check, 'tests del modelo de la función en verde')
except Exception as _e:
    _PRUEBAS_PIPELINE.kill()
    fail(check, f'no pudo correr: {_e}')
check = 'funcion-autoprueba'
try:
    import funcion as _fn
    _cf = _fn.autoprueba()
    if _cf:
        fail(check, 'reglas ciegas: ' + ', '.join(_cf))
    else:
        ok(check, 'cada regla de la función atrapa su cebo')
except Exception as _e:
    fail(check, f'no pudo correr: {_e}')

# ── la deuda del modelo de la función (docs/FUNCION.md §6, C9) — solo puede bajar ──
_D9 = {}
try:
    import funcion as _fn9
    _d9 = _jc.load(open(_fn9.DEUDA, encoding='utf-8'))
    _D9['nuevas'], _D9['saldadas'] = _fn9.comparar_deuda(_fn9.excepciones_en_scripts(), _d9['excepciones'])
    _D9['n_tablas'] = len(_d9['excepciones'])
    _D9['sobre'], _D9['bajo'] = [], []
    for _p in sorted(_gc.glob('festivals/*.json')):
        _fid = _osc.path.basename(_p)[:-5]
        try:
            _n = len(_fn9.sin_entrada(_jc.load(open(_p, encoding='utf-8'))))
        except Exception:
            continue
        _tope = 0 if _osc.path.exists(f'festivals/staging/{_fid}-afirmaciones.json') else _d9['sin_entrada'].get(_fid, 0)
        (_D9['sobre'] if _n > _tope else _D9['bajo'] if _n < _tope else []).append(f'{_fid} {_n}/{_tope}')
    _D9['n_entrada'] = sum(_d9['sin_entrada'].values())
    # festival mixed: la falta de is_free YA NO es la señal de «paga» — tiene que
    # decirlo (funcion.paga_supuesta, misma regla que ensamblar; 16 oct 2026)
    _D9['mixta'] = []
    for _p in sorted(_gc.glob('festivals/*.json')):
        _fid = _osc.path.basename(_p)[:-5]
        try:
            _fs = _jc.load(open(_p, encoding='utf-8')).get('films') or []
        except Exception:
            continue
        if not any(_x.get('is_free') is None and not _x.get('by_invitation') for _x in _fs):
            continue
        _m9 = _fn9.ticketing_model_de(_fid.replace('-', ''))
        _k9 = sum(_fn9.paga_supuesta(_x, _m9) for _x in _fs)
        if _k9:
            _D9['mixta'].append(f'{_fid} ({_k9})')
    _D9['afs'] = []
    for _p in sorted(_gc.glob('festivals/staging/*-afirmaciones.json')):
        _fid = _osc.path.basename(_p)[:-len('-afirmaciones.json')]
        try:
            _fn9.cargar(_fid)
        except Exception as _e:
            _D9['afs'].append(f'{_fid}: {_e}')
    _D9['conflictos'] = _fn9.conflictos_abiertos()
except Exception as _e:
    _D9['error'] = str(_e)

check = 'camino-datos'
# .github/camino-datos.txt decide qué PR se saltea la regresión de la interfaz
# (17 oct 2026). Si alguien suma ahí una ruta de CÓDIGO de la app, un cambio de
# código pasaría sin sus tests: esta lista lo prohíbe.
try:
    _cd = [l.strip() for l in open('.github/camino-datos.txt', encoding='utf-8')
           if l.strip() and not l.lstrip().startswith('#')]
    _prohibido = ('src', 'index.html', 'sw.js', 'tests/', 'playwright', '.github', 'scripts', 'i18n', 'manifest', 'fonts')
    _malas = [p for p in _cd if any(p == x or p.startswith(x) or x.startswith(p) for x in _prohibido)
              and not p.startswith('tests/pipeline/')]
    if _malas:
        fail(check, 'el camino de datos incluye código de la app (se saltearía sus tests): ' + ', '.join(_malas))
    else:
        ok(check, f'camino de datos: {len(_cd)} rutas, ninguna de código de la app')
except FileNotFoundError:
    fail(check, 'falta .github/camino-datos.txt (lo lee el workflow de Playwright)')

check = 'fuentes-vivas-declaradas'
# Un festival VIGENTE con pipeline debería declarar sus fuentes vivas en el plan
# (pipeline/fuentes_vivas.py, 20 oct 2026): sin la declaración, nada frena que se
# arme contra la página de hace dos semanas. Aviso, no freno, mientras se declaran.
try:
    import subprocess as _spv, datetime as _dtv, glob as _glv
    _hoy = _dtv.date.today(); _sin = []
    for _pp in sorted(_glv.glob('pipeline/*.plan.json')):
        _fid = os.path.basename(_pp)[:-len('.plan.json')]
        _pl = json.load(open(_pp, encoding='utf-8'))
        # Declarada = la lista con fuentes, o la lista VACÍA con su porqué en
        # `_nota_fuentes_vivas` (Guatapé: su programación sale de láminas de IG,
        # sin web viva). Vacía y sin nota no cuenta: callaría el aviso sin decir nada.
        if _fid.startswith('festival') or _pl.get('fuentes_vivas') or (
                'fuentes_vivas' in _pl and str(_pl.get('_nota_fuentes_vivas') or '').strip()):
            continue
        _r = _spv.run(['node', 'scripts/ficha-de.mjs', re.sub(r'-(\d+)$', r'\1', _fid)], capture_output=True, text=True, timeout=30)
        if _r.returncode: continue
        _fi = json.loads(_r.stdout)
        try:
            _ini = _dtv.date.fromisoformat(_fi['festivalStartStr'][:10]) - _dtv.timedelta(days=2)
            _fin = _dtv.date.fromisoformat(_fi['festivalEndStr'][:10])
        except (KeyError, ValueError):
            continue
        if _ini <= _hoy <= _fin:
            _sin.append(_fid)
    if _sin:
        warn(check, f'{len(_sin)} festival(es) VIGENTE(s) sin fuentes_vivas en su plan: {", ".join(_sin)} — '
                    'declarar las fuentes que cambian (pipeline/PROTOCOLO.md Paso 0)')
    else:
        ok(check, 'todo festival vigente con pipeline declara sus fuentes vivas')
except Exception as _e:
    warn(check, f'no se pudo verificar fuentes-vivas-declaradas: {_e}')

check = 'git-config-sano'
# La config de git es UNA para todas las copias de trabajo (.git/config del repo
# principal). Dos veces el 19 oct 2026 un `git init` de un test, con GIT_DIR /
# GIT_WORK_TREE heredados dentro de un hook, la dejó rota: `core.bare = true`
# (la carpeta principal dejó de ser un checkout) y `core.worktree` apuntando a
# una copia ya borrada. El síntoma salía horas después y en OTRA sesión. Esto lo
# ve en el push que lo causa y dice cómo arreglarlo.
try:
    import subprocess as _spg
    # Dónde está la config SIN preguntarle a git: justo cuando está rota, git no
    # puede contestarlo (con core.worktree a una carpeta borrada, `git rev-parse`
    # sale con «fatal»), y un guardián que lee el archivo equivocado da «sano».
    # (Primera versión de este check: no frenaba ninguno de los dos casos.)
    _g = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.git')
    if os.path.isfile(_g):        # copia de trabajo: «gitdir: …/.git/worktrees/<x>»
        _wd = open(_g, encoding='utf-8').read().split('gitdir:', 1)[1].strip()
        _c = os.path.join(_wd, 'commondir')
        _cd = os.path.normpath(os.path.join(_wd, open(_c).read().strip())) if os.path.exists(_c) else _wd
    else:
        _cd = _g
    if not os.path.isfile(os.path.join(_cd, 'config')):
        raise RuntimeError(f'no encontré la config de git en {_cd}')
    _malo = []
    for _k, _mal, _arreglo in [('core.bare', lambda v: v == 'true', 'git config --file {c} core.bare false'),
                               ('core.worktree', lambda v: bool(v), 'git config --file {c} --unset core.worktree')]:
        _v = _spg.run(['git', 'config', '--file', os.path.join(_cd, 'config'), '--get', _k],
                      capture_output=True, text=True, timeout=30, cwd='/').stdout.strip()
        if _mal(_v):
            _malo.append(f'{_k} = {_v} → {_arreglo.format(c=os.path.join(_cd, "config"))}')
    if _malo:
        fail(check, 'la config COMPARTIDA de git está rota (afecta a todas las copias de trabajo): ' + ' · '.join(_malo))
    else:
        ok(check, 'la config compartida de git está sana (ni bare ni core.worktree)')
except Exception as _e:
    fail(check, f'no se pudo verificar git-config-sano (falla cerrado): {_e}')

check = 'asset-write-once'
# Un afiche PUBLICADO nunca cambia de contenido con el mismo nombre (19 oct 2026,
# hallazgo de Onboarding). El SW guarda /assets/ caché-primero en un caché que
# sobrevive a todos los deploys: quien ya vio el viejo se queda con él PARA
# SIEMPRE, sin arreglo desde el servidor. [keyart-write-once] lo vigilaba solo para
# los afiches de portada; los de obras y actividades no los frenaba nadie (Guatapé:
# se evitó a mano con -v2). Afiche nuevo = archivo nuevo. Compara contra main,
# incluido lo que todavía no se commiteó.
try:
    import subprocess as _spw
    _rw = _spw.run(['git', 'diff', '--name-only', '--diff-filter=M', 'origin/main', '--', 'assets/'],
                   capture_output=True, text=True, timeout=60)
    if _rw.returncode:
        warn(check, f'no se pudo comparar contra origin/main: {(_rw.stderr or "").strip()[:100]}')
    else:
        _pis = [f for f in _rw.stdout.split() if re.search(r'\.(jpe?g|png|webp|gif|svg|avif)$', f, re.I)]
        if _pis:
            fail(check, f'{len(_pis)} afiche(s) publicado(s) cambiaron de contenido con el MISMO nombre — '
                        'quien ya los vio se queda con el viejo para siempre (caché del SW). Usá un nombre '
                        'nuevo (p. ej. -v2) y apuntá el JSON ahí: ' + ', '.join(_pis[:6]))
        else:
            ok(check, 'ningún afiche publicado se pisó con el mismo nombre')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'asset-peso'
# Una imagen NUEVA no entra con más de 400 KB (22 dic 2026). Los assets son 436 de
# los 509 MB del repo y Pages recomienda no pasar de 1 GB; un afiche de 780×1170
# pesa 170 KB de mediana, y «Sin la luz» se publicó con 2,4 MB que baja cada
# teléfono. Solo las nuevas: una ya publicada no se puede pisar (asset-write-once).
try:
    import subprocess as _spp
    _nv = _spp.run(['git', 'diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', 'origin/main...HEAD', '--', 'assets/'],
                   capture_output=True, text=True, timeout=60)
    _st = _spp.run(['git', 'ls-files', '-z', '--others', '--exclude-standard', '--', 'assets/'],
                   capture_output=True, text=True, timeout=60)
    _ix = _spp.run(['git', 'diff', '--cached', '--name-only', '-z', '--no-renames', '--diff-filter=A', '--', 'assets/'],
                   capture_output=True, text=True, timeout=60)
    if _nv.returncode or _st.returncode or _ix.returncode:
        warn(check, f'no se pudo comparar contra origin/main: {(_nv.stderr or _st.stderr or _ix.stderr or "").strip()[:100]}')
    else:
        _pes = sorted({f for f in (_nv.stdout + _st.stdout + _ix.stdout).split('\0')
                       if re.search(r'\.(jpe?g|png|webp|gif|avif)$', f, re.I)
                       and os.path.isfile(f) and os.path.getsize(f) > 400_000})
        if _pes:
            fail(check, f'{len(_pes)} imagen(es) nueva(s) de más de 400 KB — achicala antes de publicarla: '
                        'sips -Z 1170 -s format jpeg -s formatOptions 80 <archivo> --out <archivo .jpg> · '
                        + ', '.join(f'{f} ({os.path.getsize(f) // 1000} KB)' for f in _pes[:6]))
        else:
            ok(check, 'ninguna imagen nueva pasa de 400 KB')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'renombre-no-se-borra'
# Un renombre de <fid>-titulos-anteriores.json es lo que deja a la app mover lo
# que el usuario guardó bajo el título viejo. Si una edición lo saca, quien
# guardó la obra antes y no abrió la app desde entonces la pierde, sin síntoma
# (#1146, 17 oct 2026: reescribí el de MUBI y se perdía «Voilà Varda»).
# Se compara contra main: todo renombre que estaba sigue estando.
try:
    import subprocess as _sp9
    _perdidos = []
    for _p in sorted(_gc.glob('festivals/staging/*-titulos-anteriores.json')):
        _r = _sp9.run(['git', 'show', f'origin/main:{_p}'], capture_output=True, text=True)
        if _r.returncode:
            continue
        _antes = {(x['antes'], x['ahora']) for x in _jc.loads(_r.stdout).get('renombres') or []}
        _ahora = {(x['antes'], x['ahora']) for x in _jc.load(open(_p, encoding='utf-8')).get('renombres') or []}
        _perdidos += [f'{_osc.path.basename(_p)}: «{a}» → «{b}»' for a, b in sorted(_antes - _ahora)]
    if _perdidos:
        fail(check, 'renombre(s) que estaban en main y ya no: ' + ' · '.join(_perdidos[:6]))
    else:
        ok(check, 'ningún renombre salió de los -titulos-anteriores.json')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'preonboarding-completo'
# Un festival que TODAVÍA NO SALIÓ y ya tiene catálogo: cada obra con afiche o su
# porqué (18 oct 2026: FICICA llegó a dos días de abrir con el catálogo sin
# afiches, y el arreglo salió en cascada). pipeline/preonboarding.py; la deuda
# (pipeline/preonboarding-deuda.json) solo baja y un festival nuevo tiene cero.
try:
    import os as _ospo, sys as _syspo, json as _jpo
    _syspo.path.insert(0, _ospo.path.join(_ospo.path.dirname(_ospo.path.abspath(__file__)), 'pipeline'))
    import preonboarding as _po
    _sobre_po, _ = _po.comparar(_po.medir(), _jpo.load(open(_po.DEUDA, encoding='utf-8'))['deuda'])
    if _sobre_po:
        _m_po = _po.medir()
        fail(check, 'pre-onboarding incompleto (obras sin afiche ni porqué): ' + ' · '.join(
            f'{f}: {n} (p. ej. {", ".join(_m_po[f][:3])})' for f, n in _sobre_po.items())
            + ' — enriquecer con afiches o declarar `sin_afiche` en <fid>-correcciones.json')
    else:
        ok(check, 'todo catálogo de festival por salir tiene sus afiches o su porqué')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'cruce-sin-decidir'
# Un festival por salir no pasa con cruces dudosos sin decidir (5 nov 2026:
# «Comadres» era «Co Madres» y salió como obra nueva). lib.posibles_cruces.
try:
    _pos_po = _po.medir_posibles()
    if _pos_po:
        fail(check, '¿misma obra? ' + ' · '.join(
            f'{f}: «{x[0]}» / «{x[2]}» ({x[1]}, {x[3]})' for f, v in _pos_po.items() for x in v[:5])
            + ' — decidir con `misma_obra` o `no_heredar` en <fid>-correcciones.json')
    else:
        ok(check, 'ningún festival por salir tiene cruces dudosos sin decidir')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

# EL REGISTRO DE ALTAS (15 nov 2026, BOGOSHORTS): «¿tiene ficha? ¿tiene afiche
# original? ¿se da de alta?» se decide con evidencia en <fid>-altas.json, escrita
# por pipeline/altas.py — no por el criterio libre de quien la haga. Deuda
# congelada en pipeline/altas-deuda.json (solo baja).
try:
    import os as _osal, sys as _sysal
    _sysal.path.insert(0, _osal.path.join(_osal.path.dirname(_osal.path.abspath(__file__)), 'pipeline'))
    import altas as _al
    _AL = _al.verificar()
except Exception as _e:
    _AL = {'_error': str(_e)}
for check, _ok_al, _rem_al in (
        ('alta-sin-evidencia', 'toda obra sin ficha de un festival por salir tiene su evidencia completa en el registro',
         'python3 pipeline/altas.py <fid> --sondar y --pendientes'),
        ('ficha-sin-registro', 'toda ficha nueva de `fichas` tiene su entrada ficha_existente/alta_hecha en el registro',
         'las fichas las escribe pipeline/altas.py (--sondar / --registrar-alta), no la mano'),
        ('titulo-nfc', 'todo título de crudo/catálogo de staging está en NFC',
         'normalizar con unicodedata.normalize("NFC", …) en el script que lo escribe')):
    if '_error' in _AL:
        fail(check, f'no pudo medirse: {_AL["_error"]}')
    elif _AL[check]:
        fail(check, ' · '.join(_AL[check][:6]) + f' — {_rem_al}')
    else:
        ok(check, _ok_al)

check = 'id-funcion-estable'
# El id estable de la función (docs/FUNCION.md §11): contra main, ningún id
# publicado desaparece sin registro ni cambia de función; ninguno se repite.
try:
    import subprocess as _spid, json as _jid, glob as _gid, os as _osid
    _mal_id = []
    for _p in sorted(_gid.glob('festivals/*.json')):
        _r = _spid.run(['git', 'show', f'origin/main:{_p}'], capture_output=True, text=True)
        if _r.returncode:
            continue
        _fid = _osid.path.basename(_p)[:-5]
        _rp = f'festivals/staging/{_fid}-funciones-ids.json'
        _reg = _jid.load(open(_rp, encoding='utf-8')) if _osid.path.exists(_rp) else {}
        _mal_id += [f'{_fid}: {x}' for x in _fn9.ids_estables(_jid.loads(_r.stdout), _jid.load(open(_p, encoding='utf-8')), _reg)]
    if _mal_id:
        fail(check, ' · '.join(_mal_id[:6]))
    else:
        ok(check, 'ningún id de función desapareció, cambió de función ni se repite')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'excepcion-en-crudo'
if 'error' in _D9:
    fail(check, f'la deuda del modelo no pudo medirse: {_D9["error"]}')
elif _D9['nuevas']:
    fail(check, 'tabla(s) de excepciones NUEVA(S) en un script de festival — una corrección de función es '
                'una afirmación (docs/FUNCION.md): ' + ', '.join(f'{a}:{b}' for a, b in _D9['nuevas']))
else:
    ok(check, f'ninguna tabla nueva con nombre de corrección en un script de festival ({_D9["n_tablas"]} de deuda; el detector mira nombres, no mutaciones)')
    if _D9['saldadas']:
        warn(check, f'bajó la deuda ({len(_D9["saldadas"])} saldada/s) — python3 pipeline/funcion.py --bajar-deuda')

check = 'entrada-explicita'
if 'error' in _D9:
    fail(check, f'no pudo medirse: {_D9["error"]}')
elif _D9['sobre']:
    fail(check, 'funciones que no dicen cómo se entra, por encima de su deuda (en el modelo: 0): ' + ', '.join(_D9['sobre']))
else:
    ok(check, f'ninguna función nueva sin entrada ({_D9["n_entrada"]} de deuda)')
    if _D9['bajo']:
        warn(check, 'bajó la deuda en ' + ', '.join(_D9['bajo']) + ' — python3 pipeline/funcion.py --bajar-deuda')

check = 'entrada-mixta'
if 'error' in _D9:
    fail(check, f'no pudo medirse: {_D9["error"]}')
elif _D9['mixta']:
    fail(check, 'festival mixed con funciones que no dicen si se pagan (la falta del dato no puede ser la señal de «paga») — '
                're-armar o python3 pipeline/entrada-paga-supuesta.py <fid>: ' + ', '.join(_D9['mixta']))
else:
    ok(check, 'en todo festival mixed, cada función dice si se paga')

check = 'propuestas-validas'
try:
    import os as _ospr9, sys as _syspr9
    _syspr9.path.insert(0, _ospr9.path.join(_ospr9.path.dirname(_ospr9.path.abspath(__file__)), 'pipeline'))
    import propuestas as _pr9
    _PR9 = _pr9.verificar()
    if _PR9:
        fail(check, 'la cola de propuestas no cuadra: ' + ' · '.join(_PR9[:8]))
    else:
        _np9 = sum(len(v) for v in _pr9.pendientes().values())
        ok(check, f'cola de propuestas sana ({_np9} pendiente/s)')
except Exception as _e:
    fail(check, f'no pudo medirse: {_e}')

check = 'afirmaciones-validas'
if 'error' in _D9:
    fail(check, f'no pudo medirse: {_D9["error"]}')
elif _D9['afs']:
    fail(check, ' · '.join(_D9['afs']))
else:
    ok(check, 'toda afirmación con fuente, formato y rango')

check = 'conflicto-abierto'
if 'error' in _D9:
    fail(check, f'no pudo medirse: {_D9["error"]}')
elif _D9['conflictos']:
    fail(check, 'conflictos sin decisión: ' + ', '.join(_D9['conflictos']))
else:
    ok(check, 'sin conflictos abiertos')

# ── [css-huerfana] toda clase del <style> la emite alguien ───────────────────────
# Medido el 5 sep 2026: 825 clases en index.html, 45 que nada emitía — 14 nunca
# en toda la historia, 27 cuya emisión se quitó (17 en agosto), 3 solo en
# comentarios, 1 subcadena. Tres métodos (estática con comentarios fuera, sonda
# de DOM en 18 festivales × pantallas, historia de git) y coincidieron.
#
# Lo que la estática NO ve, y va escrito para no acusar a clases vivas:
#   · composición dinámica: `ed-img-${pos}`, `sev-${nivel}` — la clase entera no
#     existe en el código, su PREFIJO sí. Se acepta si algún prefijo (cortado en
#     un guion) aparece en src/ seguido de `${` o `'+` o `"+`.
#   · clases por estado que solo aparecen en pantalla bajo condición (mp-now,
#     av-full, sync-live…): ésas SÍ están en src/ como literal — no hay problema.
# Y lo que la purga de CSS enseñó a golpes (css-purge-regex-desastre): las
# reglas se quitan POR LÍNEA, y este guardián solo acusa — nunca borra.
check = 'css-huerfana'
try:
    import re as _r, glob as _g
    _html = open('index.html', encoding='utf-8').read()
    _sin_com = _r.sub(r'/\*.*?\*/', lambda m: _r.sub(r'[^\n]', ' ', m.group(0)), _html, flags=_r.S)
    _css = '\n'.join(_r.findall(r'<style[^>]*>(.*?)</style>', _sin_com, _r.S))
    _defs = set(_r.findall(r'\.([a-zA-Z][\w-]+)(?=[\s{,:.\[>#+~)])', _css))
    _src = '\n'.join(open(_f, encoding='utf-8').read() for _f in _g.glob('src/**/*.js', recursive=True))
    # los comentarios de JS NO emiten clases: `// filter-row visibility…` daba por
    # viva una clase que ningún código escribe (cazado al calibrar, 5 sep 2026).
    _src = _r.sub(r'/\*.*?\*/', ' ', _src, flags=_r.S)
    _src = _r.sub(r'(?m)^\s*//.*$', ' ', _src)
    _body = _html[_html.find('<body'):]
    # Solo cuenta lo que EMITE una clase: los valores de class="…" del HTML y las
    # cadenas de JS. Un id homónimo (`id="rating-stars-wrap"`) no salva a la
    # clase — cazado al calibrar: la mitad `.rating-stars-wrap,` del selector
    # estaba muerta y el id la tapaba.
    _tokens = set(_r.findall(r'[a-zA-Z][\w-]+', _src))          # JS sin comentarios: todo token
    for _v in _r.findall(r'class=["\']([^"\']*)', _body): _tokens |= set(_v.split())   # HTML: solo class="…"
    # y los <script> inline de index.html (el store gate vive ahí y arma clases
    # como `' sg-kick-caps'`): código de la app, mismo trato que src/ — sin comentarios.
    _inl = '\n'.join(_r.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', _html, _r.S))
    _inl = _r.sub(r'/\*.*?\*/', ' ', _inl, flags=_r.S); _inl = _r.sub(r'(?m)^\s*//.*$', ' ', _inl)
    _tokens |= set(_r.findall(r'[a-zA-Z][\w-]+', _inl))
    def _dinamica(_c):
        _p = _c.split('-')
        for _i in range(1, len(_p)):
            _pref = '-'.join(_p[:_i]) + '-'
            if _r.search(r'[`\'"]' + _r.escape(_pref) + r'(\$\{|[\'"]\s*\+)', _src): return True
        return False
    # El panel del voto se pinta con ESTE <style>: estas dos ya no las emite la app
    # (Hoy/Mañana salió de Programa, 1 ene 2027) y siguen vivas allá. Nombradas una
    # por una, y solo mientras el voto las emita de verdad.
    _voto = '\n'.join(open(_f, encoding='utf-8').read() for _f in _g.glob('.specify/features/voto-publico/prototipo/web/**/*.js', recursive=True))
    _tokens |= {_c for _c in ('pmode-tab', 'pmode-spacer') if _r.search(r'[\'"` ]' + _c + r'\b', _voto)}
    _huer = sorted(_c for _c in _defs if _c not in _tokens and not _dinamica(_c))
    if _huer:
        fail(check, f'{len(_huer)} clase(s) en <style> que nada emite — o se emite o se quita su regla POR LÍNEA: ' + ', '.join(_huer[:10]) + (' …' if len(_huer) > 10 else ''))
    else:
        ok(check, f'{len(_defs)} clases en <style> y todas las emite alguien')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [i18n-huerfana] toda clave del diccionario la pide alguien ──────────────────
# Medido el 5 sep 2026: 442 claves ES, 81 que nada pedía — ni t('literal'), ni
# data-i18n*, ni los mapas que producen claves por dato, ni las concatenaciones
# base+'_1'/'_s', ni los ternarios t(c?'a':'b'). Se verificó con tres métodos
# (estática, resolución de canales dinámicos, sonda de DOM en 18 festivales × ES
# y EN) y coincidieron. Una clave muerta pesa ×3 idiomas y engaña al próximo que
# la vea: cree que hay una pantalla que la dice.
#
# LOS CANALES DINÁMICOS VAN ESCRITOS AQUÍ, porque un guardián que no los conoce
# acusa a claves vivas. Si aparece un canal nuevo, se agrega acá con su porqué —
# no se apaga el guardián.
check = 'i18n-huerfana'
try:
    import re as _r, glob as _g
    # El diccionario NO es corpus de uso: sus propias líneas «asignan» literales
    # ("clave": "texto con n = …") y el canal de identificadores cosechaba claves
    # de ahí — cazado al recalibrar sobre la copia purgada (5 sep 2026).
    _src = '\n'.join(open(_f, encoding='utf-8').read() for _f in _g.glob('src/**/*.js', recursive=True) if not _f.endswith('i18n/i18n.js'))
    _html = open('index.html', encoding='utf-8').read()
    _corp = _src + '\n' + _html
    _i18n = open('src/i18n/i18n.js', encoding='utf-8').read()
    # El bloque ES va de su cabecera a la cabecera de EN — por cabecera, no por
    # la primera "en" del texto: ésa vive dentro de un valor y se mueve con
    # cualquier borrado (cazado al recalibrar sobre la copia purgada).
    _hdr = [m.start() for m in _r.finditer(r'^\s*"?(?:es|en|pt)"?\s*:\s*\{\s*$', _i18n, _r.M)]
    _es = _i18n[_hdr[0]:_hdr[1]] if len(_hdr) >= 2 else _i18n
    _claves = set(_r.findall(r'^\s*"([a-z][a-z0-9_]+)"\s*:', _es, _r.M))
    _usadas = set(_r.findall(r"""\bt\(\s*['"]([a-z][a-z0-9_]+)['"]""", _corp))              # t('literal')
    _usadas |= set(_r.findall(r'data-i18n(?:-[a-z]+)?="([a-z][a-z0-9_]+)"', _corp))           # data-i18n / -ph / -aria / -title
    _usadas |= set(_r.findall(r"""data-i18n(?:-[a-z]+)?=\\?['"]?\$?\{?['"]?([a-z][a-z0-9_]+)""", _src))
    for _a, _b in _r.findall(r"\bt\(\s*[^)]*\?\s*['\"]([a-z][a-z0-9_]+)['\"]\s*:\s*['\"]([a-z][a-z0-9_]+)['\"]", _corp):
        _usadas |= {_a, _b}                                                                    # t(c ? 'a' : 'b')
    # identificador que se ASIGNA con literales y después se pasa a t(): el patrón
    # `const _k = cond ? 'a' : 'b'; … t(_k + '_1')` (sheets-controller) y
    # `const _yaPaso = x ? 'ya_paso' : 'empty_sin_funciones'; t(_yaPaso)` (agenda).
    # Se resuelve por nombre: cada t(IDENT…) busca las asignaciones de IDENT.
    for _id in set(_r.findall(r"\bt\(\s*(_[\w$]+|[A-Za-z][\w$]+)\s*[,)+]", _src)):   # `_k` vale; `t(n)` a secas no es un canal
        for _asg in _r.finditer(r"\b" + _r.escape(_id) + r"\s*=\s*([^;\n]{0,200})", _src):
            _usadas |= set(_r.findall(r"['\"]([a-z][a-z0-9_]+)['\"]", _asg.group(1)))
    # Canal de fondo, y el que de verdad decide: cualquier literal con forma de
    # clave en código SIN comentarios es un uso. Cubre lo que los canales de
    # arriba nombran y lo que no: un ternario anidado dentro de otro
    # (`_ev?'pre_actividad_planear':'pre_obra_planear'`) se le escapaba a todos.
    # Calibrado el 5 sep 2026: las 94 claves muertas tienen CERO menciones; toda
    # clave viva tiene al menos una. Los comentarios van fuera porque «// ver
    # misc_x» no es un uso.
    _code = _r.sub(r'/\*.*?\*/', ' ', _corp, flags=_r.S); _code = _r.sub(r'(?m)^\s*//.*$', ' ', _code)
    _usadas |= set(_r.findall(r"['\"`]([a-z][a-z0-9_]+)['\"`]", _code)) & _claves
    # mapas dato→clave (_EN_TO_I18N y parientes): sus VALORES son claves
    for _m in _r.finditer(r"(_EN_TO_I18N|_kindMap\w*|_\w*I18N\w*|\w*_KEYS?|_keys)\s*=\s*(\{[^;]*?\})", _src, _r.S):
        _usadas |= set(_r.findall(r":\s*['\"]([a-z][a-z0-9_]+)['\"]", _m.group(2)))
    # sufijos por concatenación: t(base + '_1') / t(base + '_s') → la base y sus variantes valen
    _sufijos = set(_r.findall(r"\bt\([^)]*\+\s*['\"](_[a-z0-9_]+)['\"]", _src))
    _prefijos = set(_r.findall(r"\bt\(\s*['\"]([a-z][a-z0-9_]*)['\"]\s*\+", _src)) | set(_r.findall(r"\bt\(\s*`([a-z][a-z0-9_]*)\$\{", _src))
    _prefijos |= set(_r.findall(r"(?:const|let)\s+\w+\s*=\s*['\"]([a-z][a-z0-9_]*_)['\"]", _src))
    def _viva(_k):
        if _k in _usadas: return True
        if any(_k.startswith(_p) for _p in _prefijos): return True
        if any(_k.endswith(_s) and (_k[:-len(_s)] in _usadas or any(_k[:-len(_s)] + _o in _usadas for _o in _sufijos)) for _s in _sufijos): return True
        return False
    _huer = sorted(_k for _k in _claves if not _viva(_k))
    if _huer:
        fail(check, f'{len(_huer)} clave(s) del diccionario que nada pide — o se usa o se borra en los TRES idiomas: ' + ', '.join(_huer[:8]) + (' …' if len(_huer) > 8 else ''))
    else:
        ok(check, f'{len(_claves)} claves ES y todas las pide alguien')
except Exception as _e:
    fail(check, f'el guardián no pudo correr: {_e}')

# ── [predicado-compartido-tests] lo que el certificado NO puede certificar ─────
# El auditor de recorrido (tests/recorrido-festival.spec.js) certifica el plan con
# verifyPlan, «el mismo certificador del oráculo y del chokepoint». Esa frase es
# cierta y por eso mismo es una TRAMPA: verifyPlan, computeScenarios (que arma el
# plan) y trueMax (que dice cuál era el máximo) comparten screensConflict. Cegar
# ese predicado deja a los tres de acuerdo en una realidad falsa y el auditor
# sigue VERDE — medido el 10 sep 2026: con screensConflict devolviendo false,
# TIFF pasó de 3 a 5 obras en el plan y el recorrido no dijo nada.
#
# Darle al auditor un criterio propio exigiría duplicar la doctrina del buffer y
# del viaje, o sea romper el dueño único para tapar un hueco que causa tenerlo:
# el remedio sería peor (se probó, y un detector de solape crudo no alcanza —
# lo que el predicado frena no son choques de reloj sino traslados imposibles).
#
# Lo que SÍ sostiene la red es que el predicado tenga tests PROPIOS, por sus
# casos y no a través de sus consumidores: con la misma mutación, 21 unit tests
# se ponen rojos. Este guardián existe para que esa cobertura no desaparezca en
# silencio y deje al auditor sosteniendo un certificado que no puede sostener.
# Mismo patrón que [validate-film-tests].
check = 'predicado-compartido-tests'
try:
    import glob as _glob
    _MIN = 5
    _sched = open('src/domain/schedule.js', encoding='utf-8').read() if os.path.exists('src/domain/schedule.js') else ''
    if 'export function screensConflict' not in _sched:
        ok(check, 'screensConflict no exportada — sin requisito de tests')
    else:
        # Su ARCHIVO PROPIO, no cualquiera que lo mencione: contar los tests de
        # todo archivo que nombre el predicado daba 99 (computeScenarios y demás
        # consumidores lo nombran), y ese número mide a los consumidores, que es
        # justo lo que no sirve acá.
        _tf = 'tests/unit/screensConflict.test.js'
        _n = open(_tf, encoding='utf-8').read().count('test(') if os.path.exists(_tf) else 0
        if _n < _MIN:
            fail(check, f'screensConflict lo comparten el motor, el oráculo y verifyPlan: si se ciega, el auditor de '
                        f'recorrido sigue VERDE. Su red es {_tf}, y hoy tiene {_n} test() (mínimo {_MIN}) — no mergear')
        else:
            ok(check, f'screensConflict, compartido por motor/oráculo/certificador, con {_n} tests propios en su archivo')
except Exception as _e:
    warn(check, f'no se pudo verificar predicado-compartido-tests: {_e}')

check = 'lib-unica'
try:
    import ast as _ast, glob as _g4, os as _os4
    _libf = {_n.name for _n in _ast.parse(open('pipeline/lib.py', encoding='utf-8').read()).body
             if isinstance(_n, _ast.FunctionDef) and not _n.name.startswith('_')}
    _col = []
    for _p in sorted(_g4.glob('pipeline/*.py')):
        if _os4.path.basename(_p) == 'lib.py':
            continue
        try:
            _t = _ast.parse(open(_p, encoding='utf-8').read())
        except SyntaxError:
            continue
        for _n in _t.body:
            if isinstance(_n, _ast.FunctionDef) and _n.name in _libf:
                _col.append(f'{_os4.path.basename(_p)}::{_n.name}()')
    if _col:
        fail(check, 'función de pipeline/ que se llama igual que una de lib.py — '
                    'o hace lo mismo (importala) o hace otra cosa (renombrala): '
                    + '; '.join(_col[:6]))
    else:
        ok(check, f'ninguna de las {len(_libf)} funciones de lib.py tiene copia con su nombre')
except Exception as _e:
    warn(check, f'no se pudo verificar lib-unica: {_e}')


check = 'contrato-vivo'
try:
    import json as _j, glob as _g, subprocess as _sp, datetime as _dt
    _C = _j.load(open('pipeline/contrato.json', encoding='utf-8'))
    _prob = []
    _r = _sp.run(['node', 'scripts/generate-schema-md.js', '--check'],
                 capture_output=True, text=True)
    if _r.returncode != 0:
        _prob.append('SCHEMA.md desactualizado — correr: node scripts/generate-schema-md.js')
    _en_datos = set()
    for _f in _g.glob('festivals/*.json'):
        for _x in (_j.load(open(_f, encoding='utf-8')).get('films') or []):
            _en_datos |= set(_x)
    _sin = sorted(_en_datos - set(_C['campos']) - {'_provenance'})
    _sin = [_k for _k in _sin if not _k.startswith('_')]
    if _sin:
        _prob.append('campo(s) en los datos que el contrato no declara: ' + ', '.join(_sin[:6]))
    # Fecha de Colombia (UTC-5), no del runner: en UTC el día cambia cinco horas
    # antes y una excepción vencía distinto acá que en CI (misma regla de CLAUDE.md).
    _hoyCO = (_dt.datetime.now(_dt.timezone.utc) - _dt.timedelta(hours=5)).date()
    _limite = (_hoyCO + _dt.timedelta(days=14)).isoformat()
    _hoy = _hoyCO.isoformat()
    _porvencer = []
    for _campo, _fests in (_C.get('_pendientes') or {}).items():
        if _campo == '_doc':
            continue
        for _fest, _info in _fests.items():
            _m = _info['migrar_el']
            if _m <= _hoy:
                _prob.append(f'excepción VENCIDA: {_campo}@{_fest} debía migrar el {_m}')
            elif _m <= _limite:
                # Ámbar: la franja que este repo no tenía. Todo era verde o rojo,
                # así que lo que caducaba no avisaba — explotaba.
                _porvencer.append(f'{_campo}@{_fest} vence el {_m}')
    if _prob:
        fail(check, ' · '.join(_prob))
    elif _porvencer:
        warn(check, 'excepción(es) por vencer en ≤14 días: ' + ' · '.join(_porvencer)
                    + ' — migrar antes, o mover la fecha con su razón escrita')
    else:
        _np = sum(len(_v) for _k, _v in (_C.get('_pendientes') or {}).items() if _k != '_doc')
        ok(check, f'contrato al día: {len(_C["campos"])} campos, doc generada, '
                  f'{_np} excepción(es) con fecha por vencer')
except Exception as _e:
    warn(check, f'no se pudo verificar contrato-vivo: {_e}')


check = 'campo-huerfano'
try:
    import json as _j, glob as _g, re as _r3
    # Legítimos: no los lee la vista, pero tienen dueño y se nombra cuál.
    _CON_DUENO = {
        'synopsis_lang': 'lo consumen los guardianes ([paridad-derivados])',
        'description_lang': 'el idioma de la descripción de un programa o actividad; mismo dueño que synopsis_lang (lib.separar_descripcion)',
        'tmdb_id': 'lo usa el pipeline para reenriquecer sin volver a buscar',
        'work_id': 'enlaza la presentación con su obra del catálogo (pipeline/catalogo.py, [presentacion-con-obra])',
    }
    # DEUDA DECLARADA (17 ago 2026). No crece: cada uno se cablea o se borra.
    # Los dos primeros pares son EL MISMO DATO CON DOS NOMBRES — ahí no sobra el
    # dato, sobra el nombre, y unificarlos exige decidir cuál gana.
    # VACÍA desde el 17 ago 2026, y ese es el estado normal. Ese día salieron
    # los nueve: trailer, tematica y qa_detail primero; después original_title
    # (con title_orig ya unificado dentro), filmType y cycle; _tmdbId se fusionó
    # en tmdb_id. La pregunta que los resolvió todos fue la misma: ¿lo vamos a
    # pintar? Si no, es peso muerto — por limpio que esté el dato.
    _DEUDA = {
        # TIFF, y los dos esperan una decisión de Juan, no un borrado mío:
        # `section_tags` son los 47 SELLOS que él decidió sacar de las secciones
        # y dejar como etiqueta — la decisión se tomó y el cableado en la vista
        # nunca se hizo. `accessibility` son 34 funciones con subtítulos
        # descriptivos ('oc'), dato real que hoy no se pinta en ningún lado.
        'section_tags': 'TIFF (47) — sellos decididos por Juan, sin cablear en la vista',
        'accessibility': 'TIFF (34) — accesibilidad de la función, sin superficie que la muestre',
        # Los dos de abajo salieron a la luz el 23 sep 2026, cuando este guardián
        # dejó de aceptar un comentario como lector. Estaban emitidos e
        # invisibles; los dos festivales ya terminaron, así que se declaran en
        # vez de inventarles superficie con el festival cerrado.
        'competencia': 'FINCA (13) — en qué competencia oficial va la obra; la app '
                       'muestra la SECCIÓN, que en FINCA no es lo mismo. Sin superficie.',
        'format': 'TIFF (873) — formato de proyección. 871 de 873 son DCP, así que '
                  'un badge sería ruido; lo que valdría es marcar las excepciones '
                  '(un 16mm y un 70mm). Sin superficie.',
    }
    # LOS COMENTARIOS NO SON LECTORES (23 sep 2026). Este guardián buscaba el
    # nombre del campo en el TEXTO PLANO de src/, sin distinguir código de
    # comentario. `premiere` aparecía en un comentario de i18n.js —«Lote 13:
    # cierre completo (prio/conflict/splash/fs/meta/premiere/lang/…»— y con eso
    # se daba por leído. No lo pintaba NADIE: 170 funciones de Tribeca, FINCA,
    # FICMontañas y FICMA llevaban su «World Premiere» y su «Película de
    # Apertura» guardados e invisibles desde que se montaron, con el vigilante
    # diciendo que todo bien. Una nota nuestra no es una pantalla.
    def _sin_comentarios(_txt):
        _txt = _re_c.sub('', _txt)                  # /* … */
        return '\n'.join(_l.split('//')[0] if '//' in _l and '://' not in _l else _l
                          for _l in _txt.split('\n'))
    import re as _re_mod
    _re_c = _re_mod.compile(r'/\*.*?\*/', _re_mod.S)
    _src_all = ''.join(_sin_comentarios(open(_p, encoding='utf-8').read())
                       for _p in _g.glob('src/**/*.js', recursive=True))
    _vistos = {}
    for _f in sorted(_g.glob('festivals/*.json')):
        for _x in (_j.load(open(_f, encoding='utf-8')).get('films') or []):
            for _k in _x:
                _vistos.setdefault(_k, set()).add(_f.split('/')[-1])
            for _it in (_x.get('film_list') or []):
                if isinstance(_it, dict):
                    for _k in _it:
                        _vistos.setdefault(_k, set()).add(_f.split('/')[-1])
    # EL GUION BAJO NO ES UN ESCONDITE. Un campo `_` es una nota para nosotros
    # —de dónde salió el dato, qué falta, qué se heredó—, no un dato de la app
    # con disfraz. `_tmdbId` vivió 16 funciones de FINCA a salvo de este mismo
    # guardián solo por llamarse con guion bajo, mientras el resto del repo
    # usaba `tmdb_id` (17 ago 2026). Si al quitarle el guion y normalizar el
    # nombre coincide con un campo real, es el mismo dato de contrabando.
    def _desnudo(_k):
        return _r3.sub(r'[^a-z0-9]', '', _k.lower())
    _reales = {_desnudo(_k) for _k in _vistos if not _k.startswith('_')}
    _reales |= {_desnudo(_k) for _k in _CON_DUENO} | {_desnudo(_k) for _k in _DEUDA}
    _contrabando = [f'{_k} → {", ".join(sorted(_vistos[_k]))[:40]}'
                    for _k in _vistos
                    if _k.startswith('_') and _desnudo(_k[1:]) in _reales]
    if _contrabando:
        fail(check, 'campo `_` que es en realidad un campo de datos con otro '
                    'nombre: ' + '; '.join(sorted(_contrabando)[:4]))
    _nuevos = [(_k, sorted(_v)) for _k, _v in _vistos.items()
               if not _k.startswith('_')
               and _k not in _CON_DUENO and _k not in _DEUDA
               and not _r3.search(r'\b' + _r3.escape(_k) + r'\b', _src_all)]
    if _nuevos:
        fail(check, 'campo(s) que ningún archivo de src/ lee y que no están '
                    'declarados: ' + '; '.join(f'{_k} ({", ".join(_v[:2])})'
                                               for _k, _v in sorted(_nuevos)))
    else:
        _viva = [_k for _k in _DEUDA if _k in _vistos]
        ok(check, f'ningún campo huérfano nuevo (deuda declarada: {len(_viva)})')
except Exception as _e:
    warn(check, f'no se pudo verificar campo-huerfano: {_e}')


check = 'boleteria-muda'
try:
    import json as _j, glob as _g
    from datetime import date as _date
    _hoy = _date.today().isoformat()
    _mudos, _declarados = [], []
    for _f in sorted(_g.glob('festivals/*.json')):
        _d = _j.load(open(_f, encoding='utf-8'))
        _F = _d.get('films') or []
        # La vigencia NO está en un flag: está en la fecha de cierre. El primer
        # intento de este guardián buscaba `archived:true` en config.js y no
        # casaba con NINGÚN festival — verde por no mirar a nadie, que es peor
        # que rojo. Si un festival no declara cuándo termina, se revisa igual.
        _fin = (_d.get('festivalEndStr') or '')[:10]
        if not _F or (_fin and _fin < _hoy):
            continue
        _habla = sum(1 for _x in _F
                     if _x.get('ticket_url') or _x.get('is_free') or _x.get('registration_url'))
        if _habla:
            continue
        _ac = _d.get('_acceso') or {}
        if _ac.get('revisado') and _ac.get('fuentes'):
            _declarados.append(f'{_f.split("/")[-1]}: no publicado, revisado el '
                               f'{_ac["revisado"]} en {len(_ac["fuentes"])} fuentes')
        else:
            _mudos.append(f'{_f.split("/")[-1]} ({len(_F)} funciones)')
    if _mudos:
        fail(check, 'festival vigente sin una sola función que diga cómo se entra '
                    '(ni ticket_url, ni is_free, ni registration_url) y SIN `_acceso` '
                    'declarado: ' + '; '.join(_mudos))
    elif _declarados:
        warn(check, 'el festival NO PUBLICA cómo se entra; queda declarado y hay que '
                    'volver a mirar: ' + '; '.join(_declarados))
        ok(check, 'ningún festival vigente calla sin declararlo')
    else:
        ok(check, 'todo festival vigente declara cómo se entra a sus funciones')
except Exception as _e:
    warn(check, f'no se pudo verificar boleteria-muda: {_e}')


# ── [poster-forma-reloj] ──────────────────────────────────────────────────────
# El reloj decide si una imagen va apaisada (16:9) o vertical (2:3). Hasta el 23
# sep 2026 lo adivinaba por el dominio de la URL, y con los stills hospedados en
# /assets/ y los de TIFF en su propio CDN clasificaba mal 354 de 490: el detalle
# salía como un recorte oscuro más alto que la pantalla («Volver», Jardín sáb 26,
# visto en device). Ahora lo decide posterSource, que viaja en el catálogo Y en
# saved_agenda. Este guardián vigila la PREMISA de la que depende esa cura: que
# toda imagen editorial la declare, porque sin el campo se cae al dominio viejo.
check = 'poster-forma-reloj'
try:
    import glob as _g4, json as _j4, os as _o4
    _CDN = ('cloudfront.net', 'supabase.co')
    _mudos, _tot = [], 0
    for _p4 in sorted(_g4.glob('festivals/*.json')):
        try:
            _d4 = _j4.load(open(_p4, encoding='utf-8'))
        except Exception:
            continue
        _n = 0
        for _f4 in _d4.get('films') or []:
            _url = _f4.get('poster')
            if not _url:
                continue
            _tot += 1
            # Una imagen que SOLO se reconoce por el dominio es la que se rompe si
            # se re-hospeda: el reloj la necesita declarada.
            if not _f4.get('posterSource') and any(_h in _url for _h in _CDN):
                _n += 1
        if _n:
            _mudos.append(f'{_o4.path.basename(_p4)}: {_n}')
    if _mudos:
        fail(check, 'imagen(es) de CDN de stills sin posterSource — el reloj tendría que '
                    'adivinar por dominio: ' + '; '.join(_mudos))
    else:
        ok(check, f'{_tot} imagen(es) con póster declaran su posterSource — el reloj no adivina')
except Exception as _e:
    warn(check, f'no se pudo verificar poster-forma-reloj: {_e}')


# ── [califica-dueno] los eventos no llevan estrellas (27 sep 2026) ───────────
# La regla «un taller no se califica» vivía solo en el contador (#624) y cinco
# superficies ofrecían estrellas a charlas y talleres. Ahora hay un dueño,
# seCalifica (domain/film.js), y la ÚNICA puerta de la calificación
# (openPostViewRating, desde el 1 ene 2027) lo consulta al entrar: aunque una superficie nueva olvide
# preguntar, un evento no llega a ver estrellas.
check = 'califica-dueno'
try:
    import re as _r5
    _sc = open('src/controller/sheets-controller.js', encoding='utf-8').read()
    _faltan = []
    for _fn in ('openPostViewRating',):
        _m = _r5.search(r'export function ' + _fn + r'\([^)]*\)\{(.{0,400})', _sc, _r5.S)
        if not _m or 'seCalifica' not in _m.group(1):
            _faltan.append(_fn)
    _fm = open('src/domain/film.js', encoding='utf-8').read()
    if 'export function seCalifica' not in _fm:
        _faltan.append('seCalifica (domain/film.js)')
    if _faltan:
        fail(check, 'la puerta de calificar no consulta seCalifica: ' + ', '.join(_faltan) +
                    ' — un evento (charla, taller) volvería a pedir estrellas')
    else:
        ok(check, 'la puerta de calificar consulta seCalifica — los eventos solo llevan el ojo')
except Exception as _e:
    warn(check, f'no se pudo verificar califica-dueno: {_e}')

# ── Report ────────────────────────────────────────────────────────────────────
print()
print('═' * 60)
print('  OTROFESTIV — validate.py')
print('═' * 60)

if passed:
    print(f'\n✓ PASSED ({len(passed)}):')
    for p in passed:
        print(p)

if warnings:
    print(f'\n⚠ WARNINGS ({len(warnings)}):')
    for w in warnings:
        print(w)

if errors:
    print(f'\n✗ ERRORS ({len(errors)}):')
    for e in errors:
        print(e)

print()
print('═' * 60)
total = len(passed) + len(warnings) + len(errors)
print(f'  {len(passed)}/{total} checks passed'
      + (f' · {len(warnings)} warnings' if warnings else '')
      + (f' · {len(errors)} errors' if errors else ''))
print('═' * 60)
print()

strict = '--strict' in sys.argv
if errors or (strict and warnings):
    print('  → PUSH BLOQUEADO\n')
    sys.exit(1)
else:
    print('  → OK para push\n')
    sys.exit(0)
