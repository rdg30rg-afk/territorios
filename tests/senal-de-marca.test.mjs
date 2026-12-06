import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ronda «después», B: la señal «✓ L» quedaba DEBAJO del círculo de la letra
// (marcadores, panel 600) y del punto azul («Dónde estoy», panel 640).
const senal = readFileSync(new URL('../src/lib/senalDeMarca.ts', import.meta.url), 'utf8')
const donde = readFileSync(new URL('../src/lib/useDondeEstoy.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/styles/barra-marcado.css', import.meta.url), 'utf8')

const numero = (fuente, patron) => Number(fuente.match(patron)?.[1])

test('la señal va en su propio panel, arriba de letras y punto azul y abajo de los controles', () => {
  const zSenal = numero(senal, /PANEL_SENAL_Z = (\d+)/)
  const zPunto = numero(donde, /PANEL_Z = '(\d+)'/)
  assert.ok(zSenal > 600, 'arriba de los marcadores (letras)')
  assert.ok(zSenal > zPunto, 'arriba del punto azul')
  assert.ok(zSenal < 800, 'abajo de los controles de Leaflet')
  assert.match(senal, /L\.marker\(donde, \{\s*pane: panelDeLaSenal\(mapa\)/)
  assert.match(senal, /pointerEvents = 'none'/, 'el panel no le roba el toque al mapa')
})

test('la señal aparece arriba del dedo, no centrada sobre la letra', () => {
  const regla = css.slice(css.indexOf('.vh .senalDeMarca {'), css.indexOf('@media (prefers-reduced-motion'))
  assert.doesNotMatch(regla, /translate\(-50%, -50%\)/)
  assert.match(regla, /translate\(-50%, calc\(-100% - \d+px\)\)/)
  assert.match(regla, /clamp\(16px/, 'letra de 16 px o más')
})
