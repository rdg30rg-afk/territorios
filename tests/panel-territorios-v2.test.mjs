import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// El panel de quienes cargan o miran los territorios (versión 2). Estos tests
// leen el código como texto: fijan las decisiones de la pantalla, no el píxel.

const leer = (ruta) => readFile(new URL(`../${ruta}`, import.meta.url), 'utf8')

const PANTALLAS = [
  'src/pages/MapasPage.tsx',
  'src/pages/TerritorioPersonalPage.tsx',
  'src/pages/ImportacionPage.tsx',
  'src/components/CoverageHeatmapPanel.tsx',
  'src/components/CoverageCorrectionForm.tsx',
  'src/components/TerritorySuggestions.tsx',
  'src/components/ElegirTerritorio.tsx',
  'src/components/AppShell.tsx',
]

const fuentes = Object.fromEntries(
  await Promise.all(PANTALLAS.map(async (ruta) => [ruta, await leer(ruta)])),
)
const [mapa, cssCobertura, cssMapas, cssPersonal] = await Promise.all([
  leer('src/components/SanJuanMap.tsx'),
  leer('src/styles/coverage-heatmap.css'),
  leer('src/styles/mapas-pagina.css'),
  leer('src/styles/territorio-personal.css'),
])

/** Saca comentarios: las reglas hablan de lo que ve la persona, no de las notas del código. */
const sinComentarios = (fuente) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('ninguna pantalla del panel confirma con el cartel del navegador', () => {
  for (const [ruta, fuente] of Object.entries(fuentes)) {
    assert.doesNotMatch(sinComentarios(fuente), /\b(?:window\.)?(?:confirm|alert|prompt)\(/, ruta)
  }
})

test('nada dice «DEV», «clon» ni «base de prueba»: la base es la real', () => {
  const visibles = { ...fuentes, 'src/components/SanJuanMap.tsx': mapa }
  for (const [ruta, fuente] of Object.entries(visibles)) {
    const texto = sinComentarios(fuente)
    assert.doesNotMatch(texto, /s[óo]lo en DEV|\bclon\b|base de prueba|base de verdad/i, ruta)
  }
})

test('Cobertura: la leyenda va en la franja, no encima del mapa, y nombra los cuatro estados', () => {
  const panel = fuentes['src/components/CoverageHeatmapPanel.tsx']
  assert.doesNotMatch(cssCobertura, /\.coverage-map-wrap\s+\.coverage-legend/)
  const mapaWrap = panel.slice(panel.indexOf('className="coverage-map-wrap"'))
  assert.doesNotMatch(mapaWrap.slice(0, mapaWrap.indexOf('</div>')), /leyenda/)
  assert.match(panel, /\{validation\?<p role="alert">\{validation\}<\/p>:null\}\s*\{leyenda\}/)
  // Muestra (trazo) y palabra por estado, con las mismas palabras del detalle.
  assert.match(panel, /strokeDasharray=\{item\.dash\}/)
  assert.match(panel, /\{nombreEstado\[state\]\?\?item\.label\}/)
  for (const palabra of ['Recorrida', 'Para revisitar', 'No accesible', 'Sin marcar']) {
    assert.ok(panel.includes(`'${palabra}'`), `falta el estado «${palabra}»`)
  }
})

test('Mapas en solo lectura: elegir un territorio no abre una ficha encima del mapa', () => {
  assert.match(mapa, /abierto=\{editingEnabled && Boolean\(selectedTerritory\) && fichaAbierta && !modoEdicion\}/)
  assert.match(mapa, /\{!editingEnabled \? \(\s*<div className="mapa-elegido" role="status">/)
  assert.match(mapa, /to=\{`\/mapas\?vista=cobertura&territorio=\$\{encodeURIComponent\(selectedTerritory\.id\)\}`\}/)
  // El porcentaje de la lista dice de qué es.
  assert.match(mapa, /`\$\{pct\}% recorrido`/)
})

test('Mapas: la pestaña sigue a la URL y el mapa gana alto en notebook y tableta', () => {
  const page = fuentes['src/pages/MapasPage.tsx']
  assert.match(page, /useEffect\(\(\) => \{ setView\(vistaPedida\) \}, \[vistaPedida\]\)/)
  assert.match(
    cssMapas,
    /@media \(min-width: 721px\) and \(max-width: 1280px\) \{\s*\.mapas-pagina \.map-canvas,\s*\.territory-stage \.map-canvas \{\s*height: calc\(100dvh - 17\.5rem\);/,
  )
})

test('Territorio Personal: rechazar y devolver se confirman en la hoja propia', () => {
  const page = fuentes['src/pages/TerritorioPersonalPage.tsx']
  assert.match(page, /if \(\(action === 'rechazar' \|\| action === 'devolver'\) && !confirmado\) \{/)
  assert.match(page, /abierto=\{confirmando !== null\}/)
  assert.match(page, /void handleReservationAction\(reservation, action, true\)/)
  // El motivo obligatorio del rechazo se valida antes de abrir la hoja.
  assert.ok(
    page.indexOf("Escribí el motivo del rechazo") < page.indexOf('setConfirmando({ reservation, action })'),
  )
})

test('Territorio Personal: cada fila activa dice qué, quién, desde cuándo y cuánto avanzó', () => {
  const page = fuentes['src/pages/TerritorioPersonalPage.tsx']
  for (const celda of ['personal-fila-que', 'personal-fila-quien', 'personal-fila-avance', 'personal-fila-acciones']) {
    assert.ok(page.includes(`className="${celda}"`), `falta la celda ${celda}`)
    assert.ok(cssPersonal.includes(`.${celda}`), `falta el estilo de ${celda}`)
  }
  assert.match(page, /Desde el \{formatDate\(reservation\.reserved_at\)\}/)
  assert.match(page, /Última marca \$\{haceCuanto\(ultimaMarca\)\}/)
  // La barra de avance nunca va sola: el número está al lado.
  assert.match(page, /className="personal-barra" aria-hidden="true"/)
  assert.match(page, /\$\{avance\.recorridas\} de \$\{avance\.total\}/)
  assert.doesNotMatch(sinComentarios(page), /[Bb]eneficiario (confirmado|pendiente)|perfil activo|legacy\.|Actor:/)
})

test('«Para revisar» dice cuánto falta y abre el territorio en Cobertura', () => {
  const panel = fuentes['src/components/TerritorySuggestions.tsx']
  assert.match(panel, /to=\{`\/mapas\?vista=cobertura&territorio=\$\{encodeURIComponent\(row\.territory_id\)\}`\}/)
  assert.match(panel, /Faltan \$\{faltan\} cuadras/)
  assert.match(panel, /Última marca hace \$\{age\}/)
})
