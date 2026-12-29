// Tanda 25 — los títulos con jerarquía en las hojas, la boleta y los avisos sin nombres cortados,
// la cola del resultado en su renglón, y la prioridad con su propio signo.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const F = 'miradas2026', T = '2026-11-04T08:00:00-05:00';
const largos = (page, n) => page.evaluate(n => [...new Set(FILMS.filter(f => f.day && f.time && !f._cancelled && !f.info).map(f => f.title))].sort((a, b) => b.length - a.length).slice(0, n), n);

test('CA1 · Choque, prioridades y Plan listo: el nombre va fuerte y entero, lo demás debajo', async ({ page }) => {
  await enterFestival(page, F, T);
  const r = await page.evaluate(async () => {
    const m = await import('/src/controller/sheets-controller.js');
    const l = FILMS.filter(x => x.day && x.time && x.title.replace(/\u00a0/g, ' ').includes(': ') && x.title.length > 60);
    const a = l[0], b = l.find(x => x.title !== a.title), c = l.find(x => x.title !== a.title && x.title !== b.title);
    const ver = s => { const e = document.querySelector(s); return { main: e.querySelector('.tt').textContent, sub: !!e.querySelector('.tt-sub'), puntos: getComputedStyle(e).whiteSpace }; };
    m.openConflictSheet(a.title, a, [{ ...b, _title: b.title }, { ...c, _title: c.title }]);
    const choque = [ver('#cs-incoming-name'), ver('#cs-existing-name'), ver('.conflict-card.extra .conflict-name')];
    const [x, y] = [document.getElementById('cs-incoming-name').innerHTML, document.getElementById('cs-existing-name').innerHTML];
    m.closeConflictSheet(); prioritized.add(b.title); m.openPrioLimit(a.title);
    const tope = [ver('#prio-limit-new-title'), ver('.prio-limit-name')]; document.querySelectorAll('#prio-limit-sheet,#prio-limit-overlay').forEach(e => e.classList.remove('open'));
    m.openPlanConfirm([{ ...a, _title: a.title }]);
    return { choque, tope, listo: [ver('.plan-confirm-name')], distintos: x !== y };
  });
  for (const v of [...r.choque, ...r.tope, ...r.listo]) { expect(v.sub).toBe(true); expect(v.puntos).toBe('normal'); expect(v.main.length).toBeLessThan(60); }
  expect(r.distintos).toBe(true);
});

test('CA2 · Planear: lo que quedó fuera va en su renglón, sin punto suelto y con mayúscula', async ({ page }) => {
  await enterFestival(page, F, T);
  const L = await largos(page, 9);
  await page.evaluate(L => { L.forEach(x => watchlist.add(x)); switchMainNav('mnav-planner'); showAgView(); }, L);
  await page.locator('[data-action="runCalc"]:visible').first().click();
  const cola = page.locator('.dato-resultado .dato-linea');
  await expect(cola).toBeVisible({ timeout: 15000 });
  const m = await cola.evaluate(e => { const p = e.parentElement, r = e.getBoundingClientRect(), q = p.getBoundingClientRect();
    return { txt: e.textContent, izq: Math.abs(r.left - q.left), baja: r.top - q.top }; });
  expect(m.txt).not.toMatch(/^\s*·/); expect(m.izq).toBeLessThan(1); expect(m.baja).toBeGreaterThan(15); expect(m.txt[0]).toBe(m.txt[0].toUpperCase());
});

test('CA3 · Boleta: si el título no entra dice su nombre, no un pedazo con puntos', async ({ page }) => {
  await enterFestival(page, F, T);
  const r = await page.evaluate(async () => {
    const { makeEventPoster } = await import('/src/view/components.js'), { state } = await import('/src/state/state.js');
    const txt = s => [...decodeURIComponent(s).matchAll(/<text[^>]*>([^<]*)/g)].map(x => x[1]).join(' ');
    return { largo: txt(makeEventPoster(state, 'La otra orilla: Revolver la mirada autorizada para manchar la cámara de barro', '120 min', 'taller')),
      corto: txt(makeEventPoster(state, 'Vivir: un oficio', '60 min', 'taller')) };
  });
  expect(r.largo).toContain('La otra orilla'); expect(r.largo).not.toContain('…'); expect(r.largo).not.toContain('Revolver');
  expect(r.corto.replace(/\s+/g, ' ')).toContain('Vivir: un oficio');
});

test('CA4 · Avisos: el nombre se corta entre palabras y conserva su número', async ({ page }) => {
  await enterFestival(page, F, T);
  const r = await page.evaluate(async () => {
    const { tituloFrase: f } = await import('/src/view/components.js');
    const todos = [...new Set(FILMS.map(x => x.title))];
    return { corto: f('Papaya'), pausa: f('Transformando el dolor en belleza: memoria, ficción y realidad'),
      num: f('Competencia Nacional Universitaria de Cortometrajes Programa 2'),
      malos: todos.filter(x => { const o = f(x).replace(/ \d+$/, ''); if (o.length > 42) return true; if (!o.endsWith('…')) return false; const q = o.slice(0, -1), z = x.replace(/\u00a0/g, ' '); const i = z.toLowerCase().indexOf(q.toLowerCase()); return i < 0 || /[\p{L}\d]/u.test(z[i + q.length] || ''); }) };
  });
  expect(r.corto).toBe('Papaya'); expect(r.pausa).toBe('Transformando el dolor en belleza');
  expect(r.num).toMatch(/… (Programa )?2$/); expect(r.malos).toEqual([]);
});

test('CA5 · Prioridades: la hoja usa el marcador, no la estrella de calificar', async ({ page }) => {
  await enterFestival(page, F, T);
  expect(await page.locator('#prio-limit-sheet svg polygon').count()).toBe(0);
  expect(await page.locator('#prio-limit-sheet svg path[d^="m19 21"]').count()).toBe(2);
});
