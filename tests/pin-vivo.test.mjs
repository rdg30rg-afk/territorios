import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bezier, fluye, onda, pista, sembrado, tramo } from '../src/lib/movimiento.ts'
import { AGACHADO, DURACION, REPOSO, VUELTA, poseDelPin } from '../src/lib/pinVivo.ts'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')
const GESTOS = ['saluda', 'festeja', 'asoma', 'niega']
const PARTES = Object.keys(REPOSO)
const CUADRO = 1000 / 60
/** Cuánto puede cambiar cada parte de un cuadro al otro (a 60 por segundo) sin que se vea un salto. */
const TOPE_POR_CUADRO = {
  sube: 14, hundido: 60, alto: 0.09, giro: 1.2, cara: 7.5, miraX: 3, miraY: 2.5,
  parpado: 0.75, cachete: 0.33, boca: 0.5, pena: 0.38, bolso: 2.5, mano: 0.36, saludo: 8.5,
}

const cerca = (a, b, margen, texto) => assert.ok(Math.abs(a - b) <= margen, `${texto}: ${a} contra ${b}`)

test('el motor: las curvas empiezan en 0, terminan en 1 y no se pasan', () => {
  const viaja = bezier(0.77, 0, 0.175, 1)
  assert.equal(viaja(0), 0)
  assert.equal(viaja(1), 1)
  for (let p = 0; p <= 1; p += 0.05) assert.ok(viaja(p) >= 0 && viaja(p) <= 1)
  assert.equal(tramo(50, 100, 200), 0)
  assert.equal(tramo(250, 100, 200), 1)
  cerca(onda(0, 3000), onda(3000, 3000), 1e-9, 'la onda repite en su período')
  assert.ok(sembrado(3) >= 0 && sembrado(3) < 1)
  assert.equal(sembrado(3), sembrado(3))
  assert.notEqual(sembrado(3), sembrado(4))
})

test('una pista frena en cada clave y queda en la última; «fluye» pasa por todas sin pasarse', () => {
  const claves = [[0, 0], [100, 1], [200, 1], [300, 0, 'llega']]
  assert.equal(pista(-10, claves), 0)
  assert.equal(pista(100, claves), 1)
  assert.equal(pista(150, claves), 1)
  assert.equal(pista(999, claves), 0)
  const poses = [[0, 0], [100, 10], [200, 4], [300, 0]]
  for (const [t, v] of poses) cerca(fluye(t, poses), v, 1e-9, `pasa por la clave de ${t}`)
  for (let t = 0; t <= 300; t += 5) assert.ok(fluye(t, poses) >= -1e-9 && fluye(t, poses) <= 10 + 1e-9, `no se pasa en ${t}`)
  assert.equal(fluye(-50, poses), 0)
  assert.equal(fluye(900, poses), 0)
})

test('sin gesto y dormido, el pin es el dibujo quieto', () => {
  for (const entero of [true, false]) {
    const pose = poseDelPin({ t: 1234, entero, despierto: 0 })
    for (const parte of PARTES) cerca(pose[parte], REPOSO[parte], 1e-9, `${parte} (entero: ${entero})`)
  }
})

test('la vuelta del reposo cierra: el final es igual al principio', () => {
  for (const entero of [true, false]) {
    for (const t of [0, 777, 4000]) {
      const a = poseDelPin({ t, entero })
      const b = poseDelPin({ t: t + VUELTA, entero })
      for (const parte of PARTES) cerca(a[parte], b[parte], 1e-6, `${parte} en ${t}`)
    }
  }
})

test('el reposo es chico: respira, se balancea y mira, sin distraer', () => {
  let parpadeos = 0
  let cerrado = false
  for (let t = 0; t < VUELTA; t += 5) {
    const p = poseDelPin({ t, entero: true })
    assert.ok(Math.abs(p.alto - 1) <= 0.02, `respira poco (${p.alto})`)
    assert.ok(Math.abs(p.giro) <= 2.5, `se balancea poco (${p.giro})`)
    assert.ok(Math.abs(p.bolso) <= 4, `el bolso cuelga, no revolea (${p.bolso})`)
    assert.ok(Math.abs(p.miraX) <= 12 && Math.abs(p.miraY) <= 12, 'la mirada no se sale del ojo')
    assert.equal(p.sube, 0)
    assert.equal(p.mano, 0)
    if (p.parpado > 0.95 && !cerrado) parpadeos++
    cerrado = p.parpado > 0.95
  }
  assert.ok(parpadeos >= 2 && parpadeos <= 5, `parpadea cada tanto (${parpadeos} por vuelta)`)
})

test('un parpadeo dura lo suficiente para verse: no es un cuadro suelto', () => {
  let bajando = 0
  let empezo = false
  for (let t = 2000; t < 3000; t += 1) {
    const { parpado } = poseDelPin({ t, entero: true })
    if (parpado > 0 && parpado < 1 && !empezo) bajando++
    if (parpado >= 1) empezo = true
  }
  // Menos de 100 ms son dos o tres cuadros en un teléfono lento: se vería un parpadeo de luz.
  assert.ok(bajando >= 100 && bajando <= 160, `cerrar lleva ${bajando} ms`)
})

test('nada salta: de un cuadro al siguiente cada parte cambia de a poco', () => {
  for (const entero of [true, false]) {
    for (const gesto of [null, ...GESTOS]) {
      for (const primera of [true, false]) {
        let antes = null
        for (let t = 0; t <= 4200; t += CUADRO) {
          const pose = poseDelPin({ t, entero, gesto, g: t, primera, despierto: tramo(t, 0, 700, 'viaja') })
          for (const parte of PARTES) {
            assert.ok(Number.isFinite(pose[parte]), `${parte} es un número (${gesto}, ${Math.round(t)} ms)`)
            if (antes) {
              const cambio = Math.abs(pose[parte] - antes[parte])
              assert.ok(
                cambio <= TOPE_POR_CUADRO[parte],
                `${parte} salta ${cambio.toFixed(3)} en ${Math.round(t)} ms (${gesto ?? 'reposo'}, entero: ${entero}, primera: ${primera})`,
              )
            }
          }
          antes = pose
        }
      }
    }
  }
})

test('cada gesto termina sin dejar rastro: después queda el reposo', () => {
  for (const entero of [true, false]) {
    for (const gesto of GESTOS) {
      const t = 5000
      const con = poseDelPin({ t, entero, gesto, g: DURACION[gesto] + 1 })
      const sin = poseDelPin({ t, entero })
      for (const parte of PARTES) cerca(con[parte], sin[parte], 1e-6, `${parte} después de «${gesto}»`)
    }
  }
})

test('saludar: da un salto, saca la mano, la mueve y la guarda', () => {
  let alto = 0
  let afuera = 0
  let meneo = 0
  for (let g = 0; g <= DURACION.saluda; g += 5) {
    const p = poseDelPin({ t: g, entero: true, gesto: 'saluda', g })
    alto = Math.max(alto, p.sube)
    afuera = Math.max(afuera, p.mano)
    meneo = Math.max(meneo, Math.abs(p.saludo))
    assert.ok(p.sube >= -1e-9, 'no se hunde en el piso')
    assert.ok(p.alto > 0.8 && p.alto < 1.12, `se aplasta y se estira poco (${p.alto})`)
  }
  assert.ok(alto >= 30 && alto <= 70, `el salto es chico (${alto})`)
  cerca(afuera, 1, 1e-6, 'la mano sale entera')
  assert.ok(meneo >= 10 && meneo <= 25, `la mano se mueve (${meneo}°)`)
  assert.equal(poseDelPin({ t: 0, entero: true, gesto: 'saluda', g: 0, despierto: 0 }).mano, 0)
})

test('festejar: dos saltos, el segundo más bajo', () => {
  const picos = []
  let antes = 0
  let subiendo = false
  for (let g = 0; g <= DURACION.festeja; g += 5) {
    const { sube } = poseDelPin({ t: g, entero: true, gesto: 'festeja', g })
    if (sube < antes && subiendo) picos.push(antes)
    subiendo = sube > antes
    antes = sube
  }
  assert.equal(picos.length, 2)
  assert.ok(picos[0] > picos[1], `el primero es el alto (${picos})`)
})

test('asomarse: la primera vez sube desde escondido; después se agacha y vuelve', () => {
  const primera = (g) => poseDelPin({ t: g, entero: false, gesto: 'asoma', g, primera: true }).hundido
  assert.ok(primera(0) >= 400, 'arranca escondido detrás de la tarjeta')
  assert.ok(primera(100) >= 400, 'espera a que las manos se agarren')
  assert.ok(primera(900) < 8, 'termina arriba')
  const vuelve = (g) => poseDelPin({ t: g, entero: false, gesto: 'asoma', g, primera: false }).hundido
  assert.ok(vuelve(0) < 8, 'arranca arriba, donde estaba')
  assert.ok(vuelve(AGACHADO) >= 200, 'en el momento de cambiar los anteojos está agachado')
  assert.ok(vuelve(900) < 8, 'vuelve a asomar')
})

test('decir que no: mueve la cabeza para los dos lados y se le va la sonrisa', () => {
  let izquierda = 0
  let derecha = 0
  let boca = 1
  let pena = 0
  for (let g = 0; g <= DURACION.niega; g += 5) {
    const p = poseDelPin({ t: g, entero: false, gesto: 'niega', g })
    izquierda = Math.min(izquierda, p.cara)
    derecha = Math.max(derecha, p.cara)
    boca = Math.min(boca, p.boca)
    pena = Math.max(pena, p.pena)
    assert.ok(p.hundido < 20, 'no se esconde: la cara de «uy» se tiene que ver')
  }
  assert.ok(izquierda <= -12 && derecha >= 12, `cabecea (${izquierda} a ${derecha})`)
  assert.ok(boca < 0, 'la boca se da vuelta')
  cerca(pena, 1, 1e-6, 'los ojos se inclinan')
})

test('el dibujo respeta a quien pidió menos movimiento y no corre sin que lo vean', () => {
  const pin = leer('src/components/PinCompanero.tsx')
  assert.match(pin, /prefers-reduced-motion: reduce/)
  assert.match(pin, /IntersectionObserver/)
  assert.match(pin, /visibilitychange/)
  assert.match(pin, /cancelAnimationFrame/)
  // Un solo reloj por pin, y nada de azar por cuadro.
  assert.equal(pin.match(/requestAnimationFrame\(paso\)/g).length, 2)
  assert.doesNotMatch(pin, /Math\.random/)
  assert.doesNotMatch(leer('src/lib/pinVivo.ts'), /Math\.random|Date\.now/)
  for (const hoja of ['src/styles/bienvenida.css', 'src/styles/entrada.css']) {
    assert.match(leer(hoja), /prefers-reduced-motion: reduce/, hoja)
  }
})

test('cada pantalla le da al pin su gesto', () => {
  const entrada = leer('src/pages/LoginPage.tsx')
  assert.match(entrada, /gesto=\{reaccion\?\.gesto === 'niega' \? 'niega' : 'saluda'\}/)
  assert.match(entrada, /gesto=\{reaccion\?\.gesto \?\? 'asoma'\}/)
  assert.match(entrada, /className="entrada-feliz"[^>]*gesto="festeja"/)
  assert.match(entrada, /noMira=\{noMira\}/)
  assert.match(entrada, /const noMira = claveEnFoco && !verClave/)
  assert.match(leer('src/components/Bienvenida.tsx'), /className="bv-amigo"[^>]*gesto="saluda"/)
  assert.match(leer('src/components/GuiaPin.tsx'), /className="cierre-pin"[^>]*gesto="festeja"/)
})
