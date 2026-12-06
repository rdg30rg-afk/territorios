/**
 * Pega la capa de nombres de calle (`nombresCalles.ts`) a un mapa de Leaflet.
 *
 * Por dentro es un mapa de MapLibre sin fondo, sin toques y sin controles,
 * metido en un panel de Leaflet y movido a la par: cada vez que Leaflet se
 * mueve o cambia de zoom, MapLibre salta al mismo centro y zoom. Las vistas del
 * hermano tienen `zoomAnimation: false`, así que no hay animaciones que seguir.
 *
 * Dónde va cada nombre no lo decide MapLibre: cuando el mapa queda quieto se
 * leen las calles que se ven, las letras de manzana y los botones, y
 * `ubicarNombres.ts` pone cada nombre una sola vez, donde no pisa nada.
 *
 * Si algo falla (sin clave, sin WebGL, MapLibre no carga, la cuota de MapTiler
 * se terminó o no hay señal y las teselas no estaban guardadas) la capa se
 * saca sola y queda el mapa de siempre, con los nombres del fondo. Ese es el
 * respaldo: nunca un mapa roto por los nombres.
 */
import type L from 'leaflet'
import { NOMBRES_DE_CALLES } from './fondoMapa'
import {
  CAPA_DE_CALLES,
  FILTRO_CALLES,
  FUENTE_CALLES,
  FUENTE_NOMBRES,
  PANEL_NOMBRES,
  PANEL_NOMBRES_Z,
  ZOOM_MINIMO_NOMBRES,
  estiloNombresDeCalles,
  nombreDeCalle,
  tamanioNombres,
  zoomMapLibre,
} from './nombresCalles'
import { ubicarNombres, type Caja, type Calle, type Px } from './ubicarNombres'

/** Lo que un nombre de calle no puede pisar: las letras de manzana y los botones del mapa. */
export const NO_PISAR = '.etiquetaMz, .recorrido-mapa-etiqueta, .leaflet-control'

/** Fallas de tesela o de letra seguidas antes de sacar la capa. */
const FALLAS_PARA_RENDIRSE = 6

/**
 * Si MapLibre no termina de cargar en este tiempo, la capa se saca. Un
 * trabajador que no arranca (el 404 de la ronda «después») no avisa con
 * `error`: la capa quedaba puesta, vacía, para siempre.
 */
export const ESPERA_CARGA_NOMBRES_MS = 20_000

// Se pregunta una sola vez: cada prueba abre un contexto WebGL nuevo, y el
// navegador tiene pocos.
let webgl: boolean | null = null
function hayWebGL() {
  if (webgl !== null) return webgl
  try {
    const lienzo = document.createElement('canvas')
    webgl = Boolean(lienzo.getContext('webgl2') || lienzo.getContext('webgl'))
  } catch {
    webgl = false
  }
  return webgl
}

function escalonDeLetra(elemento: HTMLElement) {
  const valor = parseFloat(getComputedStyle(elemento).getPropertyValue('--step'))
  return Number.isFinite(valor) ? valor : 1
}

/**
 * Pone los nombres de calle encima de las manzanas. Devuelve con qué sacarla;
 * igual se saca sola cuando el mapa se destruye (`unload`).
 */
export function ponerNombresDeCalles(Leaflet: typeof L, mapa: L.Map): () => void {
  const plantillas = NOMBRES_DE_CALLES
  if (!plantillas || typeof document === 'undefined' || !hayWebGL()) return () => {}

  const panel = mapa.getPane(PANEL_NOMBRES) ?? mapa.createPane(PANEL_NOMBRES)
  panel.style.zIndex = String(PANEL_NOMBRES_Z)
  panel.style.pointerEvents = 'none'
  const caja = Leaflet.DomUtil.create('div', 'capaNombresCalles', panel)
  caja.setAttribute('aria-hidden', 'true')
  Object.assign(caja.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' })

  let vivo = true
  let gl: import('maplibre-gl').Map | null = null
  let fallas = 0
  let vigia: ReturnType<typeof setTimeout> | undefined
  let cargado = false
  let pendiente = 0
  let anteriores = new Map<string, L.LatLng>()
  let puesta = ''
  const escalon = escalonDeLetra(mapa.getContainer())

  /** Lee lo que se ve y pone cada nombre una sola vez, donde entra. */
  const reubicar = () => {
    pendiente = 0
    if (!vivo || !gl || !cargado) return
    const fuente = gl.getSource(FUENTE_NOMBRES) as import('maplibre-gl').GeoJSONSource | undefined
    if (!fuente) return
    const tamanio = mapa.getSize()
    const zoom = mapa.getZoom()
    if (!tamanio.x || !tamanio.y) return
    // Con las teselas a medio llegar no se toca nada: si no, los nombres parpadean.
    if (zoom >= ZOOM_MINIMO_NOMBRES && !gl.isSourceLoaded(FUENTE_CALLES)) return

    const contenedor = mapa.getContainer()
    const marco = contenedor.getBoundingClientRect()
    const obstaculos: Caja[] = []
    contenedor.querySelectorAll<HTMLElement>(NO_PISAR).forEach((elemento) => {
      const r = elemento.getBoundingClientRect()
      if (r.width && r.height) obstaculos.push({ x: r.left - marco.left, y: r.top - marco.top, ancho: r.width, alto: r.height })
    })

    const calles: Calle[] = []
    if (zoom >= ZOOM_MINIMO_NOMBRES) {
      const limites = mapa.getBounds()
      const calle = gl.querySourceFeatures(FUENTE_CALLES, {
        sourceLayer: CAPA_DE_CALLES,
        filter: FILTRO_CALLES as import('maplibre-gl').FilterSpecification,
      })
      for (const una of calle) {
        const nombre = nombreDeCalle(una.properties)
        const g = una.geometry
        const lineas = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
        if (!nombre) continue
        for (const linea of lineas) {
          let [sur, oeste, norte, este] = [90, 180, -90, -180]
          for (const [lng, lat] of linea) {
            sur = Math.min(sur, lat)
            norte = Math.max(norte, lat)
            oeste = Math.min(oeste, lng)
            este = Math.max(este, lng)
          }
          if (!limites.intersects([[sur, oeste], [norte, este]])) continue
          calles.push({
            nombre,
            linea: linea.map(([lng, lat]): Px => {
              const p = mapa.latLngToContainerPoint([lat, lng])
              return [p.x, p.y]
            }),
          })
        }
      }
    }

    const previos = new Map<string, Px>()
    for (const [nombre, lugar] of anteriores) {
      const p = mapa.latLngToContainerPoint(lugar)
      previos.set(nombre, [p.x, p.y])
    }
    const ubicados = ubicarNombres(calles, {
      ancho: tamanio.x,
      alto: tamanio.y,
      tamanio: tamanioNombres(escalon, zoom),
      obstaculos,
      previos,
    })
    anteriores = new Map()
    const features = ubicados.map((u) => {
      const lugar = mapa.containerPointToLatLng([u.x, u.y])
      anteriores.set(u.nombre, lugar)
      return {
        type: 'Feature' as const,
        properties: { nombre: u.nombre, angulo: Math.round(u.angulo * 10) / 10 },
        geometry: { type: 'Point' as const, coordinates: [lugar.lng, lugar.lat] },
      }
    })
    // Lo mismo que ya estaba puesto no se vuelve a mandar (y `idle` no entra en ronda).
    const firma = JSON.stringify(features)
    if (firma === puesta) return
    puesta = firma
    fuente.setData({ type: 'FeatureCollection', features })
  }

  const programar = () => {
    if (!vivo || pendiente) return
    pendiente = requestAnimationFrame(reubicar)
  }

  const sincronizar = () => {
    if (!vivo) return
    const tamanio = mapa.getSize()
    if (!tamanio.x || !tamanio.y) return
    const ancho = `${tamanio.x}px`
    const alto = `${tamanio.y}px`
    const cambio = caja.style.width !== ancho || caja.style.height !== alto
    if (cambio) {
      caja.style.width = ancho
      caja.style.height = alto
    }
    // El panel viaja con el arrastre de Leaflet: la caja se corre al revés
    // para quedar siempre sobre lo que se ve.
    Leaflet.DomUtil.setPosition(caja, mapa.containerPointToLayerPoint([0, 0]))
    if (!gl) return
    if (cambio) gl.resize()
    const centro = mapa.getCenter()
    gl.jumpTo({ center: [centro.lng, centro.lat], zoom: zoomMapLibre(mapa.getZoom()) })
  }

  const quitar = () => {
    if (!vivo) return
    vivo = false
    clearTimeout(vigia)
    mapa.off('move zoom viewreset resize', sincronizar)
    mapa.off('moveend zoomend resize layeradd layerremove', programar)
    mapa.off('unload', quitar)
    if (pendiente) cancelAnimationFrame(pendiente)
    try {
      gl?.remove()
    } catch {
      // Ya estaba roto: no hay nada que soltar.
    }
    gl = null
    caja.remove()
  }

  mapa.on('move zoom viewreset resize', sincronizar)
  // Las letras de manzana se vuelven a poner cada vez que cambia una marca.
  mapa.on('moveend zoomend resize layeradd layerremove', programar)
  mapa.once('unload', quitar)
  sincronizar()

  // El trabajador de MapLibre 6 se busca al lado de su propio archivo
  // (`import.meta.url`). En desarrollo Vite lo junta en `.vite/deps` y ahí no
  // está (404, ronda «después», A y B); en la compilación tampoco se copia.
  // `?worker&url` hace que Vite lo arme entero (con lo que importa) y nos dé
  // su dirección, en desarrollo y en `dist`.
  Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')])
    .then(([{ Map, setWorkerUrl }, { default: urlDelTrabajador }]) => {
      if (!vivo) return
      setWorkerUrl(urlDelTrabajador)
      const tamanio = mapa.getSize()
      if (!tamanio.x || !tamanio.y) {
        caja.style.width = '1px'
        caja.style.height = '1px'
      }
      const centro = mapa.getCenter()
      gl = new Map({
        container: caja,
        style: estiloNombresDeCalles(plantillas, { escalon }) as unknown as import('maplibre-gl').StyleSpecification,
        center: [centro.lng, centro.lat],
        zoom: zoomMapLibre(mapa.getZoom()),
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        trackResize: false,
      })
      vigia = setTimeout(quitar, ESPERA_CARGA_NOMBRES_MS)
      gl.once('load', () => clearTimeout(vigia))
      gl.once('load', () => {
        cargado = true
        programar()
      })
      gl.on('data', (e) => {
        const dato = e as { dataType?: string; sourceId?: string }
        if (dato.dataType !== 'source') return
        fallas = 0
        // Llegó una tesela de calles: puede haber nombres nuevos que poner.
        if (dato.sourceId === FUENTE_CALLES) programar()
      })
      gl.on('idle', programar)
      gl.on('error', () => {
        fallas += 1
        // Sin detalles en la consola: la URL lleva la clave.
        if (fallas >= FALLAS_PARA_RENDIRSE) quitar()
      })
      sincronizar()
    })
    .catch(() => quitar())

  return quitar
}
