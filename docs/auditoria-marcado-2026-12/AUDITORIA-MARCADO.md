# Auditoría del marcado

7 de diciembre de 2026. Rama `v2`, commit `bbcd26a`. Lo publicado es `b2644a3`: para el marcado es el mismo código (la única diferencia son las marcas `data-guia` que usa el repaso del pin, todavía sin publicar).

Esto es un informe. No cambié código, tests ni la base, y no hay commits.

**Cómo lo miré**

- Leí todo el camino de una marca: la pantalla, la barra, la cola del teléfono y la función de la base.
- Corrí los tests: 1163 de 1163 en verde.
- Leí la base en solo lectura: 319 marcas, 79 territorios, 701 manzanas, 3.100 cuadras.
- Armé 16 capturas a tamaño teléfono con la barra, los avisos y el dibujo reales del territorio 14. Son escenas armadas (no entré con una cuenta): sirven para medir y leer, no para probar que un toque funciona. Están en `/Users/macm1pro16toponly/Documents/Territorios app/output/pruebas/auditoria-marcado/`.
- Recorridos con seis hermanos simulados, de distinta edad y situación (entre ellos un conductor, un matrimonio que comparte territorio y una hermana que recibe un territorio ya marcado). No son hermanos reales: sirven para encontrar preguntas, no para medir.

**Dos datos antes de empezar**

1. **Ningún publicador marcó todavía en la calle.** Las 319 marcas son de 3 cuentas, casi todas de una sola y de noche. Solo los territorios 1, 14, 20 y 59 tienen marcas. El territorio del grupo no se usó nunca (0 filas). Estamos a tiempo de cambiar lo que haga falta sin desacostumbrar a nadie.
2. **El territorio 14 cambió hoy en producción.** Entre las 21:44 y las 21:48 (hora de San Juan) entraron 20 marcas desde la cuenta que lo tiene asignado, con origen «app del hermano». Yo solo leí. Resultado: 8 cuadras pasaron de Recorrida a «No se pudo», una sin marca pasó a «No se pudo» y una Recorrida quedó sin marca. Estaba documentado en 25 recorridas y 3 «No se pudo»; ahora tiene 16 y 12 (de 51 cuadras). El patrón (cinco marcas, cinco «Deshacer», un «Quitar» y después nueve «No se pudo» en 8 segundos) parece una prueba, y es justo lo que produce el problema n.º 1 de este informe. Si no fue a propósito, hay que devolverlo a como estaba.

---

## 1. Resumen

### Cómo funciona hoy, en diez renglones

1. Lo que se guarda es la **cuadra**: un lado de una manzana. Una manzana «marcada» son todas sus cuadras (casi siempre 4; hay 164 manzanas con otra cantidad, hasta 12).
2. Cada cuadra tiene un estado: Recorrida, No se pudo, Revisitar o sin marca.
3. El hermano entra por «Mi territorio» y toca «Marcar lo que recorrí». Se abre el mapa grande con una barra abajo: cuatro estados, dos modos (Manzana o Cuadra), «Deshacer» y «Listo».
4. Elige estado y modo (arranca en Recorrida y Manzana) y toca el mapa. **Cada toque se guarda solo, en el momento.** «Listo» no guarda: solo cierra.
5. La manzana cambia de color, aparece «✓ E» encima y abajo dice «Marcaste la manzana E», con «Deshacer», durante 12 segundos. Se pueden deshacer las últimas 5.
6. Por detrás, cada cuadra va a una cola dentro del teléfono y de ahí a la base, de a una. Sin señal quedan en el teléfono y salen cuando la app está abierta y hay señal.
7. La base no borra ni pisa: anota cada marca como un renglón nuevo y de cada cuadra muestra la última que le llegó. Para siempre: no existe la idea de «vuelta».
8. Marca el que tiene el territorio asignado (y el administrador). El territorio del grupo lo marcan el conductor, el ayudante o el superintendente.
9. Hay otra puerta: el informe de la salida. Usa la misma barra pero funciona distinto: lo tocado es un borrador y se guarda recién al final.
10. Una manzana cuenta como «hecha» cuando no le queda ninguna cuadra sin marca, aunque sean «No se pudo» o «Revisitar». Con todas hechas, la app dice «Terminaste el territorio».

### Los problemas más graves, ordenados por daño

1. **El estado queda pegado (M1).** Si marca una cuadra como «No se pudo», todo lo que toque después también queda «No se pudo», incluso si tocó «Listo» y volvió a entrar más tarde. La app no avisa. Deja datos falsos sin que nadie se entere.
2. **Dice «Guardado» cuando todavía no llegó (B1).** Sin señal, la tarjeta dice «Guardado · 4 cuadras quedan por enviar» y esa frase no cambia más. No dice qué hacer para que se envíen (abrir la app con señal). En el mapa, lo pendiente se ve igual que lo enviado.
3. **Marcar encima pisa sin avisar (M2).** Tocar una manzana en «Recorrida» convierte en recorridas sus cuadras «No se pudo» o «Revisitar», de él o de otro. El aviso dice solo «Marcaste la manzana C».
4. **Las marcas no se vencen nunca (B3).** El que recibe un territorio lo ve con todo lo del anterior. Si estaba completo, le dice «Terminaste el territorio 14» a alguien que no caminó nada, y no propone qué hacer.
5. **Si el encargado cambia el dibujo, las marcas viejas quedan dando vueltas (M5, probable).** La base las rechaza, la app lo toma como falta de señal y reintenta para siempre: «marcas sin enviar» que no se van, no deja devolver el territorio y el mapa del hermano muestra verde algo que la base no tiene.
6. **En modo Cuadra hay toques que no hacen nada y no dicen nada (M3).** Con letra «Muy grande», pantalla chica o territorio grande, la cuadra mide menos que el dedo y no hay cartel de «acercá el mapa».
7. **No sabe qué marcó ni qué significan las palabras (C2, C3, C4).** La cuadra se llama «la de arriba» o «la cuadra 3», nunca por la calle. «No se pudo» a veces es «no accesible». «Revisitar» se confunde con la revisita. Nadie dice si «no había nadie» cuenta como recorrida.
8. **La misma barra se comporta de tres maneras (C10).** En «Mi territorio» cada toque guarda y tocar de nuevo no cambia nada; en el informe de la salida nada se guarda hasta el final y tocar de nuevo desmarca. Y ahí el botón resaltado del aviso de salida es «Salir sin guardar».

**Lo que está bien** va en una línea por cosa al final de la sección 4.

---

## 2. El flujo real, paso a paso

Las rutas son dentro del repositorio. `PP` es `src/pages/PredicacionPage.tsx`.

### 2.1 Territorio propio

| Paso | Qué toca | Qué ve | Qué se guarda | Dónde |
|---|---|---|---|---|
| 1 | Pestaña «Mi territorio» | «Te faltan N manzanas del territorio 14», barra de avance «5 de 12 manzanas hechas», mapa chico, lista «Tus manzanas» (solo para leer) | Nada. Si es su territorio, se baja una copia del mapa para usar sin señal | PP:1870–1884, 2398–2420, 2453; copia PP:1274 |
| 2 | «Marcar lo que recorrí» | Mapa a pantalla completa y la barra. Arriba de la barra: «Marcando: Recorrida · la manzana entera». La pantalla no se apaga | Nada. No se reinician ni el estado ni el modo de la vez anterior | PP:1750, 878, 814, 951; `src/components/BarraDeMarcado.tsx:94` |
| 3 | (opcional) un estado: Recorrida, Revisitar, No se pudo, Quitar | Cambia el renglón «Marcando: …» y el botón queda resaltado | Nada | `src/lib/marcadoFacil.ts:19–30` |
| 4 | (opcional) un modo: Manzana o Cuadra | Cambia el mismo renglón | Nada | `src/lib/marcadoFacil.ts:32–35` |
| 5 | El mapa | La app decide qué tocó en píxeles: hasta 26 px de una manzana, hasta 34 px de una cuadra. Si quedó a menos de 4 px de diferencia entre dos, pregunta en la barra «¿la D o la E?». Si no hay nada cerca, no pasa nada | Nada todavía | PP:1476–1520; `src/lib/elegirCuadra.ts:11–12`; `src/lib/toqueCuadra.ts:21, 80–112` |
| 6 | (sigue el mismo toque) | La manzana cambia de color, aparece «✓ E» encima, el teléfono vibra y abajo dice «Marcaste la manzana E» con «Deshacer» por 12 s | Una entrada por cuadra en la cola del teléfono (4 para una manzana común). Solo las cuadras que cambian de estado; las que ya estaban así se saltean | PP:1353–1392; `src/lib/deshacerMarca.ts:43–62, 114–122`; `src/lib/coverageOutbox.ts:89–107` |
| 7 | Nada: sale solo | Con señal, nada más. Sin señal: «Sin señal · 4 marcas sin enviar». Si algo se trabó: «4 marcas sin enviar» | La cola manda una cuadra por vez a la base (unos 350 ms cada una, medido). La base anota un renglón nuevo con la hora en que llegó | `src/lib/useCoverageOutbox.ts:86–101`; `src/lib/coverageOutbox.ts:143–188`; `supabase/migrations/20261206020000_grupo_territorio.sql:470–562` |
| 8 | (si se equivocó) «Deshacer» | «Listo, quedó como estaba». Vuelve cada cuadra al estado que tenía | Otra tanda de entradas con el estado anterior. No borra: agrega | PP:1398–1420; `src/lib/deshacerMarca.ts:140` |
| 9 | «Listo» | Vuelve a «Mi territorio». En la tarjeta: «Guardado» o «Guardado · 4 cuadras quedan por enviar» | Nada nuevo. Se vacía la pila de «Deshacer» | PP:1758–1763, 1347–1350; `src/lib/marcadoFacil.ts:102–105` |
| 10 | Nada | Si no quedan cuadras sin marca: «Terminaste el territorio 14.» | Nada. La base muestra para siempre la última marca de cada cuadra | PP:1882, 2139; `supabase/migrations/20260902120000_cobertura_lados_y_puntos_encuentro.sql:170–185` |

Lo que se ve en el mapa es la suma de tres cosas: lo que dice la base, lo que la base ya confirmó en esta sesión y lo que está en la cola (`src/lib/conciliarCobertura.ts:45–56`). Las tres se pintan igual.

### 2.2 Territorio del grupo

Igual que 2.1, con tres diferencias: se entra desde «Hoy» con «Marcar lo que se hizo» (`src/components/TerritorioDelGrupo.tsx:231`); solo marcan conductor, ayudante o superintendente, y el conductor solo desde un día antes hasta siete días después de la salida (`supabase/migrations/20261206020000_grupo_territorio.sql:126–164`); y no se baja copia del mapa para usar sin señal (PP:1274, 969). El resto ve «Ver el mapa», sin explicación.

### 2.3 Informe de la salida (conductor)

| Paso | Qué toca | Qué ve | Qué se guarda | Dónde |
|---|---|---|---|---|
| 1 | «Informar» en la salida | El mismo mapa y la misma barra, con «Continuar» en lugar de «Listo» y la nota «Se guarda al final, con el resultado» | Nada | `src/components/SalidaCoverageForm.tsx:688–707` |
| 2 | El mapa | La manzana queda «Elegida ahora». **Tocarla de nuevo la desmarca** | Nada: es un borrador en la pantalla | `src/components/SalidaCoverageForm.tsx:346–365` |
| 3 | «Continuar», después el resultado y «Guardar» | Cierra | Recién acá va todo a la cola, con origen «cierre de salida» | `src/components/SalidaCoverageForm.tsx:601–627` |
| 4 | (si sale antes) la X | «¿Salir sin guardar?» con «Salir sin guardar» resaltado | Se pierde el borrador | `src/components/InformePredicacionFlow.tsx:296–302` |

---

## 3. Las preguntas del hermano

«Sí» es que la pantalla lo contesta en ese momento. «A medias» es que lo contesta tarde, con otra palabra o solo si sabe dónde mirar.

### Antes de marcar

| Pregunta | ¿Contesta? |
|---|---|
| ¿Dónde marco? | Sí. Un solo botón: «Marcar lo que recorrí». |
| ¿Qué significa cada color? | A medias. La leyenda está cuando mira; desaparece justo cuando marca. |
| Esto que ya está verde, ¿lo marqué yo, lo marcó otro, es de la vuelta pasada? | No. |
| ¿Marco mientras camino o todo junto al final? | No. Funciona de las dos maneras y no lo dice. |
| ¿Qué cuenta como «recorrida»? Si no había nadie en las casas, ¿la marco? | No. |
| ¿Necesito señal? | A medias. Funciona sin señal y lo avisa, pero no dice qué hacer después. |
| ¿Puedo marcar desde casa, a la noche? | Sí se puede; no lo dice. No hace falta decirlo. |

### Mientras marca

| Pregunta | ¿Contesta? |
|---|---|
| ¿Qué estoy por marcar? | A medias. «Marcando: Recorrida · la manzana entera» está, pero es el renglón más chico, arriba de ocho botones. |
| ¿Toco adentro de la manzana o la línea? | No. La explicación existe en el código y nunca se muestra mientras marca. |
| ¿Se marcó? ¿Cuál? | Sí. Color, «✓ E» encima, vibración y «Marcaste la manzana E». |
| ¿Cuál es «la cuadra de arriba»? ¿Y «la cuadra 3»? | A medias. «De arriba» depende de cómo tenga girado el mapa en la cabeza. «La 3» no figura en ningún lado. |
| Toqué y no pasó nada. ¿Toqué mal, se trabó, no hay señal? | No. |
| Hice una sola vereda, o media cuadra. ¿Cómo lo pongo? | No hay forma. |
| ¿Qué diferencia hay entre «No se pudo» y «Revisitar»? | No. |
| «Revisitar», ¿es para anotar mis revisitas? | No, y se presta a entenderlo así. |
| ¿Sigo en «No se pudo» o volvió a «Recorrida»? | A medias. Lo dice el renglón chico; nada lo avisa. |
| ¿Qué es «Empezada»? ¿Qué le falta a esa manzana? | A medias. La palabra está; cuál cuadra falta no se distingue con el territorio entero en pantalla. |
| ¿Cuánto me falta? ¿Por dónde sigo? | A medias. Dice cuántas manzanas; no dice cuáles. |

### Cuando se equivoca

| Pregunta | ¿Contesta? |
|---|---|
| Marqué la que no era. | Sí. «Deshacer», hasta 5 veces. |
| Me di cuenta después de tocar «Listo», o al otro día. | No. «Deshacer» queda gris sin explicación. El camino (entrar, «Quitar», tocar) no está dicho en ningún lado. |
| «Quitar», ¿borra todo? ¿Borra lo que marcó otro? | No lo dice. Y sí: en modo Manzana quita las cuadras de esa manzana, las haya marcado quien las haya marcado. |
| Toqué «Recorrida» sobre una que tenía «No se pudo». | No avisa que pisó algo. |
| Toqué dos veces sin querer. | Mal. Dice «La manzana E ya estaba recorrida: no cambió nada», que es cierto pero tapa el «Marcaste la manzana E» y hace dudar de si la primera entró. |

### Sin señal

| Pregunta | ¿Contesta? |
|---|---|
| ¿Se guardó? | A medias. «Sin señal · 4 marcas sin enviar». Tocó una manzana y lee «4 marcas». |
| ¿Qué tengo que hacer para que se envíe? | No. |
| Si cierro la app o se apaga el teléfono, ¿se pierde? | No lo dice. (No se pierde: queda en el teléfono.) |
| ¿Y si cambio de teléfono o lo formatean? | Solo en un caso raro y con jerga: «No borres los datos del navegador». |
| ¿Veo el mapa sin señal? | Sí en el propio. No en el del grupo. |

### Al terminar

| Pregunta | ¿Contesta? |
|---|---|
| ¿Tengo que tocar «Listo» para que se guarde? | No lo dice. En «Mi territorio» no hace falta; en el informe de la salida sí, y la barra es la misma. |
| ¿Quedó guardado? | Sí: «Guardado». A veces de más (ver B1). |
| ¿Lo ve el encargado? ¿Cuándo? | No. |
| Terminé el territorio. ¿Y ahora? | No. «Terminaste el territorio 14.» y nada más. |
| Me dieron un territorio y dice que ya lo terminé. | No. |

### Con otros

| Pregunta | ¿Contesta? |
|---|---|
| Salgo con mi esposa. ¿Ella puede marcar desde su teléfono? | No puede, y la app no lo dice: ella ve el mapa sin botón. |
| Si dos marcamos la misma cuadra, ¿cuál queda? | No lo dice. Queda la última que llega a la base, no la última que se tocó. |
| Territorio del grupo: ¿por qué yo no puedo marcar? | No. Ve «Ver el mapa». |
| Soy conductor: ¿marco en el informe o en «Mi territorio»? ¿Es lo mismo? | No. |

---

## 4. Hallazgos

Gravedad: **bloquea** (no puede hacer lo que vino a hacer), **confunde** (lo hace mal o queda creyendo algo falso), **molesta** (lo hace igual, con roce).

### 4.1 Bugs de mecánica

**M1. El estado y el modo quedan pegados, incluso después de «Listo».**
- *Qué pasa:* elige «No se pudo» para una cuadra y la barra se queda en «No se pudo». Lo mismo con «Revisitar» y con el modo Cuadra. Solo «Quitar» vuelve solo a «Recorrida». Y al tocar «Listo» y volver a entrar otro día, sigue donde lo dejó.
- *Cuándo:* la hermana marca un pasaje cerrado como «No se pudo», sigue caminando y marca tres manzanas más sin mirar la barra. Quedan las tres como «No se pudo». O lo deja en «No se pudo» el sábado y el martes entra a marcar: lo primero que toca queda mal.
- *Prueba:* PP:878 y PP:814 (se crean una vez y nunca se reinician); PP:1383–1384 y `src/lib/marcadoFacil.ts:49–51` (solo «Quitar» vuelve). En la base: hoy, territorio 14, nueve cuadras «No se pudo» en 8 segundos.
- *Gravedad:* confunde. Es el de más daño: deja datos falsos y nadie se entera.
- *Arreglo:* (a) al tocar «Marcar lo que recorrí» arrancar siempre en Recorrida y Manzana. (b) «No se pudo» y «Revisitar» valen para un toque y vuelven solos a «Recorrida», igual que «Quitar», y el aviso lo dice: **«Manzana C: no se pudo. Seguís marcando Recorrida.»** (b) cambia una costumbre: ver decisión 6.

**M2. Marcar encima pisa lo que había, sin avisar.**
- *Qué pasa:* tocar una manzana en «Recorrida» pasa a recorridas todas sus cuadras que no lo eran, incluidas las «No se pudo» y «Revisitar». El aviso dice «Marcaste la manzana C», igual que si hubiera estado vacía.
- *Cuándo:* marcó la cuadra del barrio cerrado como «No se pudo», terminó la manzana y la tocó entera para cerrarla. Perdió el «No se pudo». O un toque que cae en la manzana de al lado.
- *Prueba:* `src/lib/deshacerMarca.ts:43–62` (solo saltea las que ya están en ese mismo estado) y `114–122` (el texto no mira lo anterior). En la base de hoy hay un «Deshacer» que tuvo que devolver un «No se pudo» pisado por «Recorrida».
- *Gravedad:* confunde.
- *Arreglo:* cuando la marca cambia cuadras que ya tenían otra marca, decirlo: **«Marcaste la manzana C. Dos cuadras estaban en "No se pudo" y ahora figuran recorridas. Si fue sin querer, tocá Deshacer.»** Y dejar ese aviso hasta el toque siguiente, no 12 segundos.

**M3. En modo Cuadra hay toques que no hacen nada y no dicen nada.**
- *Qué pasa:* si el dedo cae a más de 34 px de cualquier cuadra, o adentro de la manzana lejos del borde, la app no marca y no muestra nada.
- *Cuándo:* con el territorio entero en pantalla una cuadra de 94 m (la mediana) mide menos que la yema del dedo; hay 107 cuadras de menos de 30 m. El hermano toca, no pasa nada, toca más fuerte, toca de nuevo.
- *Prueba:* `src/lib/toqueCuadra.ts:92, 103, 110` devuelven «nada»; PP:1476–1520 solo atiende «cuadra» y «dudoso». No hay ningún cartel de «acercá».
- *Gravedad:* confunde.
- *Arreglo:* contestar siempre. **«No tocaste ninguna cuadra. Tocá sobre la línea de la manzana.»** Y si las cuadras se ven chicas: **«Para tocar una cuadra, acercá el mapa con +.»** Mejor todavía: al elegir Cuadra, que el mapa se acerque solo (ver sección 5).

**M4. El doble toque borra el «Marcaste».**
- *Qué pasa:* dos toques seguidos sobre la misma manzana: el primero marca, el segundo cambia el aviso a «La manzana E ya estaba recorrida: no cambió nada».
- *Cuándo:* dedo tembloroso, guantes, pantalla con sol. Lee «no cambió nada» y cree que no entró, o que ya estaba hecha por otro.
- *Prueba:* el informe de la salida ya filtra el toque repetido (`src/components/SalidaCoverageForm.tsx:412, 440`); «Mi territorio» no (PP:1367–1371).
- *Gravedad:* confunde.
- *Arreglo:* ignorar un segundo toque sobre lo mismo dentro del primer segundo, igual que en el informe.

**M5. Si cambia el dibujo, las marcas hechas con el dibujo viejo se reintentan para siempre (probable, sin probar contra producción).**
- *Qué pasa:* la base rechaza una marca hecha sobre una cuadra cuyo dibujo cambió, con el mensaje «El dibujo cambió…». La app decide si un rechazo es definitivo mirando el número de respuesta, y ese rechazo llega con un número que la app toma por «servidor caído». Resultado: reintenta cada vez más espaciado, sin fin.
- *Cuándo:* el hermano marca sin señal con la copia guardada; mientras tanto el encargado guarda ese territorio en el editor (QUE-FALTA ya anota que guardar, aun sin cambios, retira el dibujo). Cuando vuelve la señal, sus marcas no entran nunca. Ve «N marcas sin enviar» para siempre, el botón «Devolver territorio» le dice que espere, y su mapa muestra verde lo que la base no tiene.
- *Prueba:* `supabase/migrations/20261206020000_grupo_territorio.sql:502` (código de error 40001); `src/lib/useCoverageOutbox.ts:97` (definitivo solo si el número está entre 400 y 499); PostgREST contesta 500 a los códigos 40xxx. El informe de resultado sí lo trata como definitivo (`src/lib/resultDelivery.ts:29`), la cola de marcas no. Los tests no lo ven porque el servidor de mentira contesta 409 (`tests/helpers/postgrest-local.mjs:34`). El bloqueo de «Devolver»: PP:1721–1729.
- *Gravedad:* bloquea.
- *Arreglo:* decidir por el código de error, como ya hace el informe, y tratar 40001 como rechazo definitivo. Cartel: **«3 cuadras no se guardaron: cambió el dibujo de este territorio después de que las marcaste. Volvé a marcarlas.»** con un botón «Ver cuáles». No propongo pasar las marcas al dibujo nuevo: sé que eso está decidido («No se arrastra la cobertura a un dibujo nuevo»).

**M6. Una marca rechazada se despinta sola y el cartel queda donde no se ve.**
- *Qué pasa:* cuando la base rechaza una marca para siempre, la manzana vuelve a su color anterior sin aviso en el mapa. El cartel que lo explica está arriba de «Mi territorio», detrás del mapa grande. Y si en ese momento toca «Listo», la tarjeta dice «Guardado» (la cuenta saltea las rechazadas).
- *Cuándo:* le sacaron el territorio mientras marcaba, o cualquier rechazo. Marcó, vio verde, guardó el teléfono.
- *Prueba:* PP:1758–1759 (no cuenta las de estado «error»), PP:1932–1971 (el cartel), `src/lib/conciliarCobertura.ts:45–56`. Además el motivo que se muestra para el caso del dibujo es «El servidor no la aceptó.»: el texto de la base dice «El dibujo cambió» y el filtro busca «geometr», «versión», «vigente», «retirad» (`src/lib/marcasRechazadas.ts:34–36`).
- *Gravedad:* confunde.
- *Arreglo:* el aviso de rechazo va dentro de la barra, mientras marca, y en la tarjeta en vez de «Guardado»: **«2 cuadras no se guardaron. Tocá para ver cuáles.»** Agregar «dibujo» al filtro del motivo.

**M7. El «✓ E» aparece antes de que la marca esté guardada en el teléfono.**
- *Qué pasa:* la señal sobre la manzana se dibuja primero y el guardado viene después. Si el guardado falla (memoria del teléfono llena, navegación privada), el ✓ ya se vio y el error se escribe arriba de la página, detrás del mapa.
- *Cuándo:* raro. Pero cuando pasa, la app muestra un ✓ de algo que no guardó.
- *Prueba:* PP:1364 (señal) va antes de PP:1372 (guardar); el error va a PP:1386 y se muestra en PP:1923.
- *Gravedad:* confunde. Poco frecuente.
- *Arreglo:* dibujar la señal después de guardar, y mostrar el error en la barra: **«No se pudo guardar esta marca. Probá de nuevo.»**

**M8. En un teléfono viejo no aparece el botón de marcar y el motivo habla de «pestañas».**
- *Qué pasa:* la cola necesita una función del navegador que los iPhone anteriores a iOS 15.4 no tienen (iPhone 6 y anteriores no pueden actualizar). Sin ella, «Marcar lo que recorrí» no se muestra y arriba queda: «Este navegador no permite guardar marcas de forma segura entre pestañas.»
- *Cuándo:* el hermano mayor con el teléfono heredado.
- *Prueba:* `src/lib/coverageOutbox.ts:54`; PP:942 (sin botón si la cola tiene error); PP:1933.
- *Gravedad:* bloquea (a pocos; no sé a cuántos: ver sección 6).
- *Arreglo:* en un teléfono hay una sola ventana de la app: si falta esa función, usar un candado simple en memoria y dejar marcar. Si no se quiere, al menos el texto: **«Este teléfono no puede marcar desde la app. Pedile a tu encargado que marque por vos.»**

**M9. La barra cambia de alto y el mapa se mueve bajo el dedo.**
- *Qué pasa:* la barra mide 243 px sin avisos, 251 con uno, 267 si el aviso ocupa dos renglones, 283 con dos avisos y 377 con la pregunta «¿la D o la E?» (medido a 375 × 812). Cada cambio achica o agranda el mapa, y si el hermano no lo movió, el territorio se reacomoda solo.
- *Cuándo:* marca una manzana, sale el aviso, el mapa se corre unos píxeles, toca la siguiente y cae en otra.
- *Prueba:* `src/lib/cuidarEncuadre.ts:72` y capturas `02`, `03`, `06`, `07`.
- *Gravedad:* molesta (y alimenta M2 y M3).
- *Arreglo:* reservar siempre el lugar del aviso (dos renglones fijos) y mostrar la pregunta encima de los botones, sin empujar el mapa.

**M10. «Deshacer» se vacía al tocar «Listo», y «Quitar» en modo Manzana saca todo sin preguntar.**
- *Qué pasa:* la pila de 5 se borra al cerrar el mapa. Para corregir después hay que usar «Quitar», que en modo Manzana quita todas las cuadras de esa manzana, también las que marcó otro o las de hace meses.
- *Cuándo:* se da cuenta en casa de que marcó una de más. Entra, ve «Deshacer» gris. Si encuentra «Quitar», saca también lo que no era suyo.
- *Prueba:* PP:1347–1350; `src/lib/deshacerMarca.ts:43–62`. En la base, 90 de 319 marcas (28 %) son quitar o deshacer: aun en pruebas, se corrige mucho.
- *Gravedad:* confunde.
- *Arreglo:* no vaciar la pila al tocar «Listo» (sí al cambiar de territorio). Y cuando «Quitar» va a sacar marcas que no son de esta vez: **«Esta manzana tiene 4 cuadras marcadas de antes. ¿Las sacás?»** con «Sí, sacarlas» y «No».

**M11. El territorio del grupo no tiene copia para usar sin señal.**
- *Prueba:* PP:1274 (la copia se guarda solo si es el asignado) y PP:969.
- *Cuándo:* el conductor en una zona sin señal abre el territorio del grupo y ve manzanas sobre fondo gris, o nada.
- *Gravedad:* bloquea, cuando se use (hoy nadie lo usó).
- *Arreglo:* guardar la copia también para quien puede marcar el del grupo.

**M12. Después de tocar cualquier botón, el mapa ignora los toques durante 0,4 segundos, sin aviso.**
- *Prueba:* `src/lib/blindajeToques.ts:22–23`. Fue una decisión de la ronda anterior para evitar marcas por rebote y está bien tomada. Lo anoto porque suma al «toqué y no pasó nada» de M3.
- *Gravedad:* molesta.
- *Arreglo:* ninguno propio; se resuelve con M3 (contestar siempre).

**M13. Pedir un territorio que ya tiene otro dice «Probá de nuevo en un rato».**
- *Prueba:* PP:1707 descarta el mensaje de la base, que es claro (`supabase/migrations/20261113030000_reservas_bloquear_territorio_asignado.sql:66`).
- *Cuándo:* prueba de nuevo, y de nuevo, y nunca funciona.
- *Gravedad:* confunde. Está en la puerta de entrada al marcado.
- *Arreglo:* mostrar el texto de la base: **«Este territorio ya está asignado a otra persona. Pedile a tu encargado otro territorio.»**

### 4.2 Lo que dice la pantalla y lo que hay en la base

**B1. «Guardado» cuando todavía no llegó.**
- *Qué pasa:* (1) con marcas en la cola, «Listo» escribe «Guardado · 4 cuadras quedan por enviar» y esa frase queda fija: no pasa a «Todo enviado» ni cambia si siguen sin salir. (2) Las marcas solo salen con la app abierta y con señal; nadie lo dice. (3) En el mapa, lo que está en la cola se ve idéntico a lo confirmado.
- *Cuándo:* marca en una zona sin señal, toca «Listo», lee «Guardado», guarda el teléfono y no abre la app hasta la semana que viene. El encargado mira el territorio y lo ve vacío.
- *Prueba:* PP:1758–1759 (la frase se calcula una vez); `src/lib/marcadoFacil.ts:102–105`; `src/lib/useCoverageOutbox.ts:144–147` (solo reintenta al volver la señal o al volver a la app); `src/lib/conciliarCobertura.ts:45–56`. Capturas `13` y `14`.
- *Gravedad:* confunde. Es el segundo de más daño.
- *Arreglo:* que la frase de la tarjeta esté viva y diga qué hacer. Con pendientes: **«Quedó en tu teléfono. Falta enviar 4 cuadras: abrí la app donde haya señal y se envían solas.»** Cuando salen: **«Todo enviado.»** En el mapa, lo pendiente con un signo propio (un relojito sobre la letra), no solo otro tono.

**B2. La hora que queda es la de llegada, no la de la calle.**
- *Qué pasa:* la base anota la hora en que recibe la marca. El teléfono no manda la hora en que se tocó.
- *Cuándo:* marca el sábado sin señal y se envía el martes: el Historial dice martes. Y si dos marcan la misma cuadra, gana la que llega última: un «Recorrida» viejo que estaba esperando en un teléfono puede pisar un «No se pudo» más nuevo de otro.
- *Prueba:* `supabase/migrations/20261206020000_grupo_territorio.sql:550`; la función no recibe la hora del teléfono (parámetros en `src/lib/useCoverageOutbox.ts:86–91`).
- *Gravedad:* confunde (al encargado, y solo cuando haya uso real con dos personas).
- *Arreglo:* mandar la hora del teléfono y guardarla aparte. Es una migración: ver decisión 7.

**B3. No hay vueltas: las marcas valen para siempre.**
- *Qué pasa:* la base muestra de cada cuadra la última marca, sin fecha de corte. Devolver el territorio o terminarlo no limpia nada.
- *Cuándo:* a la hermana le asignan el 14, que el anterior dejó completo. Entra y lee «Terminaste el territorio 14.» No puede saber qué le toca. Si lo hace igual, no tiene qué marcar: todo está verde.
- *Prueba:* `supabase/migrations/20260902120000_cobertura_lados_y_puntos_encuentro.sql:170–185`; PP:1882 y PP:2139.
- *Gravedad:* bloquea (al segundo que reciba un territorio; hoy todavía no pasó).
- *Arreglo:* necesita una decisión (decisión 1). Mi propuesta: al devolver o al asignar, el territorio arranca sin marcas a la vista; lo anterior queda en el Historial. No hace falta borrar nada: alcanza con que el mapa mire las marcas desde la fecha de la asignación. Y al terminar: **«Terminaste el territorio 14. Avisale a tu encargado o devolvelo para que lo reciba otro.»** con el botón «Devolver el territorio» ahí mismo.

**B4. «Hecha» y «Terminaste» incluyen lo que no se hizo.**
- *Qué pasa:* una manzana con sus cuatro cuadras en «No se pudo» cuenta como hecha. Un territorio con cuadras en «Revisitar» dice «Terminaste».
- *Cuándo:* dejó tres cuadras «para volver», la app le dice que terminó, lo devuelve.
- *Prueba:* `src/lib/marcadoFacil.ts:83–95`; `src/lib/estadoManzana.ts:43–46`.
- *Gravedad:* confunde.
- *Arreglo:* necesita decisión (decisión 2). Propuesta: decirlo aparte. **«10 de 12 manzanas hechas · 2 con cuadras para volver (C y F)»**. Y al final: **«Recorriste todo lo que se pudo. Quedan 3 cuadras para volver, en las manzanas C y F.»**

**B5. Tres palabras para contar lo mismo.**
- *Qué pasa:* toca una manzana y lee «Marcaste la manzana E». Sin señal lee «Sin señal · 4 marcas sin enviar». Toca «Listo» y lee «Guardado · 4 cuadras quedan por enviar». Hizo una cosa y la app le habla de 1, de 4 y de 4 con otro nombre.
- *Prueba:* `src/lib/deshacerMarca.ts:114`; `src/lib/marcasPendientes.ts:34, 49–51`; `src/lib/marcadoFacil.ts:102–105`. Capturas `03`, `06`, `14`.
- *Gravedad:* confunde.
- *Arreglo:* una sola unidad, la que él tocó. Si tocó manzanas: «Falta enviar 1 manzana». Si hay mezcla: «Falta enviar 1 manzana y 2 cuadras». La palabra «marcas» no aparece más.

**B6. El mapa no distingue lo de hoy de lo de antes, ni lo mío de lo de otro.**
- *Qué pasa:* todo lo recorrido es el mismo verde.
- *Cuándo:* al terminar la mañana quiere repasar «qué marqué hoy» y no puede.
- *Prueba:* `src/lib/conciliarCobertura.ts:45–56` (un solo estado por cuadra, sin autor ni fecha).
- *Gravedad:* molesta. Con B3 resuelto baja mucho.
- *Arreglo:* después de B3. Si hiciera falta: mientras marca, lo de esta vez con el «✓» fijo sobre la letra.

**B7. Una ida a la base por cuadra.**
- *Qué pasa:* una manzana son 4 envíos, un territorio mediano 36, el más grande 101. Con buena señal son unos 1,4 s por manzana y entre 13 y 35 s por territorio. Si la señal se corta en el medio, a la base llega media manzana y los demás la ven «Empezada».
- *Prueba:* `src/lib/coverageOutbox.ts:143–188`; tiempos medidos en las horas de las marcas reales.
- *Gravedad:* molesta.
- *Arreglo:* mandar la manzana en un solo envío. Es migración; no es urgente.

### 4.3 Claridad y diseño

**C1. Ocho botones, y lo que más importa es lo que menos se ve.**
- *Qué pasa:* la barra muestra 4 estados, 2 modos, «Deshacer» y «Listo». El repaso del pin (sin publicar) enseña tres cosas: tocar la manzana, «Deshacer», «Listo». La respuesta a «¿qué acabo de marcar?» es un renglón al pie, debajo de todo.
- *Cuándo:* siempre. En la base, de 319 marcas (pruebas, no uso real), 209 son Recorrida, 90 son quitar o deshacer, 19 «No se pudo» y 1 «Revisitar». Los dos estados de excepción son el 6 % de las marcas y son los que producen M1 y M2.
- *Prueba:* `src/components/BarraDeMarcado.tsx:94–144`; `src/lib/bienvenida.ts:328–340`; capturas `02` y `03`.
- *Gravedad:* confunde.
- *Arreglo:* sección 5. Sé que esta barra salió de la ronda «marcado fácil»; lo propongo igual porque los datos y los recorridos apuntan ahí.

**C2. No se sabe qué cuadra es.**
- *Qué pasa:* la app nombra la cuadra como «la cuadra de arriba de la manzana C» o «la cuadra 3 de la manzana A». Ningún número de cuadra está dibujado, y «arriba» es arriba de la pantalla, no del hermano. Las cuadras no tienen guardado el nombre de la calle.
- *Cuándo:* marcó una cuadra y quiere confirmar que es la de Mitre.
- *Prueba:* `src/lib/deshacerMarca.ts:104–111`; la tabla de cuadras no tiene columna de calle (`supabase/migrations/20260902120000_cobertura_lados_y_puntos_encuentro.sql:79–93`); captura `08`.
- *Gravedad:* confunde.
- *Arreglo:* corto: resaltar en el mapa la cuadra recién marcada con el mismo «✓» que la manzana y sacar «la cuadra 3» (decir «una cuadra de la manzana A» y mostrarla). Largo: guardar la calle de cada cuadra una vez (3.100 cuadras, con un programa y revisión en el editor) para poder decir «la cuadra sobre Mitre». Es migración.

**C3. «No se pudo», «no accesible» y «No se pudo (no accesible)».**
- *Prueba:* botón «No se pudo»; renglón «Marcando: No se pudo (no accesible)» (`src/lib/marcadoFacil.ts:28`); aviso «Marcaste … como no accesible» (`src/lib/deshacerMarca.ts:118`); «ya estaba como no accesible» (`:134`); captura `05`.
- *Gravedad:* confunde.
- *Arreglo:* una sola palabra en toda la vista del hermano. **«Marcaste la manzana C como "No se pudo"»**; **«Marcando: No se pudo · la manzana entera»**.

**C4. Los estados no se explican, y «Revisitar» significa otra cosa para un Testigo.**
- *Qué pasa:* nadie dice cuándo va «No se pudo» y cuándo «Revisitar». Para el hermano una revisita es volver a ver a una persona interesada, no volver a pasar por una cuadra. Tampoco se dice si «no había nadie» cuenta como recorrida.
- *Prueba:* en la base, «Revisitar» se usó 1 vez en 319. La leyenda (`src/lib/estadoManzana.ts:83–89`) solo nombra.
- *Gravedad:* confunde.
- *Arreglo:* cambiar la palabra (decisión 5): **«Volver a pasar»**. Y una ayuda de dos renglones la primera vez que elige cada uno: **«No se pudo: no pudiste entrar (barrio cerrado, calle cortada, perro suelto).»** / **«Volver a pasar: la hiciste a medias y hay que volver.»** Y, si el dueño lo confirma (decisión 4): **«Si no había nadie en las casas, igual cuenta como recorrida.»**

**C5. «Empezada» no dice qué falta.**
- *Qué pasa:* una manzana con una cuadra «No se pudo» y ninguna recorrida figura «Empezada». Con el territorio entero en pantalla no se distingue cuál cuadra tiene marca: la línea coincide con el borde de la manzana vecina.
- *Prueba:* `src/lib/estadoManzana.ts:45` (cualquier marca la vuelve «media»); captura `01`.
- *Gravedad:* confunde.
- *Arreglo:* en la lista «Tus manzanas», decirlo con palabras: **«C · 2 de 4 cuadras»**. En el mapa, al tocar una manzana empezada, mostrar sus cuadras (sección 5).

**C6. Mientras marca no hay leyenda ni instrucción.**
- *Qué pasa:* la leyenda se oculta al marcar y los textos «Tocá una manzana para marcarla entera…» están escritos pero no se muestran nunca en ese modo.
- *Prueba:* PP:3723–3724 y PP:3750.
- *Gravedad:* confunde (la primera vez).
- *Arreglo:* usar el renglón del aviso cuando está vacío. Al entrar: **«Tocá la manzana que recorriste.»** En modo Cuadra: **«Tocá la línea de la cuadra que recorriste.»**

**C7. Con letra «Muy grande» o pantalla chica el mapa queda de 236 a 258 px de alto.**
- *Qué pasa:* la barra pasa a 324 px (473 con la pregunta). En un teléfono de 320 × 568 la barra normal ya deja 236 px de mapa. Las letras de las manzanas tapan manzanas enteras. Y cuando el mapa está lejos, las letras pierden el signo (✕, ↻) para no encimarse: queda solo el color, contra la regla 3.
- *Cuándo:* justo el hermano que más necesita la letra grande.
- *Prueba:* capturas `10`, `11`, `12`; `src/lib/despejarLetras.ts:180`.
- *Gravedad:* confunde; en modo Cuadra, bloquea.
- *Arreglo:* menos botones (sección 5) es lo que devuelve mapa. Mientras tanto: los modos en el mismo renglón que «Deshacer», y no sacar el signo sino agrupar («C ✕» antes que «C»).

**C8. La pregunta «¿la D o la E?» ofrece manzanas aunque esté marcando cuadras.**
- *Prueba:* `src/components/BarraDeMarcado.tsx:76–90`; captura `07`.
- *Gravedad:* confunde.
- *Arreglo:* en modo Cuadra: **«¿Cuál cuadra tocaste?»** con **«La de la manzana D»** y **«La de la manzana E»**.

**C9. Palabras de programador.**
- *Prueba y arreglo, una por una:*
  - PP:202 «No pudimos cargar la cobertura. Tocá Actualizar para volver a intentar.» En «Mi territorio» no hay ningún botón «Actualizar». → **«No pudimos cargar lo que ya está marcado.»** con un botón **«Volver a intentar»**.
  - PP:1971 «El mapa puede incluir avance pendiente. No borres los datos del navegador hasta que termine el envío.» → **«Hay marcas que todavía no se enviaron. No desinstales la app hasta que diga "Todo enviado".»**
  - `src/lib/coverageOutbox.ts:54` «…de forma segura entre pestañas.» → ver M8.
  - `src/lib/pendingBeforeLogout.ts:21` «Tenés N marcas y N resultados de salida sin confirmar. Se conservan en este dispositivo para esta cuenta…» → **«Todavía falta enviar N cuadras. Si cerrás sesión quedan en este teléfono y se envían cuando vuelvas a entrar con tu cuenta. ¿Cerrás igual?»**
  - «Sin señal · N marcas sin enviar» → ver B5.
- *Gravedad:* molesta.

**C10. Una barra, tres comportamientos.**
- *Qué pasa:* en «Mi territorio» y en el del grupo cada toque guarda, el botón dice «Listo» y tocar de nuevo dice «ya estaba». En el informe de la salida nada se guarda hasta el final, el botón dice «Continuar» y tocar de nuevo desmarca. La leyenda del informe es otra («Ya informada / Elegida ahora / Esperando envío / Sin marcar») y son cuadraditos de color sin signo. El botón del grupo dice «Marcar lo que se hizo» y el propio «Marcar lo que recorrí».
- *Cuándo:* el conductor, que usa las dos puertas el mismo día. Aprende en una que tocar de nuevo no hace nada y en la otra desmarca sin querer.
- *Prueba:* `src/components/SalidaCoverageForm.tsx:346–365, 703–707, 727–732`; `src/components/TerritorioDelGrupo.tsx:231`; PP:2417. La ronda 10 dejó anotado, además, que en el informe «Quitar» sobre una cuadra ya informada borra el dato real al guardar; no lo volví a probar.
- *Gravedad:* confunde.
- *Arreglo:* mismas palabras y mismo gesto en las tres. Lo único distinto del informe se dice en un renglón fijo, no en una nota chica: **«Esto se guarda al final, cuando toques Guardar.»** Leyenda con signo y palabra. Un solo nombre para el botón: «Marcar lo que se recorrió» en el del grupo.

**C11. El aviso de salida del informe resalta «Salir sin guardar».**
- *Prueba:* `src/components/InformePredicacionFlow.tsx:296–302`: el secundario es «Seguir con el informe» y el principal «Salir sin guardar».
- *Cuándo:* el conductor marcó 9 manzanas, tocó la X sin querer y aprieta el botón grande.
- *Gravedad:* confunde (pierde el trabajo).
- *Arreglo:* título **«Si salís ahora se pierde lo que marcaste»**; principal **«Seguir con el informe»**; secundario **«Salir y perder lo marcado»**.

**C12. «Tus manzanas» es una lista que no se puede tocar.**
- *Qué pasa:* el hermano tiene la lista de manzanas por letra, pero solo para leer. El conductor sí puede marcar desde una lista.
- *Prueba:* PP:2453; `src/components/SalidaCoverageForm.tsx:713`.
- *Gravedad:* molesta. Para el que no le acierta al mapa es la salida más simple.
- *Arreglo:* que cada renglón de «Tus manzanas» tenga su botón «Marcar recorrida» de 56 px. No reemplaza el mapa: lo acompaña.

**C13. No hay forma de anotar «una sola vereda», «media cuadra» o una nota.**
- *Prueba:* la base acepta una nota por marca (`p_nota`); la app nunca la pide. 0 notas en 319 marcas.
- *Gravedad:* molesta. Es decisión del dueño si hace falta (decisión 9); mi opinión es que no, salvo una nota opcional al elegir «No se pudo».

**C14. Solo marca el que tiene el territorio.**
- *Qué pasa:* la esposa o el compañero fijo ven el mapa sin botón y sin explicación.
- *Prueba:* PP:941–943 y la regla de la base.
- *Gravedad:* bloquea (a quien quiera marcar de a dos).
- *Arreglo:* decisión 3. Al menos el texto: **«Este territorio lo marca [nombre]. Vos lo podés mirar.»**

**C15. Raya de color al costado en la salida propia.**
- *Prueba:* `src/styles/vista-hermano-marcado.css:127`. Va contra el criterio del dueño («sin rayas de color al costado»). No es del marcado, pero está en la misma hoja de estilos.
- *Gravedad:* molesta.

### 4.4 Lo que está bien resuelto

- Una sola puerta y un solo botón para empezar: «Marcar lo que recorrí».
- Cada toque se guarda solo; no depende de acordarse de «Listo».
- «Deshacer» de verdad: devuelve cada cuadra a lo que tenía, hasta 5 pasos.
- La cola del teléfono: no duplica, no pierde, guarda la manzana entera o nada, sobrevive a cerrar la app.
- Los botones miden 56 px y llevan signo y palabra.
- La pantalla no se apaga mientras marca.
- El territorio propio se puede ver sin señal.
- «¿La D o la E?» cuando el toque cae en el medio, en vez de adivinar.
- El aviso «ya estaba recorrida» en lugar del silencio (salvo el doble toque, M4).
- «Quitar» vale para un toque y vuelve solo.
- Cerrar sesión avisa si quedan marcas sin enviar.

---

## 5. Cómo debería sentirse marcar

### La idea

Hoy el hermano elige primero la herramienta (estado y modo) y después toca. La herramienta queda cargada y él no la vuelve a mirar: de ahí salen M1, M2, M3 y C8. Debería ser al revés: **toca lo que caminó, la app le dice qué hizo, y ahí mismo lo corrige si no era eso.**

Respeta las tres reglas duras (16 px, 56 px, nunca solo color) y lo decidido (no se arrastran marcas a un dibujo nuevo). Cambia la barra de la ronda «marcado fácil»: por eso es una propuesta para ver en un prototipo antes de tocar la app.

### Pantalla 1. Mi territorio

Como hoy, con dos renglones que digan la verdad:

- Avance: **«Llevás 5 de 12 manzanas. Te faltan D, F, G y 4 más.»**
- Envío, vivo: **«Todo enviado.»** o **«Falta enviar 1 manzana: abrí la app donde haya señal y se envía sola.»**
- Un botón: **«Marcar lo que recorrí»**.

### Pantalla 2. El mapa para marcar

- Abajo, solo dos botones: **«Deshacer»** y **«Listo»**.
- Encima, un renglón grande que siempre dice algo y no cambia de alto. Al entrar: **«Tocá la manzana que recorriste.»**
- Toca una manzana sin marcas: queda recorrida entera. El renglón dice **«Manzana E: recorrida entera.»** y ofrece **«Solo una parte»**.
- Toca una manzana que ya tiene algo: no pisa nada. Se abre la hoja de esa manzana.

Con eso la tarea de siempre es un toque por manzana, como enseña el repaso, y no hay estado que pueda quedar pegado.

### Pantalla 3. La hoja de la manzana

Se abre con «Solo una parte» o al tocar una manzana ya marcada. El mapa se acerca solo a esa manzana y numera sus lados (1, 2, 3, 4) sobre el dibujo. Abajo:

- Título: **«Manzana E»**
- Un renglón de 56 px por lado, que se prende y se apaga: **«Lado 1 · recorrido»**, **«Lado 2 · sin marcar»**…
- Dos botones secundarios: **«No se pudo entrar a un lado»** y **«Hay que volver a un lado»**. Al tocar uno pregunta **«¿A cuál?»** y vale para ese lado.
- **«Sacar todas las marcas de esta manzana»**, al final y con pregunta.
- **«Listo con esta manzana»**.

Acá no hay que apuntarle a una línea con el dedo: los lados se eligen de una lista y se ven numerados en el mapa. Cuando las cuadras tengan la calle guardada, el renglón pasa a decir «Lado 1 · sobre Mitre».

### El informe de la salida

Los mismos gestos y las mismas palabras. Lo único distinto, dicho en el renglón grande: **«Esto se guarda al final, cuando toques Guardar.»**

### Plan de cambios

**Tanda 1: una tarde. Textos y estados; no toca la base.**

1. Entrar a marcar siempre en Recorrida y Manzana (M1a).
2. Aviso cuando una marca pisa otra (M2).
3. Contestar el toque que no acertó a ninguna cuadra (M3).
4. Ignorar el doble toque, como ya hace el informe (M4).
5. Una sola palabra: «No se pudo» (C3).
6. Contar en manzanas y cuadras, no en «marcas»; frase viva de envío en la tarjeta, con qué hacer (B1, B5).
7. Pregunta «¿Cuál cuadra tocaste?» en modo Cuadra (C8).
8. Renglón de aviso de alto fijo, con la instrucción cuando está vacío (M9, C6).
9. Errores y rechazos dentro de la barra, no detrás del mapa; «✓» después de guardar; «dibujo» en el filtro de motivos (M6, M7).
10. Aviso de salida del informe con «Seguir con el informe» resaltado (C11).
11. Textos de C9 y el mensaje real al pedir un territorio ocupado (M13).
12. No vaciar «Deshacer» al tocar «Listo» (M10).
13. Sacar la raya del costado (C15).

**Tanda 2: una semana. Código; algunos puntos necesitan migración y, por lo tanto, el sí del dueño y una copia antes.**

1. Rechazos por código de error, con 40001 como definitivo y su cartel (M5). Sin migración.
2. Teléfonos sin la función de candado: dejar marcar (M8). Sin migración.
3. Prototipo y después código de las pantallas 2 y 3 (C1, C2, C5, C7).
4. Lo pendiente con signo propio en el mapa (B1).
5. Marcar desde «Tus manzanas» (C12).
6. Copia sin señal del territorio del grupo (M11).
7. Mismas palabras y leyenda en el informe (C10).
8. «Por dónde sigo» en la tarjeta y en el aviso final (B3, B4), según lo que se decida.
9. Con migración: hora del teléfono en cada marca (B2), envío por manzana (B7), calle de cada cuadra (C2).
10. Una salida a la calle con un teléfono real, al sol, con dos hermanos (sección 6).

**Tanda 3: necesita una decisión del dueño.**

1. **Vueltas.** Cuando un territorio se devuelve y lo recibe otro, ¿arranca sin marcas a la vista (lo anterior queda en el Historial) o el nuevo ve lo que hizo el anterior? Recomiendo: arranca limpio.
2. **Qué es «hecha».** Una manzana con cuadras «No se pudo» o «para volver», ¿cuenta como hecha? Un territorio así, ¿está «terminado»? Recomiendo: «No se pudo» cuenta; «para volver» no.
3. **Marcar de a dos.** ¿Un territorio personal lo puede marcar alguien más (esposa, compañero fijo)? Si es sí, ¿quién lo habilita: el hermano o el encargado?
4. **«No había nadie».** ¿Cuenta como recorrida? Es para escribirlo en la app con tus palabras.
5. **La palabra.** ¿Cambiamos «Revisitar» por «Volver a pasar»?
6. **Excepciones de un toque.** ¿«No se pudo» y «Volver a pasar» valen para un toque y vuelven solos a «Recorrida», como «Quitar»? Recomiendo: sí.
7. **Dos que marcan lo mismo.** ¿Gana lo último que se tocó (hay que guardar la hora del teléfono: migración) o lo último que llega, como hoy?
8. **Territorio 14.** ¿Lo de hoy a las 21:45 fue una prueba? Si no fue a propósito, ¿lo devolvemos a 25 recorridas y 3 «No se pudo»? (Es una escritura en producción: con copia antes y tu sí.)
9. **Notas.** ¿Hace falta poder anotar «una sola vereda» o una nota por cuadra? Recomiendo: no, salvo una nota opcional en «No se pudo».
10. **La barra.** ¿Vemos un prototipo de las pantallas 2 y 3 (menos botones, hoja por manzana) antes de decidir si reemplaza a la barra actual?

---

## 6. Lo que no pude verificar

- **Un teléfono de verdad, en la calle.** Sol de frente, dedos grandes, una mano ocupada, GPS, vibración. Todo lo de tamaños y contraste lo medí en una computadora. Las rondas anteriores también lo dejaron pendiente.
- **Marcas por accidente al mover el mapa** (pellizcar, arrastrar con dos dedos). Solo se ve con pantalla táctil real.
- **M5 contra producción.** Para confirmar con qué número contesta la base el «dibujo cambió» habría que llamar a la función que escribe, y la base es producción. Lo deduje del código y de cómo responde PostgREST. Por eso dice «probable».
- **Las pantallas con sesión iniciada.** No entré con ninguna cuenta ni creé una. Las capturas son escenas armadas con los componentes y el dibujo reales, sin el botón «Dónde estoy».
- **Cómo lo usan los hermanos.** No hay uso real: las 319 marcas son pruebas de 3 cuentas. Los recorridos son simulados.
- **El territorio del grupo en la práctica.** Nunca se usó (0 filas). Leí el código y las reglas, nada más.
- **Cuántos hermanos tienen un teléfono viejo (M8).** No hay dato en la base.
- **Arrancar la app sin señal** y el comportamiento en iPhone. No lo probé.
- **El repaso del pin** (commit `bbcd26a`, sin publicar). Leí sus textos, no lo vi andar.
- **Distinguir los estados sin color** (daltonismo, pantalla al sol en gris). Lo marqué donde se pierde el signo (C7) pero no hice la prueba completa.
- **Quién hizo las 20 marcas de hoy en el territorio 14.** Vi la cuenta y la hora, no a la persona.

---

## 7. Decisiones del dueño (7 de diciembre de 2026, a la noche)

Contestó las preguntas de la tanda 3. Esto manda sobre las recomendaciones de arriba.

1. **Vueltas: arranca limpio.** Quien recibe un territorio no ve marcas de la vuelta anterior como hechas. Pidió además que se pueda ver «lo que se predicó la última vez» en otro color, más tenue, y con alguna animación entre manzanas o cuadras al pasar de una vista a la otra. Lo anterior queda en el Historial.
2. **«No se puede hacer» es fijo.** Una manzana (o cuadra) que no se puede hacer se carga una vez y queda así «de por vida o hasta nuevo aviso». No es una marca de la vuelta: es un dato del territorio. Lo carga y lo levanta un administrador (interpretación mía: él dijo que queda fijo, no quién lo carga; va con su decisión 6). Esas manzanas no cuentan para terminar el territorio. Necesita migración.
3. **«No había nadie».** Entendió «no salió nadie a predicar» y pidió un botón **«No se hizo el territorio»** para ese caso (va en el informe de la salida). La pregunta original (nadie en las casas) queda como estaba: la cuadra caminada es recorrida.
4. **«Revisitar» pasa a «Volver a pasar».**
5. **Excepciones de un toque: sí** (lo dejó a criterio). «No se pudo» y «Volver a pasar» valen para un toque y se vuelve solo a «Recorrida».
6. **Un territorio personal lo marca solo quien lo tiene y los administradores.** Nadie más.
7. **Dos que marcan lo mismo** (lo dejó a criterio): gana lo último que se tocó. Se guarda la hora del teléfono en cada marca; el servidor no acepta horas del futuro (usa la suya) y, si no viene, usa la de llegada. Necesita migración.
8. **Territorio 14:** sin contestar.
9. **«Una sola vereda»: le sirve saberlo** para la próxima vez. Ya lo cubre el marcado por cuadra (cada cuadra es un lado de la manzana, o sea una vereda): lo que falta es que se lea así en pantalla («Lado 2 · sin marcar») y en «por dónde sigo». Sin campo de notas por ahora.
10. **Prototipo de la barra nueva: sí, quiere verlo** antes de decidir.
11. **«No visitar» (sumado después, confirmado):** casas donde no se predica. Dato fijo del territorio como «No se hace»: un punto en el mapa con signo y palabra, solo la dirección (sin nombre ni motivo), lo carga y lo saca un administrador (confirmado también para «No se hace»); el hermano lo ve y puede «Avisar al encargado» de una casa nueva. Recordatorio periódico al encargado para revisarlo. Va en la misma migración que vueltas, «No se hace» y hora del teléfono.
12. **Interesados personales: por ahora no.** Si se hace más adelante, solo en el teléfono de cada uno, nunca en la base. **Consorcios y timbres: después**; encaja como un lado más de la hoja de la manzana.
13. **Se saca «Volver a pasar» (8 de diciembre).** Para la app era lo mismo que no haberla hecho. Por lado quedan: recorrido, sin marcar y «No se pudo». Las marcas viejas con ese valor no se tocan en la base; en pantalla cuentan como sin marcar. Reemplaza al punto 4 de esta lista.
14. **Prototipo, pedidos del dueño (8 de diciembre):** moverse y acercar el mapa (dedo, pellizco, − y +), «Mostrar mi ubicación», «Cancelar»/«Cerrar» en la hoja y «Salir» en el mapa, y «La vez pasada» como otra vista donde resalta lo que NO se hizo.
