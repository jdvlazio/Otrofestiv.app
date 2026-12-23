-- Generada por migracion.mjs. No editar a mano.
create or replace function voto.abre(f text) returns timestamptz language sql stable as $$
  select x.inicio + make_interval(mins=>greatest(x.duracion-10,20)) from voto.funcion x where x.id=f $$;
create or replace function voto.escanear(p_vol text, p_funcion text, p_pase text, p_hora timestamptz, p_ahora timestamptz)
returns jsonb language plpgsql as $$
declare x voto.funcion; pa voto.pase; v voto.voluntario; est text:='ok'; mot text; ya voto.escaneo;
begin
  -- Uno a la vez por pase; las correcciones en bloque esperan a que no haya ninguno en curso.
  perform pg_advisory_xact_lock_shared(hashtext('voto'));
  perform 1 from voto.pase where id=p_pase for update;
  p_funcion := voto.principal(p_funcion);
  select * into v from voto.voluntario where id=p_vol;
  select * into x from voto.funcion where id=p_funcion;
  select * into pa from voto.pase where id=p_pase;
  -- Un voluntario solo registra entradas de su festival.
  if v.id is null or x.id is null or pa.id is null or v.festival is distinct from voto.festival_de(x.id) then return jsonb_build_object('estado','no','motivo','desconocido'); end if;
  if (p_ahora <= voto.cierra(x.id)+interval '6 hours') is not true then return jsonb_build_object('estado','no','motivo','tarde'); end if;
  if pa.creado > x.inicio+interval '20 min' then est:='no'; mot:='pase creado después de la entrada';
  elsif x.cancelada then est:='no'; mot:='función cancelada';
  -- Alguien retirado no puede frenar una función que nunca fue suya. En las suyas queda por revisar: pudo escanear sin señal antes de la baja.
  elsif not v.activo and not exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_funcion) then return jsonb_build_object('estado','no','motivo','voluntario dado de baja');
  elsif not v.activo then est:='revisar'; mot:='voluntario dado de baja';
  elsif not exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_funcion) then est:='revisar'; mot:='puerta no asignada';
  elsif p_hora < x.inicio-interval '30 min' or p_hora > x.inicio+interval '20 min' or p_hora > p_ahora+interval '2 min'
    then est:='revisar'; mot:='fuera de horario';
  end if;
  select * into ya from voto.escaneo where pase=p_pase and funcion=p_funcion;
  if ya.decidido or ya.estado='ok' or (ya.estado is not null and est<>'ok') then
    if est='ok' and ya.estado='ok' and ya.motivo='reasignado' and not ya.decidido then
      update voto.escaneo set tapado=coalesce(tapado,jsonb_build_object('voluntario',p_vol,'hora',p_hora,'recibido',p_ahora)) where pase=p_pase and funcion=p_funcion; end if;
    return jsonb_build_object('estado','repetido'); end if;
  -- Todo escaneo bueno queda anotado en «tapado»: es una entrada propia, y deshacer correcciones no la borra.
  insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado,motivo,tapado) values(p_pase,p_funcion,p_vol,p_hora,p_ahora,est,mot,
    case when est='ok' then jsonb_build_object('voluntario',p_vol,'hora',p_hora,'recibido',p_ahora) end)
  on conflict(pase,funcion) do update set voluntario=excluded.voluntario,hora=excluded.hora,
    recibido=excluded.recibido,estado=excluded.estado,motivo=excluded.motivo,tapado=excluded.tapado
    where not escaneo.decidido and escaneo.estado<>'ok';
  if not found then return jsonb_build_object('estado','repetido'); end if;
  return jsonb_build_object('estado',est,'motivo',mot);
end $$;
create or replace function voto.deshacer(p_fest text, p_id bigint, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare c voto.correccion; misma boolean; n int;
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;
  select * into c from voto.correccion where not deshecha and voto.festival_de(de)=p_fest order by id desc limit 1 for update;
  if c.id is null or c.id<>p_id then return jsonb_build_object('error','ya cambió'); end if;
  misma := (select x.obra=y.obra from voto.funcion x, voto.funcion y where x.id=c.de and y.id=c.a);
  create temp table antes on commit drop as select * from jsonb_populate_recordset(null::voto.escaneo,c.escaneos);
  create temp table notas on commit drop as select * from jsonb_populate_recordset(null::voto.voto,c.votos);
  -- Pases que ya estaban en la función de destino por su cuenta: ahí se quedan, con su voto.
  create temp table propios on commit drop as select pase from antes where funcion=c.a
    union select e.pase from voto.escaneo e join antes x on x.pase=e.pase where e.funcion=c.a and e.tapado is not null;
  if misma then
    update voto.voto v set funcion=c.de where v.funcion=c.a and v.pase in(select pase from antes)
      and (v.pase not in(select pase from propios) or v.pase in(select pase from notas));
  else
    with fuera as (delete from voto.voto where funcion=c.a and pase in(select pase from antes)
        and pase not in(select pase from propios) returning *)
    insert into voto.voto_anulado select pase,obra,puntaje,cambiado from fuera
      on conflict(pase,obra) do update set puntaje=excluded.puntaje,cambiado=excluded.cambiado;
    insert into voto.voto select * from notas on conflict do nothing;
    delete from voto.voto_anulado v using notas w where v.pase=w.pase and v.obra=w.obra;
  end if;
  delete from voto.escaneo where funcion=c.a and pase in(select pase from antes) and pase not in(select pase from propios);
  update voto.escaneo e set estado=x.estado,motivo=x.motivo,reabre_hasta=x.reabre_hasta from antes x
    where x.funcion=c.a and e.funcion=c.a and e.pase=x.pase and (x.decidido or not e.decidido) and (e.tapado is null or x.estado='ok');
  update voto.escaneo e set voluntario=e.tapado->>'voluntario',hora=(e.tapado->>'hora')::timestamptz,recibido=(e.tapado->>'recibido')::timestamptz,
      estado='ok',motivo=null,decidido=false,reabre_hasta=(select x.reabre_hasta from antes x where x.funcion=c.a and x.pase=e.pase)
    where e.funcion=c.a and e.tapado is not null and e.pase in(select pase from antes) and not exists(select 1 from antes x where x.funcion=c.a and x.pase=e.pase and x.estado='ok');
  -- Si el voto seguía abierto, se devuelve el tiempo que duró el error.
  insert into voto.escaneo as d select pase,funcion,voluntario,hora,recibido,estado,motivo,
      case when misma then reabre_hasta when c.hora<greatest(voto.cierra(c.de),reabre_hasta)
        then greatest(voto.cierra(c.de),reabre_hasta)+(p_ahora-c.hora) else reabre_hasta end,decidido,tapado
    from antes where funcion=c.de
    on conflict(pase,funcion) do update set estado=excluded.estado,motivo=excluded.motivo,
      reabre_hasta=excluded.reabre_hasta,decidido=excluded.decidido where d.estado='revisar' and not d.decidido;
  select count(*) into n from antes where funcion=c.de;
  drop table antes; drop table notas; drop table propios;
  update voto.correccion set deshecha=true where id=c.id;
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'deshacer',jsonb_build_object('correccion',c.id,'escaneos',n));
  return jsonb_build_object('ok',true,'escaneos',n);
end $$;
alter function voto.abre(text) set search_path to pg_catalog, pg_temp;
alter function voto.escanear(text,text,text,timestamptz,timestamptz) set search_path to pg_catalog, pg_temp;
alter function voto.deshacer(text,bigint,timestamptz) set search_path to pg_catalog, pg_temp;
