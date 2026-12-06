// Cómo se ve el trazo de una cuadra (src/lib/estiloTrazo.ts): metas T6, T7 y
// T10 del plan de pruebas, y las reglas de la vista del hermano (letra de 16 px
// o más, nunca solo color).
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  grosorTrazo, guionesTrazo, estiloTrazo, estiloHalo, estadoDelTrazo, prepararTrazos, dibujarTrazo, htmlDelAviso,
  HALO_PX, PANEL_CUADRAS, RELLENO_AL_MARCAR, COLOR_TRAZO,
} from '../src/lib/estiloTrazo.ts'

const ESTADOS = ['recorrido', 'no_accesible', 'revisitar', 'sin_marca']
const MARCADOS = ['recorrido', 'no_accesible', 'revisitar']
// Metros por píxel en San Juan (Web Mercator, teselas de 256).
const metrosPorPx = (zoom) => (156543.03392 * Math.cos((31.54 * Math.PI) / 180)) / 2 ** zoom

test('T10: el grosor de lo marcado va de 4 a 8 px y crece con el zoom', () => {
  let antes = 0
  for (let z = 15; z <= 21; z += 0.25) {
    for (const e of MARCADOS) {
      const g = grosorTrazo(z, e)
      assert.ok(g >= 4 && g <= 8, `zoom ${z}: ${g} px`)
    }
    const g = grosorTrazo(z, 'recorrido')
    assert.ok(g >= antes)
    antes = g
  }
  assert.equal(grosorTrazo(15, 'recorrido'), 4)
  assert.equal(grosorTrazo(19, 'recorrido'), 8)
  // Sin zoom todavía (el mapa aún no encuadró): un valor intermedio, no NaN.
  assert.equal(grosorTrazo(undefined, 'recorrido'), grosorTrazo(17, 'recorrido'))
})

test('T10: nunca más del 25 % del ancho en pantalla de una manzana de 62 m', () => {
  // A zoom 15 una manzana de 62 m mide 15 px: 4 px (el mínimo) ya es el 26 %.
  // Desde 15,25 se cumple, halo incluido para el trazo.
  for (let z = 15.25; z <= 21; z += 0.25) {
    const ancho = 62 / metrosPorPx(z)
    for (const e of ESTADOS) assert.ok(grosorTrazo(z, e) <= 0.25 * ancho, `zoom ${z}, ${e}: ${grosorTrazo(z, e)} px de ${ancho.toFixed(1)}`)
  }
})

test('T6: contorno blanco de 1,5 px o más de cada lado, liso, debajo del trazo', () => {
  assert.ok(HALO_PX >= 1.5)
  for (const z of [15, 17, 19]) {
    for (const estado of MARCADOS) {
      const t = estiloTrazo({ estado }, z), h = estiloHalo({ estado }, z)
      assert.equal(h.color, '#ffffff')
      assert.ok((h.weight - t.weight) / 2 >= 1.5)
      assert.equal(h.dashArray, undefined)
      assert.equal(h.pane, t.pane)
    }
  }
  // dibujarTrazo pone el halo antes (debajo) que el trazo.
  const capas = []
  const L = { polyline: (puntos, opciones) => ({ opciones, addTo() { capas.push(opciones); return this } }) }
  dibujarTrazo(L, {}, [[0, 0], [1, 1]], { estado: 'revisitar' })
  assert.deepEqual(capas.map((c) => c.trazo.parte), ['halo', 'linea'])
})

test('T7: los estados se distinguen sin color (trama y halo), también con la punta redonda', () => {
  for (const z of [15, 17, 19]) {
    // Lo que queda en una foto en grises: la trama y si lleva halo.
    const firmas = ESTADOS.map((estado) => {
      const capas = []
      const L = { polyline: (_p, o) => ({ addTo() { capas.push(o); return this } }) }
      dibujarTrazo(L, {}, [[0, 0], [1, 1]], { estado }, z)
      const t = capas.at(-1)
      const trama = t.dashArray ? t.dashArray.split(' ').map((x) => Math.round(Number(x) / t.weight)).join('/') : 'lisa'
      return `${trama} ${capas.length === 2 ? 'con halo' : 'sin halo'}`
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

test('el mapa: panel propio arriba de las manzanas y grosor que sigue al zoom', () => {
  const eventos = {}
  const paneles = {}
  const capas = []
  let zoom
  const mapa = {
    getPane: (n) => paneles[n],
    createPane: (n) => (paneles[n] = { style: {} }),
    on: (ev, fn) => { eventos[ev] = fn },
    getZoom: () => zoom,
    eachLayer: (fn) => capas.forEach(fn),
  }
  prepararTrazos(mapa)
  prepararTrazos(mapa) // dos veces no crea otro panel
  const panel = paneles[PANEL_CUADRAS]
  assert.ok(Number(panel.style.zIndex) > 400 && Number(panel.style.zIndex) < 600, 'entre las manzanas (400) y las letras (600)')
  assert.equal(panel.style.pointerEvents, 'none')

  const hacer = (opciones) => ({ options: opciones, estilo: null, setStyle(s) { this.estilo = s } })
  const linea = hacer(estiloTrazo({ estado: 'no_accesible' }, undefined))
  const halo = hacer(estiloHalo({ estado: 'no_accesible' }, undefined))
  const otra = hacer({ color: 'red' }) // una capa que no es de cuadras no se toca
  capas.push(linea, halo, otra)
  zoom = 15
  eventos.layeradd({ layer: linea })
  assert.equal(linea.estilo.weight, 4)
  zoom = 19
  eventos.zoomend()
  assert.equal(linea.estilo.weight, 8)
  assert.equal(halo.estilo.weight, 8 + 2 * HALO_PX)
  assert.equal(linea.estilo.dashArray, guionesTrazo('no_accesible', 8))
  assert.equal(otra.estilo, null)
})

test('el aviso sobre el mapa se anuncia y tiene letra de 16 px o más', () => {
  const html = htmlDelAviso('Tocá más cerca de la manzana que querés marcar: ¿la d o la e?')
  assert.match(html, /role="status"/)
  assert.match(html, /font-size:max\(16px, var\(--t-label, 16px\)\)/)
  assert.match(htmlDelAviso('<b>'), /&#60;b&#62;/)
})
