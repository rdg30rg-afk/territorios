import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L, { type LatLngTuple } from 'leaflet'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { readAllRows } from '../lib/readAllRows'
import { canReportSalidaCoverage, prepareSalidaCoverage } from '../lib/salidaCoverage'
import { linePoints } from '../lib/heatmapGeometry'
import type { CoverageState } from '../lib/coverageSummary'
import { ponerFondo } from '../lib/fondoMapa'
import { ponerNombresDeCalles } from '../lib/capaNombresCalles'
import { useDondeEstoy } from '../lib/useDondeEstoy'
import { cuidarEncuadre, type CuidadorDeEncuadre } from '../lib/cuidarEncuadre'
import { alTocarElMapa } from '../lib/blindajeToques'
import type { useCoverageOutbox } from '../lib/useCoverageOutbox'
import { elegirManzana } from '../lib/elegirCuadra'
import { trazoCuadra } from '../lib/trazoCuadra'
import { ladoSobreElBorde } from '../lib/bordeCuadra'
import { ENCUADRE_CON_FRANJA } from '../lib/encuadreMapa'
import { ubicarLetras, type ManzanaEnPantalla } from '../lib/ubicarLetras'
import { elegirCuadraDelLado, opcionDeCuadraDudosa, preguntaToqueDudoso } from '../lib/toqueCuadra'
import { dibujarTrazo, estadoDelTrazo, estiloMarco, prepararTrazos, RELLENO_AL_MARCAR } from '../lib/estiloTrazo'
import { DURACION_DESHACER_MS, DURACION_DESHECHA_MS, TEXTO_DESHECHO, type Alcance, type MarcaReciente } from '../lib/deshacerMarca'
import {
  alternarEnBorrador,
  apilar,
  desapilar,
  esToqueRepetido,
  estadoDespuesDeMarcar,
  frasesDeRumbo,
  resumirBorrador,
  rumboUnico,
  signoDeEstado,
  textoDeBorrador,
  vibrarAlMarcar,
} from '../lib/marcadoFacil'
import { mostrarSenalDeMarca } from '../lib/senalDeMarca'
import { Icono } from './Icono'
import { AvisoDeshacer } from './AvisoDeshacer'
import { BarraDeMarcado, type PreguntaDeLaBarra } from './BarraDeMarcado'
import '../styles/informe-conductor.css'

type Side = {
  id: string
  manzana_id: string
  territory_id: string
  orden: number
  geometry_version: number
  vigente_hasta: null
  geometry_geojson: unknown
}
type Block = { id: string; label: string; geometry_geojson: unknown }
type CoverageRow = { lado_id: string; estado: CoverageState }
export type CoverageOuting = { id?: string; driverId?: string; terrId?: string }
type MarkMode = 'manzana' | 'lado'

type SalidaCoverageFormProps = {
  outing: CoverageOuting
  queue: ReturnType<typeof useCoverageOutbox>
  autoOpen?: boolean
  autoSelectAll?: boolean
  onSaved?: () => void
  /** Si viene, «Continuar» no guarda nada todavía: entrega una función que
   *  guarda todas las marcas y la cantidad marcada. Así el informe se guarda
   *  entero al final, junto con el resultado. */
  onDeferred?: (commit: () => Promise<void>, resumen: { lados: number; manzanas: number; texto: string; elegido: Map<string, CoverageState> }) => void
  /** Lo que ya estaba elegido, al volver del último paso («Cambiar lo marcado
   *  en el mapa»): se vuelve a mostrar en vez de empezar de cero. */
  borradorInicial?: ReadonlyMap<string, CoverageState>
  /** En el informe: «Continuar» sin nada marcado sigue al resultado (no se
   *  traba ni hace falta otro botón para «solo el resultado»). */
  onSinMarcas?: () => void
  /** En el informe: «No se realizó», si quien informa puede decirlo. */
  onNoRealizada?: () => void
  onDirtyChange?: (dirty: boolean) => void
}

// Color de lo elegido según su estado. Además del color, el trazo es el del
// publicador (estiloTrazo): puntos para «no accesible», rayas largas para
// «revisitar», y lo elegido va más grueso.
const COLOR_ELEGIDA: Record<CoverageState, string> = {
  recorrido: '#172018',
  revisitar: '#1d4f8f',
  no_accesible: '#8a2b2b',
  sin_dato: '#6a6e77',
}

/** Cuánto mide el círculo de la letra de una manzana: 28 px en el teléfono y
 *  34 en pantalla ancha (ver `.recorrido-mapa-etiqueta`), y crece con la
 *  letra «Grande» y «Muy grande». */
function diametroDeLaLetra(elemento: HTMLElement | null): number {
  try {
    const angosto = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 719px)').matches)
    const paso = elemento && typeof getComputedStyle === 'function'
      ? Number.parseFloat(getComputedStyle(elemento).getPropertyValue('--step')) || 1
      : 1
    return angosto ? Math.max(28, 16 * paso + 11) : Math.max(34, 16 * paso + 16)
  } catch {
    return 28
  }
}

function polygonPoints(geometry: unknown): LatLngTuple[] | null {
  if (!geometry || typeof geometry !== 'object') return null
  const value = geometry as { type?: string; coordinates?: unknown }
  const ring = value.type === 'Polygon' && Array.isArray(value.coordinates)
    ? value.coordinates[0]
    : value.type === 'MultiPolygon' && Array.isArray(value.coordinates)
      ? value.coordinates[0]?.[0]
      : null
  if (!Array.isArray(ring) || ring.length < 3) return null
  const points: LatLngTuple[] = []
  for (const coordinate of ring) {
    if (!Array.isArray(coordinate) || coordinate.length < 2 ||
      !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) return null
    points.push([coordinate[1], coordinate[0]])
  }
  return points
}

const centroDe = (puntos: readonly LatLngTuple[]): LatLngTuple => {
  const n = puntos.length || 1
  return [puntos.reduce((a, p) => a + p[0], 0) / n, puntos.reduce((a, p) => a + p[1], 0) / n]
}

/**
 * El mapa del conductor para informar lo recorrido en la salida.
 *
 * Se marca igual que en el mapa del publicador (diciembre de 2026): la misma
 * barra de marcado abajo, un toque por manzana o por cuadra, el mismo aviso
 * con «Deshacer», y el mapa se acerca, se aleja y se arrastra. La diferencia:
 * lo elegido no se guarda hasta confirmar la salida. Arreglos de la ronda
 * «antes» (C):
 * - El mapa ya no se recarga solo ni borra lo elegido cuando la cola confirma
 *   algo (antes dependía de `queue.remoteRevision`): solo se actualiza lo ya
 *   informado.
 * - Cambiar de estado o de «manzana / cuadra» no borra nada: cada cuadra
 *   elegida guarda su estado.
 * - Tocar de nuevo una cuadra o manzana elegida la saca (antes solo había
 *   «Descartar selección», que borraba todo).
 *
 * En el informe del conductor (`autoOpen`) hay tres salidas y nada más:
 * «Cerrar» (arriba, avisa si hay algo sin guardar), «Deshacer» y «Continuar»
 * (los dos en la barra, que queda pegada abajo). La lista por letra va
 * plegada. Se fueron «Actualizar mapa», «Cancelar» y «Descartar selección».
 */
export function SalidaCoverageForm({
  outing,
  queue,
  autoOpen = false,
  autoSelectAll = false,
  onSaved,
  onDeferred,
  borradorInicial,
  onSinMarcas,
  onNoRealizada,
  onDirtyChange,
}: SalidaCoverageFormProps) {
  const { profile, contexto } = useAuth()
  const [internalEditing, setInternalEditing] = useState(false)
  const editing = autoOpen || internalEditing
  const [sides, setSides] = useState<Side[]>([])
  const [blocks, setBlocks] = useState<Block[]>([])
  const [current, setCurrent] = useState<Record<string, CoverageState>>({})
  // Lo elegido: cada cuadra con su estado. Se guarda al confirmar.
  const [borrador, setBorrador] = useState<Map<string, CoverageState>>(() => new Map())
  const [state, setState] = useState<CoverageState>('recorrido')
  // Por manzana de entrada: es lo que dice la instrucción («tocá las manzanas»).
  const [mode, setMode] = useState<MarkMode>('manzana')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const [falloCarga, setFalloCarga] = useState(false)
  const [busy, setBusy] = useState(false)
  const [lastSent, setLastSent] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  // Para «Deshacer»: cómo estaba lo elegido antes de cada toque.
  const [pila, setPila] = useState<Array<Map<string, CoverageState>>>([])
  const [aviso, setAviso] = useState<MarcaReciente | null>(null)
  // «¿La D o la E?»: el toque cayó entre dos manzanas. Se contesta en la barra.
  const [duda, setDuda] = useState<{ etiquetas: string[]; opciones: Array<{ etiqueta: string; side: Side }> } | null>(null)
  const [mapa, setMapa] = useState<L.Map | null>(null)
  // Al cambiar el zoom se vuelve a pintar: las letras que se pisan se corren
  // según cuánto lugar hay en pantalla, y eso cambia con cada nivel.
  const [zoomPintado, setZoomPintado] = useState(0)
  const running = useRef(false)
  const queueRef = useRef(queue)
  queueRef.current = queue
  const borradorRef = useRef(borrador)
  borradorRef.current = borrador
  const pilaRef = useRef(pila)
  pilaRef.current = pila
  const numeroDeAviso = useRef(0)
  const ultimoToque = useRef<{ clave: string; en: number } | null>(null)
  const mapElement = useRef<HTMLDivElement>(null)
  /* La lista plegada y las referencias van debajo de la barra y no miden lo
     mismo en teléfono que en tableta, ni con la letra agrandada. Se le pasa
     su alto al estilo, que con eso deja la barra justo al pie de la pantalla. */
  const medirDebajoDeLaBarra = useCallback((nodo: HTMLDivElement | null) => {
    const editor = nodo?.closest<HTMLElement>('.recorrido-editor')
    if (!nodo || !editor || typeof ResizeObserver === 'undefined') return
    const medir = () => editor.style.setProperty('--debajo-de-la-barra', `${nodo.offsetHeight}px`)
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [])
  const capa = useRef<L.LayerGroup | null>(null)
  const actor = profile ? { ...profile, puede_informar_salidas: contexto?.puede_informar_salidas } : null
  const allowed = canReportSalidaCoverage(actor, outing)
  const pending = useMemo(
    () => queue.events.filter((item) => item.salida_id === outing.id),
    [outing.id, queue.events],
  )
  const waiting = useMemo(() => pending.filter((item) => item.status !== 'error'), [pending])
  const pendingState = useMemo(
    () => Object.fromEntries(waiting.map((item) => [item.lado_id, item.estado])) as Record<string, CoverageState>,
    [waiting],
  )

  const sidesByBlock = useMemo(() => {
    const grouped = new Map<string, Side[]>()
    for (const side of sides) grouped.set(side.manzana_id, [...(grouped.get(side.manzana_id) ?? []), side])
    return grouped
  }, [sides])
  const idsByBlock = useMemo(() => {
    const ids = new Map<string, string[]>()
    for (const [id, own] of sidesByBlock) ids.set(id, own.map((side) => side.id))
    return ids
  }, [sidesByBlock])
  // Dos líneas por cuadra, las mismas del mapa del publicador. Para ELEGIR
  // con el toque, la corrida unos metros hacia adentro de su manzana (sobre
  // el borde real la de enfrente queda encima). Para DIBUJAR, una sola línea
  // sobre el borde, medio grosor hacia adentro (bordeCuadra).
  const { drawnSides, bordes } = useMemo(() => {
    const rings = new Map(blocks.map((block) => [block.id, polygonPoints(block.geometry_geojson)]))
    const drawn = new Map<string, LatLngTuple[]>()
    const borders = new Map<string, (metros: number) => LatLngTuple[]>()
    for (const side of sides) {
      const points = linePoints(side.geometry_geojson)
      const ring = rings.get(side.manzana_id)
      if (!points) continue
      drawn.set(side.id, ring ? trazoCuadra(ring, points).linea : points)
      borders.set(side.id, ring ? (metros) => ladoSobreElBorde(ring, points, metros) : () => points)
    }
    return { drawnSides: drawn, bordes: borders }
  }, [blocks, sides])
  const selectedSides = useMemo(() => sides.filter((side) => borrador.has(side.id)), [borrador, sides])
  const selectedBlockLabels = useMemo(
    () => blocks.filter((block) => {
      const own = sidesByBlock.get(block.id) ?? []
      return own.length > 0 && own.every((side) => borrador.has(side.id))
    }).map((block) => String(block.label).toUpperCase()),
    [blocks, borrador, sidesByBlock],
  )
  const resumen = useMemo(() => resumirBorrador(borrador, blocks, idsByBlock), [borrador, blocks, idsByBlock])
  // «Dónde estoy» y el único «Volver al territorio» (el mapa ya se arrastra:
  // centra en vos, no encuadra).
  // Quien encuadra el mapa: al abrir, al «Volver al territorio» y cuando la
  // caja cambia de tamaño sin que nadie haya movido el mapa.
  const cuidado = useRef<CuidadorDeEncuadre | null>(null)
  const ubicacion = useDondeEstoy({ activo: editing, formas: blocks, alVolver: () => { cuidado.current?.encuadrar() } })
  const conectarUbicacion = ubicacion.conectar

  useEffect(() => {
    if (lastSent && queue.confirmed.some((item) => item.id === lastSent)) setConfirmed(true)
  }, [lastSent, queue.confirmed])

  useEffect(() => onDirtyChange?.(borrador.size > 0), [onDirtyChange, borrador.size])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  // El aviso con «Deshacer» dura lo mismo que el del publicador.
  useEffect(() => {
    if (!aviso) return
    const timer = setTimeout(() => setAviso(null), aviso.fase === 'reciente' ? DURACION_DESHACER_MS : DURACION_DESHECHA_MS)
    return () => clearTimeout(timer)
  }, [aviso])

  // El dibujo y lo informado se cargan al abrir y con «Reintentar» si falló.
  // NO cuando la cola confirma algo: eso recargaba el mapa y borraba lo
  // elegido a medias, ocho veces en diez minutos durante la prueba.
  useEffect(() => {
    if (!editing || !allowed || !supabase || !outing.terrId) return
    let live = true
    setLoading(true)
    setError(null)
    setFalloCarga(false)
    setSides([])
    setBlocks([])
    setCurrent({})
    setBorrador(new Map())
    setPila([])
    void Promise.all([
      readAllRows<Side>((from, to) => supabase!.from('manzana_lados')
        .select('id, manzana_id, territory_id, orden, geometry_version, vigente_hasta, geometry_geojson')
        .eq('territory_id', outing.terrId!).is('vigente_hasta', null).order('manzana_id').order('orden').order('id').range(from, to)),
      readAllRows<Block>((from, to) => supabase!.from('territorio_manzanas')
        .select('id, label, geometry_geojson').eq('territory_id', outing.terrId!).is('vigente_hasta', null).order('label').order('id').range(from, to)),
      readAllRows<CoverageRow>((from, to) => supabase!.from('cobertura_lado_actual')
        .select('lado_id, estado').eq('territory_id', outing.terrId!).order('lado_id').range(from, to)),
    ]).then(([loadedSides, loadedBlocks, coverage]) => {
      if (!live) return
      setSides(loadedSides)
      setBlocks(loadedBlocks)
      setCurrent(Object.fromEntries(coverage.map((item) => [item.lado_id, item.estado])))
    }).catch(() => {
      if (!live) return
      setError('No pudimos cargar el mapa y su avance.')
      setFalloCarga(true)
    }).finally(() => {
      if (live) setLoading(false)
    })
    return () => { live = false }
  }, [editing, allowed, outing.terrId, revision])

  // Cuando la cola confirma algo (propio o de otra pestaña), solo se pone al
  // día lo ya informado. Lo elegido y el mapa quedan como están.
  const remoteVista = useRef(queue.remoteRevision)
  useEffect(() => {
    if (remoteVista.current === queue.remoteRevision) return
    remoteVista.current = queue.remoteRevision
    if (!editing || !allowed || !supabase || !outing.terrId) return
    let live = true
    void readAllRows<CoverageRow>((from, to) => supabase!.from('cobertura_lado_actual')
      .select('lado_id, estado').eq('territory_id', outing.terrId!).order('lado_id').range(from, to))
      .then((coverage) => { if (live) setCurrent(Object.fromEntries(coverage.map((item) => [item.lado_id, item.estado]))) })
      .catch(() => { /* Sin señal se sigue con lo que había: no se borra nada. */ })
    return () => { live = false }
  }, [queue.remoteRevision, editing, allowed, outing.terrId])

  useEffect(() => {
    if (autoSelectAll && sides.length) setBorrador(new Map(sides.map((side) => [side.id, 'recorrido' as CoverageState])))
  }, [autoSelectAll, sides])

  // Al volver del último paso se repone lo que estaba elegido (una sola vez,
  // cuando el dibujo ya cargó, y solo las cuadras que siguen vigentes).
  const inicialRepuesto = useRef(false)
  useEffect(() => {
    if (inicialRepuesto.current || !borradorInicial?.size || !sides.length) return
    inicialRepuesto.current = true
    const vigentes = new Set(sides.map((side) => side.id))
    setBorrador(new Map([...borradorInicial].filter(([id]) => vigentes.has(id))))
  }, [borradorInicial, sides])

  // Elegir o sacar: un toque con el estado de la barra. Si ya estaba elegido
  // con ese mismo estado, lo saca.
  const elegir = useCallback((ids: string[], alcance: Alcance, senal?: { donde: LatLngTuple; letra: string }) => {
    const changeable = ids.filter((id) => pendingState[id] !== state)
    if (!changeable.length) return
    const antes = borradorRef.current
    const despues = alternarEnBorrador(antes, changeable, state)
    const sacada = changeable.every((id) => !despues.has(id))
    borradorRef.current = despues
    setBorrador(despues)
    const nuevaPila = apilar(pilaRef.current, new Map(antes))
    pilaRef.current = nuevaPila
    setPila(nuevaPila)
    setError(null)
    setAviso({ id: ++numeroDeAviso.current, texto: textoDeBorrador(state, alcance, sacada), cambios: [], fase: 'reciente' })
    vibrarAlMarcar(typeof navigator === 'undefined' ? null : navigator)
    if (senal && mapa) mostrarSenalDeMarca(mapa, senal.donde, `${sacada ? '○' : signoDeEstado(state)} ${senal.letra}`)
    if (!sacada) {
      const siguiente = estadoDespuesDeMarcar(state)
      if (siguiente !== state) setState(siguiente)
    }
  }, [pendingState, state, mapa])

  const deshacer = useCallback(() => {
    const { marca, resto } = desapilar(pilaRef.current)
    if (!marca) return
    borradorRef.current = marca
    setBorrador(marca)
    pilaRef.current = resto
    setPila(resto)
    setAviso({ id: ++numeroDeAviso.current, texto: TEXTO_DESHECHO, cambios: [], fase: 'deshecha' })
  }, [])

  // «Todo el territorio»: un toque elige todas las cuadras como recorridas.
  // Se ve en el mapa y se deshace con «Deshacer», como cualquier otra marca.
  const elegirTodo = useCallback(() => {
    const antes = borradorRef.current
    const despues = new Map(antes)
    for (const side of sides) if (pendingState[side.id] !== 'recorrido') despues.set(side.id, 'recorrido')
    if (despues.size === antes.size && [...despues].every(([id, estado]) => antes.get(id) === estado)) return
    borradorRef.current = despues
    setBorrador(despues)
    const nuevaPila = apilar(pilaRef.current, new Map(antes))
    pilaRef.current = nuevaPila
    setPila(nuevaPila)
    setError(null)
    setAviso({ id: ++numeroDeAviso.current, texto: 'Marcaste todo el territorio.', cambios: [], fase: 'reciente' })
  }, [pendingState, sides])

  const elegirManzanaEntera = useCallback((block: Block, conSenal: boolean) => {
    const own = sidesByBlock.get(block.id) ?? []
    const puntos = polygonPoints(block.geometry_geojson)
    const letra = String(block.label).toUpperCase()
    elegir(
      own.map((side) => side.id),
      { tipo: 'manzana', etiqueta: String(block.label) },
      conSenal && puntos ? { donde: centroDe(puntos), letra } : undefined,
    )
  }, [elegir, sidesByBlock])

  // Un toque en el mapa elige la manzana o la cuadra, igual que en el mapa del
  // publicador: la cuadra, del lado de la calle donde cayó el toque
  // (toqueCuadra), con la línea como se dibuja. Justo sobre el eje, entre dos
  // manzanas, no elige: avisa. Dos toques seguidos sobre lo mismo son un
  // doble toque: cuentan una vez.
  // Elegir una cuadra: por el toque o por el botón de la pregunta.
  const elegirUnaCuadra = useCallback((side: Side) => {
    const ahora = Date.now()
    if (esToqueRepetido(ultimoToque.current, `l:${side.id}`, ahora)) return
    ultimoToque.current = { clave: `l:${side.id}`, en: ahora }
    const block = blocks.find((item) => item.id === side.manzana_id)
    const anillo = block ? polygonPoints(block.geometry_geojson) : null
    const linea = linePoints(side.geometry_geojson) ?? []
    const vecinas = (sidesByBlock.get(side.manzana_id) ?? []).map((item) => linePoints(item.geometry_geojson) ?? [])
    const rumbo = anillo ? rumboUnico(centroDe(anillo), linea, vecinas) : null
    elegir(
      [side.id],
      { tipo: 'cuadra', numero: side.orden + 1, etiqueta: String(block?.label ?? ''), rumbo: rumbo ? frasesDeRumbo(rumbo) : null },
      linea.length ? { donde: linea[Math.floor(linea.length / 2)], letra: String(block?.label ?? '').toUpperCase() } : undefined,
    )
  }, [blocks, sidesByBlock, elegir])

  const tocar = useCallback((map: L.Map, punto: { x: number; y: number }) => {
    // Un toque nuevo contesta (o descarta) la pregunta anterior.
    setDuda(null)
    const proyectar = (p: LatLngTuple) => {
      const q = map.latLngToContainerPoint(L.latLng(p[0], p[1]))
      return { x: q.x, y: q.y }
    }
    if (mode === 'manzana') {
      const block = elegirManzana(punto, blocks.flatMap((item) => {
        const puntos = polygonPoints(item.geometry_geojson)
        return puntos ? [{ item, anillo: puntos.map(proyectar) }] : []
      }))
      if (!block) return
      const ahora = Date.now()
      if (esToqueRepetido(ultimoToque.current, `m:${block.id}`, ahora)) return
      ultimoToque.current = { clave: `m:${block.id}`, en: ahora }
      elegirManzanaEntera(block, true)
      return
    }
    const toque = elegirCuadraDelLado(punto, blocks.flatMap((item) => {
      const anillo = polygonPoints(item.geometry_geojson)
      if (!anillo) return []
      return [{
        item: String(item.label).toUpperCase(),
        anillo: anillo.map(proyectar),
        cuadras: (sidesByBlock.get(item.id) ?? []).flatMap((lado) => {
          const linea = drawnSides.get(lado.id)
          return linea ? [{ item: lado, linea: linea.map(proyectar) }] : []
        }),
      }]
    }))
    if (toque.tipo === 'dudoso') {
      // La pregunta va a la barra (siempre a la vista), no sobre el mapa.
      setDuda({
        etiquetas: toque.manzanas,
        opciones: toque.opciones.map((o) => ({ etiqueta: o.manzana, side: o.cuadra })),
      })
      return
    }
    if (toque.tipo !== 'cuadra') return
    elegirUnaCuadra(toque.cuadra)
  }, [mode, blocks, drawnSides, sidesByBlock, elegirManzanaEntera, elegirUnaCuadra])
  // Cambiar de modo descarta la pregunta.
  useEffect(() => { setDuda(null) }, [mode])
  const pregunta: PreguntaDeLaBarra | null = duda
    ? {
        texto: preguntaToqueDudoso(duda.etiquetas),
        opciones: duda.opciones.map((o) => ({
          texto: opcionDeCuadraDudosa(o.etiqueta),
          alElegir: () => {
            setDuda(null)
            elegirUnaCuadra(o.side)
          },
        })),
      }
    : null
  const tocarRef = useRef(tocar)
  tocarRef.current = tocar

  // El mapa se arma una vez por carga: se acerca con + y −, con los dedos, y
  // se arrastra. Antes era fijo, sin zoom y hasta 17: una manzana medía 30 px.
  useEffect(() => {
    if (!editing || loading || !blocks.length || !sides.length || !mapElement.current) return
    const allPoints = blocks.flatMap((block) => polygonPoints(block.geometry_geojson) ?? [])
    if (!allPoints.length) return
    const map = L.map(mapElement.current, {
      zoomControl: false,
      doubleClickZoom: false,
      zoomAnimation: false,
      maxZoom: 20,
      zoomSnap: 0.25,
    })
    map.attributionControl.setPrefix(false)
    ponerFondo(L, map)
    map.getPane('overlayPane')!.style.mixBlendMode = 'multiply'
    // Capas, de abajo arriba: manzanas (400) < cuadras (450) < nombres de
    // calle (520) < letras (600) < punto azul (640) y controles.
    prepararTrazos(map)
    ponerNombresDeCalles(L, map)
    // Los controles, en una sola franja abajo: «Dónde estoy» a la izquierda y
    // − + a la derecha. El crédito sube a la esquina de arriba.
    conectarUbicacion(map)
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar el mapa', zoomOutTitle: 'Alejar el mapa' }).addTo(map)
    map.attributionControl.setPosition('topright')
    capa.current = L.layerGroup().addTo(map)
    // El encuadre deja libre la franja y se rehace si la caja cambia de tamaño.
    const limites = L.latLngBounds(allPoints)
    map.fitBounds(limites, ENCUADRE_CON_FRANJA)
    cuidado.current = cuidarEncuadre(map, () => limites)
    cuidado.current.encuadrar()
    alTocarElMapa(map, (event: L.LeafletMouseEvent) => tocarRef.current(map, event.containerPoint))
    map.on('zoomend', () => setZoomPintado(map.getZoom()))
    setMapa(map)
    // Con letra «Muy grande» o en un teléfono bajo no entran el mapa y la
    // barra (visto a 375×667 con «Muy grande»: «Continuar» quedaba fuera de
    // la pantalla). Al abrir se desliza lo justo para que «Continuar» se
    // vea, sin sacar de la vista el borde de arriba del mapa: la persona no
    // tiene que adivinar que hay que deslizar.
    const subirSiQuedaTapado = () => {
      const caja = mapElement.current
      const hoja = caja?.closest?.('.informe-mapa-cuerpo')
      const continuar = hoja?.querySelector('.barraTerminar')
      if (!caja || !hoja || !continuar) return
      const marco = hoja.getBoundingClientRect()
      const falta = continuar.getBoundingClientRect().bottom + 8 - marco.bottom
      const margen = caja.getBoundingClientRect().top - marco.top
      if (falta > 0 && margen > 0) hoja.scrollTop += Math.min(falta, margen)
    }
    const cuadro = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(subirSiQuedaTapado) : null
    return () => {
      if (cuadro !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(cuadro)
      capa.current = null
      cuidado.current = null
      setMapa(null)
      map.remove()
    }
  }, [blocks, sides, editing, loading, conectarUbicacion])

  // Pintar: se rehace la capa, no el mapa (el zoom y el lugar se quedan).
  useEffect(() => {
    const layer = capa.current
    if (!mapa || !layer) return
    layer.clearLayers()
    // Las cuadras de una manzana elegida entera como «Recorrida»: el relleno
    // lima ya dice que está elegida y el marco fino dibuja el cuadrado. La
    // raya negra por lado, además, convertía «Todo el territorio» en una
    // reja gruesa (dos rayas por calle). Los otros estados sí llevan su raya:
    // es lo único que dice «revisitar» o «no se pudo».
    const deManzanaEntera = new Set<string>()
    // En un teléfono las manzanas finas dejaban los círculos de las letras
    // encimados (7 pares en el territorio 14 a 375 px). Las que se pisan se
    // corren a lo largo de su manzana; las demás quedan en el centro.
    const enPantalla: ManzanaEnPantalla[] = []
    for (const block of blocks) {
      const points = polygonPoints(block.geometry_geojson)
      if (points) enPantalla.push({ id: block.id, anillo: points.map(([lat, lng]) => mapa.latLngToContainerPoint(L.latLng(lat, lng))) })
    }
    const corrimientos = ubicarLetras(enPantalla, diametroDeLaLetra(mapElement.current))
    for (const block of blocks) {
      const points = polygonPoints(block.geometry_geojson)
      if (!points) continue
      const own = sidesByBlock.get(block.id) ?? []
      const entera = own.length > 0 && own.every((side) => borrador.has(side.id))
      if (entera) for (const side of own) deManzanaEntera.add(side.id)
      const queued = own.some((side) => pendingState[side.id])
      const complete = own.length > 0 && own.every((side) => current[side.id] === 'recorrido')
      // Lima solo si se eligió la manzana ENTERA. Una cuadra sola se ve como
      // una raya gruesa, no como la manzana pintada (antes no se distinguía).
      // El contorno es el marco fino: lo elegido se dibuja encima, por lado.
      L.polygon(points, {
        ...estiloMarco(mapa.getZoom()),
        fillColor: entera ? '#c8ef4f' : queued ? '#f4cb72' : complete ? '#8bc5a4' : '#f4f0e9',
        // Marcando cuadras el relleno baja, para que se vean las calles.
        fillOpacity: (entera ? 0.66 : queued ? 0.58 : complete ? 0.48 : 0.24) * (mode === 'lado' ? RELLENO_AL_MARCAR : 1),
        interactive: false,
      }).addTo(layer).bindTooltip(String(block.label).toUpperCase(), {
        permanent: true,
        direction: 'center',
        className: 'recorrido-mapa-etiqueta',
        offset: L.point(corrimientos.get(block.id)?.dx ?? 0, corrimientos.get(block.id)?.dy ?? 0),
      })
    }
    // Mismo trazo que el publicador: una sola línea por lado, sobre el borde,
    // con puntas redondas y tramas por estado. El lado sin marcar es el marco
    // de la manzana; lo elegido, con su color y más grueso.
    const zoom = mapa.getZoom(), lat = mapa.getCenter().lat
    for (const side of sides) {
      const borde = bordes.get(side.id)
      if (!borde) continue
      const elegido = borrador.get(side.id)
      const queued = pendingState[side.id]
      const informado = estadoDelTrazo(current[side.id])
      if (!elegido && !queued && informado === 'sin_marca') continue
      if (elegido === 'recorrido' && deManzanaEntera.has(side.id)) continue
      if (elegido) dibujarTrazo(L, layer, borde, { estado: estadoDelTrazo(elegido), color: COLOR_ELEGIDA[elegido], extra: deManzanaEntera.has(side.id) ? 0 : 2 }, zoom, lat)
      else if (queued) dibujarTrazo(L, layer, borde, { estado: estadoDelTrazo(queued), color: '#8a5b16', extra: 1 }, zoom, lat)
      else dibujarTrazo(L, layer, borde, { estado: informado }, zoom, lat)
    }
  }, [mapa, blocks, sides, sidesByBlock, bordes, borrador, pendingState, current, mode, zoomPintado])

  if (!allowed) return null

  const guardar = async () => {
    if (!selectedSides.length || running.current) return
    const elegidas = selectedSides.map((side) => ({ side, estado: borrador.get(side.id) ?? 'recorrido' }))
    if (onDeferred) {
      const chosenActor = actor
      onDeferred(async () => {
        await queueRef.current.enqueueAll(elegidas.map(({ side, estado }) => prepareSalidaCoverage(chosenActor, outing, side, estado)))
        void queueRef.current.sync()
      }, { lados: elegidas.length, manzanas: selectedBlockLabels.length, texto: resumen, elegido: new Map(borrador) })
      return
    }
    running.current = true
    setBusy(true)
    setError(null)
    try {
      // Todas o ninguna: si el teléfono no puede guardar, lo elegido queda.
      const saved = await queue.enqueueAll(elegidas.map(({ side, estado }) => prepareSalidaCoverage(actor, outing, side, estado)))
      setLastSent(saved[saved.length - 1]?.id ?? null)
      setConfirmed(false)
      setBorrador(new Map())
      setPila([])
      void queue.sync()
      onSaved?.()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos conservar todas las marcas.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  // «Continuar» vive en la barra, que queda pegada abajo: siempre a la vista.
  // Sin nada marcado no se traba: sigue al resultado, que lo dice con palabras.
  const continuar = () => {
    if (!selectedSides.length) { onSinMarcas?.(); return }
    void guardar()
  }

  return <section className={`module-detail-list recorrido-salida${autoOpen ? ' recorrido-pantalla' : ''}`}>
    {!autoOpen && <div className="cierre-paso-encabezado">
      <span className="cierre-paso-numero" aria-hidden="true">2</span>
      <div>
        <h3>¿Qué territorio recorrieron?</h3>
        <p>Tocá las manzanas o las cuadras recorridas. Abajo elegís qué marcás.</p>
      </div>
    </div>}
    {lastSent && <p role="status">{confirmed ? 'El servidor confirmó la última marca.' : 'Las marcas quedaron guardadas en este teléfono y esperan confirmación.'}</p>}
    {waiting.length > 0 && <p className="recorrido-aviso" role="status">{waiting.length} marca(s) esperando confirmación.
      <button type="button" className="boton secundario" disabled={queue.sending} onClick={() => void queue.retry()}><Icono nombre="reintentar" tamaño={18} />Reintentar</button></p>}
    {(error || queue.error) && <p className="nota" role="alert">{error || queue.error}</p>}
    {pending.filter((item) => item.lastError).map((item) => <p role="alert" key={item.id}>{item.lastError}</p>)}
    {!editing ? <button type="button" className="boton principal" disabled={busy} onClick={() => setInternalEditing(true)}>
      <Icono nombre="marcar" tamaño={18} />Marcar en el mapa
    </button> : <div className="recorrido-editor">
      {loading ? <div className="recorrido-mapa-cargando" role="status">Cargando el mapa…</div> : !sides.length || !blocks.length ?
        /* Sin dibujo no hay barra: las salidas se ofrecen acá, para que nadie
           quede encerrado. */
        <div className="recorrido-sin-mapa">
          {/* Si falló la carga ya lo dice el aviso de arriba: no es que no haya dibujo. */}
          {!falloCarga && <p>No hay un dibujo disponible para informar el recorrido.</p>}
          {falloCarga && <button type="button" className="boton secundario" onClick={() => setRevision((value) => value + 1)}>
            <Icono nombre="reintentar" tamaño={18} />Reintentar
          </button>}
          {autoOpen && onNoRealizada && <button type="button" className="boton secundario" onClick={onNoRealizada}>
            <Icono nombre="cerrar" tamaño={18} />No se realizó
          </button>}
          {autoOpen && onSinMarcas && <button type="button" className="boton principal" onClick={onSinMarcas}>
            <Icono nombre="siguiente" tamaño={18} />Informar solo el resultado
          </button>}
        </div> : <>
          <div className="cajaDeMapa">
            <div ref={mapElement} className="recorrido-mapa" aria-label="Mapa para marcar el recorrido de la salida" />
            {ubicacion.control}
          </div>
          {/* En el teléfono esta caja no existe (display: contents) y la barra
              queda última, pegada abajo. En pantalla grande es la columna de
              la derecha. */}
          <div className="recorrido-lado">
            {autoOpen && <div className="recorrido-atajos">
              <button type="button" className="boton secundario" onClick={elegirTodo}>
                <Icono nombre="completo" tamaño={18} />Todo el territorio
              </button>
              {onNoRealizada && <button type="button" className="boton secundario" onClick={onNoRealizada}>
                <Icono nombre="cerrar" tamaño={18} />No se realizó
              </button>}
            </div>}
            <BarraDeMarcado
              estado={state}
              alElegirEstado={(valor) => { setState(valor); setError(null) }}
              modo={mode}
              alElegirModo={setMode}
              puedeDeshacer={pila.length > 0}
              onDeshacer={deshacer}
              contador={resumen}
              // Sin nada elegido no hay qué guardar: la nota aparece con la primera marca.
              nota={borrador.size === 0 ? undefined : onDeferred ? 'Se guarda al final, con el resultado' : 'Se guarda cuando toques Guardar'}
              avisos={<AvisoDeshacer marca={aviso} onDeshacer={deshacer} />}
              pregunta={pregunta}
              onTerminar={autoOpen ? continuar : undefined}
              textoTerminar="Continuar"
            />
            {/* Lo que queda debajo de la barra. Se mide para que el mapa y la
                barra ocupen justo una pantalla, con la letra que sea. */}
            <div className="recorrido-debajo" ref={medirDebajoDeLaBarra}>
            <details className="recorrido-lista">
              <summary><Icono nombre="chevron-abajo" tamaño={20} />Ver la lista de manzanas</summary>
              <div>
                {blocks.map((block) => {
                  const own = sidesByBlock.get(block.id) ?? []
                  const chosen = own.length > 0 && own.every((side) => borrador.get(side.id) === state)
                  return <button type="button" key={block.id} aria-pressed={chosen}
                    disabled={!own.length || own.every((side) => pendingState[side.id] === state)}
                    onClick={() => elegirManzanaEntera(block, false)}>
                    <Icono nombre={chosen ? 'tilde' : 'territorios'} tamaño={18} />
                    Manzana {String(block.label).toUpperCase()}
                  </button>
                })}
              </div>
            </details>
            <div className="recorrido-leyenda" aria-label="Referencias del mapa">
              <span><i className="actual" />Ya informada</span>
              <span><i className="elegida" />Elegida ahora</span>
              <span><i className="enviando" />Esperando envío</span>
              <span><i className="pendiente" />Sin marcar</span>
            </div>
            </div>
          </div>
          {!autoOpen && <p className="recorrido-resumen" aria-live="polite">
            {selectedSides.length
              ? `${resumen} · ${selectedSides.length} ${selectedSides.length === 1 ? 'cuadra elegida' : 'cuadras elegidas'}`
              : mode === 'manzana' ? 'Tocá las manzanas en el mapa o elegilas por letra.' : 'Tocá las cuadras que recorrieron.'}
          </p>}
        </>}
      {/* Fuera del informe no hay «Continuar»: se guarda acá mismo. */}
      {!autoOpen && <div className="recorrido-acciones">
        <button type="button" className="boton principal" disabled={busy || !selectedSides.length} onClick={() => void guardar()}>
          <Icono nombre="guardar" tamaño={18} />{busy ? 'Guardando…' : `Guardar ${selectedSides.length || ''} ${selectedSides.length === 1 ? 'cuadra' : 'cuadras'}`}
        </button>
      </div>}
    </div>}
  </section>
}
