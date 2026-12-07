import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { ponerFondo } from '../lib/fondoMapa'
import type { ManzanaFormaGeom } from '../lib/loadManzanaFormas'
import type { EstadoDelPunto as EstadoEnMapa, Limites } from '../lib/puntosEncuentroEdicion'

/**
 * El mapa de los puntos de encuentro: manzanas vigentes de fondo, los puntos
 * encima y, si hace falta, un alfiler que se mueve.
 *
 * Se usa dos veces: grande en la página (tocar un punto lo abre) y chico en la
 * hoja de un punto (mover el alfiler o ponerlo). El mapa se crea una sola vez
 * por montaje; lo que cambia llega por efectos y lo que se lee al tocar, por
 * un ref (mismo motivo que `MeetingPointPickerMap`: las funciones en línea
 * cambian en cada render y no pueden rearmar el mapa).
 *
 * Los estados no van solo por color: el activo es un punto lleno, el «sin
 * comprobar» un aro y el desactivado uno chico y gris. La leyenda de la
 * página dice cuál es cuál con palabras.
 */

export type PuntoEnMapa = { id: string; lat: number; lng: number; codigo: string | null; estado: EstadoEnMapa }
export type ManzanaEnMapa = { territoryId: string; geom: ManzanaFormaGeom }
export type EtiquetaDeTerritorio = { id: string; name: string; lat: number; lng: number }
export type Vista = { centro: [number, number]; zoom: number }

// El centro de los territorios, no el de la ciudad (igual que Cobertura).
const CENTRO_TERRITORIOS: [number, number] = [-31.531, -68.578]
const ZOOM_ETIQUETAS_PUNTOS = 15
const ZOOM_ETIQUETAS_TERRITORIOS = 13.5
const ZOOM_DEL_ALFILER = 17

const ESTILO_MANZANA: L.PathOptions = {
  color: '#9a9e96',
  weight: 1,
  fill: true,
  fillColor: '#e9e6dc',
  fillOpacity: 0.35,
}
const ESTILO_MANZANA_RESALTADA: L.PathOptions = {
  color: '#5f7d0a',
  weight: 1.5,
  fill: true,
  fillColor: '#f0f6dd',
  fillOpacity: 0.7,
}

function estiloDelPunto(estado: EstadoEnMapa, apagado: boolean): L.CircleMarkerOptions {
  const base: L.CircleMarkerOptions =
    estado === 'desactivado'
      ? { radius: 5, color: '#ffffff', weight: 1.5, fillColor: '#8a8f98', fillOpacity: 0.95 }
      : estado === 'sin-comprobar'
        ? { radius: 7, color: '#955408', weight: 3, fillColor: '#ffffff', fillOpacity: 1 }
        : { radius: 7, color: '#ffffff', weight: 2, fillColor: '#16191d', fillOpacity: 1 }
  return apagado ? { ...base, opacity: 0.45, fillOpacity: 0.35 } : base
}

const ICONO_ALFILER = L.divIcon({
  className: 'puntos-alfiler',
  html: '<span aria-hidden="true"></span>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
})

export function MapaPuntosEncuentro({
  manzanas,
  etiquetas = [],
  puntos,
  resaltarTerritorio = null,
  encuadre = null,
  vistaInicial = null,
  alTocarPunto,
  puntosApagados = false,
  alfiler = null,
  alfilerMovible = false,
  alMoverAlfiler,
  alCambiarVista,
  className = '',
  etiquetaAria,
}: {
  manzanas: readonly ManzanaEnMapa[]
  etiquetas?: readonly EtiquetaDeTerritorio[]
  puntos: readonly PuntoEnMapa[]
  /** Las manzanas de este territorio van en oliva. */
  resaltarTerritorio?: string | null
  /** Se encuadra cada vez que cambia `clave`, no cada vez que cambian los límites. */
  encuadre?: { clave: string; limites: Limites } | null
  vistaInicial?: Vista | null
  alTocarPunto?: (id: string) => void
  /** En la hoja de un punto, los demás se ven de referencia y no se tocan. */
  puntosApagados?: boolean
  alfiler?: { lat: number; lng: number } | null
  alfilerMovible?: boolean
  alMoverAlfiler?: (lat: number, lng: number) => void
  alCambiarVista?: (vista: Vista) => void
  className?: string
  etiquetaAria: string
}) {
  const cajaRef = useRef<HTMLDivElement | null>(null)
  const mapaRef = useRef<L.Map | null>(null)
  const lienzoRef = useRef<L.Canvas | null>(null)
  const capaManzanasRef = useRef<L.LayerGroup | null>(null)
  const capaEtiquetasRef = useRef<L.LayerGroup | null>(null)
  const capaPuntosRef = useRef<L.LayerGroup | null>(null)
  const manzanasPorTerritorioRef = useRef(new Map<string, L.Polygon[]>())
  const resaltadoRef = useRef<string | null>(null)
  const alfilerRef = useRef<L.Marker | null>(null)
  const ultimoEncuadreRef = useRef<string | null>(null)
  const vistaInicialRef = useRef(vistaInicial)
  const alfilerInicialRef = useRef(alfiler)

  // Lo que se lee al tocar o al soltar: siempre la última versión.
  const accionesRef = useRef({ alTocarPunto, alfilerMovible, alMoverAlfiler, alCambiarVista })
  useEffect(() => {
    accionesRef.current = { alTocarPunto, alfilerMovible, alMoverAlfiler, alCambiarVista }
  }, [alTocarPunto, alfilerMovible, alMoverAlfiler, alCambiarVista])

  useEffect(() => {
    const caja = cajaRef.current
    if (!caja) return
    const inicial = alfilerInicialRef.current
    const vista = vistaInicialRef.current
    const mapa = L.map(caja, { zoomSnap: 0.25, maxZoom: 21, scrollWheelZoom: false })
    if (inicial) mapa.setView([inicial.lat, inicial.lng], ZOOM_DEL_ALFILER)
    else if (vista) mapa.setView(vista.centro, vista.zoom)
    else mapa.setView(CENTRO_TERRITORIOS, 13)
    ponerFondo(L, mapa)

    // Tolerancia: un punto de 14 px se toca con el dedo aunque se erre por poco.
    const lienzo = L.canvas({ padding: 0.4, tolerance: 10 })
    // Leaflet 1.9 pierde la cuenta de un redibujo pendiente cuando redibuja
    // de una (al terminar de mover el mapa): si el mapa se cierra en ese
    // momento, el redibujo llega sin lienzo y tira «reading 'save'». Pasaba
    // al abrir y cerrar la hoja de un punto. Sin lienzo no hay nada que dibujar.
    const conLienzo = lienzo as unknown as { _ctx?: unknown; _redraw: () => void }
    const redibujar = conLienzo._redraw
    conLienzo._redraw = function (this: typeof conLienzo) {
      if (this._ctx) redibujar.call(this)
    }
    lienzoRef.current = lienzo
    capaManzanasRef.current = L.layerGroup().addTo(mapa)
    capaEtiquetasRef.current = L.layerGroup().addTo(mapa)
    capaPuntosRef.current = L.layerGroup().addTo(mapa)
    mapaRef.current = mapa

    const ajustarEtiquetas = () => {
      const zoom = mapa.getZoom()
      caja.classList.toggle('puntos-mapa-cerca', zoom >= ZOOM_ETIQUETAS_PUNTOS)
      caja.classList.toggle('puntos-mapa-medio', zoom >= ZOOM_ETIQUETAS_TERRITORIOS)
    }
    ajustarEtiquetas()
    mapa.on('zoomend', ajustarEtiquetas)
    mapa.on('moveend', () => {
      const centro = mapa.getCenter()
      accionesRef.current.alCambiarVista?.({ centro: [centro.lat, centro.lng], zoom: mapa.getZoom() })
    })
    mapa.on('click', (evento: L.LeafletMouseEvent) => {
      const { alfilerMovible: movible, alMoverAlfiler: mover } = accionesRef.current
      if (!movible || !mover) return
      mover(evento.latlng.lat, evento.latlng.lng)
    })

    const observador = new ResizeObserver(() => mapa.invalidateSize())
    observador.observe(caja)
    const manzanasPorTerritorio = manzanasPorTerritorioRef.current
    return () => {
      observador.disconnect()
      mapa.remove()
      mapaRef.current = null
      lienzoRef.current = null
      alfilerRef.current = null
      manzanasPorTerritorio.clear()
    }
  }, [])

  // Las manzanas: miles de polígonos, se dibujan una vez por lista.
  useEffect(() => {
    const capa = capaManzanasRef.current
    const lienzo = lienzoRef.current
    if (!capa || !lienzo) return
    capa.clearLayers()
    const porTerritorio = manzanasPorTerritorioRef.current
    porTerritorio.clear()
    for (const manzana of manzanas) {
      const anillo = manzana.geom.coordinates[0]
      if (!anillo || anillo.length < 3) continue
      const resaltada = manzana.territoryId === resaltadoRef.current
      const poligono = L.polygon(
        anillo.map(([lng, lat]) => [lat, lng] as [number, number]),
        { ...(resaltada ? ESTILO_MANZANA_RESALTADA : ESTILO_MANZANA), renderer: lienzo, interactive: false },
      ).addTo(capa)
      const lista = porTerritorio.get(manzana.territoryId) ?? []
      lista.push(poligono)
      porTerritorio.set(manzana.territoryId, lista)
    }
  }, [manzanas])

  // Cambiar el territorio resaltado no rearma los polígonos: les cambia el estilo.
  useEffect(() => {
    const anterior = resaltadoRef.current
    resaltadoRef.current = resaltarTerritorio
    if (anterior === resaltarTerritorio) return
    const porTerritorio = manzanasPorTerritorioRef.current
    if (anterior) porTerritorio.get(anterior)?.forEach((p) => p.setStyle(ESTILO_MANZANA))
    if (resaltarTerritorio) porTerritorio.get(resaltarTerritorio)?.forEach((p) => p.setStyle(ESTILO_MANZANA_RESALTADA))
  }, [resaltarTerritorio])

  useEffect(() => {
    const capa = capaEtiquetasRef.current
    if (!capa) return
    capa.clearLayers()
    for (const etiqueta of etiquetas) {
      L.marker([etiqueta.lat, etiqueta.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'puntos-territorio-numero',
          html: `<span>${escaparHtml(etiqueta.name)}</span>`,
          iconSize: [48, 24],
          iconAnchor: [24, 12],
        }),
      }).addTo(capa)
    }
  }, [etiquetas])

  useEffect(() => {
    const capa = capaPuntosRef.current
    const lienzo = lienzoRef.current
    if (!capa || !lienzo) return
    capa.clearLayers()
    // Los desactivados abajo: un punto que se usa no queda tapado por uno que no.
    const ordenados = [...puntos].sort((a, b) => peso(a.estado) - peso(b.estado))
    for (const punto of ordenados) {
      const marca = L.circleMarker([punto.lat, punto.lng], {
        ...estiloDelPunto(punto.estado, puntosApagados),
        renderer: lienzo,
        interactive: !puntosApagados,
        bubblingMouseEvents: false,
      }).addTo(capa)
      if (punto.codigo && !puntosApagados) {
        marca.bindTooltip(escaparHtml(punto.codigo), {
          permanent: true,
          direction: 'right',
          offset: [8, 0],
          className: `puntos-etiqueta puntos-etiqueta-${punto.estado}`,
          interactive: false,
        })
      }
      if (!puntosApagados) {
        marca.on('click', () => accionesRef.current.alTocarPunto?.(punto.id))
      }
    }
  }, [puntos, puntosApagados])

  // El alfiler: se crea, se mueve o se saca; arrastrable solo cuando se puede mover.
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    if (!alfiler) {
      alfilerRef.current?.remove()
      alfilerRef.current = null
      return
    }
    const posicion = L.latLng(alfiler.lat, alfiler.lng)
    const marca = alfilerRef.current
    if (!marca) {
      const nueva = L.marker(posicion, {
        icon: ICONO_ALFILER,
        draggable: alfilerMovible,
        keyboard: false,
        zIndexOffset: 1000,
        autoPan: true,
      }).addTo(mapa)
      nueva.on('dragend', () => {
        const donde = nueva.getLatLng()
        accionesRef.current.alMoverAlfiler?.(donde.lat, donde.lng)
      })
      alfilerRef.current = nueva
    } else if (!marca.getLatLng().equals(posicion)) {
      marca.setLatLng(posicion)
    }
    if (!mapa.getBounds().pad(-0.1).contains(posicion)) {
      mapa.panTo(posicion)
    }
  }, [alfiler, alfilerMovible])

  useEffect(() => {
    const marca = alfilerRef.current
    if (!marca?.dragging) return
    if (alfilerMovible) marca.dragging.enable()
    else marca.dragging.disable()
    cajaRef.current?.classList.toggle('puntos-mapa-moviendo', alfilerMovible)
  }, [alfilerMovible, alfiler])

  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !encuadre || ultimoEncuadreRef.current === encuadre.clave) return
    ultimoEncuadreRef.current = encuadre.clave
    // Sin animación: si la pestaña no está a la vista, la animación de zoom no
    // termina y el mapa queda a medio acercar, con los puntos enormes.
    mapa.fitBounds(encuadre.limites, { padding: [24, 24], maxZoom: 17, animate: false })
  }, [encuadre])

  return <div ref={cajaRef} className={`puntos-mapa ${className}`.trim()} role="region" aria-label={etiquetaAria} />
}

function peso(estado: EstadoEnMapa): number {
  return estado === 'desactivado' ? 0 : estado === 'activo' ? 1 : 2
}

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (letra) => `&#${letra.charCodeAt(0)};`)
}
