import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet-draw'
import { area } from '@turf/area'
import { booleanIntersects } from '@turf/boolean-intersects'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { difference } from '@turf/difference'
import { featureCollection, point, polygon } from '@turf/helpers'
import { intersect } from '@turf/intersect'
import { union } from '@turf/union'
import { Link } from 'react-router-dom'
import { Modal } from './Modal'
import { useAuth } from '../context/useAuth'
import { canOpenAdminPanel } from '../lib/access'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { ordenarTerritorios } from '../lib/ordenarTerritorios'
import { rotuloTerritorio } from '../lib/salidaEtiquetas'
import { getTerritoryDeepLinkTransition } from '../lib/territoryDeepLink'
import { crearCargadorTeselasExportacion, ponerFondo } from '../lib/fondoMapa'
import { separarRoces, ubicarNumeros, type NumeroAUbicar } from '../lib/ubicarNumeros'
import { cajaDelGrueso } from '../lib/cajaDelGrueso'
import { loadManzanaFormas, type ManzanaForma } from '../lib/loadManzanaFormas'
import {
  createSupabaseEditorTransport,
  loadEditorCandidates,
  publishEditorPublicationV2,
  reviewEditorPublicationV2,
  saveEditorDraft,
  type EditorCandidate,
} from '../features/map-editor/data/editorRepository.ts'
import {
  loadEditorWorkspace,
  type LoadedEditorWorkspace,
} from '../features/map-editor/data/loadEditorWorkspace.ts'
import {
  addBlock,
  assignBlocks,
  commitEditorChange,
  createEditorHistory,
  mergeBlocks,
  redoEditorChange,
  relabelTerritoryBlocks,
  removeBlock,
  setManualSideGroups,
  splitBlock,
  undoEditorChange,
  updateBlockGeometry,
} from '../features/map-editor/model/editorDocument.ts'
import { encodeEditorDraftState } from '../features/map-editor/model/draftCodec.ts'
import { publicationAttemptStore } from '../features/map-editor/data/publicationAttempt.ts'
import { editorRecoveryStore } from '../features/map-editor/data/localRecovery.ts'
import {
  buildAtomicPublicationV2,
  createPublicationSnapshot,
  publicationStillMatches,
} from '../features/map-editor/model/publication.ts'
import {
  mergeAdjacentPolygons,
  splitPolygonByLine,
} from '../features/map-editor/geometry/polygonOperations.ts'
import { groupsForBlock, polygonCenter } from '../features/map-editor/geometry/blockGeometry.ts'
import type { EditorHistory, EditorPolygon } from '../features/map-editor/model/types.ts'
import { Icono } from './Icono'

L.drawLocal.draw.toolbar.buttons.polygon = 'Polígono'
L.drawLocal.draw.toolbar.buttons.rectangle = 'Rectángulo'
L.drawLocal.draw.toolbar.actions.title = 'Cancelar dibujo'
L.drawLocal.draw.toolbar.actions.text = 'Cancelar'
L.drawLocal.draw.toolbar.finish.title = 'Terminar polígono'
L.drawLocal.draw.toolbar.finish.text = 'Terminar'
L.drawLocal.draw.toolbar.undo.title = 'Quitar último punto'
L.drawLocal.draw.toolbar.undo.text = 'Deshacer'
L.drawLocal.draw.handlers.polygon.tooltip.start = 'Tocá para marcar el primer punto.'
L.drawLocal.draw.handlers.polygon.tooltip.cont = 'Seguí tocando para continuar el contorno.'
L.drawLocal.draw.handlers.polygon.tooltip.end = 'Tocá el primer punto para cerrar el polígono.'
L.drawLocal.draw.handlers.rectangle.tooltip.start = 'Hacé clic y arrastrá para dibujar un rectángulo.'
L.drawLocal.edit.toolbar.buttons.edit = 'Editar territorio'
L.drawLocal.edit.toolbar.buttons.editDisabled = 'No hay territorios editables'
L.drawLocal.edit.toolbar.buttons.remove = 'Retirar territorio'
L.drawLocal.edit.toolbar.buttons.removeDisabled = 'No hay territorios para retirar'
L.drawLocal.edit.toolbar.actions.save.title = 'Guardar cambios'
L.drawLocal.edit.toolbar.actions.save.text = 'Guardar'
L.drawLocal.edit.toolbar.actions.cancel.title = 'Cancelar edición'
L.drawLocal.edit.toolbar.actions.cancel.text = 'Cancelar'
L.drawLocal.edit.toolbar.actions.clearAll.title = 'Quitar todos los contornos'
L.drawLocal.edit.toolbar.actions.clearAll.text = 'Borrar todo'
L.drawLocal.edit.handlers.edit.tooltip.text = 'Arrastrá los puntos para ajustar el territorio.'
L.drawLocal.edit.handlers.edit.tooltip.subtext = 'Guardá cuando termines.'
L.drawLocal.edit.handlers.remove.tooltip.text = 'Tocá un territorio para retirarlo.'

const SAN_JUAN_CENTER: L.LatLngExpression = [-31.5375, -68.5364]

/* Desde acá se ven las manzanas. Más lejos, una manzana mide tres píxeles:
   las letras ya se ocultaban por eso, y las formas -que es lo que hay que ir
   a buscar a la base- no tenían por qué correr otra suerte. */
const MANZANA_ZOOM = 15
const EDITOR_CANDIDATE_ZOOM = 14
const DEFAULT_COMPANY_NAME = 'Territorios San Juan'
const SNAP_DISTANCE_PX = 16
const TERRITORY_COLORS = [
  '#d97706',
  '#2563eb',
  '#16a34a',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#ea580c',
  '#db2777',
]

type TerritoryPolygon = {
  type: 'Polygon'
  coordinates: [number, number][][]
  color?: string
}

type TerritoryRecord = {
  id: string
  name: string
  description: string | null
  polygon_geojson: TerritoryPolygon
  created_at: string
}

/**
 * Formas de las manzanas.
 *
 * La forma vive en territorio_manzanas.geometry_geojson y es lo único que se
 * dibuja. No hay respaldo: antes se caía a public/datos/manzanas-territorios.json
 * cuando la base no traía la forma, pero ese archivo se indexa por el `name`
 * del territorio y sus letras NO son las de la base (se generó reasignando
 * letras N->S / O->E). Al cruzarlo con la base, 412 de 508 coincidencias por
 * letra tenían la forma de otra manzana: emparejar por letra daba el
 * polígono equivocado en cuatro de cada cinco casos, sin fallar.
 *
 * Si la base no trae forma, se dice (ver `avisoDeFormas`) y se dejan
 * los puntos de las manzanas, que sí son de la base. Un mapa que avisa que le
 * falta algo es mejor que uno que muestra otra cosa.
 *
 * El archivo sigue en public/datos porque lo usan scripts y vista-hermano.html.
 */
type TerritoryBlockRecord = {
  id: string
  territory_id: string
  label: string
  lat: number
  lng: number
  created_at: string
  geometry_geojson?: { type: 'Polygon'; coordinates: [number, number][][] } | null
}

type TerritoryListItem = TerritoryRecord & {
  code: string
  companyName: string
  isActive: boolean
  color: string
}

type SanJuanMapProps = {
  initialTerritoryId?: string | null
  editingEnabled?: boolean
  onPendingChange?: (pending: boolean) => void
}

type PdfPoint = {
  x: number
  y: number
}

type LngLatBounds = {
  minLng: number
  maxLng: number
  minLat: number
  maxLat: number
}

type MapSnapshotResult = {
  dataUrl: string
  zoom: number
  territoryHotspots: PdfTerritoryHotspot[]
}

type MapSnapshotOptions = {
  paddingRatio?: number
  targetFillRatio?: number
  maxZoom?: number
}

type PdfTerritoryHotspot = {
  territoryId: string
  label: string
  x: number
  y: number
}

const TILE_SIZE = 256

// El mapa no inventa formas: si la base no trae manzanas dibujadas para el
// territorio elegido, lo dice con estas palabras.
const AVISO_SIN_MANZANAS = 'Este territorio todavía no tiene manzanas publicadas.'
const AVISO_FORMAS_CON_ERROR =
  'No pudimos traer las manzanas de este territorio. Probá de nuevo en un rato.'

function formatTerritoryDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function buildTerritoryCode(index: number) {
  return `TSJ-${String(index + 1).padStart(3, '0')}`
}

function getTerritoryColor(index: number, color?: string | null) {
  return color ?? TERRITORY_COLORS[index % TERRITORY_COLORS.length]
}

/* Vista de solo lectura: se dibuja como el mapa del editor
   (editor-manzanas.html): cada manzana con el color de su territorio
   (relleno .60 de lejos y .40 de cerca, borde de 1,6 px; el territorio
   abierto .68 y 2,5 px), el número del territorio en una bolita sobre su
   manzana más grande, y las letras sólo desde el zoom 16 y sólo del
   territorio abierto. */
const ZOOM_LETRAS_LECTURA = 16

function escapeHtml(texto: string) {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

type PuntoLngLat = [number, number]

/** Un punto que cae adentro del anillo: el centro del área y, si cae afuera
 *  (manzana en L), el del cuadro que la contiene recorrido de a poco. */
function puntoDeRotulo(anillo: PuntoLngLat[]): PuntoLngLat {
  let area2 = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < anillo.length - 1; i += 1) {
    const [x0, y0] = anillo[i]
    const [x1, y1] = anillo[i + 1]
    const cruz = x0 * y1 - x1 * y0
    area2 += cruz
    cx += (x0 + x1) * cruz
    cy += (y0 + y1) * cruz
  }
  const promedio = (): PuntoLngLat => [
    anillo.reduce((total, p) => total + p[0], 0) / anillo.length,
    anillo.reduce((total, p) => total + p[1], 0) / anillo.length,
  ]
  const dentro = (p: PuntoLngLat) => {
    try {
      return booleanPointInPolygon(point(p), polygon([anillo]))
    } catch {
      return true
    }
  }
  if (Math.abs(area2) > 1e-18) {
    const centro: PuntoLngLat = [cx / (3 * area2), cy / (3 * area2)]
    if (dentro(centro)) return centro
  }
  const medio = promedio()
  if (dentro(medio)) return medio
  return anillo[0]
}

/** Cuántas manzanas se ofrecen, como mucho, para poner el número de un territorio. */
const LUGARES_PARA_EL_NUMERO = 12
/** Una manzana muy chica al lado de la mayor no sirve de apoyo para el número. */
const MENOR_LUGAR_PARA_EL_NUMERO = 0.05

/** Dónde puede ir el número de un territorio: sobre sus manzanas, de la más
 *  grande a la más chica. La primera es la preferida; las demás sirven para
 *  correrlo cuando se pisa con el de un vecino. */
function puntosDeNumero(anillos: PuntoLngLat[][]): PuntoLngLat[] {
  const porTamano = anillos
    .filter((anillo) => anillo.length >= 4)
    .map((anillo) => {
      let area2 = 0
      for (let i = 0; i < anillo.length - 1; i += 1) {
        area2 += anillo[i][0] * anillo[i + 1][1] - anillo[i + 1][0] * anillo[i][1]
      }
      return { anillo, tamano: Math.abs(area2) }
    })
    .sort((a, b) => b.tamano - a.tamano)
  if (porTamano.length === 0) return []
  const piso = porTamano[0].tamano * MENOR_LUGAR_PARA_EL_NUMERO
  return porTamano
    .filter((item, i) => i === 0 || item.tamano >= piso)
    .slice(0, LUGARES_PARA_EL_NUMERO)
    .map((item) => puntoDeRotulo(item.anillo))
}

/** El encuadre inicial va por el grueso de los territorios: uno alejado del
 *  resto (hay uno al noreste) no tiene que achicar todo el mapa. La cuenta
 *  está en src/lib/cajaDelGrueso.ts, que también usa el mapa de cobertura. */
function encuadreDelGrueso(cajas: L.LatLngBounds[]): L.LatLngBounds | null {
  const grueso = cajaDelGrueso(
    cajas
      .filter((caja) => caja.isValid())
      .map((caja) => ({ sur: caja.getSouth(), oeste: caja.getWest(), norte: caja.getNorth(), este: caja.getEast() })),
  )
  return grueso ? new L.LatLngBounds([grueso.sur, grueso.oeste], [grueso.norte, grueso.este]) : null
}

function geometryToLayer(
  geometry: TerritoryPolygon,
  options: L.GeoJSONOptions = {},
) {
  const feature = {
    type: 'Feature',
    properties: {},
    geometry: geometry as unknown as GeoJSON.Polygon,
  } as GeoJSON.Feature<GeoJSON.Polygon>

  return L.geoJSON(
    feature,
    options,
  )
}

function getPolygonVertexCount(geometry: TerritoryPolygon | null) {
  if (!geometry?.coordinates?.[0]?.length) {
    return 0
  }

  const ring = geometry.coordinates[0]
  const first = ring[0]
  const last = ring[ring.length - 1]

  if (
    ring.length > 1 &&
    first &&
    last &&
    first[0] === last[0] &&
    first[1] === last[1]
  ) {
    return ring.length - 1
  }

  return ring.length
}

function getGeometryBounds(geometry: TerritoryPolygon) {
  return geometryToLayer(geometry).getBounds()
}

function getPolygonVertices(geometry: TerritoryPolygon) {
  const ring = geometry.coordinates[0] ?? []

  if (
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  ) {
    return ring.slice(0, -1)
  }

  return ring
}

function getAllTerritoryVertices(territories: TerritoryListItem[]) {
  return territories.flatMap((territory) =>
    getPolygonVertices(territory.polygon_geojson),
  )
}

function hexToRgb(hexColor: string) {
  const cleanColor = hexColor.replace('#', '')
  const fallback = { r: 217, g: 119, b: 6 }

  if (cleanColor.length !== 6) {
    return fallback
  }

  const parsed = Number.parseInt(cleanColor, 16)

  if (Number.isNaN(parsed)) {
    return fallback
  }

  return {
    r: (parsed >> 16) & 255,
    g: (parsed >> 8) & 255,
    b: parsed & 255,
  }
}

function getPdfTerritoryLabel(territory: TerritoryListItem) {
  return territory.name.trim() || territory.code
}

function getNextBlockLabel(blocks: TerritoryBlockRecord[]) {
  const usedLabels = new Set(blocks.map((block) => block.label.toLowerCase()))
  const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('')
  const nextLetter = alphabet.find((letter) => !usedLabels.has(letter))

  if (nextLetter) {
    return nextLetter
  }

  return String(blocks.length + 1)
}

function isLngLatInsideTerritory(
  lngLat: [number, number],
  territory: TerritoryRecord | TerritoryListItem,
) {
  try {
    return booleanPointInPolygon(
      point(lngLat),
      polygon(territory.polygon_geojson.coordinates),
    )
  } catch {
    return false
  }
}

function normalizeTerritoryBlock(block: TerritoryBlockRecord) {
  return {
    ...block,
    lat: Number(block.lat),
    lng: Number(block.lng),
  }
}

function getPolygonCenter(points: PdfPoint[]) {
  const usablePoints =
    points.length > 1 &&
    points[0].x === points[points.length - 1].x &&
    points[0].y === points[points.length - 1].y
      ? points.slice(0, -1)
      : points

  if (usablePoints.length === 0) {
    return { x: 0, y: 0 }
  }

  return usablePoints.reduce(
    (center, point) => ({
      x: center.x + point.x / usablePoints.length,
      y: center.y + point.y / usablePoints.length,
    }),
    { x: 0, y: 0 },
  )
}

function getLngLatBoundsFromTerritories(territories: TerritoryListItem[]) {
  const vertices = getAllTerritoryVertices(territories)

  if (vertices.length === 0) {
    return null
  }

  return vertices.reduce<LngLatBounds>(
    (bounds, [lng, lat]) => ({
      minLng: Math.min(bounds.minLng, lng),
      maxLng: Math.max(bounds.maxLng, lng),
      minLat: Math.min(bounds.minLat, lat),
      maxLat: Math.max(bounds.maxLat, lat),
    }),
    {
      minLng: Number.POSITIVE_INFINITY,
      maxLng: Number.NEGATIVE_INFINITY,
      minLat: Number.POSITIVE_INFINITY,
      maxLat: Number.NEGATIVE_INFINITY,
    },
  )
}

function padLngLatBounds(bounds: LngLatBounds, paddingRatio = 0.035) {
  const lngPadding = Math.max((bounds.maxLng - bounds.minLng) * paddingRatio, 0.00045)
  const latPadding = Math.max((bounds.maxLat - bounds.minLat) * paddingRatio, 0.00045)

  return {
    minLng: bounds.minLng - lngPadding,
    maxLng: bounds.maxLng + lngPadding,
    minLat: bounds.minLat - latPadding,
    maxLat: bounds.maxLat + latPadding,
  }
}

function lngLatToWorldPixel(lng: number, lat: number, zoom: number) {
  const sinLat = Math.sin((lat * Math.PI) / 180)
  const clampedSinLat = Math.min(Math.max(sinLat, -0.9999), 0.9999)
  const scale = TILE_SIZE * 2 ** zoom

  return {
    x: ((lng + 180) / 360) * scale,
    y:
      (0.5 -
        Math.log((1 + clampedSinLat) / (1 - clampedSinLat)) /
          (4 * Math.PI)) *
      scale,
  }
}

function getBoundsCenter(bounds: LngLatBounds) {
  return {
    lng: (bounds.minLng + bounds.maxLng) / 2,
    lat: (bounds.minLat + bounds.maxLat) / 2,
  }
}

function getBestTileZoom(bounds: LngLatBounds, width: number, height: number) {
  for (let zoom = 18; zoom >= 11; zoom -= 1) {
    const northWest = lngLatToWorldPixel(
      bounds.minLng,
      bounds.maxLat,
      zoom,
    )
    const southEast = lngLatToWorldPixel(
      bounds.maxLng,
      bounds.minLat,
      zoom,
    )

    if (
      Math.abs(southEast.x - northWest.x) <= width &&
      Math.abs(southEast.y - northWest.y) <= height
    ) {
      return zoom
    }
  }

  return 11
}

function loadTileImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`No se pudo cargar el mapa base: ${src}`))
    image.src = src
  })
}

async function mapWithConcurrency<Item, Result>(
  items: Item[],
  concurrency: number,
  mapper: (item: Item) => Promise<Result>,
) {
  const results = new Array<Result>(items.length)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await mapper(items[index])
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  )

  return results
}

function drawPdfMapOverlay(
  context: CanvasRenderingContext2D,
  territories: TerritoryListItem[],
  blocks: TerritoryBlockRecord[],
  project: ([lng, lat]: [number, number]) => PdfPoint,
) {
  territories.forEach((territory) => {
    const color = territory.color
    const points = getPolygonVertices(territory.polygon_geojson).map(project)

    if (points.length < 3) {
      return
    }

    context.save()
    context.beginPath()
    points.forEach((point, index) => {
      if (index === 0) {
        context.moveTo(point.x, point.y)
      } else {
        context.lineTo(point.x, point.y)
      }
    })
    context.closePath()
    context.globalAlpha = 0.1
    context.fillStyle = color
    context.fill()
    context.lineJoin = 'round'
    context.lineCap = 'round'
    context.globalAlpha = 0.34
    context.strokeStyle = '#ffffff'
    context.lineWidth = 4.5
    context.stroke()
    context.globalAlpha = 0.58
    context.strokeStyle = color
    context.lineWidth = 2.4
    context.stroke()
    context.globalAlpha = 0.32
    context.strokeStyle = '#2f2a27'
    context.lineWidth = 0.5
    context.stroke()
    context.globalAlpha = 1

    const center = getPolygonCenter(points)
    context.fillStyle = '#ffffff'
    context.strokeStyle = color
    context.lineWidth = 3
    context.beginPath()
    context.arc(center.x, center.y, 21, 0, Math.PI * 2)
    context.fill()
    context.stroke()
    context.fillStyle = '#0284c7'
    context.font = 'bold 24px Arial'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(getPdfTerritoryLabel(territory), center.x, center.y + 1)
    context.restore()
  })

  blocks.forEach((block) => {
    const position = project([block.lng, block.lat])

    context.save()
    context.fillStyle = '#ffffff'
    context.strokeStyle = '#9c2d91'
    context.lineWidth = 3
    context.beginPath()
    context.arc(position.x, position.y, 14, 0, Math.PI * 2)
    context.fill()
    context.stroke()
    context.fillStyle = '#a72d99'
    context.font = 'bold 20px Arial'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(block.label, position.x, position.y + 1)
    context.restore()
  })
}

async function renderTerritoriesMapSnapshot(
  territories: TerritoryListItem[],
  blocks: TerritoryBlockRecord[],
  width: number,
  height: number,
  options: MapSnapshotOptions = {},
): Promise<MapSnapshotResult> {
  const bounds = getLngLatBoundsFromTerritories(territories)

  if (!bounds) {
    throw new Error('No hay coordenadas de territorios para renderizar el plano.')
  }

  const {
    paddingRatio = 0.035,
    targetFillRatio = 0.86,
    maxZoom = 18,
  } = options
  const paddedBounds = padLngLatBounds(bounds, paddingRatio)
  const baseZoom = getBestTileZoom(paddedBounds, width * 1.6, height * 1.6)
  const zoom = Math.min(maxZoom, baseZoom + 1)
  const center = getBoundsCenter(paddedBounds)
  const northWest = lngLatToWorldPixel(paddedBounds.minLng, paddedBounds.maxLat, zoom)
  const southEast = lngLatToWorldPixel(paddedBounds.maxLng, paddedBounds.minLat, zoom)
  const boundsPixelWidth = Math.max(Math.abs(southEast.x - northWest.x), 1)
  const boundsPixelHeight = Math.max(Math.abs(southEast.y - northWest.y), 1)
  const canvasAspectRatio = width / height
  const viewportFromWidth = boundsPixelWidth / targetFillRatio
  const viewportFromHeight = boundsPixelHeight / targetFillRatio
  let viewportWidth = Math.max(viewportFromWidth, viewportFromHeight * canvasAspectRatio)
  let viewportHeight = viewportWidth / canvasAspectRatio

  if (viewportHeight < viewportFromHeight) {
    viewportHeight = viewportFromHeight
    viewportWidth = viewportHeight * canvasAspectRatio
  }

  const centerWorld = lngLatToWorldPixel(center.lng, center.lat, zoom)
  const topLeft = {
    x: centerWorld.x - viewportWidth / 2,
    y: centerWorld.y - viewportHeight / 2,
  }
  const worldToCanvasScale = width / viewportWidth
  const minTileX = Math.floor(topLeft.x / TILE_SIZE)
  const minTileY = Math.floor(topLeft.y / TILE_SIZE)
  const maxTileX = Math.floor((topLeft.x + viewportWidth) / TILE_SIZE)
  const maxTileY = Math.floor((topLeft.y + viewportHeight) / TILE_SIZE)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  canvas.width = width
  canvas.height = height

  if (!context) {
    throw new Error('El navegador no pudo preparar el mapa para PDF.')
  }

  context.fillStyle = '#f8f5ee'
  context.fillRect(0, 0, width, height)

  const tileCoordinates = Array.from({ length: maxTileX - minTileX + 1 }).flatMap(
    (_, xIndex) =>
      Array.from({ length: maxTileY - minTileY + 1 }).flatMap((_unused, yIndex) => {
        const tileX = minTileX + xIndex
        const tileY = minTileY + yIndex
        const maxTile = 2 ** zoom

        if (tileX < 0 || tileY < 0 || tileX >= maxTile || tileY >= maxTile) {
          return []
        }

        return [{ tileX, tileY }]
      }),
  )
  // El mismo fondo que se ve en pantalla (MapTiler con clave, con vuelta a
  // OpenStreetMap si falla), no OpenStreetMap a ciegas.
  const teselas = crearCargadorTeselasExportacion(loadTileImage)
  const tiles = await mapWithConcurrency(
    tileCoordinates,
    4,
    async ({ tileX, tileY }) => ({
      tileX,
      tileY,
      image: (await teselas.cargar(zoom, tileX, tileY)).imagen,
    }),
  )

  tiles.forEach(({ image, tileX, tileY }) => {
    context.drawImage(
      image,
      Math.round((tileX * TILE_SIZE - topLeft.x) * worldToCanvasScale),
      Math.round((tileY * TILE_SIZE - topLeft.y) * worldToCanvasScale),
      Math.ceil(TILE_SIZE * worldToCanvasScale),
      Math.ceil(TILE_SIZE * worldToCanvasScale),
    )
  })

  const territoryIds = new Set(territories.map((territory) => territory.id))
  const visibleBlocks = blocks.filter((block) => territoryIds.has(block.territory_id))
  const projectCanvasPoint = ([lng, lat]: [number, number]) => {
    const worldPoint = lngLatToWorldPixel(lng, lat, zoom)

    return {
      x: (worldPoint.x - topLeft.x) * worldToCanvasScale,
      y: (worldPoint.y - topLeft.y) * worldToCanvasScale,
    }
  }
  const territoryHotspots = territories
    .map((territory) => {
      const points = getPolygonVertices(territory.polygon_geojson).map(projectCanvasPoint)

      if (points.length < 3) {
        return null
      }

      const centerPoint = getPolygonCenter(points)

      return {
        territoryId: territory.id,
        label: getPdfTerritoryLabel(territory),
        x: centerPoint.x,
        y: centerPoint.y,
      }
    })
    .filter((hotspot): hotspot is PdfTerritoryHotspot => hotspot !== null)

  drawPdfMapOverlay(context, territories, visibleBlocks, projectCanvasPoint)

  // Se nombra a quien hizo el fondo que quedó en la imagen: con MapTiler son
  // dos, y el recuadro se ajusta al texto.
  const credito = teselas.credito()
  context.font = 'bold 20px Arial'
  const anchoDelCredito = Math.ceil(context.measureText(credito).width)
  context.fillStyle = 'rgba(255, 255, 255, 0.86)'
  context.fillRect(12, height - 40, anchoDelCredito + 32, 28)
  context.fillStyle = '#3f342d'
  context.fillText(credito, 28, height - 20)

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    zoom,
    territoryHotspots,
  }
}

function groupTerritoriesForPdfDetails(territories: TerritoryListItem[]) {
  const bounds = getLngLatBoundsFromTerritories(territories)

  if (!bounds || territories.length <= 14) {
    return [{ title: 'Detalle', territories }]
  }

  const targetPerSector = 6
  const totalSectors = Math.max(4, Math.ceil(territories.length / targetPerSector))
  const boundsWidth = Math.max(bounds.maxLng - bounds.minLng, 0.0001)
  const boundsHeight = Math.max(bounds.maxLat - bounds.minLat, 0.0001)
  const aspectRatio = boundsWidth / boundsHeight
  const columns = Math.max(2, Math.ceil(Math.sqrt(totalSectors * aspectRatio)))
  const rows = Math.max(2, Math.ceil(totalSectors / columns))
  const groups = Array.from({ length: columns * rows }, (_unused, index) => ({
    title: `Sector ${index + 1}`,
    territories: [] as TerritoryListItem[],
  }))

  territories.forEach((territory) => {
    const vertices = getPolygonVertices(territory.polygon_geojson)
    const center = vertices.reduce(
      (result, [lng, lat]) => ({
        lng: result.lng + lng / vertices.length,
        lat: result.lat + lat / vertices.length,
      }),
      { lng: 0, lat: 0 },
    )
    const column = Math.min(
      columns - 1,
      Math.max(
        0,
        Math.floor(
          ((center.lng - bounds.minLng) / Math.max(bounds.maxLng - bounds.minLng, 0.0001)) *
            columns,
        ),
      ),
    )
    const row = Math.min(
      rows - 1,
      Math.max(
        0,
        Math.floor(
          ((bounds.maxLat - center.lat) / Math.max(bounds.maxLat - bounds.minLat, 0.0001)) *
            rows,
        ),
      ),
    )

    groups[row * columns + column].territories.push(territory)
  })

  return groups
    .filter((group) => group.territories.length > 0)
    .map((group, index) => ({
      ...group,
      title: `Sector ${index + 1}`,
    }))
}

function collectSnapCandidates(
  territories: TerritoryRecord[],
  ignoredTerritoryId: string | null,
) {
  return territories.flatMap((territory) => {
    if (territory.id === ignoredTerritoryId) {
      return []
    }

    return getPolygonVertices(territory.polygon_geojson)
  })
}

function findOverlappingTerritories(
  geometry: TerritoryPolygon,
  territories: TerritoryRecord[],
  ignoredTerritoryId: string | null,
) {
  try {
    const currentPolygon = polygon(geometry.coordinates)

    return territories.filter((territory) => {
      if (territory.id === ignoredTerritoryId) {
        return false
      }

      const otherPolygon = polygon(territory.polygon_geojson.coordinates)

      if (!booleanIntersects(currentPolygon, otherPolygon)) {
        return false
      }

      return (
        intersect(featureCollection([currentPolygon, otherPolygon])) !== null
      )
    })
  } catch {
    return []
  }
}

function getOverlapPreviewGeometry(
  geometry: TerritoryPolygon,
  territories: TerritoryRecord[],
  ignoredTerritoryId: string | null,
) {
  try {
    const currentPolygon = polygon(geometry.coordinates)

    for (const territory of territories) {
      if (territory.id === ignoredTerritoryId) {
        continue
      }

      const otherPolygon = polygon(territory.polygon_geojson.coordinates)

      if (!booleanIntersects(currentPolygon, otherPolygon)) {
        continue
      }

      const overlapGeometry = intersect(featureCollection([currentPolygon, otherPolygon]))

      if (overlapGeometry) {
        return overlapGeometry as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
      }
    }

    return null
  } catch {
    return null
  }
}

function normalizeAdjustedGeometry(
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon,
  color: string,
): TerritoryPolygon | null {
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates as [number, number][][],
      color,
    }
  }

  const largestPolygonCoordinates = geometry.coordinates.reduce<
    [number, number][][] | null
  >((largest, candidate) => {
    if (!largest) {
      return candidate as [number, number][][]
    }

    const largestArea = area(polygon(largest as [number, number][][]))
    const candidateArea = area(polygon(candidate as [number, number][][]))

    return candidateArea > largestArea
      ? (candidate as [number, number][][])
      : largest
  }, null)

  if (!largestPolygonCoordinates) {
    return null
  }

  return {
    type: 'Polygon',
    coordinates: largestPolygonCoordinates,
    color,
  }
}

function getAutoAdjustedGeometry(
  geometry: TerritoryPolygon,
  territories: TerritoryRecord[],
  ignoredTerritoryId: string | null,
) {
  try {
    const overlappingTerritories = findOverlappingTerritories(
      geometry,
      territories,
      ignoredTerritoryId,
    )

    if (overlappingTerritories.length === 0) {
      return {
        geometry,
        adjusted: false,
        overlappingTerritories,
      }
    }

    const overlappingFeatures = overlappingTerritories.map((territory) =>
      polygon(territory.polygon_geojson.coordinates),
    )

    const mergedOverlap =
      overlappingFeatures.length === 1
        ? overlappingFeatures[0]
        : union(featureCollection(overlappingFeatures))

    if (!mergedOverlap) {
      return {
        geometry,
        adjusted: false,
        overlappingTerritories,
      }
    }

    const adjustedFeature = difference(
      featureCollection([polygon(geometry.coordinates), mergedOverlap]),
    )

    if (!adjustedFeature) {
      return {
        geometry: null,
        adjusted: true,
        overlappingTerritories,
      }
    }

    return {
      geometry: normalizeAdjustedGeometry(
        adjustedFeature.geometry,
        geometry.color ?? '#000000',
      ),
      adjusted: true,
      overlappingTerritories,
    }
  } catch {
    return {
      geometry,
      adjusted: false,
      overlappingTerritories: [],
    }
  }
}

function buildGeometryFromVertices(
  vertices: [number, number][],
  color: string,
): TerritoryPolygon | null {
  if (vertices.length < 3) {
    return null
  }

  return {
    type: 'Polygon',
    coordinates: [[...vertices, vertices[0]]],
    color,
  }
}

function downloadBackupFile(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function useHasta(px: number) {
  const [si, setSi] = useState(false)
  useEffect(() => {
    const consulta = window.matchMedia(`(max-width: ${px}px)`)
    const sync = () => setSi(consulta.matches)
    sync()
    consulta.addEventListener('change', sync)
    return () => consulta.removeEventListener('change', sync)
  }, [px])
  return si
}

export function SanJuanMap({ initialTerritoryId = null, editingEnabled = false, onPendingChange }: SanJuanMapProps) {
  const { profile, contexto } = useAuth()
  const estrecho = useHasta(1280)
  const client = supabase
  const canManageTerritories = editingEnabled && canOpenAdminPanel(profile, contexto)

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapFrameRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const existingTerritoryLayerRef = useRef<L.LayerGroup | null>(null)
  const editableGroupRef = useRef<L.FeatureGroup | null>(null)
  const vertexLayerRef = useRef<L.LayerGroup | null>(null)
  const candidateLayerRef = useRef<L.LayerGroup | null>(null)
  const editorBlockLayersRef = useRef(new Map<string, L.Polygon>())
  const blockLayerRef = useRef<L.LayerGroup | null>(null)
  // Un solo lienzo para las manzanas de la vista de lectura: son miles de
  // polígonos y como SVG el mapa se arrastra a tirones.
  const lienzoLecturaRef = useRef<L.Canvas | null>(null)
  const esAdmin = canOpenAdminPanel(profile, contexto)
  const snapGuideLayerRef = useRef<L.LayerGroup | null>(null)
  const overlapLayerRef = useRef<L.LayerGroup | null>(null)
  const drawControlRef = useRef<L.Control.Draw | null>(null)
  const currentLayerRef = useRef<L.Layer | null>(null)
  const drawHandlerRef = useRef<(L.Draw.Polygon | L.Draw.Rectangle) | null>(null)
  const canManageRef = useRef(canManageTerritories)
  const lastProcessedTerritoryIdRef = useRef<string | null | undefined>(undefined)

  const [territories, setTerritories] = useState<TerritoryRecord[]>([])
  const [territoryBlocks, setTerritoryBlocks] = useState<TerritoryBlockRecord[]>([])
  // Las formas de manzana que ya trajimos de la base, por territorio. Se
  // piden de a un territorio y sólo cuando se lo va a dibujar: son el 90%
  // del peso de esta pantalla y sirven a partir del zoom 15.
  const [formasBase, setFormasBase] = useState<Map<string, ManzanaForma[]>>(() => new Map())
  // Territorios cuya consulta de formas falló. Aparte del "no tiene": una base
  // que no contestó no es una base que no tiene manzanas, y el aviso tiene
  // que decir cuál de las dos es.
  const [formasConError, setFormasConError] = useState<Set<string>>(() => new Set())
  // Cuánto se recorrió de cada territorio. La vista `cobertura_territorio`
  // ya lo tiene calculado y pesa 12 kB para los 70: es lo único por lo que
  // uno elige un territorio y no otro, y la lista no lo decía.
  const [cobertura, setCobertura] = useState<Map<string, number | null>>(() => new Map())
  const [selectedTerritoryId, setSelectedTerritoryId] = useState<string | null>(null)
  // La ficha del territorio vivia en una tercera columna a la derecha del
  // mapa. Entre la lista, el mapa y ella, el mapa -que es la pantalla- se
  // quedaba con la mitad del ancho. Ahora se abre encima cuando se elige un
  // territorio, y el mapa ocupa todo lo que le sobra a la lista.
  const [fichaAbierta, setFichaAbierta] = useState(false)
  const [editingTerritoryId, setEditingTerritoryId] = useState<string | null>(null)
  const [territoryName, setTerritoryName] = useState('')
  const [territoryDescription, setTerritoryDescription] = useState('')
  const [selectedColor, setSelectedColor] = useState(TERRITORY_COLORS[0])
  const [currentGeometry, setCurrentGeometry] = useState<TerritoryPolygon | null>(null)
  const [draftVertices, setDraftVertices] = useState<[number, number][]>([])
  const [snapPreviewPoint, setSnapPreviewPoint] = useState<[number, number] | null>(null)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [overlapPreviewGeometry, setOverlapPreviewGeometry] = useState<
    GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null
  >(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [isDrawing, setIsDrawing] = useState(false)
  const [modoCrear, setModoCrear] = useState(false)
  const [mapZoom, setMapZoom] = useState(11)
  const [vistaMovida, setVistaMovida] = useState(0)
  const [editorCandidates, setEditorCandidates] = useState<EditorCandidate[]>([])
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false)
  const [candidateError, setCandidateError] = useState<string | null>(null)
  const [editorWorkspace, setEditorWorkspace] = useState<LoadedEditorWorkspace | null>(null)
  const [editorHistory, setEditorHistory] = useState<EditorHistory | null>(null)
  const [selectedEditorBlockIds, setSelectedEditorBlockIds] = useState<string[]>([])
  const [splitTargetBlockId, setSplitTargetBlockId] = useState<string | null>(null)
  const [splitPoints, setSplitPoints] = useState<Array<readonly [number, number]>>([])
  const [drawingBlockVertices, setDrawingBlockVertices] = useState<Array<readonly [number, number]> | null>(null)
  const [vertexEditBlockId, setVertexEditBlockId] = useState<string | null>(null)
  const [isSavingEditorDraft, setIsSavingEditorDraft] = useState(false)
  const [isPublishingEditor, setIsPublishingEditor] = useState(false)
  const editorWriteLock = useRef(false)
  const workspaceActor = useRef<string | undefined>(undefined)
  const liveEditorActor = useRef(profile?.id)
  liveEditorActor.current = profile?.id
  const [isLoadingEditorWorkspace, setIsLoadingEditorWorkspace] = useState(false)
  const [editorWorkspaceError, setEditorWorkspaceError] = useState<string | null>(null)
  const [isMarkingBlocks, setIsMarkingBlocks] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSavingBlock, setIsSavingBlock] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const requestedTerritoryId = initialTerritoryId?.trim() || null
  const deepLinkTransition = getTerritoryDeepLinkTransition(
    requestedTerritoryId,
    lastProcessedTerritoryIdRef.current,
  )

  const selectedVertexCount = getPolygonVertexCount(currentGeometry)
  const territoryCount = territories.length
  const modoEdicion = isDrawing || Boolean(editingTerritoryId) || modoCrear
  const editorDocument = editorHistory?.present ?? editorWorkspace?.draft.document ?? null
  const liveEditorDocument = useRef(editorDocument)
  liveEditorDocument.current = editorDocument
  const editorHasLocalChanges = Boolean(editorHistory && editorWorkspace &&
    JSON.stringify(editorHistory.present) !== JSON.stringify(editorWorkspace.draft.document))
  const recoveryStore = useMemo(() => profile?.id && import.meta.env.VITE_SUPABASE_URL
    ? editorRecoveryStore(sessionStorage, new URL(import.meta.env.VITE_SUPABASE_URL).hostname, profile.id)
    : null, [profile?.id])
  useEffect(() => {
    if (!recoveryStore || !editorHistory || !editorWorkspace || workspaceActor.current !== profile?.id) return
    try {
      if (editorHasLocalChanges) recoveryStore.write({ revision: editorWorkspace.revision, document: editorHistory.present })
      else recoveryStore.clear()
    } catch {
      setError('No se pudo conservar la copia local de recuperación. No cierres la página: guardá el borrador compartido.')
    }
  }, [recoveryStore, editorHistory, editorWorkspace, editorHasLocalChanges, profile?.id])
  const editorPending = editorHasLocalChanges || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices) || Boolean(splitTargetBlockId) || isSavingEditorDraft || isPublishingEditor
  useEffect(() => { onPendingChange?.(editorPending) }, [editorPending, onPendingChange])
  useEffect(() => {
    if (!editorPending) return
    const preventExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const preventNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href]')) return
      if (editorWriteLock.current || !window.confirm('Hay cambios sin guardar en el servidor. ¿Querés salir? El borrador local se recuperará al volver, pero un dibujo o gesto sin confirmar se perderá.')) {
        event.preventDefault(); event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', preventExit)
    document.addEventListener('click', preventNavigation, true)
    return () => { window.removeEventListener('beforeunload', preventExit); document.removeEventListener('click', preventNavigation, true) }
  }, [editorPending])

  const selectedTerritory = useMemo(
    () => territories.find((item) => item.id === selectedTerritoryId) ?? null,
    [selectedTerritoryId, territories],
  )

  const selectedEditorBlock = useMemo(
    () => selectedEditorBlockIds.length === 1
      ? editorDocument?.blocks[selectedEditorBlockIds[0]] ?? null
      : null,
    [editorDocument, selectedEditorBlockIds],
  )
  const selectedEditorBlockSides = useMemo(
    () => selectedEditorBlock ? groupsForBlock(selectedEditorBlock) : [],
    [selectedEditorBlock],
  )

  const selectedTerritoryBlocks = useMemo(
    () =>
      selectedTerritoryId
        ? territoryBlocks
            .filter((block) => block.territory_id === selectedTerritoryId)
            .sort((first, second) => first.label.localeCompare(second.label, 'es'))
        : [],
    [selectedTerritoryId, territoryBlocks],
  )

  // `formasBase` guarda el vacío cuando la base contestó y no hay formas, y no
  // guarda nada mientras no contestó. Eso permite decir "todavía no tiene
  // manzanas publicadas" sólo cuando es cierto, y no mientras carga.
  const avisoDeFormas = useMemo(() => {
    if (!selectedTerritoryId) return null
    if (formasConError.has(selectedTerritoryId)) return AVISO_FORMAS_CON_ERROR
    return formasBase.get(selectedTerritoryId)?.length === 0 ? AVISO_SIN_MANZANAS : null
  }, [formasBase, formasConError, selectedTerritoryId])

  const toggleEditorBlock = useCallback((blockId: string) => {
    setSelectedEditorBlockIds((current) =>
      current.includes(blockId)
        ? current.filter((id) => id !== blockId)
        : [...current, blockId],
    )
  }, [])

  const assignSelectedEditorBlocks = useCallback((territoryId: string | null) => {
    if (!selectedEditorBlockIds.length) return
    setEditorHistory((current) =>
      current
        ? commitEditorChange(current, (document) =>
            assignBlocks(document, selectedEditorBlockIds, territoryId),
          )
        : current,
    )
    setSelectedEditorBlockIds([])
  }, [selectedEditorBlockIds])

  const mergeSelectedEditorBlocks = useCallback(() => {
    if (selectedEditorBlockIds.length !== 2 || !editorHistory) return
    setError(null)
    try {
      const [keptId, removedId] = selectedEditorBlockIds
      const kept = editorHistory.present.blocks[keptId]
      const removed = editorHistory.present.blocks[removedId]
      if (!kept || !removed) throw new Error('Una de las manzanas elegidas ya no existe.')
      const geometry = mergeAdjacentPolygons(kept.geometry, removed.geometry)
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        mergeBlocks(document, keptId, removedId, geometry),
      ))
      setSelectedEditorBlockIds([])
      setMessage('Las dos manzanas quedaron fusionadas en el borrador. Todavía no se publicó nada.')
    } catch (mergeError) {
      setError(mergeError instanceof Error ? mergeError.message : 'No se pudieron fusionar las manzanas.')
    }
  }, [editorHistory, selectedEditorBlockIds])

  const beginSplitSelectedBlock = useCallback(() => {
    if (selectedEditorBlockIds.length !== 1) return
    setVertexEditBlockId(null)
    setSplitTargetBlockId(selectedEditorBlockIds[0])
    setSplitPoints([])
    setMessage('Marcá dos puntos que atraviesen la manzana completa.')
    setError(null)
  }, [selectedEditorBlockIds])

  const applyEditorSplitPoint = useCallback((point: readonly [number, number]) => {
    if (!splitTargetBlockId || !editorHistory) return false
    if (splitPoints.length === 0) {
      setSplitPoints([point])
      setMessage('Ahora marcá el segundo punto, del otro lado de la manzana.')
      return true
    }
    try {
      const block = editorHistory.present.blocks[splitTargetBlockId]
      if (!block) throw new Error('La manzana que ibas a dividir ya no existe.')
      const geometries = splitPolygonByLine(block.geometry, splitPoints[0], point)
      const next = commitEditorChange(editorHistory, (document) =>
        splitBlock(document, splitTargetBlockId, crypto.randomUUID(), geometries),
      )
      setEditorHistory(next)
      setSelectedEditorBlockIds([])
      setSplitTargetBlockId(null)
      setSplitPoints([])
      setDrawingBlockVertices(null)
      setMessage('La manzana quedó dividida en dos dentro del borrador. Reletrá el territorio antes de publicar.')
      setError(null)
    } catch (splitError) {
      setSplitPoints([])
      setError(splitError instanceof Error ? splitError.message : 'No se pudo dividir la manzana.')
    }
    return true
  }, [editorHistory, splitPoints, splitTargetBlockId])

  const beginDrawingEditorBlock = useCallback(() => {
    if (!selectedTerritoryId) {
      setError('Elegí primero el territorio al que va a pertenecer la manzana.')
      return
    }
    setSplitTargetBlockId(null)
    setSplitPoints([])
    setVertexEditBlockId(null)
    setSelectedEditorBlockIds([])
    setDrawingBlockVertices([])
    setMessage('Dibujá la manzana punto por punto y después tocá “Cerrar manzana”.')
    setError(null)
  }, [selectedTerritoryId])

  const finishDrawingEditorBlock = useCallback(() => {
    if (!editorHistory || !selectedTerritoryId || !drawingBlockVertices || drawingBlockVertices.length < 3) return
    try {
      const geometry: EditorPolygon = {
        type: 'Polygon',
        coordinates: [[...drawingBlockVertices, drawingBlockVertices[0]]],
      }
      const nextBlockId = crypto.randomUUID()
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        addBlock(document, {
          id: nextBlockId,
          sourceKey: null,
          geometry,
          territoryId: selectedTerritoryId,
          label: null,
        }),
      ))
      setDrawingBlockVertices(null)
      setSelectedEditorBlockIds([nextBlockId])
      setMessage('La manzana quedó dibujada en el borrador. Reletrá el territorio antes de publicar.')
      setError(null)
    } catch (drawError) {
      setError(drawError instanceof Error ? drawError.message : 'No se pudo cerrar la manzana.')
    }
  }, [drawingBlockVertices, editorHistory, selectedTerritoryId])

  const updateSelectedBlockSides = useCallback((groups: number[][] | null, successMessage: string) => {
    if (!editorHistory || !selectedEditorBlock) return
    try {
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        setManualSideGroups(document, selectedEditorBlock.id, groups),
      ))
      setMessage(successMessage)
      setError(null)
    } catch (sideError) {
      setError(sideError instanceof Error ? sideError.message : 'No se pudieron corregir las caras.')
    }
  }, [editorHistory, selectedEditorBlock])

  const joinSelectedBlockSides = useCallback((index: number) => {
    if (!selectedEditorBlock || selectedEditorBlockSides.length < 2) return
    const nextIndex = (index + 1) % selectedEditorBlockSides.length
    if (selectedEditorBlockSides[index].at(-1) !== selectedEditorBlockSides[nextIndex][0]) {
      setError('Estas caras no comparten vértice y no se pueden unir.')
      return
    }
    const joined = selectedEditorBlockSides[index].concat(selectedEditorBlockSides[nextIndex].slice(1))
    const nextGroups = selectedEditorBlockSides
      .map((group, groupIndex) => groupIndex === index ? joined : [...group])
      .filter((_, groupIndex) => groupIndex !== nextIndex)
    updateSelectedBlockSides(nextGroups, `Caras unidas: la manzana queda con ${nextGroups.length}.`)
  }, [selectedEditorBlock, selectedEditorBlockSides, updateSelectedBlockSides])

  const splitSelectedBlockSide = useCallback((groupIndex: number, vertexIndex: number) => {
    const group = selectedEditorBlockSides[groupIndex]
    if (!group || vertexIndex <= 0 || vertexIndex >= group.length - 1) return
    const nextGroups = selectedEditorBlockSides.flatMap((candidate, index) =>
      index === groupIndex
        ? [candidate.slice(0, vertexIndex + 1), candidate.slice(vertexIndex)]
        : [[...candidate]],
    )
    updateSelectedBlockSides(nextGroups, `Cara partida: la manzana queda con ${nextGroups.length}.`)
  }, [selectedEditorBlockSides, updateSelectedBlockSides])

  const removeSelectedEditorBlocks = useCallback(() => {
    if (!selectedEditorBlockIds.length || !editorHistory) return
    if (!window.confirm(`¿Retirar ${selectedEditorBlockIds.length} manzana${selectedEditorBlockIds.length === 1 ? '' : 's'} del borrador?`)) return
    try {
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        selectedEditorBlockIds.reduce(
          (next, blockId) => removeBlock(next, blockId),
          document,
        ),
      ))
      setSelectedEditorBlockIds([])
      setMessage('Las manzanas se retiraron del borrador. Podés deshacer antes de guardar.')
      setError(null)
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'No se pudieron retirar las manzanas.')
    }
  }, [editorHistory, selectedEditorBlockIds])

  const relabelSelectedTerritory = useCallback(() => {
    if (!selectedTerritoryId || !editorHistory) return
    const ordered = Object.values(editorHistory.present.blocks)
      .filter((block) => block.territoryId === selectedTerritoryId)
      .sort((first, second) => {
        const [firstLat, firstLng] = polygonCenter(first.geometry)
        const [secondLat, secondLng] = polygonCenter(second.geometry)
        return secondLat - firstLat || firstLng - secondLng || first.id.localeCompare(second.id)
      })
      .map((block) => block.id)
    if (!ordered.length) {
      setError('El territorio elegido todavía no tiene manzanas para reletrar.')
      return
    }
    setEditorHistory(commitEditorChange(editorHistory, (document) =>
      relabelTerritoryBlocks(document, selectedTerritoryId, ordered),
    ))
    setMessage(`Las ${ordered.length} manzanas del territorio se ordenaron de norte a sur y oeste a este.`)
    setError(null)
  }, [editorHistory, selectedTerritoryId])

  const applyManualLettering = useCallback(() => {
    if (!editorHistory || !selectedTerritoryId || editorWriteLock.current) return
    try {
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        relabelTerritoryBlocks(document, selectedTerritoryId, selectedEditorBlockIds),
      ))
      setMessage('Letras aplicadas en el orden en que seleccionaste las manzanas. Podés deshacer; todavía no se publicó nada.')
      setError(null)
    } catch (letteringError) {
      setError(letteringError instanceof Error ? letteringError.message : 'Seleccioná todas las manzanas del territorio, en el orden deseado.')
    }
  }, [editorHistory, selectedTerritoryId, selectedEditorBlockIds])

  const finishVertexEditing = useCallback(() => {
    if (!vertexEditBlockId) return
    const layer = editorBlockLayersRef.current.get(vertexEditBlockId)
    const rawGeometry = layer?.toGeoJSON().geometry
    if (!rawGeometry || rawGeometry.type !== 'Polygon') {
      setError('No se pudo leer el dibujo editado de la manzana.')
      return
    }
    try {
      if (!editorHistory) throw new Error('El borrador ya no está abierto.')
      setEditorHistory(commitEditorChange(editorHistory, (document) =>
        updateBlockGeometry(document, vertexEditBlockId, rawGeometry as unknown as EditorPolygon),
      ))
      setVertexEditBlockId(null)
      setMessage('Los vértices quedaron actualizados en el borrador.')
      setError(null)
    } catch (vertexError) {
      setError(vertexError instanceof Error ? vertexError.message : 'No se pudieron actualizar los vértices.')
    }
  }, [editorHistory, vertexEditBlockId])

  const saveCurrentEditorDraft = useCallback(async () => {
    if (!client || !editorWorkspace || !editorHistory) return false
    if (workspaceActor.current !== profile?.id) return false
    if (editorWriteLock.current) return false
    editorWriteLock.current = true
    setIsSavingEditorDraft(true)
    setError(null)
    try {
      if (new URL(import.meta.env.VITE_SUPABASE_URL).hostname !== 'rkmioktcsgqqjshrlkmy.supabase.co') throw Error('El guardado del taller no está habilitado en esta versión de la app.')
      const removedSourceKeys = Object.values(editorWorkspace.draft.document.blocks)
        .filter((block) => block.sourceKey && !editorHistory.present.blocks[block.id])
        .map((block) => block.sourceKey as string)
      const nextDraft = {
        ...editorWorkspace.draft,
        document: editorHistory.present,
        discardedSourceKeys: [...new Set([
          ...editorWorkspace.draft.discardedSourceKeys,
          ...removedSourceKeys,
        ])],
        migratedFromLegacy: false,
      }
      const saved = await saveEditorDraft(
        createSupabaseEditorTransport(client),
        editorWorkspace.revision,
        encodeEditorDraftState(nextDraft),
      )
      if (liveEditorActor.current !== profile?.id) return false
      const nextWorkspace: LoadedEditorWorkspace = {
        revision: saved.revision,
        updatedBy: saved.updatedBy,
        updatedAt: saved.updatedAt,
        draft: nextDraft,
      }
      setEditorWorkspace(nextWorkspace)
      // Keep the live history: later edits and undo must survive a slow response.
      setMessage(`Borrador guardado en la revisión ${saved.revision}. Nada se publicó todavía.`)
      return true
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar el borrador.')
      return false
    } finally {
      editorWriteLock.current = false
      setIsSavingEditorDraft(false)
    }
  }, [client, editorHistory, editorWorkspace, profile?.id])

  const publishCurrentEditorChanges = useCallback(async () => {
    if (!client || !profile?.id || !editorHistory || !selectedTerritoryId || isPublishingEditor || editorWriteLock.current) return
    if (workspaceActor.current !== profile.id) return
    editorWriteLock.current = true
    setIsPublishingEditor(true)
    setError(null)
    try {
      const transport = createSupabaseEditorTransport(client)
      const project = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]
      if (project !== 'rkmioktcsgqqjshrlkmy') throw Error('Este editor no está habilitado en esta versión de la app.')
      const store = publicationAttemptStore(localStorage, project, profile.id)
      const send = async () => {
      if (liveEditorActor.current !== profile.id) throw Error('La sesión cambió. No se envió el lote.')
      const pending = store.read()
      if (pending) {
        if (!window.confirm('Hay una publicación sin respuesta confirmada. ¿Consultar/reintentar exactamente ese lote pendiente?')) return
        await publishEditorPublicationV2(transport, pending.operationId, pending.changes)
        store.confirm(pending.operationId)
        setMessage('El lote pendiente fue confirmado. Recargá para revisar el estado publicado antes de crear otro lote.')
        return
      }
      const snapshots = createPublicationSnapshot(editorHistory.present, selectedTerritoryId)
      const summary = snapshots.map((snapshot) => `${snapshot.name}: ${snapshot.blocks.length} manzanas`).join('\n')
      const revisions = await reviewEditorPublicationV2(
        transport,
        snapshots.map((snapshot) => snapshot.territoryId),
      )
      if (!liveEditorDocument.current || snapshots.some((snapshot) => !publicationStillMatches(liveEditorDocument.current!, snapshot))) {
        throw new Error('El borrador cambió durante la revisión. Volvé a revisar antes de publicar.')
      }
      const changes = buildAtomicPublicationV2(snapshots, revisions)
      if (liveEditorActor.current !== profile.id) throw Error('La sesión cambió durante la revisión. No se envió el lote.')
      const affectedCoverage = revisions.reduce((sum, row) => sum + Number((row as typeof row & { lados_vigentes_con_cobertura?: number }).lados_vigentes_con_cobertura ?? 0), 0)
      if (!window.confirm(`Revisá el lote:\n${summary}\n\n${affectedCoverage} lados vigentes tienen cobertura. Se conservará su historia; el dibujo nuevo tendrá otra versión.\n\n¿Publicar?`)) return
      const attempt = store.prepare({ operationId: crypto.randomUUID(), changes })
      await publishEditorPublicationV2(transport, attempt.operationId, attempt.changes)
      store.confirm(attempt.operationId)
      setMessage(`Publicación confirmada: ${summary.replaceAll('\n', ' · ')}.`)
      }
      if (!navigator.locks) throw Error('Este navegador no permite coordinar publicaciones entre pestañas.')
      await navigator.locks.request(store.key, send)
    } catch (publishError) {
      setError(`${publishError instanceof Error ? publishError.message : 'Respuesta desconocida.'} Si el lote fue enviado, conservamos el intento para verificarlo sin duplicarlo.`)
    } finally {
      editorWriteLock.current = false
      setIsPublishingEditor(false)
    }
  }, [client, editorHistory, isPublishingEditor, profile?.id, selectedTerritoryId])

  const territoriesWithIndex = useMemo<TerritoryListItem[]>(
    () =>
      territories.map((territory, index) => ({
        ...territory,
        code: buildTerritoryCode(index),
        companyName: DEFAULT_COMPANY_NAME,
        isActive: true,
        color: getTerritoryColor(index, territory.polygon_geojson.color),
      })),
    [territories],
  )

  // Se ordena acá, para mostrar, y no el arreglo de arriba: el color de
  // respaldo y el código de cada territorio salen de su posición en
  // `territoriesWithIndex` (`getTerritoryColor(index)`), así que reordenar
  // ese arreglo le cambiaría el color a los territorios que no lo tienen
  // guardado.
  const manzanasPorTerritorio = useMemo(() => {
    const cuenta = new Map<string, number>()
    for (const bloque of territoryBlocks) {
      cuenta.set(bloque.territory_id, (cuenta.get(bloque.territory_id) ?? 0) + 1)
    }
    return cuenta
  }, [territoryBlocks])

  const filteredTerritories = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase()

    if (!normalizedSearch) {
      return ordenarTerritorios(territoriesWithIndex)
    }

    return ordenarTerritorios(territoriesWithIndex).filter((territory) => {
      const haystack = [
        territory.name,
        territory.description ?? '',
      ]
        .join(' ')
        .toLowerCase()

      return haystack.includes(normalizedSearch)
    })
  }, [searchTerm, territoriesWithIndex])

  const snapCandidates = useMemo(
    () => [...collectSnapCandidates(territories, editingTerritoryId),
      ...Object.values(editorDocument?.blocks ?? {}).flatMap((block) => block.geometry.coordinates[0].map(([lng, lat]) => [lng, lat] as [number, number]))],
    [editingTerritoryId, territories, editorDocument],
  )

  const disableActiveDrawHandler = useCallback(() => {
    const handler = drawHandlerRef.current
    if (!handler) {
      return
    }

    handler.disable()
    drawHandlerRef.current = null
  }, [])

  const applyEditableLayerStyle = useCallback(
    (layer: L.Layer | null, color = selectedColor) => {
      if (!layer || !(layer instanceof L.Path)) {
        return
      }

      layer.setStyle({
        color,
        weight: 4,
        opacity: 1,
        fillColor: color,
        fillOpacity: 0.22,
      })
    },
    [selectedColor],
  )

  const syncGeometryFromEditableLayer = useCallback(
    (color = selectedColor) => {
      const editableGroup = editableGroupRef.current
      if (!editableGroup) {
        return
      }

      const layers = editableGroup.getLayers()
      if (!layers.length) {
        currentLayerRef.current = null
        setCurrentGeometry(null)
        return
      }

      const layer = layers[0] as L.Layer & {
        toGeoJSON: () => GeoJSON.Feature<GeoJSON.Polygon>
      }

      currentLayerRef.current = layer
      applyEditableLayerStyle(layer, color)

      const feature = layer.toGeoJSON()
      setCurrentGeometry({
        type: 'Polygon',
        coordinates: feature.geometry.coordinates as [number, number][][],
        color,
      })
    },
    [applyEditableLayerStyle, selectedColor],
  )

  const fitMapToBounds = useCallback(
    (bounds: L.LatLngBounds | null, maxZoom = 14) => {
      const map = mapRef.current
      if (!map || !bounds || !bounds.isValid()) {
        return
      }

      map.fitBounds(bounds, {
        padding: [28, 28],
        maxZoom,
      })
    },
    [],
  )

  const renderTerritoriesOnMap = useCallback(
    (fitMode: 'all' | 'selected' | 'editing' | 'none' = 'none') => {
      const map = mapRef.current
      const existingTerritoryLayer = existingTerritoryLayerRef.current
      const editableGroup = editableGroupRef.current

      if (!map || !existingTerritoryLayer || !editableGroup) {
        return
      }

      existingTerritoryLayer.clearLayers()
      editableGroup.clearLayers()
      currentLayerRef.current = null

      let selectedBounds: L.LatLngBounds | null = null
      let editableBounds: L.LatLngBounds | null = null

      territoriesWithIndex.forEach((territory) => {
        const isEditing = territory.id === editingTerritoryId
        const isSelected = territory.id === selectedTerritoryId
        const geometry = isEditing && currentGeometry ? currentGeometry : territory.polygon_geojson

        if (isEditing) {
          const editableLayer = geometryToLayer(geometry)

          editableLayer.eachLayer((layer) => {
            currentLayerRef.current = layer
            editableGroup.addLayer(layer)
            applyEditableLayerStyle(layer)
          })

          editableBounds = editableLayer.getBounds()
          return
        }

        if (!editingEnabled) {
          // Solo lectura: el contorno no se dibuja (lo que se ve son las
          // manzanas, ver renderBlockMarkers); queda sin pintar nada para
          // medir el encuadre.
          const contorno = geometryToLayer(geometry, {
            interactive: false,
            style: { stroke: false, fill: false },
          })
          contorno.addTo(existingTerritoryLayer)
          if (isSelected) selectedBounds = contorno.getBounds()
          return
        }

        const existingLayer = geometryToLayer(geometry, {
          style: {
            color: territory.color,
            weight: isSelected ? 5 : 3,
            opacity: 1,
            fillColor: territory.color,
            fillOpacity: isSelected ? 0.26 : 0.14,
            dashArray: isSelected ? undefined : '8 6',
          },
        })

        existingLayer.eachLayer((layer) => {
          layer.on('click', () => {
            setSelectedTerritoryId(territory.id)
            setFichaAbierta(true)
            setEditingTerritoryId(null)
            setCurrentGeometry(null)
            setIsDrawing(false)
            disableActiveDrawHandler()
          })

          if ('bindTooltip' in layer) {
            ;(layer as L.Path).bindTooltip(territory.name, {
              sticky: true,
              className: 'territory-tooltip',
            })
          }
        })

        existingLayer.addTo(existingTerritoryLayer)

        if (isSelected) {
          selectedBounds = existingLayer.getBounds()
        }
      })

      if (!editingTerritoryId && currentGeometry) {
        const draftLayer = geometryToLayer(currentGeometry, {
          interactive: false,
          style: {
            color: currentGeometry.color ?? selectedColor,
            weight: 4,
            opacity: 1,
            fillColor: currentGeometry.color ?? selectedColor,
            fillOpacity: 0.22,
          },
        })
        draftLayer.eachLayer((layer) => {
          currentLayerRef.current = layer
          editableGroup.addLayer(layer)
          applyEditableLayerStyle(layer)
        })
        editableBounds = draftLayer.getBounds()
      }

      if (fitMode === 'selected' && selectedBounds) {
        fitMapToBounds(selectedBounds)
        return
      }

      if (fitMode === 'editing' && editableBounds) {
        fitMapToBounds(editableBounds)
        return
      }

      if (fitMode === 'all' && !editingEnabled) {
        const cajas: L.LatLngBounds[] = []
        existingTerritoryLayer.eachLayer((layer) => {
          if ('getBounds' in layer) cajas.push((layer as L.FeatureGroup).getBounds())
        })
        // El contenedor puede haber cambiado de tamaño desde que nació el mapa.
        map.invalidateSize()
        const grueso = encuadreDelGrueso(cajas)
        if (grueso) fitMapToBounds(grueso, 15)
        else map.setView(SAN_JUAN_CENTER, 11)
        return
      }

      if (fitMode === 'all') {
        const bounds = new L.LatLngBounds([])

        existingTerritoryLayer.eachLayer((layer) => {
          if ('getBounds' in layer) {
            bounds.extend((layer as L.FeatureGroup).getBounds())
          }
        })

        editableGroup.eachLayer((layer) => {
          if ('getBounds' in layer) {
            bounds.extend((layer as L.Polygon).getBounds())
          }
        })

        if (bounds.isValid()) {
          fitMapToBounds(bounds)
        } else {
          map.setView(SAN_JUAN_CENTER, 11)
        }
      }
    },
    [
      applyEditableLayerStyle,
      currentGeometry,
      disableActiveDrawHandler,
      editingEnabled,
      editingTerritoryId,
      fitMapToBounds,
      selectedColor,
      selectedTerritoryId,
      territoriesWithIndex,
    ],
  )

  const refreshMapOverlay = useCallback(() => {
    renderTerritoriesOnMap('all')
    setMessage('Mapa actualizado con los territorios visibles.')
    setError(null)
  }, [renderTerritoriesOnMap])

  const renderVertexMarkers = useCallback(
    (vertices: [number, number][]) => {
      const vertexLayer = vertexLayerRef.current
      if (!vertexLayer) {
        return
      }

      vertexLayer.clearLayers()

      vertices.forEach(([lng, lat], index) => {
        const marker = L.circleMarker([lat, lng], {
          radius: 8,
          color: '#fffaf5',
          weight: 3,
          fillColor: selectedColor,
          fillOpacity: 1,
        })

        marker.bindTooltip(String(index + 1), {
          permanent: true,
          direction: 'center',
          className: 'territory-vertex-label',
          opacity: 1,
        })

        marker.addTo(vertexLayer)
      })
    },
    [selectedColor],
  )

  // Qué territorios ya se pidieron a la base, para no repetir la consulta.
  const formasPedidas = useRef<Set<string>>(new Set())

  const territoriosADibujar = useMemo(() => {
    // Solo lectura: el editor muestra todos los territorios a la vez, a
    // cualquier zoom, así que se piden las formas de todos de una vez.
    if (!editingEnabled) return territories.map((territorio) => territorio.id)
    const cerca = mapZoom >= MANZANA_ZOOM
    if (!cerca && !selectedTerritoryId) return [] as string[]

    const map = mapRef.current
    const encuadre = cerca && map ? map.getBounds() : null

    const ids = territories
      .filter((territorio) => {
        if (territorio.id === selectedTerritoryId) return true
        if (!encuadre) return false
        const anillo = territorio.polygon_geojson?.coordinates?.[0]
        if (!anillo?.length) return false
        // Basta con que un vertice caiga en pantalla: los territorios son
        // chicos comparados con el encuadre a zoom 15.
        return anillo.some(([lng, lat]) => encuadre.contains([lat, lng]))
      })
      .map((territorio) => territorio.id)

    return ids
    // `vistaMovida` entra a proposito: al arrastrar cambia el encuadre, que
    // Leaflet no publica como estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEnabled, mapZoom, selectedTerritoryId, territories, vistaMovida])

  // La clave y no el arreglo: `territoriosADibujar` se recalcula en cada
  // arrastre del mapa, y con el arreglo como dependencia el efecto se
  // limpiaba y volvia a empezar a mitad de la consulta. La respuesta que ya
  // venia en camino quedaba descartada y el pedido no se repetia, porque el
  // id ya figuraba como pedido: las manzanas no aparecian nunca.
  const claveADibujar = territoriosADibujar.join(',')

  useEffect(() => {
    const client = supabase
    if (!client) return

    const faltan = claveADibujar
      .split(',')
      .filter((id) => id && !formasPedidas.current.has(id))
    if (faltan.length === 0) return
    for (const id of faltan) formasPedidas.current.add(id)

    // Sin bandera de cancelacion: esto solo llena una cache por id, y
    // aplicarla tarde no descoloca nada.
    void loadManzanaFormas(client, faltan)
      .then((formas) => {
        setFormasConError((previos) => {
          if (!faltan.some((id) => previos.has(id))) return previos
          const siguiente = new Set(previos)
          for (const id of faltan) siguiente.delete(id)
          return siguiente
        })
        // Se guarda tambien el vacio (cada id pedido trae su lista, aunque
        // sea vacia): sin esto, un territorio sin formas vuelve a preguntar
        // cada vez que entra en pantalla.
        setFormasBase((previas) => {
          const siguiente = new Map(previas)
          for (const [id, lista] of formas) siguiente.set(id, lista)
          return siguiente
        })
      })
      .catch(() => {
        // No hay respaldo: se avisa que no se pudo. El id sale de
        // `formasPedidas` para que se reintente cuando cambie lo que se mira.
        for (const id of faltan) formasPedidas.current.delete(id)
        setFormasConError((previos) => new Set([...previos, ...faltan]))
      })
  }, [claveADibujar])

  const renderBlockMarkers = useCallback(() => {
    const blockLayer = blockLayerRef.current
    if (!blockLayer) {
      return
    }

    blockLayer.clearLayers()

    if (!editingEnabled) {
      const lienzo = (lienzoLecturaRef.current ??= L.canvas({ padding: 0.4 }))
      const lejos = mapZoom < MANZANA_ZOOM
      const hayLetras = mapZoom >= ZOOM_LETRAS_LECTURA
      const numeros: Array<{ id: string; nombre: string; color: string; esActivo: boolean; lado: number; subir: number; lugares: PuntoLngLat[] }> = []

      territories.forEach((territory, index) => {
        const esActivo = territory.id === selectedTerritoryId
        const color = getTerritoryColor(index, territory.polygon_geojson.color)
        const formas = formasBase.get(territory.id)
        const anillos: PuntoLngLat[][] = formas?.length
          ? formas.map((manzana) => manzana.geom.coordinates[0])
          // Sin formas (todavía no llegaron, o el territorio no las tiene): el
          // contorno del territorio hace de manzana, para que se vea y se
          // pueda tocar.
          : territory.polygon_geojson?.coordinates?.[0]?.length
            ? [territory.polygon_geojson.coordinates[0]]
            : []

        const estilo: L.PathOptions = esActivo
          ? { color, weight: 2.5, fillColor: color, fillOpacity: 0.68 }
          : { color, weight: 1.6, fillColor: color, fillOpacity: lejos ? 0.6 : 0.4 }

        anillos.forEach((anillo) => {
          const capa = L.polygon(
            anillo.map(([lng, lat]) => [lat, lng] as [number, number]),
            { ...estilo, renderer: lienzo },
          )
          capa.on('click', () => {
            setSelectedTerritoryId(territory.id)
            setFichaAbierta(true)
          })
          capa.on('mouseover', () =>
            capa.setStyle({ weight: 3.5, fillOpacity: Math.min(0.75, (estilo.fillOpacity ?? 0.4) + 0.3) }),
          )
          capa.on('mouseout', () => capa.setStyle(estilo))
          capa.addTo(blockLayer)
        })

        if (esActivo && hayLetras && formas?.length) {
          formas.forEach((manzana) => {
            if (!manzana.letra) return
            const [lng, lat] = puntoDeRotulo(manzana.geom.coordinates[0])
            L.marker([lat, lng], {
              interactive: false,
              icon: L.divIcon({
                className: 'manz-lbl',
                html: manzana.letra,
                iconSize: [18, 18],
                iconAnchor: [9, 9],
              }),
            }).addTo(blockLayer)
          })
        }

        // El número del territorio va sobre una de sus manzanas; cuál, se decide
        // abajo con todos juntos, para que no se pisen.
        const lugares = puntosDeNumero(anillos)
        if (lugares.length === 0) return
        const lado = esActivo ? 34 : 26
        const sobreLetra = esActivo && hayLetras && Boolean(formas?.length)
        numeros.push({
          id: territory.id,
          nombre: territory.name.trim(),
          color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#407dfe',
          esActivo,
          lado,
          subir: sobreLetra ? lado / 2 + 11 : 0,
          lugares,
        })
      })

      // Con toda la ciudad a la vista los números de territorios vecinos se
      // pisan: el que choca se pasa a otra manzana de su mismo territorio.
      const mapa = mapRef.current
      let eleccion = new Map<string, number>()
      let empuje = new Map<string, { x: number; y: number }>()
      if (mapa) {
        try {
          const enPantalla: NumeroAUbicar[] = numeros.map((numero) => ({
            id: numero.id,
            radio: numero.lado / 2,
            fijo: numero.esActivo,
            candidatos: numero.lugares.map(([lng, lat]) => {
              const punto = mapa.latLngToContainerPoint([lat, lng])
              return { x: punto.x, y: punto.y - numero.subir }
            }),
          }))
          eleccion = ubicarNumeros(enPantalla)
          empuje = separarRoces(enPantalla, eleccion)
        } catch {
          // El mapa todavía no tiene vista: cada número queda en su manzana mayor.
        }
      }
      numeros.forEach((numero) => {
        const [lng, lat] = numero.lugares[eleccion.get(numero.id) ?? 0] ?? numero.lugares[0]
        const corrido = empuje.get(numero.id) ?? { x: 0, y: 0 }
        L.marker([lat, lng], {
          interactive: false,
          zIndexOffset: numero.esActivo ? 1000 : 0,
          icon: L.divIcon({
            className: '',
            html: `<div class="terr-num${numero.esActivo ? '' : ' suave'}" style="width:${numero.lado}px;height:${numero.lado}px;background:${numero.color}">${escapeHtml(numero.nombre)}</div>`,
            iconSize: [numero.lado, numero.lado],
            iconAnchor: [numero.lado / 2 - corrido.x, numero.lado / 2 + numero.subir - corrido.y],
          }),
        }).addTo(blockLayer)
      })
      return
    }

    // Territorios que tienen forma: para esos se dibuja el poligono y se
    // omiten sus puntos, para no mostrar las dos cosas encima.
    const conForma = new Set<string>()

    // Las formas salen de la base, emparejadas por territory_id (que es
    // exacto), y solo para los territorios que se estan mirando:
    // `formasBase` se llena a pedido.
    const aDibujar = new Set(territoriosADibujar)

    territories.forEach((territory, index) => {
      if (!aDibujar.has(territory.id)) {
        return
      }

      const formas = formasBase.get(territory.id)
      if (!formas?.length) {
        return
      }

      conForma.add(territory.id)

      const esSeleccionado = territory.id === selectedTerritoryId
      const color = getTerritoryColor(index, territory.polygon_geojson.color)

      formas.forEach((manzana) => {
        const anillo = manzana.geom.coordinates[0].map(
          ([lng, lat]) => [lat, lng] as [number, number],
        )

        L.polygon(anillo, {
          color,
          weight: esSeleccionado ? 2 : 1.2,
          fillColor: color,
          fillOpacity: esSeleccionado ? 0.45 : 0.22,
          interactive: false,
        }).addTo(blockLayer)

        // La letra va en el centro de la manzana, no en el punto de la base:
        // asi cae siempre dentro de su forma.
        const centro = anillo.reduce(
          (acumulado, [lat, lng]) => [
            acumulado[0] + lat / anillo.length,
            acumulado[1] + lng / anillo.length,
          ],
          [0, 0],
        )

        // Las letras a zoom ciudad tapan las calles. Desde 15 se leen;
        // el territorio seleccionado las muestra un poco antes.
        if (esSeleccionado || mapZoom >= MANZANA_ZOOM) {
        L.marker(centro as [number, number], {
          interactive: false,
          icon: L.divIcon({
            className: esSeleccionado
              ? 'territory-block-label selected'
              : 'territory-block-label',
            html: `<span>${manzana.letra}</span>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        }).addTo(blockLayer)
        }
      })
    })

    territoryBlocks.forEach((block) => {
      if (conForma.has(block.territory_id)) {
        return
      }

      const isSelectedBlock = block.territory_id === selectedTerritoryId
      if (!(isSelectedBlock || mapZoom >= MANZANA_ZOOM)) {
        return
      }
      const marker = L.marker([block.lat, block.lng], {
        interactive: false,
        icon: L.divIcon({
          className: isSelectedBlock
            ? 'territory-block-label selected'
            : 'territory-block-label',
          html: `<span>${block.label}</span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      })

      marker.addTo(blockLayer)
    })
  }, [
    editingEnabled,
    formasBase,
    mapZoom,
    selectedTerritoryId,
    territories,
    territoriosADibujar,
    territoryBlocks,
  ])

  const renderSnapGuide = useCallback(
    (point: [number, number] | null) => {
      const snapGuideLayer = snapGuideLayerRef.current
      if (!snapGuideLayer) {
        return
      }

      snapGuideLayer.clearLayers()

      if (!point) {
        return
      }

      const [lng, lat] = point

      L.circleMarker([lat, lng], {
        radius: 18,
        color: selectedColor,
        weight: 2,
        opacity: 0.55,
        fillColor: selectedColor,
        fillOpacity: 0.08,
      }).addTo(snapGuideLayer)

      L.circleMarker([lat, lng], {
        radius: 8,
        color: '#fffaf5',
        weight: 3,
        fillColor: selectedColor,
        fillOpacity: 1,
      })
        .bindTooltip('Encastre', {
          permanent: true,
          direction: 'top',
          offset: [0, -10],
          className: 'territory-snap-guide-label',
          opacity: 1,
        })
        .addTo(snapGuideLayer)
    },
    [selectedColor],
  )

  const renderOverlapPreview = useCallback(
    (
      overlapGeometry: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null,
    ) => {
      const overlapLayer = overlapLayerRef.current
      if (!overlapLayer) {
        return
      }

      overlapLayer.clearLayers()

      if (!overlapGeometry) {
        return
      }

      L.geoJSON(overlapGeometry, {
        style: {
          color: '#dc2626',
          weight: 3,
          fillColor: '#ef4444',
          fillOpacity: 0.3,
          dashArray: '6 4',
        },
      }).addTo(overlapLayer)
    },
    [],
  )

  const snapLngLat = useCallback(
    (latLng: L.LatLng) => {
      const map = mapRef.current
      if (!map || snapCandidates.length === 0) {
        return { latLng, snapped: false }
      }

      const targetPoint = map.latLngToContainerPoint(latLng)
      let closestCandidate: [number, number] | null = null
      let closestDistance = Number.POSITIVE_INFINITY

      snapCandidates.forEach(([lng, lat]) => {
        const candidatePoint = map.latLngToContainerPoint([lat, lng])
        const distance = targetPoint.distanceTo(candidatePoint)

        if (distance < closestDistance) {
          closestDistance = distance
          closestCandidate = [lng, lat]
        }
      })

      if (!closestCandidate || closestDistance > SNAP_DISTANCE_PX) {
        return { latLng, snapped: false }
      }

      return {
        latLng: L.latLng(closestCandidate[1], closestCandidate[0]),
        snapped: true,
      }
    },
    [snapCandidates],
  )

  const snapPolygonLayerVertices = useCallback(
    (layer: L.Layer) => {
      if (!(layer instanceof L.Polygon)) {
        return false
      }

      const rawLatLngs = layer.getLatLngs()
      const ring = (Array.isArray(rawLatLngs[0])
        ? rawLatLngs[0]
        : rawLatLngs) as L.LatLng[]

      let didSnap = false
      const snappedRing = ring.map((vertex) => {
        const result = snapLngLat(vertex)
        if (result.snapped) {
          didSnap = true
        }
        return result.latLng
      })

      layer.setLatLngs([snappedRing])
      return didSnap
    },
    [snapLngLat],
  )

  const focusGeometry = useCallback(
    (geometry: TerritoryPolygon | null) => {
      if (!geometry) {
        return
      }

      // Elegir un territorio es para verlo: con el tope en 14 quedaba de
      // unos 60 px entre los vecinos. Hasta 16 ya se leen sus manzanas.
      fitMapToBounds(getGeometryBounds(geometry), 16)
    },
    [fitMapToBounds],
  )

  useEffect(() => {
    canManageRef.current = canManageTerritories
  }, [canManageTerritories])

  const ensureDrawControl = useCallback(() => {
    const map = mapRef.current
    const editableGroup = editableGroupRef.current

    if (!map || !editableGroup || drawControlRef.current || !canManageRef.current) {
      return
    }

    const drawControl = new L.Control.Draw({
      draw: {
        polygon: false,
        rectangle: false,
        polyline: false,
        marker: false,
        circle: false,
        circlemarker: false,
      },
      edit: {
        featureGroup: editableGroup,
        remove: true,
      },
    })

    drawControlRef.current = drawControl
    map.addControl(drawControl)

    map.on(L.Draw.Event.DRAWSTART, () => {
      setIsDrawing(true)
      setDraftVertices([])
      setMessage(null)
      setError(null)
    })

    map.on(L.Draw.Event.DRAWSTOP, () => {
      drawHandlerRef.current = null
      setSnapPreviewPoint(null)
      setIsDrawing(false)
    })

    map.on(L.Draw.Event.DRAWVERTEX, (event: L.LeafletEvent) => {
      const drawVertexEvent = event as L.DrawEvents.DrawVertex
      const markerLayers: L.Marker[] = []

      drawVertexEvent.layers.eachLayer((layer: L.Layer) => {
        if ('getLatLng' in layer) {
          markerLayers.push(layer as L.Marker)
        }
      })

      const latestMarker = markerLayers[markerLayers.length - 1]
      let didSnap = false

      if (latestMarker) {
        const result = snapLngLat(latestMarker.getLatLng())
        if (result.snapped) {
          latestMarker.setLatLng(result.latLng)
          didSnap = true
        }
      }

      const vertices: [number, number][] = []

      markerLayers.forEach((markerLayer) => {
        const latLng = markerLayer.getLatLng()
        vertices.push([latLng.lng, latLng.lat])
      })

      setDraftVertices(vertices)
      setOverlapPreviewGeometry(
        vertices.length >= 3
          ? getOverlapPreviewGeometry(
              {
                type: 'Polygon',
                coordinates: [[...vertices, vertices[0]]],
                color: selectedColor,
              },
              territories,
              editingTerritoryId,
            )
          : null,
      )

      if (didSnap) {
        setMessage('Vertice encastrado sobre un punto cercano de un territorio existente.')
      }
    })

    map.on(L.Draw.Event.CREATED, (event: L.LeafletEvent) => {
      const createdEvent = event as L.DrawEvents.Created
      const snappedOnCreate = snapPolygonLayerVertices(createdEvent.layer)
      editableGroup.clearLayers()
      currentLayerRef.current = createdEvent.layer
      editableGroup.addLayer(createdEvent.layer)
      applyEditableLayerStyle(createdEvent.layer)
      syncGeometryFromEditableLayer()
      setSnapPreviewPoint(null)
      setOverlapPreviewGeometry(null)
      setIsDrawing(false)
      setMessage(
        snappedOnCreate
          ? 'Poligono listo. Algunos vertices se ajustaron a limites cercanos.'
          : 'Poligono listo. Ya puedes guardarlo o editar sus vertices.',
      )
      setError(null)
    })

    map.on(L.Draw.Event.EDITED, () => {
      const currentEditableGroup = editableGroupRef.current
      let snappedOnEdit = false

      currentEditableGroup?.eachLayer((layer) => {
        if (snapPolygonLayerVertices(layer)) {
          snappedOnEdit = true
        }
      })

      syncGeometryFromEditableLayer()
      setMessage(
        snappedOnEdit
          ? 'Poligono actualizado y ajustado a vertices cercanos.'
          : 'Poligono actualizado en el mapa.',
      )
    })

    map.on(L.Draw.Event.DELETED, () => {
      currentLayerRef.current = null
      setCurrentGeometry(null)
      setDraftVertices([])
      setSnapPreviewPoint(null)
      setOverlapPreviewGeometry(null)
      setIsDrawing(false)
      setMessage('Se elimino el contorno editable actual.')
    })
  }, [
    applyEditableLayerStyle,
    editingTerritoryId,
    selectedColor,
    snapLngLat,
    snapPolygonLayerVertices,
    syncGeometryFromEditableLayer,
    territories,
  ])

  useEffect(() => {
    if (!client) {
      setIsLoading(false)
      return
    }

    let isMounted = true

    const loadTerritories = async () => {
      setIsLoading(true)
      const [
        { data, error: loadError },
        { data: blockData, error: blockLoadError },
      ] = await Promise.all([
        client
        .from('territorios')
        .select('id, name, description, polygon_geojson, created_at')
          .order('created_at', { ascending: false }),
        // La geometria y el versionado pueden no existir todavia (base sin
        // la migracion de cobertura). Se piden, y si las columnas no estan
        // se reintenta sin ellas en vez de dejar el mapa sin manzanas.
        // Sin `geometry_geojson`. Con la forma de cada manzana esta consulta
        // pesaba 381 kB y tardaba entre 1,4 y 2,3 s en resolver, para dibujar
        // -a zoom de ciudad- un mosaico ilegible de 600 poligonos de 3 px.
        // Acá sólo vienen la letra y el punto, que es lo que necesita la
        // lista de la ficha; la forma se pide por territorio más abajo.
        client
          .from('territorio_manzanas')
          .select('id, territory_id, label, lat, lng, created_at')
          .is('vigente_hasta', null)
          .order('label', { ascending: true })
          .then((res) =>
            res.error?.code === '42703'
              ? client
                  .from('territorio_manzanas')
                  .select('id, territory_id, label, lat, lng, created_at')
                  .order('label', { ascending: true })
              : res,
          ),
      ])

      if (!isMounted) {
        return
      }

      if (loadError) {
        setError(loadError.message)
        setTerritories([])
      } else {
        setError(null)
        setTerritories((data as TerritoryRecord[]) ?? [])
      }

      if (blockLoadError) {
        setTerritoryBlocks([])
        if (!loadError) {
          setMessage('Para usar manzanas hay que cargar el dibujo en la base.')
        }
      } else {
        setTerritoryBlocks(
          ((blockData as TerritoryBlockRecord[]) ?? []).map(normalizeTerritoryBlock),
        )
      }

      setIsLoading(false)
    }

    void loadTerritories()

    return () => {
      isMounted = false
    }
  }, [client])

  useEffect(() => {
    if (!client) return
    void client
      .from('cobertura_territorio')
      .select('territory_id, pct_metros, tiene_dato')
      .then(({ data }) => {
        if (!data) return
        setCobertura(
          new Map(
            (data as Array<{ territory_id: string; pct_metros: number | null; tiene_dato: boolean }>)
              .map((fila) => [
                fila.territory_id,
                fila.tiene_dato && fila.pct_metros !== null ? Math.round(fila.pct_metros) : null,
              ]),
          ),
        )
      })
  }, [client])

  // En solo lectura no hay controles de dibujo (`ensureDrawControl` no hace
  // nada), pero su identidad cambia con el color y el territorio elegidos.
  // Como el mapa dependía de ella, al elegir un territorio de la lista el mapa
  // se acercaba, se destruía y nacía de nuevo mostrando toda la provincia.
  // Solo al editar hace falta rehacerlo, para renovar los manejadores.
  const controlesDeDibujo = useRef(ensureDrawControl)
  useEffect(() => {
    controlesDeDibujo.current = ensureDrawControl
  }, [ensureDrawControl])
  const rehacerAlEditar = editingEnabled ? ensureDrawControl : null

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      // Con pasos enteros el encuadre de todos los territorios caía un nivel
      // entero más lejos por 16 px: en una pantalla de 1280×720 los 80
      // territorios ocupaban un tercio de la caja, con los números encimados.
      // Los botones + y − siguen yendo de a un nivel.
      zoomSnap: 0.25,
    }).setView(SAN_JUAN_CENTER, 11)

    map.attributionControl.setPrefix(false)
    ponerFondo(L, map)
    map.on('zoomend', () => setMapZoom(map.getZoom()))
    // Al arrastrar tambien cambia que territorios estan a la vista, y con
    // ellos que formas de manzana hay que ir a buscar. El contador sube y
    // el efecto de mas abajo mira el encuadre; no redibuja nada por si solo.
    map.on('moveend', () => setVistaMovida((n) => n + 1))
    setMapZoom(map.getZoom())

    const existingTerritoryLayer = L.layerGroup().addTo(map)
    const editableGroup = new L.FeatureGroup().addTo(map)
    const vertexLayer = L.layerGroup().addTo(map)
    const candidateLayer = L.layerGroup().addTo(map)
    const blockLayer = L.layerGroup().addTo(map)
    const snapGuideLayer = L.layerGroup().addTo(map)
    const overlapLayer = L.layerGroup().addTo(map)

    existingTerritoryLayerRef.current = existingTerritoryLayer
    editableGroupRef.current = editableGroup
    vertexLayerRef.current = vertexLayer
    candidateLayerRef.current = candidateLayer
    blockLayerRef.current = blockLayer
    snapGuideLayerRef.current = snapGuideLayer
    overlapLayerRef.current = overlapLayer

    controlesDeDibujo.current()

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })

    resizeObserver.observe(mapContainerRef.current)

    const handleFullscreenChange = () => {
      window.setTimeout(() => {
        map.invalidateSize()
      }, 180)
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    mapRef.current = map
    window.setTimeout(() => map.invalidateSize(), 80)

    return () => {
      resizeObserver.disconnect()
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      disableActiveDrawHandler()
      map.remove()
      mapRef.current = null
      existingTerritoryLayerRef.current = null
      editableGroupRef.current = null
      vertexLayerRef.current = null
      candidateLayerRef.current = null
      blockLayerRef.current = null
      lienzoLecturaRef.current = null
      snapGuideLayerRef.current = null
      overlapLayerRef.current = null
      drawControlRef.current = null
      currentLayerRef.current = null
    }
  }, [disableActiveDrawHandler, rehacerAlEditar])

  useEffect(() => {
    ensureDrawControl()
  }, [ensureDrawControl, canManageTerritories])

  useEffect(() => {
    renderTerritoriesOnMap('none')
  }, [renderTerritoriesOnMap])

  useEffect(() => {
    renderVertexMarkers(
      drawingBlockVertices
        ? drawingBlockVertices.map(([lng, lat]) => [lng, lat])
        : draftVertices,
    )
  }, [draftVertices, drawingBlockVertices, renderVertexMarkers])

  useEffect(() => {
    renderBlockMarkers()
  }, [renderBlockMarkers])

  useEffect(() => {
    const layer = candidateLayerRef.current
    // Leaflet owns provisional vertex handles until the user confirms/cancels.
    if (vertexEditBlockId && editorBlockLayersRef.current.has(vertexEditBlockId)) {
      const editing = (editorBlockLayersRef.current.get(vertexEditBlockId) as L.Polygon & { editing: { enable: () => void; enabled: () => boolean } }).editing
      if (!editing.enabled()) editing.enable()
      return
    }
    layer?.clearLayers()
    editorBlockLayersRef.current.clear()
    if (!layer || !editingEnabled || mapZoom < EDITOR_CANDIDATE_ZOOM) return

    if (!editorDocument) return
    const visibleBounds = mapRef.current?.getBounds()
    for (const draftBlock of Object.values(editorDocument.blocks)) {
      const [blockLat, blockLng] = polygonCenter(draftBlock.geometry)
      if (visibleBounds && !visibleBounds.pad(0.15).contains([blockLat, blockLng])) continue
      const selected = selectedEditorBlockIds.includes(draftBlock.id)
      const assignedTerritory = draftBlock.territoryId
        ? territoriesWithIndex.find((territory) => territory.id === draftBlock.territoryId)
        : null
      const candidatePolygon = L.polygon(
        draftBlock.geometry.coordinates[0].map(
          ([lng, lat]) => [lat, lng] as [number, number],
        ),
        {
          color: selected ? '#111827' : assignedTerritory?.color ?? '#2563eb',
          weight: selected ? 4 : assignedTerritory ? 2 : 1,
          opacity: selected ? 1 : 0.65,
          fillColor: assignedTerritory?.color ?? '#60a5fa',
          fillOpacity: selected ? 0.32 : assignedTerritory ? 0.18 : 0.07,
          interactive: Boolean(editorDocument && canManageTerritories),
          dashArray: assignedTerritory ? undefined : '4 4',
        },
      ).addTo(layer)
      editorBlockLayersRef.current.set(draftBlock.id, candidatePolygon)
      if (vertexEditBlockId === draftBlock.id) {
        ;(candidatePolygon as L.Polygon & { editing: { enable: () => void } }).editing.enable()
      }
      if (editorDocument && canManageTerritories) {
        candidatePolygon.on('click', (event) => {
          L.DomEvent.stopPropagation(event)
          if (editorWriteLock.current || vertexEditBlockId) return
          if (drawingBlockVertices) return
          if (applyEditorSplitPoint([event.latlng.lng, event.latlng.lat])) return
          toggleEditorBlock(draftBlock.id)
        })
      }
    }
  }, [
    canManageTerritories,
    applyEditorSplitPoint,
    editingEnabled,
    editorDocument,
    drawingBlockVertices,
    mapZoom,
    selectedEditorBlockIds,
    territoriesWithIndex,
    toggleEditorBlock,
    vertexEditBlockId,
    vistaMovida,
  ])

  useEffect(() => {
    const map = mapRef.current
    if (!client || !map || !editingEnabled || mapZoom < EDITOR_CANDIDATE_ZOOM) {
      setEditorCandidates([])
      setIsLoadingCandidates(false)
      setCandidateError(null)
      return
    }

    const abortController = new AbortController()
    const bounds = map.getBounds()
    setIsLoadingCandidates(true)
    setCandidateError(null)
    void loadEditorCandidates(
      createSupabaseEditorTransport(client),
      {
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      },
      abortController.signal,
    )
      .then((candidates) => setEditorCandidates(candidates))
      .catch((loadError: unknown) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return
        setEditorCandidates([])
        setCandidateError(
          loadError instanceof Error
            ? loadError.message
            : 'No se pudieron cargar las manzanas candidatas.',
        )
      })
      .finally(() => {
        if (!abortController.signal.aborted) setIsLoadingCandidates(false)
      })

    return () => abortController.abort()
  }, [client, editingEnabled, mapZoom, vistaMovida])

  useEffect(() => {
    if (!client || !canManageTerritories || isLoading || !territories.length) {
      setEditorWorkspace(null)
      setIsLoadingEditorWorkspace(false)
      setEditorWorkspaceError(null)
      return
    }

    const abortController = new AbortController()
    let active = true
    setIsLoadingEditorWorkspace(true)
    setEditorWorkspaceError(null)
    const loadingActor = liveEditorActor.current
    void loadEditorWorkspace(
      createSupabaseEditorTransport(client),
      territories.map((territory) => ({
        id: territory.id,
        number: territory.name,
        color: territory.polygon_geojson.color ?? null,
      })),
      abortController.signal,
    )
      .then((workspace) => {
        if (active && loadingActor === liveEditorActor.current) {
          const recovery = recoveryStore?.read()
          if (recovery && recovery.revision !== workspace.revision) {
            throw Error('Hay cambios locales recuperables, pero otra persona guardó una revisión nueva. Conservamos tu copia local y bloqueamos la edición para no sobrescribir ninguna versión.')
          }
          setEditorWorkspace(workspace)
          workspaceActor.current = loadingActor
          setEditorHistory(createEditorHistory(recovery?.document ?? workspace.draft.document))
          if (recovery) setMessage('Recuperamos los cambios locales de esta pestaña. Revisalos antes de guardar o publicar.')
          setSelectedEditorBlockIds([])
        }
      })
      .catch((workspaceError: unknown) => {
        if (workspaceError instanceof DOMException && workspaceError.name === 'AbortError') return
        if (!active) return
        setEditorWorkspace(null)
        setEditorHistory(null)
        setSelectedEditorBlockIds([])
        setEditorWorkspaceError(
          workspaceError instanceof Error
            ? workspaceError.message
            : 'No se pudo abrir el borrador compartido.',
        )
      })
      .finally(() => {
        if (active) setIsLoadingEditorWorkspace(false)
      })

    return () => {
      active = false
      abortController.abort()
    }
  }, [canManageTerritories, client, isLoading, territories, recoveryStore])

  useEffect(() => {
    if (!editingEnabled) {
      setSelectedEditorBlockIds([])
      setSplitTargetBlockId(null)
      setSplitPoints([])
      setVertexEditBlockId(null)
    }
  }, [editingEnabled])

  useEffect(() => {
    if (!canManageTerritories || !editorHistory) return
    const handleEditorHistoryKey = (event: KeyboardEvent) => {
      if (editorWriteLock.current || vertexEditBlockId || drawingBlockVertices || splitTargetBlockId) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      setEditorHistory((current) =>
        current
          ? event.shiftKey
            ? redoEditorChange(current)
            : undoEditorChange(current)
          : current,
      )
      setSelectedEditorBlockIds([])
    }
    window.addEventListener('keydown', handleEditorHistoryKey)
    return () => window.removeEventListener('keydown', handleEditorHistoryKey)
  }, [canManageTerritories, editorHistory, vertexEditBlockId, drawingBlockVertices, splitTargetBlockId])

  useEffect(() => {
    renderSnapGuide(snapPreviewPoint)
  }, [renderSnapGuide, snapPreviewPoint])

  useEffect(() => {
    renderOverlapPreview(overlapPreviewGeometry)
  }, [overlapPreviewGeometry, renderOverlapPreview])

  useEffect(() => {
    const map = mapRef.current
    if (!map) {
      return
    }

    const handleMouseMove = (event: L.LeafletMouseEvent) => {
      if (!isDrawing) {
        setSnapPreviewPoint(null)
        return
      }

      const result = snapLngLat(event.latlng)
      setSnapPreviewPoint(
        result.snapped ? [result.latLng.lng, result.latLng.lat] : null,
      )
    }

    map.on('mousemove', handleMouseMove)

    return () => {
      map.off('mousemove', handleMouseMove)
    }
  }, [isDrawing, snapLngLat])

  const handleAddBlock = useCallback(
    async (latLng: L.LatLng) => {
      if (!client || !selectedTerritory || !canManageTerritories) {
        return
      }

      if (isSavingBlock) {
        return
      }

      const lngLat: [number, number] = [latLng.lng, latLng.lat]

      if (!isLngLatInsideTerritory(lngLat, selectedTerritory)) {
        setError('La manzana debe quedar dentro del territorio seleccionado.')
        return
      }

      const label = getNextBlockLabel(selectedTerritoryBlocks)
      setIsSavingBlock(true)
      setError(null)

      const { data, error: saveBlockError } = await client
        .rpc('agregar_manzana', {
          p_territorio_id: selectedTerritory.id,
          p_label: label,
          p_lat: Number(latLng.lat.toFixed(6)),
          p_lng: Number(latLng.lng.toFixed(6)),
        })
        .select('id, territory_id, label, lat, lng, created_at')
        .single()

      if (saveBlockError) {
        setError(saveBlockError.message)
        setIsSavingBlock(false)
        return
      }

      const savedBlock = normalizeTerritoryBlock(data as TerritoryBlockRecord)
      setTerritoryBlocks((current) => [...current, savedBlock])
      setMessage(`Manzana ${savedBlock.label} agregada al territorio ${selectedTerritory.name}.`)
      setIsSavingBlock(false)
    },
    [
      canManageTerritories,
      client,
      isSavingBlock,
      selectedTerritory,
      selectedTerritoryBlocks,
    ],
  )

  useEffect(() => {
    const map = mapRef.current
    if (!map) {
      return
    }

    const handleManualPolygonClick = (event: L.LeafletMouseEvent) => {
      if (editorWriteLock.current || vertexEditBlockId) return
      if (drawingBlockVertices) {
        const snapped = snapLngLat(event.latlng).latLng
        setDrawingBlockVertices((current) => current
          ? [...current, [snapped.lng, snapped.lat] as const]
          : current)
        setMessage(`Manzana en dibujo: ${drawingBlockVertices.length + 1} punto${drawingBlockVertices.length === 0 ? '' : 's'}.`)
        return
      }
      if (applyEditorSplitPoint([event.latlng.lng, event.latlng.lat])) return

      if (isMarkingBlocks) {
        void handleAddBlock(event.latlng)
        return
      }

      if (!isDrawing || drawHandlerRef.current) {
        return
      }

      const snappedResult = snapLngLat(event.latlng)
      const nextVertex: [number, number] = [
        snappedResult.latLng.lng,
        snappedResult.latLng.lat,
      ]

      setDraftVertices((current) => {
        if (current.length >= 3) {
          const firstVertex = current[0]
          const currentPoint = map.latLngToContainerPoint(
            L.latLng(nextVertex[1], nextVertex[0]),
          )
          const firstPoint = map.latLngToContainerPoint(
            L.latLng(firstVertex[1], firstVertex[0]),
          )

          if (currentPoint.distanceTo(firstPoint) <= SNAP_DISTANCE_PX) {
            const completedGeometry = buildGeometryFromVertices(current, selectedColor)
            setCurrentGeometry(completedGeometry)
            setOverlapPreviewGeometry(
              completedGeometry
                ? getOverlapPreviewGeometry(
                    completedGeometry,
                    territories,
                    editingTerritoryId,
                  )
                : null,
            )
            setIsDrawing(false)
            setSnapPreviewPoint(null)
            setMessage('Poligono listo. Ya puedes guardarlo o editar sus vertices.')
            setError(null)
            return current
          }
        }

        const updatedVertices = [...current, nextVertex]
        const geometry = buildGeometryFromVertices(updatedVertices, selectedColor)

        setCurrentGeometry(geometry)
        setOverlapPreviewGeometry(
          geometry
            ? getOverlapPreviewGeometry(geometry, territories, editingTerritoryId)
            : null,
        )

        if (snappedResult.snapped) {
          setMessage('Vertice encastrado sobre un punto cercano de un territorio existente.')
        }

        return updatedVertices
      })
    }

    map.on('click', handleManualPolygonClick)

    return () => {
      map.off('click', handleManualPolygonClick)
    }
  }, [
    applyEditorSplitPoint,
    drawingBlockVertices,
    editingTerritoryId,
    handleAddBlock,
    isDrawing,
    isMarkingBlocks,
    vertexEditBlockId,
    selectedColor,
    snapLngLat,
    territories,
  ])

  useEffect(() => {
    if (!currentGeometry) {
      applyEditableLayerStyle(currentLayerRef.current)
      if (draftVertices.length === 0) {
        renderVertexMarkers([])
      }
      setOverlapPreviewGeometry(null)
      return
    }

    applyEditableLayerStyle(currentLayerRef.current)
    if (currentGeometry.color !== selectedColor) {
      setCurrentGeometry({
        ...currentGeometry,
        color: selectedColor,
      })
    }

    const ring = currentGeometry.coordinates[0] ?? []
    const vertices =
      ring.length > 1 &&
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1]
        ? ring.slice(0, -1)
        : ring

    setDraftVertices(vertices)
    setOverlapPreviewGeometry(
      getOverlapPreviewGeometry(currentGeometry, territories, editingTerritoryId),
    )
  }, [
    applyEditableLayerStyle,
    currentGeometry,
    draftVertices.length,
    editingTerritoryId,
    renderVertexMarkers,
    selectedColor,
    territories,
  ])

  useEffect(() => {
    drawControlRef.current?.setDrawingOptions({
      polygon: {
        shapeOptions: {
          color: selectedColor,
          weight: 4,
          fillColor: selectedColor,
          fillOpacity: 0.22,
        },
      },
      rectangle: {
        shapeOptions: {
          color: selectedColor,
          weight: 4,
          fillColor: selectedColor,
          fillOpacity: 0.22,
        },
      },
    })
  }, [selectedColor])

  useEffect(() => {
    if (
      territories.length > 0 &&
      (!requestedTerritoryId || !deepLinkTransition.changed) &&
      !selectedTerritoryId &&
      !editingTerritoryId &&
      !currentGeometry
    ) {
      window.setTimeout(() => renderTerritoriesOnMap('all'), 0)
    }
  }, [
    currentGeometry,
    deepLinkTransition.changed,
    editingTerritoryId,
    requestedTerritoryId,
    renderTerritoriesOnMap,
    selectedTerritoryId,
    territories.length,
  ])

  const resetEditor = useCallback(() => {
    disableActiveDrawHandler()
    setEditingTerritoryId(null)
    setSelectedTerritoryId(null)
    setFichaAbierta(false)
    setTerritoryName('')
    setTerritoryDescription('')
    setSelectedColor(TERRITORY_COLORS[0])
    setCurrentGeometry(null)
    setDraftVertices([])
    setSnapPreviewPoint(null)
    setOverlapPreviewGeometry(null)
    setIsDrawing(false)
    setModoCrear(false)
    setIsMarkingBlocks(false)
    setMessage(null)
    setError(null)
    window.setTimeout(() => renderTerritoriesOnMap('all'), 0)
  }, [disableActiveDrawHandler, renderTerritoriesOnMap])

  const previousEditingEnabled = useRef(editingEnabled)
  useEffect(() => {
    if (previousEditingEnabled.current && !editingEnabled) resetEditor()
    previousEditingEnabled.current = editingEnabled
  }, [editingEnabled, resetEditor])

  const handlePrepareNewTerritory = () => {
    resetEditor()
    setModoCrear(true)
  }

  const handleStartDrawing = () => {
    if (!canManageTerritories) {
      setError('Solo un usuario administrador puede crear o editar territorios.')
      return
    }

    if (!territoryName.trim() && !editingTerritoryId) {
      setError('Primero poné el número del territorio y después dibujalo.')
      return
    }

    const map = mapRef.current
    if (!map) {
      return
    }

    disableActiveDrawHandler()
    setDraftVertices([])
    setCurrentGeometry(null)
    setIsDrawing(true)
    setIsMarkingBlocks(false)
    setSnapPreviewPoint(null)
    setMessage('Marca los puntos sobre el mapa para delimitar el territorio.')
    setError(null)
  }

  const handleUndoLastPoint = () => {
    const activeHandler = drawHandlerRef.current as
      | (L.Draw.Polygon & { deleteLastVertex?: () => void })
      | null

    if (activeHandler?.deleteLastVertex) {
      activeHandler.deleteLastVertex()
      return
    }

    setDraftVertices((current) => {
      const updatedVertices = current.slice(0, -1)
      const geometry = buildGeometryFromVertices(updatedVertices, selectedColor)

      setCurrentGeometry(geometry)
      setOverlapPreviewGeometry(
        geometry
          ? getOverlapPreviewGeometry(geometry, territories, editingTerritoryId)
          : null,
      )

      if (updatedVertices.length === 0) {
        setSnapPreviewPoint(null)
      }

      return updatedVertices
    })
  }

  const handleFocusTerritory = useCallback((territory: TerritoryListItem) => {
    disableActiveDrawHandler()
    setSelectedTerritoryId(territory.id)
    setFichaAbierta(true)
    setEditingTerritoryId(null)
    setCurrentGeometry(null)
    setTerritoryName(territory.name)
    setTerritoryDescription(territory.description ?? '')
    setSelectedColor(territory.color)
    setIsDrawing(false)
    setIsMarkingBlocks(false)
    setMessage(null)
    setError(null)
    // Se enfoca por sus manzanas, que es lo que se dibuja y lo que usan los
    // hermanos. El contorno guardado puede haber quedado en otro lado (el del
    // 69 está a 600 m de sus manzanas) y el mapa mostraba al vecino.
    const centros = territoryBlocks.filter(
      (bloque) =>
        bloque.territory_id === territory.id && Number.isFinite(bloque.lat) && Number.isFinite(bloque.lng),
    )
    if (centros.length === 0) {
      focusGeometry(territory.polygon_geojson)
      return
    }
    // Cada punto es el centro de una manzana: media manzana de margen.
    const MEDIA_MANZANA = 0.0006
    const lats = centros.map((bloque) => bloque.lat)
    const lngs = centros.map((bloque) => bloque.lng)
    fitMapToBounds(
      L.latLngBounds(
        [Math.min(...lats) - MEDIA_MANZANA, Math.min(...lngs) - MEDIA_MANZANA],
        [Math.max(...lats) + MEDIA_MANZANA, Math.max(...lngs) + MEDIA_MANZANA],
      ),
      16,
    )
  }, [disableActiveDrawHandler, fitMapToBounds, focusGeometry, territoryBlocks])

  useEffect(() => {
    const transition = getTerritoryDeepLinkTransition(
      requestedTerritoryId,
      lastProcessedTerritoryIdRef.current,
    )

    if (!transition.changed || isLoading || !client) {
      return
    }

    // No reemplazar un error de carga de Supabase por un falso "inexistente".
    if (territories.length === 0 && error) {
      return
    }

    lastProcessedTerritoryIdRef.current = requestedTerritoryId

    if (!transition.shouldFocus) {
      return
    }

    const requestedTerritory = territoriesWithIndex.find(
      (territory) => territory.id === requestedTerritoryId,
    )

    if (!requestedTerritory) {
      setError('El territorio solicitado no existe o ya no está disponible.')
      return
    }

    handleFocusTerritory(requestedTerritory)
  }, [
    client,
    error,
    handleFocusTerritory,
    isLoading,
    requestedTerritoryId,
    territories.length,
    territoriesWithIndex,
  ])

  const handleEditMetadata = (territory: TerritoryRecord) => {
    disableActiveDrawHandler()

    const color = territory.polygon_geojson.color ?? TERRITORY_COLORS[0]
    const geometry = {
      ...territory.polygon_geojson,
      color,
    }

    setEditingTerritoryId(territory.id)
    setSelectedTerritoryId(territory.id)
    // Editar es trabajar sobre el mapa: la ficha se cierra sola, si no tapa
    // justo lo que se va a dibujar.
    setFichaAbierta(false)
    setTerritoryName(territory.name)
    setTerritoryDescription(territory.description ?? '')
    setSelectedColor(color)
    setCurrentGeometry(geometry)
    setIsDrawing(false)
    setIsMarkingBlocks(false)
    setMessage('Territorio cargado en modo edicion.')
    setError(null)
    window.setTimeout(() => focusGeometry(geometry), 0)
  }

  const handleDeleteTerritory = async (territory: TerritoryRecord) => {
    if (!client) {
      setError('Conectá la base para poder retirar territorios.')
      return
    }

    setError(`El territorio ${territory.name} no se puede borrar físicamente: se perderían sus relaciones históricas. El retiro completo todavía no está habilitado; primero debe resolver sus reservas y salidas asociadas.`)
  }

  // El respaldo sí lleva la forma de cada manzana, y por eso se va a
  // buscarla acá: es el único momento en que se necesitan las 2.000 de una
  // vez, y es alguien pidiendo explícitamente una copia completa. Cargarlas
  // al abrir el mapa, por si algún día alguien exporta, costaba 381 kB a
  // todos los que sólo venían a mirar un territorio.
  const handleExportTerritoriesJson = async () => {
    const formas = new Map<string, ManzanaForma['geom']>()
    if (client) {
      const { data } = await client
        .from('territorio_manzanas')
        .select('id, geometry_geojson')
        .is('vigente_hasta', null)
        .not('geometry_geojson', 'is', null)
      for (const fila of (data ?? []) as Array<{
        id: string
        geometry_geojson: ManzanaForma['geom']
      }>) {
        formas.set(fila.id, fila.geometry_geojson)
      }
    }

    const payload = {
      exported_at: new Date().toISOString(),
      count: territoriesWithIndex.length,
      records: territoriesWithIndex.map((territory) => ({
        id: territory.id,
        name: territory.name,
        description: territory.description,
        color: territory.color,
        created_at: territory.created_at,
        polygon_geojson: territory.polygon_geojson,
        blocks: territoryBlocks
          .filter((block) => block.territory_id === territory.id)
          .map((block) => ({
            ...block,
            geometry_geojson: formas.get(block.id) ?? null,
          })),
      })),
    }

    downloadBackupFile(
      `territorios-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    )
    setMessage(
      `Respaldo JSON descargado con ${territoriesWithIndex.length} territorios y ${territoryBlocks.length} manzanas.`,
    )
    setError(null)
  }

  const handleExportTerritoriesCsv = () => {
    const csvLines = [
      'id,name,description,color,created_at,vertex_count,block_count',
      ...territoriesWithIndex.map((territory) => {
        const esc = (value: string | null | undefined) =>
          `"${String(value ?? '').replace(/"/g, '""')}"`

        return [
          esc(territory.id),
          esc(territory.name),
          esc(territory.description),
          esc(territory.color),
          esc(territory.created_at),
          getPolygonVertexCount(territory.polygon_geojson),
          territoryBlocks.filter((block) => block.territory_id === territory.id).length,
        ].join(',')
      }),
    ]

    downloadBackupFile(
      `territorios-backup-${new Date().toISOString().slice(0, 10)}.csv`,
      csvLines.join('\n'),
      'text/csv;charset=utf-8',
    )
    setMessage(`Respaldo CSV descargado con ${territoriesWithIndex.length} territorios.`)
    setError(null)
  }

  const handleExportTerritoriesPdf = async () => {
    if (territoriesWithIndex.length === 0) {
      setError('No hay territorios cargados para generar el plano PDF.')
      return
    }

    setIsExportingPdf(true)
    setError(null)
    setMessage(null)

    try {
      const { default: jsPDF } = await import('jspdf')
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      })

      const pageWidth = doc.internal.pageSize.getWidth()
      const pageHeight = doc.internal.pageSize.getHeight()
      const generatedAt = new Intl.DateTimeFormat('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date())
      const detailGroups = groupTerritoriesForPdfDetails(territoriesWithIndex)
      const territoryPageNumbers = new Map<string, number>()
      const sortedTerritoriesForPdfIndex = [...territoriesWithIndex].sort((a, b) => {
        const labelA = Number(getPdfTerritoryLabel(a))
        const labelB = Number(getPdfTerritoryLabel(b))

        if (Number.isFinite(labelA) && Number.isFinite(labelB)) {
          return labelA - labelB
        }

        return getPdfTerritoryLabel(a).localeCompare(getPdfTerritoryLabel(b), 'es', {
          numeric: true,
        })
      })

      detailGroups.forEach((group, groupIndex) => {
        group.territories.forEach((territory) => {
          territoryPageNumbers.set(territory.id, groupIndex + 2)
        })
      })

      doc.setProperties({
        title: 'Plano callejero de territorios - San Juan',
        subject: 'Mapa con calles y contornos de territorios',
        creator: 'Territorios San Juan',
      })

      doc.setFillColor(255, 255, 255)
      doc.rect(0, 0, pageWidth, pageHeight, 'F')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(20)
      doc.setTextColor(17, 24, 39)
      doc.text('Plano callejero de territorios', 12, 14)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(91, 73, 63)
      doc.text(
        `San Juan - ${territoriesWithIndex.length} territorios - ${generatedAt}`,
        12,
        21,
      )
      doc.setFillColor(255, 248, 242)
      doc.roundedRect(12, 30, pageWidth - 24, 18, 4, 4, 'F')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10)
      doc.setTextColor(91, 73, 63)
      doc.text(
        'Toca o haz clic sobre un territorio para ir directo al sector ampliado.',
        18,
        41,
      )

      const cardGap = 3
      const rowGap = 2.6
      const cardColumns = 8
      const cardWidth = (pageWidth - 24 - cardGap * (cardColumns - 1)) / cardColumns
      const cardHeight = 12
      const startX = 12
      const startY = 54

      sortedTerritoriesForPdfIndex.forEach((territory, index) => {
        const pageNumber = territoryPageNumbers.get(territory.id)
        const column = index % cardColumns
        const row = Math.floor(index / cardColumns)
        const x = startX + column * (cardWidth + cardGap)
        const y = startY + row * (cardHeight + rowGap)
        const color = hexToRgb(territory.color)

        doc.setFillColor(255, 255, 255)
        doc.setDrawColor(color.r, color.g, color.b)
        doc.setLineWidth(0.5)
        doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD')
        doc.setFillColor(color.r, color.g, color.b)
        doc.circle(x + 4, y + cardHeight / 2, 2.2, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(17, 24, 39)
        doc.text(`Territorio ${getPdfTerritoryLabel(territory)}`, x + 7.5, y + 4.9)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(91, 73, 63)
        doc.text(pageNumber ? `Ver sector ${pageNumber - 1}` : 'Sin sector', x + 7.5, y + 9.4)

        if (pageNumber) {
          doc.link(x, y, cardWidth, cardHeight, { pageNumber })
        }
      })

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7)
      doc.setTextColor(91, 73, 63)
      doc.text(
        'Indice interactivo. Los mapas callejeros comienzan en las paginas de sectores.',
        12,
        pageHeight - 7,
      )

      for (const group of detailGroups) {
        const snapshot = await renderTerritoriesMapSnapshot(
          group.territories,
          territoryBlocks,
          2400,
          1600,
          {
            paddingRatio: 0.018,
            targetFillRatio: 0.88,
            maxZoom: 18,
          },
        )

        doc.addPage('a4', 'landscape')
        const detailPageWidth = doc.internal.pageSize.getWidth()
        const detailPageHeight = doc.internal.pageSize.getHeight()
        const detailFrame = {
          x: 12,
          y: 28,
          width: detailPageWidth - 24,
          height: detailPageHeight - 42,
        }

        doc.setFillColor(255, 255, 255)
        doc.rect(0, 0, detailPageWidth, detailPageHeight, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(20)
        doc.setTextColor(17, 24, 39)
        doc.text(group.title, 12, 14)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(91, 73, 63)
        doc.text(
          `${group.territories.length} territorios - Zoom ${snapshot.zoom}`,
          12,
          21,
        )
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9)
        doc.setTextColor(187, 62, 3)
        doc.text('Volver al indice', detailPageWidth - 48, 14)
        doc.link(detailPageWidth - 50, 8, 38, 9, { pageNumber: 1 })
        doc.setDrawColor(217, 119, 6)
        doc.setLineWidth(0.7)
        doc.roundedRect(
          detailFrame.x,
          detailFrame.y,
          detailFrame.width,
          detailFrame.height,
          2,
          2,
          'S',
        )
        doc.addImage(
          snapshot.dataUrl,
          'JPEG',
          detailFrame.x + 0.8,
          detailFrame.y + 0.8,
          detailFrame.width - 1.6,
          detailFrame.height - 1.6,
        )
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(91, 73, 63)
        doc.text(
          'Detalle generado por zonas para que se distingan calles y contornos.',
          12,
          detailPageHeight - 7,
        )
      }

      const legendRows = territoriesWithIndex.map((territory) => ({
        name: getPdfTerritoryLabel(territory),
        description: territory.description || 'Sin referencia',
        color: territory.color,
        vertices: getPolygonVertexCount(territory.polygon_geojson),
      }))
      const rowsPerPage = 24

      for (let pageStart = 0; pageStart < legendRows.length; pageStart += rowsPerPage) {
        doc.addPage('a4', 'portrait')
        const legendPageWidth = doc.internal.pageSize.getWidth()
        const legendPageHeight = doc.internal.pageSize.getHeight()
        const pageRows = legendRows.slice(pageStart, pageStart + rowsPerPage)
        let cursorY = 24

        doc.setFillColor(255, 255, 255)
        doc.rect(0, 0, legendPageWidth, legendPageHeight, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(17)
        doc.setTextColor(17, 24, 39)
        doc.text('Indice de territorios', 14, 14)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(91, 73, 63)
        doc.text(
          `Registros ${pageStart + 1} a ${pageStart + pageRows.length}`,
          14,
          20,
        )

        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(91, 73, 63)
        doc.text('Color', 14, cursorY)
        doc.text('Territorio', 32, cursorY)
        doc.text('Referencia', 72, cursorY)
        doc.text('Vertices', 181, cursorY, { align: 'right' })
        cursorY += 4
        doc.setDrawColor(229, 221, 213)
        doc.line(14, cursorY, legendPageWidth - 14, cursorY)
        cursorY += 7

        pageRows.forEach((row) => {
          const color = hexToRgb(row.color)
          const description = doc.splitTextToSize(row.description, 95)

          doc.setFillColor(color.r, color.g, color.b)
          doc.circle(18, cursorY - 1.7, 2.7, 'F')
          doc.setFont('helvetica', 'bold')
          doc.setFontSize(9)
          doc.setTextColor(17, 24, 39)
          doc.text(row.name, 32, cursorY)
          doc.setFont('helvetica', 'normal')
          doc.setTextColor(91, 73, 63)
          doc.text(description.slice(0, 2), 72, cursorY)
          doc.setFont('helvetica', 'bold')
          doc.text(String(row.vertices), 181, cursorY, { align: 'right' })

          cursorY += Math.max(8, description.slice(0, 2).length * 4.5)
          doc.setDrawColor(245, 239, 232)
          doc.line(14, cursorY - 3, legendPageWidth - 14, cursorY - 3)
        })
      }

      doc.save(`plano-territorios-${new Date().toISOString().slice(0, 10)}.pdf`)
      setMessage(`Plano PDF generado con ${territoriesWithIndex.length} territorios.`)
    } catch (pdfError) {
      setError(
        pdfError instanceof Error
          ? pdfError.message
          : 'No se pudo generar el plano PDF.',
      )
    } finally {
      setIsExportingPdf(false)
    }
  }

  const handleStartMarkingBlocks = () => {
    if (!canManageTerritories) {
      setError('Solo un usuario administrador puede marcar manzanas.')
      return
    }

    if (!selectedTerritory) {
      setError('Primero selecciona un territorio para agregar sus manzanas.')
      return
    }

    disableActiveDrawHandler()
    setIsDrawing(false)
    setIsMarkingBlocks(true)
    setError(null)
    setMessage(
      `Tocá dentro del territorio ${selectedTerritory.name} para agregar la manzana ${getNextBlockLabel(selectedTerritoryBlocks)}.`,
    )
  }

  const handleCancelMarkingBlocks = () => {
    setIsMarkingBlocks(false)
    setMessage(null)
    setError(null)
  }

  const handleDeleteBlock = async (block: TerritoryBlockRecord) => {
    if (!client || !canManageTerritories) {
      setError('Solo un usuario administrador puede retirar manzanas.')
      return
    }

    if (!window.confirm(`¿Retirar la manzana ${block.label}? Dejará de aparecer en el mapa actual; su historial se conserva.`)) return
    // Retirar siempre, incluso sin cobertura: los dibujos anteriores también
    // son historia. Nunca intentar DELETE como primer paso.
    const { error: retireError } = await client.rpc('retirar_manzana', {
      p_manzana_id: block.id,
    })
    if (retireError) {
      setError(retireError.message)
      return
    }

    setTerritoryBlocks((current) => current.filter((item) => item.id !== block.id))
    setMessage(`Manzana ${block.label} retirada del mapa actual. Su historial se conserva.`)
    setError(null)
  }

  const toggleFullscreen = async () => {
    const frame = mapFrameRef.current
    const map = mapRef.current
    if (!frame || !map) {
      return
    }

    if (!document.fullscreenEnabled) {
      setError('Tu navegador no permite pantalla completa para este mapa.')
      return
    }

    if (document.fullscreenElement === frame) {
      await document.exitFullscreen()
    } else {
      await frame.requestFullscreen()
    }

    window.setTimeout(() => {
      map.invalidateSize()
    }, 200)
  }

  const handleSaveTerritory = async () => {
    if (!client) {
      setError('Conecta Supabase para guardar territorios.')
      return
    }

    if (!canManageTerritories) {
      setError('Solo un usuario administrador puede guardar territorios.')
      return
    }

    if (!currentGeometry) {
      setError('Dibujá el territorio antes de guardarlo.')
      return
    }

    if (selectedVertexCount < 3) {
      setError('Con menos de 3 puntos no se forma un territorio.')
      return
    }

    if (!territoryName.trim()) {
      setError('Asigna el numero del territorio antes de guardarlo.')
      return
    }

    const payloadBaseGeometry = {
      ...currentGeometry,
      color: selectedColor,
    } as TerritoryPolygon

    const adjustedResult = getAutoAdjustedGeometry(
      payloadBaseGeometry,
      territories,
      editingTerritoryId,
    )

    if (!adjustedResult.geometry) {
      const overlappingNames = adjustedResult.overlappingTerritories
        .map((territory) => territory.name)
        .join(', ')

      setError(
        `El territorio se superpone por completo con: ${overlappingNames}. Mueve el poligono para dejar area disponible.`,
      )
      return
    }

    setIsSaving(true)
    setError(null)
    setMessage(null)

    const payloadGeometry = adjustedResult.geometry

    if (adjustedResult.adjusted) {
      setCurrentGeometry(payloadGeometry)
      setDraftVertices(getPolygonVertices(payloadGeometry))
      setOverlapPreviewGeometry(null)
    }

    const { data, error: saveError } = editingTerritoryId
      ? await client
          .from('territorios')
          .update({
            name: territoryName.trim(),
            description: territoryDescription.trim() || null,
            polygon_geojson: payloadGeometry,
          })
          .eq('id', editingTerritoryId)
          .select('id, name, description, polygon_geojson, created_at')
          .single()
      : await client
          .from('territorios')
          .insert({
            name: territoryName.trim(),
            description: territoryDescription.trim() || null,
            polygon_geojson: payloadGeometry,
          })
          .select('id, name, description, polygon_geojson, created_at')
          .single()

    if (saveError) {
      setError(saveError.message)
      setIsSaving(false)
      return
    }

    const savedRecord = data as TerritoryRecord

    setTerritories((current) => [
      savedRecord,
      ...current.filter((item) => item.id !== savedRecord.id),
    ])
    setSelectedTerritoryId(savedRecord.id)
    setEditingTerritoryId(null)
    setCurrentGeometry(null)
    setTerritoryName(savedRecord.name)
    setTerritoryDescription(savedRecord.description ?? '')
    setSelectedColor(savedRecord.polygon_geojson.color ?? TERRITORY_COLORS[0])
    setIsDrawing(false)
    setMessage(
      adjustedResult.adjusted
        ? 'Territorio ajustado automaticamente y guardado correctamente.'
        : editingTerritoryId
          ? 'Territorio actualizado correctamente.'
          : 'Territorio guardado correctamente.',
    )
    setIsSaving(false)

    window.setTimeout(() => {
      renderTerritoriesOnMap('selected')
    }, 0)
  }

  return (
    <div className={editingEnabled ? 'territory-console is-editing-map' : 'territory-console'}>
      <div className="territory-stage">
      <details
        key={estrecho ? 'lista-movil' : 'lista-escritorio'}
        className="panel territory-registry-panel"
        {...(!estrecho ? { open: true } : {})}
      >
        <summary className="territory-lista-resumen">
          {territoryCount} territorios
        </summary>
        <div className="territory-lista-cabeza">
          <strong>{territoryCount}</strong>
          <label className="territory-search-field">
            <span className="sr-only">Buscar territorios</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar"
            />
          </label>
          {canManageTerritories ? (
            <button
              type="button"
              className="ghost-button"
              onClick={handlePrepareNewTerritory}
            >
              <Icono nombre="dibujar" tamaño={18} />
              Nuevo
            </button>
          ) : null}
        </div>

        {isLoading ? (
          <div className="status-card">Cargando territorios...</div>
        ) : filteredTerritories.length === 0 ? (
          <div className="status-card">
            {isSupabaseConfigured
              ? 'No se encontraron territorios con ese filtro.'
              : 'Cuando conectes la base, acá aparece el registro de territorios.'}
          </div>
        ) : (
          <div className="territory-table-shell">
            {/* Se fue el encabezado "Territorio | Color": dos palabras fijas
                arriba de una lista donde cada fila es un número y un punto
                de color. Lo que sí faltaba -cuánto se recorrió- ahora está
                en la fila. */}
            <div className="territory-table-body">
              {filteredTerritories.map((territory) => {
                const pct = cobertura.get(territory.id)
                return (
                <button
                  key={territory.id}
                  type="button"
                  className={
                    selectedTerritoryId === territory.id
                      ? 'territory-fila active'
                      : 'territory-fila'
                  }
                  onClick={() => handleFocusTerritory(territory)}
                >
                  <span
                    className="territory-color-dot"
                    style={{ backgroundColor: territory.color }}
                    aria-hidden="true"
                  />
                  <strong>{territory.name}</strong>
                  {(() => {
                    const manzanas = manzanasPorTerritorio.get(territory.id) ?? 0
                    const resumen = [
                      manzanas > 0 ? `${manzanas} ${manzanas === 1 ? 'manzana' : 'manzanas'}` : null,
                      typeof pct === 'number' ? `${pct}% recorrido` : null,
                    ].filter(Boolean).join(' · ')
                    return resumen ? <small className="territory-pct">{resumen}</small> : null
                  })()}
                </button>
                )
              })}
            </div>
          </div>
        )}
      </details>

      <div className="map-workspace">
        <div className="territory-studio">
          <div className="map-panel territory-map-panel">
            {/* Una sola fila arriba del mapa. Antes habia tres capas de
                controles -el titulo, una barra de acciones y la barra de
                preparacion- y las tres estaban siempre, dibujando o no. */}
            <div
              className={modoEdicion ? 'map-toolbar territory-toolbar' : 'map-toolbar territory-toolbar solo-acciones'}
              aria-label="Mapa de territorios de San Juan"
            >
              {modoEdicion ? (
              <div className="territory-toolbar-copy">
                <h3>
                  {editingTerritoryId
                    ? `Editando ${territoryName.trim() || 'territorio'}`
                    : 'Nuevo territorio'}
                </h3>
                <div className="territory-phase-strip">
                  <span className={territoryName.trim() || editingTerritoryId ? 'active' : ''}>
                    1. Número
                  </span>
                  <span className={isDrawing || currentGeometry ? 'active' : ''}>2. Polígono</span>
                  <span className={currentGeometry ? 'active' : ''}>3. Guardar</span>
                </div>
              </div>
              ) : null}

              {/* Solo lectura: quien elige un territorio vino a verlo en el
                  mapa. Antes se abría una ficha encima (fecha de alta, «Forma:
                  contorno», el color en hexadecimal) que tapaba justo eso. Lo
                  que sirve para decidir cabe en este renglón. */}
              {!editingEnabled ? (
                <div className="mapa-elegido" role="status">
                  {selectedTerritory ? (
                    <>
                      <strong>{rotuloTerritorio(selectedTerritory.name)}</strong>
                      <span>
                        {[
                          (manzanasPorTerritorio.get(selectedTerritory.id) ?? 0) > 0
                            ? `${manzanasPorTerritorio.get(selectedTerritory.id)} ${manzanasPorTerritorio.get(selectedTerritory.id) === 1 ? 'manzana' : 'manzanas'}`
                            : null,
                          typeof cobertura.get(selectedTerritory.id) === 'number'
                            ? `${cobertura.get(selectedTerritory.id)}% recorrido`
                            : null,
                          selectedTerritory.description?.trim() || null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                      <Link
                        className="ghost-button"
                        to={`/mapas?vista=cobertura&territorio=${encodeURIComponent(selectedTerritory.id)}`}
                      >
                        <Icono nombre="cobertura" tamaño={18} />
                        Ver qué falta recorrer
                      </Link>
                    </>
                  ) : (
                    <span>Elegí un territorio de la lista o tocalo en el mapa.</span>
                  )}
                </div>
              ) : null}

              <div className="map-toolbar-acciones">
                {!modoEdicion && canManageTerritories ? (
                  <button type="button" className="secondary-button" onClick={handlePrepareNewTerritory}>
                    <Icono nombre="dibujar" tamaño={18} />
                    Dibujar
                  </button>
                ) : null}

                {/* Exportar, pantalla completa y forzar el refresco son
                    cosas que se hacen una vez cada tanto: vivian en un panel
                    propio ("Herramientas · Exportar y ver ayuda") que
                    ocupaba una columna entera al lado del mapa. */}
                {esAdmin ? (
                <details className="map-mas">
                  <summary aria-label="Más herramientas del mapa">
                    <Icono nombre="chevron-abajo" tamaño={18} />
                    <span>Más herramientas</span>
                  </summary>
                  <div className="map-mas-caja">
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => void handleExportTerritoriesJson()}
                      disabled={territoriesWithIndex.length === 0}
                    >
                      <Icono nombre="descargar" tamaño={18} />
                      Exportar GeoJSON
                    </button>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={handleExportTerritoriesCsv}
                      disabled={territoriesWithIndex.length === 0}
                    >
                      <Icono nombre="descargar" tamaño={18} />
                      Exportar CSV
                    </button>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => void handleExportTerritoriesPdf()}
                      disabled={territoriesWithIndex.length === 0 || isExportingPdf}
                    >
                      <Icono nombre="descargar" tamaño={18} />
                      {isExportingPdf ? 'Generando el plano…' : 'Plano PDF'}
                    </button>
                    <button type="button" className="ghost-button" onClick={() => void toggleFullscreen()}>
                      <Icono nombre="territorios" tamaño={18} />
                      Pantalla completa
                    </button>
                    <button type="button" className="ghost-button" onClick={refreshMapOverlay}>
                      <Icono nombre="reintentar" tamaño={18} />
                      Volver a dibujar los territorios
                    </button>
                  </div>
                </details>
                ) : null}
              </div>
            </div>

            {modoEdicion ? (
            <div className="territory-prep-bar">
              <label className="territory-inline-field territory-inline-field-number">
                <span>Numero del territorio</span>
                <input
                  value={territoryName}
                  onChange={(event) => setTerritoryName(event.target.value)}
                  placeholder="Ej. 25"
                  disabled={!canManageTerritories}
                />
              </label>

              <label className="territory-inline-field territory-inline-field-notes">
                <span>Referencia breve (opcional)</span>
                <input
                  value={territoryDescription}
                  onChange={(event) => setTerritoryDescription(event.target.value)}
                  placeholder="Ej. Barrio Centro o dejar vacio"
                  disabled={!canManageTerritories}
                />
              </label>

              <div className="toolbar-actions territory-toolbar-actions">
                <span className="territory-vertices-inline">
                  <strong>{selectedVertexCount}</strong> vértices
                </span>
                <button
                  type="button"
                  className={isDrawing ? 'secondary-button' : 'ghost-button'}
                  onClick={handleStartDrawing}
                  disabled={!canManageTerritories}
                >
                  <Icono nombre="dibujar" tamaño={18} />
                  {isDrawing ? 'Dibujando…' : 'Comenzar dibujo'}
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={handleUndoLastPoint}
                  disabled={!canManageTerritories || !isDrawing}
                >
                  <Icono nombre="deshacer" tamaño={18} />
                  Deshacer punto
                </button>
                {/* Guardar estaba abajo a la derecha, en el panel de la
                    tercera columna, a dos pantallas de scroll del dibujo. */}
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleSaveTerritory()}
                  disabled={!canManageTerritories || isSaving || !currentGeometry}
                >
                  <Icono nombre="guardar" tamaño={18} />
                  {isSaving
                    ? 'Guardando…'
                    : editingTerritoryId
                      ? 'Actualizar'
                      : 'Guardar territorio'}
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={resetEditor}
                  disabled={!canManageTerritories}
                >
                  <Icono nombre="cerrar" tamaño={18} />
                  Cancelar
                </button>
              </div>
            </div>
            ) : null}

            <div className="territory-map-stage">
              <div ref={mapFrameRef} className="territory-map-frame">
                {/* La paleta estaba siempre encima del mapa y se montaba con
                    los controles de Leaflet. El color se elige cuando se
                    dibuja; el resto del tiempo el mapa solo tiene zoom. */}
                {modoEdicion ? (
                <div className="territory-map-sidecar" aria-label="Colores de territorio">
                  {TERRITORY_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={
                        selectedColor === color
                          ? 'territory-color-swatch active'
                          : 'territory-color-swatch'
                      }
                      style={{ backgroundColor: color }}
                      onClick={() => setSelectedColor(color)}
                      disabled={!canManageTerritories}
                      title={`Usar color ${color}`}
                      aria-label={`Color del territorio ${color}`}
                    />
                  ))}
                </div>
                ) : null}

                {/* La clase y no un control que se agrega y se quita: el
                    lapiz y el tacho de leaflet-draw se montan con el mapa, y
                    desmontarlos por estado es tocar el ciclo de vida de
                    Leaflet para esconder dos iconos. */}
                <div
                  ref={mapContainerRef}
                  className={
                    modoEdicion
                      ? 'map-canvas territory-leaflet-canvas dibujando'
                      : 'map-canvas territory-leaflet-canvas'
                  }
                  aria-label="Mapa de San Juan"
                />
              </div>

              <div className="territory-map-footer">
                {editingEnabled && !modoEdicion ? (
                  <div className="editor-workspace-status" role="status" aria-live="polite">
                    <div className="territory-map-help editor-candidate-status">
                      {candidateError
                        ? `No se pudo cargar la base de manzanas: ${candidateError}`
                        : mapZoom < EDITOR_CANDIDATE_ZOOM
                          ? 'Acercate al barrio para ver la base de manzanas.'
                          : isLoadingCandidates
                            ? 'Cargando manzanas del encuadre…'
                            : `${editorCandidates.length} manzanas de referencia en este encuadre.`}
                    </div>
                    <div className={editorWorkspaceError ? 'form-feedback error' : 'territory-map-help'}>
                      {editorWorkspaceError
                        ? `El taller sigue bloqueado: ${editorWorkspaceError}`
                        : isLoadingEditorWorkspace
                          ? 'Abriendo el borrador compartido…'
                          : editorWorkspace
                            ? `${Object.values(editorDocument?.blocks ?? {}).filter((block) => block.territoryId).length} manzanas asignadas · revisión ${editorWorkspace.revision}${editorWorkspace.draft.migratedFromLegacy ? ' · formato anterior protegido' : ''}${editorHasLocalChanges ? ' · cambios locales sin guardar' : ''}.`
                            : 'El borrador compartido todavía no está disponible.'}
                    </div>
                    {editorHistory ? (
                      <div className="editor-selection-actions" aria-label="Herramientas del editor de manzanas"
                        inert={isSavingEditorDraft || isPublishingEditor}
                        aria-busy={isSavingEditorDraft || isPublishingEditor}>
                        <span>
                          {splitTargetBlockId
                            ? splitPoints.length === 0
                              ? 'Dividir: marcá el primer extremo del corte.'
                              : 'Dividir: marcá el segundo extremo del corte.'
                            : drawingBlockVertices
                              ? `Dibujando manzana: ${drawingBlockVertices.length} punto${drawingBlockVertices.length === 1 ? '' : 's'}.`
                            : vertexEditBlockId
                              ? 'Mové los vértices y tocá “Listo”.'
                              : selectedEditorBlockIds.length > 0
                            ? `${selectedEditorBlockIds.length} seleccionada${selectedEditorBlockIds.length === 1 ? '' : 's'}`
                            : 'Tocá una manzana para seleccionarla.'}
                        </span>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={() => {
                            setEditorHistory((current) => current ? undoEditorChange(current) : current)
                            setSelectedEditorBlockIds([])
                          }}
                          disabled={!editorHistory.past.length || Boolean(vertexEditBlockId) || Boolean(splitTargetBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="deshacer" tamaño={17} />
                          Deshacer
                        </button>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={() => {
                            setEditorHistory((current) => current ? redoEditorChange(current) : current)
                            setSelectedEditorBlockIds([])
                          }}
                          disabled={!editorHistory.future.length || Boolean(vertexEditBlockId) || Boolean(splitTargetBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="rehacer" tamaño={17} />
                          Rehacer
                        </button>
                        {drawingBlockVertices ? (
                          <>
                            <button
                              type="button"
                              className="primary-button compact-button"
                              onClick={finishDrawingEditorBlock}
                              disabled={drawingBlockVertices.length < 3}
                            >
                              <Icono nombre="cerrar" tamaño={17} />
                              Cerrar manzana
                            </button>
                            <button
                              type="button"
                              className="ghost-button compact-button"
                              onClick={() => {
                                setDrawingBlockVertices(null)
                                setMessage('Dibujo cancelado. No cambió el borrador.')
                              }}
                            >
                              <Icono nombre="cerrar" tamaño={17} />
                              Cancelar dibujo
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={beginDrawingEditorBlock}
                            disabled={!selectedTerritoryId || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId)}
                          >
                            <Icono nombre="dibujar" tamaño={17} />
                            Dibujar manzana
                          </button>
                        )}
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={beginSplitSelectedBlock}
                          disabled={selectedEditorBlockIds.length !== 1 || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="dividir" tamaño={17} />
                          Dividir
                        </button>
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={mergeSelectedEditorBlocks}
                          disabled={selectedEditorBlockIds.length !== 2 || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="fusionar" tamaño={17} />
                          Fusionar
                        </button>
                        {vertexEditBlockId ? (
                          <>
                            <button
                              type="button"
                              className="primary-button compact-button"
                              onClick={finishVertexEditing}
                            >
                              <Icono nombre="guardar" tamaño={17} />
                              Listo, guardar vértices
                            </button>
                            <button
                              type="button"
                              className="ghost-button compact-button"
                              onClick={() => {
                                setVertexEditBlockId(null)
                                setMessage('Edición de vértices cancelada. No cambió el borrador.')
                              }}
                            >
                              <Icono nombre="cerrar" tamaño={17} />
                              Cancelar vértices
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => setVertexEditBlockId(selectedEditorBlockIds[0] ?? null)}
                            disabled={selectedEditorBlockIds.length !== 1 || Boolean(splitTargetBlockId) || Boolean(drawingBlockVertices)}
                          >
                            <Icono nombre="vertices" tamaño={17} />
                            Editar vértices
                          </button>
                        )}
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => assignSelectedEditorBlocks(selectedTerritoryId)}
                          disabled={!selectedTerritoryId || !selectedEditorBlockIds.length || Boolean(vertexEditBlockId) || Boolean(splitTargetBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="mover" tamaño={17} />
                          Asignar a {selectedTerritory?.name ?? 'territorio'}
                        </button>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={() => assignSelectedEditorBlocks(null)}
                          disabled={!selectedEditorBlockIds.length || Boolean(vertexEditBlockId) || Boolean(splitTargetBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="territorios" tamaño={17} />
                          Dejar libre
                        </button>
                        <button
                          type="button"
                          className="ghost-button compact-button danger-action"
                          onClick={removeSelectedEditorBlocks}
                          disabled={!selectedEditorBlockIds.length || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="eliminar" tamaño={17} />
                          Retirar
                        </button>
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onClick={relabelSelectedTerritory}
                          disabled={!selectedTerritoryId || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="letras" tamaño={17} />
                          Reletrar territorio
                        </button>
                        {selectedTerritoryId && !splitTargetBlockId && !vertexEditBlockId && !drawingBlockVertices ? (
                          <details className="editor-side-tools">
                            <summary><Icono nombre="letras" tamaño={17} />Letras a mano</summary>
                            <div>
                              <span>Quitá la selección y tocá todas las manzanas de este territorio en el orden de recorrido. Después aplicá las letras.</span>
                              <button type="button" className="ghost-button compact-button" onClick={() => setSelectedEditorBlockIds([])}>Quitar selección</button>
                              <button type="button" className="secondary-button compact-button" onClick={applyManualLettering} disabled={!selectedEditorBlockIds.length}>Aplicar orden de selección</button>
                            </div>
                          </details>
                        ) : null}
                        {selectedEditorBlock && !splitTargetBlockId && !vertexEditBlockId && !drawingBlockVertices ? (
                          <details className="editor-side-tools">
                            <summary><Icono nombre="caras" tamaño={17} />Arreglar caras ({selectedEditorBlockSides.length})</summary>
                            <div>
                              {selectedEditorBlockSides.map((group, groupIndex) => (
                                <span key={`${selectedEditorBlock.id}-side-${groupIndex}`}>
                                  {selectedEditorBlockSides.length > 1 ? (
                                    <button
                                      type="button"
                                      className="ghost-button compact-button"
                                      onClick={() => joinSelectedBlockSides(groupIndex)}
                                    >
                                      <Icono nombre="fusionar" tamaño={17} />
                                      Unir {groupIndex + 1} + {(groupIndex + 1) % selectedEditorBlockSides.length + 1}
                                    </button>
                                  ) : null}
                                  {group.slice(1, -1).map((_, vertexIndex) => (
                                    <button
                                      key={`${groupIndex}-${vertexIndex}`}
                                      type="button"
                                      className="ghost-button compact-button"
                                      onClick={() => splitSelectedBlockSide(groupIndex, vertexIndex + 1)}
                                    >
                                      <Icono nombre="dividir" tamaño={17} />
                                      Partir cara {groupIndex + 1} en punto {vertexIndex + 2}
                                    </button>
                                  ))}
                                </span>
                              ))}
                              <button
                                type="button"
                                className="ghost-button compact-button"
                                onClick={() => updateSelectedBlockSides(null, 'Las caras volvieron al cálculo automático.')}
                                disabled={!selectedEditorBlock.manualSideGroups}
                              >
                                <Icono nombre="reintentar" tamaño={17} />
                                Volver a automático
                              </button>
                            </div>
                          </details>
                        ) : null}
                        {splitTargetBlockId ? (
                          <button
                            type="button"
                            className="ghost-button compact-button"
                            onClick={() => {
                              setSplitTargetBlockId(null)
                              setSplitPoints([])
                              setMessage('Corte cancelado. No cambió el borrador.')
                            }}
                          >
                            <Icono nombre="cerrar" tamaño={17} />
                            Cancelar corte
                          </button>
                        ) : null}
                        <span className="editor-persistence-spacer" aria-hidden="true" />
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => void saveCurrentEditorDraft()}
                          disabled={!editorHasLocalChanges || isSavingEditorDraft || isPublishingEditor || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="guardar" tamaño={17} />
                          {isSavingEditorDraft ? 'Guardando…' : 'Guardar borrador'}
                        </button>
                        <button
                          type="button"
                          className="primary-button compact-button"
                          onClick={() => void publishCurrentEditorChanges()}
                          disabled={!selectedTerritoryId || isSavingEditorDraft || isPublishingEditor || Boolean(splitTargetBlockId) || Boolean(vertexEditBlockId) || Boolean(drawingBlockVertices)}
                        >
                          <Icono nombre="compartir" tamaño={17} />
                          {isPublishingEditor ? 'Publicando…' : 'Revisar y publicar'}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {avisoDeFormas && !modoEdicion ? (
                <div className="territory-map-help" role="status" aria-live="polite">
                  <strong>{avisoDeFormas}</strong>
                </div>
                ) : null}
                {modoEdicion ? (
                <div className="territory-map-help">
                  <span>Tocá el primer punto otra vez para cerrar el polígono.</span>
                </div>
                ) : null}
                {error ? <div className="form-feedback error">{error}</div> : null}
                {message ? <div className="form-feedback success">{message}</div> : null}
              </div>
            </div>
          </div>
        </div>

        <Modal
          abierto={editingEnabled && Boolean(selectedTerritory) && fichaAbierta && !modoEdicion}
          alCerrar={() => setFichaAbierta(false)}
          titulo={selectedTerritory ? selectedTerritory.name : 'Territorio'}
          bajada="Color, manzanas y datos del territorio enfocado en el mapa."
        >
          {selectedTerritory ? (
              <>
                <p className="territory-selected-copy">
                  {selectedTerritory.description || 'Sin descripción registrada todavía.'}
                </p>
                <div className="territory-selected-meta">
                  <div>
                    <span>Creado</span>
                    <strong>{formatTerritoryDate(selectedTerritory.created_at)}</strong>
                  </div>
                  <div>
                    <span>Forma</span>
                    <strong>Contorno en el mapa</strong>
                  </div>
                  <div>
                    <span>Color</span>
                    <strong className="territory-selected-color">
                      <span
                        className="territory-color-dot"
                        style={{
                          backgroundColor:
                            selectedTerritory.polygon_geojson.color ?? TERRITORY_COLORS[0],
                        }}
                        aria-hidden="true"
                      />
                      {selectedTerritory.polygon_geojson.color ?? TERRITORY_COLORS[0]}
                    </strong>
                  </div>
                  <div>
                    <span>Manzanas</span>
                    <strong>{selectedTerritoryBlocks.length}</strong>
                  </div>
                </div>

                {canManageTerritories ? (
                  <div className="card-actions top-gap">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => handleEditMetadata(selectedTerritory)}
                    >
                      <Icono nombre="dibujar" tamaño={18} />
                      Editar datos
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() => void handleDeleteTerritory(selectedTerritory)}
                    >
                      <Icono nombre="eliminar" tamaño={18} />
                      Información sobre retiro
                    </button>
                  </div>
                ) : null}

                <div className="territory-block-panel">
                  <div className="territory-block-panel-head">
                    <div>
                      <p className="eyebrow">Manzanas</p>
                      <strong>
                        {selectedTerritoryBlocks.length > 0
                          ? 'Letras cargadas'
                          : 'Sin letras todavía'}
                      </strong>
                    </div>
                    {canManageTerritories ? (
                      <button
                        type="button"
                        className={isMarkingBlocks ? 'secondary-button' : 'ghost-button'}
                        onClick={
                          isMarkingBlocks
                            ? handleCancelMarkingBlocks
                            : handleStartMarkingBlocks
                        }
                        disabled={isSavingBlock}
                      >
                        <Icono nombre={isMarkingBlocks ? 'cerrar' : 'marcar'} tamaño={18} />
                        {isMarkingBlocks ? 'Detener' : 'Marcar manzanas'}
                      </button>
                    ) : null}
                  </div>

                  {selectedTerritoryBlocks.length > 0 ? (
                    <div className="territory-block-list">
                      {selectedTerritoryBlocks.map((block) => (
                        <div key={block.id} className="territory-block-row">
                          <span className="territory-block-chip">{block.label}</span>
                          {canManageTerritories ? (
                            <small>
                              {block.lat.toFixed(6)}, {block.lng.toFixed(6)}
                            </small>
                          ) : null}
                          {canManageTerritories ? (
                            <button
                              type="button"
                              className="ghost-button compact-button"
                              onClick={() => void handleDeleteBlock(block)}
                            >
                              <Icono nombre="eliminar" tamaño={17} />
                              Quitar
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="status-card">
                      Tocá «Marcar manzanas» y después adentro del
                      territorio para crear las letras a, b, c.
                    </div>
                  )}
                </div>
              </>
          ) : null}
        </Modal>
      </div>
      </div>
    </div>
  )
}
