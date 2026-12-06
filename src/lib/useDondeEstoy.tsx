/**
 * «Dónde estoy» sobre un mapa de Leaflet de la vista del hermano.
 *
 * Uso, en tres pasos y sin tocar el armado del mapa:
 *
 *   const ubicacion = useDondeEstoy({ activo, formas })
 *   ...al crear el mapa:  ubicacion.conectar(m)
 *   ...en el JSX:         {ubicacion.control}
 *
 * El botón va como control de Leaflet arriba a la derecha (lejos del + y −).
 * El punto azul y el círculo de precisión van en un panel propio que NO se
 * limpia con `capa.clearLayers()` y no toma toques: tocar sobre el punto marca
 * la manzana de abajo. Si el mapa se rearma (el del conductor lo hace a cada
 * toque), se vuelve a llamar a `conectar` y el punto pasa al mapa nuevo sin
 * cortar el GPS.
 *
 * La lógica (estados, permiso, distancia, palabras) está en `ubicacion.ts`; lo
 * que se ve, en `components/DondeEstoyPanel.tsx`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import {
  anillosDeFormas,
  claseDeLectura,
  crearUbicacion,
  describirUbicacion,
  distanciaAlTerritorio,
  encuadreAlUbicar,
  plataformaDe,
  type Anillo,
  type Lectura,
} from './ubicacion'
import { PanelDondeEstoy } from '../components/DondeEstoyPanel'

const PANEL = 'dondeEstoy'
// Encima de las letras de manzana (600) y de los nombres de calle (450).
const PANEL_Z = '640'
const AZUL = '#1a66d9'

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

export function useDondeEstoy({
  activo,
  formas,
  fijo = false,
}: {
  /** El mapa está a la vista. Cuando deja de estarlo se corta el GPS. */
  activo: boolean
  /** Las manzanas del territorio, como vienen de la base. */
  formas: ReadonlyArray<Forma>
  /** El mapa no se arrastra (el del conductor): nunca centra, encuadra. */
  fijo?: boolean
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

  useEffect(() => {
    anillosRef.current = anillos
  }, [anillos])

  const distancia = estado.lectura
    ? distanciaAlTerritorio([estado.lectura.lat, estado.lectura.lng], anillos)
    : null
  const vista = describirUbicacion(estado, { distancia, plataforma })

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
  }, [ubicacion])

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
      mapa.fitBounds(juntos.pad(0.08), { animate: false, maxZoom: 17 })
    },
    [fijo],
  )

  const volverAlTerritorio = useCallback(() => {
    const mapa = mapaRef.current
    const anillosAhora = anillosRef.current
    if (!mapa || !anillosAhora.length) return
    mapa.fitBounds(limitesDe(anillosAhora).pad(0.08), { animate: false })
  }, [])

  // Llega una lectura: se mueve el punto y, si es la primera después del
  // toque, el mapa.
  useEffect(() => {
    if (estado.lectura && encuadrarAlLlegar.current) {
      encuadrarAlLlegar.current = false
      encuadrar(estado.lectura)
    }
    pintar()
  }, [estado, encuadrar, pintar])

  useEffect(() => {
    if (!activo) ubicacion.detener()
  }, [activo, ubicacion])

  // Al cerrar el mapa: GPS cortado. (No `destruir`: en desarrollo React monta
  // dos veces y el segundo montaje tiene que poder volver a pedir.)
  useEffect(() => () => ubicacion.detener(), [ubicacion])

  const tocar = useCallback(() => {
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
        new Control({ position: 'topright' }).addTo(mapa)
      }
      mapa.once('unload', () => {
        if (mapaRef.current !== mapa) return
        mapaRef.current = null
        capasRef.current = null
      })
      pintar()
    },
    [caja, pintar],
  )

  const control = caja
    ? createPortal(<PanelDondeEstoy vista={vista} onTocar={tocar} onVolver={volverAlTerritorio} />, caja)
    : null

  return { conectar, control }
}
