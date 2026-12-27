// @ts-check
// plan-sync.spec.js — el plan guardado se re-deriva del catálogo al hidratar.
//
// Bug real (captura de Juan, 31 jul 2026): plan de FINCA guardado ANTES del
// anclaje de función. Las entradas eran copias congeladas sin _slotDur y Mi Plan
// calculaba sobre ellas: "18:05" de fin para Mi casa es su casa y "Q&A · tenés
// ~115 min" — donde el catálogo vivo dice "19:51" y "~9 min". El planificador
// estaba bien; la persistencia servía datos de otro momento.
//
// La corrección es de puerta: loadFestival (tras sellar slots y avisos) y
// _applyCloudRow re-derivan cada entrada de su función viva vía
// syncScheduleWithCatalog. Este test escribe EL PLAN DE LA CAPTURA en
// localStorage y recarga por el camino real de producción.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');

test('PS01 — el plan congelado pre-anclaje sale del hydrate con la verdad del catálogo', async ({ page }) => {
  await enterFestival(page, 'finca2026', '2026-08-13T10:00');
  const r = await page.evaluate(async () => {
    // El plan de la captura: copias congeladas de ANTES del anclaje (sin _slot*)
    const congelada = t => {
      const f = FILMS.find(fi => fi.title === t && fi.day === '2026-08-13');
      const c = { ...f, _title: f.title };
      delete c._slotKey; delete c._slotDur; delete c._slotMin;
      return c;
    };
    localStorage.setItem('finca2026_saved', JSON.stringify({ scenarioIdx: 0, schedule: [
      congelada('Propiedad privada prohibido pasar'),
      congelada('Mi casa es su casa'),
      congelada('Ziki'),
    ]}));
    // Recarga por el camino real: loadFestival → loadState (hydrate) → sync
    await loadFestival('finca2026');
    _simTime = '2026-08-13T10:00';
    const jueves = DAY_KEYS.indexOf('2026-08-13');
    activeMiPlanDay = jueves >= 0 ? jueves : 0;
    switchMainNav('mnav-miplan'); showAgView();
    return savedAgenda.schedule.map(s => ({ t: s._title.slice(0, 12), slotDur: s._slotDur || null }));
  });
  // el dato: las entradas hidratadas heredaron el anclaje vivo
  expect(r).toEqual([
    { t: 'Propiedad pr', slotDur: 111 },
    { t: 'Mi casa es s', slotDur: 111 },
    { t: 'Ziki', slotDur: 91 },
  ]);
  // la UI: fines de bloque correctos y el aviso de Q&A con el hueco REAL
  await page.waitForSelector('.mplan-row', { timeout: 8000 });
  const ui = await page.evaluate(() => ({
    // La línea dice «hasta HH:MM» (revisión de UX Writer, 16 ago): la fila
    // mostraba dos horas sin decir cuál era cuál. Se extrae la HORA, que es lo
    // que este test mide — que el fin sea el del BLOQUE, no el de la obra.
    fines: [...document.querySelectorAll('.mplan-row .mplan-t2')].map(e => (e.textContent.match(/\d{1,2}:\d{2}/) || [''])[0]),
    avisos: [...document.querySelectorAll('.mplan-warn-row')].map(w => w.textContent.trim()),
  }));
  expect(ui.fines).toEqual(['19:51', '19:51', '22:01']);
  expect(ui.avisos.join(' ')).toMatch(/~9 min/);
  expect(ui.avisos.join(' ')).not.toMatch(/115/);
});

// PS02 — la corrección de la nube: un plan viejo que llega por _applyCloudRow
// (boot con sesión / Realtime) también se re-deriva. Mismo contrato, otra puerta.
test('PS02 — el plan que llega de la nube también se normaliza contra el catálogo', async ({ page }) => {
  await enterFestival(page, 'finca2026', '2026-08-13T10:00');
  const r = await page.evaluate(() => {
    const f = FILMS.find(fi => fi.title === 'Ziki' && fi.day === '2026-08-13');
    const vieja = { ...f, _title: f.title, duration: '2 min' };
    delete vieja._slotKey; delete vieja._slotDur; delete vieja._slotMin;
    _applyCloudRow({ saved_agenda: { scenarioIdx: 0, schedule: [vieja] } }, { wholesale: true });
    const e = savedAgenda.schedule[0];
    return { dur: e.duration, slotDur: e._slotDur || null };
  });
  expect(r.dur).toBe('12 min');
  expect(r.slotDur).toBe(91);
});

// PS03 — el calendario exportado dice la verdad del bloque
// exportICS calculaba DTEND con parseInt(duration)||90: una obra anclada de
// 5 min exportaba "18:00→18:05" al calendario del teléfono — la mentira de la
// captura del 31 jul, fugada al ICS. Ahora DTEND sale de blockDuration (19:51).
test('PS03 — el ICS exporta el fin del BLOQUE para una obra anclada', async ({ page }) => {
  await enterFestival(page, 'finca2026', '2026-08-13T10:00');
  const ics = await page.evaluate(async () => {
    const f = FILMS.find(fi => fi.title === 'Mi casa es su casa' && fi.day === '2026-08-13');
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
    // capturar el blob del download (camino web) sin descargar nada
    let captured = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { captured = b; return orig(b); };
    await exportICS('todo');  // premisa explícita: este test quiere el ARCHIVO. Desde que exportar puede PREGUNTAR (PS11/PS12), un exportICS() pelado en la 2ª corrida de la misma sesión se topa con el modal y no produce nada.
    URL.createObjectURL = orig;
    return captured ? await captured.text() : null;
  });
  expect(ics).toContain('BEGIN:VEVENT');
  // 18:00 -03:00 = 21:00Z; fin del bloque 19:51 -03:00 = 22:51Z (obra suelta diría 21:05Z)
  expect(ics).toContain('DTSTART:20260813T210000Z');
  expect(ics).toContain('DTEND:20260813T225100Z');
});

// PS05 — el calendario dice los minutos que reserva, y Avisos por qué
// Auditoría 4 sep 2026: una actividad sin duración publicada exportaba un evento
// de 90 minutos —el relleno de DEFAULT_DURATION_MIN— con la duración EN BLANCO:
// la descripción terminaba colgando en « - » mientras bloqueaba 90 minutos reales.
// El DTEND no cambia (un evento necesita un fin): cambia que lo diga, con la `~`
// de siempre. El POR QUÉ vive en Avisos, en la ficha, que es donde se decide
// (decisión de Juan, 4 sep) — eso lo mide T171.
test('PS05 — el ICS dice los minutos que reserva cuando la duración no está publicada', async ({ page }) => {
  await enterFestival(page, 'cinemancia2026', '2026-09-09T15:00');
  const r = await page.evaluate(async () => {
    const capturar = async (f) => {
      state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
      let cap = null;
      const orig = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { cap = b; return orig(b); };
      await exportICS('todo');  // premisa explícita: este test quiere el ARCHIVO. Desde que exportar puede PREGUNTAR (PS11/PS12), un exportICS() pelado en la 2ª corrida de la misma sesión se topa con el modal y no produce nada.
      URL.createObjectURL = orig;
      return cap ? await cap.text() : null;
    };
    const sin = FILMS.find(x => !x._cancelled && x.day && x.time && !x.duration);
    const con = FILMS.find(x => !x._cancelled && x.day && x.time && x.duration);
    return { sinDur: sin ? { obra: sin.title.slice(0, 30), ics: await capturar(sin) } : null,
             conDur: con ? { obra: con.title.slice(0, 30), dur: con.duration, ics: await capturar(con) } : null };
  });

  expect(r.sinDur, 'Cinemancia tiene la actividad sin duración del censo').not.toBeNull();
  const desc = (r.sinDur.ics.match(/^DESCRIPTION:.*$/m) || [''])[0];
  expect(desc, `dice los minutos que bloquea (dice: ${desc})`).toContain('90 min');
  expect(desc, 'marcados como estimados con la `~` de siempre').toContain('~90');
  expect(desc.trim(), 'y ya no termina colgando en « - »').not.toMatch(/-\s*$/);

  // control: con duración publicada, ni tilde ni invento — sale el dato tal cual
  expect(r.conDur, 'y hay obras con duración').not.toBeNull();
  const desc2 = (r.conDur.ics.match(/^DESCRIPTION:.*$/m) || [''])[0];
  expect(desc2, `«${r.conDur.obra}» sale con su duración real (dice: ${desc2})`).toContain(r.conDur.dur);
  expect(desc2, 'sin marca de estimación').not.toContain('~');
});

// ── PS06 — el calendario conserva las comas del título ───────────────────────
// Auditoría 4 sep 2026: `clean()` reemplazaba por un espacio la coma, el punto y
// coma, el salto de línea y la barra invertida. «Ni un minuto de silencio, toda
// una vida de búsqueda» llegaba al calendario del teléfono como «Ni un minuto de
// silencio  toda una vida de búsqueda», partido y con doble espacio. Medido: 39
// obras en 12 festivales llevan alguno de esos caracteres.
//
// El RFC 5545 §3.3.11 pide ESCAPARLOS (`\,`), no borrarlos: el valor sigue siendo
// uno solo y el título llega entero.
//
// Se afirma: (1) el título con coma sobrevive al viaje —se desescapa al que era—;
// (2) la coma va escapada, no cruda, que es lo que haría que un parser partiera
// el valor; (3) control: un título SIN coma no gana barras de la nada.
test('PS06 — el ICS escapa la coma en vez de borrarla', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await page.evaluate(async () => {
    const capturar = async (f) => {
      state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: f.title }] });
      let cap = null;
      const orig = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { cap = b; return orig(b); };
      await exportICS('todo');  // premisa explícita: este test quiere el ARCHIVO. Desde que exportar puede PREGUNTAR (PS11/PS12), un exportICS() pelado en la 2ª corrida de la misma sesión se topa con el modal y no produce nada.
      URL.createObjectURL = orig;
      return cap ? await cap.text() : null;
    };
    const conComa = FILMS.find(x => !x._cancelled && x.day && x.time && /,/.test(x.title));
    const sinComa = FILMS.find(x => !x._cancelled && x.day && x.time && !/[,;\\]/.test(x.title));
    return { conComa: conComa ? { titulo: conComa.title, ics: await capturar(conComa) } : null,
             sinComa: sinComa ? { titulo: sinComa.title, ics: await capturar(sinComa) } : null };
  });

  expect(r.conComa, 'FICDEH tiene títulos con coma — 5 de los 39 del censo').not.toBeNull();
  const linea = (r.conComa.ics.match(/^SUMMARY:.*$/m) || [''])[0];

  // 1 · el título vuelve a ser el que era al desescapar
  const desescapado = linea.replace(/^SUMMARY:/, '')
    .replace(/\\n/g, '\n').replace(/\\([,;])/g, '$1').replace(/\\\\/g, '\\');
  expect(desescapado, `«${r.conComa.titulo}» llega entero (línea: ${linea})`).toBe(r.conComa.titulo);

  // 2 · y la coma viaja ESCAPADA: cruda, un parser partiría el valor en dos
  expect(linea, 'la coma va escapada').toContain('\\,');
  expect(linea.replace(/\\,/g, ''), 'y no queda ninguna coma cruda suelta').not.toContain(',');

  // 3 · control: sin coma no aparecen barras de la nada
  expect(r.sinComa, 'y hay títulos sin coma').not.toBeNull();
  const linea2 = (r.sinComa.ics.match(/^SUMMARY:.*$/m) || [''])[0];
  expect(linea2, `«${r.sinComa.titulo}» sale tal cual`).toBe('SUMMARY:' + r.sinComa.titulo);

  // 4 · el punto y coma y la barra invertida. NINGÚN título del catálogo los trae
  // (medido: 0 de 2.246), así que el caso se construye — sin él, escapar solo la
  // coma pasaba el test y el día que un festival publique un título con `;` se
  // partiría el evento en silencio.
  const raro = await page.evaluate(async () => {
    const f = FILMS.find(x => !x._cancelled && x.day && x.time);
    const titulo = 'Uno; dos, tres \\ cuatro';
    state.set('savedAgenda', { scenarioIdx: 0, schedule: [{ ...f, _title: titulo, title: titulo }] });
    let cap = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { cap = b; return orig(b); };
    await exportICS('todo');  // premisa explícita: este test quiere el ARCHIVO. Desde que exportar puede PREGUNTAR (PS11/PS12), un exportICS() pelado en la 2ª corrida de la misma sesión se topa con el modal y no produce nada.
    URL.createObjectURL = orig;
    return { titulo, ics: cap ? await cap.text() : null };
  });
  const l3 = (raro.ics.match(/^SUMMARY:.*$/m) || [''])[0];
  const vuelta = l3.replace(/^SUMMARY:/, '')
    .replace(/\\n/g, '\n').replace(/\\([,;])/g, '$1').replace(/\\\\/g, '\\');
  expect(vuelta, `«${raro.titulo}» vuelve entero (línea: ${l3})`).toBe(raro.titulo);
  expect(l3, 'el punto y coma va escapado').toContain('\\;');
  expect(l3, 'y la barra invertida también').toContain('\\\\');
});

// ── PS07 — los afiches del export se cargan, aunque la pantalla ya los mostró ─
// Reporte de Juan (4 sep 2026, FICCI desde iPhone): exportó su festival y los
// pósters no salieron. Reproducido: el canvas EXIGE permiso cruzado —dibujar sin
// él lo contamina y `toBlob` tira excepción, medido—, pero la grilla ya cargó ese
// mismo afiche SIN pedirlo, y la copia guardada no sirve para una petición que sí
// lo pide. Con un póster real de FICCI (TMDB w185): con permiso cruzado falla,
// sin él carga, y con permiso cruzado más una dirección distinta carga. El
// servidor autoriza (manda `access-control-allow-origin: *`); lo que falla es
// reusar la copia vieja.
//
// Se afirma sobre el ARCHIVO producido, no sobre el flujo: cada celda del muro
// tiene la variedad de color de una foto. El mosaico de reemplazo —el que se
// dibuja cuando el afiche no carga— es plano y se distingue por eso.
test('PS07 — el export dibuja los afiches, no sus reemplazos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterFestival(page, 'ficci65');
  const r = await page.evaluate(async () => {
    const b = document.createElement('button'); b.setAttribute('data-action', 'closeCitySheet');
    document.body.appendChild(b); b.click(); b.remove();
    await new Promise(r => setTimeout(r, 500));
    // obras con afiche de OTRO ORIGEN: es el caso reportado y el que fallaba.
    // Anotado y fuera de este arreglo: los 7 afiches incrustados (`data:`) de
    // FICCI tampoco se dibujan, pero por otra razón —cargan perfecto con y sin
    // permiso cruzado, medido 180x270; lo que no los entrega es `getFilmPoster`,
    // el dueño único de qué afiche va—. Ensanchar acá sería tocar ese dueño a
    // ciegas.
    const el = [];
    const vis = new Set();
    for (const f of FILMS) {
      if (f._cancelled || !f.title || vis.has(f.title)) continue;
      if (!/^https?:/i.test(f.poster || '')) continue;
      vis.add(f.title); el.push(f);
      if (el.length === 3) break;
    }
    if (el.length < 3) return { pocas: el.length };
    state.set('watchlist', new Set(el.map(f => f.title)));
    state.set('watched', new Set(el.map(f => f.title)));
    // 1 · la pantalla los pinta PRIMERO, sin permiso cruzado: así queda la copia
    //     que rompía el export. Sin este paso el defecto no se reproduce.
    switchMainNav('mnav-seleccion');
    if (typeof renderAgenda === 'function') renderAgenda();
    await new Promise(r => setTimeout(r, 2500));
    const pintados = [...document.querySelectorAll('img')].filter(i => i.naturalWidth > 0).length;

    let blob = null;
    const origTB = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...a) {
      return origTB.call(this, x => { if (!blob) blob = x; cb(x); }, ...a);
    };
    const bt = document.createElement('button'); bt.setAttribute('data-action', 'shareDiary');
    document.body.appendChild(bt); bt.click(); bt.remove();
    // esperar la SEÑAL (la imagen), no un tiempo fijo: con fuentes y afiches de
    // otro origen el carrusel (#1066) a veces pasaba de los 6 s del reloj viejo.
    for (let i = 0; i < 150 && !blob; i++) await new Promise(r => setTimeout(r, 100));
    HTMLCanvasElement.prototype.toBlob = origTB;
    if (!blob) return { pintados, sinBlob: true, toast: document.getElementById('prio-toast')?.textContent };

    const bmp = await createImageBitmap(blob);
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
    // Geometría del carrusel 4:5 (#1066), pedida a su dueño: no se copia acá.
    const S = await import('/src/controller/story.js');
    const G = S.geometriaGrilla(3), HDR = Math.round(G.y0), GAP = 14;
    const cw = Math.floor(G.cw), ch = Math.round(G.ch);
    const celdas = [];
    for (let i = 0; i < 3; i++) {
      const col = i % G.cols, row = Math.floor(i / G.cols);
      const d = cx.getImageData(Math.round(G.x0 + col * (G.cw + GAP)) + 4, HDR + row * (ch + GAP) + 4, cw - 8, Math.round(ch * 0.6)).data;
      const s = new Set();
      for (let p = 0; p < d.length; p += 4 * 97) s.add(`${d[p]},${d[p + 1]},${d[p + 2]}`);
      celdas.push(s.size);
    }
    return { pintados, dim: [bmp.width, bmp.height], colores: celdas };
  });

  expect(r.pocas, 'FICCI tiene obras con afiche de otro origen').toBeUndefined();
  expect(r.sinBlob, `el export produce su imagen (toast: ${r.toast})`).toBeUndefined();
  expect(r.pintados, 'la pantalla pintó los afiches ANTES — sin eso el defecto no se reproduce')
    .toBeGreaterThan(0);
  // el reemplazo es un degradado plano: mide decenas de colores, no cientos
  for (const [i, n] of r.colores.entries()) {
    expect(n, `la celda ${i} trae un afiche, no su reemplazo (${r.colores.join(', ')} colores)`)
      .toBeGreaterThan(200);
  }
});

// ── PS08 — ninguna línea del .ics pasa de 75 octetos ─────────────────────────
// Auditoría 4 sep 2026: 10 de 53 líneas de un .ics de FICDEH pasaban el límite
// del RFC 5545 §3.1 —hasta 138 octetos el UID de una actividad de nombre largo, y
// 98 un SUMMARY—. Ningún calendario nos lo rechazó (Google y Apple son
// tolerantes), así que es deuda de formato, no un fallo visto; se paga porque el
// estándar es el contrato con un programa que no controlamos.
//
// Se afirma: (1) ninguna línea pasa de 75 octetos; (2) el contenido sobrevive al
// plegado —desplegando se recupera lo que había—; (3) control: el archivo sigue
// teniendo sus propiedades y sus finales de línea CRLF.
test('PS08 — el ICS pliega sus líneas largas sin perder contenido', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const ics = await page.evaluate(async () => {
    // se eligen las obras de TÍTULO más largo: son las que producen líneas largas
    const vis = new Set(); const todas = [];
    for (const f of FILMS) { if (!f._cancelled && f.day && f.time && !vis.has(f.title)) { vis.add(f.title); todas.push(f); } }
    const el = todas.sort((a, b) => b.title.length - a.title.length).slice(0, 5);
    state.set('savedAgenda', { scenarioIdx: 0, schedule: el.map(f => ({ ...f, _title: f.title })) });
    let cap = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { cap = b; return orig(b); };
    await exportICS('todo');  // premisa explícita: este test quiere el ARCHIVO. Desde que exportar puede PREGUNTAR (PS11/PS12), un exportICS() pelado en la 2ª corrida de la misma sesión se topa con el modal y no produce nada.
    URL.createObjectURL = orig;
    return cap ? await cap.text() : null;
  });
  expect(ics, 'el export produce su archivo').toBeTruthy();

  const oct = s => new TextEncoder().encode(s).length;
  const lineas = ics.split('\r\n');
  const largas = lineas.filter(l => oct(l) > 75).map(l => `${oct(l)} octetos: ${l.slice(0, 30)}…`);
  expect(largas, `ninguna línea pasa de 75 octetos — ${largas.slice(0, 3).join(' · ')}`).toHaveLength(0);

  // el contenido sobrevive: al desplegar (quitar CRLF+espacio) vuelve a estar entero
  const desplegado = ics.replace(/\r\n /g, '');
  expect(desplegado, 'el calendario conserva su estructura').toContain('BEGIN:VEVENT');
  const sums = desplegado.split('\r\n').filter(l => l.startsWith('SUMMARY:'));
  expect(sums.length, 'con un evento por obra del plan').toBe(5);
  const titulos = await page.evaluate(() => savedAgenda.schedule.map(s => s._title));
  for (const t of titulos) {
    const esperado = t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1');
    expect(desplegado, `«${t.slice(0, 28)}» llega entero`).toContain('SUMMARY:' + esperado);
  }

  // control: no queda ningún salto de línea SUELTO — el RFC pide CRLF, y el
  // plegado es justamente quien podría introducir uno. (La última línea no lleva
  // salto: por eso se busca el `\n` sin `\r` delante, no que todas terminen en CRLF.)
  expect(/[^\r]\n/.test(ics), 'no hay saltos de línea sueltos: todo va en CRLF').toBe(false);
});

// ── PS09/PS10/PS11 — que volver a exportar no te duplique el calendario ──────
// Reporte real (usuaria de TIFF, 10 sep 2026): tenía su plan en el calendario,
// agregó una obra, volvió a exportar y se le duplicó TODO.
//
// Medido antes de tocar nada: nuestros UID ya eran estables —3 de 3 idénticos
// entre dos exportaciones seguidas— así que el archivo no era el culpable. Su
// calendario sencillamente no reconcilia por UID al importar un archivo. Contra
// eso no alcanza con ser correctos: hay que no volver a mandarle lo que ya tiene.
//
// PS09 defiende lo que ya estaba bien y no tenía red (identidad estable + el
// DTSTAMP que el RFC exige y no poníamos). PS10 y PS11 defienden lo nuevo.
async function icsDe(page, fn) {
  return page.evaluate(async (src) => {
    const caps = []; const orig = URL.createObjectURL;
    URL.createObjectURL = b => { caps.push(b.text()); return 'blob:x'; };
    // eslint-disable-next-line no-eval
    const out = await eval(`(${src})`)();
    URL.createObjectURL = orig;
    const textos = await Promise.all(caps);
    return { out, textos: textos.map(t => t.replace(/\r\n[ \t]/g, '')) }; // desplegados
  }, fn.toString());
}
test('PS09 — el mismo pase se llama igual en las dos exportaciones, y todo evento trae DTSTAMP', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await icsDe(page, async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const vivas = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled && !screeningPassed(f)).map(f => f.title))];
    const mk = ts => ts.map(tt => { const f = FILMS.find(x => x.title === tt && !x._cancelled); return { ...f, _title: tt }; });
    state.set('icsEntregados', []);
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 3)) });
    await exportICS('todo'); await w(300);
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 4)) });
    await exportICS('todo'); await w(300);   // el plan entero OTRA VEZ: el caso de ella
    return null;
  });
  const uids = t => (t.match(/^UID:.*$/gm) || []).map(l => l.trim());
  const [a, b] = r.textos;
  expect(uids(a).length, 'la 1ª exportación trae sus 3').toBe(3);
  const comunes = uids(a).filter(u => uids(b).includes(u));
  expect(comunes.length, 'los 3 pases de la 1ª se llaman IGUAL en la 2ª').toBe(3);
  // DTSTAMP: RFC 5545 §3.6.1 lo exige en todo VEVENT
  const eventos = (b.match(/BEGIN:VEVENT/g) || []).length;
  const stamps = (b.match(/^DTSTAMP:\d{8}T\d{6}Z$/gm) || []).length;
  expect(eventos, 'la 2ª trae 4 eventos').toBe(4);
  expect(stamps, 'y cada uno su DTSTAMP en UTC').toBe(eventos);
});

test('PS10 — «solo lo nuevo» manda la resta, no el plan entero', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await icsDe(page, async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const vivas = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled && !screeningPassed(f)).map(f => f.title))];
    const mk = ts => ts.map(tt => { const f = FILMS.find(x => x.title === tt && !x._cancelled); return { ...f, _title: tt }; });
    state.set('icsEntregados', []);
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 3)) });
    await exportICS('todo'); await w(300);
    const trasPrimera = (state.get('icsEntregados') || []).length;
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 5)) });
    await exportICS('nuevas'); await w(300);
    return { trasPrimera, trasSegunda: (state.get('icsEntregados') || []).length,
             nuevasEsperadas: vivas.slice(3, 5) };
  });
  const sums = t => (t.match(/^SUMMARY:.*$/gm) || []).map(l => l.replace('SUMMARY:', '').trim());
  const [a, b] = r.textos;
  expect(sums(a).length, 'la 1ª entrega el plan entero').toBe(3);
  expect(sums(b).length, 'la 2ª entrega SOLO las 2 que faltaban').toBe(2);
  expect(r.out.trasPrimera, 'y queda constancia de las 3 primeras').toBe(3);
  expect(r.out.trasSegunda, 'y de las 5 tras la segunda').toBe(5);
});

test('PS11 — cuando volver a mandar duplicaría, la elección es del usuario', async ({ page }) => {
  // Agujero que encontró Juan (10 sep 2026): si tocás «Exportar» explorando y NO
  // guardás el archivo, la memoria igual anota —ninguno de los tres caminos nos
  // devuelve acuse del calendario— y desde entonces la primera versión de esto
  // solo dejaba pedir las nuevas: el Plan completo quedaba inalcanzable.
  //
  // Se afirma: (1) el primer export NO pregunta —no hay nada que duplicar y el
  // peaje sería gratuito—; (2) con algo ya entregado que sigue en el Plan, sí
  // pregunta; (3) las DOS salidas entregan lo que prometen. La tercera es la que
  // faltaba y la que este test existe para custodiar.
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const caps = []; const orig = URL.createObjectURL;
    URL.createObjectURL = b => { caps.push(b.text()); return 'blob:x'; };
    const vivas = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled && !screeningPassed(f)).map(f => f.title))];
    const mk = ts => ts.map(tt => { const f = FILMS.find(x => x.title === tt && !x._cancelled); return { ...f, _title: tt }; });
    const modal = () => { const m = document.getElementById('conflict-modal'); if (!m) return null;
      return { cuerpo: m.querySelector('.conflict-modal-body').textContent.trim(),
               btns: [...m.querySelectorAll('.conflict-modal-btn')].map(b => b.textContent.trim()),
               alt: !!document.querySelector('#cm-alt') }; };
    state.set('icsEntregados', []);
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 4)) });
    await exportICS(); await w(300);
    const primera = { modal: modal(), entregados: (state.get('icsEntregados') || []).length };
    // agrega dos y vuelve a tocar → acá sí hay disyuntiva
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 6)) });
    await exportICS(); await w(300);
    const conDisyuntiva = modal();
    // Los clics se guardan como HECHOS en vez de reventar: si el modal no está,
    // el test tiene que DECIRLO, no morirse con un TypeError sobre null.
    const clic = sel => { const b = document.querySelector(sel); if (!b) return false; b.click(); return true; };
    const okSegunda = clic('#cm-ok'); await w(400);            // «Solo las 2 nuevas»
    // y otra vez, ahora pidiendo el Plan entero
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 7)) });
    await exportICS(); await w(300);
    const altTercera = clic('#cm-alt'); await w(400);          // «Todo el Plan»
    URL.createObjectURL = orig;
    const textos = await Promise.all(caps);
    const sums = t => (t.replace(/\r\n[ \t]/g, '').match(/^SUMMARY:.*$/gm) || []).length;
    return { primera, conDisyuntiva, okSegunda, altTercera, exports: textos.map(sums) };
  });
  expect(r.primera.modal, 'el primer export no pregunta: no hay nada que duplicar').toBeNull();
  expect(r.primera.entregados, 'y entrega el Plan entero').toBe(4);
  expect(r.conDisyuntiva, 'con algo ya entregado que sigue en el Plan, pregunta').not.toBeNull();
  expect(r.okSegunda, 'y su acción principal está ahí para tocarla').toBe(true);
  expect(r.altTercera, 'y la de «todo el Plan» también, la vez siguiente').toBe(true);
  expect(r.conDisyuntiva.alt, 'y la salida «todo» existe de verdad, no solo de nombre').toBe(true);
  expect(r.conDisyuntiva.btns.length, 'dos intenciones y una salida').toBe(3);
  expect(r.conDisyuntiva.cuerpo, 'el cuerpo dice cuántas ya te mandamos').toMatch(/\b4\b/);
  expect(r.conDisyuntiva.cuerpo, 'y de cuántas es el Plan').toMatch(/\b6\b/);
  expect(r.exports[0], '1º: el Plan entero').toBe(4);
  expect(r.exports[1], '2º: solo las 2 nuevas').toBe(2);
  expect(r.exports[2], '3º: el Plan entero otra vez — la salida que faltaba').toBe(7);
});

// ── PS12 — lo que quedó colgado se dice AL EXPORTAR, una vez ────────────────
// Si movés una obra a otra función o la sacás del Plan, el evento que ya le
// mandamos al calendario sigue ahí. No podemos retirarlo: medimos que su
// calendario no reconcilia por UID al importar (PS09 defiende que los nuestros
// SÍ son estables), así que un VEVENT de cancelación llegaría igual de ignorado.
// Y una suscripción tampoco: Google refresca un feed cada 8–24 h e iOS por
// defecto una vez al día, y solo cargando y con Wi-Fi — lo contrario de alguien
// en un festival.
//
// Decisión de Juan (11 sep 2026): la app no promete controlar lo que no
// controla; avisa. Y el aviso NO vive en la pantalla —un bloque permanente es
// ruido— sino en el único momento en que ella está pensando en su calendario:
// al tocar Exportar. Se dice una vez y no se insiste.
//
// Se afirma lo que lo hace útil y lo que lo hace soportable: que NOMBRE cuál
// quedó colgado, que no haya nada permanente, y que la segunda vez ya no moleste
// sin llevarse por delante los apuntes vivos (si se los llevara, el próximo
// export se los mandaría otra vez y volvíamos al bug del principio).
test('PS12 — lo colgado se dice al exportar, una vez y sin bloque permanente', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const orig = URL.createObjectURL; URL.createObjectURL = () => 'blob:x';
    const vivas = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled && !screeningPassed(f)).map(f => f.title))];
    const mk = ts => ts.map(tt => { const f = FILMS.find(x => x.title === tt && !x._cancelled); return { ...f, _title: tt }; });
    const modal = () => { const m = document.getElementById('conflict-modal'); if (!m) return null;
      return { titulo: m.querySelector('.conflict-modal-hdr').textContent.trim(),
               cuerpo: m.querySelector('.conflict-modal-body').textContent.replace(/\s+/g, ' ').trim(),
               btns: [...m.querySelectorAll('.conflict-modal-btn')].map(x => x.textContent.trim()) }; };
    const cerrar = () => document.getElementById('conflict-modal')?.remove();
    const enPantalla = () => { switchMainNav('mnav-miplan'); showAgView(); renderAgenda();
      return !!document.querySelector('.ics-ghost'); };
    state.set('icsEntregados', []);
    state.set('savedAgenda', { schedule: mk(vivas.slice(0, 4)) });
    await exportICS('todo'); await w(300);
    const fuera = vivas[0];
    state.set('savedAgenda', { schedule: mk(vivas.slice(1, 4)) });
    const bloque = enPantalla();
    await exportICS(); await w(300);
    const soloColgado = modal(); cerrar();
    // exporta de verdad: se avisó, y no se insiste
    await exportICS('todo'); await w(400);
    const trasExportar = { entregados: (state.get('icsEntregados') || []).length };
    await exportICS(); await w(300);
    const segundaVez = modal(); cerrar();
    URL.createObjectURL = orig;
    return { bloque, soloColgado, trasExportar, segundaVez, fuera };
  });
  expect(r.bloque, 'no hay ningún bloque permanente en Mi Plan').toBe(false);
  expect(r.soloColgado, 'al tocar Exportar con algo colgado, se dice').not.toBeNull();
  expect(r.soloColgado.cuerpo, 'y se nombra, que es lo que la deja buscarlo').toContain(r.fuera.slice(0, 12));
  expect(r.soloColgado.cuerpo, 'con su hora').toMatch(/\d{1,2}:\d{2}/);
  expect(r.soloColgado.btns.length, 'sin elección que no existe: exportar o cancelar').toBe(2);
  expect(r.trasExportar.entregados, 'tras exportar, la memoria son los 3 que SIGUEN en el Plan').toBe(3);
  expect(r.segundaVez, 'y no se insiste: la segunda vez no dice nada').toBeNull();
});

// ── PS13 — un evento corregido sale con versión NUEVA, uno repetido con la misma ─
// Nuestro UID lleva título + hora de inicio, así que un cambio de FUNCIÓN es otro
// evento (y el viejo queda colgado: PS12). Pero la sede, la hora de fin y la
// descripción pueden cambiar SIN tocar el UID —el Plan guardado se re-deriva del
// catálogo al hidratar, justamente para que una copia congelada no mienta—, y ahí
// le mandamos el mismo UID con contenido distinto.
//
// Sin SEQUENCE todo es la versión 0 para siempre: un calendario que reconcilia ve
// «ya tengo la 0» y se queda con la SALA VIEJA. Con versión, distingue corrección
// de re-envío.
//
// Se afirma lo que separa un número honesto de uno inventado: que suba cuando el
// contenido cambió y NO suba cuando no cambió. Subir siempre es la trampa fácil —
// convierte cada export en un «update» falso; no subir nunca es no haber hecho
// nada. Ojo con lo que este test NO prueba: que un calendario real los respete.
// Eso pide un teléfono, y al cliente de quien reportó el bug no le cambia nada
// (no reconcilia por UID al importar) — le sirve a quien use Google Calendar.
test('PS13 — la versión sube al corregir y se queda al repetir', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-15T10:00');
  const r = await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const caps = []; const orig = URL.createObjectURL;
    URL.createObjectURL = b => { caps.push(b.text()); return 'blob:x'; };
    const vivas = [...new Set(FILMS.filter(f => f.day && f.time && !f.info && !f._cancelled && !screeningPassed(f)).map(f => f.title))];
    const mk = ts => ts.map(tt => { const f = FILMS.find(x => x.title === tt && !x._cancelled); return { ...f, _title: tt }; });
    state.set('icsEntregados', []);
    const plan = mk(vivas.slice(0, 2));
    state.set('savedAgenda', { schedule: plan });
    await exportICS('todo'); await w(300);              // 1ª entrega
    await exportICS('todo'); await w(300);              // re-envío idéntico
    // misma obra, misma hora → MISMO UID; cambia la sede
    // (la cambia el festival, o sea en el programa: es la sede que va al calendario, 27 dic)
    const sede = v => { FILMS.find(f => f.id === plan[0].id && f.title === plan[0].title).venue = v;
      state.set('savedAgenda', { schedule: plan.map((f, i) => i === 0 ? { ...f, venue: v } : f) }); };
    sede('Sala Inventada');
    await exportICS('todo'); await w(300);
    // SEGUNDA corrección: la versión tiene que ACUMULAR. Si se mandara sin
    // guardarse, cada corrección saldría como la 1 y un calendario que ya tiene
    // la 1 ignoraría la segunda — justo lo que esto vino a evitar. Este caso lo
    // agregué porque el cebo «se manda pero no se guarda» NO sonaba sin él.
    sede('Otra Sala Más');
    await exportICS('todo'); await w(300);
    // apunte VIEJO, sin huella (lo que ya tiene guardado quien viene de la versión
    // anterior): no sabemos si cambió, así que se asume que sí
    const uids = (state.get('icsEntregados') || []).map(e => e.uid);
    state.set('icsEntregados', uids.map(u => ({ uid: u, title: '', day: '', time: '' })));
    await exportICS('todo'); await w(300);
    URL.createObjectURL = orig;
    const textos = (await Promise.all(caps)).map(t => t.replace(/\r\n[ \t]/g, ''));
    const seqs = t => (t.match(/^SEQUENCE:\d+$/gm) || []).map(l => +l.split(':')[1]);
    return { primera: seqs(textos[0]), repetida: seqs(textos[1]), corregida: seqs(textos[2]),
             corregidaOtraVez: seqs(textos[3]), sinHuella: seqs(textos[4]),
             memoria: (state.get('icsEntregados') || []).map(e => ({ seq: e.seq, h: e.h })) };
  });
  expect(r.primera, 'lo nunca entregado sale en la versión 0').toEqual([0, 0]);
  expect(r.repetida, 'repetir sin cambios NO sube la versión').toEqual([0, 0]);
  expect(r.corregida[0], 'la sede corregida sube de versión').toBe(1);
  expect(r.corregida[1], 'y la que no cambió se queda donde estaba').toBe(0);
  expect(r.corregidaOtraVez[0], 'y la segunda corrección ACUMULA: 2, no otra vez 1').toBe(2);
  expect(r.sinHuella.every(n => n >= 1), 'un apunte sin huella se asume cambiado y sube una vez').toBe(true);
  expect(r.memoria.every(e => e.h !== undefined && e.h !== null), 'y queda con su huella para la próxima').toBe(true);
});

// ── PS14 — el reloj se entera: tras subir el plan, el teléfono le avisa ───────
// Juan (21 sep 2026): con la app del reloj abierta, un «+ Agendar» en el teléfono
// nunca llegaba — el reloj leía la nube UNA vez por proceso. El lado web de la
// cura: cuando el upsert de saved_agenda TERMINA, se avisa por el canal watchAuth
// {type:'plan'} (el reloj relee). Después del upsert y no antes: si se avisa con
// la fila vieja, relee la vieja. Y solo cuando subió el plan: subir la watchlist
// no despierta al reloj.
test('PS14 — tras subir saved_agenda a la nube, el teléfono avisa al reloj {type:"plan"}; subir la watchlist no', async ({ page }) => {
  await enterFestival(page, 'tiff2026', '2026-09-11T10:00:00-04:00');
  const r = await page.evaluate(async () => {
    const msgs = [];
    window.webkit = { messageHandlers: { watchAuth: { postMessage: m => msgs.push({ ...m, upserted: window.__ups }) } } };
    window.__ups = 0;
    // Supabase de mentira: la lectura previa no encuentra fila, el upsert «tarda» 150 ms
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
    _sb = { from: () => ({ ...q, upsert: async () => { await new Promise(r => setTimeout(r, 150)); window.__ups++; return { data: null, error: null }; } }) };
    _sbUser = { id: 'u-test', email: 'test@test.com', is_anonymous: false };
    const f = FILMS.find(x => x.day === '2026-09-11');
    state.set('savedAgenda', { schedule: [{ ...f, _title: f.title }] }); saveSavedAgenda();
    await new Promise(r => setTimeout(r, 2800)); // debounce 2 s + upsert
    const trasPlan = msgs.filter(m => m.type === 'plan');
    saveWL();
    await new Promise(r => setTimeout(r, 2800));
    const trasWL = msgs.filter(m => m.type === 'plan').length - trasPlan.length;
    return { trasPlan, trasWL, ups: window.__ups, fest: _activeFestId };
  });
  expect(r.ups, 'la nube recibió las dos subidas').toBe(2);
  expect(r.trasPlan.length, 'un aviso al reloj tras subir el plan').toBe(1);
  expect(r.trasPlan[0].id, 'con el festival que se subió').toBe(r.fest);
  expect(r.trasPlan[0].upserted, 'DESPUÉS del upsert, no antes').toBe(1);
  expect(r.trasWL, 'subir la watchlist no despierta al reloj').toBe(0);
});

// PS20 — «no la vi» llega de la nube y se queda en el teléfono (22 dic 2026).
// _applyCloudRow la aplicaba en memoria y persistía todo lo demás: al reabrir,
// la obra negada en otro aparato volvía a contar como vista.
test('PS20 — lo negado en otro aparato queda guardado al llegar de la nube', async ({ page }) => {
  await enterFestival(page, 'finca2026', '2026-08-13T10:00');
  const r = await page.evaluate(() => {
    _applyCloudRow({ notwatched: ['Ziki'], updated_at: '2026-08-13T15:00:00Z' }, { wholesale: true });
    return { memoria: [...state.get('notWatched')], telefono: JSON.parse(localStorage.getItem('finca2026_notWatched') || '[]') };
  });
  expect(r.memoria).toEqual(['Ziki']);
  expect(r.telefono, 'sin esto se pierde al reabrir').toEqual(['Ziki']);
});
