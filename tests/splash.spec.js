// @ts-check
// El splash de 2027 (Juan, 24 dic 2026): riel corto + «todos los festivales» por
// meses. Lo que se mide es lo PINTADO —renglones, posiciones—, no las clases.
const { test, expect } = require('@playwright/test');

// Sin service worker: al instalarse, recarga la página una vez (sw.js, activate) y
// partía la prueba por la mitad — en WebKit tumbó la corrida de main (24 dic 2026).
test.use({ serviceWorkers: 'block' });

const HOY = '2026-12-24T10:00:00-05:00';
const CONSENSO = 'https://eytxrvbnwzxuedbmnnqr.supabase.co/rest/v1/rpc/consenso_festival';
const ANCHOS = [[360, 640], [375, 667], [390, 844], [430, 932]];

async function abrir(page, hoy = HOY, query = '') {
  await page.route(CONSENSO, r => r.abort());
  await page.clock.install({ time: new Date(hoy) });
  await page.goto('/' + query);
  await page.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 15000 });
  await page.waitForSelector('#splash-rail .splash-card.on', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(2500);
}
// Festivales de mentira para un 2027 con programación: SOLO en memoria.
const agregar2027 = page => page.evaluate(() => {
  for (const [id, de, desde, hasta, d, en] of [
    ['prueba2027', 'aff2026', '2027-02-10', '2027-02-14', '10–14 FEB', 'FEB 10–14'],
    ['otra2027', 'biff2026', '2027-06-28', '2027-07-02', '28 JUN–2 JUL', 'JUN 28–JUL 2'],
  ]) FESTIVAL_CONFIG[id] = { ...FESTIVAL_CONFIG[de], festivalStartStr: desde + 'T00:00:00', festivalEndStr: hasta + 'T23:59:00', dates: d, dates_en: en, year: 2027 };
});
// Los renglones que de verdad se pintan dentro de un elemento.
const conRenglones = page => page.evaluate(() => {
  window.renglones = el => {
    const o = []; let y = null; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/\S+/g)) {
      const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length);
      const t = g.getBoundingClientRect().top;
      if (y === null || Math.abs(t - y) > 4) { o.push([]); y = t; }
      o[o.length - 1].push(m[0]);
    }
    return o;
  };
});

// Qué festival está elegido y cuál quedó al centro.
const elegido = page => page.evaluate(() => {
  const r = document.getElementById('splash-rail'), m = innerWidth / 2;
  const c = [...r.querySelectorAll('.splash-card')].map(e => { const b = e.getBoundingClientRect(); return [Math.abs(b.left + b.width / 2 - m), e.dataset.fest]; }).sort((a, b) => a[0] - b[0])[0];
  return { on: r.querySelector('.on')?.dataset.fest, elegido: _splashSelectedFestId, centro: c[1], lejos: c[0], entrar: !document.getElementById('splash-enter-btn').disabled, n: r.querySelectorAll('.splash-card').length };
});

test('SP1 — siempre hay un festival elegido, y es el del centro', async ({ page }) => {
  await abrir(page);
  const a = await elegido(page);
  expect(a.entrar).toBe(true);
  expect(a.on).toBe(a.elegido);
  expect(a.centro).toBe(a.elegido);
  expect(a.lejos).toBeLessThan(1.5);
  expect(a.n, 'el riel es corto').toBeLessThanOrEqual(6);
});

test('SP1b — deslizar elige mientras se mueve', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit móvil no simula la rueda; SP1 mide el resto');
  await abrir(page);
  const a = await elegido(page);
  await page.mouse.move(195, 300); await page.mouse.wheel(-190, 0); // hacia atrás: en diciembre todo terminó
  await page.waitForTimeout(900); await page.clock.runFor(300);
  const b = await elegido(page);
  expect(b.elegido).not.toBe(a.elegido);
  expect(b.centro).toBe(b.elegido);
  expect(b.lejos).toBeLessThan(1.5);
});

test('SP2 — «Ver todos» queda al final de los anteriores, y no en el arranque', async ({ page }) => {
  for (const [width, height] of [[360, 640], [390, 844], [430, 932]]) {
    await page.setViewportSize({ width, height });
    await abrir(page);
    const r = await page.evaluate(async () => {
      const rail = document.getElementById('splash-rail'), ul = rail.querySelector('.splash-card');
      const alAbrir = document.querySelector('.splash-mas').getBoundingClientRect().right;
      selectSplashFest(null, null, ul.dataset.fest);
      const b = ul.getBoundingClientRect(), m = document.querySelector('.splash-mas').getBoundingClientRect();
      const t = document.querySelector('.splash-mas span').getBoundingClientRect();
      return { centro: Math.abs(b.left + b.width / 2 - innerWidth / 2), izq: m.left, der: b.left - m.right, texto: t.left, alAbrir };
    });
    expect(r.centro, `${width}`).toBeLessThan(1.5);
    expect(Math.abs(r.izq - r.der), `${width}: la flecha va al medio del hueco`).toBeLessThan(10);
    expect(r.texto).toBeGreaterThan(4);
    expect(r.alAbrir, 'el arranque va limpio').toBeLessThan(0);
  }
});

for (const [width, height] of ANCHOS) for (const lang of ['es', 'en']) {
  test(`SP3 — cortes, lugar y brincos de todos los festivales · ${width} ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), lang);
    await abrir(page);
    await conRenglones(page);
    const r = await page.evaluate(async (lang) => {
      const { DEBIL, textosSplash } = await import('/src/view/splash.js');
      const llano = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const mal = [], alturas = new Set, info = document.getElementById('splash-info'), q = c => info.querySelector(c);
      const ids = Object.entries(FESTIVAL_CONFIG).filter(([, c]) => c.name && c.group !== 'test').map(([id]) => id);
      for (const id of ids) {
        const cfg = FESTIVAL_CONFIG[id];
        selectSplashFest(null, null, id);
        const F = m => mal.push(id + ': ' + m + ' «' + info.textContent + '»');
        const tag = renglones(q('.splash-info-tag')), lin = renglones(q('.splash-info-linea')), nom = renglones(q('.splash-info-name'));
        if (tag.length > 2) F('más de dos renglones');
        if (tag.slice(0, -1).some(x => DEBIL.test(x[x.length - 1]))) F('corta tras palabra débil');
        const todo = tag.map(x => x.join(' ')).join(' ');
        if (todo.includes(cfg.city) && !tag.some(x => x.join(' ').includes(cfg.city))) F('parte el lugar');
        if (lin.length !== 1 || nom.length !== 1) F('nombre o línea en más de un renglón');
        for (const c of ['.splash-info-tag', '.splash-info-linea', '.splash-info-name']) if (q(c).scrollWidth > innerWidth - 32) F('se sale ' + c);
        // El lugar: una vez, y siempre para el lector de pantalla.
        const arriba = llano(q('.splash-info-name').textContent + ' ' + todo), abajo = llano(q('.splash-info-linea').textContent), c = llano(cfg.city);
        const dicha = (' ' + arriba.replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + c.replace(/[^a-z0-9]+/g, ' ') + ' ');
        if (dicha && abajo.includes(c)) F('repite el lugar');
        if (!llano(info.textContent).includes(c)) F('falta el lugar');
        const x = textosSplash(cfg, lang);
        if (!/\d|anunciar|announced/i.test(x.linea)) F('sin fecha');
        // Brincos: los tres renglones y el botón, siempre en el mismo sitio.
        alturas.add(['.splash-info-name', '.splash-info-tag', '.splash-info-linea'].map(c => Math.round(q(c).getBoundingClientRect().top)).join() + '|' + Math.round(document.getElementById('splash-enter-btn').getBoundingClientRect().top));
      }
      return { mal, alturas: [...alturas], n: ids.length };
    }, lang);
    expect(r.n).toBeGreaterThan(50);
    expect(r.mal, r.mal.join('\n')).toEqual([]);
    expect(r.alturas, 'el texto brinca al cambiar de festival').toHaveLength(1);
    const cabe = await page.evaluate(() => { const s = document.getElementById('otrofestiv-splash'); return s.scrollHeight <= s.clientHeight + 1; });
    expect(cabe, 'el splash cabe sin scroll').toBe(true);
  });

  test(`SP4 — meses: todos los festivales, sin cortes malos · ${width} ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(l => localStorage.setItem('otrofestiv_lang_v2', l), lang);
    await abrir(page);
    await conRenglones(page);
    await page.locator('#splash-todos').click();
    await page.clock.runFor(400);
    const r = await page.evaluate(async () => {
      const { DEBIL } = await import('/src/view/splash.js');
      const mal = [], hoja = document.getElementById('splash-meses');
      const ids = Object.entries(FESTIVAL_CONFIG).filter(([, c]) => c.name && c.group !== 'test').map(([id]) => id);
      for (const id of ids) if (!hoja.querySelector(`.sm-card[data-fest="${id}"]`)) mal.push(id + ' no está');
      for (const p of hoja.querySelectorAll('.sm-pag')) {
        const T = [...p.children];
        T.forEach((e, i) => {
          const id = e.dataset.fest, nom = renglones(e.querySelector('.sm-nombre')), [l, f] = [...e.querySelectorAll('.sm-dato')];
          if (nom.length > 2 || nom.slice(0, -1).some(x => DEBIL.test(x[x.length - 1]))) mal.push(id + ' nombre ' + nom.map(x => x.join(' ')).join(' / '));
          for (const x of [l, f]) if (x.scrollWidth > x.clientWidth) mal.push(id + ' cortado ' + x.textContent);
          const par = T[i + 1];
          if (i % 2 === 0 && par && Math.abs(f.getBoundingClientRect().top - par.querySelectorAll('.sm-dato')[1].getBoundingClientRect().top) > .5) mal.push(id + ' fechas disparejas');
        });
      }
      const alto = [...hoja.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height < 44).length;
      return { mal, alto, anio: document.getElementById('sm-anio').textContent, botones: document.querySelectorAll('#sm-anio button').length };
    });
    expect(r.mal, r.mal.join('\n')).toEqual([]);
    expect(r.alto, 'toques de al menos 44').toBe(0);
    expect(r.anio, 'con un solo año no hay nada que elegir').toBe('2026');
    expect(r.botones).toBe(0);
  });
}

test('SP7 — el tiempo corre igual en el riel y en los meses: lo pasado, a la izquierda', async ({ page }) => {
  // 24 oct 2026: hay terminados, en curso y próximos a la vez.
  for (const hoy of [HOY, '2026-10-24T10:00:00-05:00', '2026-08-10T10:00:00-05:00', '2026-01-05T10:00:00-05:00']) {
    await abrir(page, hoy);
    const r = await page.evaluate(async () => {
      const { mesesConFestivales } = await import('/src/view/splash.js');
      const hijos = [...document.getElementById('splash-rail').children], grupo = [];
      let g = '', ver = hijos[0].matches('.splash-mas');
      for (const e of hijos) { if (e.matches('.splash-rail-div')) g = e.textContent.trim(); else if (e.dataset.fest) grupo.push([e.matches('.past') ? 'pasado' : g || 'En curso', e.dataset.fest]); }
      const fin = grupo.filter(([x]) => x === 'pasado').map(([, id]) => FESTIVAL_CONFIG[id].festivalEndStr);
      const ini = grupo.filter(([x]) => x === 'Próximos').map(([, id]) => FESTIVAL_CONFIG[id].festivalStartStr);
      const meses = mesesConFestivales().map(([k]) => k);
      const seguidas = hijos.some((e, i) => i && e.matches('.splash-rail-div') && hijos[i - 1].matches('.splash-rail-div'));
      return { rotulos: [...new Set(grupo.map(([x]) => x))], fin, ini, meses, seguidas, ver, hayPasado: !!document.querySelector('#splash-rail .past') };
    });
    const orden = ['pasado', 'En curso', 'Próximos'];
    expect(r.rotulos, hoy).toEqual(orden.filter(x => r.rotulos.includes(x)));
    for (const l of [r.fin, r.ini, r.meses]) expect(l, hoy).toEqual([...l].sort());
    expect(r.seguidas, `${hoy}: dos rayas seguidas`).toBe(false);
    expect(r.ver, 'la flecha sale si y solo si hay pasados').toBe(r.hayPasado);
  }
});

test('SP8 — «Ver todos» sigue el recorrido: abre en el mes del último afiche', async ({ page }) => {
  await abrir(page, '2026-10-24T10:00:00-05:00');
  const [mes, deHoy] = await page.evaluate(async () => {
    const { mesesDe } = await import('/src/view/splash.js');
    const c = document.querySelector('#splash-rail .splash-card.past').dataset.fest;
    FESTIVAL_CONFIG[c].dates_en = 'AUG 1–5'; // un mes que no es el de hoy
    selectSplashFest(null, null, c);
    return [mesesDe(FESTIVAL_CONFIG[c])[0], '2026-10'];
  });
  expect(mes).not.toBe(deHoy);
  await page.locator('.splash-mas').click();
  const abierto = await page.evaluate(() => { const a = document.querySelector('#sm-meses [aria-selected="true"]'); return a.dataset.anio + '-' + a.dataset.mes.padStart(2, '0'); });
  expect(abierto).toBe(mes);
});

test('SP9 — lo que ya pasó se ve apagado y con «Anteriores» al lado, también al abrir', async ({ page }) => {
  for (const [hoy, pasado] of [[HOY, true], ['2026-10-24T10:00:00-05:00', false]]) {
    await abrir(page, hoy);
    const r = await page.evaluate(() => {
      const c = document.querySelector('#splash-rail .splash-card.on'), s = getComputedStyle(c);
      const d = document.querySelector('#splash-rail .splash-rail-div').getBoundingClientRect();
      return { marca: document.querySelector('#splash-rail .splash-rail-div').textContent.trim(), past: c.matches('.past'), op: +s.opacity, gris: s.filter, visible: d.left > 0 && d.right < innerWidth,
        n: document.querySelectorAll('#splash-rail .past').length };
    });
    expect(r.past, hoy).toBe(pasado);
    expect(r.op < 1 && r.gris.includes('grayscale'), hoy).toBe(pasado);
    expect(r.n).toBeGreaterThanOrEqual(2);
    expect(r.marca, hoy).toBe(pasado ? 'Anteriores' : 'En curso');
    expect(r.visible, 'la marca se ve sin deslizar').toBe(true);
  }
});

test('SP5 — años: tocar uno lleva al mismo mes o al más cercano', async ({ page }) => {
  await abrir(page);
  await agregar2027(page);
  await page.locator('#splash-todos').click();
  await page.clock.runFor(400);
  const lee = () => page.evaluate(() => {
    const T = [...document.querySelectorAll('#sm-meses button')], p = document.getElementById('sm-pags');
    const s = T.find(e => e.getAttribute('aria-selected') === 'true');
    return { mes: s.dataset.anio + '-' + s.dataset.mes, pag: T.indexOf(s) === Math.round(p.scrollLeft / p.clientWidth), anio: document.querySelector('#sm-anio [aria-current]')?.textContent, rayas: document.querySelectorAll('#sm-meses .otro').length };
  });
  expect(await lee()).toEqual({ mes: '2026-12', pag: true, anio: '2026', rayas: 1 });
  await page.locator('#sm-anio button', { hasText: '2027' }).click();
  await page.waitForTimeout(300);
  expect(await lee()).toEqual({ mes: '2027-7', pag: true, anio: '2027', rayas: 1 });
  // Un festival que cruza dos meses está en los dos.
  expect(await page.locator('.sm-card[data-fest="otra2027"]').count()).toBe(2);
  // En el splash, el año se dice solo si no es el actual.
  const l = await page.evaluate(() => { const L = id => { selectSplashFest(null, null, id); return document.querySelector('.splash-info-linea').textContent; }; return [L('prueba2027'), L('biff2026')]; });
  expect(l[0]).toContain('2027');
  expect(l[1]).not.toContain('2026');
});

test('SP6 — cerrar (✕, Escape) vuelve al splash; tocar un festival entra', async ({ page }) => {
  await abrir(page);
  for (const cierra of [() => page.locator('.sm-cerrar').click(), () => page.keyboard.press('Escape')]) {
    await page.locator('#splash-todos').click();
    await expect(page.locator('#splash-meses')).toBeVisible();
    await page.clock.runFor(400);
    await cierra();
    await page.clock.runFor(400);
    await expect(page.locator('#splash-meses')).toHaveCount(0);
    expect(await page.evaluate(() => [document.activeElement.id, document.querySelectorAll('#otrofestiv-splash [inert]').length])).toEqual(['splash-todos', 0]);
  }
  await page.locator('#splash-todos').click();
  await page.clock.runFor(400);
  await page.evaluate(() => /** @type {HTMLElement} */(document.querySelector('.sm-card[data-fest="leviza2026"]')).click());
  await page.waitForFunction(() => _activeFestId === 'leviza2026' && document.querySelector('.poster-card, .plist-item'), null, { timeout: 15000 });
  await page.clock.runFor(1500);
  await expect(page.locator('#otrofestiv-splash')).toHaveCount(0);
});
