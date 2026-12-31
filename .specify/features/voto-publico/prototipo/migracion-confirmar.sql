-- El email se confirma al votar: lo que cambió desde voto_escenarios. En una base nueva alcanza con migracion-escenarios.sql.
set local lock_timeout='5s';
alter table voto.pase add column if not exists va_a text references voto.pase;
create index if not exists pase_va_a on voto.pase(va_a);
-- Quien eliminó sus datos después de votar: una marca con secreto, que no deja leer el email, para que su voto siga siendo uno. Se borra 30 días después del cierre, con el acta guardada: si antes se reabre, sigue contando uno.
create table if not exists voto.borrado(pase text primary key references voto.pase, huella text not null, ahora_es text references voto.pase);
create index if not exists borrado_huella on voto.borrado(huella);
create index if not exists borrado_ahora on voto.borrado(ahora_es);
-- Cuántos QR se entregaron por hora y por red (un resumen con secreto, nunca la dirección).
create table if not exists voto.entrega(hora timestamptz not null, red text not null, n int not null, primary key(hora,red));
create index if not exists sesion_pase on voto.sesion(pase);
drop function if exists voto.olvidar(text);
create or replace function voto.escanear(p_vol text, p_funcion text, p_pase text, p_hora timestamptz, p_ahora timestamptz, p_demora boolean default false, p_duda text default null)
returns jsonb language plpgsql as $$
declare x voto.funcion; pa voto.pase; v voto.voluntario; est text:='ok'; mot text; ya voto.escaneo; hasta timestamptz; tope timestamptz; vuelve boolean;
begin
  -- Uno a la vez por pase; las correcciones en bloque esperan a que no haya ninguno en curso.
  perform pg_advisory_xact_lock_shared(hashtext('voto'));
  -- Si mientras tanto este QR se juntó con otro de la misma persona, la entrada es de ese.
  p_pase := coalesce((select va_a from voto.pase where id=p_pase),p_pase);
  perform 1 from voto.pase where id=p_pase for update;
  p_funcion := voto.principal(p_funcion);
  select * into v from voto.voluntario where id=p_vol;
  select * into x from voto.funcion where id=p_funcion;
  select * into pa from voto.pase where id=p_pase;
  -- Un voluntario solo registra entradas de su festival.
  if v.id is null or x.id is null or pa.id is null or v.festival is distinct from voto.festival_de(x.id) then return jsonb_build_object('estado','no','motivo','desconocido'); end if;
  -- Quien eliminó sus datos ya no entra. Si antes votó esta función y el teléfono de la entrada estaba sin señal, su entrada vale: le dijimos que sus votos quedan.
  if pa.correo='-' and not exists(select 1 from voto.voto w where w.pase=p_pase and voto.principal(w.funcion)=p_funcion) then return jsonb_build_object('estado','no','motivo','desconocido'); end if;
  if voto.sellada(v.festival) or (p_ahora <= voto.cierra(x.id)+interval '6 hours') is not true then return jsonb_build_object('estado','no','motivo','tarde'); end if;
  tope := x.inicio+case when p_demora then interval '60 min' else interval '20 min' end;
  if pa.creado > tope then est:='no'; mot:='pase creado después de la entrada';
  -- Con el enlace viejo queda la duda: si la función vuelve, se revisa.
  elsif x.cancelada and p_duda is null then est:='no'; mot:='función cancelada';
  -- Alguien retirado no puede frenar una función que nunca fue suya. En las suyas queda por revisar: pudo escanear sin señal antes de la baja.
  elsif not v.activo and not exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_funcion) then return jsonb_build_object('estado','no','motivo','voluntario dado de baja');
  elsif not v.activo then est:='revisar'; mot:='voluntario dado de baja';
  elsif not exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_funcion) then est:='revisar'; mot:='puerta no asignada';
  elsif p_hora < x.inicio-interval '30 min' or p_hora > tope or p_hora > p_ahora+interval '2 min'
    then est:='revisar'; mot:='fuera de horario';
  elsif p_duda is not null then est:='revisar'; mot:=p_duda;
  elsif p_hora > x.inicio+interval '20 min' then mot:='empezó tarde';
  end if;
  -- La de más queda por revisar. Dos puertas de la misma función no cuentan a la vez: «escanear_lote» las pone en fila.
  if est='ok' and (select count(*) from voto.escaneo where funcion=p_funcion and estado='ok' and pase<>p_pase)
    >= (select sillas from voto.sala where festival=v.festival and sala=x.sala) then est:='revisar'; mot:='sala llena'; end if;
  select * into ya from voto.escaneo where pase=p_pase and funcion=p_funcion;
  -- La rechazada era de la hora de antes: la función se corrió, y esta persona volvió. Es otra entrada, y vale.
  vuelve := coalesce(ya.decidido and ya.estado='no' and ya.motivo='cambió de hora' and est<>'no' and p_hora between x.inicio-interval '30 min' and tope and not voto.cabe(ya.hora,p_funcion),false);
  if not vuelve and (ya.decidido or ya.estado='ok' or (ya.estado is not null and est<>'ok')) then
    if est='ok' and ya.estado='ok' and ya.motivo='reasignado' and not ya.decidido then
      update voto.escaneo set tapado=coalesce(tapado,jsonb_build_object('voluntario',p_vol,'hora',p_hora,'recibido',p_ahora)) where pase=p_pase and funcion=p_funcion; end if;
    return jsonb_build_object('estado','repetido'); end if;
  -- Llegó con el cierre encima (el teléfono estuvo sin señal): esa persona tiene hasta las 6 p. m. para votar. El acta espera hasta las 7.
  if est<>'no' and p_ahora > voto.cierra(x.id)-interval '6 hours' then hasta := voto.cierra(x.id)+interval '6 hours'; end if;
  -- Todo escaneo bueno queda anotado en «tapado»: es una entrada propia, y deshacer correcciones no la borra.
  insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado,motivo,reabre_hasta,tapado) values(p_pase,p_funcion,p_vol,p_hora,p_ahora,est,mot,hasta,
    case when est='ok' then jsonb_build_object('voluntario',p_vol,'hora',p_hora,'recibido',p_ahora) end)
  on conflict(pase,funcion) do update set voluntario=excluded.voluntario,hora=excluded.hora,
    recibido=excluded.recibido,estado=excluded.estado,motivo=excluded.motivo,reabre_hasta=greatest(escaneo.reabre_hasta,excluded.reabre_hasta),tapado=excluded.tapado,decidido=false
    where escaneo.estado<>'ok' and (vuelve or not escaneo.decidido);
  if not found then return jsonb_build_object('estado','repetido'); end if;
  return jsonb_build_object('estado',est,'motivo',mot);
end $$;
create or replace function voto.ya_conto(p_pase text, p_obra text) returns boolean language sql stable as $$
  select exists(select 1 from voto.borrado b join voto.voto w on w.pase=b.pase join voto.escaneo e on e.pase=w.pase and e.funcion=w.funcion and e.estado<>'no' where b.ahora_es=p_pase and w.obra=p_obra) $$;
create or replace function voto.votar(p_pase text, p_funcion text, p_puntaje int, p_ahora timestamptz)
returns jsonb language plpgsql as $$
declare x voto.funcion; ya voto.voto; entro boolean; duda boolean;
begin
  -- Uno a la vez por pase; las correcciones en bloque esperan a que no haya ninguno en curso.
  perform pg_advisory_xact_lock_shared(hashtext('voto'));
  perform 1 from voto.pase where id=p_pase for update;
  select * into x from voto.funcion where id=p_funcion;
  if x.id is null or not exists(select 1 from voto.pase where id=p_pase) then return jsonb_build_object('error','desconocido'); end if;
  -- Votó y eliminó sus datos a la vez: después de eliminarlos ya no entra otro voto.
  if exists(select 1 from voto.pase where id=p_pase and correo='-') then return jsonb_build_object('error','enlace'); end if;
  if p_puntaje is null or p_puntaje not between 1 and 5 then return jsonb_build_object('error','puntaje'); end if;
  if x.cancelada then return jsonb_build_object('error','cancelada'); end if;
  if voto.es_programa(x.id) then return jsonb_build_object('error','desconocido'); end if;
  if p_ahora < voto.abre(x.id) then return jsonb_build_object('error','cerrado_aun'); end if;
  if voto.sellada(voto.festival_de(x.id)) or (p_ahora < voto.cierra_para(p_pase,x.id)) is not true then return jsonb_build_object('error','cerrado'); end if;
  if exists(select 1 from voto.escaneo where pase=p_pase and funcion=p_funcion and estado='no') then
    return jsonb_build_object('error','sin_entrada'); end if;
  entro := exists(select 1 from voto.escaneo where pase=p_pase and funcion=p_funcion and estado='ok');
  duda := exists(select 1 from voto.escaneo where pase=p_pase and funcion=p_funcion and estado='revisar');
  -- Una corrección movió su entrada: con la pantalla de antes, el voto iría a una obra que no vio.
  if not entro and not duda and exists(select 1 from voto.correccion c where voto.principal(p_funcion) in(c.de,c.a) and c.escaneos @> jsonb_build_array(jsonb_build_object('pase',p_pase)))
    then return jsonb_build_object('error','corregida'); end if;
  select * into ya from voto.voto where pase=p_pase and obra=x.obra for update;
  -- Un voto por obra. Cuenta la primera función en que votó; solo se mueve si en esa no hubo entrada buena. Con las dos dudosas va a la última: al aceptar una, «resolver» lo lleva a esa.
  if ya.pase is not null and ya.funcion<>p_funcion then
    if exists(select 1 from voto.escaneo where pase=p_pase and funcion=ya.funcion and estado='ok')
      then return jsonb_build_object('error','ya_voto_obra'); end if;
    if not entro and not duda then return jsonb_build_object('error','sin_entrada'); end if;
  end if;
  -- Sin un email confirmado no hay voto: es lo que hace que sea uno por persona.
  if exists(select 1 from voto.pase where id=p_pase and correo='') then return jsonb_build_object('error','confirmar'); end if;
  if voto.ya_conto(p_pase,x.obra) then
    return jsonb_build_object('error','ya_voto_obra'); end if;
  insert into voto.voto values(p_pase,x.obra,p_funcion,p_puntaje,p_ahora)
  on conflict(pase,obra) do update set puntaje=excluded.puntaje,funcion=excluded.funcion,cambiado=excluded.cambiado;
  return jsonb_build_object('ok',true,'pendiente',not entro);
end $$;
create or replace function voto.contar_acta(p_fest text, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare r jsonb; t voto.festival; tn bigint; ts bigint;
begin
  select * into t from voto.festival where id=p_fest;
  -- Quien votó, eliminó sus datos y volvió a votar esa obra con otro QR cuenta una sola vez, haya pasado lo que haya pasado con sus entradas: vale el del QR que tiene hoy.
  create temp table val on commit drop as select distinct on(coalesce(m.huella,v.pase),v.obra) v.* from voto.voto v
    left join (select pase,huella from voto.borrado union select ahora_es,huella from voto.borrado where ahora_es is not null) m on m.pase=v.pase
    join voto.obra b on b.id=v.obra and b.festival=p_fest
    join voto.escaneo e on e.pase=v.pase and e.funcion=v.funcion and e.estado='ok'
    join voto.por_que_no_suma q on q.id=v.funcion and q.motivo is null
    order by coalesce(m.huella,v.pase),v.obra,exists(select 1 from voto.borrado b where b.pase=v.pase),v.cambiado desc,v.pase;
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
      where e.estado='ok' and e.pase not in(select id from voto.pase where correo in('-','')) and not f.cancelada and f.programa is null and p_ahora>=voto.abre(f.id) and p_ahora>=voto.cierra(f.id)-interval '3 hours'
        and p_ahora<voto.cierra_para(e.pase,f.id)-interval '15 min'
        -- De un programa alcanza con haber votado una: las demás son opcionales.
        and not exists(select 1 from voto.voto v join voto.funcion x on x.obra=v.obra join voto.escaneo z on z.pase=v.pase and z.funcion=v.funcion and z.estado='ok' where v.pase=e.pase and f.id in(x.id,x.programa))
        and not voto.ya_conto(e.pase,f.obra) and not exists(select 1 from voto.mensaje m where m.pase=e.pase and m.funcion=f.id and m.tipo='recordatorio')),
    quien as materialized (select b.pase,min(b.cierra) hasta from base b group by b.pase order by 2,1 limit n),
    marca as (insert into voto.mensaje(correo,pase,funcion,tipo,texto,creado) select p.correo,b.pase,b.id,'recordatorio','Recordatorio por correo',p_ahora
      from quien q join base b on b.pase=q.pase join voto.pase p on p.id=q.pase),
    cupo as (insert into voto.pedido(correo_norm,hora) select p.correo_norm,p_ahora from quien q join voto.pase p on p.id=q.pase returning id,correo_norm)
    select q.pase,p.correo,q.hasta,c.id,(select jsonb_agg(jsonb_build_object('funcion',x.id,'titulo',x.titulo) order by x.inicio,x.id)
        from (select distinct on(b.obra) b.* from base b where b.pase=q.pase order by b.obra,b.cierra desc,b.id) x)
      from quien q join voto.pase p on p.id=q.pase join cupo c on c.correo_norm=p.correo_norm order by q.hasta,q.pase;
end $$;
create or replace function voto.sentar(p_fest text, p_sala text, p_sillas int) returns void language sql as $$
  update voto.escaneo e set estado='ok',motivo=null,tapado=jsonb_build_object('voluntario',e.voluntario,'hora',e.hora,'recibido',e.recibido) from (
    select z.pase,z.funcion,f.escaneos+row_number() over(partition by z.funcion order by z.hora,z.pase) lugar from voto.escaneo z join voto.estado_funcion f on f.id=z.funcion
      where f.festival=p_fest and f.sala=p_sala and f.con is null and z.estado='revisar' and z.motivo='sala llena' and not z.decidido) x
    where e.pase=x.pase and e.funcion=x.funcion and (p_sillas is null or x.lugar<=p_sillas);
$$;
create or replace function voto.poner_sillas(p_fest text, p_sala text, p_sillas int, p_ahora timestamptz) returns jsonb language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  if not exists(select 1 from voto.estado_funcion where festival=p_fest and sala=p_sala) or p_sillas not between 1 and 20000 then return jsonb_build_object('error','sala'); end if;
  if voto.sellada(p_fest) or p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;
  if p_sillas is null then delete from voto.sala where festival=p_fest and sala=p_sala;
  else insert into voto.sala values(p_fest,p_sala,p_sillas) on conflict(festival,sala) do update set sillas=excluded.sillas; end if;
  perform voto.sentar(p_fest,p_sala,p_sillas);
  perform voto.acomodar(p_fest);
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'sillas',jsonb_build_object('festival',p_fest,'sala',p_sala,'sillas',p_sillas));
  return jsonb_build_object('ok',true);
end $$;
create or replace function voto.olvidar(p_pase text, p_huella text default null) returns void language plpgsql as $$
declare p voto.pase;
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  select * into p from voto.pase where id=p_pase for update;
  if p.id is null or p.correo in('-','') or p.id like 'muestra-%' then return; end if;
  delete from voto.sesion where pase=p.id; delete from voto.codigo where correo_norm=p.correo_norm;
  -- El mensaje del código no lleva el pase: se encuentra por el email, escrito como sea.
  delete from voto.mensaje m where m.pase=p.id or m.correo_norm=p.correo_norm or lower(m.correo) in(lower(p.correo),p.correo_norm);
  -- El pedido queda sin email: sigue contando para el tope del día.
  update voto.pedido set correo_norm='-' where correo_norm=p.correo_norm;
  insert into voto.borrado(pase,huella) select p.id,p_huella where p_huella is not null and exists(select 1 from (select pase,obra from voto.voto union all select pase,obra from voto.voto_anulado) w join voto.obra o on o.id=w.obra where w.pase=p.id and not voto.sellada(o.festival)) on conflict do nothing;
  update voto.pase set correo='-',correo_norm='borrado-'||id where id=p.id;
end $$;
create or replace function voto.nuevo_pase(p_id text, p_sesion text, p_red text, p_ahora timestamptz, p_max_red int, p_max_red_dia int, p_max_dia int) returns boolean language plpgsql as $$
declare h timestamptz:=date_trunc('hour',p_ahora); r text:=coalesce(p_red,'-');
begin
  perform pg_advisory_xact_lock(hashtext('voto.entrega'));
  -- Una sola red no puede gastar los de todos.
  if (select coalesce(sum(n),0) from voto.entrega where hora=h and red=r)>=p_max_red
    or (select coalesce(sum(n),0) from voto.entrega where hora>p_ahora-interval '24 hours' and red=r)>=p_max_red_dia
    or (select coalesce(sum(n),0) from voto.entrega where hora>p_ahora-interval '24 hours')>=p_max_dia then return false; end if;
  insert into voto.entrega values(h,r,1) on conflict(hora,red) do update set n=entrega.n+1;
  insert into voto.pase(id,correo,correo_norm,creado) values(p_id,'','sin-'||p_id,p_ahora);
  insert into voto.sesion values(p_sesion,p_id);
  return true;
end $$;
create or replace function voto.entrar(p_sesion text, p_nueva text, p_id text, p_correo text, p_norm text, p_huella text, p_ahora timestamptz) returns void language plpgsql as $$
declare p voto.pase; e voto.pase; x record;
begin
  -- Espera a los escaneos y votos en curso, como una corrección.
  perform pg_advisory_xact_lock(hashtext('voto'));
  select z.* into p from voto.pase z join voto.sesion s on s.pase=z.id where s.hash=p_sesion for update of z;
  select * into e from voto.pase where correo_norm=p_norm for update;
  if e.id is null and p.correo='' then update voto.pase set correo=p_correo,correo_norm=p_norm where id=p.id returning * into e;
  elsif e.id is null then insert into voto.pase(id,correo,correo_norm,creado) values(p_id,p_correo,p_norm,p_ahora) returning * into e; end if;
  -- La sesión de antes del email se apaga: quien la hubiera copiado no entra a esta cuenta.
  if p.correo='' then delete from voto.sesion where pase=p.id; end if;
  insert into voto.sesion values(p_nueva,e.id) on conflict(hash) do update set pase=excluded.pase;
  -- Si este email ya votó y eliminó sus datos, ese voto sigue contando: acá no vota esa obra otra vez.
  update voto.borrado set ahora_es=e.id where huella=p_huella;
  if p.id is null or p.correo<>'' or p.id=e.id then return; end if;
  update voto.pase set va_a=e.id where id=p.id;
  update voto.pase set creado=least(e.creado,p.creado) where id=e.id;
  -- Con el acta guardada, las entradas quedan donde estaban: ya se contaron.
  create temp table suyos on commit drop as select z.*,f.con from voto.escaneo z join voto.funcion f on f.id=z.funcion where z.pase=p.id and not voto.sellada(voto.festival_de(z.funcion));
  -- Estaba en esa función por una corrección, y con el otro QR entró por su cuenta: deshacerla no le quita la entrada.
  update voto.escaneo d set tapado=coalesce(d.tapado,z.tapado) from suyos z where d.pase=e.id and d.funcion=z.funcion and d.estado='ok' and d.motivo='reasignado' and not d.decidido and z.estado='ok';
  -- Dos entradas a la misma función son una. Una buena vale siempre, sin importar cuál QR se confirmó primero; si no hay, manda lo que decidió la coordinación.
  insert into voto.escaneo as d(pase,funcion,voluntario,hora,recibido,estado,motivo,reabre_hasta,decidido,tapado)
    select e.id,funcion,voluntario,hora,recibido,estado,motivo,reabre_hasta,decidido,tapado from suyos order by con is not null
    on conflict(pase,funcion) do update set voluntario=excluded.voluntario,hora=excluded.hora,recibido=excluded.recibido,estado=excluded.estado,motivo=excluded.motivo,
      reabre_hasta=greatest(d.reabre_hasta,excluded.reabre_hasta),decidido=excluded.decidido,tapado=coalesce(excluded.tapado,d.tapado)
    where d.estado<>'ok' and (excluded.estado='ok' or (not d.decidido and (excluded.decidido or d.estado='no')));
  delete from voto.escaneo where pase=p.id and funcion in(select funcion from suyos);
  -- Las correcciones que lo nombran, para que deshacerlas lo encuentre. Si ya nombraban al otro en esa función, queda ese.
  update voto.correccion c set escaneos=(select jsonb_agg(case when y->>'pase'=p.id then y||jsonb_build_object('pase',e.id) else y end) from jsonb_array_elements(c.escaneos) y
      where y->>'pase'<>p.id or not c.escaneos @> jsonb_build_array(jsonb_build_object('pase',e.id,'funcion',y->>'funcion')))
    where c.escaneos @> jsonb_build_array(jsonb_build_object('pase',p.id));
  -- La silla que se libera es de quien esperaba.
  for x in select distinct c.festival,c.sala,c.sillas from suyos z join voto.estado_funcion f on f.id=z.funcion join voto.sala c on c.festival=f.festival and c.sala=f.sala loop
    perform voto.sentar(x.festival,x.sala,x.sillas); end loop;
  for x in select distinct voto.festival_de(funcion) f from suyos loop perform voto.acomodar(x.f); end loop;
  drop table suyos;
  insert into voto.auditoria(hora,accion,detalle) values(clock_timestamp(),'juntar',jsonb_build_object('pase',p.id,'con',e.id));
end $$;
create or replace function voto.limpiar(p_ahora timestamptz) returns void language plpgsql as $$ declare viejos text[]; begin
  delete from voto.codigo where vence<p_ahora-interval '1 day';
  delete from voto.mensaje where tipo='codigo' and creado<p_ahora-interval '1 day';
  delete from voto.pedido where hora<p_ahora-interval '2 days';
  delete from voto.entrega where hora<p_ahora-interval '2 days';
  delete from voto.borrado b where not exists(select 1 from (select pase,obra from voto.voto union all select pase,obra from voto.voto_anulado) w join voto.obra o on o.id=w.obra where w.pase=b.pase
    and not (voto.sellada(o.festival) and coalesce(voto.cierre_general(o.festival)<p_ahora-interval '30 days',true)));
  -- QR que nadie usó en un año: sin email, sin una sola entrada. Quien vuelva a abrir la página recibe otro.
  viejos := array(select id from voto.pase p where correo='' and va_a is null and creado<p_ahora-interval '1 year' and not exists(select 1 from voto.escaneo e where e.pase=p.id) for update skip locked);
  delete from voto.sesion where pase=any(viejos);
  delete from voto.pase where id=any(viejos);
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
