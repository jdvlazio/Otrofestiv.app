-- Generada por migracion.mjs. No editar a mano.
set local lock_timeout='5s';
-- QR fijo (desde acá): la persona lo guarda una sola vez en su billetera. Cambiarlo dejaría esa tarjeta sin servir, así que la base no deja.
create or replace function voto.qr_fijo() returns trigger language plpgsql as $$ begin
  raise exception 'El QR de un pase no cambia: puede estar guardado en una billetera';
end $$;
create or replace trigger qr_fijo before update of id,qr on voto.pase for each row when (old.id is distinct from new.id or old.qr is distinct from new.qr) execute function voto.qr_fijo();
-- Lo que el lector sabe leer, y los de muestra con su marca en los dos lados.
alter table voto.pase drop constraint if exists qr_legible;
alter table voto.pase add constraint qr_legible check(qr ~ '^[A-Za-z0-9_-]{1,64}$' and (qr like 'muestra-%')=(id like 'muestra-%'));
-- La huella de la clave que firma los QR entregados (nunca la clave).
create table if not exists voto.llave(id text primary key, huella text not null, desde timestamptz not null default now());
-- QR fijo (hasta acá).
-- Aísla la votación dentro de la base de la app. Se aplica después de esquema.sql.
-- Nadie entra por la API pública; solo el rol voto_servidor, que no tiene permisos sobre las tablas de la app.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='voto_servidor') then
    create role voto_servidor nologin noinherit;
  end if;
end $$;
-- postgres solo puede ponerse ese rol para probarlo; no hereda nada.
grant voto_servidor to postgres with inherit false, set true;
revoke all on schema voto from public, anon, authenticated, service_role;
revoke all on all tables in schema voto from public, anon, authenticated, service_role;
revoke all on all sequences in schema voto from public, anon, authenticated, service_role;
revoke all on all functions in schema voto from public, anon, authenticated, service_role;
grant usage on schema voto to voto_servidor;
grant select, insert, update, delete on all tables in schema voto to voto_servidor;
-- El registro de correcciones solo crece.
revoke update, delete on voto.auditoria from voto_servidor;
-- La huella de la clave de los QR se anota una vez.
do $$ begin if to_regclass('voto.llave') is not null then revoke update, delete on voto.llave from voto_servidor; end if; end $$;
grant execute on all functions in schema voto to voto_servidor;
do $$ declare x record; begin
  for x in select c.oid::regclass t from pg_class c where c.relnamespace='voto'::regnamespace and c.relkind='r' loop
    execute format('alter table %s enable row level security', x.t);
    execute format('drop policy if exists servidor on %s', x.t);
    execute format('create policy servidor on %s for all to voto_servidor using (true) with check (true)', x.t);
  end loop;
  for x in select c.oid::regclass t from pg_class c where c.relnamespace='voto'::regnamespace and c.relkind='v' loop
    execute format('alter view %s set (security_invoker=true)', x.t);
  end loop;
  for x in select p.oid::regprocedure f from pg_proc p where p.pronamespace='voto'::regnamespace loop
    execute format('alter function %s set search_path to pg_catalog, pg_temp', x.f);
  end loop;
end $$;
