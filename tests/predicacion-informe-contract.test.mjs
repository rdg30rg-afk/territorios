import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const root = new URL('..', import.meta.url)
const [page, coverage, result, integrated, permissions] = await Promise.all([
  readFile(new URL('src/pages/PredicacionPage.tsx', root), 'utf8'),
  readFile(new URL('src/components/SalidaCoverageForm.tsx', root), 'utf8'),
  readFile(new URL('src/components/SalidaResultadoForm.tsx', root), 'utf8'),
  readFile(new URL('src/components/InformePredicacion.tsx', root), 'utf8').catch(() => ''),
  readFile(new URL('src/lib/salidaPermissions.ts', root), 'utf8'),
])

const integratedFlow = `${integrated}\n${await readFile(new URL('src/components/InformePredicacionFlow.tsx', root), 'utf8').catch(() => '')}`

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}`)
  assert.notEqual(start, -1, `No se encontró ${name}`)
  const end = source.indexOf('\nfunction ', start + 10)
  return source.slice(start, end === -1 ? source.length : end)
}

const fila = functionSource(page, 'FilaSalida')
const lista = functionSource(page, 'ListaSalidas')
const acciones = functionSource(page, 'AccionesConduccion')
const rowWiring = page.slice(page.lastIndexOf('<FilaSalida'), page.indexOf('/>', page.lastIndexOf('<FilaSalida')) + 2)
const expansionMarker = ['abierta && salida.lugar', 'abierta && puedeAbrir', 'abierta &&'].find((marker) => fila.includes(marker))
assert.ok(expansionMarker, 'No se encontró la rama DOM de la salida expandida')
const expanded = fila.slice(fila.indexOf(expansionMarker))
const expandedSurface = `${expanded}\n${acciones}`
const reportFlow = [page, integratedFlow, coverage, result].join('\n')

const accionesCode = ts.transpileModule(
  `${acciones}\nexports.renderAcciones = AccionesConduccion`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText
const accionesExports = {}
vm.runInNewContext(accionesCode, {
  exports: accionesExports,
  require(name) {
    if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
    throw Error(`Dependencia inesperada: ${name}`)
  },
  Icono: () => null,
})

function domNodes(node) {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(domNodes)
  return [node, ...domNodes(node.props?.children)]
}

function domText(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node !== 'object') return String(node)
  if (Array.isArray(node)) return node.map(domText).join('')
  return domText(node.props?.children)
}

// Diciembre de 2026: la tarjeta tenía siete botones, tres de ellos variantes
// de informar. Queda uno; las variantes se eligen adentro del informe.
test('una salida expandida autorizada ofrece la conducción con un solo botón: Informar la salida', () => {
  assert.match(fila, /onInformar/)
  assert.match(expanded, /<AccionesConduccion/)
  assert.match(expandedSurface, /Conducción/)
  assert.match(expandedSurface, /Informar la salida/)
  assert.doesNotMatch(expandedSurface, /Informar predicación|Territorio completo|Informar solo el resultado|No se realizó/)
  assert.match(rowWiring, /puedeInformar|canReport/)
})

test('el DOM de la tarjeta tiene un único botón de informar, con mapa o sin mapa', () => {
  const render = (sinMapa) => {
    const calls = []
    const tree = accionesExports.renderAcciones({ onInformar: (action) => calls.push(action), sinMapa })
    const buttons = domNodes(tree).filter((node) => node.type === 'button')
    buttons.forEach((button) => button.props.onClick())
    return { textos: buttons.map(domText), calls }
  }
  assert.deepEqual(render(false), { textos: ['Informar la salida'], calls: ['recorrido'] })
  // Por teléfono o sin territorio no hay mapa: va directo al resultado.
  assert.deepEqual(render(true), { textos: ['Informar la salida'], calls: ['resultado'] })
})

test('las variantes de informar viven adentro del informe, en el paso del mapa', () => {
  assert.match(coverage, /Todo el territorio/)
  assert.match(coverage, /onNoRealizada && <button[\s\S]{0,200}No se realizó/)
  assert.match(coverage, /onSinMarcas\?\.\(\)/)
  assert.match(integratedFlow, /onSinMarcas=\{irAlResultado\}/)
  // El conductor lee «cuadras», no «lados».
  assert.doesNotMatch(integratedFlow, /[Tt]odos los lados|'lado' : 'lados'|\blados? (de|está|seleccionad)/)
  assert.match(integratedFlow, /'cuadra' : 'cuadras'/)
})

test('el PDF de la salida es solo para quien la conduce o es responsable', () => {
  const pdfs = [...page.matchAll(/^.*<BotonPdfSalida .*$/gm)].map((match) => match[0])
  assert.equal(pdfs.length, 2, 'Se esperaba el PDF en la tarjeta destacada y en la fila')
  for (const linea of pdfs) assert.match(linea, /puedeMarcarNoRealizada \? <BotonPdfSalida/)
})

test('No se realizó queda condicionado al conductor asignado o a un administrador', () => {
  assert.match(expandedSurface, /puedeNoRealizada|puedeMarcarNoRealizada|canNoRealizada|esConductorAsignado|esAdmin/)

  // La regla llega al informe desde la página y ahí decide si se ofrece.
  assert.match(page, /puedeNoRealizada=\{canMarkSalidaNotHeld\(profile, informe\.salida\.driverId/)
  assert.match(integratedFlow, /onNoRealizada=\{puedeNoRealizada \? pedirNoRealizada : undefined\}/)
  assert.match(expanded, /puedeMarcarNoRealizada/)
  assert.match(permissions, /role\s*===\s*['"]admin['"]/)
  assert.match(permissions, /profile\.driver_id[\s\S]{0,180}driverId/)
  assert.match(page, /canReportSalida\(/)
  assert.match(lista, /onInformar/)
})

test('la lista no conserva el panel global que hacía empezar por el resultado', () => {
  const listSurface = page.slice(page.indexOf('<div id="lista-salidas">'), page.indexOf('{/* ----------------------------------------------------- TERRITORIO'))
  assert.doesNotMatch(listSurface, /Cerrar una salida/)
  assert.doesNotMatch(listSurface, /<SalidaResultadoForm[^>]*canReport=\{true\}/)
  assert.doesNotMatch(listSurface, /<SalidaCoverageForm outing=\{s\}/)
})

test('el mapa de informe es una superficie completa y el resultado recibe fecha automática', () => {
  assert.match(reportFlow, /aria-modal=["']true["']|role=["']dialog["']/)
  assert.match(reportFlow, /hideOccurredAt/)
  assert.match(reportFlow, /occurredAt/)
  assert.match(result, /!hideOccurredAt[\s\S]{0,500}datetime-local/)
})

// Diciembre de 2026 (08-marcado-facil): antes se elegía arrastrando el dedo
// sobre el mapa, que además estaba fijo. Ahora arrastrar mueve el mapa (con +
// y −) y se elige con toques; tocar de nuevo lo saca. La manzana elegida
// entera se pinta y se nombra «entera».
test('el mapa conserva mapa + lista de manzanas y permite detectar una manzana entera', () => {
  assert.match(coverage, /recorrido-mapa/)
  assert.match(coverage, /Manzana /)
  assert.match(coverage, /selectedBlockLabels/)
  assert.match(coverage, /const entera = own\.length > 0 && own\.every/)
  // El toque pasa por el blindaje: un control sobre el mapa no marca (ronda «después», C).
  assert.match(coverage, /alTocarElMapa\(map, /)
  assert.match(coverage, /alternarEnBorrador\(/)
  assert.doesNotMatch(coverage, /dragging: false|touchZoom: false|scrollWheelZoom: false/)
  assert.match(coverage, /L\.control\.zoom\(/)
  // Guardar es todo o nada: una sola escritura en la cola.
  assert.match(coverage, /queue\.enqueueAll\(/)
})
