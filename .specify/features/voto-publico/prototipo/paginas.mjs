// Qué archivos forman las páginas del voto. Los usan el servidor del computador y compilar.mjs, para que no haya dos listas.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { IMAGENES } from './billetera.mjs';

const aca = r => new URL(r, import.meta.url), raizRepo = '../../../../';
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' };
const cambiar = (t, a, b) => { if (t.split(a).length !== 2) throw Error(`no encontré una sola vez: ${a}`); return t.replace(a, () => b); };

export const CSP_ROBOTS = "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; ";

// Los módulos de la app que hacen falta: los que piden las páginas y los que esos piden a su vez. Se calcula; una lista a mano se vence sola.
const deLaApp = m => { const a = aca(`${raizRepo}src/${m}`); return fs.existsSync(a) && fs.readFileSync(a, 'utf8'); };
export function modulosDeLaApp(propios, leer = deLaApp) {
  const pide = (t, desde) => [...t.replace(/(^|\s)\/\/.*$/gm, '$1').matchAll(/^\s*(?:import|export)\b[^;'"]*?(?:from\s*)?['"]([^'"]+)['"]/gm)].map(x => x[1])
    .flatMap(x => desde === null ? x.startsWith('/src/') ? [x.slice(5)] : [] : /^\.\.?\//.test(x) ? [path.posix.join(path.posix.dirname(desde), x)] : []);
  const son = new Set(), faltan = [], cola = propios.flatMap(t => pide(t, null));
  while (cola.length) { const m = cola.pop(); if (son.has(m)) continue; const t = leer(m); if (!t) { faltan.push(m); continue; } son.add(m); cola.push(...pide(t, m)); }
  return { son: [...son].sort(), faltan };
}
// El estilo de la app: los dos bloques de index.html. Si un día cambian de forma, esto frena; una página sin estilo no se publica.
const PIEZAS_CSS = ['--amber:', '--sp-3:', '--t-sm:', '--content-pad:', '.topbar', '.int-item', '.auth-sheet-body', '.filter-drop', '.pv-rating-sheet', '.empty-state-hero'];
export function cssDeLaApp(html) {
  const css = [...html.matchAll(/^<style[^>]*>([\s\S]*?)<\/style>/gm)].slice(0, 2).map(m => m[1]), t = css.join('\n'), falta = PIEZAS_CSS.filter(x => !t.includes(x));
  if (css.length < 2 || falta.length) throw Error(`index.html cambió de forma: no encontré el estilo de la app (${falta.join(' ') || 'un solo bloque'})`);
  return t;
}

// Sin opciones: las páginas tal cual, con la API en la misma dirección.
// Con { api }: para publicarlas aparte. La función está en otra dirección y la protección (CSP) va dentro de cada página.
// Con { robots }: la clave pública del control antirobots.
export function paginas({ api, robots } = {}) {
  const origen = { '/jsqr.js': 'node_modules/jsqr/dist/jsQR.js', '/qrcode.js': 'node_modules/qrcode-generator/dist/qrcode.mjs' };
  for (const f of fs.readdirSync(aca('./web'), { recursive: true })) if (/\.\w+$/.test(f)) origen[`/${f}`] = `web/${f}`;
  // Fuentes, módulos y estilo salen de la app misma, en lista cerrada: nunca una copia.
  for (const p of [400, 500, 600, 700, 800]) origen[`/fonts/plus-jakarta-sans-latin-${p}-normal.woff2`] = `${raizRepo}fonts/plus-jakarta-sans-latin-${p}-normal.woff2`;
  const propios = Object.values(origen).filter(f => /^web\/.*\.js$/.test(f)).map(f => fs.readFileSync(aca(f), 'utf8')), { son, faltan } = modulosDeLaApp(propios);
  if (faltan.length) throw Error(`módulos que la app no tiene: ${faltan}`);
  for (const m of son) origen[`/src/${m}`] = `${raizRepo}src/${m}`;
  // Las imágenes de la tarjeta de Apple: las lee la función de internet. No se guardan en el celular.
  for (const n of IMAGENES) origen[`/wallet/${n}`] = `wallet/${n}`;
  origen['/'] = 'web/index.html';
  const csp = api && `default-src 'self'; ${robots ? CSP_ROBOTS : ''}connect-src 'self' ${new URL(api).origin}; img-src 'self' data: https:; media-src 'self' blob:; object-src 'none'; form-action 'self'; base-uri 'none'`;
  const sitio = { '/app.css': { tipo: MIME.css, leer: () => cssDeLaApp(fs.readFileSync(aca(`${raizRepo}index.html`), 'utf8')) } };
  for (const [ruta, archivo] of Object.entries(origen)) {
    const ext = archivo.split('.').pop(), crudo = () => fs.readFileSync(aca(archivo));
    sitio[ruta] = { tipo: MIME[ext], leer: !api ? crudo
      : ext === 'html' ? () => cambiar(String(crudo()), '<meta name="robots" content="noindex">', `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="robots" content="noindex">`)
      : ruta === '/datos/red.js' ? () => cambiar(String(crudo()), "const API = '/api';", `const API = ${JSON.stringify(api.replace(/\/$/, ''))};`) : crudo };
  }
  if (robots) { const { leer } = sitio['/robots.js']; sitio['/robots.js'].leer = () => cambiar(String(leer()), "const CLAVE = '';", `const CLAVE = ${JSON.stringify(robots)};`); }
  const guardadas = Object.keys(sitio).filter(r => r !== '/sw.js' && !r.startsWith('/wallet/')), plantilla = sitio['/sw.js'].leer;
  sitio['/sw.js'].leer = () => { const h = crypto.createHash('sha256'); for (const r of guardadas) h.update(r).update(sitio[r].leer());
    return String(plantilla()).replace('VERSION', h.digest('hex').slice(0, 12)).replace('LISTA = []', `LISTA = ${JSON.stringify(guardadas)}`); };
  return sitio;
}
