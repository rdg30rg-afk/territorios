/**
 * Cómo se ve el trazo de una cuadra marcada: un solo lugar para la vista del
 * hermano y el formulario del conductor (T8: el mismo dibujo en todos lados).
 *
 * - Contorno blanco debajo (halo), para que se lea sobre la calle gris, sobre
 *   el relleno de la manzana y sobre la cuadra de enfrente (T6).
 * - Puntas y uniones redondas: las esquinas de dos cuadras se juntan sin
 *   muesca y sin pico.
 * - Grosor según el zoom: 4 px de lejos, 8 px de cerca (T10).
 * - El estado nunca va solo en el color: recorrida es lisa, no accesible va
 *   en puntos y para revisitar en rayas largas (T7). Los guiones se miden en
 *   grosores, para que con la punta redonda no se tapen los huecos.
 *
 * Las cuadras van en un panel propio, ENCIMA del de las manzanas: ese se pinta
 * en modo «multiply» y ahí el blanco del halo no se vería. El fondo y los
 * nombres de las calles no se tocan acá.
 *
 * Sin import de Leaflet en tiempo de ejecución: lo que hace falta llega por
 * parámetro, así se prueba en Node.
 */
import type * as Leaflet from 'leaflet'

export type EstadoTrazo = 'recorrido' | 'no_accesible' | 'revisitar' | 'sin_marca'

/** Panel de Leaflet de las cuadras: arriba de las manzanas (400), abajo de las letras (600). */
export const PANEL_CUADRAS = 'cuadras'
const Z_PANEL_CUADRAS = '450'

export const COLOR_TRAZO: Record<EstadoTrazo, string> = {
  recorrido: '#0f6b47',
  no_accesible: '#8a2b2b',
  revisitar: '#1d4f8f',
  sin_marca: '#6a6e77',
}
export const COLOR_HALO = '#ffffff'
/** Lo que asoma el halo de cada lado del trazo, en píxeles. */
export const HALO_PX = 1.5
/** Al marcar, el relleno de las manzanas baja a esta parte: se ven las calles. */
export const RELLENO_AL_MARCAR = 0.45
/** Simplificación de Leaflet al dibujar, en píxeles (por defecto es 1). */
export const SUAVIZADO_AL_MARCAR = 0.25

/** De un estado guardado al del trazo. */
export function estadoDelTrazo(estado: string | null | undefined): EstadoTrazo {
  return estado === 'recorrido' || estado === 'no_accesible' || estado === 'revisitar' ? estado : 'sin_marca'
}

const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

/** Grosor del trazo, en píxeles, para un zoom. Medio píxel de paso. */
export function grosorTrazo(zoom: number | undefined, estado: EstadoTrazo): number {
  const z = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 17
  if (estado === 'sin_marca') return entre(Math.round((z - 13) * 2) / 2, 3, 5)
  return entre(Math.round((z - 11) * 2) / 2, 4, 8)
}

/** Guiones para el estado, proporcionales al grosor. Recorrida y sin marca: lisas. */
export function guionesTrazo(estado: EstadoTrazo, grosor: number): string | undefined {
  const g = (k: number) => Math.round(grosor * k * 10) / 10
  // Con punta redonda cada guion crece medio grosor de cada lado.
  if (estado === 'no_accesible') return `0.1 ${g(2.2)}` // puntos
  if (estado === 'revisitar') return `${g(2.2)} ${g(2.6)}` // rayas largas
  return undefined
}

export type OpcionesTrazo = {
  estado: EstadoTrazo
  /** Otro color (el conductor marca su selección en negro). */
  color?: string
  /** Píxeles de más (lo seleccionado se ve más grueso). */
  extra?: number
}

type EstiloLinea = Leaflet.PolylineOptions & { trazo: OpcionesTrazo & { parte: 'linea' | 'halo' } }

export function estiloTrazo(o: OpcionesTrazo, zoom: number | undefined): EstiloLinea {
  const weight = grosorTrazo(zoom, o.estado) + (o.extra ?? 0)
  return {
    color: o.color ?? COLOR_TRAZO[o.estado],
    weight,
    opacity: o.estado === 'sin_marca' && !o.color ? 0.85 : 1,
    dashArray: guionesTrazo(o.estado, weight),
    lineCap: 'round',
    lineJoin: 'round',
    smoothFactor: SUAVIZADO_AL_MARCAR,
    interactive: false,
    pane: PANEL_CUADRAS,
    trazo: { ...o, parte: 'linea' },
  }
}

/** El contorno blanco que va debajo: liso, un poco más ancho que el trazo. */
export function estiloHalo(o: OpcionesTrazo, zoom: number | undefined): EstiloLinea {
  const weight = grosorTrazo(zoom, o.estado) + (o.extra ?? 0) + 2 * HALO_PX
  return {
    color: COLOR_HALO,
    weight,
    opacity: 0.95,
    dashArray: undefined,
    lineCap: 'round',
    lineJoin: 'round',
    smoothFactor: SUAVIZADO_AL_MARCAR,
    interactive: false,
    pane: PANEL_CUADRAS,
    trazo: { ...o, parte: 'halo' },
  }
}

// ------------------------------------------------------------ Leaflet

type ConTrazo = Leaflet.Layer & { options?: { trazo?: EstiloLinea['trazo'] }; setStyle?: (s: Leaflet.PathOptions) => unknown }

function reestilar(capa: ConTrazo, zoom: number | undefined) {
  const t = capa.options?.trazo
  if (!t || typeof capa.setStyle !== 'function') return
  const s = t.parte === 'halo' ? estiloHalo(t, zoom) : estiloTrazo(t, zoom)
  // Solo lo que se ve: el panel no cambia y `trazo` queda como estaba.
  capa.setStyle({ color: s.color, weight: s.weight, opacity: s.opacity, dashArray: s.dashArray, lineCap: s.lineCap, lineJoin: s.lineJoin })
}

/**
 * Prepara un mapa para las cuadras: crea su panel y ajusta el grosor (y los
 * guiones) cada vez que cambia el zoom o se agrega una cuadra. Se llama una
 * vez, al crear el mapa.
 */
export function prepararTrazos(mapa: Leaflet.Map) {
  if (!mapa.getPane(PANEL_CUADRAS)) {
    const panel = mapa.createPane(PANEL_CUADRAS)
    panel.style.zIndex = Z_PANEL_CUADRAS
    // Nada de este panel se toca: el toque lo resuelve el mapa.
    panel.style.pointerEvents = 'none'
  }
  mapa.on('zoomend', () => {
    const zoom = mapa.getZoom()
    mapa.eachLayer((capa) => reestilar(capa as ConTrazo, zoom))
  })
  mapa.on('layeradd', (e: Leaflet.LayerEvent) => {
    if ((e.layer as ConTrazo).options?.trazo) reestilar(e.layer as ConTrazo, mapa.getZoom())
  })
}

/**
 * Dibuja una cuadra: primero el halo, encima el trazo. `linea` ya viene
 * corrida hacia adentro (trazoCuadra). Devuelve el trazo de arriba.
 */
export function dibujarTrazo(
  L: Pick<typeof Leaflet, 'polyline'>,
  capa: Leaflet.LayerGroup,
  linea: Leaflet.LatLngExpression[],
  o: OpcionesTrazo,
  zoom?: number,
): Leaflet.Polyline {
  // Sin marca no lleva halo: así también se distingue sin mirar el color.
  if (o.estado !== 'sin_marca' || o.color) L.polyline(linea, estiloHalo(o, zoom)).addTo(capa)
  return L.polyline(linea, estiloTrazo(o, zoom)).addTo(capa)
}

/**
 * Un aviso corto encima del mapa, donde se tocó, que se va solo. Letra de
 * 16 px o más (la escala del texto de la vista del hermano).
 */
export function avisarEnElMapa(
  L: Pick<typeof Leaflet, 'tooltip'>,
  mapa: Leaflet.Map,
  donde: Leaflet.LatLngExpression,
  texto: string,
  duracionMs = 3500,
) {
  const previo = avisos.get(mapa)
  if (previo) { clearTimeout(previo.reloj); previo.aviso.remove() }
  const aviso = L.tooltip({ permanent: true, direction: 'top', interactive: false, className: 'avisoToque', opacity: 1 })
    .setLatLng(donde)
    .setContent(htmlDelAviso(texto))
    .addTo(mapa)
  const reloj = setTimeout(() => { aviso.remove(); avisos.delete(mapa) }, duracionMs)
  avisos.set(mapa, { aviso, reloj })
}

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** El contenido del aviso: se anuncia (role="status") y la letra no baja de 16 px. */
export function htmlDelAviso(texto: string): string {
  return '<span role="status" style="display:block;max-width:240px;white-space:normal;' +
    `font-size:max(16px, var(--t-label, 16px));font-weight:700">${escapar(texto)}</span>`
}
const avisos = new WeakMap<object, { aviso: Leaflet.Tooltip; reloj: ReturnType<typeof setTimeout> }>()
