-- Generada por migracion.mjs. No editar a mano.
set local lock_timeout='5s';
lock table voto.festival,voto.obra,voto.funcion,voto.voluntario,voto.asignacion,voto.pase,voto.codigo,voto.sesion,voto.escaneo,voto.voto,voto.voto_anulado,voto.correccion,voto.mensaje,voto.auditoria in access exclusive mode;
-- Voto del público · reglas del prototipo. Todo vive acá, nada en la pantalla.
-- La hora SIEMPRE entra como p_ahora desde el servidor (en producción será now()).
-- Se aplica en cada arranque: lo que ya existe se conserva y las reglas quedan al día.
create schema if not exists voto;

create table if not exists voto.festival(id text primary key, nombre text not null, tz text not null,
  m int not null check(m>0), minimo int not null check(minimo>0));
create table if not exists voto.obra(id text primary key, titulo text not null, direccion text not null);
create table if not exists voto.funcion(id text primary key, obra text not null references voto.obra,
  sala text not null, inicio timestamptz not null, duracion int not null check(duracion>0),
  cancelada boolean not null default false);
create table if not exists voto.voluntario(id text primary key, nombre text not null, token_hash text unique not null,
  activo boolean not null default true);
create table if not exists voto.asignacion(voluntario text references voto.voluntario, funcion text references voto.funcion,
  primary key(voluntario,funcion));
create table if not exists voto.pase(id text primary key, correo text not null, correo_norm text unique not null,
  creado timestamptz not null);
-- Lo que lleva el QR: un código al azar, sin festival ni datos de la persona. No cambia nunca.
alter table voto.pase add column if not exists qr text unique not null default replace(gen_random_uuid()::text,'-','');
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
create table if not exists voto.codigo(correo_norm text primary key, hash text not null, creado timestamptz not null,
  vence timestamptz not null, intentos int not null default 0);
create table if not exists voto.sesion(hash text primary key, pase text not null references voto.pase);
create table if not exists voto.escaneo(pase text references voto.pase, funcion text references voto.funcion,
  voluntario text not null references voto.voluntario, hora timestamptz not null, recibido timestamptz not null,
  estado text not null check(estado in('ok','revisar','no')), motivo text, reabre_hasta timestamptz,
  primary key(pase,funcion));
create table if not exists voto.voto(pase text references voto.pase, obra text references voto.obra,
  funcion text not null references voto.funcion, puntaje int not null check(puntaje between 1 and 5),
  cambiado timestamptz not null, primary key(pase,obra));
-- Decidido por la coordinación: ningún escaneo posterior lo cambia.
alter table voto.escaneo add column if not exists decidido boolean not null default false;
-- El escaneo propio que llegó cuando una corrección ya había puesto ahí a la persona: si se deshace, esa entrada queda.
alter table voto.escaneo add column if not exists tapado jsonb;
-- Votos que dejó sin efecto una corrección: vuelven si el pase vuelve a una función de esa obra.
create table if not exists voto.voto_anulado(pase text references voto.pase, obra text references voto.obra,
  puntaje int not null, cambiado timestamptz not null, primary key(pase,obra));
-- Cada corrección de «Función equivocada», con la foto de antes para poder deshacerla.
create table if not exists voto.correccion(id bigint generated always as identity primary key, hora timestamptz not null,
  voluntario text not null references voto.voluntario, de text not null references voto.funcion, a text not null references voto.funcion,
  pases int not null, escaneos jsonb not null, votos jsonb not null, deshecha boolean not null default false);
create table if not exists voto.mensaje(id bigint generated always as identity primary key, correo text not null,
  pase text, funcion text, tipo text not null, texto text not null, enlace text, creado timestamptz not null,
  unique(pase,funcion,tipo));
create table if not exists voto.auditoria(id bigint generated always as identity primary key, hora timestamptz not null,
  accion text not null, detalle jsonb not null);

create index if not exists escaneo_funcion on voto.escaneo(funcion,estado,hora);
-- Varios festivales en una misma base. El pase es de la persona y sirve en todos;
-- obras, funciones, voluntarios, acta y clave de coordinación son de cada festival.
drop index if exists voto.festival_unico;
alter table voto.festival add column if not exists clave_hash text unique;
-- Solo un festival de prueba deja ver los emails y los códigos en el coordinador.
alter table voto.festival add column if not exists prueba boolean not null default false;
alter table voto.obra add column if not exists festival text references voto.festival;
alter table voto.voluntario add column if not exists festival text references voto.festival;
-- Lo que ya existía es del único festival que había.
update voto.obra set festival=(select id from voto.festival) where festival is null;
update voto.voluntario set festival=(select id from voto.festival) where festival is null;
alter table voto.obra alter column festival set not null;
alter table voto.voluntario alter column festival set not null;
-- El programa llega del almacén de Otrofestiv (almacen.mjs): de qué festival, qué versión y cuándo se miró por última vez.
alter table voto.festival add column if not exists fuente jsonb;
alter table voto.festival add column if not exists revisado timestamptz;
-- Una versión con demasiados cambios no entra sola: queda acá hasta que Otrofestiv la acepte.
alter table voto.festival add column if not exists pendiente jsonb;
-- Un afiche, o las obras de un programa de cortos con los suyos.
alter table voto.obra add column if not exists afiche text;
alter table voto.obra add column if not exists foto boolean not null default false;
alter table voto.obra add column if not exists piezas jsonb;
alter table voto.obra add column if not exists seccion text;
-- Banderas, duración, género y año, para la ficha de quien coordina.
alter table voto.obra add column if not exists datos jsonb;
-- Dos obras en una misma función: la segunda va «con» la primera. Se entra una vez y se vota cada una.
alter table voto.funcion add column if not exists con text references voto.funcion;
-- Un programa de cortos se escanea una vez y no se vota: cada obra suya es una función más, que recibe esa entrada y lleva su voto (Juan, 23 dic).
-- «programa» dice de cuál es parte y «orden», qué lugar ocupa. Van también «con» la función donde se escanea.
alter table voto.funcion add column if not exists programa text references voto.funcion;
alter table voto.funcion add column if not exists orden int;
-- Sala y hora que tenía antes de que el festival la moviera.
alter table voto.funcion add column if not exists antes jsonb;
-- Qué salas y qué días cubre un voluntario; sin días, todos. Las funciones salen de ahí, también las que se suman o se mueven después.
alter table voto.voluntario add column if not exists cubre jsonb;
-- Lo que se aparta de esas salas, función por función: true, se le sumó; false, se le quitó.
alter table voto.voluntario add column if not exists cambios jsonb not null default '{}';
create index if not exists funcion_con on voto.funcion(con);
create index if not exists funcion_programa on voto.funcion(programa);
create index if not exists asignacion_funcion on voto.asignacion(funcion);
create index if not exists obra_festival on voto.obra(festival);
create index if not exists funcion_obra on voto.funcion(obra);
create index if not exists voluntario_festival on voto.voluntario(festival);
-- El equipo de cada festival, por email (equipo.mjs). Quien entra con su cuenta no tiene enlace propio.
-- Una fila por persona, festival y permiso: quitarla la apaga, volver a sumarla la enciende, y lo que escaneó sigue siendo de la misma persona.
alter table voto.voluntario alter column token_hash drop not null;
create unique index if not exists voluntario_id_festival on voto.voluntario(id,festival);
create table if not exists voto.equipo(id bigint generated always as identity primary key, festival text not null references voto.festival,
  correo text not null, correo_norm text not null, rol text not null check(rol in('coordinador','voluntario')), voluntario text unique,
  activo boolean not null default true, desde timestamptz not null, entro timestamptz,
  foreign key(voluntario,festival) references voto.voluntario(id,festival), check((rol='voluntario')=(voluntario is not null)), unique(festival,correo_norm,rol));
create index if not exists equipo_correo on voto.equipo(correo_norm);
create table if not exists voto.equipo_sesion(hash text primary key, correo_norm text not null, creada timestamptz not null, vence timestamptz not null);
create or replace function voto.festival_de(f text) returns text language sql stable as $$
  select o.festival from voto.funcion x join voto.obra o on o.id=x.obra where x.id=f $$;

-- Horas de una función. Abre 10 min antes del fin programado, para quien sale en los créditos (Juan, 23 dic).
-- En una obra muy corta, nunca antes de que cierre la entrada (20 min después del inicio).
create or replace function voto.abre(f text) returns timestamptz language sql stable as $$
  select x.inicio + make_interval(mins=>greatest(x.duracion-10,20)) from voto.funcion x where x.id=f $$;
-- Mediodía del día siguiente a la fecha de INICIO, en hora del festival.
create or replace function voto.cierra(f text) returns timestamptz language sql stable as $$
  select ((x.inicio at time zone t.tz)::date + 1 + time '12:00') at time zone t.tz
  from voto.funcion x join voto.obra o on o.id=x.obra join voto.festival t on t.id=o.festival where x.id=f $$;
create or replace function voto.cierra_para(p text, f text) returns timestamptz language sql stable as $$
  select greatest(voto.cierra(f), (select reabre_hasta from voto.escaneo where pase=p and funcion=f)) $$;

-- Función doble: todo se registra en la principal, y la entrada se copia sola en la que va con ella.
-- El programa no se califica: se califican sus obras.
create or replace function voto.es_programa(f text) returns boolean language sql stable as $$ select exists(select 1 from voto.funcion where programa=f and not cancelada) $$;
create or replace function voto.principal(f text) returns text language sql stable as $$ select coalesce((select con from voto.funcion where id=f),f) $$;
create or replace function voto.espejo() returns trigger language plpgsql as $$
begin
  if tg_op='DELETE' then delete from voto.escaneo e using voto.funcion f where f.con=old.funcion and e.funcion=f.id and e.pase=old.pase; return old; end if;
  insert into voto.escaneo(pase,funcion,voluntario,hora,recibido,estado,motivo,reabre_hasta,decidido,tapado)
    select new.pase,f.id,new.voluntario,new.hora,new.recibido,new.estado,new.motivo,new.reabre_hasta,new.decidido,new.tapado from voto.funcion f where f.con=new.funcion
    on conflict(pase,funcion) do update set voluntario=excluded.voluntario,hora=excluded.hora,recibido=excluded.recibido,estado=excluded.estado,motivo=excluded.motivo,
      reabre_hasta=excluded.reabre_hasta,decidido=excluded.decidido,tapado=excluded.tapado;
  return new;
end $$;
create or replace trigger espejo after insert or update or delete on voto.escaneo for each row execute function voto.espejo();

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

create or replace function voto.votar(p_pase text, p_funcion text, p_puntaje int, p_ahora timestamptz)
returns jsonb language plpgsql as $$
declare x voto.funcion; ya voto.voto; entro boolean;
begin
  -- Uno a la vez por pase; las correcciones en bloque esperan a que no haya ninguno en curso.
  perform pg_advisory_xact_lock_shared(hashtext('voto'));
  perform 1 from voto.pase where id=p_pase for update;
  select * into x from voto.funcion where id=p_funcion;
  if x.id is null or not exists(select 1 from voto.pase where id=p_pase) then return jsonb_build_object('error','desconocido'); end if;
  if p_puntaje is null or p_puntaje not between 1 and 5 then return jsonb_build_object('error','puntaje'); end if;
  if x.cancelada then return jsonb_build_object('error','cancelada'); end if;
  if voto.es_programa(x.id) then return jsonb_build_object('error','desconocido'); end if;
  if p_ahora < voto.abre(x.id) then return jsonb_build_object('error','cerrado_aun'); end if;
  if (p_ahora < voto.cierra_para(p_pase,x.id)) is not true then return jsonb_build_object('error','cerrado'); end if;
  if exists(select 1 from voto.escaneo where pase=p_pase and funcion=p_funcion and estado='no') then
    return jsonb_build_object('error','sin_entrada'); end if;
  entro := exists(select 1 from voto.escaneo where pase=p_pase and funcion=p_funcion and estado='ok');
  select * into ya from voto.voto where pase=p_pase and obra=x.obra for update;
  -- Un voto por obra. Cuenta la primera función en que votó; solo se mueve si en esa no hubo entrada.
  if ya.pase is not null and ya.funcion<>p_funcion then
    if exists(select 1 from voto.escaneo where pase=p_pase and funcion=ya.funcion and estado='ok')
      then return jsonb_build_object('error','ya_voto_obra'); end if;
    if not entro then return jsonb_build_object('error','sin_entrada'); end if;
  end if;
  insert into voto.voto values(p_pase,x.obra,p_funcion,p_puntaje,p_ahora)
  on conflict(pase,obra) do update set puntaje=excluded.puntaje,funcion=excluded.funcion,cambiado=excluded.cambiado;
  return jsonb_build_object('ok',true,'pendiente',not entro);
end $$;

-- Un voluntario dejó abierta otra función. Qué pases suyos se corrigen al pasar de una a otra:
-- los que por la hora solo pueden ser de la primera se quedan; si ninguno es de la hora de la segunda, pasan todos.
create or replace function voto.cabe(h timestamptz, f text) returns boolean language sql stable as $$
  select h between inicio-interval '30 min' and inicio+interval '20 min' from voto.funcion where id=f $$;
-- «aca»: a esa hora la función de origen también estaba abierta, así que la hora sola no prueba el error.
drop function if exists voto.por_corregir(text,text,text);
drop function if exists voto.reasignar(text,text,text,timestamptz);
drop function if exists voto.reasignar(text,text,text,timestamptz,timestamptz,timestamptz);
drop function if exists voto.deshacer(bigint,timestamptz);
drop function if exists voto.resolver(text,text,boolean,timestamptz);
drop function if exists voto.cierre_general();
drop function if exists voto.acta(timestamptz);
create function voto.por_corregir(p_vol text, p_de text, p_a text) returns table(pase text, hora timestamptz, aca boolean) language sql stable as $$
  with s as (select e.pase, e.hora, voto.cabe(e.hora,p_de) aca, voto.cabe(e.hora,p_a) alla from voto.escaneo e
    where e.voluntario=p_vol and e.funcion=p_de and e.estado in('ok','revisar'))
  select s.pase, s.hora, s.aca from s where s.alla or not s.aca or not exists(select 1 from s where s.alla) $$;

-- Lo dudoso llega dudoso, salvo que la duda fuera la hora o la puerta y en la función correcta estén bien.
-- Un rechazo en el destino se respeta.
create or replace function voto.reasignar(p_fest text, p_vol text, p_de text, p_a text, p_ahora timestamptz, p_desde timestamptz default null, p_hasta timestamptz default null)
returns jsonb language plpgsql as $$
declare a voto.funcion; b voto.funcion; n int; k int; anulados int:=0; recuperados int:=0; hasta timestamptz; puerta boolean; nro bigint;
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  p_de := voto.principal(p_de); p_a := voto.principal(p_a);
  select * into a from voto.funcion where id=p_de; select * into b from voto.funcion where id=p_a;
  if a.id is null or b.id is null or a.id=b.id or p_fest is null or voto.festival_de(a.id)<>p_fest or voto.festival_de(b.id)<>p_fest then return jsonb_build_object('error','función'); end if;
  if b.cancelada then return jsonb_build_object('error','cancelada'); end if;
  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;
  create temp table mov on commit drop as select pase from voto.por_corregir(p_vol,p_de,p_a) c
    where (p_desde is null or c.hora>=p_desde) and (p_hasta is null or c.hora<=p_hasta);
  select count(*) into n from mov;
  if n=0 then drop table mov; return jsonb_build_object('error','sin pases'); end if;
  puerta := exists(select 1 from voto.asignacion where voluntario=p_vol and funcion=p_a)
    and exists(select 1 from voto.voluntario where id=p_vol and activo);
  -- La foto de antes: con ella «Deshacer» deja todo como estaba.
  insert into voto.correccion(hora,voluntario,de,a,pases,escaneos,votos) values(p_ahora,p_vol,p_de,p_a,n,
    (select jsonb_agg(to_jsonb(e)) from voto.escaneo e join mov using(pase) where e.funcion in(p_de,p_a)),
    (select coalesce(jsonb_agg(to_jsonb(v)),'[]') from voto.voto v join mov using(pase) join voto.funcion f on f.id=v.funcion where p_de in(f.id,f.con))) returning id into nro;
  if a.obra=b.obra then
    update voto.voto set funcion=p_a where funcion=p_de and pase in(select pase from mov);
  else
    with fuera as (delete from voto.voto where funcion=p_de and pase in(select pase from mov) returning *)
    insert into voto.voto_anulado select pase,obra,puntaje,cambiado from fuera
      on conflict(pase,obra) do update set puntaje=excluded.puntaje,cambiado=excluded.cambiado;
    get diagnostics k = row_count; anulados := anulados+k;
    hasta := p_ahora+interval '24 hours';
  end if;
  insert into voto.escaneo as d select e.pase,p_a,e.voluntario,e.hora,e.recibido,
      case when bien then 'ok' else e.estado end, case when bien or e.estado='ok' then 'reasignado' else e.motivo end,
      greatest(hasta,e.reabre_hasta),e.decidido
    from (select x.*, x.estado='revisar' and x.motivo in('fuera de horario','puerta no asignada') and puerta
        and voto.cabe(x.hora,p_a) and x.hora<=x.recibido+interval '2 min'
        and p.creado<=b.inicio+interval '20 min' bien
      from voto.escaneo x join voto.pase p on p.id=x.pase join mov on mov.pase=x.pase where x.funcion=p_de) e
    on conflict(pase,funcion) do update set
      estado=case when 'ok' in(d.estado,excluded.estado) then 'ok' else 'revisar' end,
      motivo=case when excluded.estado='ok' then excluded.motivo else d.motivo end,
      reabre_hasta=greatest(d.reabre_hasta,excluded.reabre_hasta)
    where d.estado<>'no';
  -- Lo votado por las obras de un programa: si la función correcta también las tiene, va con ellas. Si no, queda donde está y no cuenta, porque ahí ya no hay entrada.
  select count(*) into k from voto.voto v join voto.funcion f on f.id=v.funcion where f.con=p_a and v.pase in(select pase from mov);
  recuperados := recuperados+k;
  update voto.voto v set funcion=y.id from voto.funcion x, voto.funcion y where v.funcion=x.id and x.con=p_de and y.con=p_a and y.obra=x.obra and not y.cancelada and v.pase in(select pase from mov);
  select count(*) into k from voto.voto v join voto.funcion f on f.id=v.funcion where f.con=p_de and v.pase in(select pase from mov);
  anulados := anulados+k;
  -- Vuelven los votos guardados de esta obra; si la persona ya votó de nuevo, vale el nuevo.
  create temp table vuelve on commit drop as select v.* from voto.voto_anulado v
    join voto.escaneo e on e.pase=v.pase and e.funcion=p_a and e.estado<>'no'
    where v.obra=b.obra and v.pase in(select pase from mov);
  insert into voto.voto select pase,obra,p_a,puntaje,cambiado from vuelve on conflict do nothing;
  get diagnostics k = row_count; recuperados := recuperados+k;
  delete from voto.voto_anulado v using vuelve w where v.pase=w.pase and v.obra=w.obra;
  drop table vuelve;
  delete from voto.escaneo where funcion=p_de and pase in(select pase from mov);
  drop table mov;
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'reasignar',
    jsonb_build_object('correccion',nro,'voluntario',p_vol,'de',p_de,'a',p_a,'escaneos',n,'votos_anulados',anulados,'votos_recuperados',recuperados));
  return jsonb_build_object('ok',true,'escaneos',n,'votos_anulados',anulados,'votos_recuperados',recuperados);
end $$;

-- Deshace la última corrección: solo toca los pases que ella movió. Lo votado después en la otra obra queda guardado.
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
  -- Y las obras de un programa, cada una a la suya.
  update voto.voto v set funcion=y.id from voto.funcion x, voto.funcion y where v.funcion=x.id and x.con=c.a and y.con=c.de and y.obra=x.obra and v.pase in(select pase from antes)
    and (v.pase not in(select pase from propios) or exists(select 1 from notas w where w.pase=v.pase and w.obra=v.obra));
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

-- El acta solo existe cuando ya no puede entrar ni un voto ni un escaneo, y pasó una hora más para revisar los dudosos.
create or replace function voto.cierre_general(p_fest text) returns timestamptz language sql stable as $$
  with f as (select x.id,x.cancelada from voto.funcion x join voto.obra o on o.id=x.obra where o.festival=p_fest)
  select greatest((select max(voto.cierra(id))+interval '7 hours' from f where not cancelada),
                  (select max(e.reabre_hasta) from voto.escaneo e join f on f.id=e.funcion)) $$;

-- Hasta el 23 dic alguien contaba asistentes a mano. Ya no: valen los QR escaneados, y la base ya instalada pierde esa columna.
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
    when por_revisar>0 then 'escaneos por revisar' end motivo from voto.estado_funcion;

create or replace function voto.acta(p_fest text, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare r jsonb; t voto.festival; tn bigint; ts bigint;
begin
  if (p_ahora >= voto.cierre_general(p_fest)) is not true then return jsonb_build_object('listo',false,'desde',voto.cierre_general(p_fest)); end if;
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
    order by puesto nulls last,titulo) into r from p;
  drop table val;
  return jsonb_build_object('listo',true,'m',t.m,'minimo',t.minimo,'obras',r,
    'funciones',(select jsonb_agg(jsonb_build_object('funcion',e.id,'escaneos',e.escaneos,'no_suma',q.motivo) order by e.inicio)
      from voto.estado_funcion e join voto.por_que_no_suma q using(id) where e.festival=p_fest and e.con is null));
end $$;

drop function if exists voto.avisos(timestamptz);
-- Recordatorio para votar: un solo email por persona con todo lo que le falta, desde las 9 a. m. del día en que cierra. Solo a quien entró y no votó.
-- Los aparta antes de enviarlos: dos tareas a la vez no repiten. Cada uno ocupa un lugar del tope diario de emails, y nunca pasan de p_max al día, para que queden códigos.
create or replace function voto.recordar(p_ahora timestamptz, p_dia int, p_max int) returns table(pase text, correo text, hasta timestamptz, pedido bigint, obras jsonb)
language plpgsql as $$
#variable_conflict use_column
declare hoy timestamptz:=date_trunc('day',p_ahora,'UTC'); n int;
begin
  perform pg_advisory_xact_lock(hashtext('voto.codigo'));
  n:=least(60, p_dia-(select count(*) from voto.pedido where hora>=hoy),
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

-- El coordinador decide los escaneos dudosos, uno por uno.
create or replace function voto.resolver(p_fest text, p_pase text, p_funcion text, p_acepta boolean, p_ahora timestamptz)
returns jsonb language plpgsql as $$
begin
  -- Uno a la vez por pase; las correcciones en bloque esperan a que no haya ninguno en curso.
  perform pg_advisory_xact_lock_shared(hashtext('voto'));
  perform 1 from voto.pase where id=p_pase for update;
  p_funcion := voto.principal(p_funcion);
  if p_fest is null or voto.festival_de(p_funcion) is distinct from p_fest then return jsonb_build_object('error','no hay nada por revisar'); end if;
  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;
  update voto.escaneo set estado=case when p_acepta then 'ok' else 'no' end, decidido=true where pase=p_pase and funcion=p_funcion and estado='revisar';
  if not found then return jsonb_build_object('error','no hay nada por revisar'); end if;
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'resolver',
    jsonb_build_object('pase',p_pase,'funcion',p_funcion,'acepta',p_acepta));
  return jsonb_build_object('ok',true);
end $$;

-- Qué le toca a cada voluntario según las salas y los días que cubre.
create or replace function voto.le_toca(c jsonb, p_sala text, p_inicio timestamptz) returns boolean language sql immutable as $$
  select jsonb_exists(c->'salas',p_sala) and (coalesce(jsonb_array_length(c->'dias'),0)=0 or jsonb_exists(c->'dias',to_char(p_inicio at time zone 'America/Bogota','YYYY-MM-DD'))) $$;
-- Lo decidido para una función manda sobre las salas.
create or replace function voto.va(p_cambios jsonb, p_funcion text, p_cubre jsonb, p_sala text, p_inicio timestamptz) returns boolean language sql immutable as $$
  select coalesce((p_cambios->>p_funcion)::boolean,voto.le_toca(p_cubre,p_sala,p_inicio),false) $$;
create or replace function voto.solo_funciones(p_cubre jsonb, p_cambios jsonb) returns boolean language sql stable as $$
  select jsonb_array_length(p_cubre->'salas')=0 and exists(select 1 from jsonb_each(p_cambios) k join voto.funcion f on f.id=k.key where k.value='true' and not f.cancelada and f.con is null) $$;
create or replace function voto.repartir(p_fest text, p_ahora timestamptz) returns void language plpgsql as $$
begin
  -- Se quita solo lo que todavía no abrió su votación y donde esa persona no registró a nadie.
  delete from voto.asignacion a using voto.voluntario v, voto.funcion f where v.id=a.voluntario and f.id=a.funcion and v.festival=p_fest and v.cubre is not null
    and (f.con is not null or not voto.va(v.cambios,f.id,v.cubre,f.sala,f.inicio)) and p_ahora<voto.abre(f.id) and not exists(select 1 from voto.escaneo e where e.voluntario=v.id and e.funcion=f.id);
  insert into voto.asignacion select v.id,f.id from voto.voluntario v join voto.obra o on o.festival=v.festival join voto.funcion f on f.obra=o.id
    where v.festival=p_fest and v.activo and v.cubre is not null and f.con is null and voto.va(v.cambios,f.id,v.cubre,f.sala,f.inicio) on conflict do nothing;
end $$;
-- Invitar desde una función: entra con esa, y con ninguna sala.
create or replace function voto.de_entrada(p_cubre jsonb) returns jsonb language sql immutable as $$
  select case when p_cubre->>'funcion' is null then '{}' else jsonb_build_object(p_cubre->>'funcion',true) end $$;
-- Con programa hay que decir qué salas cubre, o en qué función empieza; sin programa todavía no hay de dónde elegir y se asigna después.
create or replace function voto.cobertura_bien(p_fest text, p_cubre jsonb) returns boolean language sql stable as $$
  select case when p_cubre->>'funcion' is not null then exists(select 1 from voto.estado_funcion f where f.festival=p_fest and f.con is null and not f.cancelada and f.id=p_cubre->>'funcion')
    when exists(select 1 from voto.estado_funcion f where f.festival=p_fest and f.con is null)
    then exists(select 1 from voto.estado_funcion f where f.festival=p_fest and f.con is null and voto.le_toca(p_cubre,f.sala,f.inicio)) else true end $$;
create or replace function voto.invitar(p_fest text, p_id text, p_nombre text, p_hash text, p_cubre jsonb, p_ahora timestamptz) returns boolean language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  if not voto.cobertura_bien(p_fest,p_cubre) then return false; end if;
  insert into voto.voluntario(id,nombre,token_hash,festival,cubre,cambios) values(p_id,p_nombre,p_hash,p_fest,p_cubre-'funcion',voto.de_entrada(p_cubre));
  perform voto.repartir(p_fest,p_ahora);
  if exists(select 1 from voto.asignacion where voluntario=p_id) then return true; end if;
  delete from voto.voluntario where id=p_id; return false;
end $$;

-- Una invitación que nadie usó en 14 días deja de servir: puede haber ido a un email mal escrito.
create or replace function voto.vigente(e voto.equipo, p_ahora timestamptz) returns boolean language sql immutable as $$
  select coalesce(e.activo and (e.entro is not null or p_ahora<e.desde+interval '336 hours'),false) $$;
create or replace function voto.invitar_correo(p_fest text, p_id text, p_nombre text, p_correo text, p_norm text, p_cubre jsonb, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare e voto.equipo; suyas jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  select * into e from voto.equipo where festival=p_fest and correo_norm=p_norm and rol='voluntario';
  if voto.vigente(e,p_ahora) then return jsonb_build_object('error','ya está'); end if;
  -- Si solo se le venció la invitación, conserva sus funciones; si se la había retirado, empieza de nuevo.
  suyas := coalesce((select cambios from voto.voluntario where id=e.voluntario and activo),'{}');
  if not (voto.cobertura_bien(p_fest,p_cubre) or voto.solo_funciones(p_cubre,suyas) and p_cubre->>'funcion' is null) then return jsonb_build_object('error','función'); end if;
  suyas := suyas||voto.de_entrada(p_cubre);
  if e.id is null then
    insert into voto.voluntario(id,nombre,festival,cubre,cambios) values(p_id,p_nombre,p_fest,p_cubre-'funcion',suyas);
    insert into voto.equipo(festival,correo,correo_norm,rol,voluntario,desde) values(p_fest,p_correo,p_norm,'voluntario',p_id,p_ahora) returning * into e;
  else
    update voto.voluntario set nombre=p_nombre,cambios=suyas,activo=true,
      -- Invitar desde una función suma esa: las salas que ya tenía siguen siendo suyas.
      cubre=case when activo and p_cubre->>'funcion' is not null then coalesce(cubre,p_cubre-'funcion') else p_cubre-'funcion' end where id=e.voluntario;
    update voto.equipo set activo=true,correo=p_correo,desde=p_ahora,entro=null where id=e.id;
    -- Vuelve a entrar con su email: la sesión de antes de la baja no revive.
    delete from voto.equipo_sesion where correo_norm=p_norm;
  end if;
  perform voto.repartir(p_fest,p_ahora);
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'invitar',jsonb_build_object('festival',p_fest,'equipo',e.id));
  return jsonb_build_object('ok',true,'id',e.voluntario);
end $$;
-- Una persona, una función: suma o quita solo esa, sin tocar sus salas. Queda atada a la función: si el festival le cambia la hora o la sala, va con ella.
create or replace function voto.asignar(p_fest text, p_vol text, p_funcion text, p_si boolean, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare v voto.voluntario; f voto.funcion;
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  select x.* into f from voto.funcion x join voto.obra o on o.id=x.obra where x.id=p_funcion and o.festival=p_fest and x.con is null and not x.cancelada;
  if not found then return jsonb_build_object('error','función'); end if;
  select * into v from voto.voluntario where id=p_vol and festival=p_fest and activo for update;
  if not found then return jsonb_build_object('error','voluntario'); end if;
  -- Quien ya registró entradas ahí sigue figurando: si no, lo suyo quedaría sin dueño.
  if not p_si and exists(select 1 from voto.escaneo where voluntario=p_vol and funcion=p_funcion) then return jsonb_build_object('error','ya escaneó'); end if;
  -- Se anota solo lo que se aparta de sus salas.
  if v.cubre is not null then update voto.voluntario set cambios=case when voto.le_toca(v.cubre,f.sala,f.inicio)=p_si then v.cambios-p_funcion else v.cambios||jsonb_build_object(p_funcion,p_si) end where id=p_vol; end if;
  if p_si then insert into voto.asignacion values(p_vol,p_funcion) on conflict do nothing;
  else delete from voto.asignacion where voluntario=p_vol and funcion=p_funcion; end if;
  return jsonb_build_object('ok',true);
end $$;
create or replace function voto.cubrir(p_fest text, p_vol text, p_cubre jsonb, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare v voto.voluntario; c jsonb:=p_cubre-'funcion';
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  select * into v from voto.voluntario where id=p_vol and festival=p_fest and activo for update;
  if not found then return jsonb_build_object('error','voluntario'); end if;
  if not (voto.cobertura_bien(p_fest,c) or voto.solo_funciones(c,v.cambios)) then return jsonb_build_object('error','función'); end if;
  -- Lo sumado a mano se queda; lo quitado a mano, mientras siga siendo de sus salas.
  update voto.voluntario set cubre=c,cambios=(select coalesce(jsonb_object_agg(k.key,k.value),'{}') from jsonb_each(v.cambios) k
    where k.value='true' or exists(select 1 from voto.funcion f where f.id=k.key and voto.le_toca(c,f.sala,f.inicio))) where id=p_vol;
  perform voto.repartir(p_fest,p_ahora);
  return jsonb_build_object('ok',true);
end $$;

-- Un festival nuevo entra entero o no entra. Obras y funciones llevan adelante el nombre corto del festival:
-- dos festivales pueden tener cada uno su «f1».
create or replace function voto.crear_festival(p jsonb, p_clave_hash text, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare f text:=p->>'id';
begin
  insert into voto.festival(id,nombre,tz,m,minimo,clave_hash,prueba,fuente,revisado)
    values(f,p->>'nombre','America/Bogota',10,5,p_clave_hash,coalesce((p->>'prueba')::boolean,false),nullif(p->'fuente','null'),case when p ? 'fuente' then p_ahora end);
  insert into voto.obra(id,titulo,direccion,festival,afiche,foto,piezas,seccion,datos) select f||'-'||x.id,x.titulo,x.direccion,f,x.afiche,coalesce(x.foto,false),nullif(x.piezas,'null'),x.seccion,nullif(x.datos,'null')
    from jsonb_to_recordset(p->'obras') x(id text,titulo text,direccion text,afiche text,foto boolean,piezas jsonb,seccion text,datos jsonb);
  insert into voto.funcion(id,obra,sala,inicio,duracion,con,programa,orden) select f||'-'||x.id,f||'-'||x.obra,x.sala,x.inicio,x.duracion,f||'-'||x.con,f||'-'||x.programa,x.orden
    from jsonb_to_recordset(p->'funciones') x(id text,obra text,sala text,inicio timestamptz,duracion int,con text,programa text,orden int);
  insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'crear festival',jsonb_build_object('festival',f,'fuente',p->'fuente'));
  return jsonb_build_object('ok',true);
exception when unique_violation then return jsonb_build_object('error','ya existe');
end $$;

-- Pone al día un festival con una versión nueva de su programa. Reglas:
-- · Lo que ya abrió su votación no se toca: la gente entró y votó con esos datos.
-- · Una función que ya no está queda cancelada, nunca borrada; si vuelve, se reactiva con sus entradas.
-- · Si de golpe faltan o se mueven demasiadas, no se cambia nada: es más probable un error que una noticia.
create or replace function voto.sincronizar(p_fest text, p jsonb, p_fuente jsonb, p_forzar boolean, p_ahora timestamptz) returns jsonb language plpgsql as $$
declare t voto.festival; vivas int; faltan int; movidas int; n_nuevas int; n_cambios int; n_canceladas int;
begin
  perform pg_advisory_xact_lock(hashtext('voto'));
  select * into t from voto.festival where id=p_fest for update;
  if t.fuente is null then return jsonb_build_object('error','festival'); end if;
  if p_ahora >= voto.cierre_general(p_fest) then return jsonb_build_object('error','acta cerrada'); end if;
  drop table if exists pg_temp.s_obra; drop table if exists pg_temp.s_fun; drop table if exists pg_temp.s_antes; drop table if exists pg_temp.s_mapa; drop table if exists pg_temp.s_sala;
  create temp table s_obra on commit drop as select p_fest||'-'||x.id id,x.titulo,x.direccion,x.afiche,coalesce(x.foto,false) foto,nullif(x.piezas,'null') piezas,x.seccion,nullif(x.datos,'null') datos
    from jsonb_to_recordset(p->'obras') x(id text,titulo text,direccion text,afiche text,foto boolean,piezas jsonb,seccion text,datos jsonb);
  create temp table s_fun on commit drop as select p_fest||'-'||x.id id,p_fest||'-'||x.obra obra,x.sala,x.inicio,x.duracion,p_fest||'-'||x.con con,p_fest||'-'||x.programa programa,x.orden
    from jsonb_to_recordset(p->'funciones') x(id text,obra text,sala text,inicio timestamptz,duracion int,con text,programa text,orden int);
  create temp table s_antes on commit drop as select f.*,p_ahora<voto.abre(f.id) libre,exists(select 1 from voto.escaneo e where e.funcion=f.id and e.estado<>'no') usada
    from voto.funcion f join voto.obra o on o.id=f.obra where o.festival=p_fest;
  select count(*) filter(where a.libre and not a.cancelada),count(*) filter(where a.libre and not a.cancelada and x.id is null),
    count(*) filter(where a.libre and not a.cancelada and (x.inicio at time zone t.tz)::date<>(a.inicio at time zone t.tz)::date)
    -- Las obras de un programa van con él: no cuentan aparte.
    into vivas,faltan,movidas from s_antes a left join s_fun x on x.id=a.id where a.programa is null;
  if not p_forzar and (faltan>greatest(5,vivas*0.25) or movidas>greatest(5,vivas*0.25)) then
    update voto.festival set pendiente=jsonb_build_object('archivo',p_fuente->>'archivo','habia',vivas,'faltan',faltan,'movidas',movidas) where id=p_fest;
    return jsonb_build_object('error','cambio muy grande','habia',vivas,'faltan',faltan,'movidas',movidas); end if;
  -- La misma obra puede llegar con otra identificación: si el título es el mismo y ocupa su lugar, sigue siendo ella, con sus votos.
  create temp table s_mapa on commit drop as select n.id nueva,min(a.obra) vieja from s_obra n join s_fun x on x.obra=n.id join s_antes a on a.id=x.id join voto.obra o on o.id=a.obra
    where lower(o.titulo)=lower(n.titulo) and o.id<>n.id and not exists(select 1 from voto.obra y where y.id=n.id) and not exists(select 1 from s_obra m where m.id=o.id)
    group by n.id having count(distinct a.obra)=1;
  delete from s_mapa where vieja in(select vieja from s_mapa group by vieja having count(*)>1);
  update s_fun x set obra=m.vieja from s_mapa m where x.obra=m.nueva;
  update s_obra x set id=m.vieja from s_mapa m where x.id=m.nueva;
  insert into voto.obra as o(id,titulo,direccion,festival,afiche,foto,piezas,seccion,datos) select id,titulo,direccion,p_fest,afiche,foto,piezas,seccion,datos from s_obra
    on conflict(id) do update set titulo=excluded.titulo,direccion=excluded.direccion,afiche=excluded.afiche,foto=excluded.foto,piezas=excluded.piezas,seccion=excluded.seccion,datos=excluded.datos
    where (o.titulo,o.direccion,o.afiche,o.foto,o.piezas,o.seccion,o.datos) is distinct from (excluded.titulo,excluded.direccion,excluded.afiche,excluded.foto,excluded.piezas,excluded.seccion,excluded.datos);
  with c as (update voto.funcion f set sala=x.sala,inicio=x.inicio,duracion=x.duracion,cancelada=false,
      obra=case when exists(select 1 from voto.voto v where v.funcion=f.id) then f.obra else x.obra end,
      -- Lo que se anunció primero; si vuelve a como estaba, no hay nada que contar.
      antes=case when (x.sala,x.inicio) is distinct from (f.sala,f.inicio) then
        nullif(coalesce(f.antes,jsonb_build_object('sala',f.sala,'inicio',f.inicio)),jsonb_build_object('sala',x.sala,'inicio',x.inicio)) else f.antes end
    from s_fun x join s_antes a on a.id=x.id where f.id=x.id and a.libre
      -- Con gente adentro se acepta un atraso, no que la función pase a otro momento.
      and (not a.usada or abs(extract(epoch from x.inicio-a.inicio))<=3*3600)
      and (f.obra,f.sala,f.inicio,f.duracion,f.cancelada) is distinct from (x.obra,x.sala,x.inicio,x.duracion,false) returning f.programa)
    select count(*) into n_cambios from c where programa is null;
  with c as (update voto.funcion f set cancelada=true from s_antes a where f.id=a.id and a.libre and not a.cancelada and not exists(select 1 from s_fun x where x.id=a.id) returning f.programa)
    select count(*) into n_canceladas from c where programa is null;
  -- Una función que aparece cuando ya terminó no sirve: nadie pudo entrar con su QR.
  with c as (insert into voto.funcion(id,obra,sala,inicio,duracion) select id,obra,sala,inicio,duracion from s_fun x
    where not exists(select 1 from s_antes a where a.id=x.id) and p_ahora<x.inicio+make_interval(mins=>greatest(x.duracion-10,20)) returning id)
    select count(*) into n_nuevas from c join s_fun x using(id) where x.programa is null;
  update voto.funcion f set con=x.con from s_fun x where f.id=x.id and f.con is distinct from x.con and p_ahora<voto.abre(f.id) and (x.con is null or exists(select 1 from voto.funcion y where y.id=x.con));
  update voto.funcion f set programa=x.programa,orden=x.orden from s_fun x where f.id=x.id and (f.programa,f.orden) is distinct from (x.programa,x.orden) and p_ahora<voto.abre(f.id)
    and (x.programa is null or exists(select 1 from voto.funcion y where y.id=x.programa));
  delete from voto.obra o where o.festival=p_fest and not exists(select 1 from voto.funcion f where f.obra=o.id)
    and not exists(select 1 from voto.voto v where v.obra=o.id) and not exists(select 1 from voto.voto_anulado v where v.obra=o.id);
  -- Una sala que cambió de nombre sigue siendo de quien la cubría.
  create temp table s_sala on commit drop as select distinct a.sala vieja,x.sala nueva from s_antes a join s_fun x on x.id=a.id
    where a.libre and a.sala<>x.sala and not exists(select 1 from s_fun y where y.sala=a.sala) and not exists(select 1 from s_antes w where w.sala=x.sala);
  update voto.voluntario v set cubre=jsonb_set(v.cubre,'{salas}',(v.cubre->'salas')||(select jsonb_agg(distinct s.nueva) from s_sala s where jsonb_exists(v.cubre->'salas',s.vieja)))
    where v.festival=p_fest and exists(select 1 from s_sala s where jsonb_exists(v.cubre->'salas',s.vieja));
  -- Dos funciones que ahora son una: quien estaba sumado a la segunda queda en la primera. Lo ya decidido en la primera manda.
  update voto.voluntario v set cambios=(select coalesce(jsonb_object_agg(coalesce(f.con,k.key),k.value order by f.con nulls last),'{}')
      from jsonb_each(v.cambios) k left join voto.funcion f on f.id=k.key where f.con is null or k.value='true')
    where v.festival=p_fest and exists(select 1 from voto.funcion f where f.con is not null and jsonb_exists(v.cambios,f.id));
  perform voto.repartir(p_fest,p_ahora);
  -- Quien ya había entrado a una función también entra a la obra que se le sumó.
  update voto.escaneo e set recibido=e.recibido from voto.funcion f where f.con=e.funcion and voto.festival_de(f.id)=p_fest and not exists(select 1 from voto.escaneo z where z.pase=e.pase and z.funcion=f.id);
  update voto.festival set fuente=p_fuente,pendiente=null where id=p_fest;
  if n_cambios+n_canceladas+n_nuevas>0 then insert into voto.auditoria(hora,accion,detalle) values(p_ahora,'programa',
    jsonb_build_object('festival',p_fest,'archivo',p_fuente->>'archivo','nuevas',n_nuevas,'cambiadas',n_cambios,'canceladas',n_canceladas)); end if;
  return jsonb_build_object('ok',true,'nuevas',n_nuevas,'cambiadas',n_cambios,'canceladas',n_canceladas);
end $$;

-- Dos festivales con el mismo nombre se verían como uno solo.
create unique index if not exists festival_nombre on voto.festival(lower(nombre));
-- La base exige lo mismo que las reglas, también para un arreglo hecho a mano: nada une a dos festivales.
create unique index if not exists funcion_id_obra on voto.funcion(id,obra);
do $$ begin
  if not exists(select 1 from pg_constraint where conname='voto_funcion_obra' and conrelid='voto.voto'::regclass) then
    alter table voto.voto add constraint voto_funcion_obra foreign key(funcion,obra) references voto.funcion(id,obra);
  end if;
end $$;
create or replace function voto.mismo_festival() returns trigger language plpgsql as $$
declare v text; f text; begin
  if tg_table_name in('obra','voluntario') then
    if new.festival is distinct from old.festival then raise exception 'no cambia de festival'; end if; return new;
  end if;
  if tg_table_name='funcion' then
    if (select festival from voto.obra where id=new.obra) is distinct from (select festival from voto.obra where id=old.obra) then raise exception 'otro festival'; end if; return new;
  end if;
  select festival into v from voto.voluntario where id=new.voluntario;
  if tg_table_name='correccion' then
    if v is distinct from voto.festival_de(new.de) or v is distinct from voto.festival_de(new.a) then raise exception 'otro festival'; end if;
  elsif v is distinct from voto.festival_de(new.funcion) then raise exception 'otro festival'; end if;
  return new;
end $$;
create or replace trigger mismo before update of festival on voto.obra for each row execute function voto.mismo_festival();
create or replace trigger mismo before update of festival on voto.voluntario for each row execute function voto.mismo_festival();
create or replace trigger mismo before update of obra on voto.funcion for each row execute function voto.mismo_festival();
create or replace trigger mismo before insert or update on voto.asignacion for each row execute function voto.mismo_festival();
create or replace trigger mismo before insert or update of voluntario,funcion on voto.escaneo for each row execute function voto.mismo_festival();
create or replace trigger mismo before insert or update of voluntario,de,a on voto.correccion for each row execute function voto.mismo_festival();

update voto.festival set prueba=true where id='prueba';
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
