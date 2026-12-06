// Las dos líneas de cada cuadra, con geometrías REALES.
//
// 1. La que se DIBUJA (src/lib/bordeCuadra.ts): una sola línea por lado, sobre
//    el borde de la manzana, medio grosor hacia adentro, con las esquinas
//    cerradas. Son los tests del final («una sola línea por lado…»).
// 2. La que usa el TOQUE para elegir (src/lib/trazoCuadra.ts): corrida en
//    paralelo unos metros hacia adentro. Hasta diciembre de 2026 también se
//    dibujaba (más el marco de la manzana: dos líneas por lado).
//
// Las geometrías: un recorte de la copia de
// solo lectura de la base (tests/fixtures/trazo-cuadra-manzanas.json, sacado
// de docs/mapas-hermano-2026-12/datos/). Si la copia entera está a mano, el
// último test la recorre completa.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { trazoCuadra, trazoDeLado, corridaDeManzana, medirTrazo, CORRIDA_MAX_M } from '../src/lib/trazoCuadra.ts'
import { ladoSobreElBorde, marcoDeManzana, bordeDeLado } from '../src/lib/bordeCuadra.ts'
import { grosorTrazo, metrosPorPixel } from '../src/lib/estiloTrazo.ts'
import { puntoEnPoligono } from '../src/lib/elegirCuadra.ts'

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/trazo-cuadra-manzanas.json', import.meta.url), 'utf8'))
const ll = (c) => [c[1], c[0]]
const manzana = (t, label) => {
  const m = fixture.manzanas.find((x) => x.territorio === t && x.label === label)
  assert.ok(m, `falta la manzana ${t}/${label} en el recorte`)
  return { ...m, ring: m.anillo.map(ll), lados: m.lados.map((l) => ({ ...l, pts: l.linea.map(ll) })) }
}
const todas = () => fixture.manzanas.map((m) => manzana(m.territorio, m.label))

// Metros en un plano local (alcanza para comparar puntos de una manzana).
const KX = Math.cos((31.54 * Math.PI) / 180) * 111320, KY = 110540
const metros = (a, b) => Math.hypot((a[1] - b[1]) * KX, (a[0] - b[0]) * KY)
const largo = (pts) => pts.reduce((t, p, i) => (i ? t + metros(pts[i - 1], p) : 0), 0)
const adentro = (p, ring) => puntoEnPoligono({ x: p[1], y: p[0] }, ring.map(([la, ln]) => ({ x: ln, y: la })))

// El pintado viejo, para mostrar qué se arregla (réplica de haciaAdentro).
function haciaAdentro(punto, centro) {
  const d = Math.hypot((centro[1] - punto[1]) * Math.cos((punto[0] * Math.PI) / 180) * 111320, (centro[0] - punto[0]) * 110540)
  const k = d ? Math.min(9 / d, 0.35) : 0
  return [punto[0] + (centro[0] - punto[0]) * k, punto[1] + (centro[1] - punto[1]) * k]
}

test('cuadra paralela: la misma distancia al borde de punta a punta, sin V', () => {
  // En el territorio 14 (43 cuadras marcadas) el pintado viejo inclina y quiebra.
  let peorViejo = { inclinacion: 0, quiebre: 0 }
  for (const m of todas().filter((x) => x.territorio === '14')) {
    const corrida = corridaDeManzana(m.ring)
    for (const l of m.lados) {
      const viejo = medirTrazo(m.ring, l.pts, l.pts.map((p) => haciaAdentro(p, [m.lat, m.lng])))
      peorViejo = { inclinacion: Math.max(peorViejo.inclinacion, viejo.inclinacion), quiebre: Math.max(peorViejo.quiebre, viejo.quiebre) }
      const t = trazoCuadra(m.ring, l.pts, corrida)
      const nuevo = medirTrazo(m.ring, l.pts, t.linea)
      assert.ok(nuevo.inclinacion < 0.3, `14/${m.label} cuadra ${l.orden}: inclinada ${nuevo.inclinacion} m`)
      assert.ok(nuevo.quiebre < 0.5, `14/${m.label} cuadra ${l.orden}: quebrada ${nuevo.quiebre} m`)
      for (const s of nuevo.separaciones) assert.ok(Math.abs(s - t.metros) < 0.5, `14/${m.label} cuadra ${l.orden}: separación ${s} m, corrida ${t.metros} m`)
    }
  }
  // El caso existía: si el viejo no fallaba acá, el test no probaría nada.
  assert.ok(peorViejo.inclinacion > 2 && peorViejo.quiebre > 1, JSON.stringify(peorViejo))
})

test('una cuadra con nodos intermedios sale recta (no sigue la V del pintado viejo)', () => {
  const casos = todas().flatMap((m) => m.lados.filter((l) => l.pts.length >= 4).map((l) => ({ m, l })))
  assert.ok(casos.length >= 10)
  for (const { m, l } of casos) {
    const t = trazoCuadra(m.ring, l.pts)
    const medida = medirTrazo(m.ring, l.pts, t.linea)
    assert.ok(medida.quiebre < 0.5, `${m.territorio}/${m.label} cuadra ${l.orden}: ${medida.quiebre}`)
  }
})

test('esquina en L: en la esquina hacia adentro las dos cuadras se juntan', () => {
  // 1/f es una manzana en L de verdad (territorio 1, con cuadras marcadas).
  const m = manzana('1', 'f')
  const corrida = corridaDeManzana(m.ring)
  assert.equal(corrida, CORRIDA_MAX_M)
  const trazos = m.lados.map((l) => trazoCuadra(m.ring, l.pts, corrida))
  // Sentido del anillo, para saber qué esquina es hacia adentro (la de 270°).
  const xy = ([la, ln]) => [ln * KX, la * KY]
  const r = m.ring.map(xy)
  const sentido = Math.sign(r.reduce((a, p, i) => a + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0))
  let esquinas = 0, haciaAdentro_ = 0
  for (let i = 0; i < m.lados.length; i++) {
    const j = (i + 1) % m.lados.length
    const a = m.lados[i].pts, b = m.lados[j].pts
    if (metros(a[a.length - 1], b[0]) > 0.2) continue
    esquinas++
    const [p0, c, p1] = [xy(a[a.length - 2]), xy(a[a.length - 1]), xy(b[1])]
    const giro = (c[0] - p0[0]) * (p1[1] - c[1]) - (c[1] - p0[1]) * (p1[0] - c[0])
    // Recorriendo el anillo, la cuadra j sigue a la i (o al revés): se mira el giro.
    if (Math.sign(giro) === -sentido) haciaAdentro_++
    const fin = trazos[i].linea.at(-1), inicio = trazos[j].linea[0]
    assert.ok(metros(fin, inicio) <= 0.5, `1/f: entre la cuadra ${i} y la ${j} quedan ${metros(fin, inicio).toFixed(2)} m`)
  }
  assert.equal(esquinas, m.lados.length)
  assert.equal(haciaAdentro_, 1, '1/f es una L: una sola esquina hacia adentro')
  for (const t of trazos) for (const p of t.linea) assert.ok(adentro(p, m.ring), '1/f: un punto afuera')
})

test('lado de 14 m: se achica la corrida en vez de deformar la cuadra', () => {
  // 59/s, cuadra 1: 12,6 m entre dos esquinas casi rectas. Con 7 m de
  // corrida las dos esquinas se la comen enteras.
  for (const [t, label, orden, achica] of [['59', 's', 1, true], ['14', 'a', 3, false]]) {
    const m = manzana(t, label)
    const l = m.lados.find((x) => x.orden === orden)
    assert.ok(l.largo_m < 15)
    const r = trazoCuadra(m.ring, l.pts)
    // 14/a es una ochava de 13,85 m con esquinas abiertas: ahí 7 m entran.
    if (achica) assert.ok(r.metros < CORRIDA_MAX_M && r.metros >= 1, `${t}/${label}: corrida ${r.metros}`)
    else assert.equal(r.metros, CORRIDA_MAX_M)
    assert.ok(largo(r.linea) >= 0.4 * l.largo_m, `${t}/${label}: quedó de ${largo(r.linea).toFixed(1)} m`)
    const medida = medirTrazo(m.ring, l.pts, r.linea)
    assert.equal(medida.afuera, 0)
    assert.ok(medida.inclinacion < 0.3 && medida.quiebre < 0.3, JSON.stringify(medida))
    // Las otras cuadras de la manzana conservan los 7 m: no se achica todo.
    const otras = m.lados.filter((x) => x.orden !== orden && x.largo_m > 40)
    assert.ok(otras.length >= 2)
    for (const otro of otras) assert.equal(trazoCuadra(m.ring, otro.pts).metros, CORRIDA_MAX_M, `${t}/${label} cuadra ${otro.orden}`)
  }
})

test('manzana triangular: las tres cuadras adentro, parejas y sin cruzarse', () => {
  const m = manzana('59', 'e')
  assert.equal(m.lados.length, 3)
  const trazos = m.lados.map((l) => trazoCuadra(m.ring, l.pts))
  trazos.forEach((t, i) => {
    const medida = medirTrazo(m.ring, m.lados[i].pts, t.linea)
    assert.equal(medida.afuera, 0, `cuadra ${i} afuera`)
    assert.ok(medida.quiebre < 0.5 && medida.inclinacion < 0.5, `cuadra ${i}: ${JSON.stringify(medida)}`)
    assert.ok(t.metros > 0)
    for (const p of t.linea) assert.ok(adentro(p, m.ring))
  })
  // En los ángulos agudos las puntas se recortan hasta encontrarse (con el
  // margen de medio metro que se deja contra el borde: < 1 m, un píxel a zoom 17).
  for (let i = 0; i < 3; i++) {
    const a = trazos[i].linea, b = trazos[(i + 1) % 3].linea
    assert.ok(metros(a.at(-1), b[0]) <= 1, `esquina ${i}: ${metros(a.at(-1), b[0]).toFixed(2)} m`)
  }
})

test('nunca fuera del polígono, ni pegada al borde, en ninguna manzana del recorte', () => {
  let cuadras = 0
  for (const m of todas()) {
    const corrida = corridaDeManzana(m.ring)
    for (const l of m.lados) {
      cuadras++
      const t = trazoCuadra(m.ring, l.pts, corrida)
      const medida = medirTrazo(m.ring, l.pts, t.linea)
      const nombre = `${m.territorio}/${m.label} cuadra ${l.orden}`
      assert.equal(medida.afuera, 0, `${nombre} sale ${medida.afuera} m`)
      assert.ok(t.metros > 0, `${nombre}: quedó sobre el borde`)
      for (const p of t.linea) assert.ok(adentro(p, m.ring), `${nombre}: punto afuera`)
      assert.ok(Math.min(...medida.separaciones) >= 0.6 * t.metros, `${nombre}: pegada al borde`)
    }
  }
  assert.ok(cuadras > 150)
})

test('casos rotos del dibujo (pico, sliver) no rompen nada', () => {
  // 73/e tiene un pico de 8 m pegado a una esquina; 60/h, un sliver.
  for (const [t, label] of [['73', 'e'], ['60', 'h']]) {
    const m = manzana(t, label)
    for (const l of m.lados) {
      const r = trazoCuadra(m.ring, l.pts)
      assert.equal(medirTrazo(m.ring, l.pts, r.linea).afuera, 0, `${t}/${label} ${l.orden}`)
    }
  }
  // Entradas sin forma: devuelve la línea tal cual, sin corrida.
  assert.deepEqual(trazoCuadra([[0, 0], [0, 1]], [[0, 0], [0, 1]]), { linea: [[0, 0], [0, 1]], metros: 0 })
  assert.deepEqual(trazoCuadra(manzana('14', 'a').ring, [[-31.5, -68.5]]).metros, 0)
})

test('caso B8: la d y la e del territorio 14 comparten borde y se dibujan una de cada lado', () => {
  const d = manzana('14', 'd'), e = manzana('14', 'e')
  const ld = d.lados.find((l) => l.orden === 0), le = e.lados.find((l) => l.orden === 2)
  const td = trazoCuadra(d.ring, ld.pts).linea, te = trazoCuadra(e.ring, le.pts).linea
  for (const p of td) assert.ok(adentro(p, d.ring) && !adentro(p, e.ring))
  for (const p of te) assert.ok(adentro(p, e.ring) && !adentro(p, d.ring))
  // Separadas por las dos corridas (antes, en el formulario, una encima de la otra).
  const medio = (pts) => pts[Math.floor(pts.length / 2)]
  assert.ok(metros(medio(td), medio(te)) > 10)
})

test('con GeoJSON: devuelve [lat, lng] y la segunda vez la misma línea (no recalcula)', () => {
  const m = fixture.manzanas.find((x) => x.territorio === '14' && x.label === 'a')
  const poligono = { type: 'Polygon', coordinates: [m.anillo] }
  const linea = { type: 'LineString', coordinates: m.lados[0].linea }
  const a = trazoDeLado(poligono, linea)
  assert.ok(a[0][0] < -31 && a[0][1] < -68, 'no vino en [lat, lng]')
  assert.equal(trazoDeLado(poligono, linea), a)
  // Otra manzana con la misma línea (redibujo): se recalcula.
  assert.notEqual(trazoDeLado({ ...poligono }, linea), a)
})

// ------------------------------------------------- una sola línea por lado

// Medio grosor de una cuadra marcada, en metros, con el territorio entero
// (zoom 16), a media distancia (17,5) y de cerca (19): lo que pide el dibujo.
const CORRIDAS = [16, 17.5, 19].map((z) => (grosorTrazo(z, 'recorrido') / 2) * metrosPorPixel(z, -31.54))
const xyDe = ([la, ln]) => [ln * KX, la * KY]
function distanciaAlBorde(p, ring) {
  const q = xyDe(p), r = ring.map(xyDe)
  let d = Infinity
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]
    const abx = b[0] - a[0], aby = b[1] - a[1], l2 = abx * abx + aby * aby
    const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * abx + (q[1] - a[1]) * aby) / l2)) : 0
    d = Math.min(d, Math.hypot(q[0] - a[0] - abx * t, q[1] - a[1] - aby * t))
  }
  return d
}
/** Puntos a lo largo de una línea, cada medio metro. */
function muestras(linea) {
  const r = []
  for (let i = 1; i < linea.length; i++) {
    const n = Math.max(1, Math.ceil(metros(linea[i - 1], linea[i]) / 0.5))
    for (let k = i === 1 ? 0 : 1; k <= n; k++) r.push([linea[i - 1][0] + ((linea[i][0] - linea[i - 1][0]) * k) / n, linea[i - 1][1] + ((linea[i][1] - linea[i - 1][1]) * k) / n])
  }
  return r
}
/** Las invariantes del dibujo nuevo para una manzana. Devuelve cuántas esquinas miró. */
function revisarBorde(nombre, ring, lados, corrida, mal) {
  const lineas = lados.map((pts) => ladoSobreElBorde(ring, pts, corrida))
  lineas.forEach((linea, i) => {
    if (linea.length < 2) mal.cortas.push(`${nombre} cuadra ${i}`)
    // Nunca fuera de su manzana: el trazo va de la línea medio grosor para
    // cada lado, así que con la línea adentro no sale más que medio grosor.
    for (const p of muestras(linea)) if (!adentro(p, ring) && distanciaAlBorde(p, ring) > 0.02) { mal.afuera.push(`${nombre} cuadra ${i}`); break }
    // Y va SOBRE el borde, no unos metros adentro como antes.
    const lejos = Math.max(...linea.map((p) => distanciaAlBorde(p, ring)))
    if (lejos > 4 * corrida + 0.3) mal.lejos.push(`${nombre} cuadra ${i}: ${lejos.toFixed(2)} m`)
  })
  let esquinas = 0
  for (let i = 0; i < lados.length; i++) for (let j = i + 1; j < lados.length; j++) {
    for (const [pa, ta] of [[lados[i][0], lineas[i][0]], [lados[i].at(-1), lineas[i].at(-1)]]) {
      for (const [pb, tb] of [[lados[j][0], lineas[j][0]], [lados[j].at(-1), lineas[j].at(-1)]]) {
        if (metros(pa, pb) > 0.05) continue
        esquinas++
        // Las dos cuadras de una esquina terminan en el mismo punto.
        if (metros(ta, tb) > 0.5) mal.abiertas.push(`${nombre} cuadras ${i} y ${j}: ${metros(ta, tb).toFixed(2)} m`)
      }
    }
  }
  return esquinas
}
const sinFallas = () => ({ cortas: [], afuera: [], lejos: [], abiertas: [] })

test('una sola línea por lado: las cuadras vecinas terminan en el mismo punto y ninguna sale de su manzana', () => {
  let esquinas = 0, cuadras = 0
  for (const corrida of CORRIDAS) {
    const mal = sinFallas()
    for (const m of todas()) {
      cuadras += m.lados.length
      esquinas += revisarBorde(`${m.territorio}/${m.label}`, m.ring, m.lados.map((l) => l.pts), corrida, mal)
    }
    assert.deepEqual(mal, sinFallas(), `con ${corrida.toFixed(2)} m de corrida`)
  }
  assert.ok(cuadras > 450 && esquinas > 400, `${cuadras} cuadras, ${esquinas} esquinas`)
})

test('una manzana recorrida entera se ve como un cuadrado cerrado', () => {
  // 14/c: cuatro cuadras, las cuatro recorridas. Cada punta coincide con la
  // de la cuadra vecina (0 m: salen del mismo marco, no de cuatro cálculos).
  const m = manzana('14', 'c')
  assert.equal(m.lados.length, 4)
  for (const corrida of CORRIDAS) {
    const lineas = m.lados.map((l) => ladoSobreElBorde(m.ring, l.pts, corrida))
    const puntas = lineas.flatMap((l) => [l[0], l.at(-1)])
    for (const p of puntas) assert.equal(puntas.filter((q) => metros(p, q) < 1e-6).length, 2, 'cada esquina, dos puntas en el mismo lugar')
    // El largo dibujado es casi el del borde: no quedan huecos ni colas.
    const dibujado = lineas.reduce((t, l) => t + largo(l), 0)
    const borde = largo([...m.ring.slice(0, -1), m.ring[0]])
    assert.ok(dibujado <= borde && dibujado > borde - 8 * corrida - 0.5, `${dibujado.toFixed(1)} de ${borde.toFixed(1)} m`)
    // Y es el marco de la manzana corrido: los mismos puntos.
    const marco = marcoDeManzana(m.ring, corrida)
    assert.ok(metros(marco[0], marco.at(-1)) < 1e-9, 'el marco viene cerrado')
    for (const p of puntas) assert.ok(marco.some((q) => metros(p, q) < 1e-6), 'la punta es un vértice del marco')
  }
})

test('la cuadra marcada queda a medio grosor del borde: el canto de afuera, sobre el borde', () => {
  const m = manzana('14', 'c')
  for (const corrida of CORRIDAS) {
    for (const l of m.lados) {
      for (const p of muestras(ladoSobreElBorde(m.ring, l.pts, corrida))) {
        const d = distanciaAlBorde(p, m.ring)
        assert.ok(Math.abs(d - corrida) < 0.05, `a ${d.toFixed(2)} m del borde, corrida ${corrida.toFixed(2)}`)
      }
    }
  }
  // Sin corrida es la cuadra tal como se guardó.
  const l = m.lados[0]
  ladoSobreElBorde(m.ring, l.pts, 0).forEach((p, i) => assert.ok(metros(p, l.pts[i]) < 0.01))
})

test('caso B8, dibujo nuevo: la d y la e comparten borde y cada cuadra queda de su lado, pegadas', () => {
  const d = manzana('14', 'd'), e = manzana('14', 'e')
  const ld = d.lados.find((l) => l.orden === 0), le = e.lados.find((l) => l.orden === 2)
  for (const corrida of CORRIDAS) {
    const td = ladoSobreElBorde(d.ring, ld.pts, corrida), te = ladoSobreElBorde(e.ring, le.pts, corrida)
    for (const p of muestras(td)) assert.ok(adentro(p, d.ring) && !adentro(p, e.ring))
    for (const p of muestras(te)) assert.ok(adentro(p, e.ring) && !adentro(p, d.ring))
    // Antes las separaban dos corridas de 7 m (una vía de tren). Ahora, medio
    // grosor cada una: los dos trazos se tocan sobre el eje y no se pisan.
    const medio = (pts) => { const ms = muestras(pts); return ms[Math.floor(ms.length / 2)] }
    const separadas = metros(medio(td), medio(te))
    assert.ok(separadas > 1.6 * corrida && separadas < 2.6 * corrida + 1, `${separadas.toFixed(2)} m con corrida ${corrida.toFixed(2)}`)
  }
})

test('lo que se dibuja y lo que se toca es la misma cuadra', () => {
  // El toque elige la cuadra cuya línea corrida (trazoCuadra) está más cerca.
  // El medio de cada cuadra DIBUJADA tiene que caer en esa misma cuadra.
  let miradas = 0
  for (const m of todas().filter((x) => x.territorio === '14' || x.territorio === '59')) {
    const toque = m.lados.map((l) => trazoCuadra(m.ring, l.pts).linea)
    m.lados.forEach((l, i) => {
      if (l.largo_m < 12) return // una ochava: el medio queda a un paso de las dos vecinas
      const ms = muestras(ladoSobreElBorde(m.ring, l.pts, CORRIDAS[1]))
      const p = ms[Math.floor(ms.length / 2)]
      const d = toque.map((linea) => Math.min(...muestras(linea).map((q) => metros(p, q))))
      assert.equal(d.indexOf(Math.min(...d)), i, `${m.territorio}/${m.label} cuadra ${l.orden}`)
      miradas++
    })
  }
  assert.ok(miradas > 100)
})

test('borde con GeoJSON: una función de la corrida, en [lat, lng], que no recalcula la cuadra', () => {
  const m = fixture.manzanas.find((x) => x.territorio === '14' && x.label === 'a')
  const poligono = { type: 'Polygon', coordinates: [m.anillo] }
  const linea = { type: 'LineString', coordinates: m.lados[0].linea }
  const borde = bordeDeLado(poligono, linea)
  const fina = borde(0.5), gruesa = borde(3)
  assert.ok(fina[0][0] < -31 && fina[0][1] < -68, 'no vino en [lat, lng]')
  const ring = m.anillo.map(ll)
  assert.ok(distanciaAlBorde(gruesa[0], ring) > distanciaAlBorde(fina[0], ring), 'más corrida, más adentro')
  assert.deepEqual(bordeDeLado(poligono, linea)(0.5), fina)
  // Casos rotos: sin forma, o una cuadra que no está sobre su manzana, se
  // dibuja como vino en lugar de inventar.
  assert.deepEqual(ladoSobreElBorde([[0, 0], [0, 1]], [[0, 0], [0, 1]], 2), [[0, 0], [0, 1]])
  assert.deepEqual(ladoSobreElBorde(ring, [[-31.5, -68.5], [-31.5, -68.49]], 2), [[-31.5, -68.5], [-31.5, -68.49]])
  for (const [t, label] of [['73', 'e'], ['60', 'h'], ['1', 'f'], ['59', 'e']]) {
    const rota = manzana(t, label)
    for (const l of rota.lados) for (const p of ladoSobreElBorde(rota.ring, l.pts, 3)) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]))
  }
})

const copia = process.env.TRAZO_DATOS || path.resolve(import.meta.dirname, '../docs/mapas-hermano-2026-12/datos')
const hayCopia = fs.existsSync(path.join(copia, 'manzanas.geojson')) && fs.existsSync(path.join(copia, 'lados.geojson'))

test('la copia entera de la base: 0 afuera, 0 quebradas, 0 inclinadas', { skip: !hayCopia && 'sin la copia de docs/mapas-hermano-2026-12/datos (TRAZO_DATOS)' }, () => {
  const leer = (n) => JSON.parse(fs.readFileSync(path.join(copia, n), 'utf8')).features
  const lados = new Map()
  for (const f of leer('lados.geojson')) {
    if (!lados.has(f.properties.manzana_id)) lados.set(f.properties.manzana_id, [])
    lados.get(f.properties.manzana_id).push(f)
  }
  const mal = { afuera: 0, quebradas: 0, inclinadas: 0, sobreElBorde: 0 }
  let n = 0
  for (const mz of leer('manzanas.geojson')) {
    const ring = mz.geometry.coordinates[0].map(ll)
    for (const f of lados.get(mz.id) || []) {
      n++
      const lado = f.geometry.coordinates.map(ll)
      const t = trazoCuadra(ring, lado)
      const m = medirTrazo(ring, lado, t.linea)
      if (m.afuera > 0.05) mal.afuera++
      if (m.quiebre > 1) mal.quebradas++
      if (m.inclinacion > 2) mal.inclinadas++
      if (!t.metros) mal.sobreElBorde++
    }
  }
  assert.ok(n > 3000)
  assert.deepEqual(mal, { afuera: 0, quebradas: 0, inclinadas: 0, sobreElBorde: 0 })
})

test('la copia entera de la base, dibujo nuevo: 0 esquinas abiertas, 0 cuadras fuera de su manzana', { skip: !hayCopia && 'sin la copia de docs/mapas-hermano-2026-12/datos (TRAZO_DATOS)' }, () => {
  const leer = (n) => JSON.parse(fs.readFileSync(path.join(copia, n), 'utf8')).features
  const lados = new Map()
  for (const f of leer('lados.geojson')) {
    if (!lados.has(f.properties.manzana_id)) lados.set(f.properties.manzana_id, [])
    lados.get(f.properties.manzana_id).push(f.geometry.coordinates.map(ll))
  }
  let esquinas = 0
  for (const corrida of CORRIDAS) {
    const mal = sinFallas()
    for (const mz of leer('manzanas.geojson')) {
      esquinas += revisarBorde(mz.id, mz.geometry.coordinates[0].map(ll), lados.get(mz.id) || [], corrida, mal)
    }
    assert.deepEqual(mal, sinFallas(), `con ${corrida.toFixed(2)} m de corrida`)
  }
  assert.ok(esquinas > 8000)
})
