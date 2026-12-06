// Ronda «después» (C): con «Letra» en Grande o Muy grande, el formulario del
// conductor seguía en 16 px (instrucción, letras de manzana, lista, opciones
// del último paso, «Guardar resultado»): solo crecía la barra. Ahora todo
// sigue al escalón de letra (--t-label = 16 px × --step), sin bajar de 16.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const leer = (ruta) => readFile(new URL(`../${ruta}`, import.meta.url), 'utf8')
const sinComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Las declaraciones de letra (font y font-size) de las reglas cuyo selector cumple `elegir`. */
function letras(css, elegir) {
  const salida = []
  for (const [, selector, cuerpo] of sinComentarios(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!elegir(selector)) continue
    for (const m of cuerpo.matchAll(/font(?:-size)?:\s*([^;]+);/g)) salida.push({ selector: selector.trim(), valor: m[1] })
  }
  return salida
}

const delConductor = (sel) => /recorrido-|cierre-estado|informe-instruccion|informe-predicacion/.test(sel)

test('formulario del conductor: ninguna letra fija en 16 px ni 1rem; todas siguen al escalón', async () => {
  const [vh, resultado] = await Promise.all([leer('src/styles/vista-hermano.css'), leer('src/styles/resultado-salida.css')])
  const informe = resultado.slice(resultado.indexOf('el informe del hermano'))
  const todas = [...letras(vh, delConductor), ...letras(informe, delConductor)]
  assert.ok(todas.length >= 10, `${todas.length} declaraciones`)
  for (const { selector, valor } of todas) {
    if (/var\(--t-(lead|body|h2)\)/.test(valor) || /^(600|700|800)$/.test(valor.trim())) continue
    assert.doesNotMatch(valor, /(?:^|\s)(16px|1rem)(?:\/|\s|$)/, `${selector}: ${valor}`)
  }
  // Y las que eran fijas ahora son max(16px | 1rem, var(--t-label)).
  assert.match(vh, /\.vh \.recorrido-lista button \{[^}]*font: 600 max\(16px, var\(--t-label\)\)\/1\.25/)
  assert.match(vh, /\.vh \.recorrido-mapa-etiqueta \{[^}]*font: 700 max\(16px, var\(--t-label\)\)\/1/)
  assert.match(vh, /\.vh \.informe-instruccion span \{[^}]*font-size: max\(16px, var\(--t-label\)\)/)
  assert.match(informe, /\.cierre-estado-opciones button,[\s\S]*?font-size: max\(1rem, var\(--t-label\)\)/)
})
