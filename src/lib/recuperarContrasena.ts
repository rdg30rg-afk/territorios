/**
 * RECUPERAR LA CONTRASEÑA POR CORREO: las reglas, sin pantalla
 *
 * El camino completo: «Olvidé mi contraseña» en el ingreso → la persona
 * escribe su usuario o su correo → Supabase manda un correo con un enlace →
 * el enlace abre /nueva-contrasena → ahí pone la contraseña nueva.
 *
 * Tres reglas que no se negocian:
 * - La respuesta es LA MISMA exista o no la cuenta. Si dijéramos «ese usuario
 *   no existe», cualquiera podría armar la lista de quién está registrado.
 * - No se promete un correo que quizá no llega: el mismo mensaje dice qué
 *   hacer si no llega o si la cuenta no tiene un correo de verdad.
 * - Solo se dice «no salió» cuando falló la conexión o el servidor, que es
 *   algo que no depende de quién sea la cuenta.
 */

export const MENSAJE_ENLACE_ENVIADO =
  'Si hay una cuenta con ese usuario o correo, le mandamos un correo con un enlace para poner una contraseña nueva. Puede tardar unos minutos. Fijate también en el correo no deseado.'

export const MENSAJE_SI_NO_LLEGA =
  '¿No te llega, o tu cuenta no tiene un correo tuyo? Pedile a tu superintendente que te ponga una contraseña nueva.'

export const MENSAJE_PEDIDO_NO_SALIO =
  'No pudimos pedir el enlace. Revisá la conexión y volvé a intentar.'

export const MENSAJE_CORREO_INCOMPLETO =
  'Ese correo no está completo. Fijate que tenga el arroba y lo que va después, como nombre@ejemplo.com.'

export const MENSAJE_FALTA_USUARIO = 'Escribí tu usuario o tu correo.'

export const LARGO_MINIMO_CONTRASENA = 6

/** Lo que Supabase devuelve cuando algo falla. Solo se mira esto. */
export type ErrorDeAuth = { message?: string; status?: number; name?: string; code?: string }

export type PasosDeRecuperacion = {
  /** Traduce un nombre de usuario a su correo; null si no hay tal usuario. */
  resolverUsuario: (usuario: string) => Promise<string | null>
  /** Pide el correo de recuperación. Devuelve el error, o null si salió. */
  mandarCorreo: (correo: string) => Promise<ErrorDeAuth | null>
}

export type ResultadoDelPedido =
  | { estado: 'enviado' }
  | { estado: 'revisar'; mensaje: string }
  | { estado: 'no_salio'; mensaje: string }

const FORMA_DE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** ¿Falló la conexión o el servidor? (No depende de quién sea la cuenta.) */
export function esFallaDeConexion(error: ErrorDeAuth | null | undefined): boolean {
  if (!error) return false
  if (error.name === 'AuthRetryableFetchError') return true
  if (typeof error.status === 'number' && (error.status === 0 || error.status >= 500)) return true
  return /failed to fetch|load failed|networkerror|network request failed/i.test(error.message ?? '')
}

export async function pedirEnlaceDeRecuperacion(
  usuarioOCorreo: string,
  pasos: PasosDeRecuperacion,
): Promise<ResultadoDelPedido> {
  const dato = usuarioOCorreo.trim()
  if (!dato) return { estado: 'revisar', mensaje: MENSAJE_FALTA_USUARIO }

  let correo: string | null = dato
  if (dato.includes('@')) {
    if (!FORMA_DE_CORREO.test(dato)) return { estado: 'revisar', mensaje: MENSAJE_CORREO_INCOMPLETO }
  } else {
    try {
      correo = await pasos.resolverUsuario(dato)
    } catch {
      return { estado: 'no_salio', mensaje: MENSAJE_PEDIDO_NO_SALIO }
    }
    // Un usuario que no existe recibe la misma respuesta que uno que sí.
    if (!correo) return { estado: 'enviado' }
  }

  let error: ErrorDeAuth | null
  try {
    error = await pasos.mandarCorreo(correo)
  } catch {
    return { estado: 'no_salio', mensaje: MENSAJE_PEDIDO_NO_SALIO }
  }
  if (esFallaDeConexion(error)) return { estado: 'no_salio', mensaje: MENSAJE_PEDIDO_NO_SALIO }
  // Cualquier otro rechazo (correo desconocido, «ya pediste uno hace un
  // minuto») se contesta igual: distinguirlos delataría qué cuentas existen.
  return { estado: 'enviado' }
}

export type Llegada = 'recuperacion' | 'vencido' | 'nada'

/**
 * Cómo llegó la persona a /nueva-contrasena, leyendo la dirección. Supabase
 * vuelve con `#access_token=…&type=recovery` si el enlace sirve y con
 * `#error=access_denied&error_code=otp_expired…` si venció o ya se usó.
 */
export function leerLlegada(hash: string, search: string): Llegada {
  const partes = [hash.replace(/^#/, ''), search.replace(/^\?/, '')]
  let recuperacion = false
  for (const parte of partes) {
    const datos = new URLSearchParams(parte)
    if (datos.get('error') || datos.get('error_code') || datos.get('error_description')) return 'vencido'
    if (datos.get('type') === 'recovery') recuperacion = true
  }
  return recuperacion ? 'recuperacion' : 'nada'
}

/** Devuelve qué corregir, o null si la contraseña nueva se puede guardar. */
export function revisarContrasenaNueva(nueva: string, repetida: string): string | null {
  if (nueva.length < LARGO_MINIMO_CONTRASENA) {
    return `La contraseña tiene que tener al menos ${LARGO_MINIMO_CONTRASENA} letras o números.`
  }
  if (nueva !== repetida) return 'Las dos contraseñas no son iguales. Escribilas de nuevo.'
  return null
}

export const MENSAJE_ENLACE_VENCIDO =
  'Este enlace ya no sirve: se usa una sola vez y vence al rato. Pedí uno nuevo.'

/** El rechazo de Supabase al guardar la contraseña, dicho para la persona. */
export function decirErrorAlGuardar(error: ErrorDeAuth | null | undefined): string {
  const mensaje = (error?.message ?? '').toLowerCase()
  if (esFallaDeConexion(error)) {
    return 'No pudimos guardar la contraseña. Revisá la conexión y volvé a intentar.'
  }
  if (mensaje.includes('different from the old') || error?.code === 'same_password') {
    return 'Esa es la contraseña que ya tenías. Poné una distinta.'
  }
  if (mensaje.includes('at least') || mensaje.includes('weak') || error?.code === 'weak_password') {
    return `Esa contraseña es muy corta o muy fácil. Usá al menos ${LARGO_MINIMO_CONTRASENA} letras o números.`
  }
  if (mensaje.includes('session missing') || mensaje.includes('jwt') || error?.status === 401 || error?.status === 403) {
    return MENSAJE_ENLACE_VENCIDO
  }
  return 'No pudimos guardar la contraseña. Volvé a intentar.'
}
