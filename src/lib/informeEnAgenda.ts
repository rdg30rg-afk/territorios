/**
 * Cómo se ve en la agenda del panel una salida que ya tiene resultado.
 *
 * La agenda decía «Próxima», «Hoy» o «Pasada» mirando solo la fecha: una
 * salida informada como cancelada seguía figurando como programada. Con el
 * resultado a mano, la pastilla dice lo que se informó.
 */
export type PastillaDeAgenda = { key: 'activo' | 'pendiente' | 'inactivo'; label: string }

export function informeEnAgenda(estado: string | null | undefined): PastillaDeAgenda | null {
  if (estado === 'cancelada') return { key: 'inactivo', label: 'Cancelada' }
  if (estado === 'no_realizada') return { key: 'inactivo', label: 'No se hizo' }
  if (estado === 'parcial') return { key: 'pendiente', label: 'Parcial' }
  if (estado === 'realizada') return { key: 'activo', label: 'Realizada' }
  // «sin_dato» y lo desconocido no dicen nada nuevo: queda la fecha.
  return null
}

/** Parte una lista en tandas: las consultas con muchos ids no entran en una sola dirección. */
export function enTandas<T>(lista: readonly T[], tamanio = 100): T[][] {
  const paso = Math.max(1, Math.floor(tamanio))
  const tandas: T[][] = []
  for (let i = 0; i < lista.length; i += paso) tandas.push(lista.slice(i, i + paso))
  return tandas
}
