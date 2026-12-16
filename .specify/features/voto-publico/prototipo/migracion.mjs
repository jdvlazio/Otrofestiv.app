// Arma la migración de instalación nueva desde esquema.sql + aislar.sql: node migracion.mjs > migracion-propuesta.sql
import fs from 'node:fs';
const leer = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const cambiar = (s, a, b) => { if (!s.match(a)) throw Error('no encontré ' + a); return s.replace(a, b); };
let e = cambiar(leer('esquema.sql'), /^drop function if exists [^;]*;[ \t]*\n?/gim, '');
e = cambiar(e, /create schema if not exists voto/i, 'create schema voto');
// Si el rol ya existiera, que falle: nunca heredar permisos viejos.
let a = cambiar(leer('aislar.sql'), /do \$\$ begin\s+if not exists\(select 1 from pg_roles[\s\S]*?end \$\$;/, 'create role voto_servidor nologin noinherit;');
a = cambiar(a, /^.*drop policy if exists.*\n/m, '');
process.stdout.write('-- Generada por migracion.mjs. No editar a mano.\n' + e + '\n' + a);
