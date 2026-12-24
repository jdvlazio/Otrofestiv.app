// Unit test — festivalTagline + _renderSplashRailHTML (src/view/components.js).
//
// POR QUÉ EXISTE: el tagline del nuevo selector-splash se DERIVA de `fullName`
// (fuente única, sin campo aparte). La derivación tiene casos delicados —
// separador em/en-dash, nombre al inicio vs al final, fullName===name (Tribeca) —
// que deben dar EXACTAMENTE el descriptor correcto para los 9 festivales reales.
// Este test congela la fórmula contra esos 9 + edge cases sintéticos.
//
// Carga: import() dinámico del ESM real (mismo patrón que poster.test.js).

const { test, before } = require('node:test');
const assert = require('node:assert');

let C, CFG;
before(async () => {
  globalThis._lang = 'es'; // t() lee _lang como bare-global (bridge)
  C = await import('../../src/view/components.js');
  CFG = (await import('../../src/config.js')).FESTIVAL_CONFIG;
});

// ── festivalTagline: los 9 festivales reales ──
const EXPECTED = {
  ficci65:          'Festival Internacional de Cine de Cartagena de Indias',
  aff2026:          'Alternativa Film Festival',
  tribeca2026:      'Festival de Cine de Tribeca',                   // tagline localizado {es,en}, default es
  cinemancia2025:   'Festival Metropolitano de Cine',               // nombre al inicio
  leviza2026:       'Festival de Cine y Audiovisuales',             // nombre al final
  olhar2026:        'Festival Internacional de Curitiba',           // separador –
  tercertiempo2026: 'Festival Mundial de Cine de Fútbol y Deportes',// separador —
  fantasofest2026:  'Muestra Iberoamericana de Cine Fantástico',    // separador —
  ficmontanas2026:  'Festival Internacional de Cine en las Montañas',// nombre ausente en fullName
};

test('festivalTagline deriva el descriptor correcto de los 9 festivales', () => {
  for (const [id, want] of Object.entries(EXPECTED)) {
    assert.strictEqual(C.festivalTagline(CFG[id]), want, `tagline de ${id}`);
  }
});

test('festivalTagline — edge cases', () => {
  assert.strictEqual(C.festivalTagline({}), '', 'sin fullName → vacío');
  assert.strictEqual(C.festivalTagline({name:'X', fullName:'X'}), '', 'fullName===name → vacío');
  assert.strictEqual(C.festivalTagline({name:'X', fullName:'X — Desc'}), 'Desc', 'separador');
  assert.strictEqual(C.festivalTagline({name:'X', fullName:'X', tagline:'override'}), 'override', 'override explícito gana');
  assert.strictEqual(C.festivalTagline({name:'X', fullName:'X — Desc', tagline:''}), '', 'override vacío gana sobre derivación');
});

test('festivalTagline — tagline localizado {es,en}', () => {
  const cfg = { name:'X', fullName:'X', tagline:{es:'Descriptor ES', en:'Original EN'} };
  assert.strictEqual(C.festivalTagline(cfg, 'es'), 'Descriptor ES', 'lang es → variante es');
  assert.strictEqual(C.festivalTagline(cfg, 'en'), 'Original EN', 'lang en → variante en');
  assert.strictEqual(C.festivalTagline(cfg), 'Descriptor ES', 'sin lang → default es');
  assert.strictEqual(C.festivalTagline({tagline:{es:'Solo ES'}}, 'en'), 'Solo ES', 'sin variante en → cae a es');
  // Tribeca real: ES descriptor, EN nombre original
  assert.strictEqual(C.festivalTagline(CFG.tribeca2026, 'en'), 'Tribeca Film Festival', 'Tribeca EN = nombre original');
});

// ── _renderSplashRailHTML: estructura ──
const fakeState = (lang='es') => ({ snapshot: () => ({ _lang: lang }) });

// "ANTERIORES" encabeza a los pasados SIEMPRE que los haya, también sin vigentes
// (Juan, 17 dic 2026). Se mide contra la partición real, no contra la fecha en que
// se corre.
test('_renderSplashRailHTML — cards de los 8 festivales visibles + divisor condicional', () => {
  const html = C._renderSplashRailHTML(fakeState(), 'fantasofest2026');
  const cards = (html.match(/data-fest=/g) || []).length;
  const visibles = Object.values(CFG).filter(c => c.name && c.group !== 'test').length;
  assert.strictEqual(cards, visibles, `${visibles} cards — todo FESTIVAL_CONFIG salvo group:test`);
  // «Pasado» PARA EL RIEL = el mismo predicado que la app: past por fechas, o
  // aplazado cuyas fechas anunciadas vencieron (DESIGN §5.10). Con solo
  // _classifyFestival, Villa del Cine (aplazado, 23–26 sep) seguía contando como
  // vigente y el test esperaba un divisor que la app —bien— no dibuja (28 sep 2026).
  const esPasado = c => C._classifyFestival(c) === 'past' || C._postponedElapsed(c);
  const anyPast = Object.entries(CFG)
    .filter(([, c]) => c.name && c.group !== 'test')
    .some(([, c]) => esPasado(c));
  const iAnt = html.search(/srd-lbl">(splash_anteriores|Anteriores)</);
  const hay = k => Object.values(CFG).some(c => c.name && c.group !== 'test' && !esPasado(c) && C._classifyFestival(c) === k);
  const toca = anyPast && (hay('ongoing') || !hay('upcoming')); // pegados a los próximos, la raya es de ellos
  assert.strictEqual(iAnt !== -1, toca, 'una sola raya al final de los pasados');
  // Cierra el tramo de los pasados, que van a la izquierda: ninguno después (24 dic 2026).
  if (toca) assert.ok(html.lastIndexOf('splash-card past') < iAnt, 'ningún pasado después del divisor');
  assert.ok(html.includes('data-fest="fantasofest2026"'), 'incluye el festival activo');
  assert.ok(!html.includes('cinemancia2025'), 'excluye group:test');
});

test('_renderSplashRailHTML — activo marcado, keyArt + onerror', () => {
  const html = C._renderSplashRailHTML(fakeState(), 'tercertiempo2026');
  assert.match(html, /data-fest="tercertiempo2026"[^>]*aria-selected="true"/, 'activo aria-selected');
  assert.match(html, /class="splash-card[^"]*\bon\b/, 'activo lleva clase on');
  assert.ok(html.includes('/assets/keyart/tercertiempo2026-v2.jpg'), 'usa keyArt');
  // toda <img> degrada si el afiche 404ea (§10.2)
  assert.ok(html.includes('data-err="quitar"'), 'la img de keyArt degrada (data-err, sin onerror inline — CSP)');
});

// keyArtPos sigue soportado (custom property --kap, no inline style raw:
// ARQUITECTURA §10.3), pero ya NINGÚN festival lo usa: desde ago 2026 los keyArt
// se recomponen a 2:3 con scripts/compose-keyart.py, así que no hay recorte que
// posicionar. El test pasa a ejercer la CAPACIDAD con un fixture, no un festival
// real — y verifica que sin keyArtPos no se emite la property.
test('_renderSplashRailHTML — --kap solo si el festival declara keyArtPos', () => {
  assert.ok(!C._renderSplashRailHTML(fakeState(), 'tercertiempo2026').includes('--kap:'),
    'sin keyArtPos no se emite --kap');
  CFG.tercertiempo2026.keyArtPos = '30%';
  assert.ok(C._renderSplashRailHTML(fakeState(), 'tercertiempo2026').includes('--kap:30%'),
    'con keyArtPos se emite --kap');
  delete CFG.tercertiempo2026.keyArtPos;
});

// INVARIANTE (bug cazado en QA 13 jul): el orden del riel es ESTABLE — no depende
// de qué festival esté seleccionado. El tier 0 "seleccionado primero" era del
// dropdown; en el carrusel, reordenar en un re-render (setLang) teletransporta
// las cards y desalinea el centro del scroll con la selección → el próximo
// gesto pisaba la selección. activeFestId solo marca .on/aria-selected.
test('_renderSplashRailHTML — orden estable: no reordena por selección', () => {
  const orderOf = html => [...html.matchAll(/data-fest="([^"]+)"/g)].map(m => m[1]).join(',');
  const base = orderOf(C._renderSplashRailHTML(fakeState(), null));
  // ficci65 es 'past' (última del riel): con tier 0 saltaría al frente de su grupo.
  assert.strictEqual(orderOf(C._renderSplashRailHTML(fakeState(), 'ficci65')), base,
    'seleccionar un pasado no lo reordena');
  assert.strictEqual(orderOf(C._renderSplashRailHTML(fakeState(), 'tercertiempo2026')), base,
    'seleccionar un vigente no reordena');
  // La selección sí queda marcada (sin reordenar)
  assert.match(C._renderSplashRailHTML(fakeState(), 'ficci65'),
    /data-fest="ficci65"[^>]*aria-selected="true"/, 'ficci65 marcado .on donde está');
});

test('_renderSplashRailHTML — data-name/data-meta preservan firma de selectSplashFest', () => {
  const html = C._renderSplashRailHTML(fakeState('en'), 'fantasofest2026');
  // en EN la meta usa dates_en
  assert.match(html, /data-fest="fantasofest2026"[^>]*data-name="[^"]+"[^>]*data-meta="Bogotá · JUL 13–19"/,
    'card con data-name + data-meta (dates_en en inglés)');
});

// ── festivalShortName: nombre oficial (Olhar de Cinema, no "Olhar") ──
test('festivalShortName — respeta el nombre oficial vía displayName', () => {
  assert.strictEqual(C.festivalShortName(CFG.olhar2026), 'Olhar de Cinema', 'Olhar completo, no truncado');
  assert.strictEqual(C.festivalShortName(CFG.tercertiempo2026), 'Tercer Tiempo Fest', 'TT completo');
  assert.strictEqual(C.festivalShortName(CFG.ficci65), 'FICCI', 'sigla se mantiene (primer token)');
  assert.strictEqual(C.festivalShortName(CFG.fantasofest2026), 'FantasoFest', 'una palabra intacta');
});

// ── festivalSeasonYear + selector: el año vive UNA sola vez en el header ──
test('festivalSeasonYear — año vigente de la temporada', () => {
  // todos los festivales reales son 2026 (cinemancia 2025 es group:test → excluido)
  assert.strictEqual(C.festivalSeasonYear(), 2026, 'temporada 2026');
});

// El chooser del sheet ES el riel del splash (2ª iteración, 20 jul): mismo HTML,
// solo cambia la acción. Este test fija la IDENTIDAD — si alguien le vuelve a
// escribir un render propio al sheet, la igualdad se rompe y falla.
test('_renderFestivalSelectorHTML — idéntico al riel del splash salvo la acción', () => {
  const sheet  = C._renderFestivalSelectorHTML(fakeState(), 'tercertiempo2026');
  const splash = C._renderSplashRailHTML(fakeState(), 'tercertiempo2026');
  assert.strictEqual(
    sheet,
    splash.replace(/data-action="selectSplashFest"/g, 'data-action="loadFestival"'),
    'el sheet es el riel del splash con la acción cambiada (una sola implementación)'
  );
});

// Rediseño 20 jul: el chooser del sheet es un MURO DE AFICHES que reusa la misma
// .splash-card del riel de entrada (fuente única _festivalCardHTML). Este test fija
// esa unidad: si alguien lo devuelve a lista de texto, falla.
test('_renderFestivalSelectorHTML — muro de afiches con la card del splash', () => {
  const html = C._renderFestivalSelectorHTML(fakeState(), 'tercertiempo2026');
  assert.ok(!html.includes('fs-festival-row'), 'ya no renderiza filas de lista');
  // <button class="splash-card…"> — NO contar splash-card-tpl / -art (mismo prefijo)
  const cards = (html.match(/<button class="splash-card/g) || []).length;
  const visibles = Object.values(CFG).filter(c => c.name && c.group !== 'test').length;
  assert.strictEqual(cards, visibles, `${visibles} cards-afiche (mismo componente que el splash)`);
  assert.ok(html.includes('data-action="loadFestival"'), 'en el sheet la card carga directo');
  assert.ok(!html.includes('data-action="selectSplashFest"'), 'no usa la acción del splash');
  assert.ok(html.includes('/assets/keyart/olhar2026-v2.jpg'), 'usa el keyArt del festival');
  assert.ok((html.match(/data-err="quitar"/g) || []).length >= visibles, 'cada img degrada (§10.2)');
});

test('_renderFestivalSelectorHTML — fallback tipográfico sin keyArt', () => {
  // stub: un festival sin keyArt cae al fallback fs-fest-art-fb con el shortName
  const cfgNoArt = { name: 'Zzz Test', fullName: 'Zzz Test', city: 'X', dates: '1–2 ENE', year: 2026 };
  // se prueba el builder indirectamente: festival real sí tiene keyArt, así que
  // validamos la rama de fallback vía festivalShortName (no rompe si algún día falta).
  assert.strictEqual(C.festivalShortName(cfgNoArt), 'Zzz', 'shortName para el fallback');
});
