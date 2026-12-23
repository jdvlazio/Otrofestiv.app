// Abre la app PUBLICADA (otrofestiv.app), con festival, plan y hora reales del programa.
// No hay servidor propio. Se cortan Supabase y estadísticas: nada sale hacia la base.
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire(new URL('../prototipo/package.json', import.meta.url))('playwright');
export const abrir = async (b, { fest, sim, w = 390, h = 844, plan, tab = 'mnav-miplan', lang = 'es-CO' }) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: lang, serviceWorkers: 'block' });
  await c.route(u => /supabase\.co|googletagmanager|google-analytics|sentry|goatcounter|plausible/.test(u.hostname), r => r.abort());
  await c.route(/version\.json/, async r => { const x = await r.fetch(); await r.fulfill({ json: { ...(await x.json()), storeGate: false } }); });
  const p = await c.newPage();
  await p.goto('https://otrofestiv.app/?simTime=' + encodeURIComponent(sim));
  await p.waitForSelector('html[data-app-ready="1"]', { state: 'attached', timeout: 30000 });
  await p.evaluate(id => { const c = FESTIVAL_CONFIG[id]; selectSplashFest(c.name, `${c.city} · ${c.dates} ${c.year || ''}`, id); }, fest);
  await p.waitForTimeout(400); await p.locator('.splash-enter-btn').click();
  await p.waitForSelector('.poster-card, .plist-item, .dtab', { timeout: 20000 });
  const r = await p.evaluate(([sim, plan, tab]) => { _simTime = sim;
    const s = plan.map(([t, d, h]) => FILMS.find(f => f.title === t && f.day === d && f.time === h)).filter(Boolean);
    s.forEach(f => watchlist.add(f.title));
    state.set('savedAgenda', { scenarioIdx: 0, schedule: s.map(f => ({ ...f, _title: f.title })) });
    switchMainNav(tab); (tab === 'mnav-cartelera' ? showDayView : showAgView)(); return s.length; }, [sim, plan, tab]);
  await p.waitForTimeout(1500); return { p, c, n: r };
};
export { chromium, fs };
