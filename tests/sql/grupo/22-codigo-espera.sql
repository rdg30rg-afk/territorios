\set ON_ERROR_STOP on
-- El código de grupo espera la aprobación: esperar, aprobar, rechazar.
--
-- Cuentas: 02 publicador A (activa) · 04 superintendente A · 07 superintendente B
-- 08 cuenta nueva sin acceso · 0b, 0c, 0d cuentas nuevas sin acceso (de esta prueba).

insert into public.profiles (id, full_name, role, access_status, driver_id) values
  ('00000000-0000-0000-0000-00000000000b', 'Activada por el código viejo', 'viewer', 'pending', null),
  ('00000000-0000-0000-0000-00000000000c', 'Rechazada', 'viewer', 'pending', null),
  ('00000000-0000-0000-0000-00000000000d', 'Dada de baja', 'viewer', 'inactive', null);

-- 1. Hoy (G9): el código activa la cuenta en el acto y rechazarla no la desactiva.
set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-00000000000b');
select public.unirme_a_grupo('AAAAAA');
select public.assert_true(public.es_usuario_activo(), 'Se esperaba reproducir G9: el código viejo activa la cuenta');
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_true(
  not public.es_del_grupo_que_superviso('00000000-0000-0000-0000-00000000000b'),
  'Se esperaba reproducir G10: el responsable no puede leer el perfil de quien espera');
select public.confirmar_miembro(
  (select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-00000000000b' and hasta is null),
  'rechazar');
reset role;
select public.assert_true(
  (select access_status = 'active' from public.profiles where id = '00000000-0000-0000-0000-00000000000b'),
  'Se esperaba reproducir G9: rechazar no desactiva');

\ir ../../../supabase/migrations/20261206020000_grupo_codigo_espera.sql
\ir ../../../supabase/migrations/20261206020000_grupo_codigo_espera.sql

-- 2. Las cuentas ya activadas no se tocan.
select public.assert_true(
  (select access_status = 'active' from public.profiles where id = '00000000-0000-0000-0000-00000000000b')
  and (select count(*) = 10 from public.profiles where access_status = 'active'),
  'La migración cambió el acceso de cuentas que ya existían');

-- Un módulo viejo del panel no sobrevive a la aprobación.
insert into public.user_module_access (user_id, module_key) values ('00000000-0000-0000-0000-000000000008', 'mapas');

set role authenticated;

-- 3. Esperar: la cuenta nueva pega el código y SIGUE sin acceso.
select public.actuar_como('00000000-0000-0000-0000-000000000008');
select public.assert_true((select count(*) = 0 from public.mi_pedido_de_grupo()), 'Sin código no debía haber pedido');
select public.assert_true(
  public.unirme_a_grupo(' aaaaaa') = '10000000-0000-0000-0000-000000000001',
  'unirme_a_grupo no devolvió el grupo A');
select public.assert_true(not public.es_usuario_activo(), 'El código activó la cuenta sin esperar la aprobación');
select public.assert_true(
  (select estado = 'esperando' and group_number = 1 and group_name = 'Grupo A' and resuelto_at is null
   from public.mi_pedido_de_grupo()),
  'La cuenta que espera no puede saber que está esperando');
-- Pegar el mismo código otra vez no cambia nada.
select public.unirme_a_grupo('AAAAAA');
select public.assert_raises(
  $$select public.solicitar_territorio('20000000-0000-0000-0000-000000000002')$$,
  '42501', 'Tu cuenta no tiene acceso activo');
select public.assert_raises(
  $$select public.informar_cobertura('61000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 'recorrido', p_geometry_version => 1)$$,
  '42501', 'Tu cuenta no tiene acceso activo');
reset role;
select public.assert_true(
  (select access_status = 'pending' from public.profiles where id = '00000000-0000-0000-0000-000000000008')
  and (select count(*) = 1 and bool_and(estado = 'pendiente' and rol_en_grupo = 'publicador')
       from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-000000000008'),
  'El pedido no quedó como pendiente, una sola vez, con la cuenta sin acceso');
-- (Quien no es responsable del grupo ni siquiera puede leer la fila del pedido.)
select id as miembro8 from public.grupo_miembros
where profile_id = '00000000-0000-0000-0000-000000000008' and hasta is null \gset
set role authenticated;

-- 4. Aprobar: sólo el responsable de ESE grupo (o un administrador).
select public.actuar_como('00000000-0000-0000-0000-000000000002'); -- publicador del grupo
select public.assert_raises(
  format($$select public.confirmar_miembro(%L, 'confirmar')$$, :'miembro8'),
  '42501', 'No tenés permiso para decidir este grupo');
select public.actuar_como('00000000-0000-0000-0000-000000000007'); -- superintendente de otro grupo
select public.assert_raises(
  format($$select public.confirmar_miembro(%L, 'confirmar')$$, :'miembro8'),
  '42501', 'No tenés permiso para decidir este grupo');
select public.assert_true(
  not public.es_del_grupo_que_superviso('00000000-0000-0000-0000-000000000008'),
  'Otro grupo puede leer el perfil de quien espera');
select public.actuar_como(''); -- sin sesión
select public.assert_raises(
  format($$select public.confirmar_miembro(%L, 'confirmar')$$, :'miembro8'),
  '42501');
select public.assert_raises($$select public.unirme_a_grupo('AAAAAA')$$, '42501', 'Tenés que entrar a tu cuenta');

select public.actuar_como('00000000-0000-0000-0000-000000000004'); -- superintendente del grupo
select public.assert_true(
  public.es_del_grupo_que_superviso('00000000-0000-0000-0000-000000000008'),
  'El responsable no puede leer el nombre de quien espera en su grupo (G10)');
select public.confirmar_miembro(
  (select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-000000000008' and hasta is null),
  'confirmar');
reset role;
select public.assert_true(
  (select access_status = 'active' and role = 'viewer' from public.profiles where id = '00000000-0000-0000-0000-000000000008')
  and (select estado = 'confirmado' and confirmado_por = '00000000-0000-0000-0000-000000000004'
       from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-000000000008' and hasta is null)
  and not exists (select 1 from public.user_module_access where user_id = '00000000-0000-0000-0000-000000000008')
  and exists (select 1 from public.acceso_movimientos
              where profile_id = '00000000-0000-0000-0000-000000000008'
                and actor_id = '00000000-0000-0000-0000-000000000004'
                and access_status_anterior = 'pending' and access_status_nuevo = 'active'),
  'Aprobar no activó la cuenta (o no quedó registrado quién la activó)');
set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-000000000008');
select public.assert_true(public.es_usuario_activo(), 'La cuenta aprobada no tiene acceso');
select public.assert_true(
  (select estado = 'aprobado' and resuelto_at is not null from public.mi_pedido_de_grupo()),
  'La cuenta aprobada no figura como aprobada');

-- 5. Rechazar: la cuenta que esperaba queda sin acceso y lo puede saber.
select public.actuar_como('00000000-0000-0000-0000-00000000000c');
select public.unirme_a_grupo('AAAAAA');
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.confirmar_miembro(
  (select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-00000000000c' and hasta is null),
  'rechazar');
select public.assert_raises(
  $$select public.confirmar_miembro((select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-00000000000c' order by created_at desc limit 1), 'confirmar')$$,
  '40001', 'Esa persona ya no está en el grupo');
select public.actuar_como('00000000-0000-0000-0000-00000000000c');
select public.assert_true(not public.es_usuario_activo(), 'La cuenta rechazada quedó con acceso');
select public.assert_true(
  (select estado = 'rechazado' and group_number = 1 and resuelto_at is not null from public.mi_pedido_de_grupo()),
  'La cuenta rechazada no puede saber que no la aprobaron');
-- Puede pegar el código de otro grupo y vuelve a esperar.
select public.unirme_a_grupo('BBBBBB');
select public.assert_true(
  (select estado = 'esperando' and group_number = 2 from public.mi_pedido_de_grupo()),
  'Después de un rechazo no pudo pedir entrar a otro grupo');
select public.assert_true(not public.es_usuario_activo(), 'Volver a pegar un código activó la cuenta');
-- Y arrepentirse: retira su pedido.
select public.salir_de_mi_grupo();
select public.assert_true(
  (select estado = 'sin_pedido' from public.mi_pedido_de_grupo()),
  'Retirar el propio pedido no lo dejó sin pedido');
select public.unirme_a_grupo('BBBBBB');

-- 6. Una cuenta dada de baja no entra con el código, ni se reactiva al aprobarla.
select public.actuar_como('00000000-0000-0000-0000-00000000000d');
select public.assert_raises($$select public.unirme_a_grupo('AAAAAA')$$, '42501', 'Tu cuenta está inactiva');
select public.assert_true((select count(*) = 0 from public.mi_pedido_de_grupo()), 'La cuenta dada de baja ve un pedido');
reset role;
update public.profiles set access_status = 'inactive' where id = '00000000-0000-0000-0000-00000000000c';
set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-000000000007');
select public.confirmar_miembro(
  (select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-00000000000c' and hasta is null),
  'confirmar');
reset role;
select public.assert_true(
  (select access_status = 'inactive' from public.profiles where id = '00000000-0000-0000-0000-00000000000c'),
  'Aprobar reactivó una cuenta dada de baja');
set role authenticated;

-- 7. Una cuenta que ya estaba activa y cambia de grupo sigue activa (como antes),
--    y rechazarla la saca del grupo pero no le quita el acceso.
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.unirme_a_grupo('BBBBBB');
select public.assert_true(public.es_usuario_activo(), 'Cambiar de grupo le quitó el acceso a una cuenta activa');
select public.assert_true(
  (select estado = 'esperando' and group_number = 2 from public.mi_pedido_de_grupo()),
  'El cambio de grupo no quedó esperando en el grupo B');
select public.actuar_como('00000000-0000-0000-0000-000000000007');
select public.confirmar_miembro(
  (select id from public.grupo_miembros where profile_id = '00000000-0000-0000-0000-000000000002' and hasta is null),
  'rechazar');
select public.actuar_como('00000000-0000-0000-0000-000000000002');
select public.assert_true(public.es_usuario_activo(), 'Rechazar le quitó el acceso a una cuenta que ya estaba activa');
select public.assert_true(
  (select estado = 'sin_pedido' from public.mi_pedido_de_grupo()),
  'Una cuenta activa rechazada no debía figurar como cuenta sin aprobar');

-- 8. Los cargos los sigue cambiando sólo un administrador.
select public.actuar_como('00000000-0000-0000-0000-000000000004');
select public.assert_raises(
  $$select public.confirmar_miembro('40000000-0000-0000-0000-000000000009', 'cambiar_rol', 'auxiliar')$$,
  '42501', 'Sólo un administrador puede cambiar cargos del grupo');
reset role;

select 'PASS: el código de grupo espera la aprobación' as resultado;
