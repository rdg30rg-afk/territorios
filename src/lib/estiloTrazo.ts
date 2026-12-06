/**
 * Cómo se ve una cuadra en el mapa: un solo lugar para la vista del hermano y
 * el formulario del conductor (T8: el mismo dibujo en todos lados).
 *
 * UNA línea por lado, sobre el borde de la manzana (antes eran dos: el marco
 * del polígono y, 7 m adentro, un trazo grueso con halo; se veía como una vía
 * de tren).
 *
 * - El lado sin marcar es el marco de la manzana: fino y oscuro, de 1,5 px con
 *   el territorio entero a 2,5 px de cerca. Lo dibuja el polígono mismo.
 * - El lado marcado es esa misma línea con su estado: más gruesa (3 px de
 *   lejos, 5,5 de cerca) y corrida medio grosor hacia adentro, así el canto de
 *   afuera queda sobre el borde y no pisa a la cuadra de enfrente
 *   (`bordeCuadra.ts`). Las cuadras vecinas terminan en el mismo punto, con
 *   puntas y uniones redondas: una manzana recorrida es un cuadrado cerrado.
 * - El estado nunca va solo en el color: recorrida es lisa, no accesible va
 *   en puntos y para revisitar en rayas largas (T7). Los guiones se miden en
 *   grosores, para que con la punta redonda no se tapen los huecos.
 * - Sin halo. Solo las tramas (puntos y rayas) llevan debajo una línea blanca
 *   del MISMO ancho, para que los huecos se lean sobre cualquier relleno.
 *
 * Las cuadras van en un panel propio, ENCIMA del de las manzanas: ese se pinta
 * en modo «multiply» y ahí el blanco no se vería. El fondo y los nombres de
 * las calles no se tocan acá.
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
/** El marco de la manzana: el lado sin marcar. Tinta, fino. */
export const COLOR_MARCO = '#16191d'
/** Lo que va debajo de puntos y rayas, del mismo ancho que el trazo. */
export const COLOR_FONDO_DE_TRAMA = '#ffffff'
/** Al marcar, el relleno de las manzanas baja a esta parte: se ven las calles. */
export const RELLENO_AL_MARCAR = 0.45
/** Simplificación de Leaflet al dibujar, en píxeles (por defecto es 1). */
export const SUAVIZADO_AL_MARCAR = 0.25

/** De un estado guardado al del trazo. */
export function estadoDelTrazo(estado: string | null | undefined): EstadoTrazo {
  return estado === 'recorrido' || estado === 'no_accesible' || estado === 'revisitar' ? estado : 'sin_marca'
}

// Grosor según el zoom, en píxeles: [zoom, px]. Entre dos zooms se interpola.
// De lejos (el territorio entero en un teléfono: zoom 16,5 o menos) fino; de
// cerca, lo justo para verlo sin que tape la calle. Antes lo marcado iba de 4
// a 8 px más 3 de halo, y de a dos por calle.
const GROSOR_MARCADA: ReadonlyArray<readonly [number, number]> = [[16.5, 3], [17.5, 4], [18.5, 5], [19.5, 5.5]]

function segunElZoom(tabla: ReadonlyArray<readonly [number, number]>, z: number): number {
  if (z <= tabla[0][0]) return tabla[0][1]
  for (let i = 1; i < tabla.length; i++) {
    const [z0, g0] = tabla[i - 1], [z1, g1] = tabla[i]
    if (z <= z1) return g0 + ((g1 - g0) * (z - z0)) / (z1 - z0)
  }
  return tabla[tabla.length - 1][1]
}

/**
 * Grosor de la línea, en píxeles, para un zoom. Medio píxel de paso. El lado
 * sin marcar (el marco) es la mitad de lo marcado, o menos: de 1,5 a 2,5 px.
 */
export function grosorTrazo(zoom: number | undefined, estado: EstadoTrazo): number {
  const z = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 17
  const marcada = Math.round(segunElZoom(GROSOR_MARCADA, z) * 2) / 2
  return estado === 'sin_marca' ? Math.floor(marcada) / 2 : marcada
}

/** Metros que ocupa un píxel de pantalla (Web Mercator, teselas de 256). */
export function metrosPorPixel(zoom: number | undefined, lat: number | undefined): number {
  const z = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 17
  const la = typeof lat === 'number' && Number.isFinite(lat) ? lat : -31.54
  return (156543.03392 * Math.cos((la * Math.PI) / 180)) / 2 ** z
}

/** Guiones para el estado, proporcionales al grosor. Recorrida y sin marca: lisas. */
export function guionesTrazo(estado: EstadoTrazo, grosor: number): string | undefined {
  const g = (k: number) => Math.round(grosor * k * 10) / 10
  // Con punta redonda cada guion crece medio grosor de cada lado.
  if (estado === 'no_accesible') return `0.1 ${g(2.2)}` // puntos
  if (estado === 'revisitar') return `${g(2.2)} ${g(2.6)}` // rayas largas
  return undefined
}

/** La línea de una cuadra para una corrida en metros (`bordeDeLado`). */
export type LineaSegunCorrida = (metros: number) => Leaflet.LatLngExpression[]

export type OpcionesTrazo = {
  estado: EstadoTrazo
  /** Otro color (el conductor marca su selección en negro). */
  color?: string
  /** Píxeles de más (lo seleccionado se ve más grueso). */
  extra?: number
  /**
   * La línea sobre el borde, corrida medio grosor hacia adentro. Medio grosor
   * en metros cambia con el zoom: la línea se vuelve a pedir en cada zoom.
   */
  borde?: LineaSegunCorrida
}

type Parte = 'linea' | 'fondo' | 'marco'
type EstiloLinea = Leaflet.PolylineOptions & { trazo: OpcionesTrazo & { parte: Parte } }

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

/**
 * Lo que va debajo de puntos y rayas: blanco, liso y del MISMO ancho que el
 * trazo. No es un halo (no asoma por los costados): solo rellena los huecos.
 */
export function estiloFondoDeTrama(o: OpcionesTrazo, zoom: number | undefined): EstiloLinea {
  return {
    color: COLOR_FONDO_DE_TRAMA,
    weight: grosorTrazo(zoom, o.estado) + (o.extra ?? 0),
    opacity: 0.92,
    dashArray: undefined,
    lineCap: 'round',
    lineJoin: 'round',
    smoothFactor: SUAVIZADO_AL_MARCAR,
    interactive: false,
    pane: PANEL_CUADRAS,
    trazo: { ...o, parte: 'fondo' },
  }
}

/**
 * El marco de la manzana (el lado sin marcar): el contorno del polígono, fino
 * y de tinta, centrado en el borde. Las dos manzanas de una calle comparten
 * esa línea: se ve una sola.
 */
export function estiloMarco(zoom: number | undefined): Pick<Leaflet.PolylineOptions, 'color' | 'weight' | 'opacity' | 'dashArray' | 'lineJoin'> & { trazo: OpcionesTrazo & { parte: Parte } } {
  return {
    color: COLOR_MARCO,
    weight: grosorTrazo(zoom, 'sin_marca'),
    opacity: 1,
    dashArray: undefined,
    lineJoin: 'round',
    trazo: { estado: 'sin_marca', parte: 'marco' },
  }
}

// ------------------------------------------------------------ Leaflet

type ConTrazo = Leaflet.Layer & {
  options?: { trazo?: EstiloLinea['trazo'] }
  setStyle?: (s: Leaflet.PathOptions) => unknown
  setLatLngs?: (l: Leaflet.LatLngExpression[]) => unknown
}

function reestilar(capa: ConTrazo, zoom: number | undefined, lat: number | undefined) {
  const t = capa.options?.trazo
  if (!t || typeof capa.setStyle !== 'function') return
  if (t.parte === 'marco') {
    const m = estiloMarco(zoom)
    capa.setStyle({ color: m.color, weight: m.weight, opacity: m.opacity })
    return
  }
  const s = t.parte === 'fondo' ? estiloFondoDeTrama(t, zoom) : estiloTrazo(t, zoom)
  // Medio grosor hacia adentro, en los metros que eso mide a este zoom.
  if (t.borde && typeof capa.setLatLngs === 'function') capa.setLatLngs(t.borde(((s.weight ?? 0) / 2) * metrosPorPixel(zoom, lat)))
  // Solo lo que se ve: el panel no cambia y `trazo` queda como estaba.
  capa.setStyle({ color: s.color, weight: s.weight, opacity: s.opacity, dashArray: s.dashArray, lineCap: s.lineCap, lineJoin: s.lineJoin })
}

/**
 * Prepara un mapa para las cuadras: crea su panel y ajusta el grosor, los
 * guiones y la corrida (medio grosor) cada vez que cambia el zoom o se agrega
 * una cuadra. Se llama una vez, al crear el mapa.
 */
export function prepararTrazos(mapa: Leaflet.Map) {
  if (!mapa.getPane(PANEL_CUADRAS)) {
    const panel = mapa.createPane(PANEL_CUADRAS)
    panel.style.zIndex = Z_PANEL_CUADRAS
    // Nada de este panel se toca: el toque lo resuelve el mapa.
    panel.style.pointerEvents = 'none'
  }
  const latitud = () => {
    try { return mapa.getCenter().lat } catch { return undefined }
  }
  mapa.on('zoomend', () => {
    const zoom = mapa.getZoom(), lat = latitud()
    mapa.eachLayer((capa) => reestilar(capa as ConTrazo, zoom, lat))
  })
  mapa.on('layeradd', (e: Leaflet.LayerEvent) => {
    if ((e.layer as ConTrazo).options?.trazo) reestilar(e.layer as ConTrazo, mapa.getZoom(), latitud())
  })
}

/**
 * Dibuja una cuadra marcada. `linea` es la cuadra sobre el borde según la
 * corrida (`bordeDeLado`), o una línea fija. Las tramas llevan su fondo
 * blanco debajo. Devuelve el trazo de arriba.
 */
export function dibujarTrazo(
  L: Pick<typeof Leaflet, 'polyline'>,
  capa: Leaflet.LayerGroup,
  linea: Leaflet.LatLngExpression[] | LineaSegunCorrida,
  o: OpcionesTrazo,
  zoom?: number,
  lat?: number,
): Leaflet.Polyline {
  const opciones: OpcionesTrazo = typeof linea === 'function' ? { ...o, borde: linea } : o
  const estilo = estiloTrazo(opciones, zoom)
  const puntos = typeof linea === 'function' ? linea(((estilo.weight ?? 0) / 2) * metrosPorPixel(zoom, lat)) : linea
  if (estilo.dashArray) L.polyline(puntos, estiloFondoDeTrama(opciones, zoom)).addTo(capa)
  return L.polyline(puntos, estilo).addTo(capa)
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
