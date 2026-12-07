// Diciembre de 2026: el conductor que informa una salida desde el teléfono.
// Se midió con un conductor simulado: 11 toques y unos 1.800 px de
// deslizamiento hasta «Continuar» (docs/mapas-hermano-2026-12/09-ronda-despues-C.md).
// Estas pruebas leen el código y las hojas de estilo como texto: cuidan lo que
// no se puede mirar sin una salida cargada.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const leer = (ruta) => readFile(new URL(`../${ruta}`, import.meta.url), 'utf8')
const sinComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const [hoja, barra, formulario, flujo, resultado, pagina] = await Promise.all([
  leer('src/styles/informe-conductor.css'),
  leer('src/styles/barra-marcado.css'),
  leer('src/components/SalidaCoverageForm.tsx'),
  leer('src/components/InformePredicacionFlow.tsx'),
  leer('src/components/SalidaResultadoForm.tsx'),
  leer('src/pages/PredicacionPage.tsx'),
])
const css = sinComentarios(hoja)
const desde = (px) => {
  const inicio = css.indexOf(`@media (min-width: ${px}px)`)
  assert.notEqual(inicio, -1, `Falta el corte de ${px} px`)
  const fin = css.indexOf('@media (min-width:', inicio + 10)
  return css.slice(inicio, fin === -1 ? css.length : fin)
}

test('«Continuar» va en la barra, que queda pegada abajo y respeta la franja del teléfono', () => {
  assert.match(formulario, /onTerminar=\{autoOpen \? continuar : undefined\}/)
  assert.match(formulario, /textoTerminar="Continuar"/)
  // La barra del conductor es `sticky` abajo y trae el aire del sistema.
  assert.match(barra, /\.vh \.recorrido-salida \.barraMarcado \{[^}]*position: sticky;[^}]*bottom: 0;/)
  assert.match(barra, /\.vh \.barraMarcado \{[^}]*env\(safe-area-inset-bottom/)
  // Para que quede siempre pegada tiene que ser lo último del editor, y la
  // pantalla no le suma otro aire debajo.
  assert.match(css, /\.vh \.recorrido-lado \{ display: contents; \}/)
  assert.match(css, /\.vh \.recorrido-pantalla \.recorrido-lado > \.barraMarcado \{ order: 1; \}/)
  assert.match(css, /\.vh \.informe-predicacion \.informe-mapa-cuerpo \{ padding-bottom: 0; \}/)
  // No hay un pie aparte que pueda tapar la franja de controles del mapa.
  assert.doesNotMatch(css, /position: fixed/)
})

test('la tarjeta, el título del informe y el botón dicen lo mismo: «Informar la salida»', () => {
  assert.match(pagina, />Informar la salida\s*<\/button>/)
  assert.match(flujo, /<h2 id="informe-titulo">Informar la salida<\/h2>/)
})

test('no se sugiere «Realizada»: solo «No se realizó» trae el resultado decidido', () => {
  assert.match(flujo, /const resultState: SalidaResultadoEstado \| undefined = noRealizada \? 'no_realizada' : undefined/)
  assert.doesNotMatch(flujo, /'realizada'/)
})

test('con marcas hechas, «No se realizó» avisa antes de perderlas', () => {
  assert.match(flujo, /if \(coverageDirty\) setConfirmNoRealizada\(true\)/)
  assert.match(flujo, /Seguir marcando/)
})

test('«Cambiar lo marcado en el mapa» no borra lo marcado', () => {
  assert.match(flujo, /setElegidoAntes\(held\?\.elegido\); setHeld\(null\)/)
  assert.match(flujo, /borradorInicial=\{elegidoAntes\}/)
  assert.match(formulario, /elegido: new Map\(borrador\)/)
})

test('último paso: sin la tarjeta vacía «Sin resultado informado» ni «Cancelar» en un informe nuevo', () => {
  assert.match(resultado, /hasLoaded && \(resultado \|\| !autoEdit\) \?/)
  assert.match(resultado, /autoEdit && !resultado \? null : <button/)
})

test('letra de 16 px o más y 56 px para lo que se toca', () => {
  for (const [, valor] of css.matchAll(/font-size:\s*([^;]+);/g)) {
    assert.match(valor, /^max\(16px, var\(--t-label\)\)$/, `Letra fuera de regla: ${valor}`)
  }
  assert.match(css, /\.recorrido-atajos \.boton \{[^}]*min-height: var\(--tap, 56px\)/)
  // Cada atajo tiene icono y palabra: nunca solo color.
  assert.match(formulario, /<Icono nombre="completo" tamaño=\{18\} \/>Todo el territorio/)
  assert.match(formulario, /<Icono nombre="cerrar" tamaño=\{18\} \/>No se realizó/)
  assert.match(formulario, /<summary><Icono nombre="chevron-abajo" tamaño=\{20\} \/>Ver la lista de manzanas<\/summary>/)
})

test('pantalla mediana: una columna de unos 640 px', () => {
  const mediana = desde(720)
  assert.match(mediana, /padding-inline: max\(var\(--pad\), calc\(\(100% - 640px\) \/ 2\)\)/)
  for (const parte of ['.sobreBarra', '.informe-mapa-cuerpo', '.informe-resultado-cuerpo']) {
    assert.ok(mediana.includes(`.vh .informe-predicacion ${parte}`), `Falta ${parte}`)
  }
})

test('pantalla grande: mapa a la izquierda, formulario a la derecha y ancho máximo', () => {
  const grande = desde(900)
  assert.match(grande, /calc\(\(100% - 1120px\) \/ 2\)/)
  assert.match(grande, /\.recorrido-editor \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(320px, 400px\)/)
  assert.match(grande, /\.recorrido-lado \{[^}]*display: grid;/)
  // En dos columnas la barra no se pega: entra entera a la derecha.
  assert.match(grande, /\.recorrido-lado > \.barraMarcado \{[^}]*position: static;/)
  // En el código, el mapa va antes que la columna del formulario.
  assert.ok(formulario.indexOf('className="cajaDeMapa"') < formulario.indexOf('className="recorrido-lado"'))
})

test('cada regla que pisa a vista-hermano.css lleva una clase más (esta hoja se carga antes)', () => {
  for (const [, selector] of css.matchAll(/([^{}@]+)\{[^{}]*\}/g)) {
    for (const uno of selector.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!/\.boton|\.barraMarcado|\.recorrido-mapa|\.sobreBarra|\.informe-mapa-cuerpo|\.informe-resultado-cuerpo|\.recorrido-editor|summary/.test(uno)) continue
      const clases = (uno.match(/\.[A-Za-z][\w-]*/g) ?? []).length
      assert.ok(clases >= 3, `Selector flojo, puede perder contra vista-hermano.css: ${uno}`)
    }
  }
})

// 7 de diciembre de 2026, a 768×1024: el contador de la barra quedaba 24 px
// debajo del borde. El alto de lo que va debajo de la barra estaba escrito a
// mano para el teléfono (132 px) y en tableta mide 108.
test('lo que queda debajo de la barra se mide, no se supone', () => {
  const css = sinComentarios(hoja)
  assert.match(formulario, /<div className="recorrido-debajo" ref=\{medirDebajoDeLaBarra\}>/)
  assert.match(formulario, /setProperty\('--debajo-de-la-barra', `\$\{nodo\.offsetHeight\}px`\)/)
  assert.match(formulario, /new ResizeObserver\(medir\)/)
  assert.ok(formulario.indexOf('className="recorrido-debajo"') < formulario.indexOf('className="recorrido-lista"'))
  assert.match(css, /min-height: calc\(100% \+ var\(--debajo-de-la-barra, [^;]+\) \+ var\(--separacion-del-editor, 14px\)\);/)
  assert.doesNotMatch(css, /min-height: calc\(100% \+ 2 \* var\(--tap/)
  assert.match(css, /\.recorrido-lado > \.recorrido-debajo \{ order: 2; \}/)
})
