-- Generada por migracion.mjs. No editar a mano.
set local lock_timeout='5s';
-- Acta sola (desde acá): cada diez minutos guarda el acta de los festivales que ya cerraron, aunque nadie abra el panel. No manda nada.
create or replace function voto.guardar_actas(p_ahora timestamptz) returns int language plpgsql as $$
declare x record; n int:=0;
begin
  for x in select id from voto.festival where id<>'muestra' and p_ahora>=voto.cierre_general(id) and not voto.sellada(id) order by id loop
    -- Uno que falla no deja a los demás sin acta: queda en el registro y se intenta de nuevo en la próxima vuelta.
    begin perform voto.acta(x.id,p_ahora); if voto.sellada(x.id) then n:=n+1; end if;
    exception when others then raise warning 'Acta sin guardar: % %',x.id,sqlerrm; end;
  end loop;
  return n;
end $$;
-- Solo donde hay reloj de tareas (el servidor de internet). Con el mismo nombre se reemplaza, no se repite.
do $$ begin if exists(select 1 from pg_available_extensions where name='pg_cron') then
  create extension if not exists pg_cron;
  perform cron.schedule('voto-actas','*/10 * * * *','select voto.guardar_actas(now())');
  perform cron.schedule('voto-tareas-limpiar','30 9 * * *',$t$delete from cron.job_run_details where end_time<now()-interval '30 days'$t$);
end if; end $$;
-- Acta sola (hasta acá).
alter function voto.guardar_actas(timestamptz) set search_path to pg_catalog, pg_temp;
revoke all on function voto.guardar_actas(timestamptz) from public, anon, authenticated, service_role;
grant execute on function voto.guardar_actas(timestamptz) to voto_servidor;
