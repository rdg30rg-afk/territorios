import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const leer = (ruta) => readFileSync(join(repoRoot, ruta), 'utf8')
/** Sin comentarios: la explicación en prosa puede nombrar lo que el código no usa. */
const codigo = (fuente) => fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const css = leer('src/styles/donde-estoy.css')
const gancho = leer('src/lib/useDondeEstoy.tsx')
const panel = leer('src/components/DondeEstoyPanel.tsx')
const logica = leer('src/lib/ubicacion.ts')
const capa = leer('src/lib/capaNombresCalles.ts')
const pagina = leer('src/pages/PredicacionPage.tsx')
const conductor = leer('src/components/SalidaCoverageForm.tsx')

/** Los px que puede dar un valor: `max(16px, var(--t-label, 16px))` da al menos 16. */
function minimoPx(valor, paso) {
  const max = valor.match(/^max\((\d+(?:\.\d+)?)px/)
  if (max) return Number(max[1])
  const t = valor.match(/calc\((\d+(?:\.\d+)?)px \* var\(--step\)\)/)
  if (t) return Number(t[1]) * paso
  const px = valor.match(/^(\d+(?:\.\d+)?)px/)
  if (px) return Number(px[1])
  return null
}

test('letra ≥ 16 px en todo «Dónde estoy», con los tres tamaños de letra', () => {
  const tamanios = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim())
  assert.ok(tamanios.length >= 5)
  for (const paso of [1, 1.15, 1.3]) {
    for (const valor of tamanios) {
      const px = minimoPx(valor, paso)
      assert.ok(px !== null && px >= 16, `font-size ${valor}`)
    }
  }
})

test('todo lo que se toca mide 56 px o más', () => {
  for (const clase of ['dondeEstoyBoton', 'dondeEstoyVolver']) {
    const bloque = css.slice(css.indexOf(`.dondeEstoy .${clase} {`))
    const regla = bloque.slice(0, bloque.indexOf('}'))
    const alto = regla.match(/min-height:\s*([^;]+);/)
    assert.ok(alto, clase)
    assert.ok(minimoPx(alto[1].trim(), 1) >= 56, `${clase}: ${alto[1]}`)
  }
  assert.doesNotMatch(css, /(?:^|[^-])height:\s*(?:[0-4]?\d|5[0-5])px/m)
})

test('el botón tiene palabra además del ícono y el estado se anuncia', () => {
  assert.match(panel, /<span>\{vista\.boton\}<\/span>/)
  assert.match(panel, /role="status"/)
  assert.match(panel, /aria-live="polite"/)
  assert.match(panel, /Volver al territorio/)
  assert.doesNotMatch(panel, /<select/)
})

test('el punto azul va en su propio panel, sin tomar toques, fuera de capa.clearLayers()', () => {
  assert.match(gancho, /pane: PANEL/)
  assert.equal((gancho.match(/interactive: false/g) ?? []).length, 2)
  assert.match(gancho, /pointerEvents = 'none'/)
  assert.doesNotMatch(codigo(gancho), /clearLayers/)
  // Tocar el control no marca la manzana de abajo ni empieza el dibujo del conductor.
  assert.match(gancho, /disableClickPropagation/)
  assert.match(gancho, /'pointerdown'/)
})

test('watchPosition vive en un solo lugar y siempre tiene su clearWatch', () => {
  const archivos = []
  const recorrer = (dir) => {
    for (const nombre of readdirSync(join(repoRoot, dir))) {
      const ruta = join(dir, nombre)
      if (statSync(join(repoRoot, ruta)).isDirectory()) recorrer(ruta)
      else if (/\.(ts|tsx)$/.test(nombre)) archivos.push(ruta)
    }
  }
  recorrer('src')
  const conWatch = archivos.filter((r) => /\.watchPosition\(/.test(leer(r)))
  assert.deepEqual(conWatch, ['src/lib/ubicacion.ts'])
  assert.match(logica, /geo\.clearWatch\(/)
  assert.doesNotMatch(logica, /getCurrentPosition/)
})

test('las coordenadas no salen del teléfono: ni consola, ni reportes, ni base', () => {
  for (const [nombre, fuente] of [['ubicacion', logica], ['useDondeEstoy', gancho], ['panel', panel], ['capa', capa]]) {
    assert.doesNotMatch(codigo(fuente), /console\.(log|info|warn|error|debug)/, nombre)
    assert.doesNotMatch(codigo(fuente), /reportarError|supabase|fetch\(/, nombre)
  }
  // La lógica se prueba en Node: sin Vite ni navegador.
  assert.doesNotMatch(codigo(logica), /import\.meta|from 'leaflet'|from 'react'/)
  assert.doesNotMatch(codigo(leer('src/lib/nombresCalles.ts')), /import\.meta|from '\.\/fondoMapa'|from 'leaflet'/)
})

test('los tres mapas del hermano tienen «Dónde estoy» y nombres de calle', () => {
  assert.equal((pagina.match(/useDondeEstoy\(\{/g) ?? []).length, 2, 'pestaña y pantalla completa')
  // El mapa de la pestaña pasó a ser una vista previa que se toca y se
  // agranda: el botón «Dónde estoy» vive en el mapa grande, no en la previa.
  assert.doesNotMatch(pagina, /\{ubicacionPestania\.control\}/)
  assert.match(pagina, /className="mapaPrevia"/)
  assert.match(pagina, /\{ubicacion\.control\}/)
  assert.match(pagina, /activo: vista === 'territorio' && !hoja && !informe/)
  assert.match(pagina, /ponerNombresDeCalles\(L, m\)/)
  // El mapa del conductor ya se arrastra (08-marcado-facil): centra en vos
  // como los otros dos, no encuadra («fijo» era para el mapa que no se movía).
  assert.match(conductor, /useDondeEstoy\(\{ activo: editing, formas: blocks, alVolver: \(\) => \{ cuidado\.current\?\.encuadrar\(\) \} \}\)/)
  assert.match(conductor, /\{ubicacion\.control\}/)
  assert.match(conductor, /ponerNombresDeCalles\(L, map\)/)
})

// Ronda «después»: el cartel nunca más alto que el mapa. Limpieza de
// diciembre: los controles van en UNA franja abajo, en los tres mapas.
test('el cartel se acota al alto del mapa y se desliza si no entra', () => {
  assert.match(gancho, /caja\.style\.maxHeight = alto > 40 \? `\$\{alto - 20\}px` : ''/)
  assert.match(css, /\.leaflet-control\.dondeEstoy \{[^}]*overflow-y: auto;/)
  // Ni tan ancho que toque a − y +: en un mapa angosto pasa a dos renglones.
  assert.match(gancho, /caja\.style\.setProperty\('--ancho-boton'/)
  assert.match(css, /\.dondeEstoy \.dondeEstoyBoton \{[^}]*max-width: var\(--ancho-boton, none\);/)
})

test('una sola franja de controles abajo: «Dónde estoy» a la izquierda, − + a la derecha, avisos arriba', () => {
  // Antes «Dónde estoy» flotaba a media altura sobre las manzanas K, J y L, y
  // en la pestaña y el conductor los controles iban arriba, sobre el territorio.
  assert.doesNotMatch(codigo(pagina), /posicion: 'abajo'/)
  assert.doesNotMatch(codigo(gancho), /topright|bottomright|posicion/)
  assert.match(gancho, /new Control\(\{ position: 'bottomleft' \}\)\.addTo\(mapa\)/)
  // − y + abajo a la derecha, en los tres mapas (y el del historial).
  assert.match(pagina, /function ponerZoom\(m: L\.Map\) \{\s+L\.control\.zoom\(\{ position: 'bottomright',/)
  assert.doesNotMatch(codigo(pagina), /ponerZoom\(m, /)
  assert.match(conductor, /L\.control\.zoom\(\{ position: 'bottomright',/)
  assert.doesNotMatch(codigo(pagina + conductor), /position: 'topleft'/)
  // El crédito sube a la esquina de arriba: abajo quedaba pegado al «−».
  assert.match(pagina, /m\.attributionControl\.setPosition\('topright'\)/)
  assert.match(conductor, /map\.attributionControl\.setPosition\('topright'\)/)
  // El botón abajo, el cartel pegado encima, «Volver al territorio» arriba.
  assert.match(css, /\.leaflet-control\.dondeEstoy \{[^}]*flex-direction: column-reverse;[^}]*align-items: flex-start;/)
  // A 12 px de los bordes, igual que − y +.
  assert.match(css, /\.leaflet-bottom \.leaflet-control\.dondeEstoy \{[^}]*padding: 10px 10px 12px 12px;/)
  const zoom = leer('src/styles/vista-hermano-marcado.css')
  assert.match(zoom, /\.vh \.leaflet-bottom \.leaflet-control-zoom\.leaflet-bar \{ margin: 0 12px 12px 0; \}/)
  // En horizontal, − a la izquierda y + a la derecha, 56 px cada uno y 8 entre los dos.
  assert.match(zoom, /\.vh \.leaflet-control-zoom\.leaflet-bar \{\s+display: flex; flex-direction: row-reverse; gap: 8px;/)
  assert.match(zoom, /a\.leaflet-control-zoom-out \{\s+width: 56px; height: 56px;/)
  assert.match(leer('src/styles/vista-hermano-calle.css'), /\.vh \.avisosCalle\.enMapa \{ position: absolute; top: 12px; bottom: auto;/)
})

test('«Estás acá» se va solo a los 4 s; lo que hay que resolver se queda', () => {
  assert.match(gancho, /export const CARTEL_FELIZ_MS = 4000/)
  // Feliz: buena señal y el punto a la vista. Buscando, señal débil, fuera,
  // errores, permiso negado y «tu punto quedó fuera de la vista» no son felices.
  assert.match(gancho, /const feliz = descripcion\.clase === 'aca' && rumboAlPunto == null/)
  assert.match(gancho, /window\.setTimeout\(\(\) => setYaVisto\(toques\), CARTEL_FELIZ_MS\)/)
  assert.match(gancho, /const vista = feliz && yaVisto === toques \? \{ \.\.\.descripcion, titulo: '', detalle: undefined \} : descripcion/)
  // Cada toque en «Dónde estoy» lo vuelve a mostrar.
  assert.match(gancho, /const tocar = useCallback\(\(\) => \{\s+setToques\(\(n\) => n \+ 1\)/)
  // Queda el punto azul y el botón con aspecto de activo: relleno y con el
  // centro del ícono lleno (no solo color).
  assert.match(gancho, /ubicado=\{estado\.fase === 'ubicada'\}/)
  assert.match(panel, /data-ubicado=\{ubicado \? 'si' : undefined\}/)
  assert.match(panel, /\{ubicado \? <circle cx="12" cy="12" r="4" fill="currentColor" \/> : null\}/)
  assert.match(css, /\.dondeEstoyBoton\[data-ubicado='si'\] \{ background: #1a66d9; color: #ffffff; \}/)
})

test('el punto fuera de la vista y el cartel que lo tapa se miran en el gancho', () => {
  assert.match(gancho, /mapa\.on\('moveend zoomend resize', mirarElPunto\)/)
  assert.match(gancho, /corrimientoParaDestapar\(/)
  assert.match(gancho, /describirUbicacion\(estado, \{ distancia, plataforma, rumboAlTerritorio, rumboAlPunto \}\)/)
  // Ni el cartel ni el botón: se mira la caja entera, y se corre hacia donde se siga viendo.
  assert.match(gancho, /\}, 20, parteVisible\(mapa\)\)/)
  assert.match(panel, /vista\.signo \?\? SIGNO\[vista\.clase\]/)
})
