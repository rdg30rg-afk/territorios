-- EL TERRITORIO DEL GRUPO
--
-- Pedido del dueño (6-dic-2026): «que cada superintendente o un ayudante del
-- grupo pueda asignar qué territorio se está trabajando. Funcionaría como el
-- territorio personal, nada más que sería del grupo y le saldría a todos los del
-- grupo; los del grupo no podrían marcar siempre que sean publicadores. Si es un
-- conductor o ayudante, podría llegar a marcar.»
--
-- SE PUEDE APLICAR YA: es compatible con la versión 1 publicada. Mientras ningún
-- grupo tenga un territorio (la versión 1 no sabe asignarlo), nada de lo que la
-- versión 1 usa cambia de comportamiento.
--
-- DECISIONES
--
-- 1. Dónde se guarda. En la tabla que YA existe para eso y nadie usaba:
--    `grupo_territorio` (20260902220000, «qué territorio le toca a cada grupo, y
--    desde cuándo»): group_id, territory_id, vigente_desde, vigente_hasta, nota,
--    created_by. No se inventa un modelo paralelo. Se le agrega sólo quién lo
--    devolvió y cuándo (`devuelto_por`, `devuelto_at`).
--    No se usan las reservas personales (son de UNA persona, con pedido y
--    aprobación) ni las salidas (son de un día; el grupo conserva el territorio
--    hasta devolverlo y puede tener más de uno).
--
-- 2. Quién asigna y devuelve: el superintendente, siervo o auxiliar confirmado
--    de ESE grupo, y el administrador de territorios (`es_responsable_de_grupo`,
--    la misma regla que ya decide miembros, punto y salidas del grupo). Sin
--    pedido ni aprobación: se asigna y queda.
--
-- 3. Quién lo ve: todo miembro CONFIRMADO del grupo (el pendiente no), sus
--    responsables, y quien conduce una salida de ese grupo.
--
-- 4. Quién marca: los responsables del grupo, el administrador de territorios y
--    el conductor de una salida de ese grupo (desde un día antes de la salida
--    hasta siete días después). El publicador común NO: lo ve, pero la base le
--    rechaza la marca. Se marca igual que el territorio personal (origen
--    'app_hermano', sin salida): el teléfono no necesita un envío nuevo. En
--    `origen_detalle` queda de qué grupo era y en calidad de qué marcó.
--
-- 5. Un territorio no puede estar a la vez como personal de alguien y de un
--    grupo, ni en dos grupos. Lo garantiza la base por los dos lados (índice
--    único + disparadores), no sólo las funciones.
--
-- ANTES DE APLICAR EN PRODUCCIÓN: ningún código escribe hoy en
-- `grupo_territorio`, así que debería estar vacía de filas vigentes. Si las
-- hubiera (una importación vieja) y chocaran con la regla 5, la migración se
-- detiene sola con un mensaje y no cambia nada.
--
-- NO DEPENDE DEL RETIRO DE TERRITORIOS (20260921010000, escrita y sin aplicar
-- en producción): no nombra `territorios.retired_at` como columna ni llama a sus
-- funciones. Donde esa migración esté aplicada, un territorio retirado no se
-- ofrece ni se asigna (y su `retiro_territorio_bloqueos` ya mira esta tabla);
-- donde no, no hay territorios retirados y todo funciona igual. Tampoco depende
-- de 20260906020000 (salidas por RPC), que nunca se aplica.
--
-- Aditiva e idempotente (aplicable dos veces). No toca datos.
begin;

-- ---------------------------------------------------------------------
-- 0. No seguir si los datos de hoy ya rompen la regla 5
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from public.grupo_territorio a
    where a.vigente_hasta is null and a.territory_id is not null
    group by a.territory_id
    having count(*) > 1
  ) then
    raise exception 'Hay territorios vigentes en más de un grupo en grupo_territorio: revisalos antes de aplicar'
      using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.grupo_territorio a
    join public.territorio_personal_reservas r
      on r.territory_id = a.territory_id and r.status = 'activa'
    where a.vigente_hasta is null
  ) then
    raise exception 'Hay territorios que hoy figuran en un grupo y como personal de alguien: revisalos antes de aplicar'
      using errcode = '23514';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 1. La tabla: quién devolvió, y un solo grupo por territorio
-- ---------------------------------------------------------------------
alter table public.grupo_territorio
  add column if not exists devuelto_por uuid references public.profiles (id) on delete set null;
alter table public.grupo_territorio
  add column if not exists devuelto_at timestamptz;

create unique index if not exists grupo_territorio_un_grupo_por_territorio_idx
  on public.grupo_territorio (territory_id)
  where vigente_hasta is null and territory_id is not null;

create index if not exists grupo_territorio_grupo_vigente_idx
  on public.grupo_territorio (group_id)
  where vigente_hasta is null;

-- ---------------------------------------------------------------------
-- 2. Helpers de permiso (siempre sobre la cuenta que consulta)
-- ---------------------------------------------------------------------
create or replace function public.es_miembro_confirmado_de_grupo(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select exists (
    select 1
    from public.profiles perfil
    join public.grupo_miembros miembro on miembro.profile_id = perfil.id
    where perfil.id = auth.uid()
      and perfil.access_status = 'active'
      and miembro.group_id = p_group_id
      and miembro.estado = 'confirmado'
      and miembro.hasta is null
  );
$$;

-- Conduce una salida de ese grupo: desde un día antes hasta siete días después.
create or replace function public.conduce_salida_del_grupo(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select exists (
    select 1
    from public.profiles perfil
    join public.salidas salida on salida.driver_id = perfil.driver_id
    where perfil.id = auth.uid()
      and perfil.access_status = 'active'
      and perfil.driver_id is not null
      and salida.group_id = p_group_id
      and salida.scheduled_for >= now() - interval '7 days'
      and salida.scheduled_for < now() + interval '1 day'
  );
$$;

create or replace function public.puede_marcar_territorio_de_grupo(p_territory_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select exists (
    select 1
    from public.grupo_territorio asignacion
    where asignacion.territory_id = p_territory_id
      and asignacion.vigente_hasta is null
      and (
        public.es_responsable_de_grupo(asignacion.group_id, auth.uid())
        or public.conduce_salida_del_grupo(asignacion.group_id)
      )
  );
$$;

-- ---------------------------------------------------------------------
-- 3. La regla 5, en la base
-- ---------------------------------------------------------------------
-- Lado personal: no se pide ni se aprueba un territorio que tiene un grupo.
create or replace function public.reserva_no_pisa_territorio_de_grupo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  v_grupo text;
begin
  if new.status not in ('solicitada', 'activa') then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status = new.status
     and old.territory_id = new.territory_id then
    return new;
  end if;
  -- Sin filas vigentes de grupo no hay nada que cuidar ni que bloquear.
  if not exists (
    select 1 from public.grupo_territorio a
    where a.territory_id = new.territory_id and a.vigente_hasta is null
  ) then
    return new;
  end if;
  select coalesce(nullif(btrim(g.group_name), ''), 'Grupo ' || g.group_number) into v_grupo
  from public.grupo_territorio a
  join public.grupos_servicio g on g.id = a.group_id
  where a.territory_id = new.territory_id and a.vigente_hasta is null
  limit 1;
  raise exception 'Este territorio lo está trabajando el grupo «%». Primero el grupo lo tiene que devolver.',
    coalesce(v_grupo, '?')
    using errcode = '23505';
end;
$$;

drop trigger if exists reserva_no_pisa_territorio_de_grupo on public.territorio_personal_reservas;
create trigger reserva_no_pisa_territorio_de_grupo
before insert or update of status, territory_id
on public.territorio_personal_reservas
for each row execute function public.reserva_no_pisa_territorio_de_grupo();

-- Lado grupo: no se le da a un grupo un territorio que alguien tiene como personal.
create or replace function public.grupo_no_pisa_territorio_personal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
begin
  if new.vigente_hasta is not null or new.territory_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.vigente_hasta is null
     and old.territory_id is not distinct from new.territory_id then
    return new;
  end if;
  -- Mismo candado que usan las reservas: no se cruzan las dos decisiones.
  perform 1 from public.territorios where id = new.territory_id for update;
  if exists (
    select 1 from public.territorio_personal_reservas r
    where r.territory_id = new.territory_id and r.status = 'activa'
  ) then
    raise exception 'Ese territorio lo tiene un hermano como territorio personal. Primero lo tiene que devolver.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists grupo_no_pisa_territorio_personal on public.grupo_territorio;
create trigger grupo_no_pisa_territorio_personal
before insert or update of vigente_hasta, territory_id
on public.grupo_territorio
for each row execute function public.grupo_no_pisa_territorio_personal();

-- ---------------------------------------------------------------------
-- 4. Asignar y devolver
-- ---------------------------------------------------------------------
create or replace function public.asignar_territorio_a_grupo(
  p_group_id uuid,
  p_territory_id uuid,
  p_nota text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  v_id uuid;
  v_retirado text;
  v_otro text;
begin
  if not public.es_usuario_activo() then
    raise exception 'Tu cuenta no tiene acceso activo' using errcode = '42501';
  end if;
  if p_group_id is null or not exists (select 1 from public.grupos_servicio where id = p_group_id) then
    raise exception 'El grupo no existe' using errcode = '22023';
  end if;
  if not public.es_responsable_de_grupo(p_group_id, auth.uid()) then
    raise exception 'El territorio del grupo lo asigna el superintendente o un ayudante del grupo'
      using errcode = '42501';
  end if;
  if length(coalesce(p_nota, '')) > 2000 then
    raise exception 'La nota es demasiado larga' using errcode = '22023';
  end if;

  -- Mismo orden de candados que las reservas personales.
  -- `to_jsonb` evita nombrar `retired_at` como columna: existe sólo donde se
  -- aplicó 20260921010000 (retiro de territorios), y en producción no está.
  select to_jsonb(t) ->> 'retired_at' into v_retirado
  from public.territorios t where t.id = p_territory_id for update;
  if not found then
    raise exception 'El territorio no existe' using errcode = '22023';
  end if;
  if v_retirado is not null then
    raise exception 'El territorio está retirado' using errcode = '55000';
  end if;

  -- Pedirlo dos veces es lo mismo que pedirlo una.
  select id into v_id
  from public.grupo_territorio
  where group_id = p_group_id and territory_id = p_territory_id and vigente_hasta is null;
  if v_id is not null then
    return v_id;
  end if;

  select coalesce(nullif(btrim(g.group_name), ''), 'Grupo ' || g.group_number) into v_otro
  from public.grupo_territorio a
  join public.grupos_servicio g on g.id = a.group_id
  where a.territory_id = p_territory_id and a.vigente_hasta is null
  limit 1;
  if found then
    raise exception 'Ese territorio ya lo tiene el grupo «%». Primero lo tienen que devolver.', v_otro
      using errcode = '23505';
  end if;
  if exists (
    select 1 from public.territorio_personal_reservas r
    where r.territory_id = p_territory_id and r.status = 'activa'
  ) then
    raise exception 'Ese territorio lo tiene un hermano como territorio personal. Primero lo tiene que devolver.'
      using errcode = '23505';
  end if;

  insert into public.grupo_territorio (group_id, territory_id, vigente_desde, nota, origen, created_by)
  values (p_group_id, p_territory_id, current_date, nullif(btrim(p_nota), ''), 'app', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.devolver_territorio_de_grupo(
  p_asignacion_id uuid,
  p_nota text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  a public.grupo_territorio%rowtype;
begin
  if not public.es_usuario_activo() then
    raise exception 'Tu cuenta no tiene acceso activo' using errcode = '42501';
  end if;
  if length(coalesce(p_nota, '')) > 2000 then
    raise exception 'La nota es demasiado larga' using errcode = '22023';
  end if;
  select * into a from public.grupo_territorio where id = p_asignacion_id for update;
  if not found then
    raise exception 'Ese territorio no figura en el grupo' using errcode = '22023';
  end if;
  if not public.es_responsable_de_grupo(a.group_id, auth.uid()) then
    raise exception 'El territorio del grupo lo devuelve el superintendente o un ayudante del grupo'
      using errcode = '42501';
  end if;
  -- Devolverlo dos veces es lo mismo que devolverlo una.
  if a.vigente_hasta is not null then
    return a.id;
  end if;
  update public.grupo_territorio
  set vigente_hasta = current_date,
      devuelto_por = auth.uid(),
      devuelto_at = now(),
      nota = coalesce(nullif(btrim(p_nota), ''), nota)
  where id = a.id;
  return a.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Leer
-- ---------------------------------------------------------------------
-- Sin grupo pedido: los territorios de MI grupo (y de los grupos cuya salida
-- conduzco). Con grupo pedido: los de ese grupo, si me corresponde verlo (así
-- lo consulta el administrador, que no es miembro).
create or replace function public.territorios_de_grupo(p_group_id uuid default null)
returns table (
  asignacion_id uuid,
  group_id uuid,
  group_number integer,
  group_name text,
  territory_id uuid,
  territory_name text,
  desde date,
  nota text,
  asignado_por text,
  puedo_marcar boolean,
  puedo_gestionar boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select
    a.id,
    a.group_id,
    g.group_number,
    g.group_name,
    a.territory_id,
    t.name,
    a.vigente_desde,
    a.nota,
    nullif(btrim(p.full_name), ''),
    (public.es_responsable_de_grupo(a.group_id, auth.uid())
      or public.conduce_salida_del_grupo(a.group_id)),
    public.es_responsable_de_grupo(a.group_id, auth.uid())
  from public.grupo_territorio a
  join public.grupos_servicio g on g.id = a.group_id
  join public.territorios t on t.id = a.territory_id
  left join public.profiles p on p.id = a.created_by
  where a.vigente_hasta is null
    and public.es_usuario_activo()
    and (p_group_id is null or a.group_id = p_group_id)
    and (
      public.es_miembro_confirmado_de_grupo(a.group_id)
      or public.conduce_salida_del_grupo(a.group_id)
      or (p_group_id is not null and public.es_responsable_de_grupo(a.group_id, auth.uid()))
    )
  order by
    g.group_number,
    case when t.name ~ '^\d+$' then t.name::integer end nulls last,
    t.name;
$$;

-- Lo que el responsable puede darle al grupo: ni retirado, ni personal de
-- alguien, ni de otro grupo.
create or replace function public.territorios_libres_para_grupo(p_group_id uuid)
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select t.id, t.name
  from public.territorios t
  where public.es_responsable_de_grupo(p_group_id, auth.uid())
    and (to_jsonb(t) ->> 'retired_at') is null
    and not exists (
      select 1 from public.territorio_personal_reservas r
      where r.territory_id = t.id and r.status = 'activa'
    )
    and not exists (
      select 1 from public.grupo_territorio a
      where a.territory_id = t.id and a.vigente_hasta is null
    )
  order by
    case when t.name ~ '^\d+$' then t.name::integer end nulls last,
    t.name;
$$;

-- Lectura directa de la tabla (historial incluido) para quien le corresponde.
-- Se suma a la de administradores: las políticas permisivas se combinan con OR.
drop policy if exists "Cada grupo ve su territorio" on public.grupo_territorio;
create policy "Cada grupo ve su territorio" on public.grupo_territorio
  for select to authenticated
  using (
    public.es_miembro_confirmado_de_grupo(group_id)
    or public.es_responsable_de_grupo(group_id, auth.uid())
    or (vigente_hasta is null and public.conduce_salida_del_grupo(group_id))
  );
grant select on public.grupo_territorio to authenticated;

-- ---------------------------------------------------------------------
-- 6. Marcar
-- ---------------------------------------------------------------------
-- Es `informar_cobertura` de 20261113040000, igual, salvo la rama
-- 'app_hermano': además del dueño de la reserva personal, la puede usar quien
-- `puede_marcar_territorio_de_grupo`. Sin territorios de grupo, se comporta
-- exactamente como antes (mismo error y mismo mensaje).
create or replace function public.informar_cobertura(
 p_event_id uuid,p_lado_id uuid,p_estado text,p_origen text default 'app_hermano',
 p_salida_id uuid default null,p_corrige_evento_id uuid default null,p_nota text default null,
 p_geometry_version integer default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare l public.manzana_lados%rowtype; e public.cobertura_eventos%rowtype; v_territory uuid; v_detalle jsonb; v_grupo uuid;
begin
 if not public.es_usuario_activo() then raise exception 'Tu cuenta no tiene acceso activo' using errcode='42501'; end if;
 if p_event_id is null or p_lado_id is null or p_estado is null or p_estado not in ('recorrido','no_accesible','revisitar','sin_dato') then
   raise exception 'Marca inválida' using errcode='22023';
 end if;
 if p_origen is null or p_origen not in ('app_hermano','cierre_salida','correccion','admin') then raise exception 'Origen inválido' using errcode='22023'; end if;
 if length(coalesce(p_nota,''))>2000 then raise exception 'La nota es demasiado larga' using errcode='22023'; end if;
 -- El mismo ID es la misma intención, incluso tras perder la respuesta HTTP.
 perform pg_advisory_xact_lock(hashtextextended(p_event_id::text,20260905));
 select * into e from public.cobertura_eventos where id=p_event_id;
 if found then
   if e.informado_por=auth.uid() and e.lado_id=p_lado_id and e.estado=p_estado and e.origen=p_origen
     and e.salida_id is not distinct from p_salida_id and e.corrige_evento_id is not distinct from p_corrige_evento_id
     and e.nota is not distinct from nullif(btrim(p_nota),'')
     and exists(select 1 from public.manzana_lados where id=e.lado_id and geometry_version=p_geometry_version) then return e.id; end if;
   raise exception 'Ese identificador ya corresponde a otra marca' using errcode='23505';
 end if;
 select territory_id into v_territory from public.manzana_lados where id=p_lado_id;
 if not found then raise exception 'La cuadra no existe' using errcode='22023'; end if;
 -- Mismo orden que las decisiones de reserva y la publicación del editor.
 perform 1 from public.territorios where id=v_territory for share;
 perform pg_advisory_xact_lock(hashtextextended(p_lado_id::text,20260907));
 select * into l from public.manzana_lados where id=p_lado_id for share;
 if not found or p_geometry_version is null or l.geometry_version<>p_geometry_version
   or (p_origen<>'correccion' and (l.vigente_hasta is not null
     or not exists(select 1 from public.territorio_manzanas m where m.id=l.manzana_id and m.territory_id=l.territory_id and m.vigente_hasta is null and m.geometry_version=l.geometry_version))) then
   raise exception 'El dibujo cambió. La marca sigue pendiente y necesita revisión; no se trasladó a otra cuadra' using errcode='40001';
 end if;
 if p_origen='app_hermano' then
   if p_salida_id is not null or p_corrige_evento_id is not null then
     raise exception 'Solo podés informar tu territorio asignado' using errcode='42501';
   end if;
   if not public.territorio_es_mio(l.territory_id) then
     -- El territorio del grupo: responsables del grupo y conductor de su salida.
     select a.group_id into v_grupo from public.grupo_territorio a
     where a.territory_id=l.territory_id and a.vigente_hasta is null;
     if v_grupo is null then
       raise exception 'Solo podés informar tu territorio asignado' using errcode='42501';
     end if;
     if not public.puede_marcar_territorio_de_grupo(l.territory_id) then
       if public.es_miembro_confirmado_de_grupo(v_grupo) then
         raise exception 'El territorio del grupo lo marcan el superintendente, sus ayudantes o el conductor de la salida' using errcode='42501';
       end if;
       raise exception 'Solo podés informar tu territorio asignado' using errcode='42501';
     end if;
     v_detalle:=jsonb_build_object('territorio_de_grupo',v_grupo,
       'marcado_como',case when public.es_responsable_de_grupo(v_grupo,auth.uid()) then 'responsable' else 'conductor' end);
   end if;
 elsif p_origen='cierre_salida' then
   if p_corrige_evento_id is not null or not public.puede_informar_salida(p_salida_id,l.territory_id) then
     raise exception 'Esta salida no está asignada a tu cuenta y territorio' using errcode='42501';
   end if;
 elsif p_origen='admin' then
   -- Un administrador de territorios (o superadmin) activo marca cualquier
   -- territorio, sin ser el dueño de la reserva ni el conductor de la salida.
   if not public.es_admin_territorios(auth.uid()) then
     raise exception 'Solo un administrador de territorios puede marcar cualquier territorio' using errcode='42501';
   end if;
   if p_corrige_evento_id is not null and not exists(select 1 from public.cobertura_eventos where id=p_corrige_evento_id and lado_id=l.id) then
     raise exception 'Elegí el evento de esta cuadra que estás corrigiendo' using errcode='22023';
   end if;
   if p_salida_id is not null and not exists(select 1 from public.salidas where id=p_salida_id and territory_id=l.territory_id) then
     raise exception 'Esa salida no es de este territorio' using errcode='22023';
   end if;
   v_detalle:=jsonb_build_object('marcado_por_rol',(select system_role from public.profiles where id=auth.uid()));
 else
   if not public.is_admin(auth.uid()) then raise exception 'Solo un admin puede corregir' using errcode='42501'; end if;
   if p_corrige_evento_id is null or not exists(select 1 from public.cobertura_eventos where id=p_corrige_evento_id and lado_id=l.id) then
     raise exception 'Elegí el evento de esta cuadra que estás corrigiendo' using errcode='22023';
   end if;
   if length(btrim(coalesce(p_nota,'')))<2 then raise exception 'Explicá el motivo de la corrección' using errcode='22023'; end if;
 end if;
 insert into public.cobertura_eventos(id,lado_id,manzana_id,territory_id,estado,origen,informado_por,salida_id,corrige_evento_id,nota,origen_detalle,informado_at)
 values(p_event_id,l.id,l.manzana_id,l.territory_id,p_estado,p_origen,auth.uid(),p_salida_id,p_corrige_evento_id,nullif(btrim(p_nota),''),v_detalle,
   greatest(clock_timestamp(),(select max(informado_at)+interval '1 microsecond' from public.cobertura_eventos where lado_id=l.id)));
 return p_event_id;
end $$;

-- ---------------------------------------------------------------------
-- 7. Permisos de ejecución
-- ---------------------------------------------------------------------
revoke all on function public.es_miembro_confirmado_de_grupo(uuid) from public, anon;
revoke all on function public.conduce_salida_del_grupo(uuid) from public, anon;
revoke all on function public.puede_marcar_territorio_de_grupo(uuid) from public, anon;
revoke all on function public.asignar_territorio_a_grupo(uuid, uuid, text) from public, anon;
revoke all on function public.devolver_territorio_de_grupo(uuid, text) from public, anon;
revoke all on function public.territorios_de_grupo(uuid) from public, anon;
revoke all on function public.territorios_libres_para_grupo(uuid) from public, anon;
revoke all on function public.reserva_no_pisa_territorio_de_grupo() from public, anon, authenticated;
revoke all on function public.grupo_no_pisa_territorio_personal() from public, anon, authenticated;
revoke all on function public.informar_cobertura(uuid,uuid,text,text,uuid,uuid,text,integer) from public, anon;
grant execute on function public.es_miembro_confirmado_de_grupo(uuid) to authenticated;
grant execute on function public.conduce_salida_del_grupo(uuid) to authenticated;
grant execute on function public.puede_marcar_territorio_de_grupo(uuid) to authenticated;
grant execute on function public.asignar_territorio_a_grupo(uuid, uuid, text) to authenticated;
grant execute on function public.devolver_territorio_de_grupo(uuid, text) to authenticated;
grant execute on function public.territorios_de_grupo(uuid) to authenticated;
grant execute on function public.territorios_libres_para_grupo(uuid) to authenticated;
grant execute on function public.informar_cobertura(uuid,uuid,text,text,uuid,uuid,text,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
