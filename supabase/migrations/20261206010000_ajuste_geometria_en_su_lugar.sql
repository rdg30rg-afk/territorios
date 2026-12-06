-- Ajuste de los dibujos de las manzanas EN SU LUGAR.
--
-- Los dibujos tienen defectos chicos (rendijas, encimados, vértices de sobra)
-- que el ajuste de docs/mapas-hermano-2026-12/03-dibujos-y-ajuste.md corrige
-- moviendo cada vértice 1,5 m como mucho. Publicar ese ajuste desde el editor
-- NO sirve: `publicar_territorios_atomico_v2` retira todas las manzanas y
-- todos los lados del territorio y los vuelve a crear con identificadores
-- nuevos, y las marcas (`cobertura_eventos.lado_id`) quedan colgadas de los
-- lados retirados: unas 120 cuadras marcadas se verían en blanco.
--
-- Esta migración agrega lo necesario para cambiar SOLO la geometría de las
-- filas que ya existen:
--   * `geometria_ajustes`: una fila por tanda (quién, cuándo, cuántas filas,
--     cuánto se movió, si se revirtió).
--   * `geometria_ajustes_historial`: por tanda, cómo estaba y cómo quedó cada
--     manzana y cada lado tocado. De ahí sale la vuelta atrás.
--   * `ajustar_geometria_en_su_lugar_v1(operación, cambios, solo_validar)`:
--     una tanda = un territorio = una transacción (todo o nada). Sólo
--     `admin_territorios`/`superadmin` activos, o la clave de servicio (la usa
--     scripts/ajuste-manzanas/aplicar.mjs). Valida EN EL SERVIDOR, antes de
--     tocar nada:
--       - que cada manzana y cada lado exista, sea de ese territorio y siga
--         vigente;
--       - que la geometría que hay hoy en la base sea exactamente la que el
--         ajuste tomó como punto de partida (si alguien editó el mapa después
--         de la copia, rechaza la tanda y dice qué manzana cambió);
--       - que la geometría nueva sea válida (anillo cerrado, sin cruces, con
--         superficie; coordenadas en rango) y no agregue vértices;
--       - que ningún vértice se mueva más de 1,5 m (+ 8 cm de tolerancia: es
--         lo que puede sumar el redondeo a 6 decimales de grado);
--       - que todas las cuadras vigentes de cada manzana tocada sigan sobre el
--         borde nuevo de su manzana.
--     Con `p_solo_validar` hace todas las comprobaciones y no escribe.
--     Repetir la misma operación con el mismo lote no hace nada (idempotente).
--   * `revertir_ajuste_geometria_v1(operación, solo_validar)`: devuelve cada
--     fila de la tanda a como estaba, columna por columna (también
--     `updated_at`), sólo si todavía está como la dejó el ajuste. Si en el
--     medio se publicó desde el editor, no revierte nada y lo dice.
--
-- Qué columnas cambia: en `territorio_manzanas`, `geometry_geojson`, `lat`,
-- `lng`, `area_m2` y `updated_at`; en `manzana_lados`, `geometry_geojson`,
-- `largo_m`, `rumbo_grados`, `medio_lat` y `medio_lng`. Nada más: ni `id`, ni
-- `orden`, ni `label`, ni vigencias, ni eventos de cobertura, ni reservas.
--
-- DECISIÓN: el ajuste NO sube `geometry_version` (ni en manzanas ni en lados)
-- ni `territorios.editor_revision`.
--   * `geometry_version` existe para que una marca no se pase a OTRA cuadra
--     cuando un redibujado cambia cuántos lados hay y en qué orden
--     (20260902120000). Acá cada lado conserva `id`, manzana y `orden`, y el
--     servidor exige que se mueva 1,5 m como mucho: es la misma cuadra de la
--     misma calle.
--   * `informar_cobertura` rechaza toda marca cuya versión no sea la del lado
--     («El dibujo cambió…»). Si se subiera, las marcas que hoy esperan en un
--     teléfono sin señal se rechazarían al sincronizar, y el reintento de una
--     marca ya guardada (misma versión vieja) dejaría de reconocerse como la
--     misma marca. Sin subirla, las marcas guardadas siguen apuntando al mismo
--     lado y las encoladas siguen valiendo.
--   * El mapa de calor exige que manzana y lado tengan la misma versión
--     (src/lib/coverageHeatmap.ts): otra razón para no tocar una sola.
--   * `editor_revision` no se sube porque no protege de nada: los dos editores
--     piden la versión justo antes de publicar, no al abrir el borrador. No
--     subirla deja además la vuelta atrás exacta (después de revertir, lo
--     único distinto en la base son estas dos tablas de historial).
--   Costo conocido: un teléfono con la copia del mapa guardada sigue viendo el
--   dibujo viejo hasta que la vuelva a pedir (la diferencia no se nota), y el
--   borrador del editor (`editor_estado`) guarda su propia geometría: después
--   de aplicar hay que «Traer de la base» cada territorio antes de editarlo.
--
-- Aditiva e idempotente: se puede aplicar dos veces y no toca ningún dato.
begin;

-- ---------------------------------------------------------------------
-- 1. Historial
-- ---------------------------------------------------------------------
-- Sin claves foráneas a manzanas, lados ni territorios: el historial tiene que
-- sobrevivir a lo que le pase después a esas filas.

create table if not exists public.geometria_ajustes (
  operation_id uuid primary key,
  solicitud_hash text not null,
  territory_id uuid not null,
  etiqueta text,
  actor_id uuid references public.profiles (id) on delete set null,
  actor_rol text not null check (actor_rol in ('admin_territorios', 'service_role')),
  manzanas integer not null check (manzanas >= 1),
  lados integer not null check (lados >= 0),
  mov_max_m numeric(6, 3) not null check (mov_max_m >= 0),
  resultado jsonb not null,
  creado_at timestamptz not null default clock_timestamp(),
  revertido_at timestamptz,
  revertido_por uuid references public.profiles (id) on delete set null,
  revertido_rol text check (revertido_rol in ('admin_territorios', 'service_role')),
  check ((revertido_at is null) = (revertido_rol is null))
);

comment on table public.geometria_ajustes is
  'Tandas del ajuste de geometría en su lugar (una por territorio). Ver 20261206010000.';

create index if not exists geometria_ajustes_territorio_idx
  on public.geometria_ajustes (territory_id, creado_at desc);

create table if not exists public.geometria_ajustes_historial (
  operation_id uuid not null references public.geometria_ajustes (operation_id) on delete restrict,
  tabla text not null check (tabla in ('territorio_manzanas', 'manzana_lados')),
  fila_id uuid not null,
  -- Las columnas que el ajuste pisa, como estaban y como quedaron.
  antes jsonb not null,
  despues jsonb not null,
  primary key (operation_id, tabla, fila_id)
);

comment on table public.geometria_ajustes_historial is
  'Por tanda, cómo estaba y cómo quedó cada manzana y cada lado. De acá sale revertir_ajuste_geometria_v1.';

create index if not exists geometria_ajustes_historial_fila_idx
  on public.geometria_ajustes_historial (tabla, fila_id);

alter table public.geometria_ajustes enable row level security;
alter table public.geometria_ajustes_historial enable row level security;

drop policy if exists "Admins leen los ajustes de geometria" on public.geometria_ajustes;
create policy "Admins leen los ajustes de geometria"
on public.geometria_ajustes for select to authenticated
using (public.es_admin_territorios(auth.uid()));

drop policy if exists "Admins leen el historial de ajustes de geometria" on public.geometria_ajustes_historial;
create policy "Admins leen el historial de ajustes de geometria"
on public.geometria_ajustes_historial for select to authenticated
using (public.es_admin_territorios(auth.uid()));

-- Nadie escribe directo: sólo las dos RPC de abajo.
revoke all on table public.geometria_ajustes from public, anon, authenticated;
revoke all on table public.geometria_ajustes_historial from public, anon, authenticated;
grant select on table public.geometria_ajustes to authenticated;
grant select on table public.geometria_ajustes_historial to authenticated;

-- ---------------------------------------------------------------------
-- 2. Ayudas de geometría (sin PostGIS)
-- ---------------------------------------------------------------------
-- Todo en metros sobre una proyección plana local, con las mismas constantes
-- que usa la app (111320 · cos(lat) y 110540). En una manzana el error es de
-- décimas de milímetro.

-- Coordenadas de un Polygon de un solo anillo o de un LineString, como lista
-- plana {lng1, lat1, lng2, lat2, …}. Falla si la forma no es la esperada.
create or replace function public.geometria_ajuste_coords(
  p_geom jsonb,
  p_tipo text,
  p_que text
)
returns double precision[]
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_puntos jsonb;
  v_punto jsonb;
  v_x double precision;
  v_y double precision;
  v_out double precision[] := '{}';
begin
  if jsonb_typeof(p_geom) is distinct from 'object' or p_geom ->> 'type' is distinct from p_tipo then
    raise exception '%: se esperaba una geometría %', p_que, p_tipo using errcode = '22023';
  end if;
  if p_tipo = 'Polygon' then
    if jsonb_typeof(p_geom -> 'coordinates') is distinct from 'array'
       or jsonb_array_length(p_geom -> 'coordinates') <> 1 then
      raise exception '%: el polígono tiene que tener un solo anillo', p_que using errcode = '22023';
    end if;
    v_puntos := p_geom -> 'coordinates' -> 0;
  else
    v_puntos := p_geom -> 'coordinates';
  end if;
  if jsonb_typeof(v_puntos) is distinct from 'array'
     or jsonb_array_length(v_puntos) < 2
     or jsonb_array_length(v_puntos) > 2000 then
    raise exception '%: la lista de coordenadas no es válida', p_que using errcode = '22023';
  end if;
  for v_punto in
    select punto from jsonb_array_elements(v_puntos) with ordinality as puntos(punto, posicion)
    order by posicion
  loop
    if jsonb_typeof(v_punto) is distinct from 'array'
       or jsonb_array_length(v_punto) <> 2
       or jsonb_typeof(v_punto -> 0) is distinct from 'number'
       or jsonb_typeof(v_punto -> 1) is distinct from 'number' then
      raise exception '%: hay una coordenada que no es un par de números', p_que using errcode = '22023';
    end if;
    v_x := (v_punto ->> 0)::double precision;
    v_y := (v_punto ->> 1)::double precision;
    if v_x not between -180 and 180 or v_y not between -90 and 90 then
      raise exception '%: hay una coordenada fuera del rango geográfico', p_que using errcode = '22023';
    end if;
    v_out := v_out || v_x || v_y;
  end loop;
  return v_out;
end;
$$;

-- Motivo por el que una geometría no sirve, o NULL si está bien. Tolera
-- vértices repetidos seguidos (hoy ya los hay: extremos de dos cuadras pegados).
create or replace function public.geometria_ajuste_motivo_invalida(
  p_coords double precision[],
  p_cerrada boolean
)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n integer := coalesce(array_length(p_coords, 1), 0) / 2;
  kx double precision;
  ky constant double precision := 110540;
  xs double precision[] := '{}';
  ys double precision[] := '{}';
  i integer;
  j integer;
  i2 integer;
  j2 integer;
  v_distintos integer;
  v_area double precision := 0;
  v_largo double precision := 0;
  d1 double precision;
  d2 double precision;
  d3 double precision;
  d4 double precision;
begin
  if n < 2 then
    return 'tiene menos de dos puntos';
  end if;
  if p_cerrada then
    if n < 4 then
      return 'el anillo tiene menos de cuatro puntos';
    end if;
    if p_coords[1] <> p_coords[2 * n - 1] or p_coords[2] <> p_coords[2 * n] then
      return 'el anillo no está cerrado';
    end if;
    n := n - 1; -- sin el punto de cierre repetido
  end if;

  kx := cos(radians(p_coords[2])) * 111320;
  for i in 1..n loop
    xs := xs || ((p_coords[2 * i - 1] - p_coords[1]) * kx);
    ys := ys || ((p_coords[2 * i] - p_coords[2]) * ky);
  end loop;

  select count(*) into v_distintos
  from (select distinct xs[k] as x, ys[k] as y from generate_series(1, n) as k) as puntos;

  if not p_cerrada then
    if v_distintos < 2 then
      return 'todos los puntos son el mismo';
    end if;
    for i in 2..n loop
      v_largo := v_largo + sqrt((xs[i] - xs[i - 1]) ^ 2 + (ys[i] - ys[i - 1]) ^ 2);
    end loop;
    if v_largo < 0.05 then
      return 'no tiene largo';
    end if;
    return null;
  end if;

  if v_distintos < 3 then
    return 'el anillo tiene menos de tres vértices distintos';
  end if;
  for i in 1..n loop
    i2 := i % n + 1;
    v_area := v_area + xs[i] * ys[i2] - xs[i2] * ys[i];
  end loop;
  if abs(v_area) / 2 < 1 then
    return 'no tiene superficie';
  end if;

  -- Cruce propio de dos tramos del borde (tocarse en un extremo no cuenta):
  -- la misma cuenta que scripts/ajuste-manzanas/geo.mjs.
  for i in 1..n loop
    i2 := i % n + 1;
    for j in (i + 2)..n loop
      if i = 1 and j = n then
        continue;
      end if;
      j2 := j % n + 1;
      d1 := (xs[i2] - xs[i]) * (ys[j] - ys[i]) - (ys[i2] - ys[i]) * (xs[j] - xs[i]);
      d2 := (xs[i2] - xs[i]) * (ys[j2] - ys[i]) - (ys[i2] - ys[i]) * (xs[j2] - xs[i]);
      d3 := (xs[j2] - xs[j]) * (ys[i] - ys[j]) - (ys[j2] - ys[j]) * (xs[i] - xs[j]);
      d4 := (xs[j2] - xs[j]) * (ys[i2] - ys[j]) - (ys[j2] - ys[j]) * (xs[i2] - xs[j]);
      if ((d1 > 1e-9 and d2 < -1e-9) or (d1 < -1e-9 and d2 > 1e-9))
         and ((d3 > 1e-9 and d4 < -1e-9) or (d3 < -1e-9 and d4 > 1e-9)) then
        return 'el borde se cruza';
      end if;
    end loop;
  end loop;
  return null;
end;
$$;

-- Superficie (anillo) o largo (línea) en metros, para comprobar los datos
-- derivados que manda el cliente.
create or replace function public.geometria_ajuste_medida_m(
  p_coords double precision[],
  p_cerrada boolean
)
returns double precision
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n integer := coalesce(array_length(p_coords, 1), 0) / 2;
  kx double precision := cos(radians(p_coords[2])) * 111320;
  ky constant double precision := 110540;
  i integer;
  v double precision := 0;
begin
  for i in 2..n loop
    if p_cerrada then
      v := v + (p_coords[2 * i - 3] - p_coords[1]) * kx * (p_coords[2 * i] - p_coords[2]) * ky
             - (p_coords[2 * i - 1] - p_coords[1]) * kx * (p_coords[2 * i - 2] - p_coords[2]) * ky;
    else
      v := v + sqrt(((p_coords[2 * i - 1] - p_coords[2 * i - 3]) * kx) ^ 2
                  + ((p_coords[2 * i] - p_coords[2 * i - 2]) * ky) ^ 2);
    end if;
  end loop;
  return case when p_cerrada then abs(v) / 2 else v end;
end;
$$;

-- Cuánto se aleja `p_desde` de `p_hasta`, en metros: el mayor, entre los
-- puntos de `p_desde`, de la distancia al tramo más cercano de `p_hasta` (o,
-- con `p_a_vertices`, a su vértice más cercano).
create or replace function public.geometria_ajuste_desvio_m(
  p_desde double precision[],
  p_hasta double precision[],
  p_a_vertices boolean
)
returns double precision
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n integer := coalesce(array_length(p_desde, 1), 0) / 2;
  m integer := coalesce(array_length(p_hasta, 1), 0) / 2;
  kx double precision := cos(radians(p_hasta[2])) * 111320;
  ky constant double precision := 110540;
  i integer;
  j integer;
  v_px double precision;
  v_py double precision;
  v_ax double precision;
  v_ay double precision;
  v_bx double precision;
  v_by double precision;
  l2 double precision;
  t double precision;
  d double precision;
  v_min double precision;
  v_max double precision := 0;
begin
  for i in 1..n loop
    v_px := (p_desde[2 * i - 1] - p_hasta[1]) * kx;
    v_py := (p_desde[2 * i] - p_hasta[2]) * ky;
    v_min := 'infinity';
    for j in 1..m loop
      v_bx := (p_hasta[2 * j - 1] - p_hasta[1]) * kx;
      v_by := (p_hasta[2 * j] - p_hasta[2]) * ky;
      if p_a_vertices or j = 1 then
        d := sqrt((v_px - v_bx) ^ 2 + (v_py - v_by) ^ 2);
      else
        l2 := (v_bx - v_ax) ^ 2 + (v_by - v_ay) ^ 2;
        t := case when l2 = 0 then 0
                  else greatest(0, least(1, ((v_px - v_ax) * (v_bx - v_ax) + (v_py - v_ay) * (v_by - v_ay)) / l2)) end;
        d := sqrt((v_px - v_ax - t * (v_bx - v_ax)) ^ 2 + (v_py - v_ay - t * (v_by - v_ay)) ^ 2);
      end if;
      v_min := least(v_min, d);
      v_ax := v_bx;
      v_ay := v_by;
    end loop;
    v_max := greatest(v_max, v_min);
  end loop;
  return v_max;
end;
$$;

-- ¿La línea recorre vértices seguidos del anillo, en un sentido o en el otro?
-- (Una cuadra es un tramo del borde de su manzana.)
create or replace function public.geometria_ajuste_linea_sobre_anillo(
  p_anillo double precision[],
  p_linea double precision[]
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  n integer := coalesce(array_length(p_anillo, 1), 0) / 2 - 1; -- sin el cierre
  k integer := coalesce(array_length(p_linea, 1), 0) / 2;
  s integer;
  d integer;
  j integer;
  q integer;
  v_ok boolean;
begin
  if n < 3 or k < 2 or k > n + 1 then
    return false;
  end if;
  for s in 0..(n - 1) loop
    if p_anillo[2 * s + 1] <> p_linea[1] or p_anillo[2 * s + 2] <> p_linea[2] then
      continue;
    end if;
    foreach d in array array[1, -1] loop
      v_ok := true;
      for j in 1..(k - 1) loop
        q := (((s + d * j) % n) + n) % n;
        if p_anillo[2 * q + 1] <> p_linea[2 * j + 1] or p_anillo[2 * q + 2] <> p_linea[2 * j + 2] then
          v_ok := false;
          exit;
        end if;
      end loop;
      if v_ok then
        return true;
      end if;
    end loop;
  end loop;
  return false;
end;
$$;

-- Quién llama: 'service_role' (la clave de servicio, que PostgREST deja en el
-- JWT verificado) o 'admin_territorios' (una cuenta activa con ese nivel o
-- superadmin). Cualquier otro, afuera.
create or replace function public.geometria_ajuste_actor()
returns text
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_rol text;
begin
  v_rol := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  if v_rol = 'service_role' then
    return 'service_role';
  end if;
  if auth.uid() is not null and public.es_admin_territorios(auth.uid()) then
    return 'admin_territorios';
  end if;
  raise exception 'Solo un administrador de territorios activo puede ajustar la geometría'
    using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Ajustar en su lugar
-- ---------------------------------------------------------------------
-- p_cambios:
--   { "territory_id": uuid, "etiqueta": texto opcional,
--     "manzanas": [ { "id", "antes": Polygon, "despues": Polygon,
--                     "lat", "lng", "area_m2" } ],
--     "lados":    [ { "id", "manzana_id", "antes": LineString,
--                     "despues": LineString, "largo_m", "rumbo_grados",
--                     "medio_lat", "medio_lng" } ] }
-- `antes` es la geometría que el ajuste tomó como punto de partida.

create or replace function public.ajustar_geometria_en_su_lugar_v1(
  p_operation_id uuid,
  p_cambios jsonb,
  p_solo_validar boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  c_tope_m constant double precision := 1.5;
  -- Media diagonal de una celda de 0,000001°: lo que puede sumar el redondeo.
  c_tolerancia_m constant double precision := 0.08;
  v_actor_rol text;
  v_hash text;
  v_previo public.geometria_ajustes%rowtype;
  v_territory_id uuid;
  v_territorio text;
  v_etiqueta text;
  v_instante timestamptz := clock_timestamp();
  v_item jsonb;
  v_id uuid;
  v_manzana_id uuid;
  v_que text;
  v_m public.territorio_manzanas%rowtype;
  v_l public.manzana_lados%rowtype;
  v_actual double precision[];
  v_antes double precision[];
  v_despues double precision[];
  v_motivo text;
  v_mov double precision;
  v_mov_max double precision := 0;
  v_medida double precision;
  v_num numeric;
  -- id de manzana -> geometría nueva; id de lado -> geometría nueva.
  v_manzanas_nuevas jsonb := '{}'::jsonb;
  v_lados_nuevos jsonb := '{}'::jsonb;
  v_n_manzanas integer;
  v_n_lados integer;
  v_filas integer;
  v_resultado jsonb;
begin
  v_actor_rol := public.geometria_ajuste_actor();

  if p_operation_id is null
     or jsonb_typeof(p_cambios) is distinct from 'object'
     or jsonb_typeof(p_cambios -> 'manzanas') is distinct from 'array'
     or jsonb_array_length(p_cambios -> 'manzanas') not between 1 and 500
     or jsonb_typeof(coalesce(p_cambios -> 'lados', '[]'::jsonb)) is distinct from 'array'
     or jsonb_array_length(coalesce(p_cambios -> 'lados', '[]'::jsonb)) > 5000
     or jsonb_typeof(coalesce(p_cambios -> 'etiqueta', '""'::jsonb)) is distinct from 'string'
     or length(coalesce(p_cambios ->> 'etiqueta', '')) > 120
     or pg_column_size(p_cambios) > 20971520 then
    raise exception 'Tanda de ajuste inválida' using errcode = '22023';
  end if;
  begin
    v_territory_id := (p_cambios ->> 'territory_id')::uuid;
  exception when invalid_text_representation then
    v_territory_id := null;
  end;
  if v_territory_id is null then
    raise exception 'La tanda no dice de qué territorio es' using errcode = '22023';
  end if;
  v_etiqueta := nullif(btrim(coalesce(p_cambios ->> 'etiqueta', '')), '');
  v_n_manzanas := jsonb_array_length(p_cambios -> 'manzanas');
  v_n_lados := jsonb_array_length(coalesce(p_cambios -> 'lados', '[]'::jsonb));

  -- La misma operación con el mismo lote es la misma intención (reintento).
  v_hash := md5(p_cambios::text);
  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 20261206));
  select * into v_previo from public.geometria_ajustes where operation_id = p_operation_id;
  if found then
    if v_previo.solicitud_hash <> v_hash then
      raise exception 'El identificador de tanda ya se usó con otro lote' using errcode = '22023';
    end if;
    if v_previo.revertido_at is not null then
      raise exception 'Esa tanda ya se aplicó y se revirtió. Para volver a aplicarla hace falta un identificador nuevo'
        using errcode = '55000';
    end if;
    return v_previo.resultado || jsonb_build_object('repetida', true);
  end if;

  -- El mismo lock, y en el mismo orden, que la publicación del editor y las
  -- marcas de cobertura: mientras dura la tanda nadie publica ni marca acá.
  select name into v_territorio from public.territorios where id = v_territory_id for update;
  if not found then
    raise exception 'El territorio de la tanda no existe' using errcode = '22023';
  end if;

  -- Manzanas: todo se comprueba antes de escribir nada.
  for v_item in
    select item from jsonb_array_elements(p_cambios -> 'manzanas') with ordinality as items(item, posicion)
    order by posicion
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or jsonb_typeof(v_item -> 'id') is distinct from 'string'
       or jsonb_typeof(v_item -> 'lat') is distinct from 'number'
       or jsonb_typeof(v_item -> 'lng') is distinct from 'number'
       or jsonb_typeof(v_item -> 'area_m2') is distinct from 'number' then
      raise exception 'La tanda trae una manzana incompleta' using errcode = '22023';
    end if;
    begin
      v_id := (v_item ->> 'id')::uuid;
    exception when invalid_text_representation then
      raise exception 'La tanda trae un identificador de manzana inválido' using errcode = '22023';
    end;
    if v_manzanas_nuevas ? v_id::text then
      raise exception 'La tanda repite la manzana %', v_id using errcode = '22023';
    end if;

    select * into v_m from public.territorio_manzanas where id = v_id for update;
    if not found then
      raise exception 'La manzana % no existe. No se aplicó nada de esta tanda', v_id
        using errcode = '22023';
    end if;
    v_que := format('la manzana %s/%s (%s)', v_territorio, v_m.label, v_id);
    if v_m.territory_id <> v_territory_id then
      raise exception 'La manzana % no es del territorio de esta tanda. No se aplicó nada', v_id
        using errcode = '22023';
    end if;
    if v_m.vigente_hasta is not null then
      raise exception 'Ya no está vigente %: el territorio se volvió a publicar o se retiró después de la copia. No se aplicó nada de esta tanda', v_que
        using errcode = '40001';
    end if;
    if v_m.geometry_geojson is null then
      raise exception 'No tiene dibujo %. No se aplicó nada de esta tanda', v_que using errcode = '40001';
    end if;

    v_actual := public.geometria_ajuste_coords(v_m.geometry_geojson, 'Polygon', 'El dibujo guardado de ' || v_que);
    v_antes := public.geometria_ajuste_coords(v_item -> 'antes', 'Polygon', 'El punto de partida de ' || v_que);
    if v_actual <> v_antes then
      raise exception 'Cambió en la base %: su dibujo ya no es el que tomó el ajuste como punto de partida (alguien editó el mapa después de la copia). No se aplicó nada de esta tanda; hay que volver a calcular el ajuste de este territorio', v_que
        using errcode = '40001';
    end if;

    v_despues := public.geometria_ajuste_coords(v_item -> 'despues', 'Polygon', 'El dibujo nuevo de ' || v_que);
    v_motivo := public.geometria_ajuste_motivo_invalida(v_despues, true);
    if v_motivo is not null then
      raise exception 'No es válido el dibujo nuevo de %: %. No se aplicó nada de esta tanda', v_que, v_motivo
        using errcode = '22023';
    end if;
    if v_despues = v_actual then
      raise exception 'No cambia %: no tiene que ir en la tanda', v_que using errcode = '22023';
    end if;
    if array_length(v_despues, 1) > array_length(v_actual, 1) then
      raise exception 'El dibujo nuevo de % agrega vértices: el ajuste sólo mueve o quita. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;

    -- Ningún vértice viejo queda lejos del borde nuevo, y ningún vértice nuevo
    -- queda lejos de un vértice viejo.
    v_mov := greatest(
      public.geometria_ajuste_desvio_m(v_actual, v_despues, false),
      public.geometria_ajuste_desvio_m(v_despues, v_actual, true)
    );
    if v_mov > c_tope_m + c_tolerancia_m then
      raise exception 'Se mueve % m %: más que el tope de % m por vértice. No se aplicó nada de esta tanda',
        round(v_mov::numeric, 2), v_que, c_tope_m using errcode = '22023';
    end if;
    v_mov_max := greatest(v_mov_max, v_mov);

    -- Datos derivados: el centro cae en la caja del dibujo y el área es la del dibujo.
    if (v_item ->> 'lng')::double precision not between
         (select min(v_despues[2 * k - 1]) - 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
         and (select max(v_despues[2 * k - 1]) + 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
       or (v_item ->> 'lat')::double precision not between
         (select min(v_despues[2 * k]) - 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
         and (select max(v_despues[2 * k]) + 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k) then
      raise exception 'El centro nuevo de % cae fuera de su dibujo. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;
    v_medida := public.geometria_ajuste_medida_m(v_despues, true);
    v_num := (v_item ->> 'area_m2')::numeric;
    if v_num < 0 or v_num >= 10000000000
       or abs(v_num::double precision - v_medida) > greatest(1, 0.02 * v_medida) then
      raise exception 'El área nueva de % no coincide con su dibujo. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;

    v_manzanas_nuevas := v_manzanas_nuevas || jsonb_build_object(v_id::text, v_item -> 'despues');
  end loop;

  -- Lados.
  for v_item in
    select item
    from jsonb_array_elements(coalesce(p_cambios -> 'lados', '[]'::jsonb)) with ordinality as items(item, posicion)
    order by posicion
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or jsonb_typeof(v_item -> 'id') is distinct from 'string'
       or jsonb_typeof(v_item -> 'manzana_id') is distinct from 'string'
       or jsonb_typeof(v_item -> 'largo_m') is distinct from 'number'
       or jsonb_typeof(v_item -> 'rumbo_grados') is distinct from 'number'
       or jsonb_typeof(v_item -> 'medio_lat') is distinct from 'number'
       or jsonb_typeof(v_item -> 'medio_lng') is distinct from 'number' then
      raise exception 'La tanda trae un lado incompleto' using errcode = '22023';
    end if;
    begin
      v_id := (v_item ->> 'id')::uuid;
      v_manzana_id := (v_item ->> 'manzana_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'La tanda trae un identificador de lado inválido' using errcode = '22023';
    end;
    if v_lados_nuevos ? v_id::text then
      raise exception 'La tanda repite el lado %', v_id using errcode = '22023';
    end if;

    select * into v_l from public.manzana_lados where id = v_id for update;
    if not found then
      raise exception 'El lado % no existe. No se aplicó nada de esta tanda', v_id using errcode = '22023';
    end if;
    v_que := format('la cuadra %s (lado %s de la manzana %s)', v_id, v_l.orden, v_l.manzana_id);
    if v_l.territory_id <> v_territory_id
       or v_l.manzana_id <> v_manzana_id
       or not (v_manzanas_nuevas ? v_l.manzana_id::text) then
      raise exception 'No pertenece a una manzana de esta tanda %. No se aplicó nada', v_que
        using errcode = '22023';
    end if;
    if v_l.vigente_hasta is not null then
      raise exception 'Ya no está vigente %: el territorio se volvió a publicar o se retiró después de la copia. No se aplicó nada de esta tanda', v_que
        using errcode = '40001';
    end if;

    v_actual := public.geometria_ajuste_coords(v_l.geometry_geojson, 'LineString', 'El dibujo guardado de ' || v_que);
    v_antes := public.geometria_ajuste_coords(v_item -> 'antes', 'LineString', 'El punto de partida de ' || v_que);
    if v_actual <> v_antes then
      raise exception 'Cambió en la base %: su dibujo ya no es el que tomó el ajuste como punto de partida (alguien editó el mapa después de la copia). No se aplicó nada de esta tanda; hay que volver a calcular el ajuste de este territorio', v_que
        using errcode = '40001';
    end if;

    v_despues := public.geometria_ajuste_coords(v_item -> 'despues', 'LineString', 'El dibujo nuevo de ' || v_que);
    v_motivo := public.geometria_ajuste_motivo_invalida(v_despues, false);
    if v_motivo is not null then
      raise exception 'No es válido el dibujo nuevo de %: %. No se aplicó nada de esta tanda', v_que, v_motivo
        using errcode = '22023';
    end if;
    if v_despues = v_actual then
      raise exception 'No cambia %: no tiene que ir en la tanda', v_que using errcode = '22023';
    end if;
    if array_length(v_despues, 1) > array_length(v_actual, 1) then
      raise exception 'El dibujo nuevo de % agrega vértices: el ajuste sólo mueve o quita. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;

    -- La cuadra tiene que seguir siendo la misma: es lo que deja valer las marcas.
    v_mov := greatest(
      public.geometria_ajuste_desvio_m(v_actual, v_despues, false),
      public.geometria_ajuste_desvio_m(v_despues, v_actual, true)
    );
    if v_mov > c_tope_m + c_tolerancia_m then
      raise exception 'Se mueve % m %: más que el tope de % m por vértice. No se aplicó nada de esta tanda',
        round(v_mov::numeric, 2), v_que, c_tope_m using errcode = '22023';
    end if;
    v_mov_max := greatest(v_mov_max, v_mov);

    if (v_item ->> 'medio_lng')::double precision not between
         (select min(v_despues[2 * k - 1]) - 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
         and (select max(v_despues[2 * k - 1]) + 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
       or (v_item ->> 'medio_lat')::double precision not between
         (select min(v_despues[2 * k]) - 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k)
         and (select max(v_despues[2 * k]) + 0.000002 from generate_series(1, array_length(v_despues, 1) / 2) as k) then
      raise exception 'El punto medio nuevo de % cae fuera de su dibujo. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;
    v_medida := public.geometria_ajuste_medida_m(v_despues, false);
    v_num := (v_item ->> 'largo_m')::numeric;
    if v_num < 0 or v_num >= 100000000
       or abs(v_num::double precision - v_medida) > greatest(0.5, 0.02 * v_medida) then
      raise exception 'El largo nuevo de % no coincide con su dibujo. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;
    if (v_item ->> 'rumbo_grados')::numeric not between -360 and 360 then
      raise exception 'El rumbo nuevo de % está fuera de rango. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;

    v_lados_nuevos := v_lados_nuevos || jsonb_build_object(v_id::text, v_item -> 'despues');
  end loop;

  -- Cada cuadra vigente de cada manzana tocada (venga o no en la tanda) tiene
  -- que quedar sobre el borde nuevo de su manzana.
  for v_l in
    select l.*
    from public.manzana_lados l
    where l.vigente_hasta is null
      and l.manzana_id in (select clave::uuid from jsonb_object_keys(v_manzanas_nuevas) as claves(clave))
    order by l.manzana_id, l.orden, l.id
  loop
    v_que := format('la cuadra %s (lado %s de la manzana %s)', v_l.id, v_l.orden, v_l.manzana_id);
    if not public.geometria_ajuste_linea_sobre_anillo(
         public.geometria_ajuste_coords(v_manzanas_nuevas -> v_l.manzana_id::text, 'Polygon', 'El dibujo nuevo de la manzana'),
         public.geometria_ajuste_coords(
           coalesce(v_lados_nuevos -> v_l.id::text, v_l.geometry_geojson), 'LineString', 'El dibujo de ' || v_que)
       ) then
      raise exception 'Quedaría fuera del borde nuevo de su manzana %. No se aplicó nada de esta tanda', v_que
        using errcode = '22023';
    end if;
  end loop;

  v_resultado := jsonb_build_object(
    'operation_id', p_operation_id,
    'territory_id', v_territory_id,
    'territorio', v_territorio,
    'manzanas', v_n_manzanas,
    'lados', v_n_lados,
    'mov_max_m', round(v_mov_max::numeric, 3)
  );
  if p_solo_validar then
    return v_resultado || jsonb_build_object('solo_validar', true);
  end if;
  v_resultado := v_resultado || jsonb_build_object('aplicado_at', v_instante);

  insert into public.geometria_ajustes (
    operation_id, solicitud_hash, territory_id, etiqueta, actor_id, actor_rol,
    manzanas, lados, mov_max_m, resultado, creado_at
  ) values (
    p_operation_id, v_hash, v_territory_id, v_etiqueta, auth.uid(), v_actor_rol,
    v_n_manzanas, v_n_lados, round(v_mov_max::numeric, 3), v_resultado, v_instante
  );

  with cambios as (
    select (item ->> 'id')::uuid as id,
           item -> 'despues' as geom,
           (item ->> 'lat')::numeric as lat,
           (item ->> 'lng')::numeric as lng,
           (item ->> 'area_m2')::numeric as area_m2
    from jsonb_array_elements(p_cambios -> 'manzanas') as items(item)
  ), viejas as (
    select m.id, jsonb_build_object(
      'geometry_geojson', m.geometry_geojson, 'lat', m.lat, 'lng', m.lng,
      'area_m2', m.area_m2, 'updated_at', m.updated_at) as antes
    from public.territorio_manzanas m
    join cambios c on c.id = m.id
  ), nuevas as (
    update public.territorio_manzanas m
    set geometry_geojson = c.geom, lat = c.lat, lng = c.lng, area_m2 = c.area_m2, updated_at = v_instante
    from cambios c
    where m.id = c.id
    returning m.id, jsonb_build_object(
      'geometry_geojson', m.geometry_geojson, 'lat', m.lat, 'lng', m.lng,
      'area_m2', m.area_m2, 'updated_at', m.updated_at) as despues
  )
  insert into public.geometria_ajustes_historial (operation_id, tabla, fila_id, antes, despues)
  select p_operation_id, 'territorio_manzanas', v.id, v.antes, n.despues
  from viejas v
  join nuevas n on n.id = v.id;
  get diagnostics v_filas = row_count;
  if v_filas <> v_n_manzanas then
    raise exception 'El ajuste no pudo guardar todas las manzanas de la tanda. No se aplicó nada'
      using errcode = '40001';
  end if;

  with cambios as (
    select (item ->> 'id')::uuid as id,
           item -> 'despues' as geom,
           (item ->> 'largo_m')::numeric as largo_m,
           (item ->> 'rumbo_grados')::numeric as rumbo_grados,
           (item ->> 'medio_lat')::numeric as medio_lat,
           (item ->> 'medio_lng')::numeric as medio_lng
    from jsonb_array_elements(coalesce(p_cambios -> 'lados', '[]'::jsonb)) as items(item)
  ), viejos as (
    select l.id, jsonb_build_object(
      'geometry_geojson', l.geometry_geojson, 'largo_m', l.largo_m, 'rumbo_grados', l.rumbo_grados,
      'medio_lat', l.medio_lat, 'medio_lng', l.medio_lng) as antes
    from public.manzana_lados l
    join cambios c on c.id = l.id
  ), nuevos as (
    update public.manzana_lados l
    set geometry_geojson = c.geom, largo_m = c.largo_m, rumbo_grados = c.rumbo_grados,
        medio_lat = c.medio_lat, medio_lng = c.medio_lng
    from cambios c
    where l.id = c.id
    returning l.id, jsonb_build_object(
      'geometry_geojson', l.geometry_geojson, 'largo_m', l.largo_m, 'rumbo_grados', l.rumbo_grados,
      'medio_lat', l.medio_lat, 'medio_lng', l.medio_lng) as despues
  )
  insert into public.geometria_ajustes_historial (operation_id, tabla, fila_id, antes, despues)
  select p_operation_id, 'manzana_lados', v.id, v.antes, n.despues
  from viejos v
  join nuevos n on n.id = v.id;
  get diagnostics v_filas = row_count;
  if v_filas <> v_n_lados then
    raise exception 'El ajuste no pudo guardar todos los lados de la tanda. No se aplicó nada'
      using errcode = '40001';
  end if;

  return v_resultado;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Revertir una tanda
-- ---------------------------------------------------------------------

create or replace function public.revertir_ajuste_geometria_v1(
  p_operation_id uuid,
  p_solo_validar boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  v_actor_rol text;
  v_tanda public.geometria_ajustes%rowtype;
  v_h public.geometria_ajustes_historial%rowtype;
  v_m public.territorio_manzanas%rowtype;
  v_l public.manzana_lados%rowtype;
  v_que text;
  v_filas integer;
  v_resultado jsonb;
begin
  v_actor_rol := public.geometria_ajuste_actor();
  if p_operation_id is null then
    raise exception 'Falta el identificador de la tanda' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 20261206));
  select * into v_tanda from public.geometria_ajustes where operation_id = p_operation_id for update;
  if not found then
    raise exception 'No existe una tanda de ajuste con ese identificador' using errcode = '22023';
  end if;
  v_resultado := jsonb_build_object(
    'operation_id', p_operation_id,
    'territory_id', v_tanda.territory_id,
    'manzanas', v_tanda.manzanas,
    'lados', v_tanda.lados
  );
  if v_tanda.revertido_at is not null then
    return v_resultado || jsonb_build_object('ya_revertida', true, 'revertido_at', v_tanda.revertido_at);
  end if;

  perform 1 from public.territorios where id = v_tanda.territory_id for update;

  -- Antes de tocar nada: cada fila tiene que estar como la dejó el ajuste.
  for v_h in
    select * from public.geometria_ajustes_historial
    where operation_id = p_operation_id
    order by tabla desc, fila_id
  loop
    if v_h.tabla = 'territorio_manzanas' then
      select * into v_m from public.territorio_manzanas where id = v_h.fila_id for update;
      v_que := format('la manzana %s', v_h.fila_id);
      if not found then
        raise exception 'Ya no existe %. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
      if v_m.vigente_hasta is not null then
        raise exception 'Ya no está vigente %: el territorio se volvió a publicar o se retiró después del ajuste. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
      if v_m.geometry_geojson is distinct from v_h.despues -> 'geometry_geojson'
         or v_m.lat is distinct from (v_h.despues ->> 'lat')::numeric
         or v_m.lng is distinct from (v_h.despues ->> 'lng')::numeric
         or v_m.area_m2 is distinct from (v_h.despues ->> 'area_m2')::numeric
         or v_m.updated_at is distinct from (v_h.despues ->> 'updated_at')::timestamptz then
        raise exception 'Cambió después del ajuste %. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
    else
      select * into v_l from public.manzana_lados where id = v_h.fila_id for update;
      v_que := format('la cuadra %s', v_h.fila_id);
      if not found then
        raise exception 'Ya no existe %. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
      if v_l.vigente_hasta is not null then
        raise exception 'Ya no está vigente %: el territorio se volvió a publicar o se retiró después del ajuste. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
      if v_l.geometry_geojson is distinct from v_h.despues -> 'geometry_geojson'
         or v_l.largo_m is distinct from (v_h.despues ->> 'largo_m')::numeric
         or v_l.rumbo_grados is distinct from (v_h.despues ->> 'rumbo_grados')::numeric
         or v_l.medio_lat is distinct from (v_h.despues ->> 'medio_lat')::numeric
         or v_l.medio_lng is distinct from (v_h.despues ->> 'medio_lng')::numeric then
        raise exception 'Cambió después del ajuste %. No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo', v_que
          using errcode = '40001';
      end if;
    end if;
  end loop;

  if p_solo_validar then
    return v_resultado || jsonb_build_object('solo_validar', true);
  end if;

  update public.territorio_manzanas m
  set geometry_geojson = h.antes -> 'geometry_geojson',
      lat = (h.antes ->> 'lat')::numeric,
      lng = (h.antes ->> 'lng')::numeric,
      area_m2 = (h.antes ->> 'area_m2')::numeric,
      updated_at = (h.antes ->> 'updated_at')::timestamptz
  from public.geometria_ajustes_historial h
  where h.operation_id = p_operation_id
    and h.tabla = 'territorio_manzanas'
    and m.id = h.fila_id;
  get diagnostics v_filas = row_count;
  if v_filas <> v_tanda.manzanas then
    raise exception 'No se pudieron devolver todas las manzanas de la tanda. No se revirtió nada'
      using errcode = '40001';
  end if;

  update public.manzana_lados l
  set geometry_geojson = h.antes -> 'geometry_geojson',
      largo_m = (h.antes ->> 'largo_m')::numeric,
      rumbo_grados = (h.antes ->> 'rumbo_grados')::numeric,
      medio_lat = (h.antes ->> 'medio_lat')::numeric,
      medio_lng = (h.antes ->> 'medio_lng')::numeric
  from public.geometria_ajustes_historial h
  where h.operation_id = p_operation_id
    and h.tabla = 'manzana_lados'
    and l.id = h.fila_id;
  get diagnostics v_filas = row_count;
  if v_filas <> v_tanda.lados then
    raise exception 'No se pudieron devolver todos los lados de la tanda. No se revirtió nada'
      using errcode = '40001';
  end if;

  update public.geometria_ajustes
  set revertido_at = clock_timestamp(), revertido_por = auth.uid(), revertido_rol = v_actor_rol
  where operation_id = p_operation_id
  returning revertido_at into v_tanda.revertido_at;

  return v_resultado || jsonb_build_object('revertida', true, 'revertido_at', v_tanda.revertido_at);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Permisos
-- ---------------------------------------------------------------------

revoke all on function public.geometria_ajuste_coords(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.geometria_ajuste_motivo_invalida(double precision[], boolean) from public, anon, authenticated;
revoke all on function public.geometria_ajuste_medida_m(double precision[], boolean) from public, anon, authenticated;
revoke all on function public.geometria_ajuste_desvio_m(double precision[], double precision[], boolean) from public, anon, authenticated;
revoke all on function public.geometria_ajuste_linea_sobre_anillo(double precision[], double precision[]) from public, anon, authenticated;
revoke all on function public.geometria_ajuste_actor() from public, anon, authenticated;

revoke all on function public.ajustar_geometria_en_su_lugar_v1(uuid, jsonb, boolean) from public, anon;
revoke all on function public.revertir_ajuste_geometria_v1(uuid, boolean) from public, anon;
grant execute on function public.ajustar_geometria_en_su_lugar_v1(uuid, jsonb, boolean) to authenticated, service_role;
grant execute on function public.revertir_ajuste_geometria_v1(uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
