\set ON_ERROR_STOP on
-- Lleva el fixture de noviembre al estado de producción (las migraciones de
-- noviembre que tocan grupos, reservas y cobertura) y pone `grupo_territorio`
-- con su forma real (20260902220000 + 20260903120000): el fixture sólo traía un
-- esbozo. Nunca toca Supabase ni ninguna base remota.
\ir ../../../supabase/migrations/20261113020000_grupo_cambiar_y_salir.sql
\ir ../../../supabase/migrations/20261113030000_reservas_bloquear_territorio_asignado.sql
\ir ../../../supabase/migrations/20261113040000_cobertura_admin_marca.sql

drop table public.grupo_territorio;
create table public.grupo_territorio (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.grupos_servicio (id) on delete cascade,
  territory_id uuid references public.territorios (id) on delete restrict,
  vigente_desde date not null default current_date,
  vigente_hasta date,
  nota text,
  origen text not null default 'app' check (origen in ('app', 'excel')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index grupo_territorio_vigente_unique_idx
  on public.grupo_territorio (group_id, territory_id) where vigente_hasta is null;
alter table public.grupo_territorio enable row level security;
create policy "Admins asignan territorios a grupos" on public.grupo_territorio
  for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
grant select, insert, update on public.grupo_territorio to authenticated;

-- Un ayudante (auxiliar) en el grupo A y un superintendente en el grupo B.
update public.grupo_miembros set rol_en_grupo = 'auxiliar'
where profile_id = '00000000-0000-0000-0000-000000000009';
insert into public.grupo_miembros (id, group_id, profile_id, rol_en_grupo, estado, confirmado_at) values
  ('40000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000007', 'superintendente', 'confirmado', now());

select 'preparado' as resultado;
