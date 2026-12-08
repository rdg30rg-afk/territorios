/**
 * EL PIN, VIVO
 *
 * La coreografía del pin: qué hace cada parte en cada milisegundo. Son cuentas
 * puras (el dibujo las aplica en `PinCompanero.tsx`), así se puede probar que
 * nada salta, que la vuelta cierra y que los gestos terminan donde empezaron.
 *
 * Hay dos capas, y se suman:
 *   - El reposo: una vuelta de 9 segundos que no para nunca. Respira, se
 *     balancea sobre la punta, parpadea y mira para un costado cada tanto.
 *   - Un gesto: algo que pasa una vez (saludar, festejar, asomarse, decir que
 *     no) y deja al pin como estaba.
 *
 * Las medidas están en la grilla del dibujo (1024) y en grados. Son chicas a
 * propósito: lo que se busca es que esté vivo, no que distraiga.
 */
import { fluye, onda, pista, tramo, type Clave } from './movimiento.ts'

export type GestoDelPin = 'saluda' | 'festeja' | 'asoma' | 'niega'

export type PoseViva = {
  /** Unidades hacia arriba: un salto. */
  sube: number
  /** Unidades hacia abajo: se esconde detrás de la tarjeta por la que asoma. */
  hundido: number
  /** Escala del alto (1 = como está dibujado). El ancho compensa para no perder volumen. */
  alto: number
  /** Grados alrededor de la punta. */
  giro: number
  /** Cuánto se corre la cara hacia un costado: un giro de cabeza, sin redibujar. */
  cara: number
  miraX: number
  miraY: number
  /** 0 abierto, 1 cerrado. */
  parpado: number
  /** 0 a 1: los cachetes suben y los ojos se achican, de contento. */
  cachete: number
  /** Curva de la boca: 1 como está dibujada, 0 recta, negativa preocupada. */
  boca: number
  /** 0 a 1: los ojos se inclinan hacia adentro, de preocupado. */
  pena: number
  /** Grados del bolso, que cuelga y llega tarde. */
  bolso: number
  /** 0 guardada detrás de la cabeza, 1 afuera. */
  mano: number
  /** Grados de la mano que saluda. */
  saludo: number
}

export const REPOSO: PoseViva = {
  sube: 0, hundido: 0, alto: 1, giro: 0, cara: 0, miraX: 0, miraY: 0,
  parpado: 0, cachete: 0, boca: 1, pena: 0, bolso: 0, mano: 0, saludo: 0,
}

/** La vuelta del reposo. Todos sus períodos la dividen justo: cierra sin salto. */
export const VUELTA = 9000

/** Cuánto dura cada gesto. Pasado ese tiempo no deja rastro. */
export const DURACION: Record<GestoDelPin, number> = { saluda: 3300, festeja: 2750, asoma: 2900, niega: 3000 }

/** Lo que tarda en esconderse antes de volver a asomar: ahí cambia de anteojos. */
export const AGACHADO = 200

// ------------------------------------------------------------------ piezas

/** Un parpadeo que empieza en `en`: cierra rápido, espera un instante y abre más lento. */
const PARPADEO: readonly Clave[] = [[0, 0], [110, 1], [150, 1], [340, 0, 'llega']]
const parpadeo = (t: number, en: number) => pista(t - en, PARPADEO)

/** Sube y vuelve: 0 → 1 entre a y b, y 1 → 0 entre c y d. Para sostener algo un rato. */
const ventana = (g: number, a: number, b: number, c: number, d: number) =>
  tramo(g, a, b, 'viaja') - tramo(g, c, d, 'viaja')

/** El balanceo sobre la punta: dos ondas de distinto paso, para que no sea un péndulo. */
const balanceo = (t: number, fase = 0) => 1.3 * onda(t, 4500, fase) + 0.5 * onda(t, 2250, 0.3 + fase)

/**
 * Un saltito que empieza en `en`: se agacha, se estira, vuela (una parábola,
 * como todo lo que cae), se aplasta al tocar el piso y se acomoda.
 */
function salto(g: number, en: number, altura: number) {
  const x = g - en
  const alto = fluye(x, [[0, 1], [150, 0.93], [260, 1.07], [600, 1.06], [680, 0.85], [820, 1.035], [980, 1]])
  const k = (x - 260) / 170 - 1
  const sube = x > 260 && x < 600 ? altura * (1 - k * k) : 0
  // El bolso cuelga: se queda atrás al despegar, sigue de largo al caer y se acomoda.
  const bolso = fluye(x, [[0, 0], [200, -3], [430, 4], [640, 6], [770, -3], [910, 1.5], [1100, 0]])
  return { alto, sube, bolso }
}

// ------------------------------------------------------------------ el reposo

function reposo(t: number, entero: boolean): PoseViva {
  const T = ((t % VUELTA) + VUELTA) % VUELTA
  // Dos miradas por vuelta: va en medio segundo, se queda, y vuelve.
  const miraX = pista(T, [[0, 0], [2200, 0], [2700, -9], [4100, -9], [4600, 0], [5550, 0], [6050, 6], [7000, 6], [7500, 0], [VUELTA, 0]])
  const miraY = pista(T, [[0, 0], [2200, 0], [2700, 3], [4100, 3], [4600, 0], [5550, 0], [6050, -4], [7000, -4], [7500, 0], [VUELTA, 0]])
  return {
    ...REPOSO,
    // Asomado no se ve el piso: en vez de respirar a lo alto, sube y baja apenas.
    alto: entero ? 1 + 0.012 * onda(t, 3000) : 1,
    hundido: entero ? 0 : 5 * onda(t, 3000),
    giro: (entero ? 1 : 0.45) * balanceo(t),
    miraX,
    miraY,
    // La cara acompaña la mirada: es lo que hace que parezca que gira.
    cara: miraX * 1.5,
    // Parpadea al mirar para un costado, y una vez por vuelta, dos seguidas.
    parpado: Math.max(parpadeo(T, 2230), parpadeo(T, 5580), parpadeo(T, 8200), parpadeo(T, 8560)),
    // La punta del bolso se mueve después y más que el cuerpo.
    bolso: entero ? 1.7 * balanceo(t, -0.12) : 0,
  }
}

// ------------------------------------------------------------------ los gestos

type Aporte = Partial<PoseViva> & { atento: number }

/** Pega un saltito, saca la mano y saluda dos veces. */
function saluda(g: number): Aporte {
  const s = salto(g, 250, 46)
  const mano = tramo(g, 1100, 1400) - tramo(g, 2700, 3000, 'viaja')
  const agita = tramo(g, 1300, 1500, 'viaja') * (1 - tramo(g, 2560, 2760, 'viaja'))
  const contento = ventana(g, 1000, 1300, 2900, 3250)
  return {
    ...s,
    mano,
    saludo: 18 * onda(g - 1400, 640) * agita,
    // El cuerpo se va para el otro lado de la mano y se mece con ella, al revés.
    giro: -2.5 * ventana(g, 1100, 1500, 2700, 3100) - 0.8 * onda(g - 1400, 640) * agita,
    cachete: contento,
    boca: 1 + 0.22 * contento,
    parpado: Math.max(parpadeo(g, 880), parpadeo(g, 2950)),
    atento: ventana(g, 0, 250, 3000, DURACION.saluda),
  }
}

/** Dos saltos, el segundo más chico, con la mano arriba. */
function festeja(g: number): Aporte {
  const uno = salto(g, 150, 54)
  const dos = salto(g, 1150, 34)
  const mano = tramo(g, 350, 600) - tramo(g, 1960, 2260, 'viaja')
  const contento = ventana(g, 100, 400, 2300, 2700)
  return {
    sube: uno.sube + dos.sube,
    alto: uno.alto * dos.alto,
    bolso: uno.bolso + dos.bolso,
    mano,
    saludo: (-18 + 8 * onda(g, 420)) * mano,
    cachete: contento,
    boca: 1 + 0.2 * contento,
    parpado: Math.max(parpadeo(g, 1020), parpadeo(g, 2060)),
    atento: ventana(g, 0, 150, 2450, DURACION.festeja),
  }
}

/**
 * Se asoma por encima de la tarjeta. La primera vez sube desde atrás; después
 * (cuando cambia la pregunta) se agacha y vuelve a salir. Al llegar mira lo
 * que hay que completar.
 */
function asoma(g: number, primera: boolean): Aporte {
  const hundido = primera
    ? 440 * (1 - tramo(g, 180, 760))
    // Se agacha sin golpe (pasa por las poses sin frenar en seco) y vuelve a salir llegando.
    : g < AGACHADO + 40
      ? fluye(g, [[0, 0], [AGACHADO - 20, 240], [AGACHADO + 40, 240]])
      : 240 * (1 - tramo(g, AGACHADO + 40, 760))
  const lee = ventana(g, 800, 1250, 2300, 2800)
  return {
    hundido,
    miraX: -3 * lee,
    miraY: 9 * lee,
    parpado: parpadeo(g, 790),
    atento: ventana(g, 0, 200, 2500, DURACION.asoma),
  }
}

/** Algo no salió: mueve la cabeza, se le va la sonrisa y mira el aviso con cara de «uy». */
function niega(g: number, entero: boolean): Aporte {
  const apenado = ventana(g, 0, 260, 2500, DURACION.niega)
  const cabeceo = fluye(g, [[0, 0], [150, -1], [340, 0.95], [530, -0.75], [720, 0.5], [900, 0]])
  return {
    cara: 22 * cabeceo,
    // La cabeza acompaña el «no» con una inclinación chica, un instante después.
    giro: 1.6 * fluye(g - 70, [[0, 0], [150, -1], [340, 0.95], [530, -0.75], [720, 0.5], [900, 0]]),
    alto: entero ? 1 - 0.03 * apenado : 1,
    hundido: entero ? 0 : 6 * apenado,
    boca: 1 - 1.3 * apenado,
    pena: apenado,
    miraY: 8 * ventana(g, 300, 700, 2300, 2700),
    parpado: Math.max(parpadeo(g, 930), parpadeo(g, 2450)),
    atento: apenado,
  }
}

// ------------------------------------------------------------------ la pose

export type MomentoDelPin = {
  /** Milisegundos del reloj del reposo. */
  t: number
  /** Parado (true) o asomado detrás de una tarjeta. */
  entero: boolean
  gesto?: GestoDelPin | null
  /** Milisegundos desde que empezó el gesto. */
  g?: number
  /** Para «asoma»: si es la primera vez (sube desde atrás) o un cambio de pregunta. */
  primera?: boolean
  /** 0 a 1: cuánto del reposo se aplica. Entra de a poco al aparecer. */
  despierto?: number
}

export function poseDelPin({ t, entero, gesto = null, g = 0, primera = true, despierto = 1 }: MomentoDelPin): PoseViva {
  const base = reposo(t, entero)
  const enGesto = gesto != null && g >= 0 && g < DURACION[gesto]
  const a: Aporte = !enGesto
    ? { atento: 0 }
    : gesto === 'saluda' ? saluda(g)
    : gesto === 'festeja' ? festeja(g)
    : gesto === 'asoma' ? asoma(g, primera)
    : niega(g, entero)
  // Mientras hace un gesto no se distrae mirando para otro lado.
  const d = despierto
  const mirar = d * (1 - a.atento)
  return {
    sube: a.sube ?? 0,
    hundido: d * base.hundido + (a.hundido ?? 0),
    alto: (1 + d * (base.alto - 1)) * (a.alto ?? 1),
    giro: d * base.giro + (a.giro ?? 0),
    cara: mirar * base.cara + (a.cara ?? 0),
    miraX: mirar * base.miraX + (a.miraX ?? 0),
    miraY: mirar * base.miraY + (a.miraY ?? 0),
    parpado: Math.max(d * base.parpado, a.parpado ?? 0),
    cachete: a.cachete ?? 0,
    boca: a.boca ?? 1,
    pena: a.pena ?? 0,
    bolso: d * base.bolso + (a.bolso ?? 0),
    mano: a.mano ?? 0,
    saludo: a.saludo ?? 0,
  }
}
