// Un PostgREST mínimo para ensayar guiones contra el Postgres local descartable.
//
// Atiende sólo lo que usan los guiones de scripts/ajuste-manzanas/ y lo hace
// como lo haría Supabase con la clave de servicio: rol `service_role` y el
// rol en el JWT de la sesión.
//   POST /rest/v1/rpc/<función>           cuerpo JSON con los argumentos
//   GET  /rest/v1/<tabla>?select=a,b&order=id[&columna=is.null]   con Range
// Los errores vuelven como en PostgREST: { code, message, details, hint }.
//
// Escucha sólo en 127.0.0.1 y nunca habla con otra máquina.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { findPgBin, pgEnv } from './postgres-local.mjs'

const NOMBRE = /^[a-z_][a-z0-9_]*$/
const MARCA = '@@resultado@@'

function literal(valor) {
  if (valor === null || valor === undefined) return 'null'
  if (typeof valor === 'boolean') return valor ? 'true' : 'false'
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) throw new Error('número inválido')
    return String(valor)
  }
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor)
  let etiqueta = 'v'
  while (texto.includes(`$${etiqueta}$`)) etiqueta += 'x'
  return `$${etiqueta}$${texto}$${etiqueta}$${typeof valor === 'string' ? '' : '::jsonb'}`
}

function estadoHttp(codigo) {
  if (codigo === '42501') return 403
  if (codigo === '40001' || codigo === '23505') return 409
  return 400
}

/**
 * Levanta el servidor sobre `cluster` (de withCluster). `base` es la base de
 * datos; `clave`, la única que acepta; `interceptar`, opcional, se llama antes
 * de cada RPC. Devuelve { url, pedidos, cerrar }.
 */
export async function levantarPostgrestLocal(cluster, { base = 'postgres', clave, interceptar }) {
  const pedidos = []

  function sql(consulta) {
    const args = cluster
      .psqlArgs(['-At', '-q', '-f', '-'])
      .map((valor, i, todos) => (todos[i - 1] === '-d' ? base : valor))
    const guion = [
      '\\set VERBOSITY verbose',
      'begin;',
      'set local role service_role;',
      "set local timezone = 'UTC';",
      `select set_config('request.jwt.claims', '{"role":"service_role"}', true) is null;`,
      `select '${MARCA}' || coalesce((${consulta})::text, 'null');`,
      'commit;',
      '',
    ].join('\n')
    let salida
    try {
      salida = execFileSync(join(findPgBin(), 'psql'), args, {
        input: guion,
        encoding: 'utf8',
        env: pgEnv(),
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 256 * 1024 * 1024,
      })
    } catch (error) {
      const texto = String(error.stderr || error.message)
      const hallado = texto.match(/ERROR:\s+([0-9A-Z]{5}):\s+([^\n]*)/)
      const fallo = new Error(hallado ? hallado[2] : texto)
      fallo.codigo = hallado ? hallado[1] : 'XX000'
      throw fallo
    }
    // El resultado es lo último que imprime psql (json_agg lo parte en varios renglones).
    const desde = salida.indexOf(MARCA)
    if (desde < 0) throw new Error('psql no devolvió el resultado')
    return salida.slice(desde + MARCA.length).trim()
  }

  function atender(pedido, cuerpo) {
    const url = new URL(pedido.url, 'http://127.0.0.1')
    const partes = url.pathname.split('/').filter(Boolean)
    if (partes[0] !== 'rest' || partes[1] !== 'v1') return { estado: 404, json: '{"message":"no existe"}' }
    if (pedido.headers.apikey !== clave || pedido.headers.authorization !== `Bearer ${clave}`) {
      return { estado: 401, json: '{"message":"Invalid API key"}' }
    }

    if (pedido.method === 'POST' && partes[2] === 'rpc' && NOMBRE.test(partes[3] || '')) {
      const args = cuerpo ? JSON.parse(cuerpo) : {}
      const lista = Object.entries(args).map(([nombre, valor]) => {
        if (!NOMBRE.test(nombre)) throw new Error('argumento inválido')
        return `${nombre} => ${literal(valor)}`
      })
      pedidos.push({ rpc: partes[3], args })
      // Para ensayar fallas: `interceptar` puede tirar un error con `.codigo`.
      if (interceptar) interceptar({ rpc: partes[3], args })
      return { estado: 200, json: sql(`select public.${partes[3]}(${lista.join(', ')})`) }
    }

    if (pedido.method === 'GET' && partes.length === 3 && NOMBRE.test(partes[2])) {
      const columnas = (url.searchParams.get('select') || '').split(',')
      const orden = url.searchParams.get('order') || 'id'
      if (!columnas.length || !columnas.every((c) => NOMBRE.test(c)) || !NOMBRE.test(orden)) {
        throw new Error('consulta no admitida por el PostgREST de ensayo')
      }
      const filtros = []
      for (const [columna, valor] of url.searchParams) {
        if (columna === 'select' || columna === 'order') continue
        if (!NOMBRE.test(columna) || valor !== 'is.null') throw new Error('filtro no admitido por el PostgREST de ensayo')
        filtros.push(`${columna} is null`)
      }
      const rango = (pedido.headers.range || '0-999').match(/^(\d+)-(\d+)$/)
      if (!rango) throw new Error('Range inválido')
      const desde = Number(rango[1])
      const cuantas = Math.min(1000, Number(rango[2]) - desde + 1)
      pedidos.push({ tabla: partes[2], desde })
      return {
        estado: 200,
        json: sql(
          `select coalesce(json_agg(fila), '[]'::json) from (select ${columnas.join(', ')} from public.${partes[2]}` +
            `${filtros.length ? ` where ${filtros.join(' and ')}` : ''} order by ${orden} offset ${desde} limit ${cuantas}) as fila`,
        ),
      }
    }
    return { estado: 404, json: '{"message":"no existe"}' }
  }

  const servidor = createServer((pedido, respuesta) => {
    const trozos = []
    pedido.on('data', (trozo) => trozos.push(trozo))
    pedido.on('end', () => {
      let salida
      try {
        salida = atender(pedido, Buffer.concat(trozos).toString('utf8'))
      } catch (error) {
        const codigo = error.codigo || 'PGRST000'
        salida = {
          estado: error.codigo ? estadoHttp(codigo) : 400,
          json: JSON.stringify({ code: codigo, message: error.message, details: null, hint: null }),
        }
      }
      respuesta.writeHead(salida.estado, { 'Content-Type': 'application/json; charset=utf-8' })
      respuesta.end(salida.json)
    })
  })
  await new Promise((resolver, rechazar) => {
    servidor.once('error', rechazar)
    servidor.listen(0, '127.0.0.1', resolver)
  })
  return {
    url: `http://127.0.0.1:${servidor.address().port}`,
    pedidos,
    cerrar: () => new Promise((resolver) => servidor.close(resolver)),
  }
}
