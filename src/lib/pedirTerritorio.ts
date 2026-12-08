/**
 * Qué decir cuando no se pudo pedir un territorio (auditoría del marcado,
 * M13). Antes, salvo «ya lo pediste», todo era «Probá de nuevo en un rato»,
 * y quien pedía un territorio que ya tenía otro probaba de nuevo para
 * siempre. La base explica el motivo en castellano («Este territorio ya está
 * asignado a otra persona. Pedile a tu encargado otro territorio.»): se
 * muestra eso. Lo técnico (Postgres, la red) no llega a la pantalla.
 */
import { pareceDePostgres } from './decirElError.ts'

export const TEXTO_YA_PEDIDO = 'Ya pediste este territorio. Está esperando respuesta.'
export const TEXTO_PEDIDO_FALLO = 'No se pudo enviar el pedido. Probá de nuevo en un rato.'

/** Un mensaje que escribió la base para la persona: en castellano, no de Postgres. */
function escritoParaLaPersona(texto: string): boolean {
  return Boolean(texto) && !pareceDePostgres(texto) && /[áéíóúñ¿¡]|territorio|encargad|pedido/i.test(texto)
}

export function textoDelPedidoFallido(error: { code?: string; message?: string } | null | undefined): string {
  const texto = (error?.message ?? '').trim()
  if (escritoParaLaPersona(texto)) return texto
  // El índice único de pedidos («ya hay uno esperando») contesta 23505 crudo.
  if (error?.code === '23505') return TEXTO_YA_PEDIDO
  return TEXTO_PEDIDO_FALLO
}
