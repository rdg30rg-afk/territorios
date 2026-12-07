import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  agruparPorTerritorio,
  buscarParaEditar,
  contarPorEstado,
  estaSinComprobar,
  guardarConCodigoLibre,
  limpiarNombre,
  numeroDeTerritorio,
  pasaElFiltro,
  quitarSinComprobar,
  redondearCoordenada,
  siguienteCodigoLibre,
  sugerirTerritorio,
} from '../src/lib/puntosEncuentroEdicion.ts'

const punto = (extra) => ({
  id: 'x',
  nombre: 'Esquina',
  barrio: null,
  lat: -31.5,
  lng: -68.5,
  territory_id: 't61',
  activo: true,
  notas: null,
  codigo: '61.1',
  orden: 1,
  tipo: 'territorial',
  ...extra,
})

const t61 = { id: 't61', name: '61' }
const t62 = { id: 't62', name: '62' }
const t9 = { id: 't9', name: '9' }

// ------------------------------------------------------------ sin comprobar

test('la frase «Sin comprobar en la calle.» se reconoce sin importar mayúsculas ni tildes', () => {
  assert.equal(estaSinComprobar('Propuesto el 2026-12-07 (punta del territorio). Sin comprobar en la calle.'), true)
  assert.equal(estaSinComprobar('sin comprobar en la calle'), true)
  assert.equal(estaSinComprobar('SÍN COMPROBAR EN LA CALLE.'), true)
  assert.equal(estaSinComprobar('Comprobado el sábado.'), false)
  assert.equal(estaSinComprobar(null), false)
  assert.equal(estaSinComprobar(''), false)
})

test('«Ya lo comprobé» saca solo la frase y deja el resto de la nota', () => {
  assert.equal(
    quitarSinComprobar('Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'),
    'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo).',
  )
  assert.equal(
    quitarSinComprobar('Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.'),
    'Marcado por el dueño en la revisión del 2026-12-07.',
  )
  assert.equal(quitarSinComprobar('Sin comprobar en la calle. Ojo con el perro.'), 'Ojo con el perro.')
  assert.equal(quitarSinComprobar('Sín comprobar en la calle'), null)
  assert.equal(quitarSinComprobar('Sin comprobar en la calle.'), null)
  assert.equal(quitarSinComprobar(null), null)
  // Lo que no tiene la frase no cambia (salvo espacios de más).
  assert.equal(quitarSinComprobar('Frente a la plaza.'), 'Frente a la plaza.')
})

test('después de quitar la frase la nota ya no figura sin comprobar', () => {
  const nota = 'Propuesto el 2026-12-07 por cercanía a parada de colectivo. Sin comprobar en la calle.'
  assert.equal(estaSinComprobar(quitarSinComprobar(nota)), false)
})

test('el nombre se guarda sin espacios de más y vacío no vale', () => {
  assert.equal(limpiarNombre('  Rawson   y Santa Fe '), 'Rawson y Santa Fe')
  assert.equal(limpiarNombre('   '), null)
  assert.equal(limpiarNombre(undefined), null)
})

// ------------------------------------------------------------ código y orden

test('el número del territorio sale del nombre; sin número no hay código', () => {
  assert.equal(numeroDeTerritorio('61'), '61')
  assert.equal(numeroDeTerritorio(' 07 '), '7')
  assert.equal(numeroDeTerritorio('12 bis'), null)
  assert.equal(numeroDeTerritorio('2f6c0a1e-0000-4000-8000-000000000000'), null)
})

test('el código que sigue es el más alto usado más uno, contando los desactivados', () => {
  const puntos = [
    punto({ codigo: '61.1', orden: 1 }),
    punto({ codigo: '61.2', orden: 2, activo: false }),
    punto({ codigo: '62.1', orden: 1, territory_id: 't62' }),
  ]
  assert.deepEqual(siguienteCodigoLibre(t61, puntos), { codigo: '61.3', orden: 3 })
  assert.deepEqual(siguienteCodigoLibre(t62, puntos), { codigo: '62.2', orden: 2 })
  assert.deepEqual(siguienteCodigoLibre(t9, puntos), { codigo: '9.1', orden: 1 })
})

test('un hueco no se reusa: la copia vieja del código en las salidas nombraría otro lugar', () => {
  // El 61.2 se pasó al 62 y dejó el hueco; el 61.3 sigue.
  const puntos = [
    punto({ codigo: '61.1', orden: 1 }),
    punto({ codigo: '61.3', orden: 3 }),
  ]
  assert.deepEqual(siguienteCodigoLibre(t61, puntos), { codigo: '61.4', orden: 4 })
})

test('un código «61.k» de un punto que quedó en otro territorio también cuenta', () => {
  // Datos desparejos: el punto dice 61.5 pero quedó cargado en el 62.
  const puntos = [punto({ codigo: '61.5', orden: 7, territory_id: 't62' })]
  assert.deepEqual(siguienteCodigoLibre(t61, puntos), { codigo: '61.6', orden: 6 })
})

test('`desde` salta los números que la base ya rechazó', () => {
  assert.deepEqual(siguienteCodigoLibre(t61, [punto({})], 5), { codigo: '61.5', orden: 5 })
  assert.deepEqual(siguienteCodigoLibre(t61, [punto({})], 1), { codigo: '61.2', orden: 2 })
})

test('un territorio sin número no recibe código', () => {
  assert.equal(siguienteCodigoLibre({ id: 'p', name: 'Prueba' }, []), null)
})

test('si la base dice «repetido», se prueba con el siguiente', async () => {
  const pedidos = []
  const resultado = await guardarConCodigoLibre(
    (desde) => siguienteCodigoLibre(t61, [punto({})], desde),
    async (propuesta) => {
      pedidos.push(propuesta.codigo)
      return pedidos.length < 3
        ? { data: null, error: { code: '23505', message: 'duplicate key' } }
        : { data: { id: 'nuevo' }, error: null }
    },
  )
  assert.deepEqual(pedidos, ['61.2', '61.3', '61.4'])
  assert.equal(resultado.ok, true)
  assert.equal(resultado.codigo, '61.4')
  assert.equal(resultado.orden, 4)
})

test('otro error no se reintenta, y los repetidos tienen un límite', async () => {
  let veces = 0
  const otro = await guardarConCodigoLibre(
    (desde) => siguienteCodigoLibre(t61, [], desde),
    async () => {
      veces += 1
      return { data: null, error: { code: '42501', message: 'permiso' } }
    },
  )
  assert.equal(veces, 1)
  assert.equal(otro.ok, false)
  assert.equal(otro.motivo, 'error')

  veces = 0
  const agotado = await guardarConCodigoLibre(
    (desde) => siguienteCodigoLibre(t61, [], desde),
    async () => {
      veces += 1
      return { data: null, error: { code: '23505' } }
    },
    3,
  )
  assert.equal(veces, 3)
  assert.deepEqual(agotado, { ok: false, motivo: 'agotado' })

  const sinCodigo = await guardarConCodigoLibre(() => null, async () => ({ data: null, error: null }))
  assert.deepEqual(sinCodigo, { ok: false, motivo: 'sin-codigo' })
})

// ------------------------------------------------------------ territorio sugerido

// Dos manzanas de una cuadra (~100 m) en San Juan, una del 61 y otra del 62.
const cuadrado = (lng, lat, lado = 0.001) => ({
  coordinates: [[[lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat]]],
})
const manzanas = [
  { territoryId: 't61', geom: cuadrado(-68.530, -31.540) },
  { territoryId: 't62', geom: cuadrado(-68.520, -31.540) },
]

test('si el punto cae adentro de una manzana, sugiere ese territorio', () => {
  assert.deepEqual(
    sugerirTerritorio({ lat: -31.5395, lng: -68.5295 }, manzanas),
    { territoryId: 't61', metros: 0, adentro: true },
  )
})

test('en la calle, sugiere el de la manzana más cercana y dice a cuántos metros', () => {
  // A unos 10 m al este de la manzana del 62.
  const sugerido = sugerirTerritorio({ lat: -31.5395, lng: -68.5189 }, manzanas)
  assert.equal(sugerido.territoryId, 't62')
  assert.equal(sugerido.adentro, false)
  assert.ok(sugerido.metros >= 8 && sugerido.metros <= 12, `metros: ${sugerido.metros}`)
})

test('sin manzanas no se inventa un territorio', () => {
  assert.equal(sugerirTerritorio({ lat: -31.5, lng: -68.5 }, []), null)
  assert.equal(sugerirTerritorio({ lat: -31.5, lng: -68.5 }, [{ territoryId: 'x', geom: { coordinates: [[]] } }]), null)
})

test('las coordenadas se guardan con seis decimales', () => {
  assert.equal(redondearCoordenada(-31.5395123456), -31.539512)
  assert.equal(redondearCoordenada(-68.5), -68.5)
})

// ------------------------------------------------------------ buscar y agrupar

const nombres = { t61: '61', t62: '62', t9: '9' }
const nombreDe = (id) => (id ? nombres[id] ?? null : null)

const lista = [
  punto({ id: 'a', nombre: 'Rastreador Calivar y Fontanarrosa', codigo: '61.1', orden: 1 }),
  punto({ id: 'b', nombre: 'Plaza Hipólito Yrigoyen', codigo: '61.2', orden: 2, activo: false }),
  // Se pasó al 62 y todavía tiene el código del 61 en la copia de alguna salida;
  // su código nuevo ya es 62.3.
  punto({ id: 'c', nombre: 'Avenida Libertador', codigo: '62.3', orden: 3, territory_id: 't62', notas: 'Sin comprobar en la calle.' }),
  punto({ id: 'd', nombre: 'Asamblea', codigo: 'AC', orden: null, territory_id: null, tipo: 'especial' }),
  punto({ id: 'e', nombre: 'Esquina 9', codigo: '9.1', orden: 1, territory_id: 't9' }),
]

test('buscar por número de territorio trae los suyos, activos o no', () => {
  assert.deepEqual(buscarParaEditar(lista, '61', nombreDe).map((p) => p.id), ['a', 'b'])
  assert.deepEqual(buscarParaEditar(lista, '62', nombreDe).map((p) => p.id), ['c'])
  assert.deepEqual(buscarParaEditar(lista, '09', nombreDe).map((p) => p.id), ['e'])
})

test('buscar por código exacto con coma o punto', () => {
  assert.deepEqual(buscarParaEditar(lista, '61,2', nombreDe).map((p) => p.id), ['b'])
  assert.deepEqual(buscarParaEditar(lista, '62.3', nombreDe).map((p) => p.id), ['c'])
})

test('buscar por nombre no distingue tildes ni mayúsculas', () => {
  assert.deepEqual(buscarParaEditar(lista, 'hipolito', nombreDe).map((p) => p.id), ['b'])
  assert.deepEqual(buscarParaEditar(lista, 'ASAMBLEA', nombreDe).map((p) => p.id), ['d'])
  assert.equal(buscarParaEditar(lista, '  ', nombreDe).length, lista.length)
})

test('los filtros: sin comprobar es solo de los activos', () => {
  assert.deepEqual(lista.filter((p) => pasaElFiltro(p, 'sin-comprobar')).map((p) => p.id), ['c'])
  assert.deepEqual(lista.filter((p) => pasaElFiltro(p, 'desactivados')).map((p) => p.id), ['b'])
  assert.equal(lista.filter((p) => pasaElFiltro(p, 'todos')).length, lista.length)
  const desactivadoSinComprobar = punto({ activo: false, notas: 'Sin comprobar en la calle.' })
  assert.equal(pasaElFiltro(desactivadoSinComprobar, 'sin-comprobar'), false)
  assert.deepEqual(contarPorEstado([...lista, desactivadoSinComprobar]), {
    todos: 6, 'sin-comprobar': 1, desactivados: 2,
  })
})

test('la lista va por número de territorio (9 antes que 61) y los sin territorio al final', () => {
  const grupos = agruparPorTerritorio(
    [lista[2], lista[3], lista[1], lista[0], lista[4]],
    [t61, t62, t9],
  )
  assert.deepEqual(grupos.map((g) => g.territorio?.name ?? null), ['9', '61', '62', null])
  assert.deepEqual(grupos[1].puntos.map((p) => p.codigo), ['61.1', '61.2'])
})

test('el estado del punto: desactivado manda sobre sin comprobar', async () => {
  const { estadoDelPunto } = await import('../src/lib/puntosEncuentroEdicion.ts')
  assert.equal(estadoDelPunto({ activo: false, notas: 'Sin comprobar en la calle.' }), 'desactivado')
  assert.equal(estadoDelPunto({ activo: true, notas: 'Sin comprobar en la calle.' }), 'sin-comprobar')
  assert.equal(estadoDelPunto({ activo: true, notas: null }), 'activo')
})

test('los límites para encuadrar salen de los vértices de las manzanas', async () => {
  const { limitesDe, verticesDe } = await import('../src/lib/puntosEncuentroEdicion.ts')
  const redondo = (l) => l.map((par) => par.map((v) => Math.round(v * 1e6) / 1e6))
  assert.deepEqual(redondo(limitesDe(verticesDe(manzanas))), [[-31.54, -68.53], [-31.539, -68.519]])
  assert.equal(limitesDe([]), null)
  assert.deepEqual(limitesDe([[-31.5, -68.5], [Number.NaN, 0]]), [[-31.5, -68.5], [-31.5, -68.5]])
})

test('un repetido por nombre no se arregla cambiando el número', async () => {
  const { esCodigoRepetido } = await import('../src/lib/puntosEncuentroEdicion.ts')
  assert.equal(esCodigoRepetido({ code: '23505', message: 'duplicate key value violates unique constraint "puntos_encuentro_codigo_unique_idx"' }), true)
  assert.equal(esCodigoRepetido({ code: '23505', message: 'duplicate key value violates unique constraint "puntos_encuentro_territorio_orden_idx"' }), true)
  assert.equal(esCodigoRepetido({ code: '23505', message: 'duplicate key value violates unique constraint "puntos_encuentro_nombre_unique_idx"' }), false)
  assert.equal(esCodigoRepetido({ code: '42501' }), false)
  assert.equal(esCodigoRepetido(null), false)
})

test('la fila de la base se normaliza: numeric como número, vacíos como null', async () => {
  const { comoPuntoEditable } = await import('../src/lib/puntosEncuentroEdicion.ts')
  const fila = comoPuntoEditable({ id: 'a', nombre: 'X', lat: '-31.540000', lng: null, activo: true, orden: 3, codigo: '61.3' })
  assert.equal(fila.lat, -31.54)
  assert.equal(fila.lng, null)
  assert.equal(fila.notas, null)
  assert.equal(fila.orden, 3)
  assert.equal(comoPuntoEditable({ id: 'b', activo: false }).activo, false)
})

// ------------------------------------------------------------ la pantalla

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')

test('la pantalla de puntos nunca borra y escribe solo por el cliente (el candado de la simulación la alcanza)', () => {
  const hoja = leer('src/components/HojaPuntoEncuentro.tsx')
  const pagina = leer('src/pages/PuntosEncuentroPage.tsx')
  for (const fuente of [hoja, pagina]) {
    assert.doesNotMatch(fuente, /\.delete\(/)
    assert.doesNotMatch(fuente, /\bfetch\(/)
  }
  // Toda escritura pasa por el cliente de Supabase, que es el que vigila el candado.
  assert.match(hoja, /from '\.\.\/lib\/supabase'/)
  // Sin señal no se intenta guardar.
  assert.match(hoja, /navigator\.onLine === false/)
  // El código del candado se muestra tal cual, sin prefijos.
  assert.match(hoja, /code === 'SIMUL'/)
})

test('la ruta /puntos está bajo el panel y se llega desde Salidas', () => {
  const app = leer('src/App.tsx')
  const salidas = leer('src/pages/SalidasPage.tsx')
  const bloqueSalidas = app.slice(app.indexOf('<ModuleGuard moduleKey="salidas" />'), app.indexOf('<ModuleGuard moduleKey="salidas_grupo" />'))
  assert.match(bloqueSalidas, /path="puntos"/)
  assert.ok(app.indexOf('<AdminGuard />') < app.indexOf('path="puntos"'))
  assert.match(salidas, /to="\/puntos"/)
})
