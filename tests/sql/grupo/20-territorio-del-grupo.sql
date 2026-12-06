\set ON_ERROR_STOP on
-- El territorio del grupo: quién asigna, quién ve, quién marca, choques y devolver.
--
-- Cuentas: 01 superadmin · 02 publicador A · 03 pendiente en A · 04 superintendente A
-- 05 publicador B · 06 admin de territorios · 07 superintendente B · 09 auxiliar A
-- 0a conductor (sin grupo). Los territorios 1 y 3 tienen una cuadra cada uno.

-- La salida del grupo A la conduce la cuenta 0a; la del grupo B, otro conductor.
insert into public.salidas (id, title, group_id, driver_id, origen, scheduled_for) values
  ('60000000-0000-0000-0000-0000000000a1', 'Salida del grupo A', '10000000-0000-0000-0000-000000000001',
    '70000000-0000-0000-0000-000000000001', 'app', now()),
  ('60000000-0000-0000-0000-0000000000b1', 'Salida del grupo B', '10000000-0000-0000-0000-000000000002',
    '70000000-0000-0000-0000-000000000002', 'app', now());

-- El territorio 1 es personal de la cuenta 02 (como en la versión 1).
set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-000000000001');
select public.asignar_territorio('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
reset role;

\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql
\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql

set role authenticated;

-- 0. Compatible con la versión 1: sin territorios de grupo todo sigue igual.
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.informar_cobertura('61000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001',
  'recorrido', p_geometry_version => 1);
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');

-- 1. Asignar: ni el publicador, ni el responsable de otro grupo, ni sin sesión.
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')$$,
  '42501', 'El territorio del grupo lo asigna%');
select public.actuar_como('00000000-0000-0000-0000-000000000007');
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')$$,
  '42501', 'El territorio del grupo lo asigna%');
select public.actuar_como('');
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')$$,
  '42501', 'Tu cuenta no tiene acceso activo');
reset role;
set role anon;
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')$$,
  '42501');
select public.assert_raises($$select * from public.territorios_de_grupo()$$, '42501');
reset role;

-- Un territorio retirado no se asigna ni se ofrece. Sólo donde existe el retiro
-- (20260921010000): en producción no está aplicado y la columna no existe.
select exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'territorios' and column_name = 'retired_at'
) as hay_retiro \gset
\if :hay_retiro
  update public.territorios set retired_at = now() where id = '20000000-0000-0000-0000-000000000004';
  set role authenticated;
  select public.actuar_como('00000000-0000-0000-0000-000000000004');
  select public.assert_raises(
    $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004')$$,
    '55000', 'El territorio está retirado');
  select public.assert_true(
    (select array_agg(name order by name) from public.territorios_libres_para_grupo('10000000-0000-0000-0000-000000000001'))
      = array['2', '3'],
    'Un territorio retirado se ofrece como libre');
  reset role;
  update public.territorios set retired_at = null where id = '20000000-0000-0000-0000-000000000004';
  select 'con retiro' as variante;
\else
  select 'como producción: sin retiro' as variante;
\endif
set role authenticated;

-- 2. El superintendente del grupo A le asigna el territorio 3. Dos veces es una.
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_true(
  (select array_agg(name order by name) from public.territorios_libres_para_grupo('10000000-0000-0000-0000-000000000001'))
    = array['2', '3', '4'],
  'Los territorios libres para el grupo no eran 2, 3 y 4');
select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000003', ' Esta semana ') as asignacion \gset
select public.assert_true(
  public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')
    = :'asignacion'::uuid,
  'Asignar dos veces no devolvió la misma asignación');
reset role;
select public.assert_true(
  (select count(*) = 1 and bool_and(created_by = '00000000-0000-0000-0000-000000000004'
      and vigente_desde = current_date and vigente_hasta is null and nota = 'Esta semana' and origen = 'app')
   from public.grupo_territorio),
  'La asignación no quedó guardada con quién, desde cuándo y la nota');
set role authenticated;

-- 3. Choques: ni personal y de grupo a la vez, ni en dos grupos.
--    a) lo personal de 02 (territorio 1) no se le da al grupo;
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001')$$,
  '23505', 'Ese territorio lo tiene un hermano como territorio personal%');
--    b) el territorio del grupo A no se le da al grupo B;
select public.actuar_como('00000000-0000-0000-0000-000000000007');
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003')$$,
  '23505', 'Ese territorio ya lo tiene el grupo «Grupo A»%');
--    c) el territorio del grupo no se pide ni se asigna como personal;
select public.actuar_como('00000000-0000-0000-0000-000000000005');
select public.assert_raises(
  $$select public.solicitar_territorio('20000000-0000-0000-0000-000000000003')$$,
  '23505', 'Este territorio lo está trabajando el grupo «Grupo A»%');
select public.actuar_como('00000000-0000-0000-0000-000000000001');
select public.assert_raises(
  $$select public.asignar_territorio('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005')$$,
  '23505', 'Este territorio lo está trabajando el grupo%');
--    d) y tampoco escribiendo la tabla a mano (el administrador puede).
select public.assert_raises(
  $$insert into public.grupo_territorio (group_id, territory_id) values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001')$$,
  '23505', 'Ese territorio lo tiene un hermano como territorio personal%');
select public.assert_raises(
  $$insert into public.grupo_territorio (group_id, territory_id) values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003')$$,
  '23505');
select public.assert_true(
  (select array_agg(name order by name) from public.territorios_libres_para_grupo('10000000-0000-0000-0000-000000000002'))
    = array['2', '4'],
  'Los territorios libres ya no eran sólo 2 y 4');

-- 4. Quién lo ve.
select public.actuar_como('00000000-0000-0000-0000-000000000002'); -- publicador confirmado de A
select public.assert_true(
  (select count(*) = 1 and bool_and(territory_name = '3' and group_number = 1 and asignado_por = 'Superintendente A'
      and not puedo_marcar and not puedo_gestionar)
   from public.territorios_de_grupo()),
  'El publicador del grupo no ve el territorio del grupo (o figura como que puede marcar)');
select public.assert_true((select count(*) = 1 from public.grupo_territorio), 'El publicador no lee la fila de su grupo');
select public.assert_true(not public.puede_marcar_territorio_de_grupo('20000000-0000-0000-0000-000000000003'),
  'El publicador figura como que puede marcar');
select public.actuar_como('00000000-0000-0000-0000-000000000003'); -- pendiente en A
select public.assert_true((select count(*) = 0 from public.territorios_de_grupo()), 'El pendiente ve el territorio del grupo');
select public.assert_true((select count(*) = 0 from public.grupo_territorio), 'El pendiente lee la tabla');
select public.actuar_como('00000000-0000-0000-0000-000000000005'); -- otro grupo
select public.assert_true((select count(*) = 0 from public.territorios_de_grupo()), 'Otro grupo ve el territorio');
select public.assert_true(
  (select count(*) = 0 from public.territorios_de_grupo('10000000-0000-0000-0000-000000000001')),
  'Otro grupo ve el territorio pidiéndolo por grupo');
select public.assert_true((select count(*) = 0 from public.grupo_territorio), 'Otro grupo lee la tabla');
select public.actuar_como('00000000-0000-0000-0000-000000000004'); -- superintendente A
select public.assert_true(
  (select count(*) = 1 and bool_and(puedo_marcar and puedo_gestionar) from public.territorios_de_grupo()),
  'El superintendente no figura como que puede marcar y gestionar');
select public.actuar_como('00000000-0000-0000-0000-000000000009'); -- auxiliar A
select public.assert_true(
  (select count(*) = 1 and bool_and(puedo_marcar and puedo_gestionar) from public.territorios_de_grupo()),
  'El ayudante no figura como que puede marcar y gestionar');
select public.actuar_como('00000000-0000-0000-0000-00000000000a'); -- conductor de la salida de A
select public.assert_true(
  (select count(*) = 1 and bool_and(puedo_marcar and not puedo_gestionar) from public.territorios_de_grupo()),
  'El conductor de la salida no ve el territorio o figura como responsable');
select public.actuar_como('00000000-0000-0000-0000-000000000006'); -- admin de territorios
select public.assert_true((select count(*) = 0 from public.territorios_de_grupo()), 'El admin sin grupo debía ver su lista vacía');
select public.assert_true(
  (select count(*) = 1 and bool_and(puedo_marcar and puedo_gestionar)
   from public.territorios_de_grupo('10000000-0000-0000-0000-000000000001')),
  'El admin no ve el territorio del grupo pidiéndolo por grupo');
select public.actuar_como('');
select public.assert_true((select count(*) = 0 from public.territorios_de_grupo()), 'Sin sesión se ve el territorio');

-- 5. Quién marca.
select public.actuar_como('00000000-0000-0000-0000-000000000002'); -- publicador de A: NO
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'El territorio del grupo lo marcan el superintendente%');
select public.actuar_como('00000000-0000-0000-0000-000000000003'); -- pendiente de A: NO
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');
select public.actuar_como('00000000-0000-0000-0000-000000000005'); -- publicador de otro grupo: NO
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');
select public.actuar_como('00000000-0000-0000-0000-000000000007'); -- superintendente de otro grupo: NO
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');
select public.actuar_como(''); -- sin sesión: NO
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Tu cuenta no tiene acceso activo');

select public.actuar_como('00000000-0000-0000-0000-000000000004'); -- superintendente: SÍ
select public.informar_cobertura('61000000-0000-0000-0000-000000000011', '31000000-0000-0000-0000-000000000003',
  'recorrido', p_geometry_version => 1);
select public.assert_true(
  public.informar_cobertura('61000000-0000-0000-0000-000000000011', '31000000-0000-0000-0000-000000000003',
    'recorrido', p_geometry_version => 1) = '61000000-0000-0000-0000-000000000011',
  'El reintento del superintendente no devolvió la misma marca');
select public.actuar_como('00000000-0000-0000-0000-000000000009'); -- ayudante: SÍ
select public.informar_cobertura('61000000-0000-0000-0000-000000000012', '31000000-0000-0000-0000-000000000003',
  'revisitar', p_geometry_version => 1);
select public.actuar_como('00000000-0000-0000-0000-00000000000a'); -- conductor de la salida del grupo: SÍ
select public.informar_cobertura('61000000-0000-0000-0000-000000000013', '31000000-0000-0000-0000-000000000003',
  'recorrido', p_geometry_version => 1);
select public.actuar_como('00000000-0000-0000-0000-000000000006'); -- admin de territorios: SÍ
select public.informar_cobertura('61000000-0000-0000-0000-000000000014', '31000000-0000-0000-0000-000000000003',
  'recorrido', p_geometry_version => 1);
select public.informar_cobertura('61000000-0000-0000-0000-000000000015', '31000000-0000-0000-0000-000000000003',
  'recorrido', 'admin', p_geometry_version => 1);
reset role;
select public.assert_true(
  (select origen = 'app_hermano' and informado_por = '00000000-0000-0000-0000-000000000004'
      and origen_detalle ->> 'territorio_de_grupo' = '10000000-0000-0000-0000-000000000001'
      and origen_detalle ->> 'marcado_como' = 'responsable'
   from public.cobertura_eventos where id = '61000000-0000-0000-0000-000000000011')
  and (select origen_detalle ->> 'marcado_como' = 'conductor' and informado_por = '00000000-0000-0000-0000-00000000000a'
       from public.cobertura_eventos where id = '61000000-0000-0000-0000-000000000013')
  and (select origen_detalle is null from public.cobertura_eventos where id = '61000000-0000-0000-0000-000000000001'),
  'No quedó registrado de qué grupo era la marca y en calidad de qué se hizo');

-- El conductor sólo mientras conduce una salida de ESE grupo, y cerca de la fecha.
update public.salidas set scheduled_for = now() - interval '10 days' where id = '60000000-0000-0000-0000-0000000000a1';
set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-00000000000a');
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000016', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');
select public.assert_true((select count(*) = 0 from public.territorios_de_grupo()), 'El conductor de una salida vieja sigue viendo el territorio');
reset role;
update public.salidas set scheduled_for = now() + interval '3 days' where id = '60000000-0000-0000-0000-0000000000a1';
set role authenticated;
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000016', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501');
reset role;
update public.salidas set scheduled_for = now(), group_id = '10000000-0000-0000-0000-000000000002'
where id = '60000000-0000-0000-0000-0000000000a1';
set role authenticated;
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000016', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501');

-- El dueño de un territorio personal sigue marcando lo suyo.
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.informar_cobertura('61000000-0000-0000-0000-000000000017', '31000000-0000-0000-0000-000000000001',
  'revisitar', p_geometry_version => 1);

-- 6. El grupo puede tener más de un territorio.
select public.actuar_como('00000000-0000-0000-0000-000000000009');
select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002');
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.assert_true(
  (select array_agg(territory_name order by territory_name) from public.territorios_de_grupo()) = array['2', '3'],
  'El grupo no quedó con los territorios 2 y 3');

-- 7. Devolver: sólo los responsables del grupo (o el administrador).
select public.assert_raises(
  format($$select public.devolver_territorio_de_grupo(%L)$$, :'asignacion'),
  '42501', 'El territorio del grupo lo devuelve%');
select public.actuar_como('00000000-0000-0000-0000-000000000007');
select public.assert_raises(
  format($$select public.devolver_territorio_de_grupo(%L)$$, :'asignacion'),
  '42501', 'El territorio del grupo lo devuelve%');
select public.actuar_como('');
select public.assert_raises(
  format($$select public.devolver_territorio_de_grupo(%L)$$, :'asignacion'),
  '42501', 'Tu cuenta no tiene acceso activo');
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_raises(
  $$select public.devolver_territorio_de_grupo('99999999-0000-0000-0000-000000000000')$$,
  '22023', 'Ese territorio no figura en el grupo');
select public.assert_true(
  public.devolver_territorio_de_grupo(:'asignacion', 'Terminado') = :'asignacion'::uuid
  and public.devolver_territorio_de_grupo(:'asignacion') = :'asignacion'::uuid,
  'Devolver (y repetir) no devolvió la asignación');
reset role;
select public.assert_true(
  (select vigente_hasta = current_date and devuelto_por = '00000000-0000-0000-0000-000000000004'
      and devuelto_at is not null and nota = 'Terminado'
   from public.grupo_territorio where id = :'asignacion'),
  'No quedó registrado quién devolvió y cuándo');
set role authenticated;

-- Devuelto: ya nadie del grupo lo marca, se ve el historial, y vuelve a estar libre.
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000018', '31000000-0000-0000-0000-000000000003', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Solo podés informar tu territorio asignado');
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.assert_true(
  (select array_agg(territory_name) from public.territorios_de_grupo()) = array['2'],
  'El territorio devuelto sigue figurando en el grupo');
select public.assert_true((select count(*) = 2 from public.grupo_territorio), 'El miembro no ve el historial de su grupo');
select public.actuar_como('00000000-0000-0000-0000-000000000001');
select public.asignar_territorio('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005');
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_raises(
  $$select public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003')$$,
  '23505', 'Ese territorio lo tiene un hermano como territorio personal%');
-- Y devolver lo personal lo libera para un grupo (el mismo día, fila nueva).
select public.actuar_como('00000000-0000-0000-0000-000000000005');
select public.gestionar_reserva(
  (select id from public.territorio_personal_reservas
   where territory_id = '20000000-0000-0000-0000-000000000003' and status = 'activa'), 'devolver');
select public.actuar_como('00000000-0000-0000-0000-000000000006'); -- el admin también asigna
select public.assert_true(
  public.asignar_territorio_a_grupo('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003')
    <> :'asignacion'::uuid,
  'Volver a asignar un territorio devuelto debía crear una asignación nueva');
reset role;

select public.assert_true(
  (select count(*) from public.cobertura_eventos) = 7,
  'Cantidad de eventos de cobertura inesperada'
);

select 'PASS: el territorio del grupo' as resultado;
