/**
 * Qué salida va en la tarjeta «Sos el conductor» de «Hoy».
 *
 * La salida que conducís tiene su tarjeta cuando «Hoy» no la muestra ya como
 * la destacada. Una de hoy que ya empezó (hay otra más tarde, o es telefónica)
 * sale de «También hoy» y va a esa tarjeta, con «Informar la salida» a la
 * vista: en la fila plegada el botón quedaba escondido. Si todavía no empezó
 * se queda como fila, que es donde está su mapa, y no se repite en una tarjeta.
 */
type SalidaMinima = { id?: string | null; tipo?: string | null }

export function conduccionAparte<S extends SalidaMinima>(datos: {
  /** La próxima salida que conducís, de hoy en adelante. */
  mia: S | null | undefined
  destacada: S | null | undefined
  /** Las demás salidas de hoy (las filas de «También hoy»). */
  otras: readonly S[]
  yaEmpezo: (salida: S) => boolean
}): S | null {
  const { mia, destacada, otras, yaEmpezo } = datos
  if (!mia) return null
  // Las de tipo «grupos» no se dibujan como destacada ni como fila.
  if (mia.tipo !== 'grupos') {
    if (destacada === mia) return null
    if (otras.includes(mia) && !(yaEmpezo(mia) && mia.id)) return null
  }
  return mia
}
