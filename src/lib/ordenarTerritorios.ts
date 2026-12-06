/**
 * ORDEN DE LOS TERRITORIOS
 *
 * La base los devuelve por `created_at` y nadie los busca por fecha de
 * creación: la lista del mapa y el selector de cobertura mostraban
 * "66, 37, 58, 2, 3, 27, 54, 50, 49…". Para encontrar el 34 había que
 * recorrer los 70 en un orden que no significa nada.
 *
 * Los nombres son casi siempre un número, pero no siempre: hay territorios
 * de prueba con un UUID por nombre, y podría haber un "12 bis". Por eso el
 * número manda cuando existe y el texto desempata; lo que no empieza con un
 * número va al final, junto y en orden alfabético, en vez de mezclarse entre
 * el 9 y el 10.
 */
export function compararTerritorios(
  primero: { name: string },
  segundo: { name: string },
): number {
  const a = numeroInicial(primero.name)
  const b = numeroInicial(segundo.name)

  if (a === null && b === null) return primero.name.localeCompare(segundo.name, 'es')
  if (a === null) return 1
  if (b === null) return -1
  if (a !== b) return a - b

  // Mismo número: "12" antes que "12 bis".
  return primero.name.localeCompare(segundo.name, 'es', { numeric: true })
}

export function ordenarTerritorios<T extends { name: string }>(territorios: readonly T[]): T[] {
  return [...territorios].sort(compararTerritorios)
}

/**
 * LO QUE TOCA, PRIMERO
 *
 * Quien arma el programa no busca «el 34»: busca cuál toca. Por eso el
 * selector del programa pone arriba los que nunca se programaron y después
 * los que más días llevan sin programarse. A igualdad de días manda el
 * número (1, 2, 3… 10, 11), nunca el texto (1, 10, 11…).
 *
 * `diasSinProgramar` devuelve null o undefined cuando el territorio nunca
 * se programó. Si la rotación todavía no se leyó, ninguno tiene días y la
 * lista queda, sola, en orden de número.
 */
export function ordenarPorLoQueToca<T extends { id: string; name: string }>(
  territorios: readonly T[],
  diasSinProgramar: (id: string) => number | null | undefined,
): T[] {
  const dias = new Map(
    territorios.map((t) => [t.id, diasSinProgramar(t.id) ?? Number.POSITIVE_INFINITY]),
  )
  return [...territorios].sort((a, b) => {
    const deA = dias.get(a.id) ?? Number.POSITIVE_INFINITY
    const deB = dias.get(b.id) ?? Number.POSITIVE_INFINITY
    // Comparado y no restado: infinito menos infinito no es un número.
    if (deA !== deB) return deA > deB ? -1 : 1
    return compararTerritorios(a, b)
  })
}

/**
 * Manda abajo lo que cumple `vaAlFinal` sin desordenar ninguna de las dos
 * mitades. En el selector: los territorios que ya están en el programa no
 * se pueden elegir, así que no tienen por qué tapar a los que sí.
 */
export function dejarAlFinal<T>(lista: readonly T[], vaAlFinal: (item: T) => boolean): T[] {
  const arriba: T[] = []
  const abajo: T[] = []
  for (const item of lista) (vaAlFinal(item) ? abajo : arriba).push(item)
  return [...arriba, ...abajo]
}

function numeroInicial(nombre: string): number | null {
  const encontrado = /^\s*(\d+)/.exec(nombre)
  if (!encontrado) return null
  const valor = Number(encontrado[1])
  return Number.isFinite(valor) ? valor : null
}
