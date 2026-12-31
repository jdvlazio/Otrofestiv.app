-- Generada por migracion.mjs. No editar a mano.
-- Límites para pedir códigos. Va después de esquema.sql. En internet es una migración aparte: migracion-limites.sql.
-- Cada pedido aceptado de la última hora y del día. El día va de medianoche a medianoche UTC (7 p. m. en Colombia), como la cuota de Resend. De la red (IP) solo entra un resumen con secreto.
-- Lo que ya no cuenta para ningún tope se borra con el pedido siguiente o con la tarea de avisos.
create table if not exists voto.pedido(id bigint generated always as identity primary key, correo_norm text not null,
  red text, hora timestamptz not null);
-- Solo lo que sale por correo gasta el día. Un email inventado nunca sale.
alter table voto.pedido add column if not exists sale boolean not null default true;
-- Por qué servicios se intentó, para que ninguno pase su propio tope del día. Se cuenta cada intento: uno sin respuesta pudo haber salido igual.
alter table voto.pedido add column if not exists via text[];
create index if not exists pedido_hora on voto.pedido(hora);
create index if not exists pedido_correo on voto.pedido(correo_norm,hora);
create index if not exists pedido_red on voto.pedido(red,hora);

-- Revisa los límites, guarda el código y deja el mensaje, todo junto. De a un pedido por vez: dos a la vez no pasan el tope
-- (cuenta con READ COMMITTED, el nivel normal de Postgres; con REPEATABLE READ se colarían).
drop function if exists voto.pedir_codigo(text,text,text,text,text,timestamptz,int,int,int,int);
create or replace function voto.pedir_codigo(p_norm text, p_correo text, p_hash text, p_texto text, p_red text, p_ahora timestamptz,
  p_max_correo int, p_max_correo_red int, p_max_red int, p_max_dia int, p_max_red_dia int default null, p_sale boolean default true, p_max_inventados int default null) returns jsonb language plpgsql as $$
declare c voto.codigo; conocido boolean; libre timestamptz; nro bigint; desde timestamptz:=p_ahora-interval '1 hour';
  -- Margen para relojes apenas distintos entre servidores.
  hasta timestamptz:=p_ahora+interval '1 min';
  dia timestamptz:=date_trunc('day',p_ahora,'UTC');
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  select * into c from voto.codigo where correo_norm=p_norm;
  if c.creado > p_ahora-interval '60 s' and c.creado < hasta and c.intentos<5 then
    return jsonb_build_object('error','espera','segundos',least(60,ceil(60-extract(epoch from p_ahora-c.creado)))::int);
  end if;
  delete from voto.pedido where hora<=desde and hora<dia;
  -- El pedido que ocupa el último lugar de cada tope por hora: cuando cumple una hora, se libera un lugar.
  select max(x.hora)+interval '1 hour' into libre from (
    (select hora from voto.pedido where correo_norm=p_norm and hora>desde and hora<hasta order by hora desc offset p_max_correo-1 limit 1) union all
    -- Por email y red: quien gasta los pedidos de otra persona desde su red no la deja afuera en la de ella.
    (select hora from voto.pedido where correo_norm=p_norm and red is not distinct from p_red and hora>desde and hora<hasta order by hora desc offset p_max_correo_red-1 limit 1) union all
    (select hora from voto.pedido where red=p_red and sale=p_sale and hora>desde and hora<hasta order by hora desc offset p_max_red-1 limit 1)) x;
  -- El tope del día se libera entero cuando empieza el día siguiente.
  -- Una sola red no puede gastar el día de todos: a las demás siempre les queda una parte. Los recordatorios (sin red) achican la de cada una por igual.
  -- La última décima parte del día es para quien ya tiene su QR y lo pide en otro teléfono: su red puede pasarse del tope solo por esa parte.
  conocido := exists(select 1 from voto.pase where correo_norm=p_norm);
  if p_sale and ((select count(*) from voto.pedido where hora>=dia and sale)>=p_max_dia-case when conocido then 0 else floor(p_max_dia*0.1) end
    or (select count(*) from voto.pedido where hora>=dia and sale and red=p_red)-case when conocido then floor(p_max_dia*0.1) else 0 end
      >=greatest(1,floor(p_max_red_dia*(1-(select count(*) from voto.pedido where hora>=dia and sale and red is null)::numeric/p_max_dia)))) then libre:=greatest(libre,dia+interval '1 day'); end if;
  -- Los inventados son para ensayar: tienen su propio tope y no le quitan lugar a nadie.
  if not p_sale and (select count(*) from voto.pedido where hora>=dia and not sale)>=p_max_inventados then libre:=greatest(libre,dia+interval '1 day'); end if;
  if libre is not null then
    return jsonb_build_object('error','limite','minutos',greatest(1,ceil(extract(epoch from libre-p_ahora)/60))::int,
      'vigente',coalesce(c.vence>p_ahora and c.intentos<5,false));
  end if;
  insert into voto.pedido(correo_norm,red,hora,sale) values(p_norm,p_red,p_ahora,p_sale) returning id into nro;
  insert into voto.codigo values(p_norm,p_hash,p_ahora,p_ahora+interval '10 min',0) on conflict(correo_norm) do update
    set hash=excluded.hash,creado=excluded.creado,vence=excluded.vence,intentos=0;
  insert into voto.mensaje(correo,correo_norm,tipo,texto,creado) values(p_correo,p_norm,'codigo',p_texto,p_ahora);
  return jsonb_build_object('ok',true,'pedido',nro);
end $$;

-- El primer servicio de correo con lugar hoy, sin los que ya fallaron para este pedido. p_cupos: [{"via":"a","dia":80}], en orden de preferencia. Nulo: ninguno.
-- Un pedido sin servicio anotado salió antes de tener varios: fue por Resend.
create or replace function voto.elegir_via(p_pedido bigint, p_cupos jsonb, p_sin text[], p_ahora timestamptz) returns text language plpgsql as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  select c.x->>'via' into v from jsonb_array_elements(p_cupos) with ordinality c(x,n) where not (c.x->>'via'=any(p_sin))
    and (select count(*) from voto.pedido p where (c.x->>'via'=any(p.via) or (p.via is null and p.sale and c.x->>'via'='resend')) and p.hora>=date_trunc('day',p_ahora,'UTC') and p.id<>p_pedido)<(c.x->>'dia')::int order by c.n limit 1;
  if v is not null then update voto.pedido set via=array_append(via,v) where id=p_pedido; end if;
  return v;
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
do $$ begin if to_regclass('voto.historial') is not null then revoke insert, update, delete on voto.historial, voto.acta_cerrada, voto.acta_reabierta from voto_servidor; end if; end $$;
-- La huella de la clave de los QR se anota una vez.
do $$ begin if to_regclass('voto.llave') is not null then revoke update, delete on voto.llave from voto_servidor; end if; end $$;
grant execute on all functions in schema voto to voto_servidor;
-- Quien puede llamarla podría colgarla de una tabla propia y anotar cambios falsos.
do $$ begin if to_regprocedure('voto.anotar()') is not null then revoke execute on function voto.anotar() from voto_servidor; end if; end $$;
-- La tarea que guarda las actas corre sola en la base: el servidor no la usa.
do $$ begin if to_regprocedure('voto.guardar_actas(timestamptz)') is not null then revoke execute on function voto.guardar_actas(timestamptz) from voto_servidor; end if; end $$;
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
