/**
 * «INSTALAR LA APP», TAMBIÉN PARA EL HERMANO
 *
 * El navegador avisa UNA vez, apenas carga la página, que la app se puede
 * instalar (`beforeinstallprompt`). Quien no esté escuchando en ese momento
 * se lo pierde. «Mi cuenta» vive en una pantalla que se carga después de
 * comprobar el acceso: llegaba tarde. Por eso el aviso se guarda acá, en un
 * módulo que App.tsx importa al arrancar, y el botón lo usa cuando aparece.
 *
 * Donde el navegador no avisa (el iPhone no lo hace nunca) no se muestra un
 * botón que no haría nada: se dicen los pasos a mano.
 */

type AvisoDeInstalacion = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type EstadoDeInstalacion = 'se-puede-pedir' | 'recien-instalada' | 'sin-aviso'
export type ComoInstalar = 'boton' | 'lista' | 'pasos-iphone' | 'pasos-navegador' | 'nada'

let aviso: AvisoDeInstalacion | null = null
let estado: EstadoDeInstalacion = 'sin-aviso'
const oyentes = new Set<() => void>()

function pasarA(siguiente: EstadoDeInstalacion) {
  estado = siguiente
  oyentes.forEach((oyente) => oyente())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (evento) => {
    // Sin esto Chrome muestra su propia barra, cuando quiere y no cuando la
    // persona lo pide.
    evento.preventDefault()
    aviso = evento as AvisoDeInstalacion
    pasarA('se-puede-pedir')
  })
  window.addEventListener('appinstalled', () => {
    aviso = null
    pasarA('recien-instalada')
  })
}

export function estadoDeInstalacion(): EstadoDeInstalacion {
  return estado
}

export function alCambiarLaInstalacion(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => { oyentes.delete(oyente) }
}

/** Abre el cartel de instalación del navegador. El aviso sirve una sola vez. */
export async function pedirInstalacion(): Promise<'aceptada' | 'rechazada' | 'no-disponible'> {
  const guardado = aviso
  if (!guardado) return 'no-disponible'
  await guardado.prompt()
  const { outcome } = await guardado.userChoice
  aviso = null
  pasarA(outcome === 'accepted' ? 'recien-instalada' : 'sin-aviso')
  return outcome === 'accepted' ? 'aceptada' : 'rechazada'
}

/** ¿Ya se está usando como app instalada (y no en una pestaña del navegador)? */
export function abiertaComoApp(): boolean {
  if (typeof window === 'undefined') return false
  const enIPhone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return enIPhone || window.matchMedia?.('(display-mode: standalone)').matches === true
}

export function comoInstalar(datos: {
  estado: EstadoDeInstalacion
  abiertaComoApp: boolean
  userAgent: string
}): ComoInstalar {
  if (datos.abiertaComoApp) return 'nada'
  if (datos.estado === 'recien-instalada') return 'lista'
  if (datos.estado === 'se-puede-pedir') return 'boton'
  return /iphone|ipad|ipod/i.test(datos.userAgent) ? 'pasos-iphone' : 'pasos-navegador'
}

export const PASOS_PARA_INSTALAR: Record<'pasos-iphone' | 'pasos-navegador' | 'lista', string> = {
  'pasos-iphone':
    'Para tenerla como una app en el iPhone: tocá el botón Compartir del navegador y después «Agregar a inicio».',
  'pasos-navegador':
    'Para tenerla como una app: abrí el menú del navegador (los tres puntitos) y tocá «Instalar app» o «Agregar a pantalla principal».',
  lista: 'La app quedó instalada. Buscá «Territorios» entre tus aplicaciones.',
}
