import type { AccessContext, Profile } from '../context/AuthTypes'
import { juzgar, UUID } from './candadoSimulacion.ts'
import {
  CONDUCTOR_DE_PRUEBA, conFilasDePrueba, esDePrueba, leerMarcaDeSalidas, type CualesSalidas,
} from './salidasDePrueba.ts'

/**
 * Modo simulación: para recorrer la app contra la base real, como otro rol,
 * sin romper lo que ya existe.
 *
 * Solo se enciende si el servidor de desarrollo arranca con
 * VITE_SIMULACION=1 (la configuración «simulacion» de .claude/launch.json).
 * En el sitio publicado esa variable no existe y nada de esto corre.
 *
 * La regla del candado: se puede crear, y se puede tocar lo que se creó
 * durante la simulación. Lo que ya existía no se modifica ni se borra. Las
 * marcas del territorio personal pasan, porque son de quien inició sesión.
 *
 * `?como=publicador|conductor|super` muestra la pantalla como ese rol y
 * `?soy=Nombre` cambia el nombre que se ve. Es solo la vista: los permisos
 * con que la base contesta siguen siendo los de la sesión real.
 */
export const modoSimulacion = import.meta.env.VITE_SIMULACION === '1'

export type RolSimulado = 'publicador' | 'conductor' | 'super'

const CLAVE_ROL = 'simulacion:como'
const CLAVE_NOMBRE = 'simulacion:soy'
const CLAVE_CREADOS = 'simulacion:creados'
const CLAVE_BITACORA = 'simulacion:bitacora'

function esRol(valor: string | null): valor is RolSimulado {
  return valor === 'publicador' || valor === 'conductor' || valor === 'super'
}

function leerPersonaje(): { rol: RolSimulado | null; nombre: string | null } {
  if (!modoSimulacion || typeof window === 'undefined') return { rol: null, nombre: null }
  try {
    const pedido = new URLSearchParams(window.location.search)
    const como = pedido.get('como')
    if (como === 'admin') sessionStorage.removeItem(CLAVE_ROL)
    else if (esRol(como)) sessionStorage.setItem(CLAVE_ROL, como)
    const soy = pedido.get('soy')?.trim()
    if (soy) sessionStorage.setItem(CLAVE_NOMBRE, soy.slice(0, 60))
    const rol = sessionStorage.getItem(CLAVE_ROL)
    return { rol: esRol(rol) ? rol : null, nombre: sessionStorage.getItem(CLAVE_NOMBRE) }
  } catch {
    return { rol: null, nombre: null }
  }
}

// Se decide una vez por carga de la pestaña: las redirecciones del router
// pierden el `?como=`, y el personaje no puede cambiar a mitad de un recorrido.
const personaje = leerPersonaje()

function leerSalidasDePrueba(): boolean {
  if (!modoSimulacion || typeof window === 'undefined') return false
  try {
    return leerMarcaDeSalidas(window.location.search, sessionStorage)
  } catch {
    return false
  }
}

// `?salidas=prueba`: igual que el personaje, se decide una vez por carga.
const salidasDePrueba = leerSalidasDePrueba()

type Vista = { profile: Profile | null; contexto: AccessContext | null }
let ultima: { de: Vista; vista: Vista } | null = null

/**
 * Devuelve el perfil y el contexto como los vería el personaje de la pestaña.
 * Para el mismo par de entrada devuelve siempre los mismos objetos, así toda
 * la app comparte una sola identidad de perfil.
 */
export function verComo(profile: Profile | null, contexto: AccessContext | null): Vista {
  if (ultima && ultima.de.profile === profile && ultima.de.contexto === contexto) return ultima.vista
  const vista = armarVista(profile, contexto)
  ultima = { de: { profile, contexto }, vista }
  return vista
}

function armarVista(profile: Profile | null, contexto: AccessContext | null): Vista {
  if (!modoSimulacion || !profile || (!personaje.rol && !personaje.nombre)) {
    return { profile, contexto }
  }
  const nombre = personaje.nombre ?? profile.full_name
  if (!personaje.rol) {
    return {
      profile: { ...profile, full_name: nombre },
      contexto: contexto ? { ...contexto, full_name: nombre } : contexto,
    }
  }
  const conduce = personaje.rol === 'conductor'
  const esSuper = personaje.rol === 'super'
  const rolViejo = conduce ? 'conductor' : esSuper ? 'superintendente' : 'viewer'
  // Con las salidas de prueba, el conductor simulado conduce aunque la sesión
  // real no tenga conductor: si no, «Conducís vos» no se podría mirar.
  const driverId = conduce ? profile.driver_id ?? (salidasDePrueba ? CONDUCTOR_DE_PRUEBA : null) : null
  return {
    profile: { ...profile, full_name: nombre, role: rolViejo, system_role: 'miembro', driver_id: driverId },
    contexto: contexto
      ? {
          ...contexto,
          full_name: nombre,
          role: rolViejo,
          system_role: 'miembro',
          driver_id: driverId,
          es_conductor: conduce,
          es_super_de_grupo: esSuper,
          rol_en_grupo: contexto.group_id ? (esSuper ? 'superintendente' : 'publicador') : contexto.rol_en_grupo,
          puede_administrar_grupo: esSuper,
          puede_informar_salidas: conduce || esSuper,
          puede_abrir_panel: false,
          puede_administrar_admins: false,
        }
      : contexto,
  }
}

/**
 * Con `?salidas=prueba`, lo leído de `salidas` más las inventadas (ver
 * salidasDePrueba.ts). Sin la marca devuelve lo mismo que recibió.
 */
export function conSalidasDePrueba(
  filas: Record<string, unknown>[],
  cuales: CualesSalidas,
  territorios: readonly { id: string; name: string }[],
): Record<string, unknown>[] {
  if (!modoSimulacion || !salidasDePrueba) return filas
  const vista = ultima?.vista
  return conFilasDePrueba(filas, cuales, {
    ahora: new Date(),
    territorios,
    driverId: vista?.profile?.driver_id ?? null,
    groupId: vista?.contexto?.group_id ?? null,
    nombre: vista?.profile?.full_name ?? null,
    punto: vista?.contexto
      ? {
          nombre: vista.contexto.punto_grupo_nombre,
          lat: vista.contexto.punto_grupo_lat,
          lng: vista.contexto.punto_grupo_lng,
        }
      : null,
  })
}

// ── El candado (las reglas están en candadoSimulacion.ts) ─────────────────

function leerLista(clave: string): unknown[] {
  try {
    const valor = JSON.parse(localStorage.getItem(clave) ?? '[]')
    return Array.isArray(valor) ? valor : []
  } catch {
    return []
  }
}

function creados(): Set<string> {
  return new Set(leerLista(CLAVE_CREADOS).filter((id): id is string => typeof id === 'string'))
}

function recordarCreados(cuerpo: unknown) {
  const nuevos: string[] = []
  const mirar = (valor: unknown) => {
    if (typeof valor === 'string' && UUID.test(valor) && !esDePrueba(valor)) nuevos.push(valor)
    else if (valor && typeof valor === 'object' && 'id' in valor) mirar((valor as { id: unknown }).id)
  }
  if (Array.isArray(cuerpo)) cuerpo.forEach(mirar)
  else mirar(cuerpo)
  if (!nuevos.length) return
  try {
    localStorage.setItem(CLAVE_CREADOS, JSON.stringify([...new Set([...creados(), ...nuevos])]))
  } catch {
    // Sin registro, lo creado queda protegido como si ya existiera.
  }
}

const cuenta = { guardados: 0, bloqueados: 0 }

function anotar(metodo: string, url: URL, resultado: string, detalle: string) {
  if (resultado === 'bloqueado') cuenta.bloqueados += 1
  else if (resultado === 'guardado') cuenta.guardados += 1
  const renglon = {
    cuando: new Date().toISOString(),
    quien: personaje.nombre ?? personaje.rol ?? 'sesión real',
    metodo,
    ruta: url.pathname + (url.searchParams.get('id') ? `?id=${url.searchParams.get('id')}` : ''),
    resultado,
    detalle,
  }
  try {
    localStorage.setItem(CLAVE_BITACORA, JSON.stringify([...leerLista(CLAVE_BITACORA), renglon].slice(-600)))
  } catch {
    // La bitácora es para revisar después; nunca frena la app.
  }
  console.info(`[simulación] ${resultado}: ${metodo} ${renglon.ruta}${detalle ? ` — ${detalle}` : ''}`)
  pintarInsignia()
}

function pintarInsignia() {
  if (typeof document === 'undefined' || !document.body) return
  let insignia = document.getElementById('insignia-simulacion')
  if (!insignia) {
    insignia = document.createElement('div')
    insignia.id = 'insignia-simulacion'
    insignia.setAttribute('aria-hidden', 'true')
    insignia.style.cssText =
      'position:fixed;top:3px;left:50%;transform:translateX(-50%);z-index:99999;pointer-events:none;' +
      'font:600 11px/1.2 system-ui,sans-serif;padding:3px 9px;border-radius:999px;background:#7c2d12;' +
      'color:#fff;opacity:.92;white-space:nowrap'
    document.body.appendChild(insignia)
  }
  insignia.textContent =
    `Simulación${personaje.rol ? ` · ${personaje.rol}` : ''}${salidasDePrueba ? ' · salidas de prueba' : ''} · ` +
    `${cuenta.guardados} guardados · ${cuenta.bloqueados} bloqueados`
}

let instalada = false

/** Pone el candado sobre `fetch`. Hay que llamarlo antes de crear el cliente. */
export function instalarSimulacion(supabaseUrl: string) {
  if (!modoSimulacion || instalada || typeof window === 'undefined') return
  instalada = true
  const origenBase = new URL(supabaseUrl).origin
  const original = window.fetch.bind(window)

  window.fetch = async (input, init) => {
    const esPedido = typeof Request !== 'undefined' && input instanceof Request
    const url = new URL(esPedido ? input.url : String(input), window.location.href)
    if (url.origin !== origenBase) return original(input, init)

    const metodo = (init?.method ?? (esPedido ? input.method : 'GET')).toUpperCase()
    const cuerpo = typeof init?.body === 'string' ? init.body : null
    const veredicto = juzgar(url, metodo, cuerpo, creados)
    if (veredicto.tipo === 'lectura') return original(input, init)

    // Nunca se anota el cuerpo de un pedido de cuentas: puede traer una clave.
    const detalle = url.pathname.startsWith('/auth/') ? '' : (cuerpo ?? '').slice(0, 240)

    if (veredicto.tipo === 'bloqueada') {
      anotar(metodo, url, 'bloqueado', `${veredicto.motivo}${detalle ? ` · ${detalle}` : ''}`)
      const mensaje = `Modo simulación: esto no se guardó (${veredicto.motivo}).`
      return new Response(
        JSON.stringify({ code: 'SIMUL', message: mensaje, msg: mensaje, details: null, hint: null }),
        { status: veredicto.estado ?? 403, headers: { 'content-type': 'application/json' } },
      )
    }

    let pedido = init
    if (veredicto.pedirFila) {
      // Sin la fila de vuelta no se sabe qué id nació, y no se la podría tocar después.
      const cabeceras = new Headers(init?.headers)
      cabeceras.set('Prefer', 'return=representation')
      pedido = { ...init, headers: cabeceras }
    }
    const respuesta = await original(input, pedido)
    anotar(metodo, url, respuesta.ok ? 'guardado' : `rechazado ${respuesta.status}`, detalle)
    if (veredicto.registrar && respuesta.ok) {
      try {
        recordarCreados(await respuesta.clone().json())
      } catch {
        // Una respuesta sin cuerpo no trae ids que recordar.
      }
    }
    return respuesta
  }

  if (document.body) pintarInsignia()
  else document.addEventListener('DOMContentLoaded', pintarInsignia)
}
