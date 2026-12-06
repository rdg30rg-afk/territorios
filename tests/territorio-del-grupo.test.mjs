import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  asignarTerritorioAGrupo,
  avisoDeEspera,
  cargarTerritoriosDeGrupo,
  cargarTerritoriosLibresParaGrupo,
  desdeCuando,
  devolverTerritorioDeGrupo,
  faltaLaFuncion,
  miPedidoDeGrupo,
  nombreDeGrupo,
  quienMarca,
  resumenDeAvance,
  tituloTerritoriosDeGrupo,
} from '../src/lib/territorioDelGrupo.ts'

const fila = (extra = {}) => ({
  asignacion_id: 'a1',
  group_id: 'g1',
  group_number: 3,
  group_name: 'Grupo 3',
  territory_id: 't7',
  territory_name: '7',
  desde: '2026-12-03',
  nota: null,
  asignado_por: 'Juan Pérez',
  puedo_marcar: false,
  puedo_gestionar: false,
  ...extra,
})

/** Cliente de mentira: anota lo que se le pide y contesta lo que se le cargó. */
function clienteFalso({ rpc = {}, cobertura = { data: [], error: null } } = {}) {
  const llamadas = []
  return {
    llamadas,
    rpc(nombre, args) {
      llamadas.push(['rpc', nombre, args])
      return Promise.resolve(rpc[nombre] ?? { data: null, error: null })
    },
    from(tabla) {
      const consulta = {
        select(columnas) {
          llamadas.push(['from', tabla, columnas])
          return consulta
        },
        in(columna, valores) {
          llamadas.push(['in', columna, valores])
          return Promise.resolve(cobertura)
        },
      }
      return consulta
    },
  }
}

test('trae los territorios del grupo con lo que falta de cada uno', async () => {
  const cliente = clienteFalso({
    rpc: { territorios_de_grupo: { data: [fila(), fila({ asignacion_id: 'a2', territory_id: 't9', territory_name: '9' })], error: null } },
    cobertura: { data: [{ territory_id: 't7', lados: 40, lados_hechos: 28, pct_metros: '70.0', ultima_marca: null, estado: 'parcial' }], error: null },
  })
  const territorios = await cargarTerritoriosDeGrupo(cliente)
  assert.deepEqual(cliente.llamadas[0], ['rpc', 'territorios_de_grupo', { p_group_id: null }])
  assert.deepEqual(cliente.llamadas.at(-1), ['in', 'territory_id', ['t7', 't9']])
  assert.equal(territorios.length, 2)
  assert.equal(territorios[0].avance.lados_hechos, 28)
  assert.equal(territorios[1].avance, null)
})

test('sin territorios no consulta la cobertura; con grupo pedido lo manda', async () => {
  const cliente = clienteFalso({ rpc: { territorios_de_grupo: { data: [], error: null } } })
  assert.deepEqual(await cargarTerritoriosDeGrupo(cliente, 'g9'), [])
  assert.deepEqual(cliente.llamadas, [['rpc', 'territorios_de_grupo', { p_group_id: 'g9' }]])
})

test('si la base falla se rechaza: una lista vacía tiene que ser verdad', async () => {
  const cliente = clienteFalso({ rpc: { territorios_de_grupo: { data: null, error: { message: 'sin red' } } } })
  await assert.rejects(() => cargarTerritoriosDeGrupo(cliente), { message: 'sin red' })
})

test('si la base todavía no tiene las funciones del grupo, no es un error y no se vuelve a preguntar', async () => {
  // Así contesta PostgREST cuando la migración no está aplicada.
  const falta = { code: 'PGRST202', message: 'Could not find the function public.territorios_de_grupo(p_group_id) in the schema cache' }
  assert.equal(faltaLaFuncion(falta), true)
  assert.equal(faltaLaFuncion({ message: 'Could not find the function public.x in the schema cache' }), true)
  assert.equal(faltaLaFuncion(null, 404), true)
  assert.equal(faltaLaFuncion({ code: '42501', message: 'Tu cuenta no tiene acceso activo' }, 403), false)
  assert.equal(faltaLaFuncion({ message: 'Failed to fetch' }), false)
  assert.equal(faltaLaFuncion(null), false)

  const cliente = clienteFalso({
    rpc: {
      territorios_de_grupo: { data: null, error: falta, status: 404 },
      mi_pedido_de_grupo: { data: null, error: { message: 'Not Found' }, status: 404 },
    },
  })
  assert.equal(await cargarTerritoriosDeGrupo(cliente), 'no_disponible')
  assert.equal(await cargarTerritoriosDeGrupo(cliente, 'g1'), 'no_disponible')
  assert.equal(await miPedidoDeGrupo(cliente), null)
  assert.equal(await miPedidoDeGrupo(cliente), null)
  assert.equal(avisoDeEspera(await miPedidoDeGrupo(cliente)), null)
  // Una pregunta por función en toda la sesión: nada de reintentos en bucle.
  assert.deepEqual(cliente.llamadas.map((llamada) => llamada[1]), ['territorios_de_grupo', 'mi_pedido_de_grupo'])

  // Otro error cualquiera sí se informa a quien llama.
  const roto = clienteFalso({ rpc: { mi_pedido_de_grupo: { data: null, error: { code: '57014', message: 'timeout' }, status: 500 } } })
  await assert.rejects(() => miPedidoDeGrupo(roto), (error) => error.code === '57014')
})

test('si falla sólo el avance, el territorio se muestra igual', async () => {
  const cliente = clienteFalso({
    rpc: { territorios_de_grupo: { data: [fila()], error: null } },
    cobertura: { data: null, error: { message: 'timeout' } },
  })
  const [territorio] = await cargarTerritoriosDeGrupo(cliente)
  assert.equal(territorio.territory_name, '7')
  assert.equal(territorio.avance, null)
})

test('asignar, devolver y libres llaman a las funciones de la base con sus parámetros', async () => {
  const cliente = clienteFalso({
    rpc: {
      asignar_territorio_a_grupo: { data: 'a1', error: null },
      devolver_territorio_de_grupo: { data: 'a1', error: null },
      territorios_libres_para_grupo: { data: [{ id: 't2', name: '2' }], error: null },
    },
  })
  assert.equal(await asignarTerritorioAGrupo(cliente, 'g1', 't7', '  '), 'a1')
  assert.equal(await devolverTerritorioDeGrupo(cliente, 'a1', ' Terminado '), 'a1')
  assert.deepEqual(await cargarTerritoriosLibresParaGrupo(cliente, 'g1'), [{ id: 't2', name: '2' }])
  assert.deepEqual(cliente.llamadas, [
    ['rpc', 'asignar_territorio_a_grupo', { p_group_id: 'g1', p_territory_id: 't7', p_nota: null }],
    ['rpc', 'devolver_territorio_de_grupo', { p_asignacion_id: 'a1', p_nota: 'Terminado' }],
    ['rpc', 'territorios_libres_para_grupo', { p_group_id: 'g1' }],
  ])
  const roto = clienteFalso({ rpc: { asignar_territorio_a_grupo: { data: null, error: { message: 'Ese territorio ya lo tiene el grupo «Grupo 2».' } } } })
  await assert.rejects(() => asignarTerritorioAGrupo(roto, 'g1', 't7'), (error) => /ya lo tiene el grupo/.test(error.message))
})

test('lo que falta se dice con palabra e ícono, nunca sólo con color', () => {
  assert.deepEqual(
    resumenDeAvance({ territory_id: 't', lados: 40, lados_hechos: 28, pct_metros: 70, ultima_marca: null, estado: 'parcial' }),
    { estado: 'en_marcha', rotulo: 'Faltan 12 cuadras', detalle: 'Hechas 28 de 40.', icono: 'pendiente' },
  )
  assert.equal(resumenDeAvance({ territory_id: 't', lados: '40', lados_hechos: '39', pct_metros: null, ultima_marca: null, estado: 'parcial' }).rotulo, 'Falta 1 cuadra')
  const completo = resumenDeAvance({ territory_id: 't', lados: 40, lados_hechos: 40, pct_metros: 100, ultima_marca: null, estado: 'completo' })
  assert.equal(completo.estado, 'completo')
  assert.equal(completo.icono, 'completo')
  assert.match(completo.detalle, /40 cuadras/)
  assert.equal(resumenDeAvance({ territory_id: 't', lados: 40, lados_hechos: 0, pct_metros: 0, ultima_marca: null, estado: 'sin_dato' }).rotulo, 'Sin empezar')
  // Sin manzanas publicadas o sin respuesta no se inventa un «completo».
  assert.equal(resumenDeAvance(null).estado, 'sin_dato')
  assert.equal(resumenDeAvance({ territory_id: 't', lados: 0, lados_hechos: 0, pct_metros: null, ultima_marca: null, estado: 'sin_dato' }).estado, 'sin_dato')
  for (const avance of [null, { territory_id: 't', lados: 3, lados_hechos: 1, pct_metros: 1, ultima_marca: null, estado: 'parcial' }]) {
    const resumen = resumenDeAvance(avance)
    assert.ok(resumen.rotulo.length > 0 && resumen.icono.length > 0)
  }
})

test('quién marca: el publicador lo ve, los responsables y el conductor marcan', () => {
  assert.match(quienMarca({ puedo_marcar: false, puedo_gestionar: false }), /Lo marca quien conduce la salida.*Vos lo podés mirar/)
  assert.match(quienMarca({ puedo_marcar: true, puedo_gestionar: false }), /conducís la salida/)
  assert.match(quienMarca({ puedo_marcar: true, puedo_gestionar: true }), /Vos podés marcar/)
})

test('títulos y fechas', () => {
  assert.equal(tituloTerritoriosDeGrupo(1), 'El territorio de tu grupo')
  assert.equal(tituloTerritoriosDeGrupo(2), 'Los territorios de tu grupo')
  assert.equal(desdeCuando('2026-12-03'), 'desde el 3 de diciembre')
  assert.equal(desdeCuando('2026-01-31T00:00:00Z'), 'desde el 31 de enero')
  assert.equal(desdeCuando(null), '')
  assert.equal(desdeCuando('ayer'), '')
  assert.equal(nombreDeGrupo({ group_number: 3, group_name: ' ' }), 'Grupo 3')
  assert.equal(nombreDeGrupo({ group_number: 3, group_name: 'Los del centro' }), 'Los del centro')
  assert.equal(nombreDeGrupo(null), 'tu grupo')
})

test('el código de grupo: se le dice que espere la aprobación, o que no lo aprobaron', async () => {
  const esperando = { estado: 'esperando', group_number: 2, group_name: 'Grupo 2', pedido_at: '2026-12-06T10:00:00Z', resuelto_at: null }
  const cliente = clienteFalso({ rpc: { mi_pedido_de_grupo: { data: [esperando], error: null } } })
  assert.deepEqual(await miPedidoDeGrupo(cliente), esperando)
  assert.equal(await miPedidoDeGrupo(clienteFalso({ rpc: { mi_pedido_de_grupo: { data: [], error: null } } })), null)

  const aviso = avisoDeEspera(esperando)
  assert.equal(aviso.tono, 'espera')
  assert.match(aviso.titulo, /Esperá la aprobación/)
  assert.match(aviso.detalle, /superintendente/)
  assert.match(aviso.detalle, /Grupo 2/)
  const rechazo = avisoDeEspera({ ...esperando, estado: 'rechazado' })
  assert.equal(rechazo.tono, 'rechazo')
  assert.match(rechazo.titulo, /No aprobaron/)
  assert.equal(avisoDeEspera({ ...esperando, estado: 'aprobado' }), null)
  assert.equal(avisoDeEspera({ ...esperando, estado: 'sin_pedido' }), null)
  assert.equal(avisoDeEspera(null), null)
})

test('las piezas de teléfono respetan las reglas de la vista del hermano', () => {
  const css = readFileSync('src/styles/territorio-del-grupo.css', 'utf8')
  // Nada por debajo de 16px: los cuerpos salen de las variables de la vista (16, 18, 21…).
  const tamanios = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim())
  assert.ok(tamanios.length > 0)
  for (const tamanio of tamanios) {
    assert.match(tamanio, /^var\(--t-(label|body|lead|h2|num|big), (\d+)px\)$/, tamanio)
    assert.ok(Number(/(\d+)px/.exec(tamanio)[1]) >= 16, tamanio)
  }
  // Todo lo que se toca mide 56px.
  assert.match(css, /\.vh \.territorio-grupo \.boton \{\s*min-height: var\(--tap, 56px\);/)
  // Todo vive dentro de .vh: no pisa clases del panel.
  for (const selector of css.replace(/\/\*[\s\S]*?\*\//g, '').match(/^[^{}@\n][^{}]*(?=\{)/gm) ?? []) {
    for (const parte of selector.split(',')) assert.match(parte.trim(), /^\.vh /, parte)
  }

  const componente = readFileSync('src/components/TerritorioDelGrupo.tsx', 'utf8')
  assert.match(componente, /El territorio de tu grupo:/)
  assert.match(componente, /Asignar un territorio al grupo/)
  assert.match(componente, /'Devolver'/)
  // Cada botón es un .boton (56px) con ícono y palabra.
  const botones = componente.match(/<button[\s\S]*?<\/button>/g) ?? []
  assert.ok(botones.length >= 6)
  for (const boton of botones) {
    assert.match(boton, /className=\{?[^>]*boton/, boton)
    assert.ok(/<Icono /.test(boton) || /elegir-territorio-celda/.test(boton), boton)
  }
  // Una sola acción principal a la vista: en la lista todo es secundario; la
  // principal queda para el paso de confirmar (devolver o asignar), uno por vez.
  const principales = botones.filter((boton) => /boton principal/.test(boton))
  assert.equal(principales.length, 2)
  assert.match(principales[0], /Sí, devolver/)
  assert.match(principales[1], /Asignar el territorio/)
  // Al publicador no se le ofrece marcar: el botón dice «Ver el mapa» y la frase quién marca.
  assert.match(componente, /territorio\.puedo_marcar \? 'Marcar lo que se hizo' : 'Ver el mapa'/)
  assert.match(componente, /!territorio\.puedo_marcar \? \(\s*<p className="territorio-grupo-dato">/)
  // Sin la función en la base, o sin nada que decidir, el bloque no aparece.
  assert.match(componente, /if \(!supabase \|\| noDisponible\) return null/)
  assert.match(componente, /if \(territorios === null\) return null/)
  assert.match(componente, /if \(territorios\.length === 0 && !gestiona\) return null/)
})

test('enchufado en la vista del hermano: después de «tu grupo sale» y sobre el campo del código', () => {
  const pagina = readFileSync('src/pages/PredicacionPage.tsx', 'utf8')
  assert.equal(pagina.match(/<TerritorioDelGrupo\b/g)?.length, 1)
  assert.equal(pagina.match(/<EsperaAprobacionGrupo\b/g)?.length, 1)
  const grupoSale = pagina.indexOf('<TarjetaGrupoSale contexto')
  const territorio = pagina.indexOf('<TerritorioDelGrupo')
  const sinGrupo = pagina.indexOf("paneles.includes('sinGrupo')")
  const espera = pagina.indexOf('<EsperaAprobacionGrupo')
  const campo = pagina.indexOf('<CampoCodigoGrupo')
  assert.ok(grupoSale > 0 && grupoSale < territorio && territorio < sinGrupo && sinGrupo < espera && espera < campo)
  // Abre el mismo mapa que el personal, y marcar depende de lo que dijo la base.
  const bloque = pagina.slice(territorio, sinGrupo)
  assert.match(bloque, /setDeGrupo\(\{ territoryId: t\.territory_id, puedeMarcar: t\.puedo_marcar \}\)/)
  assert.match(bloque, /setMiTerritorio\(territorio\)/)
  assert.match(bloque, /setVista\('territorio'\)/)
  assert.match(pagina, /const marcaDeGrupo = Boolean\(grupoAbierto\?\.puedeMarcar\)/)
  assert.match(pagina, /const puedeTrabajar = asignado \|\| comoAdmin \|\| marcaDeGrupo/)
  // El publicador que mira el territorio del grupo no ve «Pedir» ni «Marcar»: lee quién lo marca.
  assert.match(pagina, /Es el territorio de tu grupo\. Lo marca quien conduce la salida/)
  assert.match(pagina, /miTerritorio && !grupoAbierto &&\s*\(solicitado \?/)
  // El registro con código ya no dice que entró.
  const login = readFileSync('src/pages/LoginPage.tsx', 'utf8')
  assert.doesNotMatch(login, /Entraste al grupo/)
  assert.match(login, /falta que el superintendente de tu grupo lo apruebe/)
})
