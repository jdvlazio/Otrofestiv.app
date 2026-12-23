-- Generada por migracion.mjs. No editar a mano.
create or replace function voto.abre(f text) returns timestamptz language sql stable as $$
  select x.inicio + make_interval(mins=>greatest(x.duracion-10,20)) from voto.funcion x where x.id=f $$;
alter function voto.abre(text) set search_path to pg_catalog, pg_temp;
