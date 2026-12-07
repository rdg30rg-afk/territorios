/**
 * El encuadre con el que se abre un mapa de todos los territorios va por el
 * grueso: uno alejado del resto (hay uno al noreste) no tiene que achicar
 * todo el mapa. Sin Leaflet, para poder probarlo.
 */
export type Caja = { sur: number; oeste: number; norte: number; este: number }

const esValida = (c: Caja) =>
  [c.sur, c.oeste, c.norte, c.este].every(Number.isFinite) && c.sur <= c.norte && c.oeste <= c.este

export function cajaDelGrueso(cajas: readonly Caja[]): Caja | null {
  const validas = cajas.filter(esValida)
  if (validas.length === 0) return null
  const centros = validas.map((c) => ({ lat: (c.sur + c.norte) / 2, lng: (c.oeste + c.este) / 2 }))
  const mediana = (valores: number[]) => {
    const orden = [...valores].sort((a, b) => a - b)
    return orden[Math.floor(orden.length / 2)]
  }
  const lat0 = mediana(centros.map((c) => c.lat))
  const lng0 = mediana(centros.map((c) => c.lng))
  const escala = Math.cos((lat0 * Math.PI) / 180)
  const distancias = centros.map((c) => Math.hypot(c.lat - lat0, (c.lng - lng0) * escala))
  const ordenadas = [...distancias].sort((a, b) => a - b)
  // Los más cercanos al centro: el 85 %. Los más alejados se ven moviendo el
  // mapa; no tienen por qué decidir el zoom con el que se abre.
  const limite = Math.max(ordenadas[Math.min(ordenadas.length - 1, Math.floor(ordenadas.length * 0.85))] ?? 0, 0.005)
  let resultado: Caja | null = null
  validas.forEach((caja, i) => {
    if (distancias[i] > limite) return
    resultado = resultado
      ? {
          sur: Math.min(resultado.sur, caja.sur),
          oeste: Math.min(resultado.oeste, caja.oeste),
          norte: Math.max(resultado.norte, caja.norte),
          este: Math.max(resultado.este, caja.este),
        }
      : { ...caja }
  })
  return resultado
}
