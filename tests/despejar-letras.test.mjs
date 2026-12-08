// D5 de la limpieza visual: dos letras de manzana no se pisan. La letra no se
// achica (32 px): la que choca suelta el signo, que es lo único que puede soltar.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { AIRE_ENTRE_LETRAS_PX, acomodarLetras, despejarLetras, letrasEncimadas, letrasSinSigno } from '../src/lib/despejarLetras.ts'
import { LEYENDA_DE_ESTADOS, estadosALaVista, resumirManzana } from '../src/lib/estadoManzana.ts'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')
const circulo = (x, y) => ({ x, y, ancho: 32, alto: 32, signo: 0 })
const pildora = (x, y) => ({ x, y, ancho: 58, alto: 32, signo: 26 })

test('la píldora «B ✕» que pisa a la letra vecina suelta el signo; la que no pisa a nadie lo conserva', () => {
  // Manzanas angostas, de 40 px: la píldora de 58 se monta sobre la C.
  const cajas = [pildora(100, 100), circulo(140, 100), pildora(300, 100)]
  assert.deepEqual(letrasEncimadas(cajas), [[0, 1]])
  const sueltan = letrasSinSigno(cajas)
  assert.deepEqual([...sueltan], [0])
  assert.deepEqual(letrasEncimadas(cajas, sueltan, AIRE_ENTRE_LETRAS_PX), [], 'ni se tocan: quedan 2 px o más entre letras')
})

test('en una cuadrícula apretada no queda ningún par de letras encimado', () => {
  const cajas = []
  for (let f = 0; f < 6; f++) for (let c = 0; c < 7; c++) cajas.push((f + c) % 3 ? circulo(20 + c * 44, 20 + f * 40) : pildora(20 + c * 44, 20 + f * 40))
  assert.ok(letrasEncimadas(cajas).length > 0, 'la prueba no prueba nada si no hay choques')
  assert.deepEqual(letrasEncimadas(cajas, letrasSinSigno(cajas), AIRE_ENTRE_LETRAS_PX), [])
})

const rectangulo = (x, y, ancho, alto) => [[x, y], [x + ancho, y], [x + ancho, y + alto], [x, y + alto]]
const adentro = ([px, py], anillo) => {
  let si = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]
    const [xj, yj] = anillo[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) si = !si
  }
  return si
}
const cajas = (manzanas, lugares) => manzanas.map((m, i) => ({ x: lugares[i][0], y: lugares[i][1], ancho: m.ancho, alto: m.alto, signo: m.signo }))

test('manzanas angostas (territorio 22): las letras se corren adentro de su manzana y ninguna pisa a otra', () => {
  // Seis manzanas de 28 × 90 px, una al lado de la otra: en el medio, las
  // letras de 32 px se montaban de a pares.
  const manzanas = Array.from({ length: 6 }, (_, i) => ({ anillo: rectangulo(10 + i * 28, 10, 28, 90), ancho: 32, alto: 32, signo: 0 }))
  const enElMedio = manzanas.map((m, i) => [10 + i * 28 + 14, 55])
  assert.equal(letrasEncimadas(cajas(manzanas, enElMedio)).length, 5, 'la prueba no prueba nada si en el medio no se pisan')
  const lugares = acomodarLetras(manzanas)
  assert.deepEqual(letrasEncimadas(cajas(manzanas, lugares), new Set(), AIRE_ENTRE_LETRAS_PX), [])
  lugares.forEach((p, i) => assert.ok(adentro(p, manzanas[i].anillo), `la letra ${i} quedó fuera de su manzana`))
  // Con lugar de sobra nadie se mueve del medio.
  const anchas = [0, 1].map((i) => ({ anillo: rectangulo(i * 100, 0, 90, 90), ancho: 32, alto: 32, signo: 0 }))
  assert.deepEqual(acomodarLetras(anchas), [[45, 45], [145, 45]])
})

test('la letra de una manzana en «L» cae adentro de la manzana, no en la calle', () => {
  // La «W» del territorio 22: el promedio de sus esquinas queda en el hueco de la L.
  const ele = [[0, 0], [20, 0], [20, 130], [160, 130], [160, 150], [0, 150]]
  const [p] = acomodarLetras([{ anillo: ele, ancho: 32, alto: 32, signo: 0 }])
  const promedio = [ele.reduce((a, q) => a + q[0], 0) / 6, ele.reduce((a, q) => a + q[1], 0) / 6]
  assert.equal(adentro(promedio, ele), false, 'la prueba no prueba nada si el promedio cae adentro')
  assert.ok(adentro(p, ele))
})

test('con «Muy grande» (48 px), las letras que se pisan vuelven a su piso de 32 px antes de soltar el signo', () => {
  const con = (lado, signo) => (m) => ({ ...m, ancho: signo && m.conSigno ? lado + (lado * 26) / 32 : lado, alto: lado, signo: signo && m.conSigno ? (lado * 26) / 32 : 0 })
  // Nueve manzanas de 50 × 36 px: a 48 px no entran ni corriéndolas; a 32, con signo y todo, sí.
  const base = Array.from({ length: 9 }, (_, i) => ({ anillo: rectangulo(10 + (i % 3) * 50, 10 + Math.floor(i / 3) * 36, 50, 36), conSigno: i === 4 }))
  let midio = 0
  const r = despejarLetras(base.map(con(48, true)), () => (midio++, base.map(con(32, true))))
  assert.equal(r.juntas, true)
  assert.equal(midio, 1)
  assert.deepEqual([...r.sinSigno], [], 'a 32 px no hace falta soltar el signo')
  assert.deepEqual(letrasEncimadas(cajas(base.map(con(32, true)), r.lugares), new Set(), AIRE_ENTRE_LETRAS_PX), [])
  // Si no se pisan, no se toca nada (ni se mide de nuevo).
  const lejos = [0, 1].map((i) => ({ anillo: rectangulo(i * 200, 0, 150, 150), ancho: 48, alto: 48, signo: 0 }))
  const quieto = despejarLetras(lejos, () => assert.fail('no hacía falta medir'))
  assert.equal(quieto.juntas, false)
  assert.equal(quieto.sinSigno.size, 0)
  const css = leer('src/styles/vista-hermano.css')
  assert.match(css, /\.vh \.letrasJuntas \.etiquetaMz \{ min-width: 32px; height: 32px; font-size: 16px; \}/)
})

test('la letra nunca baja de 32 px con letra de 16, ni se esconde, con o sin signo', () => {
  const css = leer('src/styles/vista-hermano.css')
  const letra = css.match(/\.vh \.etiquetaMz \{[^}]+\}/)[0]
  assert.match(letra, /min-width: calc\(var\(--t-label\) \* 2\)/)
  assert.match(letra, /[^-]height: calc\(var\(--t-label\) \* 2\)/)
  assert.match(css, /\.vh \.etiquetaMz \.etiquetaSigno \{[^}]*font-size: var\(--t-label\)/)
  // Soltar el signo es lo único que hace `.sinSigno`.
  assert.match(css, /\.vh \.etiquetaMz\.sinSigno \.etiquetaSigno \{ display: none; \}/)
  assert.doesNotMatch(css.match(/\.vh \.etiquetaMz\.sinSigno \{[^}]+\}/)[0], /display|font-size|width|height|transform/)
  // El signo va al lado de la letra, en la misma píldora: nunca apilado.
  assert.match(letra, /display: inline-flex/)
  assert.doesNotMatch(letra, /flex-direction: column/)
  const pagina = leer('src/pages/PredicacionPage.tsx')
  assert.equal(/function ponerZoom\(m: L\.Map\) \{[\s\S]{0,400}cuidarLetras\(m\)/.test(pagina), true)
  // Cada letra lleva su manzana, para poder correrla adentro.
  assert.equal(pagina.split('anillo,\n').length - 1, 2)
})

// ---------------------------------------------------------------- D7
test('D7: la leyenda nombra solo los estados que se ven, con las palabras de la barra', () => {
  const r = (lados, estados) => resumirManzana(lados, estados)
  const todo = [
    r(['a', 'b'], { a: 'recorrido', b: 'recorrido' }),
    r(['c', 'd'], { c: 'recorrido' }),
    r(['e', 'f'], {}),
    r(['g', 'h'], { g: 'no_accesible', h: 'recorrido' }),
    r(['i'], { i: 'revisitar' }),
  ]
  assert.deepEqual(estadosALaVista(todo), ['recorrida', 'empezada', 'sin_marcar', 'no_se_pudo', 'revisitar'])
  assert.deepEqual(estadosALaVista(todo.slice(0, 1)), ['recorrida'])
  assert.deepEqual(estadosALaVista([]), [])
  // Una cuadra «no se pudo» en una manzana apenas empezada se ve (trazo de puntos): se explica.
  assert.deepEqual(estadosALaVista([r(['a', 'b', 'c'], { a: 'no_accesible' })]), ['empezada', 'no_se_pudo'])
  const barra = leer('src/lib/marcadoFacil.ts')
  for (const texto of ['Recorrida', 'No se pudo', 'Volver a pasar']) {
    assert.ok(LEYENDA_DE_ESTADOS.some((e) => e.texto === texto))
    assert.match(barra, new RegExp(`texto: '${texto}'`))
  }
  // Nunca solo color: los dos estados «aparte» llevan su signo escrito.
  assert.equal(LEYENDA_DE_ESTADOS.find((e) => e.clave === 'no_se_pudo').signo, '✕')
  assert.equal(LEYENDA_DE_ESTADOS.find((e) => e.clave === 'revisitar').signo, '↻')
})

test('D7: el mapa grande y la pestaña usan la misma leyenda, de 16 px o más y con la muestra del color del mapa', () => {
  const pagina = leer('src/pages/PredicacionPage.tsx')
  assert.equal(pagina.includes("'En verde, lo que ya se recorrió.'"), false, 'la frase del verde ya no va: la reemplaza la leyenda')
  assert.equal(pagina.includes('<LeyendaDeEstados claves={estadosEnElMapa} className="sobrePie" />'), true)
  assert.equal(pagina.includes('<LeyendaDeEstados claves={estadosEnElMapa} />'), true)
  const css = leer('src/styles/vista-hermano.css')
  assert.match(css, /\.vh \.leyenda \{[^}]*font-size: var\(--t-label\)/)
  // Los mismos rellenos y trazos que pinta() y estiloTrazo usan en el mapa.
  assert.match(css, /\.vh \.punto\.recorrida \{ background: #8fe0b6; border: 2px solid #0f6b47; \}/)
  assert.match(css, /\.vh \.punto\.empezada \{ background: #ffd79a;/)
  assert.match(css, /\.vh \.punto\.sin_marcar \{ background: #e4e8ec;/)
  assert.match(css, /\.vh \.punto\.no_se_pudo \{ background: #f1c2c2; border: 2px dotted #8a2b2b;/)
  assert.match(css, /\.vh \.punto\.revisitar \{ background: #b9d4f5; border: 2px dashed #1d4f8f;/)
  for (const [relleno] of [['#8fe0b6'], ['#ffd79a'], ['#e4e8ec'], ['#f1c2c2'], ['#b9d4f5']]) assert.ok(pagina.includes(`'${relleno}'`), relleno)
})
