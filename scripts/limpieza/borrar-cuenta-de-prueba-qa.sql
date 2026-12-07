-- Tercera parte de la limpieza de datos de prueba de la base de producción:
-- la cuenta de prueba «QA» y su conductor. Va después de
-- borrar-datos-de-prueba.sql (que borra las salidas que nombraban al conductor).
-- Autorizado por el dueño el 7/12/2026. Preparado contra la segunda copia del
-- 7/12/2026 y ensayado en local con scripts/limpieza/ensayar-cuenta-qa.mjs.
--
-- Para pegar entero en el editor SQL de Supabase (corre como `postgres`).
--
-- QUÉ BORRA (3 filas, más las filas internas de acceso de esa cuenta):
--   auth.users    1  la cuenta qa-conductor-…@example.invalid (creada el 6/9
--                    para probar la vista del conductor; nivel conductor,
--                    acceso activo). Con ella se van sus filas internas de
--                    Supabase (identidad, sesiones): cuelgan de la cuenta.
--   profiles      1  su perfil (se va solo al borrar la cuenta).
--   conductores   1  «QA conductor DEV dff41e61-…», que figuraba activo.
--
-- QUÉ NO TOCA: ninguna otra cuenta, perfil ni conductor; ninguna salida,
-- marca ni movimiento de acceso.
--
-- CÓMO SE CUIDA:
--   * Una sola transacción. Si algo no es EXACTAMENTE lo previsto aborta con
--     «ABORTADO» y no borra nada.
--   * Antes de borrar recorre TODAS las claves foráneas que apuntan a cuentas,
--     perfiles y conductores y cuenta las filas que nombran a estos tres. Si
--     queda una sola (una salida, una marca, un movimiento…) aborta: acá no se
--     deja nada huérfano ni se vacía ningún dato por arrastre.
--   * Primero la cuenta (el perfil se va con ella) y después el conductor. Al
--     revés, el disparador que audita los cambios de perfil dejaría un
--     movimiento que traba el borrado.
--   * Cuenta las filas de todas las tablas antes y después: solo pueden
--     faltar el perfil y el conductor.
--   * No desactiva ningún disparador ni usa session_replication_role.
--   * Se puede correr dos veces: la segunda no borra nada y lo dice.
--   * Termina con un `select`: filas previstas y borradas por tabla.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

drop table if exists pg_temp._limpieza3_resumen;
create temp table _limpieza3_resumen (
  orden integer primary key,
  tabla text not null,
  previstas integer not null,
  borradas integer not null,
  nota text not null
);
drop table if exists pg_temp._limpieza3_cuentas;
create temp table _limpieza3_cuentas (tabla text primary key, antes bigint not null);

-- Nadie cambia perfiles ni conductores entre la comprobación y el borrado
-- (dura milisegundos; leer sigue permitido). Si no consigue el candado en 5 s, corta.
lock table public.profiles, public.conductores in share row exclusive mode;

do $limpieza$
declare
  c_usuario constant uuid := '5aeec4a5-8784-4ec4-84d7-df874df7c51c';
  c_conductor constant uuid := '907b45ca-193b-4de4-b90d-7895355911aa';
  c_correo constant text := 'qa-conductor-dff41e61-c1ac-49d9-88c5-340d40a3a357@example.invalid';
  c_username constant text := 'qa-conductor-dff41e61-c1ac-49d9-88c5-340d40a3a357';
  c_nombre constant text := 'QA conductor DEV dff41e61-c1ac-49d9-88c5-340d40a3a357';

  r record;
  v_n bigint;
  v_problemas text;
  v_hay_usuario boolean;
  v_hay_perfil boolean;
  v_hay_conductor boolean;
  v_internas bigint := 0;
  v_sin_contar integer := 0;
  v_usuarios_antes bigint;
  v_total integer := 0;
begin
  ---------------------------------------------------------------------------
  -- 0. Que la base sea la que conozco
  ---------------------------------------------------------------------------

  -- Quien corre tiene que ver todas las filas: si la seguridad por filas le
  -- escondiera algo, las cuentas de abajo no valdrían.
  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and c.relrowsecurity
     and (c.relforcerowsecurity or c.relowner <> (select oid from pg_roles where rolname = current_user));
  if v_n > 0 and not coalesce((select rolsuper or rolbypassrls from pg_roles where rolname = current_user), false) then
    raise exception 'ABORTADO, no se borró nada. El rol % no ve todas las filas de % tablas (seguridad por filas). Correlo como postgres.', current_user, v_n;
  end if;

  v_hay_usuario := exists (select 1 from auth.users u where u.id = c_usuario);
  v_hay_perfil := exists (select 1 from public.profiles p where p.id = c_usuario);
  v_hay_conductor := exists (select 1 from public.conductores d where d.id = c_conductor);

  if not v_hay_usuario and not v_hay_perfil and not v_hay_conductor then
    insert into pg_temp._limpieza3_resumen values
      (1, 'auth.users', 1, 0, 'la cuenta de prueba ya estaba borrada: no se hizo nada'),
      (2, 'profiles', 1, 0, 'su perfil ya estaba borrado: no se hizo nada'),
      (3, 'conductores', 1, 0, 'el conductor de prueba ya estaba borrado: no se hizo nada');
    raise notice 'La cuenta de prueba QA y su conductor ya estaban borrados: no se hizo nada.';
  elsif v_hay_usuario and v_hay_perfil and v_hay_conductor then
    -------------------------------------------------------------------------
    -- A. Que los tres sean los de prueba y no otros
    -------------------------------------------------------------------------
    v_problemas := null;
    if not exists (select 1 from auth.users u where u.id = c_usuario and u.email = c_correo) then
      v_problemas := concat_ws(', ', v_problemas, 'la cuenta tiene otro correo');
    end if;
    if not exists (
      select 1 from public.profiles p
       where p.id = c_usuario and p.username = c_username and p.full_name = c_nombre
         and p.auth_email = c_correo and p.role = 'conductor' and p.driver_id = c_conductor
    ) then
      v_problemas := concat_ws(', ', v_problemas, 'el perfil cambió (nombre, usuario, correo, rol o conductor)');
    end if;
    if not exists (
      select 1 from public.conductores d
       where d.id = c_conductor and d.full_name = c_nombre and d.notes like 'Fixture QA aislado dff41e61-%'
    ) then
      v_problemas := concat_ws(', ', v_problemas, 'el conductor cambió (nombre o notas)');
    end if;
    select count(*) into v_n from public.profiles p where p.driver_id = c_conductor and p.id <> c_usuario;
    if v_n > 0 then
      v_problemas := concat_ws(', ', v_problemas, format('%s perfiles más usan ese conductor', v_n));
    end if;
    if v_problemas is not null then
      raise exception 'ABORTADO, no se borró nada. La cuenta de prueba no está como se previó: %.', v_problemas;
    end if;

    -------------------------------------------------------------------------
    -- B. Disparadores de borrado que este guion no conoce (hoy no hay ninguno)
    -------------------------------------------------------------------------
    select string_agg(format('%I.%I.%I', n.nspname, c.relname, t.tgname), ', ')
      into v_problemas
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where not t.tgisinternal
       and t.tgenabled <> 'D'
       and (t.tgtype & 8) <> 0
       and ((n.nspname = 'auth' and c.relname = 'users')
         or (n.nspname = 'public' and c.relname in ('profiles', 'conductores')));
    if v_problemas is not null then
      raise exception 'ABORTADO, no se borró nada. Hay disparadores de borrado que este guion no contempla: %', v_problemas;
    end if;

    -------------------------------------------------------------------------
    -- C. Que nada más nombre a la cuenta, al perfil ni al conductor
    -------------------------------------------------------------------------
    v_problemas := null;
    for r in
      select n.nspname as esquema, c.relname as tabla, a.attname as columna,
             pn.nspname as esquema_madre, p.relname as madre,
             k.confdeltype as al_borrar, cardinality(k.conkey) as columnas
        from pg_constraint k
        join pg_class c on c.oid = k.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        join pg_class p on p.oid = k.confrelid
        join pg_namespace pn on pn.oid = p.relnamespace
        join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
       where k.contype = 'f'
         and ((pn.nspname = 'auth' and p.relname = 'users')
           or (pn.nspname = 'public' and p.relname in ('profiles', 'conductores')))
       order by 1, 2, 3
    loop
      if r.columnas <> 1 then
        v_problemas := concat_ws(', ', v_problemas, format('%I.%I: clave de %s columnas', r.esquema, r.tabla, r.columnas));
        continue;
      end if;
      begin
        execute format('select count(*) from %I.%I where %I = $1', r.esquema, r.tabla, r.columna)
          into v_n
          using (case when r.madre = 'conductores' then c_conductor else c_usuario end);
      exception when insufficient_privilege then
        -- Una tabla interna de Supabase que este rol no puede leer: si cuelga
        -- de la cuenta y se borra con ella, no hace falta contarla.
        if r.esquema = 'auth' and r.esquema_madre = 'auth' and r.al_borrar = 'c' then
          v_sin_contar := v_sin_contar + 1;
          continue;
        end if;
        raise;
      end;
      if v_n = 0 then
        continue;
      elsif r.esquema = 'auth' and r.esquema_madre = 'auth' and r.al_borrar = 'c' then
        -- Identidad y sesiones de la cuenta: se van con ella.
        v_internas := v_internas + v_n;
      elsif r.esquema = 'public' and r.tabla = 'profiles' and r.columna = 'id'
            and r.esquema_madre = 'auth' and r.al_borrar = 'c' and v_n = 1 then
        null;  -- su propio perfil: se va con la cuenta
      elsif r.esquema = 'public' and r.tabla = 'profiles' and r.columna = 'driver_id'
            and r.madre = 'conductores' and v_n = 1 then
        null;  -- su propio perfil apuntando a su conductor
      else
        v_problemas := concat_ws(', ', v_problemas, format('%I.%I(%I): %s filas', r.esquema, r.tabla, r.columna, v_n));
      end if;
    end loop;
    if v_problemas is not null then
      raise exception 'ABORTADO, no se borró nada. Todavía hay filas que nombran a la cuenta o al conductor de prueba: %', v_problemas;
    end if;

    -------------------------------------------------------------------------
    -- D. Cuántas filas tiene cada tabla antes
    -------------------------------------------------------------------------
    for r in
      select c.relname as tabla
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
    loop
      execute format('select count(*) from public.%I', r.tabla) into v_n;
      insert into pg_temp._limpieza3_cuentas values (r.tabla, v_n);
    end loop;
    select count(*) into v_usuarios_antes from auth.users;

    -------------------------------------------------------------------------
    -- E. Borrar: primero la cuenta (se lleva el perfil), después el conductor
    -------------------------------------------------------------------------
    delete from auth.users u where u.id = c_usuario and u.email = c_correo;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'ABORTADO, no se borró nada. auth.users: se borraban % filas y se esperaba 1.', v_n; end if;
    if exists (select 1 from public.profiles p where p.id = c_usuario) then
      raise exception 'ABORTADO, no se borró nada. El perfil no se fue al borrar la cuenta.';
    end if;

    delete from public.conductores d where d.id = c_conductor and d.full_name = c_nombre;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'ABORTADO, no se borró nada. conductores: se borraban % filas y se esperaba 1.', v_n; end if;

    -------------------------------------------------------------------------
    -- F. Que solo falten esas filas
    -------------------------------------------------------------------------
    v_problemas := null;
    for r in select q.tabla, q.antes from pg_temp._limpieza3_cuentas q order by q.tabla loop
      execute format('select count(*) from public.%I', r.tabla) into v_n;
      if v_n <> r.antes - (case when r.tabla in ('profiles', 'conductores') then 1 else 0 end) then
        v_problemas := concat_ws(', ', v_problemas, format('%s: %s → %s', r.tabla, r.antes, v_n));
      end if;
    end loop;
    select count(*) into v_n from auth.users;
    if v_n <> v_usuarios_antes - 1 then
      v_problemas := concat_ws(', ', v_problemas, format('auth.users: %s → %s', v_usuarios_antes, v_n));
    end if;
    if v_problemas is not null then
      raise exception 'ABORTADO, no se borró nada. Cambiaron filas que no tenían que cambiar: %', v_problemas;
    end if;

    insert into pg_temp._limpieza3_resumen values
      (1, 'auth.users', 1, 1,
       format('la cuenta de prueba (…@example.invalid) y %s filas internas de acceso que colgaban de ella%s',
              v_internas, case when v_sin_contar > 0 then format(' (%s tablas internas sin contar)', v_sin_contar) else '' end)),
      (2, 'profiles', 1, 1, 'su perfil, que se fue con la cuenta'),
      (3, 'conductores', 1, 1, '«QA conductor DEV…»');
  else
    raise exception 'ABORTADO, no se borró nada. La cuenta de prueba está a medias: cuenta %, perfil %, conductor % (se esperaban los tres o ninguno). Revisar a mano.',
      case when v_hay_usuario then 'sí' else 'no' end,
      case when v_hay_perfil then 'sí' else 'no' end,
      case when v_hay_conductor then 'sí' else 'no' end;
  end if;

  select coalesce(sum(borradas), 0) into v_total from pg_temp._limpieza3_resumen;
  insert into pg_temp._limpieza3_resumen values
    (99, 'TOTAL', 3, v_total,
     case when v_total = 3 then 'limpieza hecha' else 'no había nada para borrar: ya se había corrido' end);
  raise notice 'Cuenta de prueba QA: % filas borradas de 3 previstas.', v_total;
end
$limpieza$;

commit;

select tabla, previstas, borradas, nota
  from pg_temp._limpieza3_resumen
 order by orden;
