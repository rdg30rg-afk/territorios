const CANONICAL_APP_ORIGIN = 'https://congregacion.estracom.com.ar'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Keeps confirmation links on the real Territorios site. A user can open the
 * app through a preview, an old Hostinger alias, or an HTTP variant; those
 * origins must not become the destination embedded in a signup email.
 */
export function confirmationOrigin(origin: string): string {
  try {
    const parsed = new URL(origin)
    if (parsed.hostname === 'congregacion.estracom.com.ar') {
      return CANONICAL_APP_ORIGIN
    }
    if (LOCAL_HOSTS.has(parsed.hostname) && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return parsed.origin
    }
  } catch {
    // Fall through to the canonical production origin for malformed input.
  }
  return CANONICAL_APP_ORIGIN
}

export function confirmationRedirectUrl(origin: string): string {
  const url = new URL('/login', confirmationOrigin(origin))
  url.searchParams.set('confirmado', '1')
  return url.toString()
}

/** La pantalla donde se pone la contraseña nueva al volver del correo. */
export const RUTA_NUEVA_CONTRASENA = '/nueva-contrasena'

/**
 * A dónde vuelve el enlace de «Olvidé mi contraseña». Igual que la
 * confirmación: siempre al sitio real, nunca a una vista previa o a un alias.
 * Esta dirección tiene que estar permitida en Supabase (Authentication → URL
 * Configuration → Redirect URLs); si no, el correo lleva al inicio y no acá.
 */
export function recoveryRedirectUrl(origin: string): string {
  return new URL(RUTA_NUEVA_CONTRASENA, confirmationOrigin(origin)).toString()
}
