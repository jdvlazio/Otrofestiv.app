// Los guardianes del voto: lo que no se puede romper sin que alguien se entere. Son los hermanos de validate.py, para estas páginas.
// Uso: node guardianes.mjs    Los corre también pruebas/todo.mjs y el control de cada PR.
// Cada guardián trae su cebo: un error puesto a propósito, en memoria, que tiene que cazar. Un guardián que no caza su cebo está ciego, y eso también frena.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cssDeLaApp, modulosDeLaApp } from './paginas.mjs';
import { convertir } from './programa/convertir.mjs';
import { revisarFestival } from './programa/revisar.mjs';
import { roturas } from './pruebas/roturas.mjs';

const RAIZ = new URL('.', import.meta.url).pathname, REPO = path.join(RAIZ, '../../../..');
const leer = f => fs.readFileSync(path.join(REPO, f), 'utf8');
function mundo() {
  const m = new Map(), sumar = (d, si) => { for (const f of fs.readdirSync(path.join(RAIZ, d), { recursive: d !== '' })) if (si.test(f)) m.set(path.join(d, f), fs.readFileSync(path.join(RAIZ, d, f), 'utf8')); };
  sumar('web', /\.(js|css|html)$/); sumar('programa', /\.mjs$/); sumar('', /^unidad\.json$|\.(mjs|sql)$/); m.set('app:loader', leer('src/controller/loader.js')); m.set('app:index', leer('index.html')); return m;
}

const sinComentarios = t => t.replace(/(^|\s)\/\/.*$/gm, '$1').replace(/\/\*[\s\S]*?\*\//g, ''), js = m => [...m].filter(([f]) => f.startsWith('web/') && f.endsWith('.js'));
const importa = t => [...t.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(x => x[1]), capaDe = f => f.split('/').length < 3 ? 'arranque' : f.split('/')[1];
const textos = t => [...sinComentarios(t).matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map(x => x[1] ?? x[2].replace(/\$\{[^}]*\}/g, ' '));

// ── Construcción ──
const CAPAS = { dominio: ['dominio'], textos: ['textos', 'dominio'], datos: ['datos'], vista: ['vista', 'dominio', 'textos'], panel: ['panel', 'datos', 'dominio', 'textos', 'vista'], arranque: ['arranque', 'datos', 'dominio', 'textos', 'vista', 'panel'] };
const PUERTAS_APP = ['web/vista/base.js', 'web/vista/obra.js'];
function capas(m) {
  const mal = [];
  for (const [f, t] of js(m)) {
    const capa = capaDe(f), limpio = sinComentarios(t);
    for (const i of importa(limpio)) {
      if (i.startsWith('/src/')) { if (!PUERTAS_APP.includes(f)) mal.push(`${f}: trae ${i}; a la app solo entran ${PUERTAS_APP.join(' y ')}`); continue; }
      if (i.startsWith('/')) { if (['dominio', 'textos', 'datos'].includes(capa)) mal.push(`${f}: trae ${i}`); continue; }
      const a = path.join(path.dirname(f), i), otra = capaDe(a);
      if (!m.has(a)) mal.push(`${f}: ${i} no existe`); else if (!CAPAS[capa]?.includes(otra)) mal.push(`${f}: «${capa}» no puede usar «${otra}»`);
    }
    if (['dominio', 'textos'].includes(capa) && /\b(document|window|location|localStorage|navigator|fetch|setTimeout|setInterval)\b|Date\.now|new Date\(\)/.test(limpio)) mal.push(`${f}: tiene que ser puro (ni pantalla, ni reloj, ni red)`);
    if (f !== 'web/datos/red.js' && f !== 'web/sw.js' && /\bfetch\(/.test(limpio)) mal.push(`${f}: solo datos/red.js habla con el servidor`);
    if (f !== 'web/datos/cajon.js' && /\b(local|session)Storage\b/.test(limpio)) mal.push(`${f}: solo datos/cajon.js guarda en el teléfono`);
  }
  return mal;
}
const modulos = m => modulosDeLaApp(js(m).map(([, t]) => t), f => fs.existsSync(path.join(REPO, 'src', f)) && leer(`src/${f}`)).faltan.map(x => `no existe en la app: ${x}`);
function tamano(m) {
  const mal = [];
  for (const [f, t] of m) {
    if (!/^(web|programa)\/.*\.m?js$/.test(f)) continue; const l = t.split('\n'); if (l.length > 250) mal.push(`${f}: ${l.length} líneas (máximo 250)`);
    // Lector, pase y votar vienen de antes con líneas largas: se ordenan cuando se toquen.
    if (!VIEJOS.has(f)) l.forEach((x, i) => { if (x.length > 240 && !/<svg|^\s*\/\//.test(x)) mal.push(`${f}:${i + 1}: línea de ${x.length} (máximo 240)`); });
  }
  return mal;
}
const VIEJOS = new Set(['web/lector.js', 'web/pase.js', 'web/votar.js', 'web/robots.js']);

// ── Diseño ──
const clasesCss = t => new Set([...t.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-z][\w-]*)/gi)].map(x => x[1]));
// Nombres que solo sirven para encontrar el elemento; no llevan estilo.
const SIN_ESTILO = new Set(['control', 'opcion', 'empty-state-hero', 'svg']);
function estilosApp(m) {
  let css; try { css = cssDeLaApp(m.get('app:index')); } catch (e) { return [e.message]; }
  const mal = [], propio = m.get('web/estilo.css'), hay = new Set([...clasesCss(css), ...clasesCss(propio)]), fichas = new Set([...`${css}${propio}`.matchAll(/(--[\w-]+)\s*:/g)].map(x => x[1]));
  for (const x of new Set([...propio.matchAll(/var\((--[\w-]+)/g)].map(y => y[1]))) if (!fichas.has(x)) mal.push(`estilo.css usa ${x}, que la app no tiene`);
  for (const [f, t] of js(m)) for (const [, a, b] of sinComentarios(t).matchAll(/className: (?:'([^']*)'|`((?:[^`$]|\$\{[^}]*\}+)*)`)/g))
    for (const c of (a ?? b.replace(/\S*\$\{[^}]*\}+\S*/g, ' ')).split(/\s+/)) if (/^[a-z][\w-]+$/.test(c) && !hay.has(c) && !SIN_ESTILO.has(c)) mal.push(`${f}: la clase «${c}» no está en la app ni en estilo.css`);
  return mal;
}
function estilosPropios(m) {
  const mal = [];
  m.get('web/estilo.css').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').forEach((l, i) => {
    if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(l) && !l.startsWith('.qr{') && !/^#[a-z]/.test(l)) mal.push(`estilo.css:${i + 1}: color suelto, va con var(--…)`);
    if (/font-size:\s*[\d.]/.test(l)) mal.push(`estilo.css:${i + 1}: tamaño de letra suelto, va con var(--t-…)`);
    if (/border-radius:\s*(?!50%)[\d.]/.test(l)) mal.push(`estilo.css:${i + 1}: radio suelto, va con var(--r-…)`);
  });
  return mal;
}
const PUEDEN_DIBUJAR = ['web/vista/base.js', 'web/vista/obra.js', 'web/vista/piezas.js'];
const htmlSeguro = m => js(m).filter(([f, t]) => /innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(sinComentarios(t)) && !PUEDEN_DIBUJAR.includes(f)).map(([f]) => `${f}: pone HTML a mano; los datos del servidor entran solo con el()`);
function iconos(m) {
  const app = leer('src/view/components.js'), hay = new Set([...app.slice(app.indexOf('export const ICONS')).matchAll(/^\s{2}(\w+)\s*:/gm)].map(x => x[1])); for (const [, n] of m.get('web/vista/base.js').matchAll(/(\w+): '<svg/g)) hay.add(n);
  return js(m).flatMap(([f, t]) => [...sinComentarios(t).matchAll(/\b(?:icono|dibujo|seccion|sec|listado|vacio|aviso)\('(\w+)'/g)].filter(x => !hay.has(x[1])).map(x => `${f}: el ícono «${x[1]}» no existe`));
}

// ── Textos ──
const TECNICOS = /^(Escape|Enter|Arrow(Down|Up)|INPUT|Content-Type)$/;
const textosAparte = m => js(m).filter(([f]) => ['web/coordinador.js', 'web/cuenta.js', 'web/equipo.js', 'web/vista/cuenta.js'].includes(f) || /^web\/(panel|vista\/(panel|capas|piezas))/.test(f)).flatMap(([f, t]) =>
  textos(t).filter(x => /(^|\s|[¿¡>])[A-ZÁÉÍÓÚ][a-záéíóúñ]{2,}|[áéíóúñ¿¡]/.test(x) && !TECNICOS.test(x.trim())).map(x => `${f}: «${x.trim().slice(0, 50)}» va en textos/coordinador.js`));
// Códigos que nunca le llegan a quien coordina, y por qué.
const NO_LE_LLEGAN = new Set(['zona horaria', 'datos', 'festival', 'lista', 'ya existe', 'almacén', 'cambio muy grande', 'corregida', 'intentos', 'confirmar', // solo Otrofestiv, y las dos últimas solo el público
  'clave', 'ruta', 'hora', // la página los resuelve sola, o no pasan
  'robot', 'sesion', 'wallet', 'codigo', 'envio', 'enlace', 'limite', 'invitación', 'desconocido', 'puntaje', 'cerrado', 'cerrado_aun', 'espera', 'sin_entrada', 'ya_voto_obra', // público y voluntarios
  'voluntario', 'reasignado']);
function codigosDichos(m) {
  const sql = m.get('esquema.sql') + m.get('limites.sql'), codigos = new Set([...sql.matchAll(/'error',\s*'([^']+)'/g), ...sql.matchAll(/mot:='([^']+)'/g)].map(x => x[1]));
  const vista = /create (?:or replace )?view voto\.por_que_no_suma[\s\S]*?;/.exec(sql)?.[0] ?? ''; for (const x of vista.matchAll(/then '([^']+)'/g)) codigos.add(x[1]); if (!vista) return ['no encontré voto.por_que_no_suma'];
  for (const f of ['nucleo.mjs', 'api.mjs', 'servidor.mjs']) for (const x of m.get(f).matchAll(/error: '([^']+)'/g)) codigos.add(x[1]);
  const t = m.get('web/textos/coordinador.js'), dichos = t.slice(t.indexOf('const DICHO'));
  return [...codigos].filter(c => !NO_LE_LLEGAN.has(c) && !dichos.includes(`'${c}':`) && !new RegExp(`\\b${c}:`).test(dichos)).map(c => `«${c}» no tiene palabras en textos/coordinador.js`);
}

// ── Reglas y datos ──
function puertaUnica(m) {
  const t = m.get('web/dominio/puerta.js'), n = x => +new RegExp(`${x} = (\\d+)`).exec(t)?.[1], sql = m.get('esquema.sql'), mal = [];
  const antes = [...sql.matchAll(/inicio-interval '(\d+) min'/g)].map(x => +x[1]), despues = [...sql.matchAll(/inicio\+interval '(\d+) min'/g)].map(x => +x[1]);
  if (antes.length < 2 || despues.length < 3) mal.push('no encontré la regla de la puerta en esquema.sql');
  if (antes.some(x => x !== n('ANTES'))) mal.push(`la puerta abre ${n('ANTES')} min antes en las páginas y ${antes} en la base`);
  if (despues.some(x => x !== n('DESPUES'))) mal.push(`la puerta cierra ${n('DESPUES')} min después en las páginas y ${despues} en la base`);
  for (const [f, x] of js(m)) if (f !== 'web/dominio/puerta.js' && /inicio\)?\s*[-+]\s*\d+/.test(sinComentarios(x))) mal.push(`${f}: calcula la puerta por su cuenta`);
  return mal;
}
// La regla de los avisos vive en un archivo de la app que no se puede traer. Si cambia allá, hay que mirarla acá.
const AVISO_APP = "x.type==='info'?false:Array.isArray(x.cities)?(!!_city&&x.cities.includes(_city)):(x.title===f.title&&(!x.date||x.date===f.day))";
function paridadApp(m) {
  const mal = [], loader = m.get('app:loader').replace(/\/\/.*$/gm, '').replace(/\s+/g, '');
  if (!loader.includes(AVISO_APP.replace(/\s+/g, ''))) mal.push('la app cambió cómo lee los avisos (loader.js): revisar avisoDe en programa/reglas.mjs');
  for (const [f, t] of m) if (/^programa\/(?!reglas)/.test(f) && /src\//.test(sinComentarios(t))) mal.push(`${f}: a la app se entra solo por programa/reglas.mjs`);
  if (/parseInt|AM\/PM|image_tmdb|function (parseDur|toMin)/.test(sinComentarios(m.get('programa/convertir.mjs')))) mal.push('programa/convertir.mjs reescribe una regla de la app');
  return mal;
}
let corpus; const festivales = () => corpus ??= fs.readdirSync(path.join(REPO, 'festivals')).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(leer(`festivals/${f}`))]).filter(([, d]) => d.films);
function programaCompleto(m, pasar = convertir) {
  const mal = []; let bien = 0;
  for (const [n, d] of festivales()) {
    const r = pasar(d, { id: 'x', nombre: 'x' }); if (r.error) { if (r.error !== 'zona horaria') mal.push(`${n}: ${r.error}`); continue; }
    const falta = revisarFestival(r.festival); if (falta) mal.push(`${n}: ${falta}`); else bien++;
    // Toda función que se vota entra, o queda dicho por qué no.
    const votables = d.films.flatMap(f => f.type === 'event' || f.info || !f.title ? [] : Array.isArray(f.screenings) && f.screenings.length ? f.screenings.map(() => f) : [f]).length;
    const afuera = r.avisos.filter(a => /^(sin hora|fecha)/.test(a)).length, canceladas = (d.avisos ?? []).some(a => a.type === 'cancelled'); const enteras = r.festival.funciones.filter(f => !f.programa).length; if (!canceladas && enteras + afuera !== votables) mal.push(`${n}: ${votables} funciones y llegaron ${enteras}`);
    // Cada obra de un programa llega para votarse, ni una menos.
    const suyas = new Map(d.films.filter(f => f.film_list?.length).map(f => [f.id, new Set(f.film_list.filter(x => x?.title).map(x => x.work_id)).size]));
    for (const f of r.festival.funciones) if (suyas.has(f.id) && !f.programa && r.festival.funciones.filter(x => x.programa === f.id).length !== suyas.get(f.id)) mal.push(`${n}: al programa ${f.id} le faltan obras`);
  }
  if (bien < 40) mal.push(`solo ${bien} festivales se pueden cargar`); return mal;
}
const MIGRACIONES = { 'migracion-escenarios.sql': 'escenarios' };
const migraciones = m => Object.entries(MIGRACIONES).filter(([f, modo]) => execFileSync(process.execPath, [path.join(RAIZ, 'migracion.mjs'), modo], { encoding: 'utf8' }) !== m.get(f)).map(([f, modo]) => `${f} está vieja: node migracion.mjs ${modo} > ${f}`);

// ── ESLint, con las mismas reglas de la app ──
async function eslint(m) {
  const pedir = createRequire(path.join(REPO, 'package.json')); let Linter, globals; try { ({ Linter } = pedir('eslint')); globals = pedir('globals'); } catch { return ['falta ESLint: npm ci en la raíz del repo']; }
  const reglas = { 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_$', caughtErrors: 'none', ignoreRestSiblings: true }] }, l = new Linter();
  return [...m].filter(([f]) => /\.m?js$/.test(f)).flatMap(([f, t]) => l.verify(t, [{ files: ['**/*.js', '**/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: f === 'web/sw.js' ? globals.serviceworker : f.startsWith('web/') ? globals.browser : globals.node }, rules: reglas }], f).map(x => `${f}:${x.line}: ${x.message}`));
}

// [nombre, qué cuida, guardián, cebo]. El cebo cambia una copia en memoria: [archivo, texto, reemplazo], o una función.
const poner = (f, a, b) => m => { const t = m.get(f); if (!t?.includes(a)) throw Error(`el cebo no encontró «${a}» en ${f}`); m.set(f, t.replace(a, () => b)); };
const sumar = (f, t) => m => m.set(f, `${m.get(f) ?? ''}\n${t}`);
export const GUARDIANES = [
  ['voto-capas', 'cada capa usa solo lo que le toca', capas, sumar('web/dominio/puerta.js', "import { el } from '../vista/base.js';")],
  ['voto-capas', 'la vista no habla con el servidor', capas, sumar('web/vista/panel/acta.js', "import { pedir } from '../../datos/red.js';")],
  ['voto-capas', 'a la app se entra por una sola puerta', capas, sumar('web/panel/acciones.js', "import { ICONS } from '/src/view/components.js';")],
  ['voto-modulos-completos', 'todo lo que se trae de la app existe', modulos, sumar('web/vista/obra.js', "import { x } from '/src/view/no-existe.js';")],
  ['voto-tamano', 'ningún módulo vuelve a ser gigante', tamano, m => m.set('web/panel/estado.js', '\n'.repeat(300))],
  ['voto-css-app', 'el estilo de la app llega entero', estilosApp, m => m.set('app:index', m.get('app:index').replace(/<style/g, '<estilo'))],
  ['voto-css-app', 'cada clase existe', estilosApp, poner('web/vista/piezas.js', "'auth-send-btn'", "'auth-send-boton'")],
  ['voto-css-propio', 'colores, letras y radios de la app', estilosPropios, sumar('web/estilo.css', '.x{color:#ff0000}')],
  ['voto-html-seguro', 'los datos nunca entran como HTML', htmlSeguro, sumar('web/panel/acciones.js', 'document.body.innerHTML = E.quien;')],
  ['voto-iconos', 'cada ícono existe', iconos, poner('web/vista/panel/acta.js', "sec('award'", "sec('premio'")],
  ['voto-textos', 'los textos viven en un solo lugar', textosAparte, poner('web/vista/panel/acta.js', 'T.cargando', "'Esperá un momento'")],
  ['voto-codigos-dichos', 'ningún código sale a pantalla', codigosDichos, poner('web/textos/coordinador.js', "'sin pases':", "'otra cosa':")],
  ['voto-puerta-unica', 'la hora de entrada es una sola', puertaUnica, poner('web/dominio/puerta.js', 'DESPUES = 20', 'DESPUES = 25')],
  ['voto-paridad-app', 'el programa se lee como en la app', paridadApp, poner('app:loader', 'x.date===f.day', 'x.date===f.date')],
  ['voto-programa-completo', 'todos los festivales entran enteros', programaCompleto, null, () => programaCompleto(null, (d, o) => { const r = convertir(d, o); r.festival?.funciones.pop(); return r; })],
  ['voto-migraciones', 'lo que se instala es lo que se probó', migraciones, sumar('migracion-escenarios.sql', '-- a mano')],
  ['voto-eslint', 'sin nombres sueltos ni sobras', eslint, sumar('web/panel/acciones.js', 'const sobra = noExiste;')],
];

// Lo que falta en teléfonos de antes de 2024 deja la página en «Cargando…».
const telefonosViejos = m => [...m].filter(([f]) => /^web\/.*\.js$/.test(f)).flatMap(([f, t]) => /\b(Map|Object)\.groupBy\(|Promise\.withResolvers|\.(union|difference|intersection)\(/.test(t) ? [`${f}: usa algo que un teléfono de antes de 2024 no tiene`] : []);
// El formato del QR se escribe una sola vez: el 24 dic quien lo armaba y quien lo leía pensaban distinto, y la puerta rechazó QR buenos.
const qrUnico = m => [...m].filter(([f, t]) => /\.m?js$/.test(f) && !f.startsWith('app:') && !['web/dominio/qr.js', 'guardianes.mjs'].includes(f) && /OV\d\\?\|/.test(sinComentarios(t))).map(([f]) => `${f}: arma o lee el QR por su cuenta; va con web/dominio/qr.js`);
GUARDIANES.push(['voto-qr-unico', 'el QR se arma y se lee con lo mismo', qrUnico, sumar('web/lector.js', "const otro = 'OV2|k1|';")]);
GUARDIANES.push(['voto-telefonos', 'abre en teléfonos de hace unos años', telefonosViejos, sumar('web/panel/acciones.js', 'Map.groupBy([], x => x);')]);
// Un texto borrado de más deja un botón mudo; uno que nadie usa es una sobra. Lee la tabla de verdad, no su letra.
const tablas = Object.fromEntries(await Promise.all(['coordinador', 'cuenta'].map(async n => [n, Object.keys((await import(`./web/textos/${n}.js`)).T ?? {})])));
function textosExisten(m) {
  return Object.entries(tablas).flatMap(([n, hay]) => {
    const usan = js(m).map(([f, t]) => [f, sinComentarios(t)]).filter(([f, t]) => f === `web/textos/${n}.js` || new RegExp(`\\bT\\b[^;]*from '[^']*textos/${n}\\.js'`).test(t));
    const usados = usan.flatMap(([f, t]) => [...t.matchAll(/\bT\.(\w+)/g)].map(x => [f, x[1]])), vistos = new Set(usados.map(x => x[1]));
    return [...usados.filter(([, k]) => !hay.includes(k)).map(([f, k]) => `${f}: T.${k} no existe`), ...hay.filter(k => !vistos.has(k)).map(k => `web/textos/${n}.js: nadie usa «${k}»`)];
  });
}
GUARDIANES.push(['voto-textos-existen', 'cada texto que se usa existe, y no sobra ninguno', textosExisten, poner('web/vista/panel/hojas.js', 'T.guardar,', 'T.guardarlo,')]);
// Todo campo se escribe igual de bien: sin teclado que se abra solo, letra de 16 px (con menos, el iPhone amplía la pantalla) y el teclado que corresponde.
function escribir(m) {
  const mal = [];
  for (const [f, t] of js(m)) { const x = sinComentarios(t);
    if (/autofocus/i.test(x) || /querySelector\('input'\)[^;]*focus/.test(x)) mal.push(`${f}: abre el teclado solo`);
    if (/el\('input'[^;]*type: 'email'/.test(x)) mal.push(`${f}: un email usa EMAIL, de vista/ingreso.js`);
    for (const [c] of x.matchAll(/el\('input', \{[^;]*?\}\)/g)) if (!/aria-label/.test(c)) mal.push(`${f}: un campo sin nombre`); }
  if (!/abrirCapa\(telon\)/.test(m.get('web/vista/capas.js'))) mal.push('las hojas no se acomodan al teclado');
  if (!/nombrePropio\(/.test(m.get('api.mjs'))) mal.push('api.mjs: el servidor guarda los nombres sin ordenar las mayúsculas');
  for (const c of ['auth-email-inp', 'sheet-input']) if (!new RegExp(`\\.${c}\\{[^}]*font-size:16px`).test(m.get('app:index'))) mal.push(`.${c}: la letra tiene que medir 16 px`);
  return mal;
}
GUARDIANES.push(['voto-escribir', 'se escribe siempre dentro de la caja', escribir, sumar('web/vista/capas.js', "cuerpo.querySelector('input').focus();")]);
// Una prueba que rompe un texto que ya no existe no prueba nada: así quedó sin vigilancia la firma del QR (24 dic 2026).
const roturasVivas = m => roturas.filter(([, f, hoy]) => (m.get(f) ?? '').split(hoy).length !== 2).map(([n, f]) => `«${n}»: lo que rompe no está una sola vez en ${f}`);
GUARDIANES.push(['voto-roturas-vivas', 'cada prueba de rotura apunta a algo que existe', roturasVivas, poner('nucleo.mjs', '!crypto.verify(', '!verificar(')]);
// ── Unidad con la app ──
// Las listas de la app van sin rayas (docs/DESIGN.md 2.2); solo las opciones de un menú llevan una (8.6). El 30 dic 2026 el voto seguía con las suyas.
const reglasCss = t => [...t.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(x => [x[1].trim(), x[2]]).filter(([s]) => !/^(@|from|to|\d)/.test(s));
const sinRayas = m => reglasCss(m.get('web/estilo.css')).filter(([s, d]) => /border-(top|bottom)\s*:\s*[1-9]/.test(d) && !/^button\.lugar-opt$/.test(s)).map(([s]) => `estilo.css: «${s}» pone una raya; las listas de la app van sin rayas`);
GUARDIANES.push(['voto-sin-rayas', 'las listas van sin rayas, como en la app', sinRayas, sumar('web/estilo.css', '.ficha{border-top:1px solid var(--bdr-l)}')]);
// Lo que el voto cambia de una pieza de la app tapa lo que la app cambie después. Acá queda anotado qué tapaba el día en que se revisó:
// si la app cambia justo eso, frena, para decidir con las dos pantallas a la vista. Ya decidido: node guardianes.mjs --revisado
const TAPADO = 'unidad.json', ultimas = s => s.replace(/:(?:not|has|is|where)\([^()]*(?:\([^()]*\)[^()]*)*\)/g, x => x.startsWith(':is') ? x.slice(4, -1).replace(/,/g, ' ') : '').split(',').flatMap(x => /::/.test(x) ? [] : [...x.trim().split(/[\s>+~]+/).pop().matchAll(/\.([a-z][\w-]*)/gi)].map(y => y[1]));
const familia = p => /^(?:-webkit-)?(border-(?:radius|top|bottom)|border|padding|margin|background|font-size|font-weight|color|gap|line-height|letter-spacing)/.exec(p)?.[1], GRUPO = { 'border-top': 'border', 'border-bottom': 'border' };
function piezas(css) { // clase → propiedad → lo que dice, en orden
  const r = {}; for (const [s, d] of reglasCss(css)) for (const c of new Set(ultimas(s))) for (const x of d.split(';')) { const i = x.indexOf(':'), f = i > 0 && familia(x.slice(0, i).trim()); if (f) ((r[c] ??= {})[GRUPO[f] ?? f] ??= []).push(`${s.replace(/\s+/g, ' ')} { ${x.trim()} }`); }
  return r;
}
function tapado(m) {
  const app = piezas(cssDeLaApp(m.get('app:index'))), voto = piezas(m.get('web/estilo.css')), r = {};
  for (const c of Object.keys(voto).sort()) for (const p of Object.keys(voto[c]).sort()) if (app[c]?.[p]) r[`.${c} ${p}`] = app[c][p];
  return r;
}
function unidad(m) {
  const hoy = tapado(m), antes = JSON.parse(m.get(TAPADO) ?? '{}'), dice = x => JSON.stringify(x ?? null);
  return [...new Set([...Object.keys(hoy), ...Object.keys(antes)])].filter(k => dice(hoy[k]) !== dice(antes[k]))
    .map(k => !antes[k] ? `${k}: el voto la cambia y no está revisado` : !hoy[k] ? `${k}: ya no hace falta anotarla` : `${k}: la app la cambió y el voto la tapa con lo suyo; mirar las dos pantallas`);
}
GUARDIANES.push(['voto-unidad', 'un cambio de diseño de la app no queda tapado en el voto', unidad, m => m.set('app:index', m.get('app:index').replace('.int-item{display:flex;', '.int-item{padding:1px;display:flex;'))]);
// Un estado que la app dejó de usar (la estrella «on», 30 dic 2026) no falla: se ve mal. Tres estrellas se veían como cinco.
function estados(m) {
  const css = `${cssDeLaApp(m.get('app:index'))}${m.get('web/estilo.css')}`;
  return js(m).flatMap(([f, t]) => [...sinComentarios(t).matchAll(/([a-z][\w-]*)\$\{[^{}]*?' ([a-z][\w-]*)'/g)].filter(([, a, b]) => !css.includes(`.${a}.${b}`) && !css.includes(`.${b}.${a}`) && !new RegExp(`\\.${b}(?![\\w-])`).test(m.get('web/estilo.css'))).map(([, a, b]) => `${f}: «${a}» pasa a «${b}» y eso no se dibuja distinto en ningún lado`));
}
GUARDIANES.push(['voto-estados', 'cada estado que se marca se ve', estados, sumar('web/vista/obra.js', "const e = si => `dw-star${si ? ' on' : ''}`;")]);
// Lo que se dibuja fuera de las páginas (correo y tarjetas) no hereda los colores de la app: van escritos. Cada uno tiene que ser uno de los suyos.
const SUELTOS = ['correo.mjs', 'billetera.mjs', 'pruebas/wallet-marca.mjs'], hexa = c => { const h = c.startsWith('rgb') ? c.match(/\d+/g).map(n => (+n).toString(16).padStart(2, '0')).join('') : c.slice(1); return (h.length === 3 ? [...h].map(x => x + x).join('') : h).toUpperCase(); };
function tinta(m) {
  const suyos = new Set(['000000', 'FFFFFF', ...[...m.get('app:index').matchAll(/--[\w-]+:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map(x => hexa(x[1]))]);
  return SUELTOS.flatMap(f => { const t = m.get(f) ?? fs.readFileSync(path.join(RAIZ, f), 'utf8'); return [...new Set([...t.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgb\([\d, ]+\)/gi)].map(x => x[0]))].filter(c => !suyos.has(hexa(c))).map(c => `${f}: ${c} no es un color de la app`); });
}
GUARDIANES.push(['voto-tinta', 'el correo y las tarjetas usan los colores de la app', tinta, m => m.set('app:index', m.get('app:index').replaceAll('#F3F3F4', '#F0EDE8'))]);
export async function revisar() {
  const m = mundo(), r = [];
  for (const [nombre, cuida, guardian, cebo, conCebo] of GUARDIANES) {
    let mal = await guardian(m); if (!mal.length) { const copia = new Map(m); let caza; if (conCebo) caza = await conCebo(); else { cebo(copia); caza = await guardian(copia); } if (!caza.length) mal = ['está ciego: no cazó su propio cebo']; }
    r.push({ nombre, cuida, mal });
  }
  return r;
}
if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) {
  if (process.argv.includes('--revisado')) fs.writeFileSync(path.join(RAIZ, TAPADO), `${JSON.stringify(tapado(mundo()), null, 1)}\n`);
  const r = await revisar(); let n = 0;
  for (const { nombre, cuida, mal } of r) { console.log(`${mal.length ? 'MAL  ' : 'bien '} [${nombre}] ${cuida}`); for (const x of mal) { n++; console.log(`        ${x}`); } }
  console.log(n ? `\n${n} cosas por arreglar` : `\nGUARDIANES OK (${r.length})`); process.exitCode = n ? 1 : 0;
}
