\set ON_ERROR_STOP on
-- Si producción ya tuviera datos que rompen la regla (un territorio vigente en un
-- grupo y a la vez personal de alguien, o en dos grupos), la migración se detiene
-- sola y no deja nada a medias.

set role authenticated;
select public.actuar_como('00000000-0000-0000-0000-000000000001');
select public.asignar_territorio('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
reset role;

-- a) en un grupo y personal a la vez.
insert into public.grupo_territorio (id, group_id, territory_id, origen) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'excel');
\set ON_ERROR_STOP off
\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql
rollback;
\set ON_ERROR_STOP on
select public.assert_true(
  to_regprocedure('public.asignar_territorio_a_grupo(uuid, uuid, text)') is null
  and not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'grupo_territorio' and column_name = 'devuelto_at'),
  'La migración debía detenerse sin dejar nada con un territorio personal y de grupo a la vez');

-- b) en dos grupos.
update public.grupo_territorio set territory_id = '20000000-0000-0000-0000-000000000002';
insert into public.grupo_territorio (group_id, territory_id, origen) values
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'excel');
\set ON_ERROR_STOP off
\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql
rollback;
\set ON_ERROR_STOP on
select public.assert_true(
  to_regprocedure('public.asignar_territorio_a_grupo(uuid, uuid, text)') is null,
  'La migración debía detenerse sin dejar nada con un territorio en dos grupos');

-- c) arreglados los datos, se aplica (dos veces) y las filas viejas se respetan.
delete from public.grupo_territorio where group_id = '10000000-0000-0000-0000-000000000002';
\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql
\ir ../../../supabase/migrations/20261206020000_grupo_territorio.sql
select public.assert_true(
  (select count(*) = 1 and bool_and(origen = 'excel' and vigente_hasta is null and devuelto_at is null)
   from public.grupo_territorio),
  'La migración tocó filas que ya existían');

select 'PASS: datos que chocan' as resultado;
