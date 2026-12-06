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
  assert.match(pagina, /\{ubicacionPestania\.control\}/)
  assert.match(pagina, /\{ubicacion\.control\}/)
  assert.match(pagina, /activo: vista === 'territorio' && !hoja && !informe/)
  assert.match(pagina, /ponerNombresDeCalles\(L, m\)/)
  // El mapa del conductor ya se arrastra (08-marcado-facil): centra en vos
  // como los otros dos, no encuadra («fijo» era para el mapa que no se movía).
  assert.match(conductor, /useDondeEstoy\(\{ activo: editing, formas: blocks \}\)/)
  assert.match(conductor, /\{ubicacion\.control\}/)
  assert.match(conductor, /ponerNombresDeCalles\(L, map\)/)
})

// Ronda «después»: el cartel nunca más alto que el mapa, y en el mapa grande
// «Dónde estoy» y + / − abajo a la derecha (al alcance del pulgar).
test('el cartel se acota al alto del mapa y se desliza si no entra', () => {
  assert.match(gancho, /caja\.style\.maxHeight = alto > 40 \? `\$\{alto - 20\}px` : ''/)
  assert.match(css, /\.leaflet-control\.dondeEstoy \{[^}]*overflow-y: auto;/)
})

test('mapa grande: «Dónde estoy» y + / − abajo a la derecha, avisos arriba', () => {
  assert.match(pagina, /posicion: 'abajo',/)
  assert.match(pagina, /ponerZoom\(m, 'bottomright'\)/)
  assert.match(gancho, /position: posicion === 'abajo' \? 'bottomright' : 'topright'/)
  assert.match(css, /\.leaflet-control\.dondeEstoy\.abajo \{[^}]*flex-direction: column-reverse;/)
  assert.match(leer('src/styles/vista-hermano-calle.css'), /\.vh \.avisosCalle\.enMapa \{ position: absolute; top: 12px; bottom: auto;/)
})

test('el punto fuera de la vista y el cartel que lo tapa se miran en el gancho', () => {
  assert.match(gancho, /mapa\.on\('moveend zoomend resize', mirarElPunto\)/)
  assert.match(gancho, /corrimientoParaDestapar\(/)
  assert.match(gancho, /describirUbicacion\(estado, \{ distancia, plataforma, rumboAlTerritorio, rumboAlPunto \}\)/)
  assert.match(panel, /vista\.signo \?\? SIGNO\[vista\.clase\]/)
})
