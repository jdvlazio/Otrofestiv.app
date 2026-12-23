// Junta la función de internet en un solo archivo. No publica nada.
// Uso: node empacar-funcion.mjs [archivo de salida]
// Las reglas del programa vienen de la app (programa/reglas.mjs) y arrastran sus dibujos, textos y configuración, que el servidor no usa.
// En una copia aparte, esos módulos quedan con los mismos nombres pero vacíos; los valores sueltos (duración por defecto, dirección de TMDB) se conservan.
// Al final compara: todos los festivales tienen que salir iguales con lo empacado y con el código de siempre.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { isDeepStrictEqual } from 'node:util';
import { convertir } from './programa/convertir.mjs';
const RAIZ = new URL('.', import.meta.url).pathname, REPO = path.join(RAIZ, '../../../..'), salida = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'voto-funcion.js'));
const VACIOS = ['config.js', 'i18n/i18n.js', 'state/state.js', 'storage/storage.js', 'view/components.js', 'domain/festival.js', 'domain/banderas.js'];
// La app dibuja un afiche cuando no hay ninguno; al servidor le alcanza con saber que sería un dibujo.
const DIBUJO = "() => 'data:image/svg+xml,'";
const vacio = (m, x) => typeof x === 'function' ? m === 'view/components.js' ? DIBUJO : '() => undefined' : Array.isArray(x) ? '[]' : x && typeof x === 'object' ? '{}' : JSON.stringify(x) ?? 'undefined';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-empacar-')), P = path.join(T, 'a/b/c/prototipo');
try {
  fs.cpSync(path.join(REPO, 'src'), path.join(T, 'src'), { recursive: true }); fs.mkdirSync(P, { recursive: true });
  for (const f of fs.readdirSync(RAIZ)) if (/^(programa|funcion|web)$|\.mjs$/.test(f)) fs.cpSync(path.join(RAIZ, f), path.join(P, f), { recursive: true });
  for (const m of VACIOS) fs.writeFileSync(path.join(T, 'src', m), Object.entries(await import(path.join(REPO, 'src', m))).map(([n, x]) => `export const ${n} = ${vacio(m, x)};`).join('\n'));
  const armar = (de, a) => execFileSync('deno', ['bundle', '--quiet', '--minify', '--external', 'npm:postgres@4.3.0', path.join(P, de), '-o', a], { stdio: 'inherit' });
  armar('funcion/index.ts', salida); const prueba = path.join(T, 'convertir.mjs'); armar('programa/convertir.mjs', prueba);
  const { convertir: empacado } = await import(prueba), dir = path.join(REPO, 'festivals'); let n = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) { const d = JSON.parse(fs.readFileSync(path.join(dir, f))); if (!d.films) continue; n++;
    if (!isDeepStrictEqual(empacado(d, { id: 'x', nombre: 'x' }), convertir(d, { id: 'x', nombre: 'x' }))) throw Error(`${f} sale distinto empacado`); }
  console.log(`${n} festivales iguales; ${(fs.statSync(salida).size / 1024).toFixed(1)} KB en ${salida}`);
} finally { fs.rmSync(T, { recursive: true, force: true }); }
