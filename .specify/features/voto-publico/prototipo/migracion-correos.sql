-- Lo que suma el 26 dic a la base ya instalada: emails inventados fuera de los festivales de verdad, confirmados por función, deshacer y varios servicios de correo.
-- Cambia solo esos pedazos de cada regla; si alguno no aparece una sola vez, falla entera. Deja lo mismo que esquema.sql y limites.sql (se comprobó por huella).
set local lock_timeout='5s';
alter table voto.pedido add column if not exists via text[];
create or replace function voto.inventado(p_correo text) returns boolean language sql immutable as $$
  select p_correo ~* '(@|\.)(test|example|invalid|localhost)$' or p_correo ~* '[@.]example\.(com|net|org)$' $$;
create or replace function voto.de_ensayo(p_pase text, p_fest text) returns boolean language sql stable as $$
  select exists(select 1 from voto.pase where id=p_pase and voto.inventado(correo)) and not exists(select 1 from voto.festival where id=p_fest and (prueba or id='muestra')) $$;
create or replace function voto.elegir_via(p_pedido bigint, p_cupos jsonb, p_sin text[], p_ahora timestamptz) returns text language plpgsql as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  select c.x->>'via' into v from jsonb_array_elements(p_cupos) with ordinality c(x,n) where not (c.x->>'via'=any(p_sin))
    and (select count(*) from voto.pedido p where (c.x->>'via'=any(p.via) or (p.via is null and p.sale and c.x->>'via'='resend')) and p.hora>=date_trunc('day',p_ahora,'UTC') and p.id<>p_pedido)<(c.x->>'dia')::int order by c.n limit 1;
  if v is not null then update voto.pedido set via=array_append(via,v) where id=p_pedido; end if;
  return v;
end $$;
do $m$
declare c record; d text;
begin
  for c in select * from (values
  (1,'voto.escanear(text,text,text,timestamptz,timestamptz,boolean,text)',
$a$  -- Quien eliminó sus datos ya no entra.$a$,
$b$  if voto.de_ensayo(p_pase,v.festival) then return jsonb_build_object('estado','no','motivo','desconocido'); end if;
  -- Quien eliminó sus datos ya no entra.$b$),
  (2,'voto.votar(text,text,integer,timestamptz)',
$a$  if p_puntaje is null or p_puntaje not between 1 and 5$a$,
$b$  if voto.de_ensayo(p_pase,voto.festival_de(x.id)) then return jsonb_build_object('error','sin_entrada'); end if;
  if p_puntaje is null or p_puntaje not between 1 and 5$b$),
  (3,'voto.deshacer(text,bigint,timestamptz)',
$a$  -- Si después se juntaron dos fichas de la misma obra, el voto vuelve a la que quedó.
  update notas w set obra=f.obra from voto.funcion f where f.id=w.funcion and not exists(select 1 from voto.obra o where o.id=w.obra);
  -- Si a esa función le pusieron otra obra, el voto no pasa a una que la persona no vio: sigue guardado como anulado.
$a$,
$b$  -- Si a esa función le pusieron otra obra, el voto no pasa a esa: sigue guardado como anulado, y la persona tiene 24 horas para votar la que figura ahora.
  create temp table otra on commit drop as select distinct w.pase from notas w join voto.funcion f on f.id=w.funcion where f.obra<>w.obra;
$b$),
  (4,'voto.deshacer(text,bigint,timestamptz)',
$a$    insert into voto.voto select * from notas on conflict do nothing;
    delete from voto.voto_anulado v using notas w where v.pase=w.pase and v.obra=w.obra;
  end if;
$a$,
$b$  end if;
  -- También si ahora las dos funciones son de la misma obra: al corregir no lo eran, y el voto había quedado guardado como anulado.
  insert into voto.voto select * from notas on conflict do nothing;
  delete from voto.voto_anulado v using notas w where v.pase=w.pase and v.obra=w.obra;
$b$),
  (5,'voto.deshacer(text,bigint,timestamptz)',
$a$  select count(*) into n from antes where funcion=c.de;
  drop table antes;$a$,
$b$  update voto.escaneo e set reabre_hasta=greatest(e.reabre_hasta,p_ahora+interval '24 hours') where e.funcion=c.de and e.estado<>'no' and e.pase in(select pase from otra);
  select count(*) into n from antes where funcion=c.de;
  drop table otra; drop table antes;$b$),
  (6,'voto.sincronizar(text,jsonb,jsonb,boolean,timestamptz)',
$a$  delete from voto.voto_anulado v using s_une u where v.obra=u.vieja;
$a$,
$b$  delete from voto.voto_anulado v using s_une u where v.obra=u.vieja;
  -- Y los votos que guardó cada corrección, por si se deshace: siguen a su obra, no a la que tenga después la función.
  update voto.correccion c set votos=(select jsonb_agg(case when u.nueva is null then w.v else jsonb_set(w.v,'{obra}',to_jsonb(u.nueva)) end) from jsonb_array_elements(c.votos) w(v) left join s_une u on u.vieja=w.v->>'obra')
    where not c.deshecha and exists(select 1 from jsonb_array_elements(c.votos) w(v) join s_une u on u.vieja=w.v->>'obra');
$b$),
  (7,'voto.pedir_codigo(text,text,text,text,text,timestamptz,int,int,int,int,int,boolean,int)','libre timestamptz; desde','libre timestamptz; nro bigint; desde'),
  (8,'voto.pedir_codigo(text,text,text,text,text,timestamptz,int,int,int,int,int,boolean,int)','values(p_norm,p_red,p_ahora,p_sale);','values(p_norm,p_red,p_ahora,p_sale) returning id into nro;'),
  (9,'voto.pedir_codigo(text,text,text,text,text,timestamptz,int,int,int,int,int,boolean,int)',$a$jsonb_build_object('ok',true);$a$,$b$jsonb_build_object('ok',true,'pedido',nro);$b$)
  ) x(n,f,a,b) order by n loop
    d:=pg_get_functiondef(c.f::regprocedure);
    if (length(d)-length(replace(d,c.a,'')))<>length(c.a) then raise exception 'pedazo % no aparece una sola vez',c.n; end if;
    execute replace(d,c.a,c.b);
  end loop;
end $m$;
create or replace view voto.estado_funcion as
  select f.id, f.obra, f.sala, f.inicio, f.duracion, f.cancelada,
    (select count(*) from voto.escaneo e where e.funcion=f.id and e.estado='ok')::int escaneos,
    (select count(*) from voto.escaneo e where e.funcion=f.id and e.estado='revisar')::int por_revisar,
    o.festival, f.con, f.antes,
    (select count(*) from voto.escaneo e join voto.pase p on p.id=e.pase where e.funcion=f.id and e.estado='ok' and p.correo<>'' and not voto.inventado(p.correo))::int confirmados
  from voto.funcion f join voto.obra o on o.id=f.obra;
alter view voto.estado_funcion set (security_invoker=true);
do $$ declare f text; begin
  foreach f in array array['voto.inventado(text)','voto.de_ensayo(text,text)','voto.elegir_via(bigint,jsonb,text[],timestamptz)'] loop
    execute format('alter function %s set search_path to pg_catalog, pg_temp',f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f);
    execute format('grant execute on function %s to voto_servidor',f);
  end loop;
end $$;
