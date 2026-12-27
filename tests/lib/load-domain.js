// Domain function loader for unit tests.
//
// Pure functions live in index.html — no module boundary. To unit test them
// without rebuilding the app, this loader:
//   1. Reads index.html
//   2. Concatenates the contents of all <script> blocks
//   3. Extracts named function declarations by walking braces (skips strings
//      and comments — does not parse regex literals)
//   4. Wraps them in an IIFE that exposes injected globals as `let` bindings,
//      so the extracted functions resolve free variables (FESTIVAL_BUFFER,
//      FESTIVAL_TRANSPORT, FESTIVAL_CONFIG, _activeFestId, DEFAULT_DURATION_MIN)
//      against the test-controlled sandbox.
//
// Hoisting handles cross-function references inside the wrapper, so the
// declaration order does not matter. The production code stays single-file.
//
// The worker-template copies of venueTravelMins/travelMins live inside backtick
// strings further down in the file; the extractor walks matches in document
// order and returns the first one, which is always the main-thread version.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const INDEX = path.join(ROOT, 'index.html');
const MAIN = path.join(ROOT, 'src', 'main.js');
const STORAGE = path.join(ROOT, 'src', 'storage', 'storage.js');
const DOMAIN = ['time', 'film', 'schedule', 'festival']
  .map(m => path.join(ROOT, 'src', 'domain', `${m}.js`));
// QA de dominio del planeador (5 jul 2026): getSuggestions vive en
// src/view/agenda.js. Se concatena para poder extraerla y testearla con deps
// inyectadas (savedAgenda/watchlist/FILMS/etc. van como globals en cada test).
const AGENDA = path.join(ROOT, 'src', 'view', 'agenda.js');
// view/helpers.js: vcfg/venueMatches/venueSelLabel — el predicado del filtro de
// lugar (nivel de ciudad, 5 ago 2026). Puro sobre FESTIVAL_CONFIG inyectado.
const VHELPERS = path.join(ROOT, 'src', 'view', 'helpers.js');
// src/config.js — helpers puros de configuración (countryName,
// festivalLocationLabel). Va al FINAL por el mismo motivo que agenda: solo se le
// piden fns que no existen en los otros archivos, así no ensombrece nada.
const CONFIG = path.join(ROOT, 'src', 'config.js');
// src/view/components.js — helpers puros de presentación (_sortFestivals,
// _classifyFestival). Al final, como config: solo se le piden fns propias.
const COMPONENTS = path.join(ROOT, 'src', 'view', 'components.js');

// p8 Step 0: el código de la app se movió de los <script> inline de index.html
// a src/main.js (módulo). readScripts concatena los scripts inline restantes
// (Sentry, splash) + main.js (raw) para que extractFunction encuentre las fns.
// p8 Step 3: el adapter `storage` se movió a src/storage/storage.js. Se concatena
// también — extractObject('storage') matchea `const storage={` dentro de
// `export const storage={` (el match arranca en `const`, sin el `export`).
// p8 Step 5: las 24 fns puras + venueTravelMins/travelMins se movieron a
// src/domain/*.js. Se concatenan — extractFunction matchea `function NAME(`
// dentro de `export function NAME(`. Los imports ESM se ignoran (extractFunction
// solo extrae bodies por nombre; los deps se inyectan como globals en cada test).
function readScripts() {
  const html = fs.readFileSync(INDEX, 'utf8');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1])
    .join('\n');
  const main = fs.existsSync(MAIN) ? fs.readFileSync(MAIN, 'utf8') : '';
  const storageSrc = fs.existsSync(STORAGE) ? fs.readFileSync(STORAGE, 'utf8') : '';
  const domainSrc = DOMAIN.filter(fs.existsSync).map(f => fs.readFileSync(f, 'utf8')).join('\n');
  const agendaSrc = fs.existsSync(AGENDA) ? fs.readFileSync(AGENDA, 'utf8') : '';
  const vhelpersSrc = fs.existsSync(VHELPERS) ? fs.readFileSync(VHELPERS, 'utf8') : '';
  const configSrc = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : '';
  const compSrc = fs.existsSync(COMPONENTS) ? fs.readFileSync(COMPONENTS, 'utf8') : '';
  // domainSrc ANTES de main: las fns de dominio (main-thread, src/domain/) deben
  // matchearse antes que las COPIAS worker-local (en backtick strings dentro de
  // main.js, ej. `function simNow(){return SIM_TIME...}`). extractFunction
  // devuelve el primer match en orden de documento → la versión main-thread.
  // agendaSrc al FINAL: solo se piden de ahí fns que no existen en otros archivos
  // (getSuggestions) — sin riesgo de shadowing.
  return inline + '\n' + domainSrc + '\n' + main + '\n' + storageSrc + '\n' + agendaSrc + '\n' + vhelpersSrc + '\n' + configSrc + '\n' + compSrc;
}

// Returns the source of `function NAME(...) { ... }` from `source`, or null.
// Walks braces while skipping strings ("", '', ``) and comments (// /**/).
// Does NOT detect regex literals; callers should not ask for functions whose
// body contains regex literals with unbalanced braces.
function extractFunction(source, name) {
  const re = new RegExp(`\\bfunction\\s+${name}\\s*\\(`, 'g');
  let m;
  while ((m = re.exec(source)) !== null) {
    const start = m.index;
    // Skip the param list
    let i = source.indexOf('(', start);
    let parens = 1;
    i++;
    while (i < source.length && parens > 0) {
      const c = source[i];
      if (c === '(') parens++;
      else if (c === ')') parens--;
      i++;
    }
    // Find the body `{`
    while (i < source.length && source[i] !== '{') i++;
    if (i >= source.length) continue;
    let depth = 0;
    while (i < source.length) {
      const c = source[i], n = source[i + 1];
      if (c === '/' && n === '*') {
        i += 2;
        while (i < source.length - 1 && !(source[i] === '*' && source[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (c === '/' && n === '/') {
        while (i < source.length && source[i] !== '\n') i++;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') {
        const q = c;
        i++;
        while (i < source.length) {
          if (source[i] === '\\') { i += 2; continue; }
          if (source[i] === q) { i++; break; }
          i++;
        }
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return source.slice(start, i + 1);
      }
      i++;
    }
  }
  return null;
}

// Returns the source of `const NAME = { ... };` from `source`, or null.
// Walks braces from the opening `{` after `=` while skipping strings and
// comments. Captures the trailing `;` if present.
// Same caveats as extractFunction: does NOT detect regex literals; callers
// should not ask for objects whose body contains regex with unbalanced braces.
function extractObject(source, name) {
  const re = new RegExp(`\\bconst\\s+${name}\\s*=\\s*\\{`);
  const m = source.match(re);
  if (!m) return null;
  const start = m.index;
  let i = start + m[0].length - 1; // points to '{'
  let depth = 0;
  while (i < source.length) {
    const c = source[i], n = source[i + 1];
    if (c === '/' && n === '*') {
      i += 2;
      while (i < source.length - 1 && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '/' && n === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      i++;
      while (i < source.length) {
        if (source[i] === '\\') { i += 2; continue; }
        if (source[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        let end = i + 1;
        // Capture optional trailing `;`
        while (end < source.length && /\s/.test(source[end])) end++;
        if (source[end] === ';') end++;
        return source.slice(start, end);
      }
    }
    i++;
  }
  return null;
}

const DEFAULT_FNS = [
  'toMin', 'minToStr', 'parseDur', 'durEstimada', '_cutSalida', 'blockDuration', 'effectiveDuration', 'durationForTravel', 'screeningEndDate',
  'screeningEndMin', 'screeningEnded', 'screeningNow', 'abiertaFase',
  '_resolveVenue', '_lugar', 'mismaSede', 'otraCiudad', 'venueTravelMins', 'travelMins',
  'screensConflict', 'verifyPlan', '_cityOf', // helper local de schedule.js (kind 'ciudad')
  'funcionMovida',    // la función viva a la que se movió una entrada — la fase de Mi Plan la usa
  'sameEntry',        // dueño de la identidad de entrada — verifyPlan lo usa para 'duplicado'
  // Fase 2 — festival phase helpers
  'seCalifica', 'obrasDe', '_endedStats', 'effectiveWatched', 'festivalRecap', '_classifyTodayScreenings', '_gapSuggestion', '_getFestivalPhase',
  // Fase 3 — temporal subsystem
  '_festDate', 'simNow', '_tzOffsetMin', '_festNow', '_festNowMin', 'simTodayStr', 'festivalEnded', 'screeningPassed', 'dayFullyPassed',
  // Fase 4 — schedule planning
  'isScreeningBlocked', 'screeningPlannable', 'plannableScreens', '_djb2', '_titleSeed', '_mulberry32',
  'shuffle', 'scoreFilm', 'sortScreensByStrategy', 'computeScenarios',
];

// Constantes de config que el dominio lee como libres. Se LEEN de src/config.js,
// no se copian: si acá viviera un 30 a mano y config cambiara a 25, los tests
// seguirían verdes midiendo un número que la app ya no usa. Un test que afirma
// una constante tiene que afirmar LA constante.
function configConst(name, fallback) {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8');
    const m = src.match(new RegExp('export const ' + name + '\\s*=\\s*(\\d+)'));
    return m ? Number(m[1]) : fallback;
  } catch { return fallback; }
}

// Ayudantes de módulo que una fn de dominio necesita para evaluar. No son API:
// nadie los pide por nombre, pero sin ellos la fn que los llama tira
// ReferenceError. Agregar `_durMatch` a DEFAULT_FNS no alcanzaba — 60 tests
// pasan su propia lista de `functions` y DEFAULT_FNS no les aplica (4 sep 2026).
const DEPS_INTERNAS = { getSuggestions: ['caida'], explodeScreenings: ['hora24', 'minToStr', 'toMin'], parseDur: ['_durMatch'], durEstimada: ['_durMatch'],
  effectiveWatched: ['vistasDe', 'caida'], vistasDe: ['caida'], festivalRecap: ['recuentoDe', 'caida'], recuentoDe: ['caida'],
  planRecap: ['caida'], _getFestivalPhase: ['caida', 'nowMinDe', 'screeningNow', 'screeningEnded', 'screeningEndMin', 'effectiveDuration', 'blockDuration', '_festDate', 'simNow'], loQueDesplaza: ['caida'], verifyPlan: ['caida'],
  _gapSuggestion: ['screeningPlannable', 'isScreeningBlocked', 'loQueDesplaza', 'screensConflict', 'caida'] };

function loadDomain(opts = {}) {
  const globals = { FESTIVAL_QA_MIN: configConst('FESTIVAL_QA_MIN', 30), FESTIVAL_BUFFER: configConst('FESTIVAL_BUFFER', 15),
    prioritized: new Set(), watchlist: new Set(), ...(opts.globals || {}) };
  const pedidas = opts.functions || DEFAULT_FNS;
  // se arrastran las deps internas de lo pedido, sin duplicar ni reordenar
  const _extra = [...new Set(pedidas.flatMap(n => DEPS_INTERNAS[n] || []))].filter(n => !pedidas.includes(n));
  const fns = _extra.length ? [..._extra, ...pedidas] : pedidas;
  const objects = opts.objects || [];
  const source = readScripts();

  // Functions whose names appear in `globals` are OVERRIDDEN by the global —
  // skip the function declaration to avoid `Identifier already declared`.
  // The let binding from globalDecls wins; functions referencing the name
  // resolve to the stub via closure.
  const fnsToDeclare = fns.filter(name => !(name in globals));

  const fnDeclarations = fnsToDeclare.map(name => {
    const fn = extractFunction(source, name);
    if (!fn) throw new Error(`Function not found in index.html: ${name}`);
    return fn;
  }).join('\n\n');

  const objDeclarations = objects.map(name => {
    const obj = extractObject(source, name);
    if (!obj) throw new Error(`Object not found in index.html: ${name}`);
    return obj;
  }).join('\n\n');

  const declarations = fnDeclarations + (objDeclarations ? '\n\n' + objDeclarations : '');

  const globalDecls = Object.keys(globals)
    .map(k => `let ${k} = __g[${JSON.stringify(k)}];`)
    .join('\n');

  const returnNames = [...new Set([...pedidas, ...objects])];
  const returnObj = '{' + returnNames.join(', ') + '}';
  const src = `(function (__g) {\n${globalDecls}\n${declarations}\nreturn ${returnObj};\n})`;

  // eslint-disable-next-line no-eval
  const factory = eval(src);
  return factory(globals);
}

module.exports = { loadDomain, extractFunction, extractObject };
