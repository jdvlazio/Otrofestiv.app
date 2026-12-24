-- Generada por migracion.mjs. No editar a mano.
-- Límites para pedir códigos. Va después de esquema.sql. En internet es una migración aparte: migracion-limites.sql.
-- Cada pedido aceptado de la última hora y del día. El día va de medianoche a medianoche UTC (7 p. m. en Colombia), como la cuota de Resend. De la red (IP) solo entra un resumen con secreto.
-- Lo que ya no cuenta para ningún tope se borra con el pedido siguiente o con la tarea de avisos.
create table if not exists voto.pedido(id bigint generated always as identity primary key, correo_norm text not null,
  red text, hora timestamptz not null);
create index if not exists pedido_hora on voto.pedido(hora);
create index if not exists pedido_correo on voto.pedido(correo_norm,hora);
create index if not exists pedido_red on voto.pedido(red,hora);

-- Revisa los límites, guarda el código y deja el mensaje, todo junto. De a un pedido por vez: dos a la vez no pasan el tope
-- (cuenta con READ COMMITTED, el nivel normal de Postgres; con REPEATABLE READ se colarían).
create or replace function voto.pedir_codigo(p_norm text, p_correo text, p_hash text, p_texto text, p_red text, p_ahora timestamptz,
  p_max_correo int, p_max_correo_red int, p_max_red int, p_max_dia int) returns jsonb language plpgsql as $$
declare c voto.codigo; libre timestamptz; desde timestamptz:=p_ahora-interval '1 hour';
  -- Margen para relojes apenas distintos entre servidores.
  hasta timestamptz:=p_ahora+interval '1 min';
  dia timestamptz:=date_trunc('day',p_ahora,'UTC');
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  select * into c from voto.codigo where correo_norm=p_norm;
  if c.creado > p_ahora-interval '60 s' and c.creado < hasta then
    return jsonb_build_object('error','espera','segundos',least(60,ceil(60-extract(epoch from p_ahora-c.creado)))::int);
  end if;
  delete from voto.pedido where hora<=desde and hora<dia;
  -- El pedido que ocupa el último lugar de cada tope por hora: cuando cumple una hora, se libera un lugar.
  select max(x.hora)+interval '1 hour' into libre from (
    (select hora from voto.pedido where correo_norm=p_norm and hora>desde and hora<hasta order by hora desc offset p_max_correo-1 limit 1) union all
    -- Por email y red: quien gasta los pedidos de otra persona desde su red no la deja afuera en la de ella.
    (select hora from voto.pedido where correo_norm=p_norm and red is not distinct from p_red and hora>desde and hora<hasta order by hora desc offset p_max_correo_red-1 limit 1) union all
    (select hora from voto.pedido where red=p_red and hora>desde and hora<hasta order by hora desc offset p_max_red-1 limit 1)) x;
  -- El tope del día se libera entero cuando empieza el día siguiente.
  if (select count(*) from voto.pedido where hora>=dia)>=p_max_dia then libre:=greatest(libre,dia+interval '1 day'); end if;
  if libre is not null then
    return jsonb_build_object('error','limite','minutos',greatest(1,ceil(extract(epoch from libre-p_ahora)/60))::int,
      'vigente',coalesce(c.vence>p_ahora and c.intentos<5,false));
  end if;
  insert into voto.pedido(correo_norm,red,hora) values(p_norm,p_red,p_ahora);
  insert into voto.codigo values(p_norm,p_hash,p_ahora,p_ahora+interval '10 min',0) on conflict(correo_norm) do update
    set hash=excluded.hash,creado=excluded.creado,vence=excluded.vence,intentos=0;
  insert into voto.mensaje(correo,tipo,texto,creado) values(p_correo,'codigo',p_texto,p_ahora);
  return jsonb_build_object('ok',true);
end $$;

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
