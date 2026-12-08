/**
 * Marcas pendientes a la vista (H4).
 *
 * Da confianza para seguir trabajando sin señal ("3 marcas esperando señal")
 * y avisa si algo se trabó. Cuando la cola se vacía, pasa a "Todo enviado"
 * unos segundos y desaparece. Se lee de la cola de `useCoverageOutbox`, que
 * no se toca.
 */
import { useEffect, useState } from 'react'
import type { IconoNombre } from './iconos.ts'

/** Cuánto se queda "Todo enviado" antes de irse. */
export const TODO_ENVIADO_MS = 4000

export type ModoDeEnvio = 'oculto' | 'pendientes' | 'enviado'

/**
 * Con marcas en la cola se muestra la cuenta. Que la cola pase de tener marcas
 * a quedar vacía es lo que dispara "Todo enviado"; una cola que ya estaba
 * vacía no dice nada, porque nadie mandó nada.
 */
export function siguienteModoDeEnvio(actual: ModoDeEnvio, cantidad: number): ModoDeEnvio {
  if (cantidad > 0) return 'pendientes'
  return actual === 'pendientes' ? 'enviado' : actual
}

export function resumirCola(eventos: ReadonlyArray<{ status: string }>) {
  return {
    cantidad: eventos.length,
    conError: eventos.some((e) => e.status === 'error'),
  }
}

/**
 * Lo que falta enviar, contado en lo que el hermano tocó (auditoría del
 * marcado, B5): tocó una manzana y la app le hablaba de «4 marcas» y de «4
 * cuadras». Una manzana con todas sus cuadras en la cola es «1 manzana»; si
 * no, cuadras sueltas. La palabra «marcas» no aparece más.
 */
export type Conteo = { manzanas: number; cuadras: number }

export const CONTEO_VACIO: Conteo = { manzanas: 0, cuadras: 0 }

/**
 * `cuadrasDe` dice cuántas cuadras tiene cada manzana del territorio abierto
 * (0 si no se sabe, por ejemplo una marca de otro territorio: entonces se
 * cuentan sus cuadras). Una cuadra que está dos veces en la cola (se marcó y
 * se deshizo) es una sola.
 */
export function contarCuadras(
  eventos: ReadonlyArray<{ lado_id: string; manzana_id: string }>,
  cuadrasDe: (manzanaId: string) => number,
): Conteo {
  const porManzana = new Map<string, Set<string>>()
  for (const e of eventos) {
    const lados = porManzana.get(e.manzana_id) ?? new Set<string>()
    lados.add(e.lado_id)
    porManzana.set(e.manzana_id, lados)
  }
  let manzanas = 0, cuadras = 0
  for (const [manzanaId, lados] of porManzana) {
    const total = cuadrasDe(manzanaId)
    if (total > 0 && lados.size >= total) manzanas++
    else cuadras += lados.size
  }
  return { manzanas, cuadras }
}

export function totalDelConteo(c: Conteo): number {
  return c.manzanas + c.cuadras
}

/** «1 manzana», «2 cuadras», «1 manzana y 2 cuadras». */
export function decirConteo(c: Conteo): string {
  const partes: string[] = []
  if (c.manzanas > 0) partes.push(c.manzanas === 1 ? '1 manzana' : `${c.manzanas} manzanas`)
  if (c.cuadras > 0) partes.push(c.cuadras === 1 ? '1 cuadra' : `${c.cuadras} cuadras`)
  return partes.join(' y ')
}

/**
 * La frase y el icono de cada estado. Siempre van los dos: el color del aviso
 * acompaña, no informa solo.
 */
export function textoDeEnvio(
  modo: ModoDeEnvio,
  datos: { porEnviar: Conteo; conError: boolean; enLinea: boolean },
): { texto: string; icono: IconoNombre } | null {
  if (modo === 'oculto') return null
  if (modo === 'enviado') return { texto: 'Todo enviado', icono: 'completo' }
  const { porEnviar, conError, enLinea } = datos
  const cuanto = decirConteo(porEnviar) || 'lo último'
  // «Sin señal» y la cuenta en un renglón (ronda «después», D: faltaba la
  // cuenta y el aviso de la marca tapaba el «Sin señal»).
  if (!enLinea) return { texto: `Sin señal · falta enviar ${cuanto}`, icono: 'sin-conexion' }
  if (conError) return { texto: `Falta enviar ${cuanto}`, icono: 'error' }
  return { texto: `Enviando ${cuanto}`, icono: 'guardar' }
}

/** «2 cuadras no se guardaron», «1 manzana no se guardó» (M6). */
export function textoDeRechazadas(rechazadas: Conteo): string {
  return `${decirConteo(rechazadas)} no se ${totalDelConteo(rechazadas) === 1 ? 'guardó' : 'guardaron'}`
}

/**
 * La frase de la tarjeta de «Mi territorio» después de «Listo» (auditoría
 * del marcado, B1). Antes decía «Guardado · 4 cuadras quedan por enviar» una
 * vez y quedaba fija: no pasaba a «Todo enviado» ni decía qué hacer, y quien
 * guardaba el teléfono sin señal creía que había llegado. Ahora se calcula con
 * cada cambio de la cola. Si la base rechazó algo, eso va primero, con
 * `verCuales` para abrir la lista (M6: antes la tarjeta decía «Guardado»).
 */
export function fraseDeLaTarjeta(
  porEnviar: Conteo,
  rechazadas: Conteo = CONTEO_VACIO,
): { texto: string; icono: IconoNombre; verCuales?: boolean } {
  if (totalDelConteo(rechazadas) > 0) {
    return { texto: `${textoDeRechazadas(rechazadas)}. Tocá para ver cuáles.`, icono: 'error', verCuales: true }
  }
  const total = totalDelConteo(porEnviar)
  if (total === 0) return { texto: 'Todo enviado.', icono: 'completo' }
  const solas = total === 1 ? 'se envía sola' : 'se envían solas'
  return {
    texto: `Quedó en tu teléfono. Falta enviar ${decirConteo(porEnviar)}: abrí la app donde haya señal y ${solas}.`,
    icono: 'sin-conexion',
  }
}

/** El modo que se muestra, con el cambio a "enviado" y el retiro a los pocos segundos. */
export function useModoDeEnvio(cantidad: number): ModoDeEnvio {
  const [modo, setModo] = useState<ModoDeEnvio>(() => siguienteModoDeEnvio('oculto', cantidad))

  useEffect(() => {
    setModo((actual) => siguienteModoDeEnvio(actual, cantidad))
  }, [cantidad])

  useEffect(() => {
    if (modo !== 'enviado') return
    const timer = setTimeout(() => setModo('oculto'), TODO_ENVIADO_MS)
    return () => clearTimeout(timer)
  }, [modo])

  return modo
}

