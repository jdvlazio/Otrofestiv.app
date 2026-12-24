// Arma la carpeta de páginas para publicarlas aparte. No publica nada.
// Uso: node compilar.mjs <dirección de la función> <dirección de las páginas> [carpeta, por defecto ./salida]
//      node compilar.mjs --equipo <dirección de la función> <carpeta de la app>   Pone las páginas del equipo en <carpeta>/equipo.
// VOTO_ROBOTS_SITIO: la clave pública del control antirobots.
import fs from 'node:fs';
import path from 'node:path';
import { paginas } from './paginas.mjs';

if (process.argv[2] === '--equipo') {
  const [, , , api, app] = process.argv; if (!api || !app) { console.error('Uso: node compilar.mjs --equipo <dirección de la función> <carpeta de la app>'); process.exit(1); }
  const sitio = paginas({ api, equipo: true }), destino = path.join(app, 'equipo');
  if (fs.existsSync(destino)) throw Error(`${destino} ya existe`);
  for (const [ruta, { leer }] of Object.entries(sitio)) { const a = path.join(app, ruta.endsWith('/') ? `${ruta}index.html` : ruta); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, leer()); }
  // El QR del festival de muestra, en una dirección fija: Google la pide para revisar la cámara. No sirve en ningún otro festival. Sale de qr-muestra.mjs.
  fs.copyFileSync(new URL('qr-muestra.png', import.meta.url), path.join(destino, 'qr-muestra.png'));
  console.log(`${Object.keys(sitio).length} archivos en ${destino}`); process.exit(0);
}
const [, , api, web, salida = new URL('./salida', import.meta.url).pathname] = process.argv;
if (!api || !web) { console.error('Uso: node compilar.mjs <dirección de la función> <dirección de las páginas> [carpeta]'); process.exit(1); }
new URL(api); const { hostname } = new URL(web), robots = process.env.VOTO_ROBOTS_SITIO, sitio = paginas({ api, robots });
if (!robots) console.error('Sin VOTO_ROBOTS_SITIO: la inscripción queda sin control antirobots');
// Solo se vacía una carpeta hecha por este programa.
if (fs.existsSync(salida) && fs.readdirSync(salida).length) { if (!fs.existsSync(path.join(salida, '.nojekyll'))) throw Error(`${salida} tiene otras cosas`); fs.rmSync(salida, { recursive: true }); }
for (const [ruta, { leer }] of Object.entries(sitio)) if (ruta !== '/') { const a = path.join(salida, ruta); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, leer()); }
fs.writeFileSync(path.join(salida, '.nojekyll'), ''); fs.writeFileSync(path.join(salida, 'CNAME'), `${hostname}\n`);
console.log(`${Object.keys(sitio).length - 1} archivos en ${salida}`);
