/**
 * «Dónde estoy» sobre un mapa de Leaflet de la vista del hermano.
 *
 * Uso, en tres pasos y sin tocar el armado del mapa:
 *
 *   const ubicacion = useDondeEstoy({ activo, formas })
 *   ...al crear el mapa:  ubicacion.conectar(m)
 *   ...en el JSX:         {ubicacion.control}
 *
 * El botón va como control de Leaflet ABAJO A LA IZQUIERDA, en la misma franja
 * que − y + (abajo a la derecha): ningún control queda a media altura, encima
 * de las manzanas. El cartel de estado va pegado encima del botón. «Estás acá»
 * con buena señal y el punto a la vista se muestra `CARTEL_FELIZ_MS` y se va
 * solo (queda el punto azul y el botón con aspecto de activo); buscando, señal
 * débil, errores, permiso negado y «tu punto quedó fuera de la vista» se
 * quedan hasta resolverse.
 * El punto azul y el círculo de precisión van en un panel propio que NO se
 * limpia con `capa.clearLayers()` y no toma toques: tocar sobre el punto marca
 * la manzana de abajo. Si el mapa se rearma («Actualizar mapa» del conductor),
 * se vuelve a llamar a `conectar` y el punto pasa al mapa nuevo sin cortar el
 * GPS.
 *
 * «Volver al territorio» es UNO solo por mapa y vive en esta misma columna,
 * justo encima del cartel (antes había dos botones arriba a la derecha, uno
 * encima del otro). Aparece si la vista se fue del territorio (`seFueDelTerritorio`:
 * el centro quedó fuera del territorio agrandado un 25 %) o si el GPS dice que
 * estás fuera de él.
 *
 * La lógica (estados, permiso, distancia, palabras) está en `ubicacion.ts`; lo
 * que se ve, en `components/DondeEstoyPanel.tsx`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import {
  anillosDeFormas,
  centroDeAnillos,
  claseDeLectura,
  corrimientoParaDestapar,
  crearUbicacion,
  describirUbicacion,
  distanciaAlTerritorio,
  encuadreAlUbicar,
  plataformaDe,
  puntoALaVista,
  rumbo,
  type Anillo,
  type Lectura,
  type Rect,
} from './ubicacion'
import { ENCUADRE_CON_FRANJA, FRANJA_MARGEN_PX, seFueDelTerritorio, type Caja } from './encuadreMapa'
import { PanelDondeEstoy } from '../components/DondeEstoyPanel'

const PANEL = 'dondeEstoy'
// Encima de las cuadras (450), los nombres de calle (520) y las letras de manzana (600).
const PANEL_Z = '640'
const AZUL = '#1a66d9'
/** Cuánto se ve «Estás acá» cuando todo anda bien. Después queda el punto. */
export const CARTEL_FELIZ_MS = 4000
/** − y + (56 px cada uno, 8 entre los dos) más los márgenes y el aire entre los dos grupos. */
const ANCHO_PARA_EL_ZOOM_PX = 56 + 8 + 56 + 3 * FRANJA_MARGEN_PX

function entornoDelNavegador() {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  return {
    geo: nav && 'geolocation' in nav ? nav.geolocation : null,
    doc: typeof document === 'undefined' ? null : document,
    permisos: nav?.permissions ?? null,
  }
}

function crearCaja() {
  const caja = document.createElement('div')
  caja.className = 'dondeEstoy'
  // Lo que se toca en el control no llega al mapa: ni marca una manzana ni
  // empieza el dibujo con el dedo del conductor.
  L.DomEvent.disableClickPropagation(caja)
  L.DomEvent.disableScrollPropagation(caja)
  for (const tipo of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    caja.addEventListener(tipo, (e) => e.stopPropagation())
  }
  return caja
}

type Forma = { geometry_geojson?: unknown }

const limitesDe = (anillos: ReadonlyArray<Anillo>) =>
  L.latLngBounds(anillos.flatMap((anillo) => anillo.map(([lat, lng]) => L.latLng(lat, lng))))

const aCaja = (b: L.LatLngBounds): Caja => ({ sur: b.getSouth(), oeste: b.getWest(), norte: b.getNorth(), este: b.getEast() })

/**
 * Lo que de verdad se ve del mapa, en sus píxeles: sin lo que queda fuera de
 * la pantalla ni lo que tapa una barra de marcado fija o pegada abajo (C: con
 * 1,2 km el punto quedaba debajo de la barra y nada lo decía).
 */
function parteVisible(mapa: L.Map): Rect {
  const caja = mapa.getContainer().getBoundingClientRect()
  let abajoPantalla = typeof window === 'undefined' ? caja.bottom : window.innerHeight
  for (const barra of document.querySelectorAll<HTMLElement>('.barraMarcado')) {
    const r = barra.getBoundingClientRect()
    if (r.height && r.top > caja.top && r.top < abajoPantalla) abajoPantalla = r.top
  }
  return {
    izquierda: 0,
    arriba: Math.max(0, -caja.top),
    derecha: caja.width,
    abajo: Math.min(caja.height, abajoPantalla - caja.top),
  }
}

export function useDondeEstoy({
  activo,
  formas,
  fijo = false,
  alVolver,
}: {
  /** El mapa está a la vista. Cuando deja de estarlo se corta el GPS. */
  activo: boolean
  /** Las manzanas del territorio, como vienen de la base. */
  formas: ReadonlyArray<Forma>
  /** El mapa no se arrastra: nunca centra, encuadra. */
  fijo?: boolean
  /** Qué hace «Volver al territorio» si el mapa tiene su propio encuadre. */
  alVolver?: () => void
}) {
  const [ubicacion] = useState(() => crearUbicacion(entornoDelNavegador()))
  const estado = useSyncExternalStore(ubicacion.suscribir, ubicacion.estado, ubicacion.estado)
  const [caja] = useState(() => (typeof document === 'undefined' ? null : crearCaja()))
  const [plataforma] = useState(() =>
    typeof navigator === 'undefined' ? 'otra' : plataformaDe(navigator.userAgent, navigator.maxTouchPoints),
  )
  const anillos = useMemo(() => anillosDeFormas(formas), [formas])
  const anillosRef = useRef(anillos)
  const mapaRef = useRef<L.Map | null>(null)
  const capasRef = useRef<{ punto: L.CircleMarker; precision: L.Circle } | null>(null)
  // El primer dato después del toque mueve el mapa. Los que siguen, no: el
  // dedo manda.
  const encuadrarAlLlegar = useRef(false)
  const alVolverRef = useRef(alVolver)
  // La vista se fue del territorio (arrastre, «−» o «Dónde estoy» lejos).
  const [lejos, setLejos] = useState(false)
  // Tu punto quedó fuera de lo que se ve: hacia dónde está (grados), o null.
  const [rumboAlPunto, setRumboAlPunto] = useState<number | null>(null)

  const mirarElPunto = useCallback(() => {
    const mapa = mapaRef.current
    const { fase, lectura } = ubicacion.estado()
    if (!mapa || !lectura || fase !== 'ubicada') { setRumboAlPunto(null); return }
    try {
      const donde = L.latLng(lectura.lat, lectura.lng)
      if (puntoALaVista(mapa.latLngToContainerPoint(donde), parteVisible(mapa))) { setRumboAlPunto(null); return }
      const centro = mapa.getCenter()
      setRumboAlPunto(Math.round(rumbo([centro.lat, centro.lng], [lectura.lat, lectura.lng])))
    } catch {
      setRumboAlPunto(null)
    }
  }, [ubicacion])

  useEffect(() => {
    alVolverRef.current = alVolver
  }, [alVolver])

  const mirarSiSeFue = useCallback(() => {
    const mapa = mapaRef.current
    const anillosAhora = anillosRef.current
    if (!mapa || !anillosAhora.length) { setLejos(false); return }
    try {
      setLejos(seFueDelTerritorio(aCaja(mapa.getBounds()), aCaja(limitesDe(anillosAhora))))
    } catch {
      // Un mapa sin tamaño todavía no tiene vista.
      setLejos(false)
    }
  }, [])

  useEffect(() => {
    anillosRef.current = anillos
    mirarSiSeFue()
  }, [anillos, mirarSiSeFue])

  const distancia = estado.lectura
    ? distanciaAlTerritorio([estado.lectura.lat, estado.lectura.lng], anillos)
    : null
  const centroTerritorio = useMemo(() => centroDeAnillos(anillos), [anillos])
  const rumboAlTerritorio = estado.lectura && centroTerritorio
    ? rumbo([estado.lectura.lat, estado.lectura.lng], centroTerritorio)
    : null
  const descripcion = describirUbicacion(estado, { distancia, plataforma, rumboAlTerritorio, rumboAlPunto })

  // El estado feliz («Estás acá», buena señal, punto a la vista) no cambia
  // ninguna decisión después de leerlo: se muestra un rato y se va. Cada toque
  // en «Dónde estoy» lo vuelve a mostrar.
  const feliz = descripcion.clase === 'aca' && rumboAlPunto == null
  const [toques, setToques] = useState(0)
  const [yaVisto, setYaVisto] = useState<number | null>(null)
  useEffect(() => {
    if (!feliz) { setYaVisto(null); return }
    const reloj = window.setTimeout(() => setYaVisto(toques), CARTEL_FELIZ_MS)
    return () => window.clearTimeout(reloj)
  }, [feliz, toques])
  const vista = feliz && yaVisto === toques ? { ...descripcion, titulo: '', detalle: undefined } : descripcion

  // Ni el cartel ni el botón pueden tapar el punto (A): si lo tapan, el mapa
  // se corre lo justo para que se vea. Un mapa fijo no se mueve.
  const destapar = useCallback((donde: L.LatLng) => {
    const mapa = mapaRef.current
    if (!mapa || fijo || !caja) return
    try {
      const marco = mapa.getContainer().getBoundingClientRect()
      const r = caja.getBoundingClientRect()
      if (!r.width || !r.height) return
      const mover = corrimientoParaDestapar(mapa.latLngToContainerPoint(donde), {
        izquierda: r.left - marco.left,
        arriba: r.top - marco.top,
        derecha: r.right - marco.left,
        abajo: r.bottom - marco.top,
      }, 20, parteVisible(mapa))
      if (mover) mapa.panBy(mover, { animate: false })
    } catch {
      // Un mapa sin tamaño todavía no tiene vista.
    }
  }, [caja, fijo])

  const pintar = useCallback(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    // En pausa la última lectura puede ser vieja: mejor sin punto que un
    // punto que miente.
    const { fase, lectura } = ubicacion.estado()
    if (!lectura || fase !== 'ubicada') {
      capasRef.current?.punto.remove()
      capasRef.current?.precision.remove()
      capasRef.current = null
      return
    }
    const donde = L.latLng(lectura.lat, lectura.lng)
    if (capasRef.current) {
      capasRef.current.punto.setLatLng(donde)
      capasRef.current.precision.setLatLng(donde).setRadius(lectura.precision)
      destapar(donde)
      return
    }
    // Radio en metros: a cualquier zoom el círculo dice cuánto puede errar.
    const precision = L.circle(donde, {
      pane: PANEL,
      radius: lectura.precision,
      interactive: false,
      color: AZUL,
      weight: 2,
      opacity: 0.7,
      fillColor: AZUL,
      fillOpacity: 0.12,
    }).addTo(mapa)
    // 20 px de diámetro con 3 px de borde blanco: se ve sobre cualquier relleno.
    const punto = L.circleMarker(donde, {
      pane: PANEL,
      radius: 10,
      interactive: false,
      color: '#ffffff',
      weight: 3,
      opacity: 1,
      fillColor: AZUL,
      fillOpacity: 1,
    }).addTo(mapa)
    capasRef.current = { punto, precision }
    destapar(donde)
  }, [ubicacion, destapar])

  const encuadrar = useCallback(
    (lectura: Lectura) => {
      const mapa = mapaRef.current
      if (!mapa) return
      const anillosAhora = anillosRef.current
      const donde = L.latLng(lectura.lat, lectura.lng)
      const clase = claseDeLectura(lectura, distanciaAlTerritorio([lectura.lat, lectura.lng], anillosAhora))
      if (encuadreAlUbicar(clase, fijo) === 'centrar') {
        mapa.setView(donde, Math.max(mapa.getZoom(), 17), { animate: false })
        return
      }
      // Ya se ve: no hace falta mover un mapa que no se puede mover a mano.
      if (fijo && clase !== 'fuera' && mapa.getBounds().contains(donde)) return
      const juntos = anillosAhora.length ? limitesDe(anillosAhora) : L.latLngBounds(donde, donde)
      juntos.extend(donde)
      // Con el mismo relleno que todo encuadre: la franja de abajo queda libre.
      mapa.fitBounds(juntos, { ...ENCUADRE_CON_FRANJA, maxZoom: 17 })
    },
    [fijo],
  )

  const volverAlTerritorio = useCallback(() => {
    if (alVolverRef.current) { alVolverRef.current(); return }
    const mapa = mapaRef.current
    const anillosAhora = anillosRef.current
    if (!mapa || !anillosAhora.length) return
    mapa.fitBounds(limitesDe(anillosAhora), ENCUADRE_CON_FRANJA)
  }, [])

  // Llega una lectura: se mueve el punto y, si es la primera después del
  // toque, el mapa.
  useEffect(() => {
    if (estado.lectura && encuadrarAlLlegar.current) {
      encuadrarAlLlegar.current = false
      encuadrar(estado.lectura)
    }
    pintar()
    mirarElPunto()
  }, [estado, encuadrar, pintar, mirarElPunto])

  useEffect(() => {
    if (!activo) ubicacion.detener()
  }, [activo, ubicacion])

  // Al cerrar el mapa: GPS cortado. (No `destruir`: en desarrollo React monta
  // dos veces y el segundo montaje tiene que poder volver a pedir.)
  useEffect(() => () => ubicacion.detener(), [ubicacion])

  const tocar = useCallback(() => {
    setToques((n) => n + 1)
    const actual = ubicacion.estado()
    if (actual.fase === 'ubicada' && actual.lectura && ubicacion.vigilando()) {
      // Ya te sigue: el toque es «volver a mí».
      encuadrar(actual.lectura)
      return
    }
    encuadrarAlLlegar.current = true
    ubicacion.pedir()
  }, [encuadrar, ubicacion])

  const conectar = useCallback(
    (mapa: L.Map) => {
      mapaRef.current = mapa
      capasRef.current = null
      if (!mapa.getPane(PANEL)) {
        const panel = mapa.createPane(PANEL)
        panel.style.zIndex = PANEL_Z
        panel.style.pointerEvents = 'none'
      }
      if (caja) {
        const Control = L.Control.extend({ onAdd: () => caja, onRemove: () => {} })
        new Control({ position: 'bottomleft' }).addTo(mapa)
      }
      // El cartel nunca más alto que el mapa: si no entra, se desliza adentro
      // (con «Muy grande» el de permiso negado se cortaba 135 px, A). Y nunca
      // tan ancho que toque a − y +: en un mapa angosto «Dónde estoy» pasa a
      // dos renglones antes que encimarse.
      const medir = () => {
        if (!caja) return
        const { x: ancho, y: alto } = mapa.getSize()
        caja.style.maxHeight = alto > 40 ? `${alto - 20}px` : ''
        if (ancho > 0) {
          caja.style.setProperty('--ancho-mapa', `${ancho}px`)
          caja.style.setProperty('--ancho-boton', `${Math.max(96, ancho - ANCHO_PARA_EL_ZOOM_PX)}px`)
        }
      }
      medir()
      mapa.on('moveend zoomend', mirarSiSeFue)
      mapa.on('moveend zoomend resize', mirarElPunto)
      mapa.on('resize', medir)
      mapa.once('unload', () => {
        mapa.off('moveend zoomend', mirarSiSeFue)
        mapa.off('moveend zoomend resize', mirarElPunto)
        mapa.off('resize', medir)
        if (mapaRef.current !== mapa) return
        mapaRef.current = null
        capasRef.current = null
      })
      pintar()
      mirarSiSeFue()
    },
    [caja, pintar, mirarSiSeFue, mirarElPunto],
  )

  const control = caja
    ? createPortal(
        <PanelDondeEstoy
          vista={vista}
          ubicado={estado.fase === 'ubicada'}
          volver={vista.volver || lejos}
          onTocar={tocar}
          onVolver={volverAlTerritorio}
        />,
        caja,
      )
    : null

  return { conectar, control }
}
