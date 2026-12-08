// Marcar fácil (diciembre de 2026, docs/mapas-hermano-2026-12/08-marcado-facil.md).
// Lógica pura de la barra de marcado, de lo que muestra la pantalla y del
// encuadre del mapa. Cada test nombra el error de la ronda «antes» que cubre.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ESTADOS_DE_LA_BARRA,
  MODOS_DE_LA_BARRA,
  alternarEnBorrador,
  apilar,
  contadorDeManzanas,
  cuentaDeAvance,
  desapilar,
  esToqueRepetido,
  estadoDespuesDeMarcar,
  frasesDeRumbo,
  resumirBorrador,
  rumboDeCuadra,
  rumboUnico,
  signoDeEstado,
  textoDeBorrador,
  textoDelModoActivo,
  vibrarAlMarcar,
  MARCAS_PARA_DESHACER,
} from '../src/lib/marcadoFacil.ts'
import { confirmadasAlDesaparecer, estadosEnPantalla } from '../src/lib/conciliarCobertura.ts'
import { hayQueEncuadrar, seFueDelTerritorio } from '../src/lib/encuadreMapa.ts'
import { describirAlcance, textoSinCambio } from '../src/lib/deshacerMarca.ts'
import { resumirManzana } from '../src/lib/estadoManzana.ts'
import { CreateOutbox } from '../src/lib/coverageOutbox.ts'

// ------------------------------------------- 1. la pantalla no miente

const ev = (id, lado, estado, status = 'pending', territory_id = 't') => ({ id, lado_id: lado, territory_id, estado, status })

test('1: lo que otra pestaña confirmó se infiere cuando desaparece de la cola (salvo lo rechazado)', () => {
  const antes = [ev('1', 'a', 'recorrido'), ev('2', 'b', 'revisitar', 'sending'), ev('3', 'c', 'recorrido', 'error')]
  const ahora = [ev('2', 'b', 'revisitar', 'sending')]
  // Sale «1» (confirmado por la otra pestaña) y «3», que estaba rechazado:
  // ese se descartó, no se confirmó.
  assert.deepEqual(confirmadasAlDesaparecer(antes, ahora).map((e) => e.id), ['1'])
  assert.deepEqual(confirmadasAlDesaparecer([], ahora), [])
})

test('1: la pantalla es la base + lo confirmado + lo que está en camino, en ese orden', () => {
  const base = { a: 'recorrido', b: 'recorrido', c: 'revisitar' }
  const confirmadas = [{ lado_id: 'a', territory_id: 't', estado: 'revisitar' }]
  const enCola = [
    ev('1', 'a', 'sin_dato'), // un «deshacer» en camino gana a lo confirmado
    ev('2', 'b', 'no_accesible', 'error'), // rechazado: no se muestra como hecho
    ev('3', 'c', 'recorrido', 'pending', 'otro'), // otro territorio
  ]
  assert.deepEqual(estadosEnPantalla(base, confirmadas, enCola, 't'), { a: 'sin_dato', b: 'recorrido', c: 'revisitar' })
  assert.deepEqual(estadosEnPantalla(base, confirmadas, enCola, null), base)
})

class MemoryStorage {
  values = new Map()
  writes = 0
  getItem(key) { return this.values.get(key) ?? null }
  setItem(key, value) { this.writes++; this.values.set(key, value) }
}
const outboxOptions = () => ({ storage: new MemoryStorage(), lock: async (_name, task) => task(), projectRef: 'dev', userId: 'user' })
const input = (lado, extra = {}) => ({ lado_id: lado, manzana_id: 'm', territory_id: 't', geometry_version: 1, estado: 'recorrido', origen: 'app_hermano', informado_por: 'user', ...extra })

test('1: marcar o deshacer una manzana se escribe de una vez: todas las cuadras o ninguna', async () => {
  const options = outboxOptions()
  const box = CreateOutbox(options)
  const antes = options.storage.writes
  const guardadas = await box.enqueueAll([input('a'), input('b'), input('c')])
  assert.equal(guardadas.length, 3)
  assert.equal(options.storage.writes - antes, 1)
  assert.deepEqual(box.getEvents().map((e) => e.lado_id), ['a', 'b', 'c'])
  // Una inválida en el medio: no entra ninguna (antes quedaban a medias).
  await assert.rejects(box.enqueueAll([input('d'), input('e', { geometry_version: 0 }), input('f')]), /Marca inválida/)
  assert.equal(box.getEvents().length, 3)
  // Si el teléfono no puede escribir, tampoco queda nada a medias.
  const roto = CreateOutbox({ ...outboxOptions(), storage: { getItem: () => null, setItem: () => { throw Error('quota') } } })
  await assert.rejects(roto.enqueueAll([input('a'), input('b')]))
})

test('1: «ya estaba así» se dice con palabras en vez de un aviso de cambio que no hubo', () => {
  assert.equal(textoSinCambio('recorrido', { tipo: 'manzana', etiqueta: 'd' }), 'La manzana D ya estaba recorrida: no cambió nada')
  assert.equal(textoSinCambio('sin_dato', { tipo: 'cuadra', numero: 2, etiqueta: 'E' }), 'La cuadra 2 de la manzana E no tenía marca: no cambió nada')
})

// ------------------------------------------- 2. el encuadre lo decide la persona

test('2: el mapa se encuadra una vez por territorio, y después solo si la persona lo pide', () => {
  const caja = { ancho: 390, alto: 400 }
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: null }, 't1', caja), true)
  // Ya encuadrado: cerrar la hoja, girar el teléfono o un ResizeObserver no lo mueven.
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: 't1' }, 't1', caja), false)
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: 't1' }, 't1', caja, true), true)
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: 't1' }, 't2', caja), true)
  // Con la caja oculta (0 px) encuadrar daba zoom 15: se espera a que se vea.
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: null }, 't1', { ancho: 0, alto: 400 }), false)
  assert.equal(hayQueEncuadrar({ territorioEncuadrado: null }, null, caja), false)
})

test('7: «Volver al territorio» aparece cuando el centro de la vista queda fuera del territorio', () => {
  const territorio = { sur: 0, oeste: 0, norte: 10, este: 10 }
  assert.equal(seFueDelTerritorio({ sur: 2, oeste: 2, norte: 8, este: 8 }, territorio), false)
  // Un poco afuera, dentro del margen del 25 %: todavía no.
  assert.equal(seFueDelTerritorio({ sur: 9, oeste: 9, norte: 13, este: 13 }, territorio), false)
  assert.equal(seFueDelTerritorio({ sur: 20, oeste: 20, norte: 30, este: 30 }, territorio), true)
})

// ------------------------------------------- 6. manzana mixta

test('6: una manzana con cuadras recorridas y una para revisitar es mixta, no «revisitar» entera', () => {
  const g = resumirManzana(['a', 'b', 'c', 'd'], { a: 'recorrido', b: 'recorrido', c: 'recorrido', d: 'revisitar' })
  assert.equal(g.tipo, 'aparte')
  assert.equal(g.mixta, true)
  assert.equal(resumirManzana(['a', 'b'], { a: 'revisitar', b: 'revisitar' }).mixta, false)
  assert.equal(resumirManzana(['a', 'b'], { a: 'recorrido', b: 'recorrido' }).mixta, false)
})

// ------------------------------------------- la barra

test('la barra tiene los cuatro estados y los dos modos, cada uno con palabra e icono', () => {
  // «Revisitar» pasó a «Volver a pasar» (decisión del dueño, 7-dic-2026); en la base sigue 'revisitar'.
  assert.deepEqual(ESTADOS_DE_LA_BARRA.map((e) => e.texto), ['Recorrida', 'Volver a pasar', 'No se pudo', 'Quitar'])
  assert.deepEqual(ESTADOS_DE_LA_BARRA.map((e) => e.valor), ['recorrido', 'revisitar', 'no_accesible', 'sin_dato'])
  assert.deepEqual(MODOS_DE_LA_BARRA.map((m) => m.texto), ['Manzana', 'Cuadra'])
  for (const b of [...ESTADOS_DE_LA_BARRA, ...MODOS_DE_LA_BARRA]) {
    assert.ok(b.texto && b.icono && b.activo, `Botón sin palabra o sin icono: ${b.valor}`)
  }
  // Una sola palabra: «No se pudo», sin «(no accesible)» (auditoría C3).
  assert.equal(textoDelModoActivo('no_accesible', 'lado'), 'No se pudo · una cuadra')
  assert.equal(textoDelModoActivo('revisitar', 'manzana'), 'Volver a pasar · la manzana entera')
  assert.equal(textoDelModoActivo('recorrido', 'manzana'), 'Recorrida · la manzana entera')
})

test('«Quitar», «No se pudo» y «Volver a pasar» se usan para una marca y vuelven solos a «Recorrida»', () => {
  // Decisión 5 del dueño (auditoría del marcado, M1): antes solo «Quitar» volvía.
  for (const e of ['recorrido', 'revisitar', 'no_accesible', 'sin_dato']) assert.equal(estadoDespuesDeMarcar(e), 'recorrido')
  assert.deepEqual(['recorrido', 'revisitar', 'no_accesible', 'sin_dato'].map(signoDeEstado), ['✓', '↻', '✕', '○'])
})

test('el contador dice «7 de 15 manzanas hechas», en singular cuando hay una', () => {
  assert.equal(contadorDeManzanas(7, 15), '7 de 15 manzanas hechas')
  assert.equal(contadorDeManzanas(0, 1), '0 de 1 manzana hecha')
  assert.equal(contadorDeManzanas(0, 0), 'Todavía no hay manzanas en el mapa')
})

test('la cuadra se nombra por su lado en el mapa, y solo si no hay otra igual en la manzana', () => {
  const centro = [0, 0]
  const arriba = [[1, -1], [1, 1]]
  const abajo = [[-1, -1], [-1, 1]]
  const derecha = [[-1, 1], [1, 1]]
  const izquierda = [[-1, -1], [1, -1]]
  assert.equal(rumboDeCuadra(centro, arriba), 'arriba')
  assert.equal(rumboDeCuadra(centro, abajo), 'abajo')
  assert.equal(rumboDeCuadra(centro, derecha), 'derecha')
  assert.equal(rumboDeCuadra(centro, izquierda), 'izquierda')
  assert.equal(rumboDeCuadra(centro, []), null)
  assert.equal(rumboUnico(centro, arriba, [arriba, abajo, derecha, izquierda]), 'arriba')
  // Dos «de arriba» (una manzana en L): no se dice ninguna, va el número.
  assert.equal(rumboUnico(centro, arriba, [arriba, [[2, -1], [2, 0]], abajo]), null)
  assert.equal(frasesDeRumbo('izquierda'), 'de la izquierda')
  assert.equal(describirAlcance({ tipo: 'cuadra', numero: 2, etiqueta: 'e', rumbo: 'de arriba' }), 'la cuadra de arriba de la manzana E')
  assert.equal(describirAlcance({ tipo: 'cuadra', numero: 2, etiqueta: 'e', rumbo: null }), 'la cuadra 2 de la manzana E')
})

test('1: Deshacer guarda las últimas cinco marcas y las deshace al revés', () => {
  let pila = []
  for (let i = 1; i <= 7; i++) pila = apilar(pila, i)
  assert.equal(MARCAS_PARA_DESHACER, 5)
  assert.deepEqual(pila, [3, 4, 5, 6, 7])
  const { marca, resto } = desapilar(pila)
  assert.equal(marca, 7)
  assert.deepEqual(resto, [3, 4, 5, 6])
  assert.deepEqual(desapilar([]), { marca: null, resto: [] })
})

test('dos toques seguidos sobre lo mismo son un doble toque, no dos marcas', () => {
  assert.equal(esToqueRepetido(null, 'm:a', 1000), false)
  assert.equal(esToqueRepetido({ clave: 'm:a', en: 1000 }, 'm:a', 1200), true)
  assert.equal(esToqueRepetido({ clave: 'm:a', en: 1000 }, 'm:a', 1500), false)
  assert.equal(esToqueRepetido({ clave: 'm:a', en: 1000 }, 'm:b', 1200), false)
})

test('vibra donde se puede y no rompe donde no', () => {
  const pulsos = []
  assert.equal(vibrarAlMarcar({ vibrate: (p) => { pulsos.push(p); return true } }), true)
  assert.deepEqual(pulsos, [30])
  assert.equal(vibrarAlMarcar({}), false)
  assert.equal(vibrarAlMarcar(null), false)
  assert.equal(vibrarAlMarcar({ vibrate: () => { throw Error('no') } }), false)
})

// ------------------------------------------- 8. lo elegido por el conductor

test('8: tocar de nuevo con el mismo estado saca; con otro estado, lo cambia sin borrar el resto', () => {
  let b = alternarEnBorrador(new Map(), ['a1', 'a2'], 'recorrido')
  b = alternarEnBorrador(b, ['b1'], 'revisitar')
  assert.deepEqual([...b], [['a1', 'recorrido'], ['a2', 'recorrido'], ['b1', 'revisitar']])
  // Cambiar de estado no borra: la b1 pasa a no accesible y la A queda.
  b = alternarEnBorrador(b, ['b1'], 'no_accesible')
  assert.equal(b.get('b1'), 'no_accesible')
  assert.equal(b.size, 3)
  // Una sola cuadra se puede sacar.
  b = alternarEnBorrador(b, ['a2'], 'recorrido')
  assert.deepEqual([...b.keys()], ['a1', 'b1'])
  // La manzana entera con una cuadra ya elegida: se completa, no se saca.
  b = alternarEnBorrador(b, ['a1', 'a2'], 'recorrido')
  assert.equal(b.size, 3)
  b = alternarEnBorrador(b, ['a1', 'a2'], 'recorrido')
  assert.deepEqual([...b.keys()], ['b1'])
})

test('8: el conductor ve «Manzanas A y B enteras · 2 cuadras de la E», no «14 lados»', () => {
  const manzanas = [{ id: 'A', label: 'a' }, { id: 'B', label: 'b' }, { id: 'E', label: 'e' }]
  const lados = new Map([['A', ['a1', 'a2']], ['B', ['b1']], ['E', ['e1', 'e2', 'e3']]])
  const b = new Map([['a1', 'recorrido'], ['a2', 'recorrido'], ['b1', 'recorrido'], ['e1', 'revisitar'], ['e3', 'recorrido']])
  assert.equal(resumirBorrador(b, manzanas, lados), 'Manzanas A y B enteras · 2 cuadras de la E')
  assert.equal(resumirBorrador(new Map([['e2', 'recorrido']]), manzanas, lados), '1 cuadra de la E')
  assert.equal(resumirBorrador(new Map(), manzanas, lados), 'Todavía no elegiste nada.')
})

test('8: el aviso del conductor dice «Elegiste» (todavía no se guardó) o «Sacaste»', () => {
  const mz = { tipo: 'manzana', etiqueta: 'e' }
  assert.equal(textoDeBorrador('recorrido', mz, false), 'Elegiste la manzana E como recorrida')
  assert.equal(textoDeBorrador('revisitar', mz, false), 'Elegiste la manzana E como «Volver a pasar». Seguís marcando Recorrida.')
  assert.equal(textoDeBorrador('no_accesible', mz, false), 'Elegiste la manzana E como «No se pudo». Seguís marcando Recorrida.')
  assert.equal(textoDeBorrador('sin_dato', mz, false), 'Vas a quitar la marca de la manzana E. Seguís marcando Recorrida.')
  assert.equal(textoDeBorrador('recorrido', mz, true), 'Sacaste la manzana E de lo elegido')
})

// La barra decía «5 de 12 manzanas hechas» y la tarjeta «4 de 12 recorridas»
// (territorio 14: 4 recorridas enteras, 1 con cuadras «no se pudo», 5
// empezadas, 2 sin tocar). Una sola cuenta: hechas + faltan = total.
test('una sola cuenta de avance: «hecha» es la manzana sin cuadras pendientes', () => {
  const t14 = [
    ...Array(4).fill({ tipo: 'completa' }),
    { tipo: 'aparte' },
    ...Array(5).fill({ tipo: 'media' }),
    ...Array(2).fill({ tipo: 'falta' }),
  ]
  const cuenta = cuentaDeAvance(t14)
  assert.deepEqual(cuenta, { total: 12, hechas: 5, faltan: 7, pct: 42, frase: '5 de 12 manzanas hechas' })
  assert.equal(cuenta.hechas + cuenta.faltan, cuenta.total)
  assert.equal(cuenta.frase, contadorDeManzanas(cuenta.hechas, cuenta.total))
  // Sale de los mismos resúmenes que pintan el mapa.
  const real = cuentaDeAvance([
    resumirManzana(['a', 'b'], { a: 'recorrido', b: 'recorrido' }),
    resumirManzana(['c', 'd'], { c: 'recorrido', d: 'no_accesible' }),
    resumirManzana(['e', 'f'], { e: 'recorrido' }),
    resumirManzana(['g'], {}),
  ])
  assert.deepEqual([real.hechas, real.faltan, real.pct], [2, 2, 50])
  assert.deepEqual(cuentaDeAvance([]), { total: 0, hechas: 0, faltan: 0, pct: 0, frase: 'Todavía no hay manzanas en el mapa' })
  assert.equal(cuentaDeAvance([{ tipo: 'completa' }]).pct, 100)
})

test('al tocar «Listo» la tarjeta dice «Todo enviado.» o qué falta enviar y qué hacer (B1)', async () => {
  const { fraseDeLaTarjeta } = await import('../src/lib/marcasPendientes.ts')
  assert.equal(fraseDeLaTarjeta({ manzanas: 0, cuadras: 0 }).texto, 'Todo enviado.')
  assert.equal(
    fraseDeLaTarjeta({ manzanas: 0, cuadras: 4 }).texto,
    'Quedó en tu teléfono. Falta enviar 4 cuadras: abrí la app donde haya señal y se envían solas.',
  )
  assert.equal(
    fraseDeLaTarjeta({ manzanas: 1, cuadras: 0 }).texto,
    'Quedó en tu teléfono. Falta enviar 1 manzana: abrí la app donde haya señal y se envía sola.',
  )
})
