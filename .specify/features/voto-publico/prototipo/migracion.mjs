// Arma la migración de instalación nueva desde esquema.sql + aislar.sql: node migracion.mjs > migracion-propuesta.sql
// Con «limites»: la migración que se suma a la ya instalada, node migracion.mjs limites > migracion-limites.sql
import fs from 'node:fs';
const leer = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const cambiar = (s, a, b) => { if (!s.match(a)) throw Error('no encontré ' + a); return s.replace(a, b); };
if (process.argv[2] === 'limites') { process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n' + leer('limites.sql') + '\n' + leer('aislar.sql')); process.exit(); }
// Con «qr»: el código del QR para la base ya instalada, node migracion.mjs qr > migracion-qr.sql
if (process.argv[2] === 'qr') { process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n' + leer('esquema.sql').match(/^alter table voto\.pase add column .*$/m)[0] + '\n'); process.exit(); }
// Con «festivales»: varios festivales en la base ya instalada, node migracion.mjs festivales > migracion-festivales.sql
// Lleva todas las reglas (se pueden aplicar de nuevo) y los permisos. Entra entera o no entra.
if (process.argv[2] === 'festivales') { process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n'
  // Primero todas las tablas a la vez: si alguien las está usando, espera poco y falla entera, sin trabarse a medias. Se puede repetir.
  + `set local lock_timeout='5s';\nlock table voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.sesion,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria in access exclusive mode;\n` + leer('esquema.sql') + "\nupdate voto.festival set prueba=true where id='prueba';\n" + leer('aislar.sql')); process.exit(); }
// Con «abre»: la hora en que abre el voto y el arreglo de «escanear» y «deshacer» (23 dic), para la base ya instalada, node migracion.mjs abre > migracion-abre.sql
if (process.argv[2] === 'abre') { process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n' + ['abre','escanear','deshacer'].map(f => leer('esquema.sql').match(new RegExp(`^create or replace function voto\\.${f}\\([\\s\\S]*?\\$\\$;$`, 'm'))[0]).join('\n')
  // Reemplazar una función borra su search_path fijo: se vuelve a poner, como en aislar.sql.
  + '\nalter function voto.abre(text) set search_path to pg_catalog, pg_temp;\nalter function voto.escanear(text,text,text,timestamptz,timestamptz) set search_path to pg_catalog, pg_temp;\nalter function voto.deshacer(text,bigint,timestamptz) set search_path to pg_catalog, pg_temp;\n'); process.exit(); }
// «almacen» y «equipo» ya se aplicaron: quedan como se aplicaron, en pruebas/publicado. Con «funciones»: sumar y quitar gente en una función, para la base ya instalada, node migracion.mjs funciones > migracion-funciones.sql
// Lleva todas las reglas y los permisos, como «festivales»: se puede repetir y entra entera o no entra. La función publicada antes sigue andando con ella.
if (process.argv[2] === 'funciones') { process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n'
  + `set local lock_timeout='5s';\nlock table voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.sesion,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria in access exclusive mode;\n` + leer('esquema.sql') + '\n' + leer('aislar.sql')
  // El nombre que se le ponía a quien borró su cuenta.
  + "\nupdate voto.voluntario set nombre='Colaborador' where nombre='Voluntario';\n"); process.exit(); }
let e = cambiar(leer('esquema.sql'), /^drop function if exists [^;]*;[ \t]*\n?/gim, '');
e = cambiar(e, /create schema if not exists voto/i, 'create schema voto');
// Si el rol ya existiera, que falle: nunca heredar permisos viejos.
let a = cambiar(leer('aislar.sql'), /do \$\$ begin\s+if not exists\(select 1 from pg_roles[\s\S]*?end \$\$;/, 'create role voto_servidor nologin noinherit;');
a = cambiar(a, /^.*drop policy if exists.*\n/m, '');
process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n' + e + '\n' + a);
