/**
 * Lo que el mapa muestra = lo que trajo la base + lo que todavía no está en
 * esa foto. Es lógica pura (sin React ni Supabase) para poder probarla.
 *
 * El error que arregla (ronda «antes», A y B, diciembre de 2026): la cola de
 * marcas es una sola por cuenta y vive en el `localStorage`, compartida entre
 * pestañas. Cuando OTRA pestaña enviaba una marca, la sacaba de la cola y esta
 * pestaña la perdía de vista sin saber que el servidor ya la tenía: el mapa
 * volvía al estado viejo de la base (la manzana recién marcada se veía «sin
 * marcar», o la recién desmarcada seguía verde) hasta que terminaba la
 * recarga, que con mala señal tarda de 4 a 20 segundos o no termina nunca.
 *
 * La cola solo saca una marca por dos caminos: cuando el servidor la confirma
 * o cuando alguien descarta una RECHAZADA (estado `error`). Así que una marca
 * que desaparece sin haber estado rechazada está confirmada, aunque la haya
 * enviado otra pestaña, y se sigue mostrando hasta que la base la traiga.
 */

export type EventoEnCola = {
  id: string
  lado_id: string
  territory_id: string
  estado: string
  status: 'pending' | 'sending' | 'error'
}

/**
 * Las marcas que estaban en la cola y ya no están, salvo las rechazadas
 * (esas se descartaron a mano y no llegaron al servidor). En el orden en que
 * estaban en la cola, que es el orden en que se informaron.
 */
export function confirmadasAlDesaparecer<T extends Pick<EventoEnCola, 'id' | 'status'>>(
  antes: readonly T[],
  ahora: readonly Pick<EventoEnCola, 'id'>[],
): T[] {
  const siguen = new Set(ahora.map((e) => e.id))
  return antes.filter((e) => !siguen.has(e.id) && e.status !== 'error')
}

/**
 * El estado de cada cuadra tal como se ve: la base, y encima, en orden, lo ya
 * confirmado que la base todavía no trajo y lo que sigue en camino. Lo
 * rechazado no se pinta: el servidor no lo aceptó.
 */
export function estadosEnPantalla(
  base: Readonly<Record<string, string>>,
  confirmadas: readonly Pick<EventoEnCola, 'lado_id' | 'territory_id' | 'estado'>[],
  enCola: readonly EventoEnCola[],
  territorioId: string | null | undefined,
): Record<string, string> {
  const resultado = { ...base }
  if (!territorioId) return resultado
  for (const e of confirmadas) if (e.territory_id === territorioId) resultado[e.lado_id] = e.estado
  for (const e of enCola) if (e.territory_id === territorioId && e.status !== 'error') resultado[e.lado_id] = e.estado
  return resultado
}
