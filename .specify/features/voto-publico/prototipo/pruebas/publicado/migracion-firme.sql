set local lock_timeout='5s';
create table if not exists voto.acta_cerrada(festival text not null references voto.festival, version int not null, hora timestamptz not null, acta jsonb not null, huella text not null, primary key(festival,version));
create table if not exists voto.acta_reabierta(festival text not null, version int not null, hora timestamptz not null default clock_timestamp(), quien text not null default session_user, porque text not null check(porque<>''), hasta timestamptz not null,
  primary key(festival,version), foreign key(festival,version) references voto.acta_cerrada on delete cascade);
create or replace view voto.acta_vale as select c.* from voto.acta_cerrada c where not exists(select 1 from voto.acta_reabierta r where r.festival=c.festival and r.version=c.version);
create or replace function voto.sellada(p_fest text) returns boolean language sql stable as $$ select exists(select 1 from voto.acta_vale where festival=p_fest) $$;
create or replace function voto.cierre_general(p_fest text) returns timestamptz language sql stable as $$
  with f as (select x.id,x.cancelada from voto.funcion x join voto.obra o on o.id=x.obra where o.festival=p_fest)
  select case when exists(select 1 from f where not cancelada) then greatest((select least(max(voto.cierra(id)),max(voto.cierra(id)) filter(where not cancelada)+interval '15 days')+interval '7 hours' from f),
                  (select max(e.reabre_hasta) from voto.escaneo e join f on f.id=e.funcion),
                  (select max(hasta) from voto.acta_reabierta where festival=p_fest)) end $$;
drop view if exists voto.por_que_no_suma, voto.estado_funcion;
alter table voto.funcion drop column if exists conteo;
create or replace view voto.estado_funcion as
  select f.id, f.obra, f.sala, f.inicio, f.duracion, f.cancelada,
    (select count(*) from voto.escaneo e where e.funcion=f.id and e.estado='ok')::int escaneos,
    (select count(*) from voto.escaneo e where e.funcion=f.id and e.estado='revisar')::int por_revisar,
    o.festival, f.con, f.antes
  from voto.funcion f join voto.obra o on o.id=f.obra;
create or replace view voto.por_que_no_suma as
  select id, case when cancelada then 'cancelada' when escaneos=0 and por_revisar=0 then 'sin escaneos'
    when escaneos=0 then 'escaneos por revisar' end motivo from voto.estado_funcion;
create table if not exists voto.historial(id bigint generated always as identity primary key, hora timestamptz not null default clock_timestamp(),
  quien text not null default session_user, tabla text not null, accion text not null, antes jsonb, despues jsonb);
create or replace function voto.anotar() returns trigger language plpgsql security definer as $$
-- Corre con permiso de quien instaló la base: solo sirve para las tablas de la votación.
declare a jsonb:=case when tg_op<>'INSERT' then to_jsonb(old) end; d jsonb:=case when tg_op<>'DELETE' then to_jsonb(new) end;
begin
  if tg_table_schema<>'voto' then raise exception 'Solo para la votación'; end if;
  if a is distinct from d and coalesce(d,a)->>'pase' not like 'muestra-%' then
    insert into voto.historial(tabla,accion,antes,despues) values(tg_table_name,tg_op,a,d); end if;
  return null;
end $$;
create or replace trigger historial after insert or update or delete on voto.voto for each row execute function voto.anotar();
create or replace trigger historial after insert or update or delete on voto.escaneo for each row execute function voto.anotar();
create or replace function voto.no_cambia() returns trigger language plpgsql as $$ begin
  if tg_op='DELETE' and tg_table_name like 'acta_%' then
    if (select prueba from voto.festival where id=old.festival) then return old; end if; end if;
  raise exception 'Esto no se cambia ni se borra';
end $$;
create or replace trigger no_cambia before update or delete on voto.historial for each row execute function voto.no_cambia();
create or replace trigger no_cambia before update or delete on voto.acta_cerrada for each row execute function voto.no_cambia();
create or replace trigger no_cambia before update or delete on voto.acta_reabierta for each row execute function voto.no_cambia();
create or replace trigger no_vaciar before truncate on voto.historial for each statement execute function voto.no_cambia();
create or replace trigger no_vaciar before truncate on voto.acta_cerrada for each statement execute function voto.no_cambia();
create or replace trigger no_vaciar before truncate on voto.acta_reabierta for each statement execute function voto.no_cambia();
create or replace function voto.contar_acta(p_fest text, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare r jsonb; t voto.festival; tn bigint; ts bigint;
begin
  select * into t from voto.festival where id=p_fest;
  create temp table val on commit drop as select v.* from voto.voto v
    join voto.obra b on b.id=v.obra and b.festival=p_fest
    join voto.escaneo e on e.pase=v.pase and e.funcion=v.funcion and e.estado='ok'
    join voto.por_que_no_suma q on q.id=v.funcion and q.motivo is null;
  select count(*),sum(puntaje) into tn,ts from val;
  -- Todo con sumas enteras y una sola división: así un empate exacto es empate y el redondeo no se corre.
  -- Un programa no es una obra: nunca está en el acta.
  with o as (select ob.id,ob.titulo,ob.direccion,ob.seccion,count(val.puntaje)::int votos,sum(val.puntaje) suma
      from voto.obra ob left join val on val.obra=ob.id where ob.festival=p_fest
        and not exists(select 1 from voto.funcion f join voto.funcion x on x.programa=f.id where f.obra=ob.id) group by ob.id),
    a as (select *, case when votos>=t.minimo then round((suma*tn+t.m*ts)::numeric(60,30)/(tn*(votos+t.m)),30) end aj from o),
    p as (select *, case when aj is not null then rank() over(order by aj desc nulls last, votos desc) end puesto from a)
  select jsonb_agg(jsonb_build_object('id',id,'obra',titulo,'direccion',direccion,'seccion',seccion,'votos',case when aj is not null then votos end,
    'promedio',case when aj is not null then round(suma::numeric/votos,2) end,'ajustado',round(aj,2),'puesto',puesto)
    order by puesto nulls last,titulo,id) into r from p;
  drop table val;
  return jsonb_build_object('listo',true,'m',t.m,'minimo',t.minimo,'obras',r,
    'funciones',(select jsonb_agg(jsonb_build_object('funcion',e.id,'escaneos',e.escaneos,'por_revisar',e.por_revisar,'no_suma',q.motivo) order by e.inicio,e.id)
      from voto.estado_funcion e join voto.por_que_no_suma q using(id) where e.festival=p_fest and e.con is null));
end $$;
create or replace function voto.acta(p_fest text, p_ahora timestamptz) returns jsonb language plpgsql security definer as $$
declare c voto.acta_vale; r jsonb;
begin
  select * into c from voto.acta_vale where festival=p_fest;
  if c.festival is null then
    if (p_ahora >= voto.cierre_general(p_fest)) is not true then return jsonb_build_object('listo',false,'desde',voto.cierre_general(p_fest)); end if;
    -- Espera a que termine lo que se esté guardando.
    perform pg_advisory_xact_lock(hashtext('voto'));
    r := voto.contar_acta(p_fest,p_ahora);
    -- El festival de muestra corre sus horas y nunca termina.
    if p_fest='muestra' or not (r->>'listo')::boolean then return r; end if;
    insert into voto.acta_cerrada select p_fest,1+coalesce(max(version),0),p_ahora,r,encode(sha256(convert_to(r::text,'UTF8')),'hex') from voto.acta_cerrada where festival=p_fest
      having not voto.sellada(p_fest);
    select * into c from voto.acta_vale where festival=p_fest;
  end if;
  return c.acta||jsonb_build_object('cerrada',c.hora,'huella',c.huella);
end $$;
create or replace function voto.acta_intacta(p_fest text) returns boolean language plpgsql as $$
declare c voto.acta_vale; r jsonb;
begin
  select * into c from voto.acta_vale where festival=p_fest;
  if c.festival is null then return null; end if;
  r := voto.contar_acta(p_fest,c.hora);
  -- Contiene: un dato nuevo que se sume al acta más adelante no vuelve sospechosas a las viejas.
  return c.huella=encode(sha256(convert_to(c.acta::text,'UTF8')),'hex') and r @> c.acta
    and jsonb_array_length(r->'obras')=jsonb_array_length(c.acta->'obras') and jsonb_array_length(r->'funciones')=jsonb_array_length(c.acta->'funciones');
end $$;
drop function if exists voto.avisos(timestamptz);
create or replace function voto.recordar(p_ahora timestamptz, p_dia int, p_max int) returns table(pase text, correo text, hasta timestamptz, pedido bigint, obras jsonb)
language plpgsql as $$
#variable_conflict use_column
declare hoy timestamptz:=date_trunc('day',p_ahora,'UTC'); n int;
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  n:=least(60, p_dia-(select count(*) from voto.pedido where hora>=hoy and sale),
    p_max-(select count(distinct (m.pase,m.creado)) from voto.mensaje m where m.tipo='recordatorio' and m.creado>=hoy));
  if n<=0 then return; end if;
  return query with base as materialized (select e.pase,f.id,f.obra,f.inicio,o.titulo,voto.cierra_para(e.pase,f.id) cierra
      from voto.escaneo e join voto.funcion f on f.id=e.funcion join voto.obra o on o.id=f.obra
      where e.estado='ok' and not f.cancelada and f.programa is null and p_ahora>=voto.abre(f.id) and p_ahora>=voto.cierra(f.id)-interval '3 hours'
        and p_ahora<voto.cierra_para(e.pase,f.id)-interval '15 min'
        -- De un programa alcanza con haber votado una: las demás son opcionales.
        and not exists(select 1 from voto.voto v join voto.funcion x on x.obra=v.obra where v.pase=e.pase and f.id in(x.id,x.programa))
        and not exists(select 1 from voto.mensaje m where m.pase=e.pase and m.funcion=f.id and m.tipo='recordatorio')),
    quien as materialized (select b.pase,min(b.cierra) hasta from base b group by b.pase order by 2,1 limit n),
    marca as (insert into voto.mensaje(correo,pase,funcion,tipo,texto,creado) select p.correo,b.pase,b.id,'recordatorio','Recordatorio por correo',p_ahora
      from quien q join base b on b.pase=q.pase join voto.pase p on p.id=q.pase),
    cupo as (insert into voto.pedido(correo_norm,hora) select p.correo_norm,p_ahora from quien q join voto.pase p on p.id=q.pase returning id,correo_norm)
    select q.pase,p.correo,q.hasta,c.id,(select jsonb_agg(jsonb_build_object('funcion',x.id,'titulo',x.titulo) order by x.inicio,x.id)
        from (select distinct on(b.obra) b.* from base b where b.pase=q.pase order by b.obra,b.cierra desc,b.id) x)
      from quien q join voto.pase p on p.id=q.pase join cupo c on c.correo_norm=p.correo_norm order by q.hasta,q.pase;
end $$;
do $do$ declare x record; d text; n text; begin
  for x in select * from (values
    ('escanear',$x$  if (p_ahora <= voto.cierra(x.id)+interval '6 hours') is not true then return jsonb_build_object('estado','no','motivo','tarde'); end if;$x$,$x$  if voto.sellada(v.festival) or (p_ahora <= voto.cierra(x.id)+interval '6 hours') is not true then return jsonb_build_object('estado','no','motivo','tarde'); end if;$x$),
    ('votar',$x$  if (p_ahora < voto.cierra_para(p_pase,x.id)) is not true then return jsonb_build_object('error','cerrado'); end if;$x$,$x$  if voto.sellada(voto.festival_de(x.id)) or (p_ahora < voto.cierra_para(p_pase,x.id)) is not true then return jsonb_build_object('error','cerrado'); end if;$x$),
    ('reasignar',$x$  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$,$x$  if voto.sellada(p_fest) or p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$),
    ('deshacer',$x$  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$,$x$  if voto.sellada(p_fest) or p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$),
    ('resolver',$x$  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$,$x$  if voto.sellada(p_fest) or p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$),
    ('sincronizar',$x$  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$,$x$  if voto.sellada(p_fest) or p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;$x$)) t(f,de,a) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where pronamespace='voto'::regnamespace and proname=x.f;
    n:=replace(d,x.de,x.a); if n=d or length(d)-length(replace(d,x.de,''))<>length(x.de) then raise exception 'no calza %',x.f; end if;
    execute n;
  end loop; end $do$;
create table if not exists voto.pedido(id bigint generated always as identity primary key, correo_norm text not null,
  red text, hora timestamptz not null);
alter table voto.pedido add column if not exists sale boolean not null default true;
create index if not exists pedido_hora on voto.pedido(hora);
create index if not exists pedido_correo on voto.pedido(correo_norm,hora);
create index if not exists pedido_red on voto.pedido(red,hora);
drop function if exists voto.pedir_codigo(text,text,text,text,text,timestamptz,int,int,int,int);
create or replace function voto.pedir_codigo(p_norm text, p_correo text, p_hash text, p_texto text, p_red text, p_ahora timestamptz,
  p_max_correo int, p_max_correo_red int, p_max_red int, p_max_dia int, p_max_red_dia int default null, p_sale boolean default true, p_max_inventados int default null) returns jsonb language plpgsql as $$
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
    (select hora from voto.pedido where red=p_red and sale=p_sale and hora>desde and hora<hasta order by hora desc offset p_max_red-1 limit 1)) x;
  -- El tope del día se libera entero cuando empieza el día siguiente.
  -- Una sola red no puede gastar el día de todos: a las demás siempre les queda una parte. Los recordatorios (sin red) achican la de cada una por igual.
  if p_sale and ((select count(*) from voto.pedido where hora>=dia and sale)>=p_max_dia
    or (select count(*) from voto.pedido where hora>=dia and sale and red=p_red)
      >=greatest(1,floor(p_max_red_dia*(1-(select count(*) from voto.pedido where hora>=dia and sale and red is null)::numeric/p_max_dia)))) then libre:=greatest(libre,dia+interval '1 day'); end if;
  -- Los inventados son para ensayar: tienen su propio tope y no le quitan lugar a nadie.
  if not p_sale and (select count(*) from voto.pedido where hora>=dia and not sale)>=p_max_inventados then libre:=greatest(libre,dia+interval '1 day'); end if;
  if libre is not null then
    return jsonb_build_object('error','limite','minutos',greatest(1,ceil(extract(epoch from libre-p_ahora)/60))::int,
      'vigente',coalesce(c.vence>p_ahora and c.intentos<5,false));
  end if;
  insert into voto.pedido(correo_norm,red,hora,sale) values(p_norm,p_red,p_ahora,p_sale);
  insert into voto.codigo values(p_norm,p_hash,p_ahora,p_ahora+interval '10 min',0) on conflict(correo_norm) do update
    set hash=excluded.hash,creado=excluded.creado,vence=excluded.vence,intentos=0;
  insert into voto.mensaje(correo,tipo,texto,creado) values(p_correo,'codigo',p_texto,p_ahora);
  return jsonb_build_object('ok',true);
end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='voto_servidor') then
    create role voto_servidor nologin noinherit;
  end if;
end $$;
grant voto_servidor to postgres with inherit false, set true;
revoke all on schema voto from public, anon, authenticated, service_role;
revoke all on all tables in schema voto from public, anon, authenticated, service_role;
revoke all on all sequences in schema voto from public, anon, authenticated, service_role;
revoke all on all functions in schema voto from public, anon, authenticated, service_role;
grant usage on schema voto to voto_servidor;
grant select, insert, update, delete on all tables in schema voto to voto_servidor;
revoke update, delete on voto.auditoria from voto_servidor;
do $$ begin if to_regclass('voto.historial') is not null then revoke insert, update, delete on voto.historial, voto.acta_cerrada, voto.acta_reabierta from voto_servidor; end if; end $$;
do $$ begin if to_regclass('voto.llave') is not null then revoke update, delete on voto.llave from voto_servidor; end if; end $$;
grant execute on all functions in schema voto to voto_servidor;
do $$ begin if to_regprocedure('voto.anotar()') is not null then revoke execute on function voto.anotar() from voto_servidor; end if; end $$;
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
