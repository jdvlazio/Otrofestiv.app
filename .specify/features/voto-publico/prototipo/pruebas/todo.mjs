// Todas las pruebas con un solo comando, varias a la vez, y al final una lista corta de lo que anduvo y lo que no.
// Uso: node pruebas/todo.mjs [--internet] [--solo=texto|texto]   «solo» corre las que tengan ese texto en el nombre del archivo. Con --internet revisa además lo publicado, solo mirando.
import { execFileSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const solo = process.argv.find(x => x.startsWith('--solo='))?.slice(7);
const raiz = new URL('..', import.meta.url).pathname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-todo-')), PUERTO = 8571, ORIGEN = `https://127.0.0.1:${PUERTO}`, abiertos = new Set();
process.on('exit', () => { for (const h of abiertos) h.kill(); }); // también si se cae a mitad: un servidor abierto ocuparía el puerto de la próxima
// Cada una: qué comprueba, cuánto computador ocupa, y el comando.
const u = (...x) => ['--test', '--test-reporter=tap', ...x.map(f => `pruebas/${f}.test.mjs`)], pg = { MOTOR: 'postgres' };
const lista = [
  ['Guardianes', 1, ['--no-warnings', 'guardianes.mjs']], ['Reglas de las páginas', 1, u('dominio', 'nombres')],
  ['Reglas', 1, u('reglas')], ['Reglas, en la base real', 1, u('reglas'), pg], ['Festivales que no se mezclan', 1, u('festivales')], ['Festivales, en la base real', 1, u('festivales'), pg], ['El programa llega solo', 1, u('almacen')], ['El programa llega solo, en la base real', 1, u('almacen'), pg],
  ['El equipo por email', 1, u('equipo')], ['El equipo por email, en la base real', 1, u('equipo'), pg],
  ['El email al votar', 1, u('confirmar')], ['El email al votar, en la base real', 1, u('confirmar'), pg], ['Noches al azar', 1, u('azar')], ['Lo que pasa de verdad', 1, u('escenarios')], ['Lo que pasa de verdad, en la base real', 1, u('escenarios'), pg], ['Lo que pasa de verdad, en pantalla', 1, ['pruebas/escenarios.mjs', T]], ['Muchos a la vez', 2, u('a-la-vez')], ['Permisos, correo y antirobots', 1, u('aislamiento', 'correo', 'robots', 'abre', 'conexion')],
  ['Tres mil personas en una noche', 2, ['pruebas/carga.mjs']], ['Recorrido completo con cámara', 2, ['pruebas/recorrido.mjs']], ['Copia de internet en este computador', 2, ['pruebas/internet.mjs']],
  ['Una noche con tropiezos', 1, ['pruebas/noche.mjs']], ['El momento de votar', 1, ['pruebas/apertura.mjs']], ['Control antirobots de verdad', 1, ['pruebas/robots.mjs']], ['Cerrar sesión', 1, ['pruebas/salir.mjs']], ['El equipo con su cuenta', 1, ['pruebas/cuenta.mjs']], ['El QR del celular y de las billeteras, frente a la cámara', 1, ['pruebas/qr.mjs']], ['Quien revisa la app para las tiendas', 1, ['pruebas/muestra.mjs']], ['La app y el equipo en el mismo sitio', 1, ['pruebas/convivencia.mjs']],  ['La versión nueva llega sola', 1, ['pruebas/actualizar.mjs']],
  ['Sin internet', 1, ['pruebas/sin-internet.mjs']],
  ['Fallas graves que no pueden volver', 1, ['pruebas/graves.mjs', ORIGEN]], ['Cuidados de quien coordina', 1, ['pruebas/cuidados.mjs', ORIGEN]],
  ['Pantallas del público', 1, ['pruebas/ficha.mjs', ORIGEN, T]], ['Pantallas del voluntario', 1, ['pruebas/voluntario.mjs', ORIGEN, T]], ['Pantallas de quien coordina', 1, ['pruebas/coordinador.mjs', ORIGEN, T]],
  ['Todas las pantallas de la noche', 1, ['pruebas/pantallas.mjs', T]], ['Tarjeta de Apple', 1, ['pruebas/wallet.mjs']], ['Tarjeta de Google', 1, ['pruebas/wallet-google.mjs']],
  // Sola: ocupa todo el cupo, y ella misma cuida la memoria.
  ['Las pruebas notan los errores', 99, ['pruebas/mutaciones.mjs']], ...(process.argv.includes('--internet') ? [['Lo publicado en internet', 1, ['pruebas/vivo.mjs']]] : []),
].filter(([, , c]) => (!solo || new RegExp(solo).test(c.join())) && c.filter(x => x.startsWith('pruebas/')).every(x => fs.existsSync(path.join(raiz, x))));
const LARGAS = ['mutaciones', 'salir', 'cuidados', 'robots.mjs', 'graves', 'reglas', 'recorrido', 'noche', 'azar'], largo = ([, , c]) => { const i = LARGAS.findIndex(x => c.join().includes(x)); return i < 0 ? 0 : LARGAS.length - i; };
const abrir = (args, env = {}) => { const e = { ...process.env, ...env }; delete e.NODE_TEST_CONTEXT; const h = spawn('node', args, { cwd: raiz, env: e, stdio: ['ignore', 'pipe', 'pipe'] }); abiertos.add(h); h.on('exit', () => abiertos.delete(h)); return h; };
// Con menos de 40 % de memoria libre, la próxima espera (hasta 10 minutos; después no corre y queda en MAL).
const libre = () => { try { return +/(\d+)%/.exec(execFileSync('/usr/bin/memory_pressure', ['-Q'], { encoding: 'utf8' }))[1]; } catch { return 100 * os.freemem() / os.totalmem(); } };
const conMemoria = async p => { for (let v = 0; libre() < 40; v++) { if (v === 120) return { nombre: p[0], bien: false, seg: 600, s: 'Error: no hay memoria libre suficiente' }; await new Promise(r => setTimeout(r, 5e3)); } return correr(p); };
const correr = ([nombre, , args, env]) => new Promise(r => { const a = Date.now(), h = abrir(args, env); let s = ''; for (const x of [h.stdout, h.stderr]) x.on('data', d => { s += d; });
  const plazo = setTimeout(() => { s += '\nse pasó del tiempo'; h.kill(); }, args.join().includes('mutaciones') ? 2 * 36e5 : 600e3); h.on('exit', c => { clearTimeout(plazo); r({ nombre, bien: c === 0, seg: Math.round((Date.now() - a) / 1000), s }); }); });
// En GitHub, una prueba de pantalla que falla se repite una vez: una pausa de la máquina no es un error del voto, y un error de verdad falla las dos veces.
const detalle = s => s.split('\n').filter(l => /not ok|Error|MAL|error:|expected|actual|waiting for|pruebas\/\S+:\d+/.test(l)).slice(0, 16).join('\n') || s.slice(-800);
const otraVez = async (p, x) => { if (x.bien || !process.env.GITHUB_ACTIONS || !/^pruebas\//.test(p[2][0]) || p[2][0].includes('mutaciones')) return x;
  console.log(`::warning::${p[0]}: falló una vez y se repite.\n${detalle(x.s)}`); return conMemoria(p); };
const sitio = abrir(['servidor.mjs'], { VOTO_PRUEBA: '1', VOTO_DATOS: path.join(T, 'datos'), VOTO_IP: '127.0.0.1', PORT: `${PUERTO}` }); const r = [], inicio = Date.now();
try {
  await new Promise((ok, no) => { sitio.stdout.once('data', ok); sitio.once('exit', () => no(Error('el servidor de prueba no arrancó'))); });
  // Lo que más demora primero, sin pasar de un cupo: que el computador siga sirviendo para otra cosa.
  // Cada una ocupa entre 1 y 2 GB: con más de cuatro a la vez el Mac se quedó sin memoria (25 dic 2026). No subirlo.
  const cupo = 4, cola = [...lista].sort((x, y) => largo(y) - largo(x)); let uso = 0;
  await new Promise(listo => { const seguir = () => { if (!cola.length && !uso) return listo(); for (let i = 0; i < cola.length;) { const p = cola[i], peso = Math.min(p[1], cupo); if (uso + peso > cupo) { i++; continue; } cola.splice(i, 1); uso += peso;
    conMemoria(p).then(x => otraVez(p, x)).then(x => { uso -= peso; r.push(x); console.log(`${x.bien ? 'bien ' : 'MAL  '} ${x.nombre} (${x.seg} s)`); seguir(); }); } }; seguir(); });
} finally { for (const h of abiertos) h.kill(); }
const mal = r.filter(x => !x.bien);
for (const x of mal) { const f = path.join(T, `${x.nombre.replace(/\W+/g, '-')}.txt`); fs.writeFileSync(f, x.s); console.log(`\n${x.nombre}, completo en ${f}\n${detalle(x.s)}`); }
console.log(`\n${r.length - mal.length} de ${lista.length} bien, en ${Math.round((Date.now() - inicio) / 1000)} s`); if (!mal.length) fs.rmSync(T, { recursive: true, force: true }); process.exitCode = mal.length || r.length !== lista.length ? 1 : 0;
