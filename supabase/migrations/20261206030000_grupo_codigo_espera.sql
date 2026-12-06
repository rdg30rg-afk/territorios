-- APLICAR JUNTO CON LA PUBLICACIÓN DE LA VERSIÓN 2
-- (cambia lo que ve la versión 1: NO aplicarla antes).
--
-- EL CÓDIGO DE GRUPO ESPERA LA APROBACIÓN DEL SUPERINTENDENTE
--
-- Pedido del dueño (6-dic-2026): «que diga que tiene que esperar… mejor espere
-- la aprobación [del superintendente] y chau». Falla G9 de la auditoría del
-- 13-nov-2026: el código de grupo activaba la cuenta en el acto y rechazarla no
-- la desactivaba, o sea que cualquiera con las seis letras entraba.
--
-- Qué cambia:
--   * `unirme_a_grupo`: una cuenta nueva (acceso «pending») que pega el código
--     queda anotada como pendiente en el grupo y SIGUE sin acceso. Ya no se
--     activa sola.
--   * `confirmar_miembro('confirmar')`: cuando el superintendente, siervo o
--     auxiliar del grupo (o un administrador) aprueba, además de confirmar al
--     miembro ACTIVA la cuenta si estaba esperando (acceso de hermano, sin
--     módulos del panel: lo mismo que antes hacía el código). Una cuenta dada de
--     baja («inactive») no se reactiva por acá.
--   * `confirmar_miembro('rechazar')`: retira el pedido; la cuenta que estaba
--     esperando queda sin acceso. Puede pegar otro código.
--   * `mi_pedido_de_grupo()`: lo único que puede leer una cuenta sin acceso, para
--     mostrarle «esperá la aprobación del superintendente del grupo N» o «no
--     aprobaron tu pedido».
--   * G10, que con este flujo ya no se puede dejar: el responsable veía los
--     pedidos de ingreso como «Sin nombre» porque sólo podía leer perfiles de
--     miembros confirmados. Ahora también lee los de quienes esperan en su grupo.
--
-- Cuentas YA activadas (por el código viejo o por un administrador): NO SE TOCAN.
-- Siguen activas aunque su ingreso al grupo siga pendiente, y rechazarlas las
-- saca del grupo pero no les quita el acceso (eso lo hace un administrador desde
-- Usuarios, como hasta hoy). La migración no modifica ninguna fila.
--
-- Sólo reemplaza funciones; aplicable dos veces.
begin;

create or replace function public.unirme_a_grupo(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  -- La cuenta que estaba esperando SIGUE esperando: la activa quien aprueba
  -- (confirmar_miembro), no el código.
  return v_group;
end;
$$;

create or replace function public.confirmar_miembro(
  p_miembro_id uuid,
  p_accion text,
  p_rol text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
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
    -- Aprobar es lo que da el acceso a la cuenta que estaba esperando. La que
    -- ya estaba activa no cambia, y la dada de baja no se reactiva por acá.
    update public.profiles
    set access_status = 'active', role = 'viewer'
    where id = v_fila.profile_id and access_status = 'pending';
    if found then
      delete from public.user_module_access where user_id = v_fila.profile_id;
    end if;
  elsif p_accion = 'rechazar' then
    -- La cuenta que esperaba queda como estaba: sin acceso.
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
$$;

-- Para la pantalla de quien todavía no tiene acceso: en qué quedó su pedido.
--   esperando  -> pegó el código y el superintendente todavía no decidió
--   rechazado  -> no lo aprobaron (la cuenta sigue sin acceso)
--   aprobado   -> ya es del grupo
--   sin_pedido -> nunca pegó un código, o se fue por su cuenta
create or replace function public.mi_pedido_de_grupo()
returns table (
  estado text,
  group_number integer,
  group_name text,
  pedido_at timestamptz,
  resuelto_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select
    case
      when m.estado = 'pendiente' then 'esperando'
      when m.estado = 'confirmado' then 'aprobado'
      when perfil.access_status = 'pending' and m.confirmado_por is not null then 'rechazado'
      else 'sin_pedido'
    end,
    g.group_number,
    g.group_name,
    m.created_at,
    case when m.estado = 'pendiente' then null else m.confirmado_at end
  from public.grupo_miembros m
  join public.profiles perfil on perfil.id = m.profile_id
  join public.grupos_servicio g on g.id = m.group_id
  where m.profile_id = auth.uid()
    and perfil.access_status <> 'inactive'
  order by (m.hasta is null) desc, m.created_at desc
  limit 1;
$$;

-- G10: el responsable ve el nombre de quien espera en su grupo, no sólo el de
-- los confirmados. (Misma función que usan las políticas de perfiles y reservas.)
create or replace function public.es_del_grupo_que_superviso(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.grupo_miembros miembro
    where miembro.profile_id = p_profile_id
      and miembro.hasta is null
      and miembro.estado in ('pendiente', 'confirmado')
      and public.es_super_del_grupo(miembro.group_id)
  );
$$;

revoke all on function public.unirme_a_grupo(text) from public, anon;
revoke all on function public.confirmar_miembro(uuid, text, text) from public, anon;
revoke all on function public.mi_pedido_de_grupo() from public, anon;
revoke all on function public.es_del_grupo_que_superviso(uuid) from public, anon;
grant execute on function public.unirme_a_grupo(text) to authenticated;
grant execute on function public.confirmar_miembro(uuid, text, text) to authenticated;
grant execute on function public.mi_pedido_de_grupo() to authenticated;
grant execute on function public.es_del_grupo_que_superviso(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
