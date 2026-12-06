import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DISTANCIA_FUERA_M,
  ESPERA_MAXIMA_MS,
  PRECISION_DEBIL_M,
  anillosDeFormas,
  claseDeLectura,
  crearUbicacion,
  describirUbicacion,
  distanciaAlTerritorio,
  encuadreAlUbicar,
  plataformaDe,
  textoDistancia,
  textoPrecision,
} from '../src/lib/ubicacion.ts'

// navigator.geolocation falso, como el de docs/mapas-hermano-2026-12/04-plan-de-pruebas.md
function geoFalsa() {
  const g = { pedidos: 0, vigilancias: 0, cortes: 0, opciones: [], oyentes: new Map(), errores: new Map(), n: 0 }
  g.watchPosition = (ok, mal, opciones) => {
    g.pedidos++
    g.vigilancias++
    g.opciones.push(opciones)
    const id = ++g.n
    g.oyentes.set(id, ok)
    g.errores.set(id, mal)
    return id
  }
  g.clearWatch = (id) => {
    g.cortes++
    g.oyentes.delete(id)
    g.errores.delete(id)
  }
  g.ponerme = (lat, lng, precision = 8) => {
    for (const ok of [...g.oyentes.values()]) ok({ coords: { latitude: lat, longitude: lng, accuracy: precision } })
  }
  g.fallar = (code) => {
    for (const mal of [...g.errores.values()]) mal?.({ code })
  }
  g.prendidas = () => g.vigilancias - g.cortes
  return g
}

function docFalso() {
  const d = { visibilityState: 'visible', oyentes: new Set() }
  d.addEventListener = (_tipo, fn) => d.oyentes.add(fn)
  d.removeEventListener = (_tipo, fn) => d.oyentes.delete(fn)
  d.ocultar = () => { d.visibilityState = 'hidden'; d.oyentes.forEach((fn) => fn()) }
  d.mostrar = () => { d.visibilityState = 'visible'; d.oyentes.forEach((fn) => fn()) }
  return d
}

function relojFalso() {
  const r = { pendientes: new Map(), n: 0 }
  r.programar = (fn, ms) => { const id = ++r.n; r.pendientes.set(id, { fn, ms }); return id }
  r.cancelar = (id) => r.pendientes.delete(id)
  r.correr = () => { const todos = [...r.pendientes.values()]; r.pendientes.clear(); todos.forEach((t) => t.fn()) }
  return r
}

function armar(extra = {}) {
  const geo = geoFalsa()
  const doc = docFalso()
  const reloj = relojFalso()
  const u = crearUbicacion({ geo, doc, programar: reloj.programar, cancelar: reloj.cancelar, ...extra })
  return { geo, doc, reloj, u }
}

const esperar = () => new Promise((r) => setImmediate(r))

test('U4: crear la ubicación no pide nada; solo el toque abre el permiso', () => {
  const { geo, u } = armar()
  assert.equal(geo.pedidos, 0)
  assert.equal(u.estado().fase, 'apagada')
  u.pedir()
  assert.equal(geo.pedidos, 1)
  assert.equal(u.estado().fase, 'buscando')
  assert.deepEqual(geo.opciones[0], { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 })
})

test('con una lectura queda ubicada y un segundo toque no abre otro seguimiento', () => {
  const { geo, u } = armar()
  let avisos = 0
  u.suscribir(() => avisos++)
  u.pedir()
  geo.ponerme(-31.546059, -68.578975, 8)
  assert.equal(u.estado().fase, 'ubicada')
  assert.deepEqual(u.estado().lectura, { lat: -31.546059, lng: -68.578975, precision: 8 })
  u.pedir()
  assert.equal(geo.vigilancias, 1)
  assert.ok(avisos >= 2)
})

test('B1: permiso negado corta el seguimiento y no vuelve a preguntar solo', () => {
  const { geo, doc, u } = armar()
  u.pedir()
  geo.fallar(1)
  assert.equal(u.estado().fase, 'negada')
  assert.equal(u.vigilando(), false)
  assert.equal(geo.prendidas(), 0)
  doc.ocultar()
  doc.mostrar()
  assert.equal(geo.pedidos, 1, 'al volver a la pantalla no se pregunta de nuevo')
  // «Reintentar» es otro toque: ahí sí.
  u.pedir()
  assert.equal(geo.pedidos, 2)
  assert.equal(u.estado().fase, 'buscando')
})

test('B2: sin lectura a los 20 s dice que no encontró señal; Reintentar arranca de nuevo', () => {
  const { geo, reloj, u } = armar()
  u.pedir()
  assert.equal([...reloj.pendientes.values()][0].ms, ESPERA_MAXIMA_MS)
  reloj.correr()
  assert.equal(u.estado().fase, 'sin-senal')
  assert.equal(u.vigilando(), true, 'sigue escuchando por si aparece')
  u.pedir()
  assert.equal(geo.vigilancias, 2)
  assert.equal(geo.prendidas(), 1, 'nunca dos seguimientos a la vez')
  assert.equal(u.estado().fase, 'buscando')
  geo.ponerme(-31.5, -68.5, 10)
  assert.equal(u.estado().fase, 'ubicada')
})

test('error 2 o 3 sin lectura previa: sin señal; con lectura previa: se queda la última', () => {
  const a = armar()
  a.u.pedir()
  a.geo.fallar(2)
  assert.equal(a.u.estado().fase, 'sin-senal')
  const b = armar()
  b.u.pedir()
  b.geo.ponerme(-31.5, -68.5, 9)
  b.geo.fallar(3)
  assert.equal(b.u.estado().fase, 'ubicada')
})

test('U10: cerrar el mapa corta el GPS (vigilancias - cortes = 0) y olvida la lectura', () => {
  const { geo, reloj, u } = armar()
  u.pedir()
  geo.ponerme(-31.5, -68.5)
  u.detener()
  assert.equal(geo.prendidas(), 0)
  assert.equal(u.estado().fase, 'apagada')
  assert.equal(u.estado().lectura, null)
  assert.equal(reloj.pendientes.size, 0)
  u.destruir()
  u.pedir()
  assert.equal(geo.vigilancias, 1, 'destruida no vuelve a pedir')
})

test('segundo plano: se corta; al volver se retoma solo si el permiso ya está dado', async () => {
  const conPermiso = armar({ permisos: { query: async () => ({ state: 'granted' }) } })
  conPermiso.u.pedir()
  conPermiso.geo.ponerme(-31.5, -68.5)
  conPermiso.doc.ocultar()
  assert.equal(conPermiso.geo.prendidas(), 0)
  conPermiso.doc.mostrar()
  await esperar()
  assert.equal(conPermiso.geo.prendidas(), 1)
  assert.equal(conPermiso.u.vigilando(), true)

  const sinPermiso = armar({ permisos: { query: async () => ({ state: 'prompt' }) } })
  sinPermiso.u.pedir()
  sinPermiso.geo.ponerme(-31.5, -68.5)
  sinPermiso.doc.ocultar()
  sinPermiso.doc.mostrar()
  await esperar()
  assert.equal(sinPermiso.geo.prendidas(), 0, 'no hace aparecer el cartel del sistema sin un toque')
  assert.equal(sinPermiso.u.estado().fase, 'pausada')

  const sinApi = armar()
  sinApi.u.pedir()
  sinApi.doc.ocultar()
  sinApi.doc.mostrar()
  assert.equal(sinApi.u.estado().fase, 'pausada')
  assert.equal(sinApi.geo.prendidas(), 0)
})

test('ocultar la pantalla sin haber tocado el botón no hace nada', () => {
  const { geo, doc } = armar()
  doc.ocultar()
  doc.mostrar()
  assert.equal(geo.pedidos, 0)
  assert.equal(doc.oyentes.size, 0, 'ni siquiera escucha la pantalla')
})

test('sin geolocalización en el navegador: lo dice, no se rompe', () => {
  const u = crearUbicacion({ geo: null, doc: null })
  u.pedir()
  assert.equal(u.estado().fase, 'no-disponible')
})

// ------------------------------------------------------------ distancia

// Una manzana de unos 100 x 100 m cerca del territorio 14, en [lat, lng].
const LAT = -31.5460
const LNG = -68.5790
const DLAT = 100 / 110540
const DLNG = 100 / (111320 * Math.cos((LAT * Math.PI) / 180))
const manzana = [[LAT, LNG], [LAT + DLAT, LNG], [LAT + DLAT, LNG + DLNG], [LAT, LNG + DLNG]]

test('distancia al territorio: 0 adentro, metros reales afuera, null sin dibujo', () => {
  assert.equal(distanciaAlTerritorio([LAT + DLAT / 2, LNG + DLNG / 2], [manzana]), 0)
  const alNorte = distanciaAlTerritorio([LAT + DLAT + 400 / 110540, LNG + DLNG / 2], [manzana])
  assert.ok(Math.abs(alNorte - 400) < 4, `400 m al norte dio ${alNorte}`)
  const alEste = distanciaAlTerritorio([LAT + DLAT / 2, LNG + DLNG * 1.15], [manzana])
  assert.ok(Math.abs(alEste - 15) < 1, `15 m al este dio ${alEste}`)
  assert.equal(distanciaAlTerritorio([LAT, LNG], []), null)
})

test('los anillos salen del GeoJSON de la base ([lng, lat]) y se saltea lo roto', () => {
  const poligono = { type: 'Polygon', coordinates: [manzana.map(([la, ln]) => [ln, la])] }
  const multi = { type: 'MultiPolygon', coordinates: [[manzana.map(([la, ln]) => [ln, la])]] }
  const anillos = anillosDeFormas([
    { geometry_geojson: poligono },
    { geometry_geojson: multi },
    { geometry_geojson: null },
    { geometry_geojson: { type: 'Polygon', coordinates: [[[1, 2]]] } },
    {},
  ])
  assert.equal(anillos.length, 2)
  assert.deepEqual(anillos[0][0], [LAT, LNG])
})

// ------------------------------------------------------------ palabras

test('clase de la lectura: acá, señal débil (> 50 m) y fuera (más de 40 m y más que el error)', () => {
  assert.equal(PRECISION_DEBIL_M, 50)
  assert.equal(DISTANCIA_FUERA_M, 40)
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 8 }, 0), 'aca')
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 8 }, 20), 'aca', 'la calle del borde es estar ahí')
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 80 }, 0), 'debil')
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 8 }, 400), 'fuera')
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 80 }, 60), 'debil', 'con ±80 m, 60 m afuera no es seguro')
  assert.equal(claseDeLectura({ lat: 0, lng: 0, precision: 80 }, 300), 'fuera')
})

test('U11: cada estado se distingue con palabras, no con color', () => {
  const ctx = { distancia: 0, plataforma: 'android' }
  const lectura = (precision) => ({ fase: 'ubicada', lectura: { lat: 0, lng: 0, precision } })
  const vistas = {
    buscando: describirUbicacion({ fase: 'buscando', lectura: null }, ctx),
    aca: describirUbicacion(lectura(8.4), ctx),
    debil: describirUbicacion(lectura(80), ctx),
    fuera: describirUbicacion(lectura(8), { ...ctx, distancia: 347 }),
    negada: describirUbicacion({ fase: 'negada', lectura: null }, ctx),
    sinSenal: describirUbicacion({ fase: 'sin-senal', lectura: null }, ctx),
    pausada: describirUbicacion({ fase: 'pausada', lectura: null }, ctx),
  }
  assert.equal(vistas.buscando.titulo, 'Buscando tu ubicación…')
  assert.equal(vistas.aca.titulo, 'Estás acá (±8 m)')
  assert.equal(vistas.debil.titulo, 'Señal de GPS débil (±80 m)')
  assert.equal(vistas.fuera.titulo, 'Estás a 350 m del territorio')
  assert.equal(vistas.fuera.volver, true)
  assert.equal(vistas.aca.volver, false)
  assert.match(vistas.negada.titulo, /^No tenemos permiso: activalo en Ajustes/)
  assert.equal(vistas.negada.boton, 'Reintentar')
  assert.equal(vistas.sinSenal.boton, 'Reintentar')
  assert.equal(vistas.aca.boton, 'Dónde estoy')
  const titulos = Object.values(vistas).map((v) => v.titulo)
  assert.equal(new Set(titulos).size, titulos.length)
  assert.equal(describirUbicacion({ fase: 'apagada', lectura: null }, ctx).titulo, '')
})

test('el permiso negado se explica distinto en iPhone y en Android', () => {
  const negada = { fase: 'negada', lectura: null }
  const iphone = describirUbicacion(negada, { distancia: null, plataforma: 'iphone' }).detalle
  const android = describirUbicacion(negada, { distancia: null, plataforma: 'android' }).detalle
  assert.notEqual(iphone, android)
  assert.match(iphone, /Ajustes > Privacidad y seguridad > Localización/)
  assert.match(iphone, /Safari/)
  assert.match(android, /Ajustes > Ubicación/)
  assert.match(android, /Chrome/)
  assert.equal(plataformaDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iphone')
  assert.equal(plataformaDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iphone', 'iPad')
  assert.equal(plataformaDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'otra')
  assert.equal(plataformaDe('Mozilla/5.0 (Linux; Android 14; SM-A145M)'), 'android')
})

test('números para leer: precisión y distancia', () => {
  assert.equal(textoPrecision(0.2), '±1 m')
  assert.equal(textoPrecision(12.6), '±13 m')
  assert.equal(textoDistancia(347), '350 m')
  assert.equal(textoDistancia(42), '40 m')
  assert.equal(textoDistancia(1234), '1,2 km')
  assert.equal(textoDistancia(4000), '4 km')
})

test('primer toque: centra en vos; lejos o en el mapa fijo, encuadra territorio y punto', () => {
  assert.equal(encuadreAlUbicar('aca', false), 'centrar')
  assert.equal(encuadreAlUbicar('debil', false), 'centrar')
  assert.equal(encuadreAlUbicar('fuera', false), 'incluir')
  assert.equal(encuadreAlUbicar('aca', true), 'incluir')
})

// Ronda «después» (B, C): si el navegador responde ADENTRO de watchPosition
// (antes de devolver el id), el callback usaba `id` sin iniciar: «Cannot
// access 'id' before initialization», «Buscando…» para siempre y un reporte
// de error en producción.
test('una respuesta en el mismo instante que watchPosition no rompe y ubica', () => {
  let cortes = 0
  const geo = {
    watchPosition(ok) {
      ok({ coords: { latitude: -31.54, longitude: -68.57, accuracy: 8 } })
      return 7
    },
    clearWatch() { cortes++ },
  }
  const reloj = relojFalso()
  const u = crearUbicacion({ geo, programar: reloj.programar, cancelar: reloj.cancelar })
  assert.doesNotThrow(() => u.pedir())
  assert.equal(u.estado().fase, 'ubicada')
  assert.equal(u.vigilando(), true)
  assert.equal(reloj.pendientes.size, 0, 'el reloj de «sin señal» se cortó')
  u.detener()
  assert.equal(cortes, 1, 'al cerrar se corta el seguimiento del id devuelto')
})

test('un «sin permiso» en el mismo instante suelta el seguimiento que acaba de crearse', () => {
  const cortados = []
  const geo = {
    watchPosition(_ok, mal) { mal({ code: 1 }); return 9 },
    clearWatch(id) { cortados.push(id) },
  }
  const u = crearUbicacion({ geo })
  assert.doesNotThrow(() => u.pedir())
  assert.equal(u.estado().fase, 'negada')
  assert.equal(u.vigilando(), false)
  assert.deepEqual(cortados, [9])
})
