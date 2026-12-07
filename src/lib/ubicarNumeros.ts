/**
 * En qué manzana va el número de cada territorio para que no se pisen.
 *
 * Con toda la ciudad a la vista, los círculos con el número de 80 territorios
 * caen unos sobre otros: cada uno se dibuja sobre la manzana más grande de su
 * territorio y los territorios vecinos tienen sus manzanas grandes pegadas.
 * Cuando dos se pisan, uno de los dos se pasa a otra manzana de su mismo
 * territorio: la siguiente en tamaño que quede libre o, si ninguna queda
 * libre del todo, la que menos pise. Si nada se pisa, nadie se mueve.
 *
 * Todo en píxeles de pantalla. Cada número trae sus lugares posibles en orden
 * de preferencia; devuelve cuál le tocó a cada uno.
 */
export type Punto = { x: number; y: number }
export type NumeroAUbicar = {
  id: string
  /** Radio del círculo, en píxeles. */
  radio: number
  /** Centros posibles, del preferido al último. */
  candidatos: readonly Punto[]
  /** No se mueve de su primer lugar (el territorio elegido). */
  fijo?: boolean
}

const VUELTAS = 12
/** Un cambio de lugar vale la pena si saca al menos esto de encimado, en píxeles. */
const MEJORA_MINIMA = 0.5

/** Aire mínimo entre dos círculos, en píxeles. */
export const AIRE_ENTRE_NUMEROS = 1

/** Cuánto se meten dos círculos uno en el otro, en píxeles (0 si no se tocan). */
function encimado(a: Punto, radioA: number, b: Punto, radioB: number, aire: number) {
  const falta = radioA + radioB + aire - Math.hypot(a.x - b.x, a.y - b.y)
  return falta > 0 ? falta : 0
}

export function ubicarNumeros(numeros: readonly NumeroAUbicar[], aire = AIRE_ENTRE_NUMEROS): Map<string, number> {
  const eleccion = new Map<string, number>(numeros.map((numero) => [numero.id, 0]))
  const conLugar = numeros.filter((numero) => numero.candidatos.length > 0)
  const lugarDe = (numero: NumeroAUbicar) => numero.candidatos[eleccion.get(numero.id) ?? 0]
  /** Cuánto pisa a sus vecinos un número puesto en ese lugar: la suma de lo encimado. */
  const costo = (numero: NumeroAUbicar, lugar: Punto) => {
    let total = 0
    for (const otro of conLugar) {
      if (otro !== numero) total += encimado(lugar, numero.radio, lugarDe(otro), otro.radio, aire)
    }
    return total
  }

  for (let vuelta = 0; vuelta < VUELTAS; vuelta += 1) {
    // Primero los que más pisan: son los que más conviene correr.
    const enConflicto = conLugar
      .filter((numero) => !numero.fijo && numero.candidatos.length > 1)
      .map((numero) => ({ numero, costo: costo(numero, lugarDe(numero)) }))
      .filter((item) => item.costo > 0)
      .sort((a, b) => b.costo - a.costo)
    if (enConflicto.length === 0) break

    let seMovio = false
    for (const { numero } of enConflicto) {
      const actual = eleccion.get(numero.id) ?? 0
      let mejor = actual
      let mejorCosto = costo(numero, numero.candidatos[actual])
      if (mejorCosto === 0) continue
      const tope = mejorCosto - MEJORA_MINIMA
      // En orden de preferencia: entre dos lugares igual de libres gana la manzana más grande.
      for (let i = 0; i < numero.candidatos.length && mejorCosto > 0; i += 1) {
        if (i === actual) continue
        const c = costo(numero, numero.candidatos[i])
        // Solo se mueve si pisa menos: así cada cambio baja el total y termina.
        if (c < mejorCosto && c <= tope) {
          mejor = i
          mejorCosto = c
        }
      }
      if (mejor !== actual) {
        eleccion.set(numero.id, mejor)
        seMovio = true
      }
    }
    if (!seMovio) break
  }
  return eleccion
}

/** Cuánto se puede correr un número de su lugar para dejar de rozar a otro, en píxeles. */
export const EMPUJE_MAXIMO = 3
const VUELTAS_DE_EMPUJE = 8

/**
 * Después de elegir manzana pueden quedar roces de uno o dos píxeles. Esto
 * separa cada par que se roza empujando a los dos en sentidos opuestos, sin
 * alejar a ninguno más de `maximo` píxeles de su lugar. Devuelve cuánto correr
 * cada número (solo los que se mueven).
 */
export function separarRoces(
  numeros: readonly NumeroAUbicar[],
  eleccion: ReadonlyMap<string, number>,
  aire = AIRE_ENTRE_NUMEROS,
  maximo = EMPUJE_MAXIMO,
): Map<string, Punto> {
  const conLugar = numeros.filter((numero) => numero.candidatos.length > 0)
  const base = conLugar.map((numero) => numero.candidatos[eleccion.get(numero.id) ?? 0])
  const corrido = conLugar.map(() => ({ x: 0, y: 0 }))
  const acotar = (p: Punto) => {
    const largo = Math.hypot(p.x, p.y)
    if (largo > maximo) {
      p.x = (p.x / largo) * maximo
      p.y = (p.y / largo) * maximo
    }
  }
  for (let vuelta = 0; vuelta < VUELTAS_DE_EMPUJE; vuelta += 1) {
    let huboRoce = false
    for (let i = 0; i < conLugar.length; i += 1) {
      for (let j = i + 1; j < conLugar.length; j += 1) {
        const ax = base[i].x + corrido[i].x
        const ay = base[i].y + corrido[i].y
        const bx = base[j].x + corrido[j].x
        const by = base[j].y + corrido[j].y
        const distancia = Math.hypot(ax - bx, ay - by)
        const falta = conLugar[i].radio + conLugar[j].radio + aire - distancia
        // Solo roces: un par muy encimado no se arregla con un empujón.
        if (falta <= 0 || falta > 2 * maximo) continue
        const fijoI = Boolean(conLugar[i].fijo)
        const fijoJ = Boolean(conLugar[j].fijo)
        if (fijoI && fijoJ) continue
        huboRoce = true
        const ux = distancia > 1e-6 ? (ax - bx) / distancia : 1
        const uy = distancia > 1e-6 ? (ay - by) / distancia : 0
        const parteI = fijoI ? 0 : fijoJ ? 1 : 0.5
        corrido[i].x += ux * falta * parteI
        corrido[i].y += uy * falta * parteI
        corrido[j].x -= ux * falta * (1 - parteI)
        corrido[j].y -= uy * falta * (1 - parteI)
        acotar(corrido[i])
        acotar(corrido[j])
      }
    }
    if (!huboRoce) break
  }
  const resultado = new Map<string, Punto>()
  conLugar.forEach((numero, i) => {
    if (Math.abs(corrido[i].x) > 0.05 || Math.abs(corrido[i].y) > 0.05) resultado.set(numero.id, corrido[i])
  })
  return resultado
}

/** Cuántos píxeles de encimado quedan en total con esa elección. */
export function encimadoTotal(
  numeros: readonly NumeroAUbicar[],
  eleccion: ReadonlyMap<string, number>,
  aire = AIRE_ENTRE_NUMEROS,
): number {
  const conLugar = numeros.filter((numero) => numero.candidatos.length > 0)
  let total = 0
  for (let i = 0; i < conLugar.length; i += 1) {
    for (let j = i + 1; j < conLugar.length; j += 1) {
      const a = conLugar[i]
      const b = conLugar[j]
      total += encimado(a.candidatos[eleccion.get(a.id) ?? 0], a.radio, b.candidatos[eleccion.get(b.id) ?? 0], b.radio, aire)
    }
  }
  return total
}

/** Cuántos pares de números quedan pisándose con esa elección. */
export function paresDeNumerosQueSePisan(
  numeros: readonly NumeroAUbicar[],
  eleccion: ReadonlyMap<string, number>,
  aire = AIRE_ENTRE_NUMEROS,
): number {
  const conLugar = numeros.filter((numero) => numero.candidatos.length > 0)
  let pares = 0
  for (let i = 0; i < conLugar.length; i += 1) {
    for (let j = i + 1; j < conLugar.length; j += 1) {
      const a = conLugar[i]
      const b = conLugar[j]
      if (encimado(a.candidatos[eleccion.get(a.id) ?? 0], a.radio, b.candidatos[eleccion.get(b.id) ?? 0], b.radio, aire) > 0) pares += 1
    }
  }
  return pares
}
