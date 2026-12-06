/**
 * Pega la capa de nombres de calle (`nombresCalles.ts`) a un mapa de Leaflet.
 *
 * Por dentro es un mapa de MapLibre sin fondo, sin toques y sin controles,
 * metido en un panel de Leaflet y movido a la par: cada vez que Leaflet se
 * mueve o cambia de zoom, MapLibre salta al mismo centro y zoom. Las vistas del
 * hermano tienen `zoomAnimation: false`, así que no hay animaciones que seguir.
 *
 * Si algo falla (sin clave, sin WebGL, MapLibre no carga, la cuota de MapTiler
 * se terminó o no hay señal y las teselas no estaban guardadas) la capa se
 * saca sola y queda el mapa de siempre, con los nombres del fondo. Ese es el
 * respaldo: nunca un mapa roto por los nombres.
 */
import type L from 'leaflet'
import { NOMBRES_DE_CALLES } from './fondoMapa'
import {
  PANEL_NOMBRES,
  PANEL_NOMBRES_Z,
  estiloNombresDeCalles,
  tamanioNombres,
  zoomMapLibre,
} from './nombresCalles'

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
    mapa.off('unload', quitar)
    try {
      gl?.remove()
    } catch {
      // Ya estaba roto: no hay nada que soltar.
    }
    gl = null
    caja.remove()
  }

  mapa.on('move zoom viewreset resize', sincronizar)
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
        style: estiloNombresDeCalles(plantillas, {
          tamanio: tamanioNombres(escalonDeLetra(mapa.getContainer())),
        }) as unknown as import('maplibre-gl').StyleSpecification,
        center: [centro.lng, centro.lat],
        zoom: zoomMapLibre(mapa.getZoom()),
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        trackResize: false,
      })
      vigia = setTimeout(quitar, ESPERA_CARGA_NOMBRES_MS)
      gl.once('load', () => clearTimeout(vigia))
      gl.on('data', (e) => {
        if ((e as { dataType?: string }).dataType === 'source') fallas = 0
      })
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
