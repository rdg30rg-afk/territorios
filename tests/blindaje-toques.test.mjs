import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import {
  ESPERA_TRAS_CONTROL_MS,
  ESPERA_TRAS_MARCA_MS,
  SELECTOR_CONTROLES,
  alTocarElMapa,
  crearBlindaje,
  deshacerBlindado,
} from '../src/lib/blindajeToques.ts'

// Un elemento de mentira: `closest` contesta según dónde está.
const enControl = { closest: (sel) => (sel === SELECTOR_CONTROLES ? {} : null) }
const enMapa = { closest: () => null }

function reloj() {
  let t = 1000
  return { ahora: () => t, pasar: (ms) => { t += ms } }
}

test('ronda «después» C: el toque sobre un control (Volver al territorio, + y −, Dónde estoy) no es del mapa', () => {
  const r = reloj()
  const b = crearBlindaje(r.ahora)
  assert.equal(b.tocaElMapa(enControl), false)
  assert.equal(b.tocaElMapa(enMapa), true)
})

test('ronda «después» C: el segundo evento de un toque en «Volver» cae en el mapa y NO marca la manzana de abajo', () => {
  const r = reloj()
  const b = crearBlindaje(r.ahora)
  b.registrar(enControl) // pointerdown / click en «Volver al territorio»
  r.pasar(120) // el botón ya desapareció: el click siguiente cae en el mapa
  assert.equal(b.tocaElMapa(enMapa), false)
  r.pasar(ESPERA_TRAS_CONTROL_MS)
  assert.equal(b.tocaElMapa(enMapa), true, 'pasado el momento, el mapa vuelve a marcar')
})

test('tocar el mapa no frena al mapa (solo los controles registran)', () => {
  const r = reloj()
  const b = crearBlindaje(r.ahora)
  b.registrar(enMapa)
  assert.equal(b.tocaElMapa(enMapa), true)
  b.registrar(null)
  assert.equal(b.tocaElMapa(null), true)
})

test('ronda «después» B: justo después de marcar, «Deshacer» no hace nada (doble toque)', () => {
  const r = reloj()
  const b = crearBlindaje(r.ahora)
  assert.equal(b.puedeDeshacer(), true)
  b.marco()
  r.pasar(84) // los 84 ms entre toques que midió B
  assert.equal(b.puedeDeshacer(), false)
  r.pasar(ESPERA_TRAS_MARCA_MS)
  assert.equal(b.puedeDeshacer(), true)
})

test('alTocarElMapa pasa al marcador solo los toques del mapa', () => {
  let fn
  const mapa = { on: (tipo, f) => { assert.equal(tipo, 'click'); fn = f } }
  const tocados = []
  alTocarElMapa(mapa, (e) => tocados.push(e))
  fn({ originalEvent: { target: enControl } })
  fn({ originalEvent: { target: enMapa } })
  assert.equal(tocados.length, 1)
})

test('regla del código: los tres mapas que marcan usan el blindaje y ninguno escucha «click» crudo', async () => {
  const raiz = new URL('..', import.meta.url)
  const [pagina, conductor, donde] = await Promise.all([
    readFile(new URL('src/pages/PredicacionPage.tsx', raiz), 'utf8'),
    readFile(new URL('src/components/SalidaCoverageForm.tsx', raiz), 'utf8'),
    readFile(new URL('src/lib/useDondeEstoy.tsx', raiz), 'utf8'),
  ])
  assert.equal((pagina.match(/alTocarElMapa\(m, /g) ?? []).length, 2)
  assert.equal((conductor.match(/alTocarElMapa\(map, /g) ?? []).length, 1)
  assert.doesNotMatch(pagina, /\bm\.on\('click'/)
  assert.doesNotMatch(conductor, /\bmap\.on\('click'/)
  // La columna de «Dónde estoy» (botón, cartel y «Volver») sigue sin dejar pasar el toque.
  assert.match(donde, /L\.DomEvent\.disableClickPropagation\(caja\)/)
})

test('ronda «después» B: un toque en el mapa y enseguida «Deshacer» (84 ms) no borra la marca', async () => {
  let fn
  alTocarElMapa({ on: (_t, f) => { fn = f } }, () => {})
  let deshechas = 0
  const deshacer = deshacerBlindado(() => { deshechas++ })
  fn({ originalEvent: { target: enMapa } })
  deshacer()
  assert.equal(deshechas, 0)
  await new Promise((r) => setTimeout(r, ESPERA_TRAS_MARCA_MS + 20))
  deshacer()
  assert.equal(deshechas, 1)
})

test('regla del código: los dos «Deshacer» (barra y aviso) pasan por el blindaje', async () => {
  const raiz = new URL('..', import.meta.url)
  const [barra, aviso] = await Promise.all([
    readFile(new URL('src/components/BarraDeMarcado.tsx', raiz), 'utf8'),
    readFile(new URL('src/components/AvisoDeshacer.tsx', raiz), 'utf8'),
  ])
  assert.match(barra, /onClick=\{deshacerBlindado\(onDeshacer\)\}/)
  assert.match(aviso, /onClick=\{deshacerBlindado\(onDeshacer\)\}/)
})
