import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { canReportSalidaCoverage, prepareSalidaCoverage } from '../src/lib/salidaCoverage.ts'
import { linePoints } from '../src/lib/heatmapGeometry.ts'
import * as elegirCuadra from '../src/lib/elegirCuadra.ts'
import * as deshacerMarca from '../src/lib/deshacerMarca.ts'
import * as marcadoFacil from '../src/lib/marcadoFacil.ts'
import * as trazoCuadra from '../src/lib/trazoCuadra.ts'
import * as bordeCuadra from '../src/lib/bordeCuadra.ts'
import * as encuadreMapa from '../src/lib/encuadreMapa.ts'
import * as ubicarLetras from '../src/lib/ubicarLetras.ts'
import * as toqueCuadra from '../src/lib/toqueCuadra.ts'
import * as estiloTrazo from '../src/lib/estiloTrazo.ts'
import * as blindajeToques from '../src/lib/blindajeToques.ts'

// Ejecuta el componente TSX real transpilado con hooks y transporte
// controlados. Leaflet queda reducido a un mapa que proyecta lat/lng a
// píxeles con una cuenta fija, para tocar el mapa como lo hace el dedo: con el
// handler de «click» del mapa y la elección real (elegirCuadra para la
// manzana, toqueCuadra para la cuadra del lado correcto de la calle).
//
// Diciembre de 2026 (08-marcado-facil): se reescribió porque el formulario
// cambió de fondo. Antes se elegía arrastrando el dedo o tocando polígonos
// con handlers propios, el mapa era fijo y había «Elegir manzanas» /
// «Dibujar con el dedo». Ahora es la misma barra de marcado del publicador.
const source = await readFile(new URL('../src/components/SalidaCoverageForm.tsx', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText

const polygon = (west, south) => ({
  type: 'Polygon',
  coordinates: [[
    [west, south], [west + 0.01, south], [west + 0.01, south + 0.01],
    [west, south + 0.01], [west, south],
  ]],
})

const validSides = [
  {
    id: 'side-a-1', manzana_id: 'block-1', territory_id: 'territory', orden: 0,
    geometry_version: 1, vigente_hasta: null,
    geometry_geojson: { type: 'LineString', coordinates: [[-68.5, -31.5], [-68.49, -31.5]] },
  },
  {
    id: 'side-a-2', manzana_id: 'block-1', territory_id: 'territory', orden: 1,
    geometry_version: 1, vigente_hasta: null,
    geometry_geojson: { type: 'LineString', coordinates: [[-68.49, -31.5], [-68.49, -31.49]] },
  },
  {
    id: 'side-b-1', manzana_id: 'block-2', territory_id: 'territory', orden: 0,
    geometry_version: 2, vigente_hasta: null,
    geometry_geojson: { type: 'LineString', coordinates: [[-68.48, -31.5], [-68.47, -31.5]] },
  },
]
const validBlocks = [
  { id: 'block-1', label: 'A-01', geometry_geojson: polygon(-68.5, -31.5) },
  { id: 'block-2', label: 'B-02', geometry_geojson: polygon(-68.48, -31.5) },
]
const currentCoverage = [{ lado_id: 'side-a-1', estado: 'recorrido' }]
const outing = { id: 'outing', driverId: 'driver', terrId: 'territory' }
const driverProfile = { id: 'person', access_status: 'active', driver_id: 'driver' }

// Proyección fija: la manzana A ocupa x 0–100, y 0–100; la B, x 200–300.
// La cuadra a-1 es el borde de abajo de A (y = 100), la a-2 el de la derecha
// (x = 100) y la b-1 el de abajo de B.
const ESCALA = 10000
const proyectar = (lat, lng) => ({ x: (lng + 68.5) * ESCALA, y: (-31.49 - lat) * ESCALA })
const TOQUES = {
  A: { x: 50, y: 50 },
  B: { x: 250, y: 50 },
  'side-a-1': { x: 50, y: 100 },
  'side-a-2': { x: 100, y: 50 },
  'side-b-1': { x: 250, y: 100 },
}

function createLeafletMock() {
  const maps = []
  const layers = []
  const controls = []
  const avisos = []

  function recordLayer(kind, points, options = {}) {
    const record = { kind, points, options, tooltip: '', group: null }
    const layer = {
      addTo(target) { record.group = target; target.layers?.push(record); return layer },
      bindTooltip(content) { record.tooltip = String(content); return layer },
    }
    layers.push(record)
    return layer
  }

  const leaflet = {
    map(_element, options) {
      const mapRecord = { options, removed: false, handlers: {}, fitBounds: [], panes: { overlayPane: { style: {} } } }
      const map = {
        attributionControl: { setPrefix() {}, setPosition(position) { mapRecord.credito = position } },
        getCenter() { return { lat: -31.495, lng: -68.49 } },
        getPane(name) { return mapRecord.panes[name] },
        createPane(name) { return (mapRecord.panes[name] = { style: {} }) },
        getZoom() { return 17 },
        eachLayer() {},
        containerPointToLatLng(p) { return { lat: -31.49 - p.y / ESCALA, lng: p.x / ESCALA - 68.5 } },
        fitBounds(bounds, fitOptions) { mapRecord.fitBounds.push({ bounds, fitOptions }) },
        on(event, handler) { mapRecord.handlers[event] = handler; return map },
        off() { return map },
        latLngToContainerPoint(ll) { return proyectar(ll.lat, ll.lng) },
        invalidateSize() {},
        remove() { mapRecord.removed = true },
      }
      mapRecord.map = map
      maps.push(mapRecord)
      return map
    },
    control: {
      zoom(options) {
        const control = { options, map: null, addTo(map) { control.map = map; return control } }
        controls.push(control)
        return control
      },
    },
    layerGroup() {
      const group = {
        layers: [],
        addTo() { return group },
        clearLayers() { group.layers.length = 0 },
      }
      return group
    },
    polygon(points, options) { return recordLayer('polygon', points, options) },
    polyline(points, options) { return recordLayer('polyline', points, options) },
    latLng(lat, lng) { return { lat, lng } },
    point(x, y) { return { x, y } },
    tooltip() {
      const aviso = { texto: '', setLatLng() { return aviso }, setContent(c) { aviso.texto = String(c); return aviso }, addTo() { avisos.push(aviso); return aviso }, remove() {} }
      return aviso
    },
    latLngBounds(points) { return { points, pad() { return this } } },
  }

  return { leaflet, maps, layers, controls, avisos }
}

function harness({
  profile = driverProfile,
  contexto = null,
  sides = validSides,
  blocks = validBlocks,
  coverage = currentCoverage,
  enqueueImpl = null,
  queueError = null,
  props = {},
} = {}) {
  const slots = []
  const effects = []
  const effectRecords = new Map()
  const enqueued = []
  const enqueueCalls = []
  const loadTables = []
  const syncs = []
  const senales = []
  const clock = { now: 1_000_000 }
  let cursor = 0
  let tree = null

  const same = (a, b) => {
    if (a === b) return true
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((value, index) => Object.is(value, b[index]))
  }
  const memoize = (factory, deps) => {
    const index = cursor++
    const previous = slots[index]
    if (!previous || !same(previous.deps, deps)) slots[index] = { deps, value: factory() }
    return slots[index].value
  }
  const hooks = {
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
      return [slots[index], value => {
        slots[index] = typeof value === 'function' ? value(slots[index]) : value
      }]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { current: initial }
      return slots[index]
    },
    useMemo: memoize,
    useCallback(callback, deps) { return memoize(() => callback, deps) },
    useEffect(effect, deps) {
      const index = cursor++
      const previous = effectRecords.get(index)
      if (previous && same(previous.deps, deps)) return
      if (previous?.cleanup) previous.cleanup()
      const record = { deps, cleanup: null }
      effectRecords.set(index, record)
      effects.push(() => {
        const cleanup = effect()
        if (effectRecords.get(index) === record && typeof cleanup === 'function') record.cleanup = cleanup
      })
    },
  }

  const datasets = {
    manzana_lados: sides,
    territorio_manzanas: blocks,
    cobertura_lado_actual: coverage,
  }
  const client = {
    from(table) {
      loadTables.push(table)
      const data = datasets[table] ?? []
      const query = {
        select() { return query },
        eq() { return query },
        is() { return query },
        order() { return query },
        range() { return Promise.resolve({ data, error: null }) },
      }
      return query
    },
  }
  const queue = {
    events: [],
    confirmed: [],
    error: queueError,
    sending: false,
    remoteRevision: 0,
    async enqueue(payload) { return (await queue.enqueueAll([payload]))[0] },
    async enqueueAll(payloads) {
      enqueueCalls.push(payloads)
      if (enqueueImpl) return enqueueImpl(payloads)
      enqueued.push(...payloads)
      return payloads.map((_, index) => ({ id: `event-${enqueued.length - payloads.length + index + 1}` }))
    },
    async sync() { syncs.push(true) },
    async retry() {},
  }

  const mapMock = createLeafletMock()
  const jsx = (type, props) => {
    const nextProps = props ?? {}
    if (nextProps.ref && typeof nextProps.ref === 'object') nextProps.ref.current ??= { nodeName: 'DIV' }
    return { type, props: nextProps }
  }
  const BarraDeMarcado = () => null
  const AvisoDeshacer = () => null
  const exports = {}
  // Estable entre renders, como el de verdad: `conectar` está en las
  // dependencias del efecto que arma el mapa.
  const ubicacionQuieta = { conectar() {}, control: null }
  vm.runInNewContext(code, {
    exports,
    require(name) {
      if (name === 'react') return hooks
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
      if (name === 'leaflet') return mapMock.leaflet
      if (name.endsWith('useAuth')) return { useAuth: () => ({ profile, contexto }) }
      if (name.endsWith('supabase')) return { supabase: client }
      if (name.endsWith('readAllRows')) return {
        readAllRows: async request => {
          const result = await request(0, 999)
          if (result.error) throw result.error
          return result.data ?? []
        },
      }
      if (name.endsWith('salidaCoverage')) return { canReportSalidaCoverage, prepareSalidaCoverage }
      if (name.endsWith('heatmapGeometry')) return { linePoints }
      if (name.endsWith('elegirCuadra')) return elegirCuadra
      if (name.endsWith('deshacerMarca')) return deshacerMarca
      if (name.endsWith('marcadoFacil')) return marcadoFacil
      if (name.endsWith('senalDeMarca')) return { mostrarSenalDeMarca: (_mapa, donde, texto) => senales.push({ donde, texto }) }
      if (name.endsWith('trazoCuadra')) return trazoCuadra
      if (name.endsWith('bordeCuadra')) return bordeCuadra
      if (name.endsWith('encuadreMapa')) return encuadreMapa
      if (name.endsWith('ubicarLetras')) return ubicarLetras
      // El cuidador de verdad escucha el tamaño de la caja (ResizeObserver):
      // acá alcanza con que encuadre cuando se lo piden.
      if (name.endsWith('cuidarEncuadre')) return {
        cuidarEncuadre: (map, limites, opciones = {}) => ({
          encuadrar() { map.fitBounds(limites(), opciones.encuadre ?? encuadreMapa.ENCUADRE_CON_FRANJA); return true },
          medir() {}, enCasa: () => true, soltar() {},
        }),
      }
      if (name.endsWith('toqueCuadra')) return toqueCuadra
      if (name.endsWith('estiloTrazo')) return estiloTrazo
      if (name.endsWith('blindajeToques')) return blindajeToques
      if (name.endsWith('fondoMapa')) return { ponerFondo() {} }
      // Ubicación y nombres de calle tienen sus propias pruebas
      // (ubicacion.test.mjs, nombres-calles.test.mjs); acá se prueba el formulario.
      if (name.endsWith('capaNombresCalles')) return { ponerNombresDeCalles() { return () => {} } }
      if (name.endsWith('useDondeEstoy')) return { useDondeEstoy: () => ubicacionQuieta }
      if (name.endsWith('Icono')) return { Icono: () => null }
      if (name.endsWith('AvisoDeshacer')) return { AvisoDeshacer }
      if (name.endsWith('BarraDeMarcado')) return { BarraDeMarcado }
      // Las hojas de estilo no se ejecutan: las lee tests/informe-conductor.test.mjs.
      if (name.endsWith('.css')) return {}
      throw Error(`Dependencia inesperada: ${name}`)
    },
    Error,
    Promise,
    Map,
    Set,
    Date: { now: () => clock.now },
    // Los avisos duran 12 s: no hace falta esperarlos de verdad.
    setTimeout: () => 0,
    clearTimeout: () => {},
    window: { confirm: () => true },
  })

  function render() {
    cursor = 0
    tree = exports.SalidaCoverageForm({ outing, queue, ...props })
    return tree
  }
  function nodes(node = tree) {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(value => nodes(value ?? null))
    return [node, ...nodes(node.props?.children ?? null)]
  }
  function text(node) {
    if (node == null || typeof node === 'boolean') return ''
    if (typeof node !== 'object') return String(node)
    if (Array.isArray(node)) return node.map(text).join('')
    return text(node.props?.children)
  }
  async function settle() {
    for (let attempt = 0; attempt < 12; attempt++) {
      render()
      for (const effect of effects.splice(0)) effect()
      await new Promise(resolve => setImmediate(resolve))
    }
    render()
  }
  function button(label) {
    const node = nodes().find(value => value.type === 'button' && text(value) === label)
    assert.ok(node, `Botón ausente: ${label}`)
    return node
  }
  function saveButton() {
    const node = nodes().find(value => value.type === 'button' && /^(Guardar |Continuar)/.test(text(value)))
    assert.ok(node, 'Botón de guardado ausente')
    return node
  }
  function barra() {
    const node = nodes().find(value => value.type === BarraDeMarcado)
    assert.ok(node, 'Barra de marcado ausente')
    return node.props
  }
  function aviso() {
    return barra().avisos?.props?.marca ?? null
  }
  function resumen() {
    const node = nodes().find(value => value.props?.className === 'recorrido-resumen')
    return node ? text(node) : ''
  }
  // Un toque del dedo en el mapa. Cada toque es 1 s después del anterior,
  // salvo que se pida otra cosa (para probar el doble toque).
  async function tocar(donde, { msDespues = 1000 } = {}) {
    clock.now += msDespues
    const map = mapMock.maps.find(item => !item.removed)
    assert.ok(map?.handlers.click, 'El mapa no escucha los toques')
    map.handlers.click({ containerPoint: typeof donde === 'string' ? TOQUES[donde] : donde })
    await settle()
  }
  async function elegirEstado(estado) { barra().alElegirEstado(estado); await settle() }
  async function elegirModo(modo) { barra().alElegirModo(modo); await settle() }
  async function openAndLoad() {
    await settle()
    if (!props.autoOpen) {
      button('Marcar en el mapa').props.onClick()
      await settle()
    }
  }

  return {
    button, saveButton, barra, aviso, resumen, tocar, elegirEstado, elegirModo, openAndLoad,
    nodes, text: () => text(tree), textOf: text, settle, render,
    enqueued, enqueueCalls, loadTables, syncs, senales, queue, mapMock,
  }
}

const payload = (lado, manzana, version, estado = 'recorrido') => ({
  lado_id: lado, manzana_id: manzana, territory_id: 'territory',
  geometry_version: version, estado, origen: 'cierre_salida',
  salida_id: 'outing', informado_por: 'person',
})

test('modo inicial no carga las tres tablas ni encola marcas', async () => {
  const h = harness()
  await h.settle()
  assert.equal(h.loadTables.length, 0)
  assert.equal(h.enqueued.length, 0)
})

test('abre con Marcar en el mapa, carga las tres tablas y un toque elige la manzana', async () => {
  const h = harness()
  await h.openAndLoad()
  assert.deepEqual([...new Set(h.loadTables)].sort(), [
    'cobertura_lado_actual', 'manzana_lados', 'territorio_manzanas',
  ])
  // Arranca en «manzana» y «Recorrida»: es lo que dice la instrucción.
  assert.equal(h.barra().modo, 'manzana')
  assert.equal(h.barra().estado, 'recorrido')
  await h.tocar('B')
  assert.match(h.resumen(), /Manzana B-02 entera · 1 cuadra elegida/)
  assert.equal(h.aviso().texto, 'Elegiste la manzana B-02 como recorrida')
  assert.deepEqual(h.senales.map(s => s.texto), ['✓ B-02'])
  assert.equal(h.saveButton().props.disabled, false)
  assert.equal(h.enqueued.length, 0)
})

test('C: tocar de nuevo la misma manzana la saca, y un doble toque cuenta una sola vez', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.tocar('B')
  await h.tocar('B', { msDespues: 150 }) // doble toque: no la saca
  assert.match(h.resumen(), /Manzana B-02 entera/)
  await h.tocar('B') // otro toque, más tarde: ahora sí la saca
  assert.doesNotMatch(h.resumen(), /B-02/)
  assert.equal(h.aviso().texto, 'Sacaste la manzana B-02 de lo elegido')
  assert.equal(h.saveButton().props.disabled, true)
})

test('C: en «Cuadra» se elige y se saca una sola cuadra, y se nombra por su rumbo', async () => {
  const h = harness({ coverage: [] })
  await h.openAndLoad()
  await h.elegirModo('lado')
  await h.tocar('side-a-2')
  assert.match(h.resumen(), /1 cuadra de la A-01 · 1 cuadra elegida/)
  assert.equal(h.aviso().texto, 'Elegiste la cuadra de la derecha de la manzana A-01 como recorrida')
  await h.tocar('side-a-1')
  assert.match(h.resumen(), /Manzana A-01 entera · 2 cuadras elegidas/)
  await h.tocar('side-a-2')
  assert.match(h.resumen(), /1 cuadra de la A-01/)
  assert.match(h.aviso().texto, /^Sacaste la cuadra de la derecha/)
})

test('C: cambiar de estado o de modo no borra lo elegido; cada cuadra guarda su estado', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.tocar('A')
  await h.elegirEstado('revisitar')
  await h.elegirModo('lado')
  await h.tocar('side-b-1')
  assert.match(h.resumen(), /Manzanas A-01 y B-02 enteras · 3 cuadras elegidas/)
  await h.saveButton().props.onClick()
  await h.settle()
  assert.deepEqual(h.enqueued, [
    payload('side-a-1', 'block-1', 1),
    payload('side-a-2', 'block-1', 1),
    payload('side-b-1', 'block-2', 2, 'revisitar'),
  ])
})

test('Deshacer vuelve atrás de a un toque, de la última para atrás', async () => {
  const h = harness()
  await h.openAndLoad()
  assert.equal(h.barra().puedeDeshacer, false)
  await h.tocar('A')
  await h.tocar('B')
  h.barra().onDeshacer()
  await h.settle()
  assert.match(h.resumen(), /^Manzana A-01 entera/)
  assert.equal(h.aviso().fase, 'deshecha')
  h.barra().onDeshacer()
  await h.settle()
  assert.equal(h.saveButton().props.disabled, true)
  assert.equal(h.barra().puedeDeshacer, false)
})

test('«Quitar» sirve para una marca y la barra vuelve sola a «Recorrida»', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.elegirEstado('sin_dato')
  await h.tocar('A')
  assert.equal(h.aviso().texto, 'Vas a quitar la marca de la manzana A-01. Seguís marcando Recorrida.')
  assert.equal(h.barra().estado, 'recorrido')
})

test('«No se pudo» también sirve para una marca: la barra vuelve sola a «Recorrida» y el aviso lo dice', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.elegirEstado('no_accesible')
  await h.tocar('A')
  assert.equal(h.aviso().texto, 'Elegiste la manzana A-01 como «No se pudo». Seguís marcando Recorrida.')
  assert.equal(h.barra().estado, 'recorrido')
})

test('guardar escribe todo de una vez: un solo enqueueAll aunque se toque dos veces', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.tocar('A')
  await h.tocar('B')
  const save = h.saveButton()
  await Promise.all([save.props.onClick(), save.props.onClick()])
  await h.settle()
  assert.equal(h.enqueueCalls.length, 1)
  assert.deepEqual(h.enqueued, [
    payload('side-a-1', 'block-1', 1),
    payload('side-a-2', 'block-1', 1),
    payload('side-b-1', 'block-2', 2),
  ])
  assert.equal(h.syncs.length, 1)
  assert.match(h.resumen(), /Tocá las manzanas en el mapa o elegilas por letra/)
})

test('un error al guardar conserva lo elegido y muestra el error', async () => {
  const h = harness({ enqueueImpl: async () => { throw Error('almacenamiento local lleno') } })
  await h.openAndLoad()
  await h.tocar('B')
  await h.saveButton().props.onClick()
  await h.settle()
  assert.match(h.text(), /almacenamiento local lleno/)
  assert.match(h.resumen(), /Manzana B-02 entera/)
  assert.doesNotMatch(h.text(), /El servidor confirmó la última marca/)
  assert.equal(h.saveButton().props.disabled, false)
})

test('C: cuando la cola confirma algo, el mapa no se recarga ni se borra lo elegido', async () => {
  const h = harness()
  await h.openAndLoad()
  await h.tocar('A')
  const cargasAntes = h.loadTables.length
  h.queue.remoteRevision = 1
  await h.settle()
  // Solo se vuelve a pedir lo ya informado.
  assert.deepEqual(h.loadTables.slice(cargasAntes), ['cobertura_lado_actual'])
  assert.equal(h.mapMock.maps.length, 1)
  assert.equal(h.mapMock.maps[0].removed, false)
  assert.match(h.resumen(), /Manzana A-01 entera/)
})

test('C: el mapa se acerca, se aleja y se arrastra, y no hace zoom con el doble toque', async () => {
  const h = harness()
  await h.openAndLoad()
  const { options } = h.mapMock.maps[0]
  assert.notEqual(options.dragging, false)
  assert.notEqual(options.touchZoom, false)
  assert.equal(options.doubleClickZoom, false)
  assert.ok(options.maxZoom >= 19)
  assert.equal(h.mapMock.controls.length, 1)
  assert.equal(h.mapMock.controls[0].options.zoomInTitle, 'Acercar el mapa')
  // Limpieza de diciembre: − y + abajo a la derecha (en la franja, con «Dónde
  // estoy» a la izquierda), el crédito arriba, y el encuadre deja libre la
  // franja: ningún control tapa una manzana al abrir.
  assert.equal(h.mapMock.controls[0].options.position, 'bottomright')
  assert.equal(h.mapMock.maps[0].credito, 'topright')
  const encuadres = h.mapMock.maps[0].fitBounds
  assert.ok(encuadres.length >= 1)
  for (const { fitOptions } of encuadres) {
    assert.deepEqual(fitOptions.paddingBottomRight, [10, 78], '12 de margen + 56 de botones + 10 de aire')
    assert.equal(fitOptions.animate, false)
  }
})

test('la lista por letra elige y saca la manzana entera, sin depender del mapa', async () => {
  const h = harness()
  await h.openAndLoad()
  h.button('Manzana A-01').props.onClick()
  await h.settle()
  assert.equal(h.button('Manzana A-01').props['aria-pressed'], true)
  h.button('Manzana A-01').props.onClick()
  await h.settle()
  assert.equal(h.button('Manzana A-01').props['aria-pressed'], false)
  assert.equal(h.senales.length, 0)
})

test('con onDeferred, «Continuar» no guarda: entrega una función que guarda todo junto', async () => {
  let diferido = null
  const h = harness({ props: { autoOpen: true, onDeferred: (commit, resumen) => { diferido = { commit, resumen } } } })
  await h.openAndLoad()
  await h.tocar('A')
  // En el informe «Continuar» es el botón de la barra, que queda pegada abajo.
  assert.equal(h.barra().textoTerminar, 'Continuar')
  await h.barra().onTerminar()
  assert.equal(h.enqueued.length, 0)
  assert.equal(diferido.resumen.lados, 2)
  assert.equal(diferido.resumen.texto, 'Manzana A-01 entera')
  // Entrega también lo elegido, para poder reponerlo al volver al mapa.
  assert.deepEqual([...diferido.resumen.elegido], [['side-a-1', 'recorrido'], ['side-a-2', 'recorrido']])
  await diferido.commit()
  assert.equal(h.enqueueCalls.length, 1)
  assert.equal(h.enqueued.length, 2)
})

// Diciembre de 2026 (informe del conductor): antes había que deslizar unos
// 1.800 px hasta «Continuar» y había cinco formas de salir o deshacer.
test('informe: quedan Deshacer y Continuar en la barra; se fueron Descartar, Actualizar y Cancelar', async () => {
  const h = harness({ props: { autoOpen: true, onDeferred() {} } })
  await h.openAndLoad()
  await h.tocar('A')
  const botones = h.nodes().filter(value => value.type === 'button').map(value => h.textOf(value))
  for (const fuera of ['Descartar selección', 'Actualizar mapa', 'Cancelar']) {
    assert.ok(!botones.includes(fuera), `Sigue estando «${fuera}»`)
  }
  assert.ok(!botones.some(texto => /^(Guardar |Continuar)/.test(texto)), 'Hay otro botón de guardar fuera de la barra')
  assert.equal(typeof h.barra().onTerminar, 'function')
  assert.equal(typeof h.barra().onDeshacer, 'function')
  assert.equal(h.barra().puedeDeshacer, true)
})

test('informe: la lista por letra va plegada y cerrada, con «Ver la lista de manzanas»', async () => {
  const h = harness({ props: { autoOpen: true, onDeferred() {} } })
  await h.openAndLoad()
  const lista = h.nodes().find(value => value.type === 'details' && value.props.className === 'recorrido-lista')
  assert.ok(lista, 'La lista no está plegada en un <details>')
  assert.ok(!lista.props.open, 'La lista tiene que arrancar cerrada')
  const titulo = h.nodes().find(value => value.type === 'summary')
  assert.equal(h.textOf(titulo), 'Ver la lista de manzanas')
  // Sigue sirviendo: elige la manzana entera.
  h.button('Manzana A-01').props.onClick()
  await h.settle()
  assert.equal(h.button('Manzana A-01').props['aria-pressed'], true)
})

test('informe: «Continuar» sin nada marcado sigue al resultado y no guarda nada', async () => {
  let sinMarcas = 0
  let diferido = 0
  const h = harness({ props: { autoOpen: true, onDeferred() { diferido += 1 }, onSinMarcas() { sinMarcas += 1 } } })
  await h.openAndLoad()
  await h.barra().onTerminar()
  assert.equal(sinMarcas, 1)
  assert.equal(diferido, 0)
  assert.equal(h.enqueueCalls.length, 0)
})

test('informe: «Todo el territorio» elige todas las cuadras en un toque y se deshace', async () => {
  let diferido = null
  const h = harness({ props: { autoOpen: true, onDeferred: (commit, resumen) => { diferido = resumen } } })
  await h.openAndLoad()
  assert.equal(h.barra().puedeDeshacer, false)
  h.button('Todo el territorio').props.onClick()
  await h.settle()
  assert.equal(h.barra().puedeDeshacer, true)
  await h.barra().onTerminar()
  assert.equal(diferido.lados, 3)
  h.barra().onDeshacer()
  await h.settle()
  assert.equal(h.barra().puedeDeshacer, false)
  assert.equal(h.barra().contador, 'Todavía no elegiste nada.')
})

test('informe: al volver del último paso el mapa repone lo que estaba elegido', async () => {
  let diferido = null
  const borradorInicial = new Map([['side-a-1', 'recorrido'], ['side-b-1', 'revisitar'], ['ya-no-existe', 'recorrido']])
  const h = harness({ props: { autoOpen: true, borradorInicial, onDeferred: (commit, resumen) => { diferido = resumen } } })
  await h.openAndLoad()
  await h.barra().onTerminar()
  assert.deepEqual([...diferido.elegido], [['side-a-1', 'recorrido'], ['side-b-1', 'revisitar']])
  // Y se puede seguir marcando encima sin perderlo.
  await h.tocar('A')
  await h.barra().onTerminar()
  assert.equal(diferido.lados, 3)
})

test('informe: «No se realizó» solo aparece si quien informa puede decirlo', async () => {
  const sin = harness({ props: { autoOpen: true, onDeferred() {} } })
  await sin.openAndLoad()
  assert.ok(!sin.nodes().some(value => value.type === 'button' && sin.textOf(value) === 'No se realizó'))
  let avisos = 0
  const con = harness({ props: { autoOpen: true, onDeferred() {}, onNoRealizada() { avisos += 1 } } })
  await con.openAndLoad()
  con.button('No se realizó').props.onClick()
  assert.equal(avisos, 1)
})

test('otro conductor activo puede informar, pero un publicador o una cuenta inactiva no ve el formulario', async () => {
  const otherDriver = harness({ profile: { ...driverProfile, driver_id: 'other-driver' } })
  await otherDriver.settle()
  assert.notEqual(otherDriver.render(), null)

  const publisher = harness({
    profile: { ...driverProfile, driver_id: null },
    contexto: { puede_informar_salidas: false },
  })
  await publisher.settle()
  assert.equal(publisher.render(), null)
  assert.equal(publisher.nodes().length, 0)

  const inactive = harness({ profile: { ...driverProfile, access_status: 'revoked' } })
  await inactive.settle()
  assert.equal(inactive.render(), null)
})

// Dos manzanas que comparten el borde sobre el eje de una calle (como en la
// base: cada manzana llega hasta el medio de la calle). Con esta proyección el
// eje (lng -68.49) cae en x = 100 y el medio de la cuadra en y = 50.
const enfrentadas = {
  blocks: [
    { id: 'block-1', label: 'd', geometry_geojson: polygon(-68.5, -31.5) },
    { id: 'block-2', label: 'e', geometry_geojson: polygon(-68.49, -31.5) },
  ],
  sides: [
    {
      id: 'd-este', manzana_id: 'block-1', territory_id: 'territory', orden: 1,
      geometry_version: 1, vigente_hasta: null,
      geometry_geojson: { type: 'LineString', coordinates: [[-68.49, -31.5], [-68.49, -31.49]] },
    },
    {
      id: 'e-oeste', manzana_id: 'block-2', territory_id: 'territory', orden: 3,
      geometry_version: 1, vigente_hasta: null,
      geometry_geojson: { type: 'LineString', coordinates: [[-68.49, -31.49], [-68.49, -31.5]] },
    },
  ],
  coverage: [],
}

test('las dos cuadras de una calle no se pisan: una sola línea por lado, sobre el borde y de su lado, con el trazo del publicador', async () => {
  const h = harness({ ...enfrentadas, coverage: [{ lado_id: 'd-este', estado: 'no_accesible' }, { lado_id: 'e-oeste', estado: 'recorrido' }] })
  await h.openAndLoad()
  await h.elegirModo('lado')
  const capa = h.mapMock.layers.filter((l) => l.group?.layers?.includes(l))
  const lineas = capa.filter((l) => l.kind === 'polyline' && l.options.trazo?.parte === 'linea')
  assert.equal(lineas.length, 2)
  const [d, e] = lineas.map((l) => l.points)
  // El eje está en lng -68.49: la d queda al oeste y la e al este.
  for (const [, lng] of d) assert.ok(lng < -68.49, `la d se sale de su manzana: ${lng}`)
  for (const [, lng] of e) assert.ok(lng > -68.49, `la e se sale de su manzana: ${lng}`)
  // Antes las separaban 14 m (dos corridas de 7: una vía de tren). Ahora cada
  // una va medio grosor adentro de su manzana: a zoom 17 son 3,5 px de trazo,
  // unos 3,6 m entre los dos centros. Pegadas sobre el eje, sin pisarse.
  const metros = (e[0][1] - d[0][1]) * 111320 * Math.cos((31.5 * Math.PI) / 180)
  assert.ok(metros > 3 && metros < 4.5, `separación entre las dos: ${metros} m`)
  // Sin halo. Los puntos de «No accesible» llevan debajo un fondo blanco del
  // mismo ancho y sobre la misma línea; la recorrida, lisa, nada.
  assert.equal(capa.filter((l) => l.options.trazo?.parte === 'halo').length, 0)
  const fondos = capa.filter((l) => l.kind === 'polyline' && l.options.trazo?.parte === 'fondo')
  assert.equal(fondos.length, 1)
  assert.deepEqual(fondos[0].points, d)
  assert.equal(fondos[0].options.color, '#ffffff')
  assert.equal(fondos[0].options.weight, lineas[0].options.weight)
  assert.equal(lineas[0].options.lineCap, 'round')
  assert.match(lineas[0].options.dashArray, /^0\.1 /)
  assert.equal(lineas[1].options.dashArray, undefined)
  assert.equal(lineas[0].options.pane, 'cuadras')
  assert.equal(h.mapMock.maps[0].panes.cuadras.style.zIndex, '450')
  // El lado sin marcar no se dibuja aparte: es el marco de la manzana, el
  // contorno fino del polígono. Nunca dos líneas para el mismo lado.
  const manzanas = capa.filter((l) => l.kind === 'polygon')
  assert.equal(manzanas.length, 2)
  for (const m of manzanas) {
    assert.equal(m.options.trazo.parte, 'marco')
    assert.ok(m.options.weight <= 2.5)
  }
})

test('en «Cuadra», las cuadras sin marcar no suman líneas: solo el marco de cada manzana', async () => {
  const h = harness(enfrentadas)
  await h.openAndLoad()
  await h.elegirModo('lado')
  const capa = h.mapMock.layers.filter((l) => l.group?.layers?.includes(l))
  assert.equal(capa.filter((l) => l.kind === 'polyline').length, 0)
  assert.equal(capa.filter((l) => l.kind === 'polygon').length, 2)
})

// Ronda «después» (A, D): la pregunta ya no es un cartel sobre el mapa (salía
// fuera de la pantalla o tapada): va en la barra, con un botón por manzana.
test('el toque decide por el lado de la calle; justo sobre el eje pregunta en la barra con dos botones', async () => {
  const h = harness(enfrentadas)
  await h.openAndLoad()
  await h.elegirModo('lado')
  // Justo sobre el eje: no elige nada y pregunta cuál.
  await h.tocar({ x: 100, y: 50 })
  assert.equal(h.saveButton().props.disabled, true)
  assert.equal(h.mapMock.avisos.length, 0, 'ya no hay cartel sobre el mapa')
  const pregunta = h.barra().pregunta
  // C8: marcando cuadras se pregunta por la cuadra, no por la manzana.
  assert.equal(pregunta.texto, '¿Cuál cuadra tocaste?')
  assert.deepEqual(pregunta.opciones.map((o) => o.texto).sort(), ['La de la manzana D', 'La de la manzana E'])
  // El botón «La de la manzana D» marca la cuadra de la d que estaba bajo el dedo.
  pregunta.opciones.find((o) => o.texto === 'La de la manzana D').alElegir()
  await h.settle()
  assert.equal(h.barra().pregunta, null)
  assert.match(h.resumen(), /Manzana D entera · 1 cuadra elegida/)
  // Se deshace para probar el otro lado.
  h.barra().onDeshacer()
  await h.settle()
  // Corrido 6 px hacia la e: es la e, aunque la línea de la d esté igual de cerca.
  await h.tocar({ x: 106, y: 50 })
  // La e tiene una sola cuadra: elegirla es elegir la manzana entera.
  assert.match(h.resumen(), /Manzana E entera · 1 cuadra elegida/)
  await h.saveButton().props.onClick()
  await h.settle()
  assert.deepEqual(h.enqueued.map((x) => x.lado_id), ['e-oeste'])
})
