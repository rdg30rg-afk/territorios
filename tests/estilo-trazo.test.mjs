// Cómo se ve una cuadra (src/lib/estiloTrazo.ts): metas T6, T7 y T10 del plan
// de pruebas, y las reglas de la vista del hermano (letra de 16 px o más,
// nunca solo color). Desde la limpieza de diciembre es UNA línea por lado,
// sobre el borde de la manzana, fina y sin halo (antes: el marco más un trazo
// de 4 a 8 px con halo, 7 m adentro; el dueño lo vio «muy gordo»).
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  grosorTrazo, guionesTrazo, estiloTrazo, estiloFondoDeTrama, estiloMarco, estadoDelTrazo, prepararTrazos, dibujarTrazo,
  htmlDelAviso, metrosPorPixel, PANEL_CUADRAS, RELLENO_AL_MARCAR, COLOR_TRAZO, COLOR_MARCO,
} from '../src/lib/estiloTrazo.ts'

const ESTADOS = ['recorrido', 'no_accesible', 'revisitar', 'sin_marca']
const MARCADOS = ['recorrido', 'no_accesible', 'revisitar']
// Metros por píxel en San Juan (Web Mercator, teselas de 256).
const metrosPorPx = (zoom) => (156543.03392 * Math.cos((31.54 * Math.PI) / 180)) / 2 ** zoom

test('T10: lo marcado va de 3 px (territorio entero) a 5,5 px (de cerca) y crece con el zoom', () => {
  let antes = 0
  for (let z = 14; z <= 21; z += 0.25) {
    for (const e of MARCADOS) {
      const g = grosorTrazo(z, e)
      assert.ok(g >= 3 && g <= 6, `zoom ${z}: ${g} px`)
    }
    const g = grosorTrazo(z, 'recorrido')
    assert.ok(g >= antes)
    antes = g
  }
  // El territorio entero en un teléfono (zoom 16 a 16,5): fino.
  assert.equal(grosorTrazo(16, 'recorrido'), 3)
  assert.equal(grosorTrazo(16.5, 'recorrido'), 3)
  assert.equal(grosorTrazo(18.5, 'recorrido'), 5)
  assert.equal(grosorTrazo(20, 'recorrido'), 5.5)
  // Antes llegaba a 8 px más 3 de halo: 11 px por cuadra, 22 por calle.
  assert.ok(grosorTrazo(21, 'recorrido') <= 6)
  // Sin zoom todavía (el mapa aún no encuadró): un valor intermedio, no NaN.
  assert.equal(grosorTrazo(undefined, 'recorrido'), grosorTrazo(17, 'recorrido'))
})

test('el lado sin marcar (el marco) va de 1,5 px a 2,5 px: siempre más fino que lo marcado', () => {
  for (let z = 14; z <= 21; z += 0.25) {
    const fino = grosorTrazo(z, 'sin_marca')
    assert.ok(fino >= 1.5 && fino <= 2.5, `zoom ${z}: ${fino} px`)
    // Sin color se distingue igual: lo marcado es al menos el doble de grueso.
    assert.ok(grosorTrazo(z, 'recorrido') >= 2 * fino, `zoom ${z}`)
    assert.equal(estiloMarco(z).weight, fino)
  }
  assert.equal(grosorTrazo(16, 'sin_marca'), 1.5)
  assert.equal(grosorTrazo(19, 'sin_marca'), 2.5)
  const marco = estiloMarco(17)
  assert.equal(marco.color, COLOR_MARCO)
  assert.equal(marco.dashArray, undefined)
  assert.equal(marco.trazo.parte, 'marco')
})

test('T10: nunca más del 25 % del ancho en pantalla de una manzana de 62 m', () => {
  // Ni sumando la cuadra de enfrente (las dos van pegadas sobre el eje).
  for (let z = 15.25; z <= 21; z += 0.25) {
    const ancho = 62 / metrosPorPx(z)
    for (const e of ESTADOS) assert.ok(grosorTrazo(z, e) <= 0.25 * ancho, `zoom ${z}, ${e}: ${grosorTrazo(z, e)} px de ${ancho.toFixed(1)}`)
  }
  for (let z = 16; z <= 21; z += 0.25) assert.ok(2 * grosorTrazo(z, 'recorrido') <= 0.25 * (62 / metrosPorPx(z)), `zoom ${z}`)
})

test('T6: sin halo; solo las tramas llevan un fondo blanco del mismo ancho', () => {
  for (const z of [15, 17, 19]) {
    for (const estado of MARCADOS) {
      const t = estiloTrazo({ estado }, z), f = estiloFondoDeTrama({ estado }, z)
      assert.equal(f.color, '#ffffff')
      // No asoma por los costados: no es un halo, rellena los huecos.
      assert.equal(f.weight, t.weight)
      assert.equal(f.dashArray, undefined)
      assert.equal(f.pane, t.pane)
    }
  }
  const dibujar = (estado) => {
    const capas = []
    const L = { polyline: (puntos, opciones) => ({ opciones, addTo() { capas.push(opciones); return this } }) }
    dibujarTrazo(L, {}, [[0, 0], [1, 1]], { estado })
    return capas.map((c) => c.trazo.parte)
  }
  // Lo liso es UNA sola línea: nada debajo ni al lado.
  assert.deepEqual(dibujar('recorrido'), ['linea'])
  assert.deepEqual(dibujar('sin_marca'), ['linea'])
  // Puntos y rayas: el fondo va antes (debajo) que el trazo.
  assert.deepEqual(dibujar('revisitar'), ['fondo', 'linea'])
  assert.deepEqual(dibujar('no_accesible'), ['fondo', 'linea'])
})

test('la cuadra marcada va medio grosor hacia adentro, en los metros de cada zoom', () => {
  // El canto de afuera queda sobre el borde: no pisa a la cuadra de enfrente.
  const pedidos = []
  const borde = (metros) => { pedidos.push(metros); return [[0, 0], [1, 1]] }
  const capas = []
  const L = { polyline: (puntos, opciones) => ({ opciones, addTo() { capas.push(opciones); return this } }) }
  dibujarTrazo(L, {}, borde, { estado: 'recorrido' }, 18.5, -31.54)
  assert.equal(capas.length, 1)
  assert.equal(capas[0].trazo.borde, borde, 'la línea queda guardada para volver a pedirla al cambiar el zoom')
  assert.ok(Math.abs(pedidos[0] - (5 / 2) * metrosPorPx(18.5)) < 1e-9)
  assert.ok(Math.abs(metrosPorPixel(17, -31.54) - metrosPorPx(17)) < 1e-9)
  // Medio grosor son pocos metros: 3 m con el territorio entero, 1 m de cerca.
  assert.ok((grosorTrazo(16, 'recorrido') / 2) * metrosPorPx(16) < 3.2)
  assert.ok((grosorTrazo(19, 'recorrido') / 2) * metrosPorPx(19) < 1)
})

test('T7: los estados se distinguen sin color (trama y grosor), también con la punta redonda', () => {
  for (const z of [15, 17, 19]) {
    // Lo que queda en una foto en grises: la trama y si es fino o grueso.
    const firmas = ESTADOS.map((estado) => {
      const t = estiloTrazo({ estado }, z)
      const trama = t.dashArray ? t.dashArray.split(' ').map((x) => Math.round(Number(x) / t.weight)).join('/') : 'lisa'
      return `${trama} ${t.weight >= 2 * grosorTrazo(z, 'sin_marca') ? 'gruesa' : 'fina'}`
    })
    assert.equal(new Set(firmas).size, ESTADOS.length, firmas.join(' · '))
    for (const estado of ['no_accesible', 'revisitar']) {
      const t = estiloTrazo({ estado }, z)
      const [guion, hueco] = t.dashArray.split(' ').map(Number)
      // La punta redonda agrega medio grosor a cada lado del guion: tiene que
      // quedar hueco a la vista (al menos un grosor).
      assert.ok(hueco - t.weight >= t.weight, `${estado} a zoom ${z}: hueco ${hueco - t.weight} px`)
      assert.ok(guion + t.weight > 0)
      assert.equal(t.lineCap, 'round')
      assert.equal(t.lineJoin, 'round')
    }
    // Puntos contra rayas: la raya visible es al menos el triple que el punto.
    const punto = Number(estiloTrazo({ estado: 'no_accesible' }, z).dashArray.split(' ')[0]) + grosorTrazo(z, 'no_accesible')
    const raya = Number(estiloTrazo({ estado: 'revisitar' }, z).dashArray.split(' ')[0]) + grosorTrazo(z, 'revisitar')
    assert.ok(raya >= 3 * punto)
  }
  assert.equal(guionesTrazo('recorrido', 6), undefined)
  // Los colores siguen siendo los de siempre: el color suma, no reemplaza.
  assert.deepEqual(COLOR_TRAZO, { recorrido: '#0f6b47', no_accesible: '#8a2b2b', revisitar: '#1d4f8f', sin_marca: '#6a6e77' })
  assert.equal(estadoDelTrazo('sin_dato'), 'sin_marca')
  assert.equal(estadoDelTrazo(undefined), 'sin_marca')
  assert.equal(estadoDelTrazo('revisitar'), 'revisitar')
})

test('T9: al marcar el relleno baja a menos de la mitad', () => {
  assert.ok(RELLENO_AL_MARCAR > 0 && RELLENO_AL_MARCAR <= 0.5)
  // El relleno más fuerte de la vista (0,9) queda en 0,4 o menos.
  assert.ok(0.9 * RELLENO_AL_MARCAR <= 0.41)
})

test('el mapa: panel propio arriba de las manzanas; grosor y corrida siguen al zoom', () => {
  const eventos = {}
  const paneles = {}
  const capas = []
  let zoom
  const mapa = {
    getPane: (n) => paneles[n],
    createPane: (n) => (paneles[n] = { style: {} }),
    on: (ev, fn) => { eventos[ev] = fn },
    getZoom: () => zoom,
    getCenter: () => ({ lat: -31.54, lng: -68.5 }),
    eachLayer: (fn) => capas.forEach(fn),
  }
  prepararTrazos(mapa)
  prepararTrazos(mapa) // dos veces no crea otro panel
  const panel = paneles[PANEL_CUADRAS]
  assert.ok(Number(panel.style.zIndex) > 400 && Number(panel.style.zIndex) < 600, 'entre las manzanas (400) y las letras (600)')
  assert.equal(panel.style.pointerEvents, 'none')

  const hacer = (opciones) => ({ options: opciones, estilo: null, puntos: null, setStyle(s) { this.estilo = s }, setLatLngs(p) { this.puntos = p } })
  const corridas = []
  const borde = (metros) => { corridas.push(metros); return [[metros, 0], [metros, 1]] }
  const linea = hacer(estiloTrazo({ estado: 'no_accesible', borde }, undefined))
  const fondo = hacer(estiloFondoDeTrama({ estado: 'no_accesible', borde }, undefined))
  const marco = hacer(estiloMarco(undefined))
  const otra = hacer({ color: 'red' }) // una capa que no es de cuadras no se toca
  capas.push(linea, fondo, marco, otra)
  zoom = 15
  eventos.layeradd({ layer: linea })
  assert.equal(linea.estilo.weight, 3)
  assert.ok(Math.abs(corridas.at(-1) - 1.5 * metrosPorPx(15)) < 1e-9, 'medio grosor, en metros de ese zoom')
  zoom = 20
  eventos.zoomend()
  assert.equal(linea.estilo.weight, 5.5)
  assert.equal(fondo.estilo.weight, 5.5, 'el fondo de la trama, del mismo ancho')
  assert.equal(linea.estilo.dashArray, guionesTrazo('no_accesible', 5.5))
  assert.ok(Math.abs(linea.puntos[0][0] - 2.75 * metrosPorPx(20)) < 1e-9, 'la línea se volvió a pedir con la corrida nueva')
  assert.deepEqual(fondo.puntos, linea.puntos, 'fondo y trazo, sobre la misma línea')
  // El marco solo cambia de grosor: su línea es el borde del polígono.
  assert.equal(marco.estilo.weight, 2.5)
  assert.equal(marco.puntos, null)
  assert.equal(otra.estilo, null)
})

test('el aviso sobre el mapa se anuncia y tiene letra de 16 px o más', () => {
  const html = htmlDelAviso('Tocá más cerca de la manzana que querés marcar: ¿la d o la e?')
  assert.match(html, /role="status"/)
  assert.match(html, /font-size:max\(16px, var\(--t-label, 16px\)\)/)
  assert.match(htmlDelAviso('<b>'), /&#60;b&#62;/)
})
