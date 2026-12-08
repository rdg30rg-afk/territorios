/**
 * CREAR LA CUENTA, DE A UNA PREGUNTA
 *
 * El registro pedía cinco datos juntos. Ahora son cuatro pantallas, una idea
 * en cada una: cómo te llamás, tu correo, con qué vas a entrar y el código
 * del grupo. Acá vive lo que se puede probar sin pantalla: qué falta en cada
 * paso, qué usuario se sugiere y a qué paso vuelve cada error.
 *
 * Los datos son los mismos de antes y se mandan igual: esto no cambia qué se
 * guarda, solo cómo se pregunta.
 */

export type PasoRegistro = 1 | 2 | 3 | 4

export const PASOS_DE_REGISTRO = 4

export type DatosRegistro = {
  nombre: string
  correo: string
  usuario: string
  clave: string
  codigo: string
}

export const LARGO_MINIMO_DE_CLAVE = 6
export const LARGO_DEL_CODIGO = 6

/** «Juan Pérez» → «jperez». Es una sugerencia: la persona la puede cambiar. */
export function sugerirUsuario(nombre: string): string {
  const palabras = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (palabras.length === 0) return ''
  if (palabras.length === 1) return palabras[0].slice(0, 20)
  return `${palabras[0][0]}${palabras[palabras.length - 1]}`.slice(0, 20)
}

export function correoValido(texto: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(texto.trim())
}

/**
 * Lo que falta para seguir, dicho como se le diría a alguien al lado. `null`
 * si el paso está completo.
 */
export function faltaEnElPaso(paso: PasoRegistro, datos: DatosRegistro): string | null {
  if (paso === 1) {
    const nombre = datos.nombre.trim()
    if (nombre.length < 3) return 'Escribí tu nombre y tu apellido.'
    return null
  }
  if (paso === 2) {
    const correo = datos.correo.trim()
    if (!correo) return 'Escribí tu correo.'
    if (!correo.includes('@')) return 'Al correo le falta la arroba (@). Por ejemplo: nombre@gmail.com'
    if (!correoValido(correo)) return 'Ese correo no parece estar completo. Por ejemplo: nombre@gmail.com'
    return null
  }
  if (paso === 3) {
    const usuario = datos.usuario.trim()
    if (usuario.length < 3) return 'El usuario tiene que tener 3 letras o más.'
    if (/\s/.test(usuario)) return 'El usuario va todo junto, sin espacios.'
    if (usuario.includes('@')) return 'El usuario va sin arroba. El correo ya lo pusiste antes.'
    if (datos.clave.length < LARGO_MINIMO_DE_CLAVE) return `La contraseña tiene que tener ${LARGO_MINIMO_DE_CLAVE} letras o números, o más.`
    return null
  }
  const codigo = datos.codigo.trim()
  // El código es opcional: vacío vale. A medio escribir, no.
  if (codigo && codigo.length !== LARGO_DEL_CODIGO) return `El código tiene ${LARGO_DEL_CODIGO} letras o números. Si no lo tenés, dejalo vacío.`
  return null
}

/**
 * Lo que contesta el servidor cuando no puede crear la cuenta, llevado al
 * paso donde se arregla. `texto: null` es «no lo conozco»: se muestra tal
 * cual, en el último paso.
 */
export function errorDeRegistro(crudo: string): { paso: PasoRegistro; texto: string | null } {
  const e = crudo.toLowerCase()
  if (e.includes('already registered') || e.includes('already been registered')) {
    return {
      paso: 2,
      texto: 'Ya hay una cuenta con ese correo. Volvé a «Ingresar»; si no te acordás de la contraseña, ahí está «Olvidé mi contraseña».',
    }
  }
  if (e.includes('invalid format') || e.includes('is invalid') || e.includes('invalid email')) {
    return { paso: 2, texto: 'Ese correo no parece estar bien escrito. Fijate que tenga la arroba (@).' }
  }
  if (e.includes('password should be') || e.includes('weak password')) {
    return { paso: 3, texto: `La contraseña tiene que tener ${LARGO_MINIMO_DE_CLAVE} letras o números, o más.` }
  }
  if (e.includes('database error saving new user') || e.includes('duplicate key') || e.includes('unique constraint')) {
    return { paso: 3, texto: 'No pudimos crear la cuenta. Puede que ese usuario ya lo tenga otra persona: probá con otro.' }
  }
  return { paso: 4, texto: null }
}

/** Cómo terminó: decide qué se le dice que sigue. */
export type FinDeRegistro = 'grupo' | 'lista' | 'correo' | 'codigo-malo'

export function finDeRegistro(resultado: { joined?: boolean; confirmed?: boolean; cuentaCreada?: boolean }): FinDeRegistro {
  if (resultado.cuentaCreada) return 'codigo-malo'
  if (resultado.joined) return 'grupo'
  return resultado.confirmed ? 'lista' : 'correo'
}

/**
 * Lo que se muestra al terminar. Se guarda mientras dure la pestaña: al crear
 * la cuenta la sesión se abre y se cierra sola, y en ese ida y vuelta la
 * pantalla puede armarse de nuevo. Sin esto, «lo que sigue» se perdería justo
 * cuando más hace falta.
 */
export type FinGuardado = { tipo: FinDeRegistro; nombre: string; codigo: string; usuario: string }

const FINES: readonly FinDeRegistro[] = ['grupo', 'lista', 'correo', 'codigo-malo']

export function leerFinDeRegistro(crudo: string | null | undefined): FinGuardado | null {
  if (!crudo) return null
  try {
    const dato = JSON.parse(crudo) as Partial<Record<keyof FinGuardado, unknown>> | null
    if (!dato || typeof dato !== 'object') return null
    const tipo = FINES.find((uno) => uno === dato.tipo)
    if (!tipo) return null
    const texto = (valor: unknown, largo: number) => (typeof valor === 'string' ? valor.slice(0, largo) : '')
    return {
      tipo,
      nombre: texto(dato.nombre, 40),
      codigo: texto(dato.codigo, LARGO_DEL_CODIGO),
      usuario: texto(dato.usuario, 120),
    }
  } catch {
    return null
  }
}
