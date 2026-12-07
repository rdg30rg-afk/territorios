-- Carga de los 64 puntos de encuentro de la propuesta 2 por territorio (2026-12-07).
-- Generado por scripts/puntos-encuentro/generar-sql-2.mjs desde plan-2-por-territorio.json. No editar a mano.
--
-- Solo INSERT: no borra ni modifica ninguna fila existente y no toca salidas. Una sola transacción:
--   1. Candados: cada territory_id existe; ningún código nuevo existe ya; ningún (territory_id, orden)
--      está ocupado; la tabla tiene 209 filas. Si los 64 códigos ya están con esas coordenadas, no hace nada.
--   2. Controles al final (cortan si fallan): 273 filas, sin códigos repetidos, 64 insertadas.
-- Devuelve un resumen (clave|valor).

begin;

create temp table _plan (
  territory_id uuid not null, codigo text not null, orden smallint not null,
  nombre text not null, lat numeric not null, lng numeric not null, nota text not null
) on commit drop;

insert into _plan values
    ('4301901c-e6a5-46be-9848-618d6aa65cc6'::uuid, '1.3', 3, 'Victoria y Brasil', -31.544759, -68.558518, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('e4949dad-5226-491b-a97b-9dd2699ca97a'::uuid, '2.4', 4, 'Lateral de Circunvalación y 9 de Julio', -31.545116, -68.552793, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ae3dfdda-a963-4511-b4fe-f34c476a6737'::uuid, '7.3', 3, 'Esteban Echeverría y Avenida José Ignacio de la Roza', -31.53849, -68.561229, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('7663b05c-b2b3-4250-8166-f5a1a77c2209'::uuid, '9.3', 3, 'Esquina sin nombre (-31.542644, -68.566350)', -31.542644, -68.56635, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, '10.3', 3, 'Esquina sin nombre (-31.545383, -68.573350)', -31.545383, -68.57335, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, '10.4', 4, 'Dalmacio Vélez Sarsfield y José Ignacio de la Roza', -31.538962, -68.569925, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, '11.2', 2, 'General Arenales y General Miguel Soler', -31.54618, -68.563515, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, '11.3', 3, 'Hipólito Yrigoyen y Santa Fe', -31.540993, -68.566848, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('d5f02399-61ea-43eb-aadd-2cc53bbb385c'::uuid, '12.3', 3, 'Esquina sin nombre (-31.545630, -68.567755)', -31.54563, -68.567755, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, '13.2', 2, 'Belice y Avenida Bellas Artes', -31.546678, -68.57628, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, '13.3', 3, 'Juan Meglioli y Belice', -31.54625, -68.579999, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, '14.3', 3, 'Juan Meglioli y Villalonga', -31.543916, -68.57964, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, '14.4', 4, 'Avenida Bellas Artes y Leccino', -31.544885, -68.575958, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, '14.5', 5, 'Avenida Bellas Artes y Avenida Coratina', -31.546095, -68.576166, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('f8e66d85-20ee-4740-80d9-e64f1d514154'::uuid, '16.2', 2, 'Pablo Antonio Ramella y Los Jesuitas', -31.541824, -68.581406, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, '18.3', 3, 'Luis Suárez Jofré y Hugo César de León', -31.543988, -68.576558, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, '18.4', 4, 'Hugo César de León y Avenida Bellas Artes', -31.544082, -68.575642, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('ab49e1ff-8c2e-426d-8e7d-12b187a3415e'::uuid, '19.3', 3, 'Cabo Eduardo Aguirre y ARA San Juan', -31.549601, -68.581329, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ab49e1ff-8c2e-426d-8e7d-12b187a3415e'::uuid, '19.4', 4, 'Esquina sin nombre (-31.549676, -68.584814)', -31.549676, -68.584814, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ca49dab1-ae8a-4349-8b3a-857467f94d54'::uuid, '20.4', 4, 'Martín de Álzaga y Martín Miguel de Güemes', -31.547183, -68.587224, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('642b8f63-c1cc-4bc6-8741-86982a6c56d2'::uuid, '21.3', 3, 'ARA San Juan y Suboficial Principal Cayetano Hipólito Vargas', -31.547916, -68.588206, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('5df0d45d-7b71-486f-9799-7038cdb5ebb5'::uuid, '22.2', 2, 'Pablo Antonio Ramella y Malvinas Argentinas', -31.541903, -68.589547, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.4', 4, 'Rastreador Calivar y Pedro Ignacio Castro Barros', -31.532068, -68.594064, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.5', 5, 'Salón del Reino', -31.53063, -68.59951, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.6', 6, 'Wilfredo Kenny y Justo Pacheco', -31.530158, -68.600558, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.7', 7, 'Justo Pacheco y Coronel Carlos Sarmiento', -31.529476, -68.602255, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, '26.3', 3, 'Eduardo Valenzuela Varas y Wilfredo Kenny', -31.53382, -68.599736, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, '26.4', 4, 'Antonio de la Torre y Las Palmeras', -31.535728, -68.604813, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, '27.2', 2, 'Jorge Luis Borges y Los Pinos', -31.535448, -68.608098, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, '27.3', 3, 'Cristobal Colón y Las Palmeras', -31.536472, -68.60478, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, '28.2', 2, 'Doctor René Favaloro y Enrique Fernández', -31.531418, -68.602888, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, '29.3', 3, 'Jaime Dávalos y General Juan Lavalle', -31.537146, -68.597225, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('945135d4-edb0-4b36-af8f-0f7c1e1dab41'::uuid, '30.2', 2, 'Wilfredo Kenny y Antonio de la Torre', -31.535011, -68.599502, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('940304c9-face-4f7f-bc15-fcd5c404cc04'::uuid, '32.3', 3, 'General Juan Lavalle y José Hernandez', -31.536959, -68.596328, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, '36.5', 5, 'Gendarme Argentino y Ejército Argentino', -31.532805, -68.585671, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('d89118c6-84f4-4915-b14e-d283104d714f'::uuid, '39.4', 4, 'Punta de Rieles y Salvador María del Carril', -31.533848, -68.584534, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('189d37f3-c5fc-4998-99e5-d55df3db2af9'::uuid, '40.2', 2, 'Salvador María del Carril y Punta de Rieles', -31.534191, -68.582984, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('819174cf-dd1c-4eb3-b0fb-705b220ffa11'::uuid, '41.2', 2, 'Luis Blas Carmona y Reconquista', -31.536451, -68.583096, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('3e1a4004-9190-4977-a30d-5daf8f2b11d2'::uuid, '42.2', 2, 'Avenida José Ignacio de la Roza y Luis Blas Carmona', -31.538586, -68.583026, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('c97e6776-931d-4220-a233-8d0878f4faec'::uuid, '45.4', 4, 'Avenida Libertador General San Martín y Libertad', -31.528237, -68.575522, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('3b3b4b50-a3dd-428d-9c58-acd082ec99e6'::uuid, '50.3', 3, 'Fray Justo Santa María de Oro y Cornelio Saavedra', -31.532124, -68.56654, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, '51.3', 3, 'Adán Quiroga y Juana Manso', -31.533163, -68.564621, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('74e4ac11-5ac9-4035-b19c-fa54ceaf1e04'::uuid, '55.2', 2, 'Lateral de Circunvalación y Rivadavia', -31.535793, -68.554222, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('34b53d3f-51c2-4aec-bd70-89fcdb8a5b3c'::uuid, '56.3', 3, 'Avenida José Ignacio de la Roza y Lateral de Circunvalación', -31.537851, -68.553486, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('34b53d3f-51c2-4aec-bd70-89fcdb8a5b3c'::uuid, '56.4', 4, 'Esteban Echeverría y Rivadavia', -31.536705, -68.562026, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, '58.3', 3, 'Esquina sin nombre (-31.520874, -68.575327)', -31.520874, -68.575327, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, '59.2', 2, 'Jujuy y Amable Jones', -31.524833, -68.570029, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, '59.3', 3, 'Luis Pasteur y El Rosedal', -31.523976, -68.576204, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('a2f31b06-fcf6-4e10-836f-7f5a8c21cc6a'::uuid, '60.2', 2, 'Luis Pasteur y Los Álamos', -31.523448, -68.57033, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('f4113bce-f482-4ea5-acd3-f2dbbe60496a'::uuid, '61.2', 2, 'Doctor Arturo Umberto Illia y Tancredo Neves', -31.518943, -68.583083, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, '62.4', 4, 'Sargento Cabral y Cerro Mercedario', -31.520008, -68.569909, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('270edb85-ce10-4438-aa7d-3a38be1bff09'::uuid, '63.2', 2, 'Talcahuano y Los Girasoles', -31.524704, -68.574112, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, '66.3', 3, 'Esquina sin nombre (-31.529074, -68.585903)', -31.529074, -68.585903, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('5d6d3991-8651-48ad-beda-275257104539'::uuid, '68.2', 2, 'Sergio Boggian y Saúl Quiroga', -31.521817, -68.589036, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('5d6d3991-8651-48ad-beda-275257104539'::uuid, '68.3', 3, 'Los Lapachos y General Gerónimo Espejo', -31.523248, -68.58512, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('ce317a85-25e4-48ee-a61e-d25aa9c716b5'::uuid, '69.2', 2, 'Almirante Algañaraz y Doctor Arturo Umberto Illia', -31.519379, -68.586144, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('561816fd-2980-43bc-aaf8-b41ccec6da84'::uuid, '70.2', 2, 'Esquina sin nombre (-31.515994, -68.588387)', -31.515994, -68.588387, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, '71.3', 3, 'Sanidad Argentina y 21 de Septiembre', -31.518782, -68.58685, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('3f79abd9-b69f-47c0-bfba-46827aa7677c'::uuid, '72.2', 2, '21 de Septiembre y Juan Widmer', -31.518657, -68.591129, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, '73.2', 2, 'Saúl Quiroga y Cerro Alkazar', -31.518207, -68.588217, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, '73.3', 3, 'Juan Widmer y Doctor Arturo Umberto Illia', -31.521, -68.591486, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    ('d07624ed-0968-4a0d-9847-a4b08962d644'::uuid, '74.2', 2, 'Los Lapachos y Cerro Mercedario', -31.523162, -68.589379, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('d07624ed-0968-4a0d-9847-a4b08962d644'::uuid, '74.3', 3, 'Santo Domingo y Ivonne Barud de Quattropani', -31.523776, -68.59254, 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    ('2304c4da-0789-4fd8-a361-f8291b890751'::uuid, '79.2', 2, '30 de Octubre y Talcahuano', -31.525147, -68.590649, 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.');

create temp table _res (k text, v text) on commit drop;

do $carga$
declare
  v_total int;
  v_ya int;
  v_malas int;
  v_antes int;
  v_despues int;
  v_insertadas int;
  v_dupes int;
begin
  select count(*) into v_total from _plan;
  if v_total <> 64 then
    raise exception 'CARGA ABORTADA: el plan trae % filas y se esperaban 64.', v_total;
  end if;

  -- ¿Ya aplicada?
  select count(*) into v_ya
    from _plan pl
    join public.puntos_encuentro p
      on p.codigo = pl.codigo and p.territory_id = pl.territory_id and p.orden = pl.orden
     and round(p.lat::numeric, 6) = round(pl.lat, 6) and round(p.lng::numeric, 6) = round(pl.lng, 6);
  if v_ya = v_total then
    insert into _res values ('estado', 'YA APLICADA: no se cambió nada');
    raise notice 'La carga ya estaba aplicada; no se cambió nada.';
    return;
  end if;

  -- Candados.
  select count(*) into v_malas from _plan pl
   where not exists (select 1 from public.territorios t where t.id = pl.territory_id);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % territorios del plan no existen.', v_malas;
  end if;

  select count(*) into v_malas from _plan pl
   where exists (select 1 from public.puntos_encuentro p where p.codigo = pl.codigo);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos nuevos ya existen en la tabla.', v_malas;
  end if;

  select count(*) into v_malas from _plan pl
   where exists (select 1 from public.puntos_encuentro p where p.territory_id = pl.territory_id and p.orden = pl.orden);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % pares (territorio, orden) ya están ocupados.', v_malas;
  end if;

  select count(*) into v_antes from public.puntos_encuentro;
  if v_antes <> 209 then
    raise exception 'CARGA ABORTADA, no se cambió nada: la tabla tiene % filas y se esperaban 209.', v_antes;
  end if;

  insert into public.puntos_encuentro (nombre, lat, lng, territory_id, activo, notas, codigo, orden, tipo, origen, gps_origen)
    select pl.nombre, pl.lat, pl.lng, pl.territory_id, true, pl.nota, pl.codigo, pl.orden, 'territorial', 'app', 'manual'
      from _plan pl;
  get diagnostics v_insertadas = row_count;

  -- Controles.
  select count(*) into v_despues from public.puntos_encuentro;
  select count(*) into v_dupes from (
    select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d;
  if v_dupes > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos repetidos en la tabla.', v_dupes;
  end if;
  if v_insertadas <> 64 or v_despues <> 273 then
    raise exception 'CARGA ABORTADA, no se cambió nada: insertadas % de 64, filas % de 273.', v_insertadas, v_despues;
  end if;

  insert into _res values
    ('estado', 'APLICADA'),
    ('insertadas', v_insertadas::text),
    ('filas_antes', v_antes::text),
    ('filas_despues', v_despues::text);
end
$carga$;

select k || '|' || v from _res order by k;

commit;
