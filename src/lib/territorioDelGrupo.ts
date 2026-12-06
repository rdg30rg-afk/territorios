/**
 * EL TERRITORIO DEL GRUPO (y el pedido de ingreso que espera aprobación)
 *
 * Consultas tipadas contra las funciones de las migraciones
 * 20261206020000_grupo_territorio.sql y 20261206030000_grupo_codigo_espera.sql.
 *
 * Quién puede qué lo decide la base; acá sólo se pregunta y se muestra:
 *   - lo VE todo miembro confirmado del grupo (y quien conduce su salida);
 *   - lo MARCAN el superintendente, sus ayudantes y el conductor de la salida
 *     (`puedo_marcar`), con el mismo envío que el territorio personal
 *     (origen `app_hermano`, sin salida);
 *   - lo ASIGNAN y DEVUELVEN los responsables del grupo (`puedo_gestionar`).
 *
 * El cliente se recibe por parámetro: este archivo no importa `./supabase`,
 * así las partes puras se prueban sin navegador.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { esFuncionInexistente } from './reportarErrorNucleo.ts'

export type TerritorioDeGrupo = {
  asignacion_id: string
  group_id: string
  group_number: number | null
  group_name: string | null
  territory_id: string
  territory_name: string
  /** Fecha (AAAA-MM-DD) desde la que el grupo lo tiene. */
  desde: string
  nota: string | null
  asignado_por: string | null
  puedo_marcar: boolean
  puedo_gestionar: boolean
}

/** Lo que dice la vista `cobertura_territorio` de un territorio. */
export type AvanceDeTerritorio = {
  territory_id: string
  lados: number | string | null
  lados_hechos: number | string | null
  pct_metros: number | string | null
  ultima_marca: string | null
  estado: 'sin_dato' | 'parcial' | 'completo' | null
}

export type TerritorioDeGrupoConAvance = TerritorioDeGrupo & { avance: AvanceDeTerritorio | null }

export type TerritorioLibre = { id: string; name: string }

export type EstadoDelPedido = 'esperando' | 'aprobado' | 'rechazado' | 'sin_pedido'

export type PedidoDeGrupo = {
  estado: EstadoDelPedido
  group_number: number | null
  group_name: string | null
  pedido_at: string | null
  resuelto_at: string | null
}

type Cliente = Pick<SupabaseClient, 'rpc' | 'from'>

/**
 * Las migraciones del grupo se aplican junto con la versión 2: hasta entonces
 * la base no tiene estas funciones y PostgREST contesta 404 / PGRST202
 * («Could not find the function…»). Eso no es un error para mostrar: la pieza
 * no aparece y listo.
 */
export type NoDisponible = 'no_disponible'

export function faltaLaFuncion(
  error: { code?: string; message?: string } | null | undefined,
  status?: number,
): boolean {
  return esFuncionInexistente(error, status) || /could not find the function/i.test(error?.message ?? '')
}

// Una vez que la base dijo que no la tiene, no se le vuelve a preguntar en esta
// sesión (ni un pedido más por cada vez que se abre la pantalla).
const sinTerritorioDeGrupo = new WeakSet<object>()
const sinPedidoDeGrupo = new WeakSet<object>()

/**
 * Los territorios que tiene el grupo, con lo que falta de cada uno.
 * Sin `groupId`: los de mi grupo y los de los grupos cuya salida conduzco.
 * Con `groupId`: los de ese grupo (así los pide el administrador, que no es miembro).
 * Si la base falla se rechaza: una lista vacía tiene que ser verdad.
 * Si la base todavía no tiene la función, devuelve `'no_disponible'`.
 */
export async function cargarTerritoriosDeGrupo(
  client: Cliente,
  groupId?: string | null,
): Promise<TerritorioDeGrupoConAvance[] | NoDisponible> {
  if (sinTerritorioDeGrupo.has(client)) return 'no_disponible'
  const { data, error, status } = await client.rpc('territorios_de_grupo', { p_group_id: groupId ?? null })
  if (error) {
    if (faltaLaFuncion(error, status)) {
      sinTerritorioDeGrupo.add(client)
      return 'no_disponible'
    }
    throw error
  }
  const filas = (data ?? []) as TerritorioDeGrupo[]
  if (filas.length === 0) return []

  const avances = new Map<string, AvanceDeTerritorio>()
  const { data: cobertura, error: errorCobertura } = await client
    .from('cobertura_territorio')
    .select('territory_id, lados, lados_hechos, pct_metros, ultima_marca, estado')
    .in('territory_id', [...new Set(filas.map((fila) => fila.territory_id))])
  // El avance es un dato de más: si no llega, el territorio se muestra igual.
  if (!errorCobertura) {
    for (const fila of (cobertura ?? []) as AvanceDeTerritorio[]) avances.set(fila.territory_id, fila)
  }
  return filas.map((fila) => ({ ...fila, avance: avances.get(fila.territory_id) ?? null }))
}

/** Lo que el responsable puede darle al grupo: ni personal de alguien ni de otro grupo. */
export async function cargarTerritoriosLibresParaGrupo(client: Cliente, groupId: string): Promise<TerritorioLibre[]> {
  const { data, error } = await client.rpc('territorios_libres_para_grupo', { p_group_id: groupId })
  if (error) throw error
  return (data ?? []) as TerritorioLibre[]
}

/** Devuelve el id de la asignación. Pedirlo dos veces es lo mismo que pedirlo una. */
export async function asignarTerritorioAGrupo(
  client: Cliente,
  groupId: string,
  territoryId: string,
  nota?: string | null,
): Promise<string> {
  const { data, error } = await client.rpc('asignar_territorio_a_grupo', {
    p_group_id: groupId,
    p_territory_id: territoryId,
    p_nota: nota?.trim() || null,
  })
  if (error) throw error
  return data as string
}

export async function devolverTerritorioDeGrupo(
  client: Cliente,
  asignacionId: string,
  nota?: string | null,
): Promise<string> {
  const { data, error } = await client.rpc('devolver_territorio_de_grupo', {
    p_asignacion_id: asignacionId,
    p_nota: nota?.trim() || null,
  })
  if (error) throw error
  return data as string
}

/**
 * En qué quedó mi pedido de entrar a un grupo. Lo puede leer una cuenta que
 * todavía no tiene acceso. Si la base todavía no tiene la función, `null`: no
 * hay nada que avisar.
 */
export async function miPedidoDeGrupo(client: Cliente): Promise<PedidoDeGrupo | null> {
  if (sinPedidoDeGrupo.has(client)) return null
  const { data, error, status } = await client.rpc('mi_pedido_de_grupo')
  if (error) {
    if (faltaLaFuncion(error, status)) {
      sinPedidoDeGrupo.add(client)
      return null
    }
    throw error
  }
  const fila = (Array.isArray(data) ? data[0] : data) as PedidoDeGrupo | null | undefined
  return fila ?? null
}

// ---------------------------------------------------------------- textos

function entero(valor: number | string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  const numero = Number(valor)
  return Number.isFinite(numero) ? Math.round(numero) : null
}

export type ResumenDeAvance = {
  /** Nunca sólo color: cada estado trae su palabra y su ícono. */
  estado: 'completo' | 'en_marcha' | 'sin_marcas' | 'sin_dato'
  rotulo: string
  detalle: string
  icono: 'completo' | 'pendiente' | 'cobertura'
}

/** «Lo que falta» en palabras. */
export function resumenDeAvance(avance: AvanceDeTerritorio | null | undefined): ResumenDeAvance {
  const total = entero(avance?.lados)
  const hechas = entero(avance?.lados_hechos)
  if (!avance || total === null || total <= 0 || hechas === null) {
    return {
      estado: 'sin_dato',
      rotulo: 'Sin datos',
      detalle: 'Todavía no se puede decir cuánto falta.',
      icono: 'cobertura',
    }
  }
  const faltan = Math.max(0, total - hechas)
  if (faltan === 0) {
    return {
      estado: 'completo',
      rotulo: 'Completo',
      detalle: `Están hechas las ${total} cuadras. Ya se puede devolver.`,
      icono: 'completo',
    }
  }
  if (hechas <= 0) {
    return {
      estado: 'sin_marcas',
      rotulo: 'Sin empezar',
      detalle: total === 1 ? 'Falta la única cuadra.' : `Faltan las ${total} cuadras.`,
      icono: 'pendiente',
    }
  }
  return {
    estado: 'en_marcha',
    rotulo: faltan === 1 ? 'Falta 1 cuadra' : `Faltan ${faltan} cuadras`,
    detalle: `Hechas ${hechas} de ${total}.`,
    icono: 'pendiente',
  }
}

export function tituloTerritoriosDeGrupo(cantidad: number): string {
  return cantidad > 1 ? 'Los territorios de tu grupo' : 'El territorio de tu grupo'
}

/** Quién marca, dicho para quien lo está leyendo. */
export function quienMarca(territorio: Pick<TerritorioDeGrupo, 'puedo_marcar' | 'puedo_gestionar'>): string {
  if (territorio.puedo_gestionar) return 'Vos podés marcar lo que se hizo, igual que en un territorio personal.'
  if (territorio.puedo_marcar) return 'Como conducís la salida del grupo, podés marcar lo que se hizo.'
  return 'Lo marca quien conduce la salida, el superintendente o un ayudante. Vos lo podés mirar.'
}

/** «desde el 3 de diciembre» a partir de AAAA-MM-DD, sin depender de la zona horaria. */
export function desdeCuando(fecha: string | null | undefined): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? '')
  if (!partes) return ''
  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ]
  const mes = meses[Number(partes[2]) - 1]
  return mes ? `desde el ${Number(partes[3])} de ${mes}` : ''
}

export function nombreDeGrupo(grupo: { group_number: number | null; group_name: string | null } | null | undefined): string {
  const nombre = grupo?.group_name?.trim()
  if (nombre) return nombre
  return grupo?.group_number != null ? `Grupo ${grupo.group_number}` : 'tu grupo'
}

export type AvisoDeEspera = {
  tono: 'espera' | 'rechazo'
  titulo: string
  detalle: string
}

/**
 * Qué decirle a quien pegó el código del grupo. `null` cuando no hay nada que
 * avisar (ya es del grupo, o nunca pegó un código).
 */
export function avisoDeEspera(pedido: PedidoDeGrupo | null | undefined): AvisoDeEspera | null {
  if (!pedido) return null
  const grupo = nombreDeGrupo(pedido)
  if (pedido.estado === 'esperando') {
    return {
      tono: 'espera',
      titulo: 'Esperá la aprobación',
      detalle: `Ya pediste entrar a ${grupo}. Falta que el superintendente del grupo te apruebe: cuando lo haga, vas a poder usar la aplicación. No hace falta que hagas nada más.`,
    }
  }
  if (pedido.estado === 'rechazado') {
    return {
      tono: 'rechazo',
      titulo: 'No aprobaron tu pedido',
      detalle: `El superintendente de ${grupo} no aprobó tu ingreso. Si fue un error, hablá con él o pegá de nuevo el código de tu grupo.`,
    }
  }
  return null
}
