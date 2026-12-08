-- VUELTA ATRÁS de las dos migraciones de la versión 2 sobre el grupo:
--   20261206020000_grupo_territorio.sql
--   20261206030000_grupo_codigo_espera.sql
--
-- Deja las CUATRO funciones que esas migraciones reemplazaron EXACTAMENTE como
-- estaban en producción antes (definición y permisos tomados del catálogo de la
-- base real del 6/12/2026, respaldos/2026-12-06-completo/catalogo-y-auth.json,
-- contrastado con la API del 7/12), y saca las dos reglas nuevas que cambian
-- cómo se comporta la base (los dos disparadores y la política de lectura).
--
-- NO borra tablas, columnas, índices ni datos: `grupo_territorio.devuelto_por`,
-- `devuelto_at` y los índices nuevos quedan (inofensivos). Tampoco borra las
-- funciones nuevas (es_miembro_confirmado_de_grupo, conduce_salida_del_grupo,
-- puede_marcar_territorio_de_grupo, asignar_territorio_a_grupo,
-- devolver_territorio_de_grupo, territorios_de_grupo, territorios_libres_para_grupo,
-- mi_pedido_de_grupo y las dos de los disparadores): nada las llama una vez
-- repuestas las cuatro de arriba, y la versión 2 vuelve a funcionar si se
-- aplican otra vez las migraciones.
--
-- Para pegar entero en el editor SQL de Supabase. Se puede correr dos veces.
-- Ensayado con scripts/v2/ensayar-migraciones-grupo.mjs.

begin;

drop trigger if exists reserva_no_pisa_territorio_de_grupo on public.territorio_personal_reservas;
drop trigger if exists grupo_no_pisa_territorio_personal on public.grupo_territorio;
drop policy if exists "Cada grupo ve su territorio" on public.grupo_territorio;

-- informar_cobertura
CREATE OR REPLACE FUNCTION public.informar_cobertura(p_event_id uuid, p_lado_id uuid, p_estado text, p_origen text DEFAULT 'app_hermano'::text, p_salida_id uuid DEFAULT NULL::uuid, p_corrige_evento_id uuid DEFAULT NULL::uuid, p_nota text DEFAULT NULL::text, p_geometry_version integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l public.manzana_lados%rowtype; e public.cobertura_eventos%rowtype; v_territory uuid; v_detalle jsonb;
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
   if p_salida_id is not null or p_corrige_evento_id is not null or not public.territorio_es_mio(l.territory_id) then
     raise exception 'Solo podés informar tu territorio asignado' using errcode='42501';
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
end $function$;

revoke all on function public.informar_cobertura(uuid, uuid, text, text, uuid, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.informar_cobertura(uuid, uuid, text, text, uuid, uuid, text, integer) to authenticated, service_role;

-- unirme_a_grupo
CREATE OR REPLACE FUNCTION public.unirme_a_grupo(p_codigo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_group uuid;
  v_status text;
  v_actual uuid;
begin
  if auth.uid() is null then
    raise exception 'Tenés que entrar a tu cuenta' using errcode = '42501';
  end if;

  -- Serializa los cambios de grupo de la misma persona.
  select access_status into v_status from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception 'Tu perfil todavía no está listo' using errcode = '42501';
  end if;
  if v_status = 'inactive' then
    raise exception 'Tu cuenta está inactiva' using errcode = '42501';
  end if;

  select i.group_id into v_group
  from public.grupo_invitaciones i
  where i.activo and i.codigo = upper(btrim(coalesce(p_codigo, '')));
  if v_group is null then
    raise exception 'Ese código no es de ningún grupo. Fijate si lo copiaste bien.' using errcode = '22023';
  end if;

  select group_id into v_actual
  from public.grupo_miembros
  where profile_id = auth.uid() and hasta is null;
  if v_actual = v_group then
    return v_group;
  end if;

  update public.grupo_miembros
  set estado = 'retirado', hasta = current_date
  where profile_id = auth.uid() and hasta is null;

  insert into public.grupo_miembros (group_id, profile_id, rol_en_grupo, estado)
  values (v_group, auth.uid(), 'publicador', 'pendiente');

  if v_status = 'pending' then
    update public.profiles
    set access_status = 'active', role = 'viewer'
    where id = auth.uid();
    delete from public.user_module_access where user_id = auth.uid();
  end if;

  return v_group;
end;
$function$;

revoke all on function public.unirme_a_grupo(text) from public, anon, authenticated, service_role;
grant execute on function public.unirme_a_grupo(text) to authenticated, service_role;

-- confirmar_miembro
CREATE OR REPLACE FUNCTION public.confirmar_miembro(p_miembro_id uuid, p_accion text, p_rol text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET row_security TO 'off'
AS $function$
declare
  v_fila public.grupo_miembros%rowtype;
begin
  if p_accion is null or p_accion not in ('confirmar', 'rechazar', 'cambiar_rol') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;

  select * into v_fila from public.grupo_miembros
  where id = p_miembro_id for update;
  if not found then
    raise exception 'Ese hermano no está en la lista' using errcode = '22023';
  end if;
  if not public.es_responsable_de_grupo(v_fila.group_id, auth.uid()) then
    raise exception 'No tenés permiso para decidir este grupo' using errcode = '42501';
  end if;

  if p_accion = 'confirmar' then
    if v_fila.hasta is not null then
      raise exception 'Esa persona ya no está en el grupo' using errcode = '40001';
    end if;
    update public.grupo_miembros
    set estado = 'confirmado', confirmado_por = auth.uid(), confirmado_at = now()
    where id = v_fila.id;
  elsif p_accion = 'rechazar' then
    update public.grupo_miembros
    set estado = 'retirado', hasta = current_date,
        confirmado_por = auth.uid(), confirmado_at = now()
    where id = v_fila.id;
  else
    if not public.es_admin_territorios(auth.uid()) then
      raise exception 'Sólo un administrador puede cambiar cargos del grupo'
        using errcode = '42501';
    end if;
    if p_rol is null or p_rol not in ('publicador', 'auxiliar', 'siervo', 'superintendente') then
      raise exception 'Cargo inválido' using errcode = '22023';
    end if;
    update public.grupo_miembros set rol_en_grupo = p_rol where id = v_fila.id;
  end if;

  return v_fila.id;
end;
$function$;

revoke all on function public.confirmar_miembro(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.confirmar_miembro(uuid, text, text) to authenticated, service_role;

-- es_del_grupo_que_superviso
CREATE OR REPLACE FUNCTION public.es_del_grupo_que_superviso(p_profile_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.grupo_miembros miembro
    where miembro.profile_id = p_profile_id
      and miembro.hasta is null
      and miembro.estado = 'confirmado'
      and public.es_super_del_grupo(miembro.group_id)
  );
$function$;

revoke all on function public.es_del_grupo_que_superviso(uuid) from public, anon, authenticated, service_role;
grant execute on function public.es_del_grupo_que_superviso(uuid) to authenticated, service_role;

commit;
