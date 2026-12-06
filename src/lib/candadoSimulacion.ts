import { esDePrueba } from './salidasDePrueba.ts'

/**
 * El candado del modo simulación: qué pedidos a la base pasan y cuáles no.
 * Vive aparte de `simulacion.ts` para poder probarlo sin navegador.
 * `creados` devuelve los ids que nacieron durante la simulación.
 */
export type Veredicto =
  | { tipo: 'lectura' }
  | { tipo: 'permitida'; registrar: boolean; pedirFila?: boolean }
  | { tipo: 'bloqueada'; motivo: string; estado?: number }

const RPC_QUE_SOLO_LEEN = new Set([
  'resolve_login_email',
  'conductores_disponibles_para_salida_grupo',
  'territorios_disponibles_para_grupo',
  'territorios_de_grupo',
  'territorios_libres_para_grupo',
  'mi_pedido_de_grupo',
])
// `reportar_error_cliente` quedó afuera a propósito: un error de una versión a
// medio escribir no es un error de los teléfonos y ensucia la tabla real.
const RPC_QUE_CREAN = new Set(['crear_salida', 'crear_salidas_lote'])
/** RPC que tocan una salida: solo pasan si la salida nació en la simulación. */
const RPC_SOBRE_UNA_SALIDA = new Set(['editar_salida', 'borrar_salida', 'informar_resultado_salida'])
/** Tablas donde se puede dar de alta una fila de prueba y después tocarla. */
const TABLAS_DE_PRUEBA = new Set(['conductores', 'grupos_servicio'])

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function idsDelFiltro(url: URL): string[] | null {
  const filtro = url.searchParams.get('id')
  if (!filtro) return null
  const ids = filtro.startsWith('eq.')
    ? [filtro.slice(3)]
    : filtro.startsWith('in.(')
      ? filtro.slice(4, -1).split(',').map((id) => id.replace(/"/g, '').trim())
      : null
  return ids && ids.length && ids.every((id) => UUID.test(id)) ? ids : null
}

export function juzgar(
  url: URL,
  metodo: string,
  cuerpo: string | null,
  creados: () => ReadonlySet<string>,
): Veredicto {
  const ruta = url.pathname
  const lee = metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS'

  if (ruta.startsWith('/auth/v1/')) {
    if (lee || ruta === '/auth/v1/token') return { tipo: 'lectura' }
    // Un 500 hace que el cliente conserve la sesión en vez de cerrarla.
    if (ruta === '/auth/v1/logout') return { tipo: 'bloqueada', motivo: 'no se cierra la sesión compartida', estado: 500 }
    return { tipo: 'bloqueada', motivo: 'no se crean ni se cambian cuentas' }
  }

  if (ruta.startsWith('/rest/v1/rpc/')) {
    const nombre = ruta.slice('/rest/v1/rpc/'.length)
    if (RPC_QUE_SOLO_LEEN.has(nombre)) return { tipo: 'lectura' }
    if (RPC_QUE_CREAN.has(nombre)) return { tipo: 'permitida', registrar: true }
    if (nombre === 'reportar_error_cliente') {
      return { tipo: 'bloqueada', motivo: 'los errores de la simulación no se guardan en la base real' }
    }
    let datos: Record<string, unknown> = {}
    try {
      datos = cuerpo ? (JSON.parse(cuerpo) as Record<string, unknown>) : {}
    } catch {
      return { tipo: 'bloqueada', motivo: 'no se pudo leer el pedido' }
    }
    const salida = typeof datos.p_salida_id === 'string' ? datos.p_salida_id : null
    // Las salidas de `?salidas=prueba` no existen en la base: nada se guarda sobre ellas.
    if (esDePrueba(salida)) return { tipo: 'bloqueada', motivo: 'esa salida es de prueba y no existe en la base' }
    if (RPC_SOBRE_UNA_SALIDA.has(nombre)) {
      return salida && creados().has(salida)
        ? { tipo: 'permitida', registrar: false }
        : { tipo: 'bloqueada', motivo: 'esa salida ya existía antes de la simulación' }
    }
    if (nombre === 'informar_cobertura') {
      if (datos.p_origen === 'app_hermano' && !salida) return { tipo: 'permitida', registrar: false }
      if (datos.p_origen === 'cierre_salida' && salida && creados().has(salida)) {
        return { tipo: 'permitida', registrar: false }
      }
      return { tipo: 'bloqueada', motivo: 'esa cobertura es de una salida que ya existía' }
    }
    return { tipo: 'bloqueada', motivo: 'cambia datos de personas o del programa real' }
  }

  if (ruta.startsWith('/rest/v1/')) {
    if (lee) return { tipo: 'lectura' }
    const tabla = ruta.slice('/rest/v1/'.length)
    if (!TABLAS_DE_PRUEBA.has(tabla)) return { tipo: 'bloqueada', motivo: 'esa tabla no admite pruebas' }
    if (metodo === 'POST') return { tipo: 'permitida', registrar: true, pedirFila: true }
    const ids = idsDelFiltro(url)
    const propios = creados()
    return (metodo === 'PATCH' || metodo === 'DELETE') && ids && ids.every((id) => propios.has(id))
      ? { tipo: 'permitida', registrar: false }
      : { tipo: 'bloqueada', motivo: 'esa fila ya existía antes de la simulación' }
  }

  return lee ? { tipo: 'lectura' } : { tipo: 'bloqueada', motivo: 'escritura fuera de lo previsto' }
}
