/**
 * CERRAR SESIÓN, CON LA CONFIRMACIÓN EN UNA HOJA PROPIA
 *
 * El aviso de «tenés marcas sin enviar» salía con `window.confirm`: un cartel
 * del navegador, con letra chica, botones «Aceptar / Cancelar» que no dicen
 * qué hacen, y que en la app instalada a veces ni aparece. Ahora la pregunta
 * la hace ConfirmarCerrarSesion, y estas dos funciones son lo que necesita:
 * qué avisar antes de salir, y salir una vez que la persona dijo que sí.
 *
 * `signOut` del proveedor de acceso sigue igual (lo usa el panel): por eso
 * acá se cierra directo contra Supabase, sin volver a preguntar. El proveedor
 * se entera por el mismo evento de siempre y limpia la pantalla.
 */
import { pendingBeforeLogout } from './pendingBeforeLogout'
import { supabase } from './supabase'

/** Lo que quedó sin enviar en este dispositivo; null si no hay nada que avisar. */
export function avisoAntesDeSalir(userId: string | null | undefined): string | null {
  if (!userId) return null
  try {
    const proyecto = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]
    return pendingBeforeLogout(localStorage, proyecto, userId)
  } catch {
    return 'No pudimos comprobar los envíos pendientes. No borres los datos del navegador. ¿Querés cerrar sesión igualmente?'
  }
}

/** Cierra la sesión sin preguntar: la pregunta ya se hizo en la hoja. */
export async function cerrarSesionConfirmada(): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
