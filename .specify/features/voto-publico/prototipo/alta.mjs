// Quién coordina cada festival, en internet. Lo usa Otrofestiv; el coordinador después invita a sus voluntarios desde la app.
// node alta.mjs                              → los festivales y quién coordina
// node alta.mjs crear <id> «<nombre>»        → festival sin programa. El id es el que va a tener en la app: así las funciones llegan solas
// node alta.mjs sumar <id> <email>           → ese email coordina. No se envía correo: hay que avisarle
// node alta.mjs quitar <id> <email>          → deja de coordinar al instante, y el enlace con clave que hubiera deja de abrir
// node alta.mjs programa <id> [forzar]       → trae el programa ahora; con «forzar» acepta también un cambio muy grande
// node alta.mjs muestra                      → el festival de muestra, para que Apple y Google revisen la cámara (muestra.mjs). Se puede repetir
// La clave general vive en ~/.otrofestiv y nunca se muestra; los enlaces con clave tampoco.
import fs from 'node:fs'; import os from 'node:os';
const API = process.env.VOTO_API ?? 'https://isyvfjjnlgyewkpufcjs.supabase.co/functions/v1/voto', ORIGEN = process.env.VOTO_ORIGEN ?? 'https://voto.otrofestiv.app';
const clave = process.env.VOTO_GENERAL ?? fs.readFileSync(`${os.homedir()}/.otrofestiv/voto-general.txt`, 'utf8').trim();
const FALLAS = { correo: 'Ese email no sirve, o no coordina ese festival.', festival: 'No existe ese festival: mirá la lista con «node alta.mjs».', existe: 'Ese festival ya existe.', datos: 'Falta el id o el nombre.', clave: 'La clave general no abrió.', almacén: 'No se pudo leer el programa publicado. Probá de nuevo.' };
const pedir = async (ruta, datos = {}) => {
  const r = await fetch(`${API}/general/${ruta}`, { method: 'POST', headers: { origin: ORIGEN }, body: JSON.stringify({ clave, ...datos }) }), x = await r.json().catch(() => ({ error: `servidor (${r.status})` }));
  if (x.error) { console.error(FALLAS[x.error] ?? x.error); process.exit(1); } return x;
};
// Lo que no entró del programa nuevo: por qué, y con qué comando se acepta después de mirarlo.
const deSuPrograma = ({ id, programa: p }) => !p?.falla && !p?.ignoradas ? '' : `\n   PROGRAMA: ${p.falla ? `no entró (${p.falla})` : `${p.ignoradas} funciones no cambiaron porque ya tenían entradas o votos${p.cuales ? `: ${p.cuales.join(', ')}` : ''}`}\n   Después de mirarlo: node alta.mjs programa ${id} forzar`;
const [que = 'ver', id, dato] = process.argv.slice(2);
if (que === 'ver') for (const f of (await pedir('ver')).festivales) console.log(`${f.id} · ${f.nombre} · ${f.funciones} funciones\n${(f.coordinadores ?? []).map(c => `   ${c.correo}: ${c.estado}`).join('\n') || '   sin coordinador'}${deSuPrograma(f)}`);
else if (que === 'programa') { const r = await pedir('programa', { id, forzar: dato === 'forzar' }); console.log(r.igual ? 'El programa ya está al día.' : `Programa al día.${r.ignoradas ? ` ${r.ignoradas} funciones no cambiaron: ya tenían entradas o votos.` : ''}`); }
else if (que === 'crear') { await pedir('crear', { vacio: { id, nombre: dato, almacen: id } }); console.log(`${dato}: creado, sin programa todavía.`); }
else if (que === 'sumar') { await pedir('sumar', { id, correo: dato }); console.log(`${dato} ya puede entrar: Cuenta → Coordinador. Tiene 14 días para su primer ingreso. Falta avisarle.`); }
else if (que === 'quitar') { await pedir('quitar', { id, correo: dato }); console.log(`${dato} ya no coordina. Si alguien más usaba el enlace con clave de ese festival, también dejó de abrir.`); }
else if (que === 'muestra') { const { qr } = await pedir('muestra'); console.log(`Festival de muestra listo. QR del público de muestra:\n${qr.join('\n')}`); }
else { console.error('Uso: node alta.mjs [crear|sumar|quitar|programa] <id> <nombre o email>'); process.exit(1); }
