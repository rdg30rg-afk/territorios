\set ON_ERROR_STOP on
-- Deja el esquema como el de PRODUCCIÓN: sin el retiro de territorios
-- (20260921010000, escrita y sin aplicar; `scripts/test-restore-backup.mjs` la
-- saltea por lo mismo). El fixture trae `territorios.retired_at` de más; acá se
-- saca, para comprobar que las migraciones del grupo no dependen de ella.
alter table public.territorios drop column retired_at;

select public.assert_true(
  to_regprocedure('public.territorio_esta_retirado(uuid)') is null
  and to_regprocedure('public.retiro_territorio_bloqueos(uuid)') is null
  and not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'territorios' and column_name = 'retired_at'),
  'El esquema de prueba «como producción» todavía tiene algo del retiro de territorios');

select 'como producción' as resultado;
