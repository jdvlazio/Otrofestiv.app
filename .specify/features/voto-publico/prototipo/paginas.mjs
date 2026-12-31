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

// Las páginas del equipo van dentro de la app, en otrofestiv.app/equipo/; las del público, aparte. Cada juego lleva solo lo suyo.
const SOLO_PUBLICO = /^(index|votar)\.html$|^(pase|votar|robots|email)\.js$|\.(svg|png)$/, SOLO_EQUIPO = /^equipo\.(html|js)$/, EQUIPO = '/equipo';
// Dónde se inicia sesión: la dirección y la clave pública son las de la app, leídas de su código.
function cuentasDeLaApp() {
  const t = fs.readFileSync(aca(`${raizRepo}src/controller/auth.js`), 'utf8'), de = n => new RegExp(`${n}='([^']+)'`).exec(t)?.[1], url = de('_SB_URL'), clave = de('_SB_KEY');
  if (!url || !clave) throw Error('auth.js cambió de forma: no encontré las cuentas'); return { url, clave };
}
// Todo lo propio pasa a colgar de /equipo: así el guardado sin internet de estas páginas no depende del de la app, ni lo toca.
function colgar(sitio) {
  const rutas = new Set(Object.keys(sitio).filter(r => r !== '/')), mudar = t => t.replace(/(["'])(\/[\w./-]+)\1/g, (x, c, r) => rutas.has(r) || r === '/version.json' ? `${c}${EQUIPO}${r}${c}` : x);
  const una = x => /^(text\/|font)/.test(x.tipo) && !x.tipo.startsWith('font') ? { ...x, leer: () => mudar(String(x.leer())) } : x;
  return Object.fromEntries(Object.entries(sitio).filter(([r]) => r !== '/equipo.html').map(([r, x]) => [`${EQUIPO}${r}`, una(x)]));
}

// Sin opciones: las páginas tal cual, con la API en la misma dirección.
// Con { api }: para publicarlas aparte. La función está en otra dirección y la protección (CSP) va dentro de cada página.
// Con { robots }: la clave pública del control antirobots.
// Con { equipo }: las de quien coordina y quien escanea, con cuenta.
export function paginas({ api, robots, equipo } = {}) {
  // Copias fijas (librerias/): publicar la app no depende de bajar nada.
  const origen = { '/jsqr.js': 'librerias/jsQR.js', '/qrcode.js': 'librerias/qrcode.mjs' };
  for (const f of fs.readdirSync(aca('./web'), { recursive: true })) if (/\.\w+$/.test(f) && !(equipo ? SOLO_PUBLICO : SOLO_EQUIPO).test(f)) origen[`/${f}`] = `web/${f}`;
  // Fuentes, módulos y estilo salen de la app misma, en lista cerrada: nunca una copia.
  for (const p of [400, 500, 600, 700, 800]) origen[`/fonts/plus-jakarta-sans-latin-${p}-normal.woff2`] = `${raizRepo}fonts/plus-jakarta-sans-latin-${p}-normal.woff2`;
  const propios = Object.values(origen).filter(f => /^web\/.*\.js$/.test(f)).map(f => fs.readFileSync(aca(f), 'utf8')), { son, faltan } = modulosDeLaApp(propios);
  if (faltan.length) throw Error(`módulos que la app no tiene: ${faltan}`);
  for (const m of son) origen[`/src/${m}`] = `${raizRepo}src/${m}`;
  // Las imágenes de la tarjeta de Apple: las lee la función de internet. No se guardan en el celular.
  if (!equipo) for (const n of IMAGENES) origen[`/wallet/${n}`] = `wallet/${n}`;
  origen['/'] = equipo ? 'web/equipo.html' : 'web/index.html';
  const cuentas = equipo && api && cuentasDeLaApp();
  const csp = api && `default-src 'self'; ${robots ? CSP_ROBOTS : ''}connect-src 'self' ${new URL(api).origin}${cuentas ? ` ${cuentas.url}` : ''}; img-src 'self' data: https:; media-src 'self' blob:; object-src 'none'; form-action 'self'; base-uri 'none'`;
  const sitio = { '/app.css': { tipo: MIME.css, leer: () => cssDeLaApp(fs.readFileSync(aca(`${raizRepo}index.html`), 'utf8')) } };
  for (const [ruta, archivo] of Object.entries(origen)) {
    const ext = archivo.split('.').pop(), crudo = () => fs.readFileSync(aca(archivo));
    sitio[ruta] = { tipo: MIME[ext], leer: !api ? crudo
      : ext === 'html' ? () => cambiar(String(crudo()), '<meta name="robots" content="noindex">', `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="robots" content="noindex">`)
      : ruta === '/datos/red.js' ? () => { const t = cambiar(String(crudo()), "const API = '/api';", `const API = ${JSON.stringify(api.replace(/\/$/, ''))};`);
        return cuentas ? cambiar(t, "const CUENTAS = { url: '', clave: 'prueba' };", `const CUENTAS = ${JSON.stringify(cuentas)};`) : t; } : crudo };
  }
  if (robots) { const { leer } = sitio['/robots.js']; sitio['/robots.js'].leer = () => cambiar(String(leer()), "const CLAVE = '';", `const CLAVE = ${JSON.stringify(robots)};`); }
  return conGuardado(equipo ? colgar(sitio) : sitio, equipo ? `${EQUIPO}/sw.js` : '/sw.js');
}
// La lista y la versión de lo que queda en el celular se sacan de lo que de verdad se publica.
// La versión va también en la dirección de cada pieza: el celular nunca junta piezas de dos versiones, aunque no pueda guardar las páginas.
const PIDE = /((?:\bfrom|\bimport)\s*\(?\s*)(['"])((?:\.{0,2}\/)[^'"?]+\.js)\2/g;
function conGuardado(sitio, sw) {
  const base = sw.slice(0, -'/sw.js'.length), guardadas = Object.keys(sitio).filter(r => r !== sw && !r.startsWith('/wallet/')), crudas = Object.fromEntries(Object.entries(sitio).map(([r, x]) => [r, x.leer]));
  let hecha; const version = () => { if (!hecha) { const h = crypto.createHash('sha256'); for (const r of guardadas) h.update(r).update(crudas[r]()); hecha = h.digest('hex').slice(0, 12); } return hecha; };
  const sinNotas = t => t.replace(/(^|\s)\/\/.*$/gm, '$1');
  // Todo lo que pide una página, para bajarlo junto y no de a una pieza.
  const piezas = desde => { const son = new Set(), cola = [desde]; while (cola.length) { const r = cola.pop(); if (son.has(r) || !crudas[r]) continue; son.add(r);
    for (const m of sinNotas(String(crudas[r]())).matchAll(PIDE)) cola.push(path.posix.resolve(path.posix.dirname(r), m[3])); } return [...son]; };
  for (const r of guardadas) {
    const { tipo } = sitio[r];
    if (tipo === MIME.js) sitio[r].leer = () => String(crudas[r]()).replace(PIDE, (x, a, c, d) => `${a}${c}${d}?v=${version()}${c}`).replace("const VERSION = '';", () => `const VERSION = '${version()}';`);
    if (tipo === MIME.html) sitio[r].leer = () => { const t = String(crudas[r]()), entrada = /type="module" src="([^"]+)"/.exec(t)[1];
      return t.replace(/(href|src)="(\/[^"?]+\.(?:css|js))"/g, (x, a, d) => `${a}="${d}?v=${version()}"`)
        .replace('</head>', () => `${piezas(entrada).map(p => `<link rel="modulepreload" href="${p}?v=${version()}">`).join('')}</head>`); };
  }
  sitio[`${base}/version.json`] = { tipo: 'application/json', leer: () => JSON.stringify({ version: version() }) };
  sitio[sw].leer = () => String(crudas[sw]()).replace('VERSION', version()).replace('LISTA = []', `LISTA = ${JSON.stringify(guardadas)}`);
  return sitio;
}
