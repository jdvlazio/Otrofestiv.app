// @ts-check
// search.spec.js — Búsqueda global: abrir, tipear, resultados, cerrar.
const { test, expect } = require('@playwright/test');
const { LEVIZA_SIMTIME, enterFestival } = require('./helpers');

// S01 — Icono de búsqueda abre el overlay
test('S01 — icono búsqueda abre overlay', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  await page.locator('#hdr-search-icon').click();
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  expect(await page.locator('#search-overlay').count()).toBe(1);
});

// S02 — Input de búsqueda recibe foco al abrir
test('S02 — search input recibe foco', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  await page.evaluate(() => searchOpen());
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  const input = page.locator('#search-input');
  await expect(input).toBeVisible({ timeout: 3000 });
});

// S03 — Buscar término con resultados muestra items
test('S03 — búsqueda con resultados muestra items', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  await page.evaluate(() => searchOpen());
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  await page.locator('#search-input').fill('La');
  await page.waitForSelector('.search-item', { timeout: 5000 });
  const items = await page.locator('.search-item').count();
  expect(items).toBeGreaterThan(0);
});

// S04 — Búsqueda sin resultados muestra empty state
test('S04 — búsqueda sin resultados muestra empty state', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  await page.evaluate(() => searchOpen());
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  await page.locator('#search-input').fill('xyzxyzxyz123456');
  await page.waitForSelector('.search-empty', { timeout: 5000 });
  expect(await page.locator('.search-empty').count()).toBeGreaterThan(0);
});

// S05 — Click en resultado de búsqueda abre sheet de película
test('S05 — resultado búsqueda abre sheet de película', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  await page.evaluate(() => searchOpen());
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  await page.locator('#search-input').fill('Suprema');
  await page.waitForSelector('.search-item', { timeout: 5000 });
  await page.locator('.search-item').first().click();
  await page.waitForSelector('#pel-sheet.open', { timeout: 5000 });
  expect(await page.locator('#pel-sheet.open').count()).toBe(1);
});

// S06 — Búsqueda funciona en Tribeca
test('S06 — búsqueda funciona en Tribeca', async ({ page }) => {
  await enterFestival(page, 'tribeca2026');
  await page.evaluate(() => searchOpen());
  await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
  await page.locator('#search-input').fill('New');
  await page.waitForSelector('.search-item, .search-empty', { timeout: 5000 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForTimeout(200);
  expect(errors).toHaveLength(0);
});

// ── S07 — la búsqueda no acepta letras desparramadas ─────────────────────────
// «techo» devolvía 6 resultados y solo el primero tenía que ver: fuzzyMatch
// aceptaba cualquier SUBSECUENCIA, así que T-h-e C-h-ildren's H-o-ur contiene
// t·e·c·h·o en orden, igual que un título de 57 caracteres. Ahora la
// subsecuencia vale solo si es compacta (ventana ≤ 2× lo escrito). El umbral
// salió de medir el catálogo: una errata real (una letra caída) se pasa de la
// consulta por 1 en 29 de 35 casos, y el ruido empieza en 9.
//
// Los DOS asertos van juntos a propósito: el primero solo puede aprobarse
// borrando la tolerancia a erratas, y el segundo lo impide.
test('S07 — «techo» no trae títulos con las letras sueltas', async ({ page }) => {
  await enterFestival(page, 'cinemancia2026', '2026-09-04T10:00:00-05:00');
  const r = await page.evaluate(async () => {
    const O = await import('/src/controller/overlays.js');
    const res = O._searchAll('techo').map(x => x.title);
    // tolerancia a erratas: a cada título se le cae una letra de una palabra suya
    const titulos = [...new Set(FILMS.map(f => f.title))].filter(t => t.length > 7 && !t.includes(' + '));
    let ok = 0, total = 0;
    titulos.slice(0, 60).forEach(t => {
      const w = O.normalize(t).split(' ').find(x => x.length >= 6);
      if (!w) return;
      const q = w.slice(0, 3) + w.slice(4, 7);
      // Si lo escrito mal es, tal cual, el comienzo de otro nombre («soln» → Solnicki), no es errata.
      if (FILMS.some(f => O.normalize(f.director || '').split(' ').some(x => x.startsWith(q.replace(/'/g, ''))))) return;
      total++;
      if (O._searchAll(q).some(x => x.title === t)) ok++;
    });
    return {
      res,
      sueltos: res.filter(t => !O.normalize(t).includes('techo')),
      erratasOk: ok, erratasTotal: total
    };
  });
  expect(r.res.length, 'la obra buscada sigue apareciendo').toBeGreaterThan(0);
  expect(r.sueltos, 'ningún resultado con las letras desparramadas').toEqual([]);
  expect(r.erratasTotal, 'la muestra de erratas no está vacía').toBeGreaterThan(20);
  expect(r.erratasOk, 'y una letra caída se sigue perdonando').toBe(r.erratasTotal);
});

// ── S08 — el build que muestra el buscador es el que corre ───────────────────
// El número estaba TIPEADO en index.html y nadie lo actualizaba: mostró el build
// del 10 de mayo durante cuatro meses. Ahora lo pone main.js con BUILD_VERSION.
// [dbg-ver-sin-literal] (validate.py) impide que vuelva a nacer escrito; este
// test cubre la otra mitad —que el código de verdad lo escriba—, porque un nodo
// que nace vacío y nunca se llena pasa ese guardián sin decir nada.
test('S08 — el número de build del buscador sale del código que corre', async ({ page }) => {
  await enterFestival(page, 'cinemancia2026', '2026-09-04T10:00:00-05:00');
  const r = await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const tap = a => { const b = document.createElement('button'); b.setAttribute('data-action', a);
      document.body.appendChild(b); b.click(); b.remove(); };
    tap('closeCitySheet');
    await w(500);
    tap('searchOpen');
    await w(800);
    const el = document.getElementById('dbg-ver');
    const vj = await (await fetch('/version.json?cb=' + Math.random())).json();
    return { enPantalla: el ? el.textContent.trim() : null, deploy: String(vj.android) };
  });
  expect(r.enPantalla, 'el buscador muestra un build').toBeTruthy();
  expect(r.enPantalla, 'y es el del deploy, no uno escrito a mano').toBe(r.deploy);
});

// ── S10 — el buscador encuentra por el título que dice el AFICHE ─────────────
// Auditoría A-8 (2 sep 2026): «Dry Leaf» (Cinemancia) se muestra con nuestro
// póster de TMDB, que trae el arte de distribución en español y dice «Hoja
// seca» en letras grandes. El título de la ficha es correcto por doctrina —así
// la publica el festival en su PDF—, pero la única pista que el usuario tiene
// delante es el afiche. Medido por la interfaz: buscar «hoja» daba «Sin
// resultados», con el nombre a la vista en la grilla.
//
// El buscador ya miraba `title_en`; ahora mira cualquier título alterno. Este
// test inyecta el campo en el dato (el dato real viaja en su propio PR: la
// frontera código/datos no se cruza) y afirma que el buscador lo usa.
test('S10 — el buscador encuentra una obra por su título alterno', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterFestival(page, 'cinemancia2026', '2026-09-04T10:00');
  await page.evaluate(async () => {
    const b = document.createElement('button'); b.setAttribute('data-action', 'closeCitySheet');
    document.body.appendChild(b); b.click(); b.remove();
    await new Promise(r => setTimeout(r, 400));
  });

  const buscar = async (q) => {
    await page.evaluate(() => { searchClose(); });
    await page.waitForTimeout(200);
    await page.evaluate(() => searchOpen());
    await page.waitForSelector('#search-overlay', { state: 'visible', timeout: 5000 });
    await page.locator('#search-input').fill(q);
    await page.waitForTimeout(600);
    return page.evaluate(() => [...document.querySelectorAll('.search-item')]
      .map(e => e.textContent.trim().slice(0, 30)));
  };

  const obra = await page.evaluate(() => {
    const f = FILMS.find(x => x.title === 'Dry Leaf');
    return f ? { title: f.title, tenia: 'title_es' in f } : null;
  });
  expect(obra, 'Cinemancia tiene la obra del hallazgo').not.toBeNull();

  // 1 · control: sin título alterno en español, «hoja» no la encuentra.
  // Es el estado que midió la auditoría, y lo que hace que el resto pruebe algo.
  expect(obra.tenia, 'el fixture parte SIN el campo — si el dato ya lo trae, este control no vale')
    .toBe(false);
  const antes = await buscar('hoja');
  expect(antes.join(' | '), '«hoja» no encuentra «Dry Leaf»: ese es el defecto')
    .not.toContain('Dry Leaf');

  // 2 · con el título del afiche en el dato, aparece
  await page.evaluate(() => {
    const f = FILMS.find(x => x.title === 'Dry Leaf');
    f.title_es = 'Hoja seca';
  });
  const conAlt = await buscar('hoja');
  expect(conAlt.join(' | '), '«hoja» encuentra la obra por el título de su afiche')
    .toContain('Dry Leaf');
  const completo = await buscar('hoja seca');
  expect(completo.join(' | '), 'y el título entero también').toContain('Dry Leaf');

  // 2b · ORDEN. El alterno no solo tiene que hacerla aparecer: tiene que pesar
  // en el puntaje. Con el catálogo tal cual, «hoja seca» devuelve UN resultado,
  // así que «sale primera» es cierto haga lo que haga la fórmula y no prueba
  // nada. La competencia se construye: una segunda obra con un alterno que casa
  // de refilón. La que lo dice exacto va primera.
  const rival = await page.evaluate(() => {
    const f = FILMS.find(x => x.title !== 'Dry Leaf' && !x.title_es && x.title);
    if (!f) return null;
    f.title_es = 'Hojas secas';                   // casa de refilón, no exacto
    return f.title;
  });
  expect(rival, 'hace falta una segunda obra para que haya orden que medir').not.toBeNull();
  const conRival = await buscar('hoja seca');
  expect(conRival.length, 'las dos compiten por la misma consulta').toBeGreaterThan(1);
  expect(conRival[0], `la que dice «Hoja seca» exacto va primera (salió: ${conRival.join(' | ')})`)
    .toContain('Dry Leaf');

  // 3 · sin romper lo que ya andaba: el título oficial sigue encontrándola
  const oficial = await buscar('dry leaf');
  expect(oficial.join(' | '), 'el título del festival la sigue encontrando').toContain('Dry Leaf');

  // 4 · y el alterno no se traga el buscador: una consulta ajena no la trae
  const ajena = await buscar('zzzqx');
  expect(ajena.join(' | '), 'una consulta que no casa con nada no la devuelve')
    .not.toContain('Dry Leaf');
});

// S11 — buscador ampliado (7 oct 2026, aprobado por Juan): además de obras
// encuentra Personas (también la dirección de cada corto: en Popayán los 116
// créditos viven ahí y ninguno en el programa), Lugares y días en «Filtrar».
// Cada grupo lleva a algo: persona → sus obras; lugar y día → el filtro.
test('S11 — personas, lugares y días aparecen como grupos y llevan a algo', async ({ page }) => {
  await enterFestival(page, 'popayan2026', '2026-10-06T10:00:00-05:00');
  const r = await page.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const corto = FILMS.flatMap(f => (f.film_list || []).map(x => ({ ...x, prog: f.title }))).find(x => x.director && !/,| y /.test(x.director));
    const venue = FILMS.find(f => f.venue).venue;
    searchOpen(); await w(300);
    const inp = document.getElementById('search-input');
    const buscar = async q => { inp.value = q; searchQuery(); await w(150);
      return [...document.querySelectorAll('.search-section-hdr')].map(h => h.textContent.trim()); };
    const hdrPersona = await buscar(corto.director);
    const fila = [...document.querySelectorAll('[data-action="searchPersona"]')].find(e => e.dataset.name === corto.director);
    fila && fila.click(); await w(200);
    const obrasDePersona = [...document.querySelectorAll('.search-item-title')].map(e => e.textContent.trim().replace(/\u00a0/g, ' '));
    const hdrLugar = await buscar(venue.split(' - ')[0].split(' ')[0]);
    const hdrDia = await buscar('martes');
    const dia = document.querySelector('[data-action="searchDay"]');
    const diaKey = dia && dia.dataset.day;
    dia && dia.click(); await w(400);
    return { corto: corto.title, hdrPersona, obrasDePersona, hdrLugar, hdrDia, diaKey, activeDay };
  });
  expect(r.hdrPersona, 'la dirección de un corto aparece en Personas').toContain('Personas');
  expect(r.obrasDePersona, 'tocar la persona muestra sus obras').toContain(r.corto);
  expect(r.hdrLugar, 'la sede aparece en Lugares').toContain('Lugares');
  expect(r.hdrDia, 'el día escrito aparece en Filtrar').toContain('Filtrar');
  expect(r.activeDay, 'tocar el día aplica el filtro de día').toBe(r.diaKey);
});

// S12 — Un programa doble no tiene director propio: son los de sus obras. Se
// encuentra por ellos y el encabezado de su ficha los trae (creditoDe, film.js).
test('S12 — un programa doble sin director propio se encuentra por los de sus obras', async ({ page }) => {
  await enterFestival(page, 'leviza2026', LEVIZA_SIMTIME);
  const titulo = await page.evaluate(() => {
    const f = FILMS.find(x => x.type !== 'event' && !x.film_list?.length);
    FILMS.filter(x => x.title === f.title).forEach(x => {
      delete x.director; delete x.year; x.is_cortos = false;
      x.film_list = [{ title: 'Una', director: 'Zulema Prueba', year: 2025 }, { title: 'Otra', director: 'Wenceslao Prueba', year: 2025 }];
    });
    searchOpen();
    return f.title;
  });
  await page.locator('#search-input').fill('Zulema');
  await expect(page.locator('#search-results')).toContainText('Zulema Prueba', { timeout: 5000 });
  await page.evaluate(t => { searchClose(); openPelSheet(t); }, titulo);
  await expect(page.locator('#pel-sheet-inner .pel-sheet-metaline').first()).toContainText('Zulema Prueba, Wenceslao Prueba');
  await expect(page.locator('#pel-sheet-inner .pel-sheet-flags-dur').first()).toContainText('2025');
});

// ── S13–S18 · el buscador nuevo (27 dic 2026, aprobado por Juan) ─────────────
const abrir = async (page, id, sim) => { await enterFestival(page, id, sim); await page.evaluate(() => searchOpen()); };
const busca = async (page, q) => {
  await page.locator('#search-input').fill(q);
  return page.evaluate(() => [...document.querySelectorAll('#search-results .search-section-hdr, #search-results .search-item-title, #search-results .search-parecido')].map(e => e.textContent.trim()));
};
test('S13 — perdona una letra equivocada y lo dice; bien escrito no lo dice', async ({ page }) => {
  await abrir(page, 'ficci65', '2026-04-15T10:00:00-05:00');
  expect((await busca(page, 'gabiria')).slice(0, 3)).toEqual(['Quizás buscabas', 'Personas', 'Víctor Gaviria']);
  expect((await busca(page, 'gaviria victor')).slice(0, 2)).toEqual(['Personas', 'Víctor Gaviria']);
});
test('S14 — género, gentilicio y la persona antes que un título ajeno', async ({ page }) => {
  await abrir(page, 'tiff2026', '2026-09-11T10:00:00-04:00');
  expect(await busca(page, 'terror')).toContain('Carrie');
  expect((await busca(page, 'japonesa')).length).toBeGreaterThan(3);
  const l = await busca(page, 'leigh');
  expect(l.slice(0, 2)).toEqual(['Personas', 'Mike Leigh']);
  expect(l).not.toContain('Bleeding Hearts');
});
test('S15 — varias palabras: ciudad y día se cumplen en la MISMA función', async ({ page }) => {
  await enterFestival(page, 'ficdeh2026', '2026-08-12T09:00:00-05:00');
  await page.locator('text=Medellín').first().click(); await page.waitForTimeout(400);
  const r = await page.evaluate(async () => {
    const O = await import('/src/controller/overlays.js'), H = await import('/src/view/helpers.js');
    const res = O._searchAll('medellin sabado');
    const cumple = x => FILMS.some(f => (f.title === x.title || (f.film_list || []).some(i => i.title === x.title))
      && !f._cancelled && H.filterCity(f.venue) === 'Medellín' && /^s[aá]b/i.test(H.dayLabelLong(f.day)));
    return { n: res.length, mal: res.filter(x => !cumple(x)).map(x => x.title) };
  });
  expect(r.n).toBeGreaterThan(0);
  expect(r.mal).toEqual([]);
});
test('S16 — cada obra dice su próxima función; un corto se halla por su título en inglés', async ({ page }) => {
  await abrir(page, 'bogoshorts2026', '2026-12-08T10:00:00-05:00');
  expect(await busca(page, 'yellow moon')).toContain('Žuti mjesec');
  await expect(page.locator('.search-item-prox').first()).toHaveText('Hoy · 16:00 · Alianza Francesa');
});
test('S17 — cerrar la ficha te devuelve a tu búsqueda; otra pestaña la cierra; quedan las recientes', async ({ page }) => {
  await abrir(page, 'midbo2026', '2026-10-30T10:00:00-05:00');
  await busca(page, 'notre corps');
  await page.locator('[data-action="searchOpenFilm"]').first().click();
  await expect(page.locator('#pel-sheet.open')).toBeVisible();
  await page.waitForTimeout(500);
  await page.evaluate(() => history.back());
  await expect(page.locator('#pel-sheet.open')).toHaveCount(0);
  await expect(page.locator('#search-overlay')).toBeVisible();
  await expect(page.locator('#search-input')).toHaveValue('notre corps');
  await page.locator('#mnav-miplan').click();
  await expect(page.locator('#search-overlay')).toBeHidden();
  await page.evaluate(() => searchOpen());
  await page.locator('[data-action="searchUsar"]').first().click();
  await expect(page.locator('#search-input')).toHaveValue('Notre corps');
  await page.locator('#search-input').fill('');
  await page.locator('[data-action="searchBorrar"]').click();
  // sin recientes, el buscador da ejemplos del festival: no queda rastro de lo buscado
  await expect(page.locator('[data-action="searchBorrar"]')).toHaveCount(0);
  await expect(page.locator('#search-results .search-section-hdr')).toHaveText('Probá con');
  await expect(page.locator('#search-results')).not.toContainText('Notre corps');
});
test('S18 — lo escrito nunca entra como HTML', async ({ page }) => {
  await abrir(page, 'midbo2026', '2026-10-30T10:00:00-05:00');
  await page.locator('#search-input').fill('zzqx<b id="colado">');
  await expect(page.locator('.search-empty')).toContainText('zzqx<b');
  expect(await page.locator('#colado').count()).toBe(0);
});
