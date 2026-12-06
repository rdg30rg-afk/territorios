/**
 * ERRORES DE LA APP: JUNTAR LOS QUE SON EL MISMO
 *
 * Los teléfonos mandan cada falla a `errores_cliente` (reportarError.ts). Un
 * mismo error llega muchas veces: de varios hermanos, de varias versiones.
 * Leídos uno por uno no dicen nada; juntos por mensaje dicen qué falla, cuánto
 * y desde cuándo. Acá está esa cuenta, sin Supabase ni React, para probarla sola.
 */

/** Lo que la pantalla lee de `errores_cliente`. */
export interface FilaDeError {
  id: string
  creado_at: string
  version_app: string | null
  ruta: string | null
  mensaje: string | null
  pila: string | null
  user_agent: string | null
}

export interface GrupoDeErrores {
  /** El id del aviso más reciente: sirve de clave en la lista. */
  id: string
  mensaje: string
  veces: number
  /** Fecha ISO del más reciente. */
  ultimaVez: string
  /** Sin repetir, la más reciente primero. */
  versiones: string[]
  /** Sin repetir, la más reciente primero. */
  rutas: string[]
  /** Del aviso más reciente. */
  pila: string | null
  /** Del aviso más reciente. */
  userAgent: string | null
}

/** Cuántos avisos lee la pantalla, como mucho. */
export const MAX_ERRORES_LEIDOS = 200
/** Los días que cuenta el renglón del Inicio. */
export const DIAS_DEL_RENGLON = 7

const SIN_MENSAJE = '(sin mensaje)'
// El valor por defecto de la columna: lo que quedó de los builds viejos.
const SIN_VERSION = 'sin-version'

function momento(iso: string): number {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? 0 : ms
}

/** Lo que se lee en pantalla: «sin versión» en vez del valor crudo de la base. */
export function decirVersion(version: string | null | undefined): string {
  const limpia = (version ?? '').trim()
  return !limpia || limpia === SIN_VERSION ? 'sin versión' : limpia
}

/**
 * Una fila por mensaje. No importa en qué orden lleguen: el grupo toma la
 * pila y el teléfono del aviso más reciente, y los grupos salen con el que
 * pasó último arriba.
 */
export function agruparErrores(filas: readonly FilaDeError[]): GrupoDeErrores[] {
  const ordenadas = [...filas].sort((a, b) => momento(b.creado_at) - momento(a.creado_at))
  const grupos = new Map<string, GrupoDeErrores>()

  for (const fila of ordenadas) {
    const mensaje = (fila.mensaje ?? '').trim() || SIN_MENSAJE
    const version = decirVersion(fila.version_app)
    const ruta = (fila.ruta ?? '').trim()

    const grupo = grupos.get(mensaje)
    if (!grupo) {
      grupos.set(mensaje, {
        id: fila.id,
        mensaje,
        veces: 1,
        ultimaVez: fila.creado_at,
        versiones: [version],
        rutas: ruta ? [ruta] : [],
        pila: fila.pila?.trim() ? fila.pila : null,
        userAgent: fila.user_agent?.trim() ? fila.user_agent : null,
      })
      continue
    }
    grupo.veces += 1
    if (!grupo.versiones.includes(version)) grupo.versiones.push(version)
    if (ruta && !grupo.rutas.includes(ruta)) grupo.rutas.push(ruta)
  }

  return [...grupos.values()]
}

export function decirVeces(veces: number): string {
  return veces === 1 ? '1 vez' : `${veces} veces`
}

/**
 * «6 de diciembre de 2026, 05:20», en la hora del navegador. `zona` es solo
 * para las pruebas. Una fecha que no se entiende no rompe la pantalla.
 */
export function decirCuando(iso: string, zona?: string): string {
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return 'fecha desconocida'
  const partes = new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zona,
  }).formatToParts(fecha)
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? ''
  return `${parte('day')} de ${parte('month')} de ${parte('year')}, ${parte('hour')}:${parte('minute')}`
}

/** Desde cuándo cuenta el renglón del Inicio: `dias` días antes de `ahora`. */
export function desdeHaceDias(dias: number, ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - dias * 24 * 60 * 60 * 1000).toISOString()
}

/**
 * El renglón del Inicio. Si no se pudo contar (`null`) no se muestra nada:
 * decir «sin errores» sin haberlo comprobado sería mentir.
 */
export function renglonDeErrores(cuantos: number | null): { texto: string; conEnlace: boolean } | null {
  if (cuantos === null || !Number.isFinite(cuantos) || cuantos < 0) return null
  if (cuantos === 0) return { texto: `Sin errores en los últimos ${DIAS_DEL_RENGLON} días`, conEnlace: false }
  return { texto: `Errores de la app: ${cuantos} en los últimos ${DIAS_DEL_RENGLON} días`, conEnlace: true }
}
