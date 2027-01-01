// @ts-check
// calificar-una-hoja.spec.js — una sola hoja de calificar, con póster, se abra desde donde se abra (1 ene 2027).
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const H = '#pv-rating-sheet';
const poner = (page, v) => page.locator('#pv-range').evaluate((e, v) => { e.value = String(v * 2); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);

test('UH1 — desde el Diario: póster, media estrella guardada, y a cero se quita', async ({ page }) => {
  await enterFestival(page, 'biff2026', '2026-10-16T13:00:00-05:00');
  const T = await page.evaluate(() => {
    const p = FILMS.find(f => !f.is_cortos && f.poster && f.type !== 'event' && f.time); watched.add(p.title);
    const prog = FILMS.find(f => f.is_cortos && f.film_list?.length > 2); watched.add(prog.title);
    switchMainNav('mnav-miplan'); showAgView();
    const b = document.createElement('button'); b.dataset.action = 'openDiary'; document.body.append(b); b.click(); b.remove();
    return { peli: p.title, corto: prog.film_list[0].title };
  });
  const estrella = t => page.locator('#diary-body .dw-card').filter({ has: page.locator(`.js-open-pel[data-title=${JSON.stringify(t)}]`) }).locator('.dw-ctrl-star');
  await estrella(T.peli).click();
  await expect(page.locator(H)).toHaveClass(/open/);
  await expect(page.locator('#pv-film-title')).toHaveText(T.peli);
  await expect(page.locator('#pv-context')).toHaveText(/^\d+\smin$/);
  await expect(page.locator('#pv-poster')).toHaveAttribute('src', /\S/);
  await expect(page.locator('#pv-btn-save')).toBeDisabled();
  await page.waitForTimeout(500);
  await poner(page, 3.5); await page.locator('#pv-btn-save').click();
  await expect(page.locator(H)).not.toHaveClass(/open/);
  expect(await page.evaluate(t => filmRatings[t], T.peli)).toBe(3.5);
  await expect(page.locator('#prio-toast svg linearGradient')).toHaveCount(1);
  await expect(estrella(T.peli)).toHaveCount(0);
  await page.evaluate(t => openPostViewRating(t), T.peli);
  await page.waitForTimeout(500);
  await poner(page, 0); await expect(page.locator('#pv-btn-save')).toBeEnabled(); await page.locator('#pv-btn-save').click();
  expect(await page.evaluate(t => filmRatings[t] || 0, T.peli)).toBe(0);
  // una obra de un programa: su propio afiche, sin arrastrar el de la anterior
  await page.evaluate(t => openPostViewRating(t), T.corto);
  await expect(page.locator('#pv-film-title')).toHaveText(T.corto);
  const src = await page.locator('#pv-poster').evaluate(e => /** @type {HTMLImageElement} */(e).src || e.outerHTML);
  expect(src).not.toContain('quitar'); expect(src.length).toBeGreaterThan(10);
  expect(await page.locator('#rating-sheet').count()).toBe(0);
});
