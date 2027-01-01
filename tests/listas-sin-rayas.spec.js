// Juan, 30 dic 2026: ninguna lista de obras lleva raya, y el buscador abierto tapa
// filtros y días porque busca en todo el festival.
const { test, expect } = require('@playwright/test');
const { enterFestival } = require('./helpers');
test.use({ viewport: { width: 390, height: 844 } });
const AHORA='2026-10-09T13:00:00-05:00';

test('LR1 · Programa e Intereses sin raya y con 24 px entre pósters', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  const mide = sel => page.evaluate(sel => {
    const f=[...document.querySelectorAll(sel)].filter(e=>e.offsetParent);
    return { n:f.length, raya:f.some(e=>parseFloat(getComputedStyle(e).borderBottomWidth)>0), pad:getComputedStyle(f[0]).paddingBottom };
  }, sel);
  await page.waitForSelector('.plist-item');
  let m = await mide('.plist-item');
  expect(m.n).toBeGreaterThan(2); expect(m.raya).toBe(false); expect(m.pad).toBe('12px');
  await page.evaluate(() => { [...new Set(FILMS.map(f=>f.title))].slice(0,5).forEach(x=>watchlist.add(x)); saveState('wl'); });
  await page.click('#mnav-seleccion');
  await page.waitForSelector('.int-item');
  m = await mide('.int-item');
  expect(m.n).toBeGreaterThan(2); expect(m.raya).toBe(false); expect(m.pad).toBe('12px');
});

test('LR2 · el buscador tapa filtros y días, una sola lupa, y al cerrar vuelve todo', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  const lupa=page.locator('#hdr-search-icon');
  await lupa.click();
  await page.waitForFunction(() => document.getElementById('search-overlay').style.opacity==='1');
  await expect(lupa).toBeHidden();
  const g = await page.evaluate(() => {
    const arriba=(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();
      return !!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#search-overlay');};
    const c=document.querySelector('.search-input-wrap').getBoundingClientRect();
    return { dias:arriba('.dtab-date'), x:c.x,
      der:document.querySelector('.search-cancel').getBoundingClientRect().right,
      junto:document.getElementById('search-overlay').getBoundingClientRect().top-document.getElementById('hdr-fest-bar').getBoundingClientRect().bottom };
  });
  await expect(page.locator('#lugar-btn')).toBeHidden(); expect(g.dias).toBe(true); expect(g.x).toBe(16); expect(g.der).toBeCloseTo(374,0);
  expect(g.junto).toBeGreaterThanOrEqual(0); expect(g.junto).toBeLessThan(1);
  await page.click('.search-cancel');
  await expect(page.locator('#search-overlay')).toBeHidden();
  await expect(lupa).toBeVisible(); await expect(page.locator('#lugar-btn')).toBeVisible();
});

test('LR3 · parado en un día, encuentra lo de otros días', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  await page.waitForSelector('.plist-item');
  // Una obra que NO está en la lista del día que se está mirando.
  const otra = await page.evaluate(() => {
    const aqui=document.body.innerText;
    return FILMS.find(f=>f.day&&!f.info&&f.title.length>8&&!aqui.includes(f.title)).title;
  });
  await page.click('#hdr-search-icon');
  await page.fill('#search-input', otra);
  await expect(page.locator('#search-results .search-item-title').first()).toContainText(otra.split(' ')[0]);
});

test('LR4 · con el buscador abierto, la Cuenta tapa la lista y el idioma se toca', async ({ page }) => {
  await enterFestival(page, 'biff2026', AHORA);
  await page.click('#hdr-search-icon');
  await page.waitForFunction(() => document.getElementById('search-overlay').style.opacity==='1');
  await page.click('#auth-btn');
  await page.waitForTimeout(600);
  const tapadas = await page.evaluate(() => [...document.querySelectorAll('.lang-opt')].filter(e=>e.offsetParent).filter(e => {
    const r=e.getBoundingClientRect(); return !document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.lang-opt');
  }).length);
  expect(await page.locator('.lang-opt:visible').count()).toBeGreaterThan(1);
  expect(tapadas).toBe(0);
});
