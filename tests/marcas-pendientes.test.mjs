import assert from 'node:assert/strict'
import test from 'node:test'
import { TODO_ENVIADO_MS, resumirCola, siguienteModoDeEnvio, textoDeEnvio } from '../src/lib/marcasPendientes.ts'

test('con marcas en la cola se muestra la cuenta, y vaciarse dispara "Todo enviado"', () => {
  assert.equal(siguienteModoDeEnvio('oculto', 3), 'pendientes')
  assert.equal(siguienteModoDeEnvio('pendientes', 2), 'pendientes')
  assert.equal(siguienteModoDeEnvio('pendientes', 0), 'enviado')
  assert.equal(siguienteModoDeEnvio('enviado', 0), 'enviado')
  assert.equal(siguienteModoDeEnvio('enviado', 1), 'pendientes')
})

test('una cola que ya estaba vacía no anuncia que se envió algo', () => {
  assert.equal(siguienteModoDeEnvio('oculto', 0), 'oculto')
})

test('un recorrido completo: marcar, esperar señal, enviar, desaparecer', () => {
  let modo = 'oculto'
  const pasos = []
  for (const cantidad of [0, 1, 3, 3, 2, 0]) {
    modo = siguienteModoDeEnvio(modo, cantidad)
    pasos.push(modo)
  }
  assert.deepEqual(pasos, ['oculto', 'pendientes', 'pendientes', 'pendientes', 'pendientes', 'enviado'])
  // Pasados unos segundos el hook lo retira; el valor es el de la constante.
  assert.ok(TODO_ENVIADO_MS >= 2000 && TODO_ENVIADO_MS <= 8000)
})

// Ronda «después» (D): sin señal faltaba la cuenta y el «Sin señal» quedaba
// tapado. Ahora un renglón dice las dos cosas, en manzanas y cuadras (B5).
const cuadras = (n) => ({ manzanas: 0, cuadras: n })
test('sin señal dice «Sin señal · falta enviar …», con la cuenta bien dicha', () => {
  const datos = (porEnviar, extra = {}) => ({ porEnviar, conError: false, enLinea: false, ...extra })
  assert.deepEqual(textoDeEnvio('pendientes', datos(cuadras(3))), { texto: 'Sin señal · falta enviar 3 cuadras', icono: 'sin-conexion' })
  assert.deepEqual(textoDeEnvio('pendientes', datos(cuadras(1))), { texto: 'Sin señal · falta enviar 1 cuadra', icono: 'sin-conexion' })
  assert.deepEqual(
    textoDeEnvio('pendientes', datos({ manzanas: 1, cuadras: 2 })),
    { texto: 'Sin señal · falta enviar 1 manzana y 2 cuadras', icono: 'sin-conexion' },
  )
})

test('con señal dice que las está enviando, y si se trabó lo dice', () => {
  assert.deepEqual(
    textoDeEnvio('pendientes', { porEnviar: { manzanas: 2, cuadras: 0 }, conError: false, enLinea: true }),
    { texto: 'Enviando 2 manzanas', icono: 'guardar' },
  )
  assert.deepEqual(
    textoDeEnvio('pendientes', { porEnviar: cuadras(1), conError: true, enLinea: true }),
    { texto: 'Falta enviar 1 cuadra', icono: 'error' },
  )
  // Sin señal manda la señal: con o sin error, esperan.
  assert.equal(textoDeEnvio('pendientes', { porEnviar: cuadras(1), conError: true, enLinea: false }).texto, 'Sin señal · falta enviar 1 cuadra')
})

test('"Todo enviado" lleva el tilde, y oculto no muestra nada', () => {
  assert.deepEqual(
    textoDeEnvio('enviado', { porEnviar: cuadras(0), conError: false, enLinea: true }),
    { texto: 'Todo enviado', icono: 'completo' },
  )
  assert.equal(textoDeEnvio('oculto', { porEnviar: cuadras(0), conError: false, enLinea: true }), null)
})

test('la cola se resume en cuántas marcas hay y si alguna falló', () => {
  assert.deepEqual(resumirCola([]), { cantidad: 0, conError: false })
  assert.deepEqual(resumirCola([{ status: 'pending' }, { status: 'sending' }]), { cantidad: 2, conError: false })
  assert.deepEqual(resumirCola([{ status: 'pending' }, { status: 'error' }]), { cantidad: 2, conError: true })
})
