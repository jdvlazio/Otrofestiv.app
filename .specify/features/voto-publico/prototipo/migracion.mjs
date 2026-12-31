// Arma la migración de instalación nueva desde esquema.sql + aislar.sql: node migracion.mjs > migracion-propuesta.sql
// Con «limites»: la migración que se suma a la ya instalada, node migracion.mjs limites > migracion-limites.sql
import fs from 'node:fs';
const leer = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
// De una vez: si el programa termina antes de vaciar la salida, la migración queda cortada.
const escribir = s => fs.writeFileSync(1, s);
const cambiar = (s, a, b) => { if (!s.match(a)) throw Error('no encontré ' + a); return s.replace(a, b); };
if (process.argv[2] === 'limites') { escribir('-- Generada por migracion.mjs. No editar a mano.\n' + leer('limites.sql') + '\n' + leer('aislar.sql')); process.exit(); }
// Con «escenarios»: todas las reglas, los límites y los permisos, para la base ya instalada, node migracion.mjs escenarios > migracion-escenarios.sql
// Se puede repetir. Entra entera o no entra. Primero todas las tablas a la vez: si alguien las está usando, espera poco y falla entera, sin trabarse a medias.
if (process.argv[2] === 'escenarios') { escribir('-- Generada por migracion.mjs. No editar a mano.\n'
  + `set local lock_timeout='5s';\nlock table voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.sesion,voto.pedido,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria,voto.equipo,voto.equipo_sesion in access exclusive mode;\n`
  + leer('esquema.sql') + '\n' + leer('limites.sql') + '\n' + leer('aislar.sql')); process.exit(); }
// Las demás ya se aplicaron: quedan como se aplicaron, en pruebas/publicado.
let e = cambiar(leer('esquema.sql'), /^drop function if exists [^;]*;[ \t]*\n?/gim, '');
e = cambiar(e, /create schema if not exists voto/i, 'create schema voto');
// Si el rol ya existiera, que falle: nunca heredar permisos viejos.
let a = cambiar(leer('aislar.sql'), /do \$\$ begin\s+if not exists\(select 1 from pg_roles[\s\S]*?end \$\$;/, 'create role voto_servidor nologin noinherit;');
a = cambiar(a, /^.*drop policy if exists.*\n/m, '');
escribir('-- Generada por migracion.mjs. No editar a mano.\n' + e + '\n' + a);
