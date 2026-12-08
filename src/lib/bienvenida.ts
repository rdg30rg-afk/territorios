/**
 * LA BIENVENIDA Y EL REPASO
 *
 * Quien entra por primera vez no sabe qué tocar. La bienvenida le hace dos
 * preguntas (si lee bien la letra y cómo se lleva con el teléfono) y con eso,
 * más lo que la cuenta ya sabe (cargo, grupo, territorio), el pin le enseña
 * solo lo suyo, sobre la pantalla de verdad.
 *
 * Tres reglas:
 * 1. El repaso no cambia datos. Un paso que guardaría algo (marcar una
 *    manzana, pedir, devolver, confirmar a alguien) se MIRA: el pin lo
 *    ilumina y la persona toca «Entendido». Solo se TOCA lo que abre o
 *    cambia de pantalla.
 * 2. Todos tienen repaso. El nivel cambia el ritmo (rápido, paso a paso, bien
 *    despacio), no si se enseña. Saltearlo es una decisión aparte y explícita.
 * 3. Solo lo que esa persona puede hacer. Lo que todavía no está en su
 *    pantalla se dice con palabras («cuando tengas un territorio…») en vez
 *    de señalar un lugar vacío.
 *
 * Acá vive la lógica, sin React: qué lecciones le tocan a cada uno, qué dice
 * cada paso y qué se guarda en el teléfono.
 */
import { esMiembroPendiente, puedePedirTerritorio, rotuloRolGrupo, tieneGrupo, type ContextoHermano } from './vistaHermano.ts'

/** Cómo se lleva con el teléfono. Lo elige la persona, no se le toma examen. */
export type NivelTelefono = 'mucho' | 'justo' | 'poco'
export type Repaso = NivelTelefono | 'sin-repaso'
export type VistaHermano = 'hoy' | 'salidas' | 'territorio'

export const NOMBRE_DE_VISTA: Record<VistaHermano, string> = {
  hoy: 'Hoy',
  salidas: 'Salidas',
  territorio: 'Mi territorio',
}

export type IdLeccion =
  | 'tocar'
  | 'codigo'
  | 'aprobar'
  | 'programar'
  | 'punto'
  | 'ver-salida'
  | 'marcar-grupo'
  | 'informar'
  | 'marcar'
  | 'devolver'
  | 'pedir'
  | 'invitar'

export type Paso = {
  /** La pestaña donde pasa. Si la persona está en otra, primero se la lleva. */
  vista?: VistaHermano
  /** El `data-guia` de lo que se ilumina. Sin blanco, el pin habla solo. */
  blanco?: string
  orden: string
  ayuda?: string
  /**
   * Lo que se dice si el blanco todavía no existe para esta persona (no tiene
   * territorio, no hay salida cargada). Con esto la lección termina ahí: lo
   * que sigue depende de algo que no está.
   */
  siFalta?: string
  /** Si el blanco no está, el paso se saltea sin decir nada. */
  opcional?: boolean
  /** 'tocar': avanza cuando toca el blanco. 'mirar': avanza con «Entendido». */
  avanza: 'tocar' | 'mirar'
}

export type Leccion = {
  id: IdLeccion
  titulo: string
  /** «Ya sabés …», al terminar. */
  cierre: string
  pasos: Paso[]
  /** Un solo paso, para quien eligió el repaso rápido. Siempre se mira. */
  rapido: Paso
}

const ABRIR_MI_GRUPO: Paso = {
  vista: 'hoy',
  blanco: 'tu-grupo',
  orden: 'Tocá «Abrir mi grupo».',
  ayuda: 'Ahí está todo lo de tu grupo.',
  avanza: 'tocar',
}

export const LECCIONES: Record<IdLeccion, Leccion> = {
  tocar: {
    id: 'tocar',
    titulo: 'Moverte por la app',
    cierre: 'Ya sabés moverte.',
    pasos: [
      {
        orden: 'Acá todo se hace con un toque, sin apretar fuerte.',
        ayuda: 'Si tocás algo que no era, no se rompe nada: siempre se puede volver.',
        avanza: 'mirar',
      },
      {
        vista: 'hoy',
        blanco: 'pestanias',
        orden: 'Estas tres de abajo son las partes de la app.',
        ayuda: 'Tocás una y cambia lo que ves: «Hoy», «Salidas» y «Mi territorio».',
        avanza: 'mirar',
      },
      {
        blanco: 'letra',
        orden: 'Si la letra te queda chica, tocá «Letra».',
        ayuda: 'Cada toque la agranda un poco más.',
        avanza: 'mirar',
      },
      {
        blanco: 'mi-cuenta',
        orden: 'Y si te perdés, tocá este botón y después «Cómo se usa».',
        ayuda: 'Ahí queda este repaso para verlo de nuevo.',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'pestanias',
      orden: 'Abajo están las tres partes: «Hoy», «Salidas» y «Mi territorio».',
      avanza: 'mirar',
    },
  },

  codigo: {
    id: 'codigo',
    titulo: 'Poner el código de tu grupo',
    cierre: 'Ya sabés entrar a tu grupo.',
    pasos: [
      {
        vista: 'hoy',
        blanco: 'codigo-grupo',
        orden: 'Escribí acá el código de tu grupo y tocá «Pedir entrar al grupo».',
        ayuda: 'El código te lo pasa el superintendente. Después él te aprueba.',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'codigo-grupo',
      orden: 'Acá va el código de tu grupo. Te lo pasa el superintendente y después te aprueba.',
      avanza: 'mirar',
    },
  },

  aprobar: {
    id: 'aprobar',
    titulo: 'Aprobar a quien pide entrar',
    cierre: 'Ya sabés aprobar a los hermanos.',
    pasos: [
      ABRIR_MI_GRUPO,
      {
        blanco: 'grupo-esperan',
        orden: 'Acá aparecen los que pidieron entrar.',
        ayuda: 'Con «Confirmar» entran al grupo. Con «No es del grupo», no.',
        siFalta: 'Cuando alguien pida entrar con el código, lo vas a ver acá arriba, con el botón «Confirmar».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'tu-grupo',
      orden: 'En «Abrir mi grupo» confirmás a los que piden entrar.',
      avanza: 'mirar',
    },
  },

  programar: {
    id: 'programar',
    titulo: 'Programar las salidas del grupo',
    cierre: 'Ya sabés programar las salidas.',
    pasos: [
      ABRIR_MI_GRUPO,
      {
        blanco: 'grupo-salidas',
        orden: 'Acá cargás las salidas del grupo.',
        ayuda: 'Cada una con su día, su territorio y quién conduce.',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'tu-grupo',
      orden: 'Ahí mismo cargás las salidas del grupo: día, territorio y conductor.',
      avanza: 'mirar',
    },
  },

  punto: {
    id: 'punto',
    titulo: 'Guardar el punto de encuentro',
    cierre: 'Ya sabés guardar el punto.',
    pasos: [
      ABRIR_MI_GRUPO,
      {
        blanco: 'grupo-punto',
        orden: 'Acá cargás dónde se junta el grupo.',
        ayuda: 'Escribís la esquina y tocás «Guardar el punto».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'tu-grupo',
      orden: 'Y guardás el punto de encuentro, para que todos sepan dónde se juntan.',
      avanza: 'mirar',
    },
  },

  invitar: {
    id: 'invitar',
    titulo: 'Pasar el código del grupo',
    cierre: 'Ya sabés invitar a tu grupo.',
    pasos: [
      ABRIR_MI_GRUPO,
      {
        blanco: 'grupo-codigo',
        orden: 'Este es el código de tu grupo.',
        ayuda: 'Tocá «Compartir por WhatsApp» y pasáselo a los hermanos.',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'tu-grupo',
      orden: 'También ahí está el código para que los hermanos se sumen.',
      avanza: 'mirar',
    },
  },

  'ver-salida': {
    id: 'ver-salida',
    titulo: 'Ver dónde es la salida',
    cierre: 'Ya sabés dónde mirar la salida.',
    pasos: [
      {
        vista: 'hoy',
        blanco: 'salida-de-hoy',
        orden: 'Acá arriba está tu próxima salida.',
        ayuda: 'La hora, el punto de encuentro y quién conduce.',
        siFalta: 'Cuando haya una salida cargada la vas a ver acá, en «Hoy», con la hora y el punto de encuentro.',
        avanza: 'mirar',
      },
      {
        blanco: 'como-llegar',
        orden: 'Con «En auto» o «En colectivo» te muestra cómo llegar.',
        opcional: true,
        avanza: 'mirar',
      },
      {
        vista: 'salidas',
        blanco: 'lista-salidas',
        orden: 'Y acá están todas las salidas, día por día.',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'salida-de-hoy',
      orden: 'En «Hoy» está tu próxima salida. En «Salidas», las de todos los días.',
      siFalta: 'Cuando haya una salida cargada la vas a ver en «Hoy». En «Salidas» están las de todos los días.',
      avanza: 'mirar',
    },
  },

  'marcar-grupo': {
    id: 'marcar-grupo',
    titulo: 'Marcar el territorio del grupo',
    cierre: 'Ya sabés dónde está el territorio del grupo.',
    pasos: [
      {
        vista: 'hoy',
        blanco: 'territorio-del-grupo',
        orden: 'Este es el territorio que está trabajando tu grupo.',
        ayuda: 'Abrilo desde acá: se ve el mapa y se marca igual que el tuyo.',
        siFalta: 'Cuando tu grupo tenga un territorio, aparece acá, en «Hoy».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'territorio-del-grupo',
      orden: 'El territorio del grupo se abre desde acá y se marca igual que el tuyo.',
      siFalta: 'Cuando tu grupo tenga un territorio, aparece en «Hoy» y se marca igual que el tuyo.',
      avanza: 'mirar',
    },
  },

  informar: {
    id: 'informar',
    titulo: 'Informar la salida',
    cierre: 'Ya sabés informar la salida.',
    pasos: [
      {
        vista: 'hoy',
        blanco: 'informar',
        orden: 'Cuando termina la salida, tocá «Informar la salida».',
        ayuda: 'Marcás lo que recorrieron y queda anotado.',
        siFalta: 'Después de una salida que conducís, acá en «Hoy» aparece «Informar la salida».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'hoy',
      blanco: 'informar',
      orden: 'Al terminar una salida que conducís, la informás con este botón.',
      siFalta: 'Después de una salida que conducís, en «Hoy» aparece «Informar la salida».',
      avanza: 'mirar',
    },
  },

  marcar: {
    id: 'marcar',
    titulo: 'Marcar lo que recorrí',
    cierre: 'Ya sabés marcar.',
    pasos: [
      {
        vista: 'territorio',
        blanco: 'marcar',
        orden: 'Tocá «Marcar lo que recorrí».',
        ayuda: 'Se abre el mapa grande.',
        siFalta: 'Cuando tengas un territorio, acá aparece «Marcar lo que recorrí».',
        avanza: 'tocar',
      },
      {
        blanco: 'mapa-marcar',
        orden: 'Tocás la manzana que recorriste y queda marcada.',
        ayuda: 'Hacelo cuando la hayas recorrido de verdad. Ahora solo mirá dónde es.',
        avanza: 'mirar',
      },
      {
        blanco: 'deshacer',
        orden: 'Si te equivocás, tocá «Deshacer».',
        opcional: true,
        avanza: 'mirar',
      },
      {
        blanco: 'listo',
        orden: 'Cuando termines, tocá «Listo».',
        ayuda: 'Queda guardado solo.',
        avanza: 'tocar',
      },
    ],
    rapido: {
      vista: 'territorio',
      blanco: 'marcar',
      orden: 'Con «Marcar lo que recorrí» se abre el mapa: tocás la manzana y queda marcada.',
      ayuda: 'Si te equivocás, «Deshacer». Al terminar, «Listo».',
      siFalta: 'Cuando tengas un territorio, acá aparece «Marcar lo que recorrí».',
      avanza: 'mirar',
    },
  },

  devolver: {
    id: 'devolver',
    titulo: 'Devolver el territorio y pedir otro',
    cierre: 'Ya sabés devolver el territorio.',
    pasos: [
      {
        vista: 'territorio',
        blanco: 'devolver',
        orden: 'Cuando lo terminás, tocá «Devolver territorio».',
        ayuda: 'Antes de devolverlo te pregunta. Después podés pedir otro acá mismo.',
        siFalta: 'Cuando tengas un territorio, abajo de todo aparece «Devolver territorio».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'territorio',
      blanco: 'devolver',
      orden: 'Al terminarlo lo devolvés con este botón y podés pedir otro.',
      siFalta: 'Cuando tengas un territorio, abajo de todo aparece «Devolver territorio».',
      avanza: 'mirar',
    },
  },

  pedir: {
    id: 'pedir',
    titulo: 'Pedir un territorio',
    cierre: 'Ya sabés pedir un territorio.',
    pasos: [
      {
        vista: 'territorio',
        blanco: 'elegir-territorio',
        orden: 'Elegí de la lista el territorio que querés.',
        ayuda: 'Se abre el mapa para que lo mires antes.',
        avanza: 'mirar',
      },
      {
        blanco: 'pedir',
        orden: 'Después tocá «Pedir el territorio».',
        ayuda: 'Queda pedido. Cuando te lo confirmen lo vas a ver en «Hoy».',
        avanza: 'mirar',
      },
    ],
    rapido: {
      vista: 'territorio',
      blanco: 'elegir-territorio',
      orden: 'Acá elegís un territorio y lo pedís. Cuando te lo confirmen lo ves en «Hoy».',
      avanza: 'mirar',
    },
  },
}

/** Las tres maneras de contestar «¿Cómo te llevás con el teléfono?». */
export const NIVELES: ReadonlyArray<{ id: NivelTelefono; titulo: string; detalle: string; promesa: string }> = [
  { id: 'mucho', titulo: 'Lo uso para todo', detalle: 'WhatsApp, fotos, el banco, pagar.', promesa: 'Te hago un repaso rápido.' },
  { id: 'justo', titulo: 'WhatsApp y poco más', detalle: 'Mando mensajes y audios, y llamo.', promesa: 'Te lo muestro paso a paso.' },
  { id: 'poco', titulo: 'Me cuesta', detalle: 'Casi siempre me ayuda alguien.', promesa: 'Vamos bien despacio, de a un toque.' },
]

export function nombreDelRepaso(repaso: Repaso): string {
  if (repaso === 'mucho') return 'Repaso rápido'
  if (repaso === 'poco') return 'Bien despacio'
  if (repaso === 'justo') return 'Paso a paso'
  return 'Sin repaso'
}

export type Situacion = {
  contexto: ContextoHermano | null | undefined
  /** Tiene un territorio personal asignado. */
  tengoTerritorio: boolean
  nivel: Repaso
}

/**
 * Las lecciones que le tocan a esta persona, en el orden en que conviene
 * verlas. Las tres primeras son «lo tuyo»; todas quedan en «Cómo se usa».
 */
export function leccionesPara({ contexto, tengoTerritorio, nivel }: Situacion): IdLeccion[] {
  const ids: IdLeccion[] = []
  if (nivel === 'poco') ids.push('tocar')
  if (!contexto) return [...ids, 'ver-salida']

  const enGrupo = tieneGrupo(contexto)
  const pendiente = esMiembroPendiente(contexto)
  const encargado = Boolean(contexto.es_super_de_grupo) && enGrupo && !pendiente
  const conduce = Boolean(contexto.driver_id) || Boolean(contexto.puede_informar_salidas)

  if (!enGrupo) ids.push('codigo')
  if (encargado) ids.push('aprobar', 'programar', 'punto')
  ids.push('ver-salida')
  if (enGrupo && !pendiente && (conduce || encargado)) ids.push('marcar-grupo')
  if (conduce) ids.push('informar')
  if (tengoTerritorio) ids.push('marcar', 'devolver')
  else if (puedePedirTerritorio(contexto)) ids.push('pedir')
  if (encargado) ids.push('invitar')
  return ids
}

/** «Lo tuyo»: lo primero que conviene saber, no más de tres cosas. */
export function loTuyo(ids: IdLeccion[]): IdLeccion[] {
  return ids.slice(0, 3)
}

/** Lo que la cuenta ya sabe de la persona, dicho en dos o tres palabras. */
export function etiquetasDe(contexto: ContextoHermano | null | undefined, territorio: string | null): string[] {
  const etiquetas: string[] = []
  if (!contexto) return etiquetas
  if (contexto.driver_id) etiquetas.push('Conductor')
  else if (contexto.rol_en_grupo) etiquetas.push(rotuloRolGrupo(contexto.rol_en_grupo))
  else etiquetas.push('Publicador')
  if (!tieneGrupo(contexto)) etiquetas.push('Sin grupo todavía')
  else if (esMiembroPendiente(contexto)) etiquetas.push('Esperando aprobación')
  else if (contexto.group_number) etiquetas.push(`Grupo ${contexto.group_number}`)
  else if (contexto.group_name) etiquetas.push(contexto.group_name)
  if (territorio) etiquetas.push(`Territorio ${territorio}`)
  return etiquetas
}

export type Tramo = { leccion: IdLeccion; paso: Paso; numero: number; de: number }

/** Una lección entera, paso por paso. */
export function recorridoDe(id: IdLeccion): Tramo[] {
  const pasos = LECCIONES[id].pasos
  return pasos.map((paso, i) => ({ leccion: id, paso, numero: i + 1, de: pasos.length }))
}

/** El repaso rápido: un paso por lección, todas seguidas. */
export function recorridoRapido(ids: IdLeccion[]): Tramo[] {
  return ids.map((id, i) => ({ leccion: id, paso: LECCIONES[id].rapido, numero: i + 1, de: ids.length }))
}

/** La que sigue sin aprender, o null si ya las vio todas. */
export function siguienteSinAprender(ids: IdLeccion[], hechas: readonly IdLeccion[]): IdLeccion | null {
  return ids.find((id) => !hechas.includes(id)) ?? null
}

// ---------------------------------------------------------------- lo guardado

/** Lo que queda en el teléfono, por cuenta: qué repaso eligió y qué ya vio. */
export type Registro = { v: 1; repaso: Repaso; hechas: IdLeccion[] }

export function claveDeBienvenida(userId: string): string {
  return `vh-bienvenida:${userId}`
}

function esRepaso(valor: unknown): valor is Repaso {
  return valor === 'mucho' || valor === 'justo' || valor === 'poco' || valor === 'sin-repaso'
}

/** Lee lo guardado. Algo roto o de otra versión cuenta como «nunca entró». */
export function leerRegistro(crudo: string | null | undefined): Registro | null {
  if (!crudo) return null
  try {
    const dato = JSON.parse(crudo) as Partial<Registro> | null
    if (!dato || dato.v !== 1 || !esRepaso(dato.repaso)) return null
    const hechas = Array.isArray(dato.hechas)
      ? dato.hechas.filter((id): id is IdLeccion => typeof id === 'string' && id in LECCIONES)
      : []
    return { v: 1, repaso: dato.repaso, hechas: [...new Set(hechas)] }
  } catch {
    return null
  }
}

export function conHechas(registro: Registro, ids: readonly IdLeccion[]): Registro {
  return { ...registro, hechas: [...new Set([...registro.hechas, ...ids])] }
}
