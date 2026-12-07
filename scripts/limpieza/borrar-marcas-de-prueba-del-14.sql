-- Segunda parte de la limpieza de datos de prueba de la base de producción
-- (la primera es borrar-datos-de-prueba.sql; se pueden correr en cualquier orden).
-- Autorizado por el dueño el 7/12/2026. Preparado contra la copia del
-- 7/12/2026 y ensayado en local con scripts/limpieza/ensayar-marcas-14.mjs.
--
-- Para pegar entero en el editor SQL de Supabase (corre como `postgres`).
--
-- QUÉ BORRA (166 filas, ni una más):
--   A. cobertura_eventos  164  Marcas del territorio 14 hechas entre el 5/12
--      20:52 y el 6/12 02:50 (hora de Argentina) por las rondas de prueba de
--      la vista del hermano: 13 lados marcados y desmarcados una y otra vez con
--      la cuenta del dueño. El territorio quedó, lado por lado, igual que
--      antes; lo único que cambió fue «Última marca».
--   B. errores_cliente      2  (ids 8 y 9: errores de una versión a medio
--      escribir vista en la simulación, 6/12 02:23)
--
-- QUÉ NO TOCA: las 94 marcas anteriores del territorio 14, las marcas de los
-- demás territorios, los errores 1 a 3.
--
-- CÓMO SE CUIDA:
--   * Una sola transacción. Si algo no es EXACTAMENTE lo previsto (una marca
--     de más o de menos en ese horario, una marca real que corrige a una de
--     prueba, una clave foránea o un disparador de borrado que no conozco)
--     aborta con «ABORTADO» y no borra nada.
--   * Saca una foto del avance antes y la compara después, dentro de la misma
--     transacción: cada lado del territorio 14 tiene que quedar con el mismo
--     estado y las cuentas de manzanas y territorios, iguales. De los demás
--     territorios no puede cambiar ni la fecha. Si algo cambia, aborta.
--   * No desactiva ningún disparador ni usa session_replication_role.
--   * Las filas se borran por id.
--   * Se puede correr dos veces: la segunda no borra nada y lo dice.
--   * Termina con un `select`: filas previstas y borradas por tabla.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

drop table if exists pg_temp._limpieza2_resumen;
create temp table _limpieza2_resumen (
  orden integer primary key,
  tabla text not null,
  previstas integer not null,
  borradas integer not null,
  nota text not null
);
drop table if exists pg_temp._limpieza2_antes;
create temp table _limpieza2_antes (lado_id uuid primary key, huella text not null);

-- Nadie escribe marcas ni errores entre la comprobación y el borrado (dura
-- milisegundos; leer sigue permitido). Si no consigue el candado en 5 s, corta.
lock table public.cobertura_eventos, public.errores_cliente in share row exclusive mode;

do $limpieza$
declare
  c_territorio constant uuid := '98912071-20bc-4459-b71b-fb76ae2c6a14';
  c_nombre constant text := '14';
  -- La cuenta con la que se hicieron las pruebas (la del dueño).
  c_autor constant uuid := 'bbba91a8-521d-48ae-b19a-e6026473e252';
  -- Del 5/12 20:00 al 6/12 03:00 en hora de Argentina (UTC-3).
  c_desde constant timestamptz := '2026-12-05 23:00:00+00';
  c_hasta constant timestamptz := '2026-12-06 06:00:00+00';
  c_eventos constant uuid[] := array[
    '9df80e09-97ea-4a4a-bdf7-a0d9747521b5',
    '0a8fcca0-a8a3-4bc7-bd92-c499de94e942',
    'dabc3e6b-0605-41f6-a8c2-ee6a409ad1f9',
    '2c2abe60-7f40-4019-b258-91673c436964',
    '683b873b-8381-4e46-9ad0-ba1b517e2c4e',
    'bda1ac34-9ff5-496b-af38-8cc13661ba1d',
    'dcaba734-b3cc-4501-be08-a7e67a0fb8b7',
    'f625b405-196c-4b6c-a04b-03b32409cb2a',
    '68b1e175-f100-46e1-b7f7-a4c41dc430fc',
    '6884b1af-4d7d-4ba6-934f-6e4ea80bdccb',
    'ae0985de-037b-42df-840c-cbe9a42c63bf',
    '39bc6644-aa4e-4564-8dcb-5b7d3211074c',
    'e2676793-72dc-49bc-8be0-4b8ada58d85c',
    'd067f5cf-2aa1-4ddd-9038-394c34162731',
    '1a6916f7-a5e4-4460-a3b6-11301271148e',
    'ede0a9bb-a84f-451f-8f21-f52773b2a382',
    '4756b9cc-add8-4347-8141-2b9a3ada6e49',
    'f9fa03c1-d40f-4570-a9fa-b048704d675f',
    '4f76c6e2-e5f2-40e5-a48e-340be363a6a6',
    'e08e47ee-ab6c-4f31-80fa-e5691a5ebef2',
    '502d3336-b792-4335-8a50-a11bd308f0bd',
    'a8825a5d-26df-4ef3-a29d-317f59a9f480',
    'e6724821-bdcf-4f69-b7d8-4a422dfa929b',
    'afd6db17-81ed-41eb-b97d-b7d49ac3d85e',
    '8678e9c1-af2f-480a-8d00-2cd12cd68e1c',
    '1bc990b1-aba4-4a2b-8344-dd1fe07ff52f',
    '227c8e8f-064d-4378-94fe-6a26d2e90f43',
    'c20970e8-dcd5-46e4-83f4-63bf5ac5c12e',
    '0cc38e68-4820-4708-ab5f-a2be2e403c82',
    'a951c7f3-72da-492f-b29b-6144f2154716',
    '381bb76b-119f-4480-baf7-7d5cb7db586b',
    'e429ecad-9b59-4548-8b8c-f3d29d21b403',
    'dbf62993-7e37-43b4-84bd-79d0b92d17f0',
    'bb065a0e-2ae2-4747-9f45-8c3fb1c7b195',
    '660346b9-79c7-4f34-807d-5da67f50d33c',
    'bcde8973-3c21-4368-99f3-d611522f1b92',
    'a2dbb77b-0e55-4ea1-838c-07a67b73441f',
    '1d0f2154-107b-4cee-b18c-5b2fb5bfe431',
    '2e3565cf-6791-483a-83ae-94d9cd94b432',
    '89acf485-1200-4202-b2db-dab9191624aa',
    'a412ef99-3032-4058-9c2a-d0e75f05f10c',
    'acdac43e-22f0-4bc8-bc7f-a9e9f80877c4',
    '4564f4c0-5dcc-4fd3-8f94-e6d9b794f45b',
    'e5e0f56f-bf0f-45b9-985f-c68f006d51a7',
    '8767571f-c4c2-4e93-8f62-b300abb436f9',
    '387038dd-6a57-49be-8d83-d989afc89d35',
    '9a13306d-18f6-4aba-a756-63b7f345a2ec',
    '5dbccdb8-fd3c-4c0d-812b-e09607e0a1e8',
    'cfb101e8-3ac0-4840-bb0a-2c010ac4b814',
    'e2fc09d4-9513-407c-a432-bfbfbc96a950',
    '590d31fa-b0b6-43f5-a0a1-09400dd1715e',
    'e74a28df-39be-4991-a335-7644dfa48a21',
    '13027c3f-829a-46df-8e3d-7e79c4e3cf3a',
    'ebb627de-c8c3-404b-866c-3c9fae4b4f44',
    '7cdb0cc6-ff82-4cc0-80cc-92f8eeb40b36',
    '715e4f9f-d33f-46d5-9fc6-a710bcfac981',
    '5cd4a589-3537-4bbd-8c86-40db261c974b',
    'fa5286dc-2b34-4996-b1f2-fef09e5b90cf',
    'ec70c07a-c109-4472-9319-fbf351e3766c',
    'e9f0cbde-34cb-498b-a790-c2574896c129',
    '2678b8c6-2b1b-4aba-ab90-c52532e2d46e',
    '2cbba648-ac32-4623-87eb-f5c830e087e4',
    'af567e97-a4d7-46cf-ba6a-e527c5d9bcdc',
    'ef5aa1cc-e47d-421f-a7e9-a1f3b8bf8885',
    'f4c9c0d3-59f4-4e7a-93d7-31693e8aed2c',
    '9ccf8184-2eaa-452f-8406-9681b68269e7',
    'cc03a51d-1b80-4526-96d7-91f2f0ec0a79',
    '2921ecf3-1a91-4455-9a12-a020d9e55f7b',
    'f207c8d2-9c94-4337-9d5c-d3aed449593c',
    '42bb73b7-6df9-4f8e-9adb-83dbb9d44c7c',
    '4ca916fe-4a1a-47ff-9448-b0f3c9a303b0',
    '1da10ce2-574a-46cc-8053-dd2b41f88169',
    '94ba0ce9-3e37-4a96-b694-ada38eea598a',
    'd01175f0-2d27-49c2-acc3-a92ec5bb9da1',
    'b1312ff4-b04b-4ff5-9bae-b86fac7adf0a',
    '4758e0c7-2b53-4dd4-8d2a-3974f295c308',
    '5307f431-08f6-4a09-90eb-734765135a07',
    '418b4447-5271-4dcf-ba62-62bc1a88da99',
    'e9c5b1ce-2a7f-4aef-a4ed-d777572a2705',
    '594acf27-7792-4062-b84b-430180cab5b9',
    '897e2e7a-d4d3-4ab8-ac2d-f9b3cbb9e9ce',
    'a2fc427d-457c-4282-98f0-89fbcfc52b48',
    'f2047f1e-3c10-4f05-b60e-77060e45bce0',
    '88015821-b337-4d2c-a656-98eb370bbb21',
    '711a28c8-6753-4ee2-b7ac-d2a1cb141d22',
    '7bcd769f-6669-48b1-9648-722dd34bcff6',
    '29e54e14-8551-4487-a43c-e63e93aa2d22',
    '2822cba0-f173-4dd0-88b4-9fe5c9f7dd1f',
    '4022fa8e-b6ae-48bd-96d5-4714ec7964be',
    'ea39c7d6-a0c9-447b-b303-72ae816d63de',
    'bb65d281-8a55-439e-a13d-155b401c4c34',
    'b7548549-103d-4296-8540-7947fca32654',
    'bce1ffbb-09b0-43f9-8d39-c992133587e5',
    'e82773a6-43bf-411a-bf84-4a52cbf01cf5',
    'c9ace0cc-e58c-45e0-a583-51855090f5e4',
    '2395b76d-f634-4d51-beca-902361042806',
    'e8a13aa3-bf49-4df5-bb41-5c6a92071ca2',
    '540498cc-6db7-441f-9be4-ad7863dd2df9',
    'e3603ac8-3d57-4a9f-8435-b1d6eb7258e6',
    '7eede0e7-a056-4ee6-9aa8-1663c020db82',
    '66307b47-52b1-4434-972d-a1830add72cf',
    '3d6c4d5e-c93c-4811-8cb8-0649cf22d0a9',
    '78c9c7ff-278a-4749-9fc9-99dcf86719ec',
    '118208c8-aca0-4b6d-8c09-a3c3992e717a',
    '7a4b7bee-10f4-476e-a0c3-fc5d49ecb5d0',
    '3df10ae2-836e-468b-863c-e3b129ea4604',
    '4352625f-19bf-4193-91f8-b2d17ee0f61a',
    'bc49a271-8edf-4834-b70e-a48e942b2ee9',
    '0bdbc205-6874-419e-ad29-a198d64d9ccb',
    'ca0fe1da-fc36-4fca-83ad-88c1ae84225b',
    '60681b23-0d60-4f41-9b19-9fd30fcda23e',
    '8034e987-feb9-4c74-832d-a41d4a8ba8c8',
    'ec2cd052-c7e4-4301-b6ad-c4b6228a595e',
    'aeebe65f-e444-4d0b-baab-b6c074c76545',
    '541d4497-965b-4d8b-96e9-be8678480438',
    '1682d396-8cd9-4fb1-bbd6-827e9b966f3c',
    '018ee48e-7c2a-4734-b154-6a176a651e50',
    'b2ee9ac5-4419-4163-894a-6056be1ea55e',
    '467ce0c1-7878-4f07-a227-575deb1e8554',
    '4782b608-a1e1-4b48-a7f3-2c5dc29afe34',
    '20a8f611-9eec-4863-9c89-357821fbde0d',
    'dfa62454-2cac-468f-aae2-3782309d8999',
    '66026d96-0ca4-4bbb-9ba8-859342b3d513',
    '7a4b8626-07dc-461b-82a0-e4180548a8c2',
    '2e93792f-1d3a-4f01-abdb-71629756c84e',
    'ec92ef5e-ff3b-4975-9208-3cc09fd283d1',
    'ed919ccb-b948-4b73-8f35-ef852ed85117',
    '8016882e-a335-465c-b927-5e5046b3f4f3',
    '69a56e93-0168-4f3e-b835-395440f59386',
    '818fed6c-e5bc-4fb2-8dd2-15b71a54e4f6',
    '6e8853b1-f28e-460b-ad7a-8741e03dda59',
    '99593716-d2fe-434f-8ab7-649ae49ae412',
    '7b0875aa-5bd3-43a1-9aa5-6d3537bd9ca8',
    'ad3efc1e-2b9c-445d-b6d8-22fd01b3b24d',
    'ab455f16-e3ef-4aba-abb0-307120143cd6',
    '7d2a2817-ded3-4ea0-a039-016da8a12bd1',
    'f926b249-d525-4055-a416-ab195b90d628',
    '586d6130-e014-4b7a-9bfa-cba9e6642888',
    'a76f0d56-5329-4c97-986b-080108008190',
    '0dfb55c8-35d9-4998-a1ba-5584533e7813',
    'df54e05f-9de6-402d-89c4-554f77e4431d',
    '7e79a3e2-06fc-45d0-8816-476ed5e23cb7',
    'c6aa4de1-810d-4ca8-bbe8-62b0160ed67d',
    'dedee70d-4abc-419f-8091-bb5099bd294f',
    '5a7cf4ad-e5ce-4784-8943-6d52dd5908ab',
    'aa4a5b46-6c68-45d0-a6be-09cdba5e3123',
    '8fa8bec2-2260-484c-9f89-e1a2f27ef578',
    '6eb36ba0-08c6-44ee-9f39-99d0dacfcb5d',
    'f6aeb150-b430-4427-a62e-17f2961d8efd',
    'e1d5d11e-024f-4907-99b3-1474362db92f',
    '765d8dc2-37ed-4121-8ccf-ce32638f0642',
    '414744dd-566a-4349-aaf2-25146e75d434',
    'b5efd17c-2a3c-42be-9d9e-cca2b822a97a',
    'ca10ddb4-4e30-4927-9407-ffb2a0248c62',
    '1e2760da-a9c9-4dbf-a5c1-59660693cae2',
    '3764a413-f1bf-4c7c-aa95-2ed2f2945ea9',
    'f290e756-40a1-4df0-881b-4e046d87323f',
    '7ec58051-71aa-4721-bd3e-154161dc1a29',
    'fbdcec7c-e388-4d61-a98f-8cf15b3d49c4',
    '34805feb-02e7-488e-a50b-5cffa36b87bf',
    '780599ba-315c-4021-befe-3d6f0f0d2117',
    'a48a53d9-de46-4b64-bc38-1547aba13231',
    'dc815362-8900-4c83-b8e1-449d56787bb4',
    '4418f0aa-5cc1-4f45-b7a1-8cf1b03ea7a1'
  ]::uuid[];
  c_errores constant bigint[] := array[8, 9]::bigint[];
  c_errores_desde constant timestamptz := '2026-12-06 05:00:00+00';
  c_errores_hasta constant timestamptz := '2026-12-06 06:00:00+00';

  c_tablas_que_se_borran constant text[] := array['cobertura_eventos', 'errores_cliente'];
  c_tablas_que_se_miran constant text[] := array[
    'cobertura_eventos', 'errores_cliente', 'manzana_lados', 'territorio_manzanas', 'territorios'
  ];
  -- Las claves foráneas que apuntan a lo que se borra, según las migraciones
  -- al 7/12/2026: «hija.columna>madre».
  c_claves_conocidas constant text[] := array[
    'cobertura_eventos.corrige_evento_id>cobertura_eventos'
  ];

  v_problemas text;
  v_n integer;
  v_borradas integer;
  v_total integer := 0;
  v_ids integer;
  v_firma integer;
  v_ambas integer;
  v_ultima timestamptz;
  v_otros_lados text;
  v_manzanas text;
  v_otras_manzanas text;
  v_territorios text;
  v_otros_territorios text;
  v_despues text;
begin
  ---------------------------------------------------------------------------
  -- 0. Que la base sea la que conozco
  ---------------------------------------------------------------------------

  if cardinality(c_eventos) <> 164 then
    raise exception 'ABORTADO, no se borró nada. La lista de marcas del guion tiene % ids y tenía que tener 164: el guion se pegó incompleto.', cardinality(c_eventos);
  end if;

  -- Quien corre tiene que ver todas las filas: si la seguridad por filas le
  -- escondiera algo, las cuentas de abajo no valdrían.
  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any (c_tablas_que_se_miran)
     and c.relrowsecurity
     and (c.relforcerowsecurity or c.relowner <> (select oid from pg_roles where rolname = current_user));
  if v_n > 0 and not coalesce((select rolsuper or rolbypassrls from pg_roles where rolname = current_user), false) then
    raise exception 'ABORTADO, no se borró nada. El rol % no ve todas las filas de % tablas (seguridad por filas). Correlo como postgres.', current_user, v_n;
  end if;

  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname = any (c_tablas_que_se_miran);
  if v_n <> cardinality(c_tablas_que_se_miran) then
    raise exception 'ABORTADO, no se borró nada. Faltan tablas: encontré % de las % que esperaba en public.', v_n, cardinality(c_tablas_que_se_miran);
  end if;

  -- Claves foráneas hacia lo que se borra que este guion no conoce.
  select string_agg(format('%I.%I(%I) -> %I', n.nspname, c.relname, a.attname, p.relname), ', ')
    into v_problemas
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_class p on p.oid = k.confrelid
    join pg_namespace pn on pn.oid = p.relnamespace
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
   where k.contype = 'f'
     and pn.nspname = 'public'
     and p.relname = any (c_tablas_que_se_borran)
     and not (n.nspname = 'public' and (c.relname || '.' || a.attname || '>' || p.relname) = any (c_claves_conocidas));
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay claves foráneas que este guion no contempla: %', v_problemas;
  end if;

  -- Disparadores de borrado y reglas: hoy no hay ninguno en estas dos tablas.
  select string_agg(format('%I.%I', c.relname, t.tgname), ', ')
    into v_problemas
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal
     and t.tgenabled <> 'D'
     and n.nspname = 'public'
     and c.relname = any (c_tablas_que_se_borran)
     and (t.tgtype & 8) <> 0;
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay disparadores de borrado que este guion no contempla: %', v_problemas;
  end if;

  select string_agg(format('%I.%I', tablename, rulename), ', ')
    into v_problemas
    from pg_rules
   where schemaname = 'public' and tablename = any (c_tablas_que_se_borran);
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay reglas que este guion no contempla: %', v_problemas;
  end if;

  ---------------------------------------------------------------------------
  -- A. Las marcas de prueba del territorio 14
  ---------------------------------------------------------------------------

  select count(*) filter (where por_id), count(*) filter (where firma), count(*) filter (where por_id and firma)
    into v_ids, v_firma, v_ambas
    from (
      select e.id = any (c_eventos) as por_id,
             (e.territory_id = c_territorio and e.informado_at >= c_desde and e.informado_at < c_hasta) as firma
        from public.cobertura_eventos e
    ) x;

  if v_ids = 0 and v_firma = 0 then
    insert into pg_temp._limpieza2_resumen values
      (1, 'cobertura_eventos', 164, 0, 'las marcas de prueba del territorio 14 ya estaban borradas: no se hizo nada');
    raise notice 'Las marcas de prueba del territorio 14 ya estaban borradas: no se hizo nada.';
  elsif v_ids = 164 and v_firma = 164 and v_ambas = 164 then
    if not exists (select 1 from public.territorios t where t.id = c_territorio and t.name = c_nombre) then
      raise exception 'ABORTADO, no se borró nada. El territorio de las marcas ya no se llama «%».', c_nombre;
    end if;

    -- Todas son marcas sueltas del teléfono, de la misma cuenta, sin salida,
    -- sin nota y sin corregir a otra.
    select count(*) into v_n
      from public.cobertura_eventos e
     where e.id = any (c_eventos)
       and not (e.origen = 'app_hermano'
                and e.informado_por is not distinct from c_autor
                and e.salida_id is null
                and e.nota is null
                and e.corrige_evento_id is null);
    if v_n > 0 then
      raise exception 'ABORTADO, no se borró nada. % de las 164 marcas no son como se previó (otro origen, otra cuenta, con salida, con nota o corrigiendo a otra).', v_n;
    end if;

    -- Ninguna marca que queda depende de una que se va.
    select count(*) into v_n
      from public.cobertura_eventos e
     where e.corrige_evento_id = any (c_eventos) and not (e.id = any (c_eventos));
    if v_n > 0 then
      raise exception 'ABORTADO, no se borró nada. % marcas que no son de prueba corrigen a una de prueba.', v_n;
    end if;

    -- Foto del avance antes de borrar. Del territorio 14, todo menos quién y
    -- cuándo (eso es justo lo que tiene que cambiar). De los demás, todo.
    insert into pg_temp._limpieza2_antes
      select c.lado_id, md5((to_jsonb(c) - 'informado_at' - 'informado_por')::text)
        from public.cobertura_lado_actual c
       where c.territory_id = c_territorio;
    select md5(coalesce(string_agg(md5(c::text), '' order by c.lado_id), '')) into v_otros_lados
      from public.cobertura_lado_actual c where c.territory_id is distinct from c_territorio;
    select md5(coalesce(string_agg(md5((to_jsonb(m) - 'ultima_marca')::text), '' order by m.manzana_id), '')) into v_manzanas
      from public.cobertura_manzana m;
    select md5(coalesce(string_agg(md5(m::text), '' order by m.manzana_id), '')) into v_otras_manzanas
      from public.cobertura_manzana m where m.territory_id is distinct from c_territorio;
    select md5(coalesce(string_agg(md5((to_jsonb(t) - 'ultima_marca')::text), '' order by t.territory_id), '')) into v_territorios
      from public.cobertura_territorio t;
    select md5(coalesce(string_agg(md5(t::text), '' order by t.territory_id), '')) into v_otros_territorios
      from public.cobertura_territorio t where t.territory_id is distinct from c_territorio;

    delete from public.cobertura_eventos e
     where e.id = any (c_eventos)
       and e.territory_id = c_territorio
       and e.informado_at >= c_desde and e.informado_at < c_hasta
       and e.origen = 'app_hermano';
    get diagnostics v_borradas = row_count;
    if v_borradas <> 164 then raise exception 'ABORTADO, no se borró nada. cobertura_eventos: se borraban % filas y se esperaban 164.', v_borradas; end if;

    -- El avance tiene que haber quedado igual.
    select count(*) into v_n
      from (select c.lado_id, md5((to_jsonb(c) - 'informado_at' - 'informado_por')::text) as huella
              from public.cobertura_lado_actual c
             where c.territory_id = c_territorio) d
      full join pg_temp._limpieza2_antes a using (lado_id)
     where a.huella is distinct from d.huella;
    if v_n > 0 then
      raise exception 'ABORTADO, no se borró nada. Al sacar las marcas de prueba, % lados del territorio 14 quedarían con otro estado.', v_n;
    end if;

    v_problemas := null;
    select md5(coalesce(string_agg(md5(c::text), '' order by c.lado_id), '')) into v_despues
      from public.cobertura_lado_actual c where c.territory_id is distinct from c_territorio;
    if v_despues is distinct from v_otros_lados then v_problemas := concat_ws(', ', v_problemas, 'los lados de otros territorios'); end if;
    select md5(coalesce(string_agg(md5((to_jsonb(m) - 'ultima_marca')::text), '' order by m.manzana_id), '')) into v_despues
      from public.cobertura_manzana m;
    if v_despues is distinct from v_manzanas then v_problemas := concat_ws(', ', v_problemas, 'las cuentas por manzana'); end if;
    select md5(coalesce(string_agg(md5(m::text), '' order by m.manzana_id), '')) into v_despues
      from public.cobertura_manzana m where m.territory_id is distinct from c_territorio;
    if v_despues is distinct from v_otras_manzanas then v_problemas := concat_ws(', ', v_problemas, 'las manzanas de otros territorios'); end if;
    select md5(coalesce(string_agg(md5((to_jsonb(t) - 'ultima_marca')::text), '' order by t.territory_id), '')) into v_despues
      from public.cobertura_territorio t;
    if v_despues is distinct from v_territorios then v_problemas := concat_ws(', ', v_problemas, 'las cuentas por territorio'); end if;
    select md5(coalesce(string_agg(md5(t::text), '' order by t.territory_id), '')) into v_despues
      from public.cobertura_territorio t where t.territory_id is distinct from c_territorio;
    if v_despues is distinct from v_otros_territorios then v_problemas := concat_ws(', ', v_problemas, 'los otros territorios'); end if;
    if v_problemas is not null then
      raise exception 'ABORTADO, no se borró nada. Al sacar las marcas de prueba cambiaría algo más que la fecha de la última marca: %.', v_problemas;
    end if;

    select max(e.informado_at) into v_ultima from public.cobertura_eventos e where e.territory_id = c_territorio;
    insert into pg_temp._limpieza2_resumen values
      (1, 'cobertura_eventos', 164, v_borradas,
       'marcas de prueba del territorio 14; su última marca vuelve a ser la del '
         || coalesce(to_char(v_ultima at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY'), '(ninguna)'));
  else
    raise exception 'ABORTADO, no se borró nada. Las marcas del territorio 14 no están como se previó: % con los ids de la lista, % en el horario de la prueba, % con las dos cosas (se esperaban 164, 164 y 164, o 0 si ya se había corrido).',
      v_ids, v_firma, v_ambas;
  end if;

  ---------------------------------------------------------------------------
  -- B. Los dos errores de cliente de la simulación del 6/12
  ---------------------------------------------------------------------------

  select count(*) filter (where por_id), count(*) filter (where firma), count(*) filter (where por_id and firma)
    into v_ids, v_firma, v_ambas
    from (
      select e.id = any (c_errores) as por_id,
             (e.ruta = '/predicacion'
               and (e.mensaje like 'Cannot read properties of undefined (reading ''sin_dato'')%'
                    or e.mensaje like 'tituloTerritorio is not defined%')
               and e.creado_at >= c_errores_desde and e.creado_at < c_errores_hasta) as firma
        from public.errores_cliente e
    ) x;

  if v_ids = 0 and v_firma = 0 then
    insert into pg_temp._limpieza2_resumen values
      (2, 'errores_cliente', 2, 0, 'los errores 8 y 9 ya estaban borrados: no se hizo nada');
    raise notice 'Los errores de cliente 8 y 9 ya estaban borrados: no se hizo nada.';
  elsif v_ids = 2 and v_firma = 2 and v_ambas = 2 then
    delete from public.errores_cliente e
     where e.id = any (c_errores)
       and e.ruta = '/predicacion'
       and e.creado_at >= c_errores_desde and e.creado_at < c_errores_hasta;
    get diagnostics v_n = row_count;
    if v_n <> 2 then raise exception 'ABORTADO, no se borró nada. errores_cliente: se borraban % filas y se esperaban 2.', v_n; end if;
    insert into pg_temp._limpieza2_resumen values
      (2, 'errores_cliente', 2, v_n, 'ids 8 y 9: errores de la simulación en /predicacion, 6/12');
  else
    raise exception 'ABORTADO, no se borró nada. errores_cliente no está como se previó: % filas con los ids 8 y 9, % con el mensaje y la hora de la prueba, % con las dos cosas (se esperaban 2, 2 y 2, o 0 si ya se había corrido).',
      v_ids, v_firma, v_ambas;
  end if;

  select coalesce(sum(borradas), 0) into v_total from pg_temp._limpieza2_resumen;
  insert into pg_temp._limpieza2_resumen values
    (99, 'TOTAL', 166, v_total,
     case when v_total = 166 then 'limpieza hecha'
          when v_total = 0 then 'no había nada para borrar: ya se había corrido'
          else 'limpieza parcial: una de las dos partes ya estaba hecha' end);
  raise notice 'Limpieza de marcas y errores de prueba: % filas borradas de 166 previstas.', v_total;
end
$limpieza$;

commit;

select tabla, previstas, borradas, nota
  from pg_temp._limpieza2_resumen
 order by orden;
