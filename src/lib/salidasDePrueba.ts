/**
 * Salidas de mentira para el modo simulación (`?salidas=prueba`).
 *
 * En la base real puede no haber ninguna salida de hoy en adelante, y sin
 * salidas no se ve la tarjeta de la próxima ni el informe del conductor. Estas
 * filas tienen la misma forma que devuelve la tabla `salidas`, pero no existen
 * en la base: se agregan a lo leído y el candado bloquea todo lo que se
 * quiera guardar sobre ellas.
 *
 * Este archivo no sabe nada del navegador ni de la simulación: solo arma filas.
 */

/** Todo id inventado empieza así: un UUID válido que se reconoce a simple vista. */
// Literales, sin cuentas: así el empaquetador saca todo esto del sitio publicado.
export const PREFIJO_DE_PRUEBA = '00000000-0000-4000-8000-'
export const SALIDA_DE_HOY = '00000000-0000-4000-8000-000000000001'
export const SALIDA_DE_MANIANA = '00000000-0000-4000-8000-000000000002'
export const SALIDA_DE_AYER = '00000000-0000-4000-8000-000000000003'
/** Conductor inventado, para ver «Conducís vos» si la sesión real no conduce. */
export const CONDUCTOR_DE_PRUEBA = '00000000-0000-4000-8000-0000000000c0'

export const NOTA_DE_PRUEBA = 'Salida de prueba de la simulación: no existe en la base.'
const OTRO_CONDUCTOR = 'Hermano de Prueba'

export function esDePrueba(valor: unknown): boolean {
  return typeof valor === 'string' && valor.toLowerCase().startsWith(PREFIJO_DE_PRUEBA)
}

export const CLAVE_SALIDAS = 'simulacion:salidas'
type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** `?salidas=prueba` las enciende, `?salidas=no` las apaga; queda guardado en la pestaña. */
export function leerMarcaDeSalidas(search: string, almacen: Almacen): boolean {
  const pedido = new URLSearchParams(search).get('salidas')
  if (pedido === 'no') almacen.removeItem(CLAVE_SALIDAS)
  else if (pedido === 'prueba') almacen.setItem(CLAVE_SALIDAS, 'prueba')
  return almacen.getItem(CLAVE_SALIDAS) === 'prueba'
}

export type DatosParaLaPrueba = {
  ahora: Date
  /** El catálogo real: de acá sale el territorio de las salidas inventadas. */
  territorios: readonly { id: string; name: string }[]
  /** El conductor de quien mira, o null si no conduce. */
  driverId: string | null
  groupId: string | null
  nombre: string | null
  punto?: { nombre: string | null; lat: number | null; lng: number | null } | null
}

type Fila = Record<string, unknown>
export type CualesSalidas = 'proximas' | 'previas'

/** Hoy dentro de una hora, al cuarto de hora siguiente y sin pasarse de hoy. */
function dentroDeUnRato(ahora: Date): Date {
  const d = new Date(ahora.getTime() + 60 * 60_000)
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0)
  if (d.toDateString() !== ahora.toDateString()) {
    const tope = new Date(ahora)
    tope.setHours(23, 59, 0, 0)
    return tope
  }
  return d
}

function otroDia(ahora: Date, dias: number): Date {
  const d = new Date(ahora)
  d.setDate(d.getDate() + dias)
  d.setHours(9, 30, 0, 0)
  return d
}

/**
 * Las filas inventadas, con las mismas columnas que se le piden a `salidas`.
 * `proximas`: la de hoy y la de mañana. `previas`: la de ayer, solo si quien
 * mira conduce (esa lectura es la de «te quedó sin informar»).
 */
export function filasDePrueba(cuales: CualesSalidas, d: DatosParaLaPrueba): Fila[] {
  const territorio = d.territorios.find((t) => t.name === '14') ?? d.territorios[0] ?? null
  const conTerritorio = {
    title: 'Salida de prueba',
    notes: NOTA_DE_PRUEBA,
    driver_id: d.driverId,
    territory_id: territorio?.id ?? null,
    group_id: d.groupId,
    meeting_point_name: d.punto?.nombre?.trim() || 'Punto de encuentro de prueba',
    meeting_point_lat: d.punto?.lat ?? null,
    meeting_point_lng: d.punto?.lng ?? null,
    tipo: null,
    conductor_texto: d.driverId ? d.nombre ?? OTRO_CONDUCTOR : OTRO_CONDUCTOR,
    barrio: null,
    priorizar: null,
    territorio_codigo: territorio?.name ?? null,
  }
  if (cuales === 'previas') {
    return d.driverId
      ? [{ id: SALIDA_DE_AYER, ...conTerritorio, scheduled_for: otroDia(d.ahora, -1).toISOString() }]
      : []
  }
  return [
    { id: SALIDA_DE_HOY, ...conTerritorio, scheduled_for: dentroDeUnRato(d.ahora).toISOString() },
    {
      id: SALIDA_DE_MANIANA,
      title: 'Salida de prueba',
      notes: NOTA_DE_PRUEBA,
      driver_id: null,
      territory_id: null,
      group_id: null,
      meeting_point_name: 'Por teléfono',
      meeting_point_lat: null,
      meeting_point_lng: null,
      tipo: 'telefonica',
      conductor_texto: OTRO_CONDUCTOR,
      barrio: null,
      priorizar: null,
      territorio_codigo: 'TEL',
      scheduled_for: otroDia(d.ahora, 1).toISOString(),
    },
  ]
}

/** Lo leído de la base más las inventadas, en el orden en que la base lo daría. */
export function conFilasDePrueba(filas: readonly Fila[], cuales: CualesSalidas, d: DatosParaLaPrueba): Fila[] {
  const sentido = cuales === 'proximas' ? 1 : -1
  const cuando = (f: Fila) => new Date(String(f.scheduled_for)).getTime()
  return [...filas.filter((f) => !esDePrueba(f.id)), ...filasDePrueba(cuales, d)].sort(
    (a, b) => sentido * (cuando(a) - cuando(b)),
  )
}
