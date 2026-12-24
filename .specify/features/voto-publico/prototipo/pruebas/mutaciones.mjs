// ¿Las pruebas se darían cuenta? Rompe una regla por vez, en una copia, y exige que alguna prueba falle.
// Uso: node pruebas/mutaciones.mjs [parte del nombre, o 1/3 para la primera de tres tandas]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const raiz = new URL('..', import.meta.url).pathname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'voto-mut-')), E = 'esquema.sql', L = 'limites.sql', N = 'nucleo.mjs', A = 'api.mjs', C = 'programa/convertir.mjs', R = 'programa/reglas.mjs', V = 'programa/revisar.mjs', J = 'web/dominio/jornada.js';
const roturas = [
  ['la puerta dice la duración de una sola de las dos', N, "sum((y.datos->>'duracion')::int) end", '0 end'],
  ['la obra llega sin país ni año', E, "x.seccion,nullif(x.datos,'null')\n", 'x.seccion,null::jsonb\n'],
  ['se vota el programa entero', E, "if voto.es_programa(x.id) then return", 'if false then return'],
  ['el programa sale en el acta', E, "where f.obra=ob.id) group by", 'where false and f.obra=ob.id) group by'],
  ['un recordatorio por cada corto', E, 'and f.programa is null and p_ahora>=voto.abre(f.id)', 'and p_ahora>=voto.abre(f.id)'],
  ['recordar a quien ya votó un corto', E, 'f.id in(x.id,x.programa)', 'f.id=x.id'],
  ['corregir deja atrás los votos de los cortos', E, 'x.con=p_de and y.con=p_a and y.obra=x.obra', 'false and x.con=p_de and y.con=p_a and y.obra=x.obra'],
  ['deshacer no devuelve los votos de los cortos', E, 'x.con=c.a and y.con=c.de and y.obra=x.obra', 'false and x.con=c.a and y.con=c.de and y.obra=x.obra'],
  ['los cortos aparecen sueltos en el pase', N, 'and f.programa is null order by f.inicio,f.duracion', 'order by f.inicio,f.duracion'],
  ['un programa repetido toma los cortos de otra función', C, 'partesDe.set(suId, [', 'partesDe.set(suId, suyas.length ? [] : ['],
  ['se vota antes de tiempo', E, "if p_ahora < voto.abre(x.id) then", 'if false then'],
  ['el voto abre media hora tarde', E, 'mins=>greatest(x.duracion-10,20)) from voto.funcion', 'mins=>greatest(x.duracion+30,20)) from voto.funcion'],
  ['en una obra corta se vota con la entrada abierta', E, 'mins=>greatest(x.duracion-10,20)) from voto.funcion', 'mins=>(x.duracion-10)) from voto.funcion'],
  ['se vota después del cierre', E, 'if (p_ahora < voto.cierra_para(p_pase,x.id)) is not true then', 'if false then'],
  ['dos votos por la misma obra', E, "then return jsonb_build_object('error','ya_voto_obra'); end if;", 'then null; end if;'],
  ['votar en una función cancelada', E, "if x.cancelada then return jsonb_build_object('error','cancelada'); end if;", ''],
  ['un puntaje de 6', E, 'p_puntaje not between 1 and 5', 'p_puntaje not between 1 and 6'],
  ['escanear en otro festival', E, ' or v.festival is distinct from voto.festival_de(x.id)', ''],
  ['voluntario dado de baja sigue contando', E, "elsif not v.activo then est:='revisar'", "elsif false then est:='revisar'"],
  ['puerta no asignada sigue contando', E, 'elsif not exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_funcion) then', 'elsif false then'],
  ['fuera de horario sigue contando', E, "p_hora > x.inicio+interval '20 min' or", ''],
  ['pase creado con la función empezada', E, "if pa.creado > x.inicio+interval '20 min' then", 'if false then'],
  ['el acta antes de tiempo', E, 'if (p_ahora >= voto.cierre_general(p_fest)) is not true then', 'if false then'],
  ['el acta suma con entradas sin revisar', E, "when por_revisar>0 then 'escaneos por revisar'", ''],
  ['el acta mezcla festivales', E, 'join voto.obra b on b.id=v.obra and b.festival=p_fest', 'join voto.obra b on b.id=v.obra'],
  ['el empate sin mirar votos', E, 'nulls last, votos desc)', 'nulls last)'],
  ['deshacer borra la entrada escaneada después', E, "case when est='ok' then jsonb_build_object", "case when false then jsonb_build_object"],
  ['deshacer borra la entrada propia', E, 'and e.tapado is not null;\n  if misma', 'and false;\n  if misma'],
  ['un QR con firma falsa', N, 'return ok ? (await uno(', 'return true ? (await uno('],
  ['un enlace de voto con firma falsa', N, 'crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(buena)) ?', 'true ?'],
  ['intentos de código sin límite', N, ' and intentos<5 returning hash', ' returning hash'],
  ['el código no vence', N, 'and vence>$2 and', 'and $2::timestamptz is not null and'],
  ['sin tope por día', L, '>=p_max_dia then', '>=p_max_dia*1000 then'],
  ['recordatorio a quien ya votó', E, 'where v.pase=e.pase and f.id in(x.id,x.programa)', 'where false and v.pase=e.pase and f.id in(x.id,x.programa)'],
  ['recordatorios sin tope', E, 'n:=least(60, p_dia-', 'n:=least(60, 1000+p_dia-'],
  ['la entrada por revisar no se ve', N, "e.estado in('ok','revisar') or", "e.estado='ok' or"],
  ['la entrada rechazada desaparece', N, " or (e.estado='no' and e.decidido)", ''],
  ['la clave general abierta', A, 'return clave && igual(b.clave, clave) &&', 'return clave &&'],
  ['una función cancelada por el festival se sigue votando', C, "if (a?.type === 'cancelled') continue;", ''],
  ['un aviso solo informativo cancela', R, "x?.type !== 'info' && ", ''],
  ['una función doble pide dos entradas', C, 'if (f !== l[0]) f.con = l[0].id;', ''],
  ['una hora que no existe entra', R, '&& +m[1] < 24', ''],
  ['una función doble apunta a otra sala', V, '&& y.sala === x.sala', ''],
  ['el programa que falla no deja aviso', N, 'if (mal) return await api.anotarPrograma(fest, { archivo: entrada.archivo, falla: mal }),', 'if (mal) return'],
  ['la puerta de la página cierra tarde', 'web/dominio/puerta.js', 'DESPUES = 20', 'DESPUES = 25'],
  ['funciones: repartir deshace lo decidido a mano', E, 'select coalesce((p_cambios->>p_funcion)::boolean,voto.le_toca', 'select coalesce(voto.le_toca'],
  ['funciones: quitar a quien ya escaneó', E, 'if not p_si and exists(select 1 from voto.escaneo', 'if false and exists(select 1 from voto.escaneo'],
  ['funciones: asignar en otro festival', E, 'where x.id=p_funcion and o.festival=p_fest and x.con', 'where x.id=p_funcion and x.con'],
  ['funciones: vuelve con lo de antes de la baja', E, 'where id=e.voluntario and activo)', 'where id=e.voluntario)'],
  ['funciones: invitar desde una función borra las salas', E, 'case when activo and p_cubre', 'case when false and p_cubre'],
  ['funciones: la página no ve lo decidido a mano', J, 'v.cambios?.[f.id] ?? ', ''],
  ['un voluntario cubre cualquier día', J, '(!v.cubre.dias.length || v.cubre.dias.includes(fecha(f.inicio)))', 'true'],
  ['equipo: no cortar la sesión al quitar a alguien', 'equipo.mjs', "await q('delete from voto.equipo_sesion where correo_norm=$1', [cuenta(correo)]); await suma('quitar", "await suma('quitar"],
  ['equipo: revivir la sesión al invitar de nuevo', E, '    delete from voto.equipo_sesion where correo_norm=p_norm;', ''],
  ['equipo: coordinar cualquier festival', 'equipo.mjs', "where e.festival=$1 and e.correo_norm=$2 and e.rol='coordinador'", "where $1::text is not null and e.correo_norm=$2 and e.rol='coordinador'"],
  ['equipo: un voluntario que coordina', 'equipo.mjs', "and e.correo_norm=$2 and e.rol='coordinador' and ${PERMITIDO}", "and e.correo_norm=$2 and ${PERMITIDO}"],
  ['equipo: la cuenta de revisores entra a cualquier festival', 'equipo.mjs', "where correo_norm=$1 and ${PERMITIDO} and voto", "where correo_norm=$1 and voto"],
  ['equipo: la cuenta de revisores coordina', 'equipo.mjs', "and e.rol='coordinador' and ${PERMITIDO} and voto", "and e.rol='coordinador' and voto"],
  ['equipo: la cuenta de revisores escanea en un festival de verdad', 'equipo.mjs', "and e.rol='voluntario' and ${PERMITIDO}`", "and e.rol='voluntario'`"],
  ['un QR ya entregado se puede cambiar', E, 'or old.qr is distinct from new.qr) execute', ') execute'],
  ['un pase que la puerta no lee entra a la base', E, "and (qr like 'muestra-%')=(id like 'muestra-%'))", ')'],
  ['se entrega un QR sin leerlo antes', N, 'if (!para(t, ', 'if (false && !para(t, '],
  ['se firma con otra clave sin que nadie lo note', N, ".huella !== huellaLlave) throw", ".huella === 'x') throw"],
  ['el lector deja de leer los QR de hoy', 'web/dominio/qr.js', '/^(OV2', '/^(OV3'],
  ['equipo: el QR de una persona entra al festival de muestra', 'nucleo.mjs', 'if (pase && deAca(pase, v.festival) &&', 'if (pase &&'],
  ['equipo: un revisor que elimina su cuenta saca a los demás', 'equipo.mjs', "where hash=$1', [clave(sesion)]); return { ok: true }; }", "where correo_norm=$1', [c]); return { ok: true }; }"],
  ['equipo: un revisor elimina su cuenta y deja afuera al próximo', 'equipo.mjs', "if (c === DEMO) {", "if (false) {"],
].filter((r, i) => { const [, n, de] = /^(\d)\/(\d)$/.exec(process.argv[2] ?? '') ?? []; return n ? i % de === n - 1 : r[0].includes(process.argv[2] ?? ''); });
// Primero, sin romper nada: si algo ya falla, cualquier rotura parecería detectada.
roturas.unshift(['sin romper nada', E, '', '']);
const correr = async ([nombre, archivo, de, a], i) => {
  const d = path.join(T, `${i}`, 'a', 'b', 'c', 'prototipo'); fs.mkdirSync(d, { recursive: true });
  for (const x of ['src', 'festivals', 'package.json']) fs.symlinkSync(path.join(raiz, '../../../..', x), path.join(T, `${i}`, x)); // las reglas y los datos de la app
  for (const f of fs.readdirSync(raiz)) if (!['node_modules', '.local', 'salida'].includes(f)) fs.cpSync(path.join(raiz, f), path.join(d, f), { recursive: true });
  fs.symlinkSync(path.join(raiz, 'node_modules'), path.join(d, 'node_modules'));
  const t = fs.readFileSync(path.join(d, archivo), 'utf8'); if (de && t.split(de).length !== 2) return [nombre, 'NO SE PUDO ROMPER: el texto cambió'];
  fs.writeFileSync(path.join(d, archivo), t.replace(de, () => a));
  // Alcanza con la primera que falle.
  const quien = await new Promise(r => { const env = { ...process.env, NOCHES: '40' }; delete env.NODE_TEST_CONTEXT; const h = spawn('node', ['--test', '--test-reporter=tap', ...['dominio', 'almacen', 'reglas', 'festivales', 'equipo', 'azar'].map(x => `pruebas/${x}.test.mjs`).filter(x => fs.existsSync(path.join(d, x)))], { cwd: d, env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] }); let s = '';
    h.stdout.on('data', x => { s += x; const m = /^\s*not ok \d+ - (.*)\n/m.exec(s); if (m) { r(m[1]); try { process.kill(-h.pid); } catch {} } }); h.on('exit', () => r(null)); });
  if (!de) return [nombre, quien && `ya falla «${quien}»`, 'nada'];
  return [nombre, quien ? null : 'NINGUNA PRUEBA LO NOTÓ', quien];
};
const r = []; let i = 0; try { await Promise.all(Array.from({ length: Math.min(6, os.cpus().length >> 1) }, async () => { while (i < roturas.length) { const n = i++, x = await correr(roturas[n], n); r.push(x); console.log(x[1] ? `MAL   ${x[0]}: ${x[1]}` : `bien  ${x[0]} → la nota «${x[2]}»`); } })); }
finally { fs.rmSync(T, { recursive: true, force: true }); }
const mal = r.filter(x => x[1]).length; console.log(mal ? `${mal} mal` : `${r.length - 1} de ${r.length - 1} roturas detectadas`); process.exitCode = mal ? 1 : 0;
