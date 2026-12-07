-- Carga de la propuesta de puntos de encuentro (2026-12-07).
-- Generado por scripts/puntos-encuentro/generar-sql.mjs desde plan-de-carga.json. No editar a mano.
--
-- Nada se borra y las salidas no se tocan. Una sola transacción:
--   1. Candado: cada punto que se toca existe y tiene el código y el territorio viejos esperados.
--      Si la carga ya está aplicada, no hace nada y lo dice. Si está a medias, corta.
--   2. Se vacían codigo y orden de todo lo que cambia y después se ponen los definitivos.
--   3. Controles (cortan si fallan): ningún código repetido en TODA la tabla; cada territorio con
--      manzanas vigentes tiene al menos un punto territorial activo; cantidades esperadas.
-- Devuelve un resumen (clave|valor).

begin;

create temp table _plan (
  accion text not null, id uuid, territory_id uuid, codigo text, orden smallint,
  codigo_viejo text, territory_viejo uuid, nota text, nombre text, lat numeric, lng numeric
) on commit drop;

insert into _plan values
    ('pasa', '8514ef10-b557-4408-9644-2a6a3a8fdda4'::uuid, '4301901c-e6a5-46be-9848-618d6aa65cc6'::uuid, '1.1', 1, '66.1', '03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, null, null, null, null),
    ('une', '84e298f4-8e39-41cb-b147-0a9b5d7aae41'::uuid, null::uuid, null, null, '64.2', 'f7b5a333-fc98-40c8-a660-b69f26b6b254'::uuid, 'Unido al punto 1.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', 'cfff4ee5-57dc-4fb1-9ed3-c22c454cb9f3'::uuid, null::uuid, null, null, '68.4', '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, 'Unido al punto 1.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'f6704a28-3331-4df3-a1ff-c661e34b0ee1'::uuid, '4301901c-e6a5-46be-9848-618d6aa65cc6'::uuid, '1.2', 2, '68.3', '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, null, null, null, null),
    ('pasa', '2d1fafd2-18aa-4936-9289-ed339ecf5441'::uuid, 'e4949dad-5226-491b-a97b-9dd2699ca97a'::uuid, '2.1', 1, '64.1', 'f7b5a333-fc98-40c8-a660-b69f26b6b254'::uuid, null, null, null, null),
    ('pasa', '0ae919ac-fb88-4dd7-9c84-d4e9db003967'::uuid, 'e4949dad-5226-491b-a97b-9dd2699ca97a'::uuid, '2.2', 2, '68.1', '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, null, null, null, null),
    ('pasa', 'a20afd7f-4f85-4551-821d-67781f7d79e9'::uuid, 'e4949dad-5226-491b-a97b-9dd2699ca97a'::uuid, '2.3', 3, '64.3', 'f7b5a333-fc98-40c8-a660-b69f26b6b254'::uuid, null, null, null, null),
    ('pasa', '1a6dd927-9672-41fb-85ac-745d8192a52d'::uuid, 'dca88eb8-3de9-4ebf-8889-6bcedeb9d02f'::uuid, '3.1', 1, '66.3', '03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, null, null, null, null),
    ('pasa', '1868d33c-fd6a-409c-8446-f3e2dee88ef5'::uuid, '302b65f0-d767-4b8b-813f-09dd0a932f6c'::uuid, '4.1', 1, '67.3', 'a2f31b06-fcf6-4e10-836f-7f5a8c21cc6a'::uuid, null, null, null, null),
    ('pasa', '503e030c-21d1-44eb-9076-c6ab3f42689c'::uuid, '302b65f0-d767-4b8b-813f-09dd0a932f6c'::uuid, '4.2', 2, '67.2', 'a2f31b06-fcf6-4e10-836f-7f5a8c21cc6a'::uuid, null, null, null, null),
    ('une', '932b68b2-b3c3-43cd-b3c8-92ddde9bff6f'::uuid, null::uuid, null, null, '68.2', '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, 'Unido al punto 4.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', '7463dec9-7082-49e6-a528-0170c1803a95'::uuid, '45bf2888-939d-4cc8-b668-108d4e8edcae'::uuid, '5.1', 1, '9.1', '45bf2888-939d-4cc8-b668-108d4e8edcae'::uuid, null, null, null, null),
    ('queda', '45743ca3-72eb-4785-ae34-9dfb4be5676c'::uuid, '45bf2888-939d-4cc8-b668-108d4e8edcae'::uuid, '5.2', 2, '9.2', '45bf2888-939d-4cc8-b668-108d4e8edcae'::uuid, null, null, null, null),
    ('pasa', 'ff768bac-2643-4e7f-bf75-45df1a8ca373'::uuid, '45bf2888-939d-4cc8-b668-108d4e8edcae'::uuid, '5.3', 3, '67.1', 'a2f31b06-fcf6-4e10-836f-7f5a8c21cc6a'::uuid, null, null, null, null),
    ('queda', '07053096-28f2-4166-8058-9d8c0b07c6e5'::uuid, 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, '6.1', 1, '8.1', 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, null, null, null, null),
    ('queda', '77bbcb54-d837-4af6-99d6-3087720e2118'::uuid, 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, '6.2', 2, '8.2', 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, null, null, null, null),
    ('queda', '037c3875-6c83-4516-af81-ef304b02e19c'::uuid, 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, '6.3', 3, '8.3', 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, null, null, null, null),
    ('pasa', '47a30052-eae6-4859-bb0c-f9ef46d165e8'::uuid, 'a5d5f1ee-96e1-4bdc-a09f-354a54a46889'::uuid, '6.4', 4, '65.2', 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, null, null, null, null),
    ('pasa', '95095492-6bf2-4e5e-86df-e852aefad551'::uuid, 'ae3dfdda-a963-4511-b4fe-f34c476a6737'::uuid, '7.1', 1, '65.1', 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, null, null, null, null),
    ('pasa', '88850e80-5b1f-4494-85d5-267f176c664b'::uuid, 'ae3dfdda-a963-4511-b4fe-f34c476a6737'::uuid, '7.2', 2, '66.2', '03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, null, null, null, null),
    ('queda', '18d9ded9-741b-4e21-8345-b32df5bea0aa'::uuid, 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, '8.1', 1, '7.1', 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, null, null, null, null),
    ('une', '340d88b4-6805-42b8-9e25-29535c1b1699'::uuid, null::uuid, null, null, '10.1', 'ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, 'Unido al punto 8.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', 'a7c141a3-1f83-4c3a-a21c-c593fb59a573'::uuid, 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, '8.2', 2, '7.2', 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, null, null, null, null),
    ('queda', '32adbe8a-55d4-454a-a9a7-a4aa1e853ceb'::uuid, 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, '8.3', 3, '7.3', 'eddca97f-e523-4b8f-adeb-4e24f7b6bad7'::uuid, null, null, null, null),
    ('queda', '7e16aebf-ec5c-45cc-a98f-0c972404afb1'::uuid, '7663b05c-b2b3-4250-8166-f5a1a77c2209'::uuid, '9.1', 1, '12.1', '7663b05c-b2b3-4250-8166-f5a1a77c2209'::uuid, null, null, null, null),
    ('pasa', 'f30a28ae-b200-490e-b289-74db913b9d8a'::uuid, '7663b05c-b2b3-4250-8166-f5a1a77c2209'::uuid, '9.2', 2, '10.2', 'ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, null, null, null, null),
    ('queda', '20928e97-f80b-49b2-b87c-f224ab8dafa2'::uuid, '5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, '10.1', 1, '13.1', '5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, null, null, null, null),
    ('queda', '7c12a450-c340-4120-bb8e-adf9559a045c'::uuid, '5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, '10.2', 2, '13.2', '5ac008ea-410e-4423-aacb-ebb524f96c9d'::uuid, null, null, null, null),
    ('pasa', '759cf1f0-808a-4978-8bf0-6af7009075e7'::uuid, 'ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, '11.1', 1, '12.2', '7663b05c-b2b3-4250-8166-f5a1a77c2209'::uuid, null, null, null, null),
    ('une', 'cf8c0d0c-b4e4-4b8c-8fc9-3c92c12952c5'::uuid, null::uuid, null, null, '10.3', 'ef8573ba-f80a-4bd1-9b14-c83d9b2057f4'::uuid, 'Unido al punto 11.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', '234cfcda-01e0-4c37-8d17-c64922692dfd'::uuid, 'd5f02399-61ea-43eb-aadd-2cc53bbb385c'::uuid, '12.1', 1, '11.1', 'd5f02399-61ea-43eb-aadd-2cc53bbb385c'::uuid, null, null, null, null),
    ('queda', '893af634-ca94-43a7-8827-74fde740fd7c'::uuid, 'd5f02399-61ea-43eb-aadd-2cc53bbb385c'::uuid, '12.2', 2, '11.2', 'd5f02399-61ea-43eb-aadd-2cc53bbb385c'::uuid, null, null, null, null),
    ('pasa', 'ebe55604-c681-4893-84cb-e0ef9de946fa'::uuid, 'e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, '13.1', 1, '20.1', 'c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, null, null, null, null),
    ('queda', 'd3cf8727-f089-4c51-8d1f-2a67b1c944e3'::uuid, '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, '14.1', 1, '21.1', '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, null, null, null, null),
    ('queda', 'e1b00ae6-8887-49e7-9695-9ca4508eda1f'::uuid, '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, '14.2', 2, '21.3', '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, null, null, null, null),
    ('queda', '161c8733-0b7e-4e56-982e-9087f1e228e5'::uuid, '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, '15.1', 1, '23.2', '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, null, null, null, null),
    ('queda', 'e70f4e97-2a2b-4d2c-9c5f-7d3dd645966c'::uuid, '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, '15.2', 2, '23.3', '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, null, null, null, null),
    ('pasa', 'd44da630-0050-419f-9a83-358e1f1c2792'::uuid, '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, '15.3', 3, '20.2', 'c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, null, null, null, null),
    ('pasa', '29fc0c9b-6c15-4d3f-9bef-e871fa72e638'::uuid, '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, '15.4', 4, '22.1', 'e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, null, null, null, null),
    ('pasa', 'baa439aa-8fd7-4e39-8f50-3048f59fa10f'::uuid, 'f8e66d85-20ee-4740-80d9-e64f1d514154'::uuid, '16.1', 1, '23.1', '26e81895-b0e8-487c-9014-b61c1283215d'::uuid, null, null, null, null),
    ('queda', '13ddf366-52e7-4e19-9f5d-ee0a756837fa'::uuid, '7694925a-5676-48a0-aeb8-714472829425'::uuid, '17.1', 1, '24.1', '7694925a-5676-48a0-aeb8-714472829425'::uuid, null, null, null, null),
    ('une', 'f98f780e-156b-487e-8b00-c249ee625af8'::uuid, null::uuid, null, null, '22.3', 'e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, 'Unido al punto 17.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'd42ee6aa-d283-4329-a365-46cbf29dda99'::uuid, '7694925a-5676-48a0-aeb8-714472829425'::uuid, '17.2', 2, '22.2', 'e47804f0-2180-4f51-96a5-8bb01d694ba7'::uuid, null, null, null, null),
    ('une', 'ee4265cf-01c6-4103-928f-9fd0bbcbf19d'::uuid, null::uuid, null, null, '21.4', '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, 'Unido al punto 17.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', 'b2416592-63cf-40aa-9800-b01a78a30256'::uuid, 'c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, '18.1', 1, '20.3', 'c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, null, null, null, null),
    ('pasa', 'dfc2796f-9ccb-485c-95bf-4e0452a30771'::uuid, 'c4aaa20a-21e2-4bf1-9ee5-9b44033076e4'::uuid, '18.2', 2, '21.2', '98912071-20bc-4459-b71b-fb76ae2c6a14'::uuid, null, null, null, null),
    ('nuevo', null::uuid, 'ab49e1ff-8c2e-426d-8e7d-12b187a3415e'::uuid, '19.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Doctor Albert Bruce Sabin y Martín Miguel de Güemes', -31.547854, -68.584956),
    ('nuevo', null::uuid, 'ab49e1ff-8c2e-426d-8e7d-12b187a3415e'::uuid, '19.2', 2, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Daniel Rabinovich y Paso de los Andes', -31.545221, -68.589045),
    ('pasa', '9b013962-f87f-4edf-8ab5-f1df6ac1dbba'::uuid, 'ca49dab1-ae8a-4349-8b3a-857467f94d54'::uuid, '20.1', 1, '61.1', '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, null, null, null, null),
    ('pasa', '0d48711e-ccc5-41cd-b34f-3841bf2dbe9d'::uuid, 'ca49dab1-ae8a-4349-8b3a-857467f94d54'::uuid, '20.2', 2, '61.3', '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, null, null, null, null),
    ('pasa', 'bfb53346-1271-4fcd-831b-8754e58e3a04'::uuid, 'ca49dab1-ae8a-4349-8b3a-857467f94d54'::uuid, '20.3', 3, '60.2', 'd56419e3-16b8-43b8-9d53-4a4179d60f87'::uuid, null, null, null, null),
    ('une', '19e53111-ebeb-4e80-afcc-b1a2b93b1e89'::uuid, null::uuid, null, null, '61.2', '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, 'Unido al punto 20.3 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'd3911b1e-7098-40de-b4f5-ecac6153f565'::uuid, '642b8f63-c1cc-4bc6-8741-86982a6c56d2'::uuid, '21.1', 1, '60.1', 'd56419e3-16b8-43b8-9d53-4a4179d60f87'::uuid, null, null, null, null),
    ('pasa', 'd8149018-493c-470d-b39f-dcaf5e6cc3d3'::uuid, '642b8f63-c1cc-4bc6-8741-86982a6c56d2'::uuid, '21.2', 2, '60.3', 'd56419e3-16b8-43b8-9d53-4a4179d60f87'::uuid, null, null, null, null),
    ('pasa', '1770b3b5-185e-4e32-8599-f05b5d25cb63'::uuid, '5df0d45d-7b71-486f-9799-7038cdb5ebb5'::uuid, '22.1', 1, '61.4', '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, null, null, null, null),
    ('queda', 'a9f56d2a-f857-4ed6-91d4-b2d2060c2e45'::uuid, '2e4a634d-1179-4663-a7ac-b278f7674b17'::uuid, '23.1', 1, '41.1', '2e4a634d-1179-4663-a7ac-b278f7674b17'::uuid, null, null, null, null),
    ('une', '5f6ccc90-1598-4e7e-9267-e4eabe456181'::uuid, null::uuid, null, null, '40.1', '945135d4-edb0-4b36-af8f-0f7c1e1dab41'::uuid, 'Unido al punto 23.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '33d9f853-47d4-4271-99e0-42cd51571306'::uuid, '2e4a634d-1179-4663-a7ac-b278f7674b17'::uuid, '23.2', 2, '33.2', '3f10f490-ad20-441a-93c7-2e46875feca8'::uuid, null, null, null, null),
    ('pasa', '6aa26cef-10b1-4bf8-8e06-be6dd6861bcb'::uuid, '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.1', 1, '39.1', '3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, null, null, null, null),
    ('pasa', '4ff0186a-fcd4-4b93-a5d4-a9c8f2193aed'::uuid, '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.2', 2, '40.2', '945135d4-edb0-4b36-af8f-0f7c1e1dab41'::uuid, null, null, null, null),
    ('une', 'd28f2e8f-5470-45e1-bf28-ef072e28c003'::uuid, null::uuid, null, null, '38.2', '569afaf1-d580-4bb0-8eca-e54abca52319'::uuid, 'Unido al punto 24.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', '73a87756-5159-4fa6-8bad-4ae75fa41908'::uuid, null::uuid, null, null, '39.2', '3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, 'Unido al punto 24.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', '3fedd60b-28b5-40a3-ae26-3968a5584cfb'::uuid, null::uuid, null, null, '41.2', '2e4a634d-1179-4663-a7ac-b278f7674b17'::uuid, 'Unido al punto 24.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '9eaa19cf-fa8b-4609-bfe9-121bf1498db5'::uuid, '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, '24.3', 3, '39.3', '3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, null, null, null, null),
    ('revisar', '80bce546-58d2-4eb4-b4ab-782164187420'::uuid, null::uuid, null, null, '44.2', 'ade1a71b-5940-470a-8af4-9158a2f0fe1f'::uuid, 'Para revisar (2026-12-07): Punto viejo 44.2. No queda cerca de ningún territorio de hoy (el más cercano es el 72, a 514 m).', null, null, null),
    ('pasa', '312c54c0-de69-4b59-8519-496580ee0a05'::uuid, 'ade1a71b-5940-470a-8af4-9158a2f0fe1f'::uuid, '25.1', 1, '38.3', '569afaf1-d580-4bb0-8eca-e54abca52319'::uuid, null, null, null, null),
    ('pasa', 'e49b7276-1ce4-49a2-9a90-4247d902104b'::uuid, '08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, '26.1', 1, '42.1', '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, null, null, null, null),
    ('une', '9ea030d1-7e19-4ea9-ac86-4685c4f155b4'::uuid, null::uuid, null, null, '37.2', '08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, 'Unido al punto 26.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', 'f4d4d841-d7cf-4dc9-aac3-4d9761d42e21'::uuid, null::uuid, null, null, '36.2', '940304c9-face-4f7f-bc15-fcd5c404cc04'::uuid, 'Unido al punto 26.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'a6eb2f30-092a-4c8a-9fe9-2482c7bf3b33'::uuid, '08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, '26.2', 2, '42.3', '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, null, null, null, null),
    ('pasa', 'f3347e73-32d6-4322-b90c-b0d83fdea9b1'::uuid, 'e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, '27.1', 1, '42.2', '8ea35308-7a5c-4325-8d8b-e7f9035eacc1'::uuid, null, null, null, null),
    ('une', '35270150-9f54-42ca-b337-6ce4e96c8a08'::uuid, null::uuid, null, null, '41.3', '2e4a634d-1179-4663-a7ac-b278f7674b17'::uuid, 'Unido al punto 27.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '05f38876-21f8-41ed-a816-45cebec23a95'::uuid, 'f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, '28.1', 1, '40.3', '945135d4-edb0-4b36-af8f-0f7c1e1dab41'::uuid, null, null, null, null),
    ('pasa', 'b9225c52-f593-40c6-a16f-3aedc542cca3'::uuid, '3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, '29.1', 1, '36.1', '940304c9-face-4f7f-bc15-fcd5c404cc04'::uuid, null, null, null, null),
    ('pasa', '2505c2c7-351b-4bbf-9784-61e7037a42fa'::uuid, '3f47eae2-89c8-4e67-9959-67330f8ffaba'::uuid, '29.2', 2, '34.2', 'b4d8b115-59b6-4c64-b33e-ce413fcebab9'::uuid, null, null, null, null),
    ('pasa', 'ab067df1-73fa-4e78-beac-9e2a377631b9'::uuid, '945135d4-edb0-4b36-af8f-0f7c1e1dab41'::uuid, '30.1', 1, '38.1', '569afaf1-d580-4bb0-8eca-e54abca52319'::uuid, null, null, null, null),
    ('une', '38e866b5-4434-4adf-8ab4-90c931336571'::uuid, null::uuid, null, null, '37.3', '08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, 'Unido al punto 30.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'd9ec1921-0029-454b-a3cc-73c6aa9be8fe'::uuid, '569afaf1-d580-4bb0-8eca-e54abca52319'::uuid, '31.1', 1, '37.1', '08ccb375-1068-471f-9c9a-5cd34638d576'::uuid, null, null, null, null),
    ('pasa', '895f7829-a219-4de4-ac4e-b77c3bee6f46'::uuid, '940304c9-face-4f7f-bc15-fcd5c404cc04'::uuid, '32.1', 1, '34.1', 'b4d8b115-59b6-4c64-b33e-ce413fcebab9'::uuid, null, null, null, null),
    ('pasa', '35c41c99-dd8b-434c-ae88-f2f02e4f94ed'::uuid, '940304c9-face-4f7f-bc15-fcd5c404cc04'::uuid, '32.2', 2, '34.3', 'b4d8b115-59b6-4c64-b33e-ce413fcebab9'::uuid, null, null, null, null),
    ('queda', '05b0bdef-53ba-4339-87fd-cab8aa812ee4'::uuid, 'cb25978c-b2d0-4126-b482-21b000474d98'::uuid, '33.1', 1, '35.1', 'cb25978c-b2d0-4126-b482-21b000474d98'::uuid, null, null, null, null),
    ('pasa', '6ee95bd6-4868-49c0-8734-fff23f0b10be'::uuid, 'cb25978c-b2d0-4126-b482-21b000474d98'::uuid, '33.2', 2, '32.1', '3e1a4004-9190-4977-a30d-5daf8f2b11d2'::uuid, null, null, null, null),
    ('pasa', '1ce52e4c-6eda-4813-8a2a-f7562b5de8fd'::uuid, 'cb25978c-b2d0-4126-b482-21b000474d98'::uuid, '33.3', 3, '32.3', '3e1a4004-9190-4977-a30d-5daf8f2b11d2'::uuid, null, null, null, null),
    ('nuevo', null::uuid, 'b4d8b115-59b6-4c64-b33e-ce413fcebab9'::uuid, '34.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Salvador María del Carril y Gendarme La Fuente', -31.53312, -68.590494),
    ('nuevo', null::uuid, 'b4d8b115-59b6-4c64-b33e-ce413fcebab9'::uuid, '34.2', 2, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Avenida José Ignacio de la Roza y Malvinas Argentinas', -31.538716, -68.58977),
    ('queda', '2d3174f2-53ae-4e08-800e-3e2d59112a0f'::uuid, '3f10f490-ad20-441a-93c7-2e46875feca8'::uuid, '35.1', 1, '33.1', '3f10f490-ad20-441a-93c7-2e46875feca8'::uuid, null, null, null, null),
    ('pasa', '77b69147-dc73-444f-8df3-9dd7f2679a05'::uuid, '3f10f490-ad20-441a-93c7-2e46875feca8'::uuid, '35.2', 2, '31.3', '6abb3a91-85b3-401b-8d21-c8ec78b407f5'::uuid, null, null, null, null),
    ('pasa', 'a110a82f-bf52-404c-98e6-39f6f4063db4'::uuid, '3f10f490-ad20-441a-93c7-2e46875feca8'::uuid, '35.3', 3, '31.2', '6abb3a91-85b3-401b-8d21-c8ec78b407f5'::uuid, null, null, null, null),
    ('queda', '991242c8-43da-4db2-b3bb-5b7c43799bc0'::uuid, 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, '36.1', 1, '30.2', 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, null, null, null, null),
    ('pasa', '8e15aef2-4ec0-41d2-885b-bd4ed3778354'::uuid, 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, '36.2', 2, '28.1', 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, null, null, null, null),
    ('pasa', '2158c020-8bde-4d7b-aacc-92c32d5a48db'::uuid, 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, '36.3', 3, '45.1', 'e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, null, null, null, null),
    ('une', '1720513e-04d3-4bfd-8a84-7d88e393a597'::uuid, null::uuid, null, null, '45.3', 'e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, 'Unido al punto 36.3 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '95bf8e3b-1221-4d46-8652-8f22bf3981ee'::uuid, 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, '36.4', 4, '28.3', 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, null, null, null, null),
    ('pasa', '07c2e93a-14e2-49b7-9167-0151f5012f79'::uuid, '6abb3a91-85b3-401b-8d21-c8ec78b407f5'::uuid, '37.1', 1, '29.1', '6b34bbc6-e2a8-4f15-9018-335233139b82'::uuid, null, null, null, null),
    ('pasa', '41cd30de-fccc-4a23-8563-2800a77e76a9'::uuid, '6abb3a91-85b3-401b-8d21-c8ec78b407f5'::uuid, '37.2', 2, '28.2', 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, null, null, null, null),
    ('une', 'dd10fe07-176e-4777-a626-ab38f7a366eb'::uuid, null::uuid, null, null, '29.2', '6b34bbc6-e2a8-4f15-9018-335233139b82'::uuid, 'Unido al punto 37.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '07df4c32-fc40-4d47-84cc-128e9298443c'::uuid, '6b34bbc6-e2a8-4f15-9018-335233139b82'::uuid, '38.1', 1, '27.1', '189d37f3-c5fc-4998-99e5-d55df3db2af9'::uuid, null, null, null, null),
    ('pasa', '39d27c2d-869c-4aec-b615-2451279b81d4'::uuid, '6b34bbc6-e2a8-4f15-9018-335233139b82'::uuid, '38.2', 2, '27.2', '189d37f3-c5fc-4998-99e5-d55df3db2af9'::uuid, null, null, null, null),
    ('pasa', 'eeaec723-36cd-43d6-9270-071b4e07ddc7'::uuid, 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, '39.1', 1, '26.2', '819174cf-dd1c-4eb3-b0fb-705b220ffa11'::uuid, null, null, null, null),
    ('pasa', '0db21013-15e2-4bdd-840d-9a505c99c946'::uuid, 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, '39.2', 2, '26.1', '819174cf-dd1c-4eb3-b0fb-705b220ffa11'::uuid, null, null, null, null),
    ('une', '1379c5a9-ff99-4ff9-8018-a500b94df573'::uuid, null::uuid, null, null, '25.2', 'f8e66d85-20ee-4740-80d9-e64f1d514154'::uuid, 'Unido al punto 39.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'a821ddca-371f-45c3-ae6c-f7bfee6e160a'::uuid, 'd89118c6-84f4-4915-b14e-d283104d714f'::uuid, '39.3', 3, '26.3', '819174cf-dd1c-4eb3-b0fb-705b220ffa11'::uuid, null, null, null, null),
    ('pasa', '13886db9-95b3-45ac-94ac-1d545dc68d23'::uuid, '189d37f3-c5fc-4998-99e5-d55df3db2af9'::uuid, '40.1', 1, '25.1', 'f8e66d85-20ee-4740-80d9-e64f1d514154'::uuid, null, null, null, null),
    ('pasa', '304209a1-c648-41e4-b54a-b06735f23ba1'::uuid, '819174cf-dd1c-4eb3-b0fb-705b220ffa11'::uuid, '41.1', 1, '24.2', '7694925a-5676-48a0-aeb8-714472829425'::uuid, null, null, null, null),
    ('pasa', '17a7ae8b-46dd-4422-b5fe-88f8ae85f7e3'::uuid, '3e1a4004-9190-4977-a30d-5daf8f2b11d2'::uuid, '42.1', 1, '30.1', 'ae921bfd-393d-4df9-87df-7efc936a10f9'::uuid, null, null, null, null),
    ('une', 'b24c80af-ba25-497f-b5ed-2d3af82ed124'::uuid, null::uuid, null, null, '31.1', '6abb3a91-85b3-401b-8d21-c8ec78b407f5'::uuid, 'Unido al punto 42.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', '15ea1580-9207-4c2d-8e75-2fce542acdd8'::uuid, 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, '43.1', 1, '19.1', 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, null, null, null, null),
    ('queda', 'fd0c4879-b0eb-4547-83e4-c3baea997918'::uuid, 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, '43.2', 2, '19.2', 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, null, null, null, null),
    ('queda', 'faa8602a-1793-4f71-bbff-6a04b580e167'::uuid, 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, '43.3', 3, '19.3', 'c9e800ec-72de-41b2-b6b1-c7ce4b0f0317'::uuid, null, null, null, null),
    ('queda', '9907552b-8b00-4aca-92da-0b96cdebfba7'::uuid, '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, '44.1', 1, '18.1', '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, null, null, null, null),
    ('queda', 'dfa712f6-b42f-42ae-bd52-f9cd9befc0bc'::uuid, '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, '44.2', 2, '18.2', '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, null, null, null, null),
    ('queda', 'c8f59b2a-005a-4563-ad9d-e4ae5900ecac'::uuid, '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, '44.3', 3, '18.3', '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, null, null, null, null),
    ('queda', '4f5c0f74-c0f9-4bed-b5ab-adddf7fd5ce0'::uuid, '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, '44.4', 4, '18.4', '479089a0-9c6e-4cc6-b47a-72930ef6b19e'::uuid, null, null, null, null),
    ('queda', '80257ec6-6756-4f9d-a920-2d5eac8cdcb0'::uuid, 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, '45.1', 1, '17.1', 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, null, null, null, null),
    ('queda', '1d237ef7-522e-4dfb-a60d-fecf6111c9f4'::uuid, 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, '45.2', 2, '17.2', 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, null, null, null, null),
    ('queda', '9f2103cb-eb03-4b3d-9b1d-358e4544a6f6'::uuid, 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, '45.3', 3, '17.3', 'c97e6776-931d-4220-a233-8d0878f4faec'::uuid, null, null, null, null),
    ('queda', '79c0bb2e-1570-4af0-b7ba-c7a1debaab07'::uuid, '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, '46.1', 1, '16.1', '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, null, null, null, null),
    ('queda', 'd194c9e6-206b-4d6e-86a8-f33df23a6fce'::uuid, '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, '46.2', 2, '16.2', '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, null, null, null, null),
    ('queda', 'd6c5d49a-ad70-4f42-8742-76514e131e84'::uuid, '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, '46.3', 3, '16.3', '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, null, null, null, null),
    ('queda', 'ea314174-7388-4094-858e-fdf61e5e3591'::uuid, '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, '46.4', 4, '16.4', '49d008c6-e48d-4c9d-a493-9ee303f32808'::uuid, null, null, null, null),
    ('queda', 'f2393d06-3b21-419a-a2a2-752fad0a8781'::uuid, '411987e0-90d9-460d-825a-6ea971be442c'::uuid, '47.1', 1, '15.1', '411987e0-90d9-460d-825a-6ea971be442c'::uuid, null, null, null, null),
    ('queda', '8bc02ab1-789b-4ace-85d9-57b76fd0e2ab'::uuid, '411987e0-90d9-460d-825a-6ea971be442c'::uuid, '47.2', 2, '15.2', '411987e0-90d9-460d-825a-6ea971be442c'::uuid, null, null, null, null),
    ('queda', '954ea0c1-458e-4f9a-8c2c-aa8569730c8f'::uuid, '411987e0-90d9-460d-825a-6ea971be442c'::uuid, '47.3', 3, '15.3', '411987e0-90d9-460d-825a-6ea971be442c'::uuid, null, null, null, null),
    ('queda', '02bfc253-77d6-431d-aade-85d7eaa9fe74'::uuid, 'ae283d61-7b5e-45bc-8d1c-b965d202540d'::uuid, '48.1', 1, '14.1', 'ae283d61-7b5e-45bc-8d1c-b965d202540d'::uuid, null, null, null, null),
    ('queda', '9a6faf3a-1a6f-4342-ad98-089ca2585667'::uuid, 'ae283d61-7b5e-45bc-8d1c-b965d202540d'::uuid, '48.2', 2, '14.2', 'ae283d61-7b5e-45bc-8d1c-b965d202540d'::uuid, null, null, null, null),
    ('queda', '341496bb-f9c1-4c5f-8c33-a99a46f07879'::uuid, '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, '49.1', 1, '6.1', '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, null, null, null, null),
    ('queda', '71e53441-3200-4ba8-83e7-21af36487020'::uuid, '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, '49.2', 2, '6.3', '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, null, null, null, null),
    ('queda', '45cb9909-289a-4c65-bb13-47cc45cbfe2e'::uuid, '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, '49.3', 3, '6.4', '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, null, null, null, null),
    ('queda', '52eb13a6-7dcc-4b0b-ac13-81e54df07b9a'::uuid, '3b3b4b50-a3dd-428d-9c58-acd082ec99e6'::uuid, '50.1', 1, '5.1', '3b3b4b50-a3dd-428d-9c58-acd082ec99e6'::uuid, null, null, null, null),
    ('queda', '501517e9-8246-46f8-81d8-1c4e6c3f04ce'::uuid, '3b3b4b50-a3dd-428d-9c58-acd082ec99e6'::uuid, '50.2', 2, '5.2', '3b3b4b50-a3dd-428d-9c58-acd082ec99e6'::uuid, null, null, null, null),
    ('revisar', '49babd8c-82a4-4f80-998b-9bbd75626ac5'::uuid, null::uuid, null, null, '4.2', 'cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, 'Para revisar (2026-12-07): Punto viejo 4.2 sin coordenadas: hay que marcarlo en el mapa.', null, null, null),
    ('queda', 'c4ae725f-c889-46cc-8311-d0d8119cc45e'::uuid, 'cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, '51.1', 1, '4.1', 'cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, null, null, null, null),
    ('queda', '8e7b9286-05d2-45c1-803a-ee83a7f056eb'::uuid, 'cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, '51.2', 2, '4.3', 'cd66cc0c-b041-4ea6-a0d5-8ae542dacd0e'::uuid, null, null, null, null),
    ('queda', 'd1876ddd-8534-4888-a208-03e9bf31c8e4'::uuid, '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, '52.1', 1, '3.1', '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, null, null, null, null),
    ('queda', '2474e3df-60c5-4698-9e33-619e2e60aa05'::uuid, '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, '52.2', 2, '3.2', '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, null, null, null, null),
    ('queda', '90deed5e-834c-415d-b964-73735e979420'::uuid, '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, '52.3', 3, '3.3', '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, null, null, null, null),
    ('queda', 'b0fa23c1-5dc3-473a-9356-f7e713d1dccb'::uuid, '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, '52.4', 4, '3.4', '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, null, null, null, null),
    ('une', 'f2664b15-f937-437c-89ad-149cf90d60ba'::uuid, null::uuid, null, null, '2.2', '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, 'Unido al punto 52.4 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '30329b44-a2d4-40dc-be8f-a16c4a42b6e2'::uuid, '14ca880b-b2b9-4d14-9ccf-f17d8ffee7f8'::uuid, '52.5', 5, '6.2', '7ab5e747-9934-4a79-aaa0-8ba8d2a3d4ec'::uuid, null, null, null, null),
    ('queda', '5dedd925-8620-4132-a3ff-90e8283814bf'::uuid, '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, '53.1', 1, '1.1', '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, null, null, null, null),
    ('queda', '9faf2aea-9231-46be-9b87-ffb329065d7b'::uuid, '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, '53.2', 2, '1.2', '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, null, null, null, null),
    ('queda', 'fb40e4e6-c2b6-4202-9940-92af7e0e5d6c'::uuid, '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, '53.3', 3, '1.4', '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, null, null, null, null),
    ('pasa', 'e03d116e-219b-4734-8670-218feedcbc19'::uuid, '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, '53.4', 4, '62.1', '4aef6eda-bd27-4f8f-b511-09d17808e7e5'::uuid, null, null, null, null),
    ('une', '279f7303-0a4b-4fd0-8f79-75a1730a1cc9'::uuid, null::uuid, null, null, '1.3', '5044e469-6920-4d35-af9c-0c282d4ab0df'::uuid, 'Unido al punto 53.4 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', 'db14ab8a-5c94-4abd-a587-010e4dd51064'::uuid, '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, '54.1', 1, '2.1', '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, null, null, null, null),
    ('queda', '946930d6-7f38-4265-a50c-60d4f489d2d8'::uuid, '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, '54.2', 2, '2.4', '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, null, null, null, null),
    ('pasa', 'cdf6acce-fe15-4b63-b7e3-19e234e5478d'::uuid, '74e4ac11-5ac9-4035-b19c-fa54ceaf1e04'::uuid, '55.1', 1, '63.1', '270edb85-ce10-4438-aa7d-3a38be1bff09'::uuid, null, null, null, null),
    ('pasa', '39743e9c-aaef-4a1a-993f-a1b9f516c86e'::uuid, '34b53d3f-51c2-4aec-bd70-89fcdb8a5b3c'::uuid, '56.1', 1, '63.2', '270edb85-ce10-4438-aa7d-3a38be1bff09'::uuid, null, null, null, null),
    ('une', '830d1ecc-e3c2-4c43-a7ef-95b63fa51715'::uuid, null::uuid, null, null, '62.2', '4aef6eda-bd27-4f8f-b511-09d17808e7e5'::uuid, 'Unido al punto 56.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'dc81b070-a6cb-491d-a526-e9ce00200bf2'::uuid, '34b53d3f-51c2-4aec-bd70-89fcdb8a5b3c'::uuid, '56.2', 2, '2.3', '14c68d9f-59d4-406a-b2fd-015969c8643a'::uuid, null, null, null, null),
    ('pasa', 'dd9f329b-3ff7-4d1b-acab-13a54ee9c6ab'::uuid, 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, '57.1', 1, '56.1', '561816fd-2980-43bc-aaf8-b41ccec6da84'::uuid, null, null, null, null),
    ('une', '519d7ac3-ded1-446a-ba8a-846fb4d19fe9'::uuid, null::uuid, null, null, '57.1', '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, 'Unido al punto 57.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '18fa4487-ca1a-4663-ba07-43646072274f'::uuid, 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, '57.2', 2, '55.2', '3f79abd9-b69f-47c0-bfba-46827aa7677c'::uuid, null, null, null, null),
    ('pasa', 'a2177602-e9ac-4fbb-9246-a6591d3dccf0'::uuid, 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, '57.3', 3, '57.3', '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, null, null, null, null),
    ('pasa', '9b8d04e1-50a0-41f4-9939-0a6f12e8e0d5'::uuid, 'a49c7462-c0ab-4e39-a1e1-dda1355d94f7'::uuid, '57.4', 4, '57.4', '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, null, null, null, null),
    ('pasa', '0f0fecd7-5c2e-420d-addc-3864708a4600'::uuid, '133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, '58.1', 1, '51.2', 'd07624ed-0968-4a0d-9847-a4b08962d644'::uuid, null, null, null, null),
    ('une', '143847b2-8524-480a-9e36-25a2a11889c9'::uuid, null::uuid, null, null, '50.2', '1e090931-8ef5-48f4-ae7c-2447a3d588ee'::uuid, 'Unido al punto 58.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '6f822ebf-a92f-4354-89f6-b243aca88b9d'::uuid, '133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, '58.2', 2, '50.3', '1e090931-8ef5-48f4-ae7c-2447a3d588ee'::uuid, null, null, null, null),
    ('pasa', 'ff34cc38-f5f6-4879-ba0a-ed9c2d8a2441'::uuid, '03d953c9-7312-4fbc-a294-358acfc7a2e9'::uuid, '59.1', 1, '58.3', '133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, null, null, null, null),
    ('pasa', '6d31b1a7-446b-401d-b496-99b840320f5e'::uuid, 'a2f31b06-fcf6-4e10-836f-7f5a8c21cc6a'::uuid, '60.1', 1, '58.1', '133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, null, null, null, null),
    ('pasa', '5371eacc-326b-443d-8c08-a2e779d099fd'::uuid, 'f4113bce-f482-4ea5-acd3-f2dbbe60496a'::uuid, '61.1', 1, '51.1', 'd07624ed-0968-4a0d-9847-a4b08962d644'::uuid, null, null, null, null),
    ('pasa', '116e13a8-7dfd-4355-8279-53f1228fa94d'::uuid, '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, '62.1', 1, '59.1', 'f4113bce-f482-4ea5-acd3-f2dbbe60496a'::uuid, null, null, null, null),
    ('une', '1a35d99a-b7ee-450b-b766-655490ac1a31'::uuid, null::uuid, null, null, '57.2', '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, 'Unido al punto 62.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '63abb177-04cd-44f8-98a6-392619813358'::uuid, '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, '62.2', 2, '58.2', '133cce3f-12df-4528-997a-fa20775ee9ba'::uuid, null, null, null, null),
    ('une', '03751050-5493-4859-a149-4e01ec8f6ffc'::uuid, null::uuid, null, null, '59.3', 'f4113bce-f482-4ea5-acd3-f2dbbe60496a'::uuid, 'Unido al punto 62.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '1f7839ca-8db5-423a-9bbf-7eb699ff4784'::uuid, '833bbdc7-6775-49ca-bbf1-22a63bf6c65e'::uuid, '62.3', 3, '59.2', 'f4113bce-f482-4ea5-acd3-f2dbbe60496a'::uuid, null, null, null, null),
    ('nuevo', null::uuid, '270edb85-ce10-4438-aa7d-3a38be1bff09'::uuid, '63.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Talcahuano y Las Lilas', -31.524763, -68.576287),
    ('nuevo', null::uuid, 'f7b5a333-fc98-40c8-a660-b69f26b6b254'::uuid, '64.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Manuel José Zavalla y Yapeyú', -31.527176, -68.577932),
    ('nuevo', null::uuid, 'f7b5a333-fc98-40c8-a660-b69f26b6b254'::uuid, '64.2', 2, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Talcahuano y Libertad', -31.524746, -68.575669),
    ('pasa', 'e428510a-ad4f-41b0-a1e8-6e3409689a52'::uuid, '4aef6eda-bd27-4f8f-b511-09d17808e7e5'::uuid, '65.1', 1, '52.1', 'ce317a85-25e4-48ee-a61e-d25aa9c716b5'::uuid, null, null, null, null),
    ('une', 'dad5b345-71cb-4202-9e59-40d361bd9c18'::uuid, null::uuid, null, null, '55.1', '3f79abd9-b69f-47c0-bfba-46827aa7677c'::uuid, 'Unido al punto 65.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', 'b5f2120c-1956-43e6-a46c-80388f4d12e1'::uuid, null::uuid, null, null, '56.2', '561816fd-2980-43bc-aaf8-b41ccec6da84'::uuid, 'Unido al punto 65.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('une', 'd0070a9e-0ec0-4c40-a92d-f4cf12d8a18f'::uuid, null::uuid, null, null, '54.3', '1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, 'Unido al punto 65.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'a3dced99-a59b-4878-94d3-b39b6872c8be'::uuid, '4aef6eda-bd27-4f8f-b511-09d17808e7e5'::uuid, '65.2', 2, '54.2', '1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, null, null, null, null),
    ('pasa', '258ebc3f-d2f7-423d-815b-2878755aa083'::uuid, '4aef6eda-bd27-4f8f-b511-09d17808e7e5'::uuid, '65.3', 3, '52.3', 'ce317a85-25e4-48ee-a61e-d25aa9c716b5'::uuid, null, null, null, null),
    ('pasa', 'a48a793f-57bd-449f-84e8-e9f7e61edc4f'::uuid, '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, '66.1', 1, '54.1', '1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, null, null, null, null),
    ('une', '9d09b4ba-095b-4f64-ba9f-1fe7dadbd87f'::uuid, null::uuid, null, null, '53.2', '5d6d3991-8651-48ad-beda-275257104539'::uuid, 'Unido al punto 66.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', 'c2784ab3-ee4e-43a7-a26f-450c3b2fc2cf'::uuid, '2e3e1d05-c703-4490-827d-fb4c152d18b0'::uuid, '66.2', 2, '53.1', '5d6d3991-8651-48ad-beda-275257104539'::uuid, null, null, null, null),
    ('pasa', '63256bd6-c2d1-48df-9323-4416ea58b939'::uuid, 'd56419e3-16b8-43b8-9d53-4a4179d60f87'::uuid, '67.1', 1, '50.1', '1e090931-8ef5-48f4-ae7c-2447a3d588ee'::uuid, null, null, null, null),
    ('pasa', 'a5723a7e-064d-4137-8f35-ae49103f6412'::uuid, 'd56419e3-16b8-43b8-9d53-4a4179d60f87'::uuid, '67.2', 2, '52.2', 'ce317a85-25e4-48ee-a61e-d25aa9c716b5'::uuid, null, null, null, null),
    ('pasa', '1e675ed3-25d0-4546-9cc4-14da2b789ae4'::uuid, '5d6d3991-8651-48ad-beda-275257104539'::uuid, '68.1', 1, '46.1', '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, null, null, null, null),
    ('nuevo', null::uuid, 'ce317a85-25e4-48ee-a61e-d25aa9c716b5'::uuid, '69.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Sanidad Argentina y Carlos Ulrrico Cesco', -31.520501, -68.586865),
    ('pasa', '631ab5bf-606c-44a3-b710-afd313694dd8'::uuid, '561816fd-2980-43bc-aaf8-b41ccec6da84'::uuid, '70.1', 1, '48.2', 'b011e404-ad10-4eab-a8f0-55402a946e94'::uuid, null, null, null, null),
    ('une', '7d6d48be-6fe8-4dea-b536-801d7be53324'::uuid, null::uuid, null, null, '49.2', '2304c4da-0789-4fd8-a361-f8291b890751'::uuid, 'Unido al punto 70.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '71b16e93-ca38-4da7-af4a-18ae4f19061b'::uuid, '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, '71.1', 1, '49.1', '2304c4da-0789-4fd8-a361-f8291b890751'::uuid, null, null, null, null),
    ('pasa', '647041ed-dacd-4190-9e7e-99e8565c12b1'::uuid, '94b5780c-e1e9-49b3-a01c-99a91344c975'::uuid, '71.2', 2, '49.3', '2304c4da-0789-4fd8-a361-f8291b890751'::uuid, null, null, null, null),
    ('pasa', 'f2727f36-aca9-4bc8-ba7a-eae249625d4a'::uuid, '3f79abd9-b69f-47c0-bfba-46827aa7677c'::uuid, '72.1', 1, '48.1', 'b011e404-ad10-4eab-a8f0-55402a946e94'::uuid, null, null, null, null),
    ('nuevo', null::uuid, '1cbbc293-1978-4bd0-9740-a8cce0ae5aff'::uuid, '73.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Penitentes y Mercedario', -31.51909, -68.58986),
    ('nuevo', null::uuid, 'd07624ed-0968-4a0d-9847-a4b08962d644'::uuid, '74.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Santo Domingo y Doctor Jorge Oliva', -31.522539, -68.592684),
    ('pasa', 'be956e82-acd8-45c3-88f2-9c9025e01fe6'::uuid, '1e090931-8ef5-48f4-ae7c-2447a3d588ee'::uuid, '75.1', 1, '44.1', 'ade1a71b-5940-470a-8af4-9158a2f0fe1f'::uuid, null, null, null, null),
    ('une', '17f0127b-dca8-487c-b3df-1917e048295e'::uuid, null::uuid, null, null, '46.3', '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, 'Unido al punto 75.1 el 2026-12-07 (misma esquina).', null, null, null),
    ('pasa', '06130382-7c86-4ef1-86c5-8a44f9a21c7d'::uuid, '1e090931-8ef5-48f4-ae7c-2447a3d588ee'::uuid, '75.2', 2, '46.2', '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, null, null, null, null),
    ('une', 'f6ba814d-84d4-4f37-abae-d41b2a70984b'::uuid, null::uuid, null, null, '47.3', '63ea2676-0610-4116-81be-a091b78ce437'::uuid, 'Unido al punto 75.2 el 2026-12-07 (misma esquina).', null, null, null),
    ('queda', '1674a99c-4b23-42cd-ac1f-89dd5d2314d3'::uuid, '63ea2676-0610-4116-81be-a091b78ce437'::uuid, '76.1', 1, '47.1', '63ea2676-0610-4116-81be-a091b78ce437'::uuid, null, null, null, null),
    ('queda', 'f7b065f6-874e-49c5-9b5c-61bc8a75bb51'::uuid, '63ea2676-0610-4116-81be-a091b78ce437'::uuid, '76.2', 2, '47.2', '63ea2676-0610-4116-81be-a091b78ce437'::uuid, null, null, null, null),
    ('pasa', 'd96c6594-ac7d-4ef1-a9cc-f7a056320c21'::uuid, '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, '77.1', 1, '43.1', 'f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, null, null, null, null),
    ('pasa', '77406785-d075-4043-afc1-654059d65a34'::uuid, '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, '77.2', 2, '43.2', 'f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, null, null, null, null),
    ('pasa', 'fd43bdbf-ba30-4d29-b744-14864c92c1d0'::uuid, '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, '77.3', 3, '43.3', 'f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, null, null, null, null),
    ('pasa', '6eda926c-9af7-45e1-a744-682834d2d349'::uuid, '6ca43845-5752-476a-8e52-a8b94e015b8f'::uuid, '77.4', 4, '43.4', 'f0670291-5520-4adf-a6c7-0a84361ba892'::uuid, null, null, null, null),
    ('pasa', '1cdf5c78-7de6-4db9-85d2-c05f2518a53a'::uuid, 'b011e404-ad10-4eab-a8f0-55402a946e94'::uuid, '78.1', 1, '45.2', 'e4e8c9e1-b0ce-4fbe-ac2f-cdd1164bdeab'::uuid, null, null, null, null),
    ('nuevo', null::uuid, '2304c4da-0789-4fd8-a361-f8291b890751'::uuid, '79.1', 1, null, null::uuid, 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.', 'Avenida Libertador General San Martín y Boulogne Sur Mer', -31.52929, -68.587739);

create temp table _res (k text, v text) on commit drop;

do $carga$
declare
  v_total int;
  v_ok int;
  v_malas int;
  v_cambiadas int;
  v_pasadas int;
  v_desactivadas int;
  v_insertadas int;
  v_dupes int;
  v_sin_punto int;
  v_filas_antes int;
  v_filas_despues int;
begin
  select count(*) into v_total from _plan;
  if v_total <> 201 then
    raise exception 'CARGA ABORTADA: el plan trae % filas y se esperaban 201.', v_total;
  end if;

  -- ¿Ya aplicada?
  select count(*) into v_ok
    from _plan pl
    join public.puntos_encuentro p on (
         (pl.accion in ('queda', 'pasa') and p.id = pl.id and p.codigo = pl.codigo and p.orden = pl.orden
            and p.territory_id = pl.territory_id and p.activo)
      or (pl.accion in ('une', 'revisar') and p.id = pl.id and not p.activo and p.codigo is null and p.orden is null)
      or (pl.accion = 'nuevo' and p.codigo = pl.codigo and p.orden = pl.orden and p.territory_id = pl.territory_id and p.activo)
    );
  if v_ok = v_total then
    insert into _res values ('estado', 'YA APLICADA: no se cambió nada');
    raise notice 'La carga ya estaba aplicada; no se cambió nada.';
    return;
  end if;

  -- Candado: lo que se va a tocar tiene que estar como se vio.
  select count(*) into v_malas
    from _plan pl
    where pl.accion <> 'nuevo'
      and not exists (
        select 1 from public.puntos_encuentro p
         where p.id = pl.id and p.codigo is not distinct from pl.codigo_viejo and p.territory_id is not distinct from pl.territory_viejo);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % puntos no existen o ya no tienen el código y el territorio viejos esperados.', v_malas;
  end if;
  select count(*) into v_malas
    from _plan pl join public.puntos_encuentro p on p.codigo = pl.codigo
    where pl.accion = 'nuevo'
      and not exists (select 1 from _plan q where q.id = p.id and q.accion <> 'nuevo');  -- los que se vacían no cuentan
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos nuevos ya los usa otro punto que no se toca.', v_malas;
  end if;

  select count(*) into v_filas_antes from public.puntos_encuentro;

  -- Cuántos cambian de verdad (antes de tocar nada).
  select count(*) filter (where p.codigo is distinct from pl.codigo or p.orden is distinct from pl.orden
                             or p.territory_id is distinct from pl.territory_id),
         count(*) filter (where p.territory_id is distinct from pl.territory_id)
    into v_cambiadas, v_pasadas
    from _plan pl join public.puntos_encuentro p on p.id = pl.id
   where pl.accion in ('queda', 'pasa');
  select count(*) into v_desactivadas
    from _plan pl join public.puntos_encuentro p on p.id = pl.id
   where pl.accion in ('une', 'revisar') and p.activo;

  -- 1. Primero se vacían codigo y orden de todo lo que cambia (el código es único).
  update public.puntos_encuentro p set codigo = null, orden = null
    from _plan pl where p.id = pl.id and pl.accion <> 'nuevo';

  -- 2. Los que quedan y los que se pasan.
  update public.puntos_encuentro p
     set territory_id = pl.territory_id, codigo = pl.codigo, orden = pl.orden
    from _plan pl where p.id = pl.id and pl.accion in ('queda', 'pasa');

  -- 3. Juntados: quedan inactivos y con la nota.
  update public.puntos_encuentro p
     set activo = false, notas = concat_ws(E'\n', nullif(btrim(p.notas), ''), pl.nota)
    from _plan pl where p.id = pl.id and pl.accion = 'une';

  -- 4. Para revisar que ya existen.
  update public.puntos_encuentro p
     set activo = false, notas = concat_ws(E'\n', nullif(btrim(p.notas), ''), pl.nota)
    from _plan pl where p.id = pl.id and pl.accion = 'revisar';

  -- 5. Nuevos.
  insert into public.puntos_encuentro (nombre, lat, lng, territory_id, activo, notas, codigo, orden, tipo, origen, gps_origen)
    select pl.nombre, pl.lat, pl.lng, pl.territory_id, true, pl.nota, pl.codigo, pl.orden, 'territorial', 'app', 'manual'
      from _plan pl where pl.accion = 'nuevo';
  get diagnostics v_insertadas = row_count;

  -- Controles.
  select count(*) into v_dupes from (
    select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d;
  if v_dupes > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos repetidos en la tabla.', v_dupes;
  end if;

  select count(*) into v_sin_punto
    from public.territorios t
   where exists (select 1 from public.territorio_manzanas m where m.territory_id = t.id and m.vigente_hasta is null)
     and not exists (select 1 from public.puntos_encuentro p
                      where p.territory_id = t.id and p.tipo = 'territorial' and p.activo and p.codigo is not null);
  if v_sin_punto > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % territorios con manzanas vigentes quedarían sin punto activo.', v_sin_punto;
  end if;

  select count(*) into v_filas_despues from public.puntos_encuentro;
  if v_cambiadas <> 154 or v_pasadas <> 94 or v_desactivadas <> 36
     or v_insertadas <> 11 or v_filas_despues <> v_filas_antes + 11 then
    raise exception 'CARGA ABORTADA, no se cambió nada: cantidades distintas de las previstas (cambiadas % de 154, pasadas % de 94, desactivadas % de 36, insertadas % de 11).',
      v_cambiadas, v_pasadas, v_desactivadas, v_insertadas;
  end if;

  insert into _res values
    ('estado', 'APLICADA'),
    ('con_codigo_cambiado', v_cambiadas::text),
    ('pasadas_de_territorio', v_pasadas::text),
    ('desactivadas', v_desactivadas::text),
    ('insertadas', v_insertadas::text),
    ('filas_antes', v_filas_antes::text),
    ('filas_despues', v_filas_despues::text);
end
$carga$;

select k || '|' || v from _res order by k;

commit;
