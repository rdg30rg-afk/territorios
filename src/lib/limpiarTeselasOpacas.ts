/**
 * Saca del caché de teselas las copias «opacas».
 *
 * Hasta el 7/12/2026 los mapas del panel (Leaflet) pedían las teselas como
 * <img> sin CORS y el service worker las guardaba opacas. La vista del hermano
 * (MapLibre) y la precarga piden la misma dirección con CORS: una copia opaca
 * no les sirve y el pedido falla, así que «Mi territorio» decía «No se pudo
 * guardar todo el mapa para usar sin señal». Ahora Leaflet pide con CORS
 * (`crossOrigin` en fondoMapa.ts) y no se guardan más opacas; esto limpia las
 * que quedaron. Solo borra las opacas: lo que el hermano guardó para usar sin
 * señal no se toca. Corre una sola vez por navegador.
 */
export const NOMBRE_CACHE = 'teselas-mapa'
export const MARCA_LIMPIEZA = 'territorios:teselas-opacas-limpias'

type CacheMinimo = {
  keys: () => Promise<readonly Request[]>
  match: (pedido: Request) => Promise<Response | undefined>
  delete: (pedido: Request) => Promise<boolean>
}

export type DepsLimpieza = {
  yaLimpio: () => boolean
  marcarLimpio: () => void
  abrirCache: () => Promise<CacheMinimo | null>
}

/** Devuelve cuántas copias opacas borró (-1 si no hizo falta o no pudo). */
export async function limpiarTeselasOpacas(deps: DepsLimpieza): Promise<number> {
  try {
    if (deps.yaLimpio()) return -1
    const cache = await deps.abrirCache()
    if (!cache) {
      deps.marcarLimpio()
      return 0
    }
    let borradas = 0
    for (const pedido of await cache.keys()) {
      const copia = await cache.match(pedido)
      if (copia?.type === 'opaque' && (await cache.delete(pedido))) borradas += 1
    }
    deps.marcarLimpio()
    return borradas
  } catch {
    // Es una limpieza: nunca debe impedir que arranque la app.
    return -1
  }
}

export function limpiarTeselasOpacasDelNavegador() {
  if (typeof caches === 'undefined' || typeof localStorage === 'undefined') return Promise.resolve(-1)
  return limpiarTeselasOpacas({
    yaLimpio: () => localStorage.getItem(MARCA_LIMPIEZA) === '1',
    marcarLimpio: () => localStorage.setItem(MARCA_LIMPIEZA, '1'),
    abrirCache: async () => ((await caches.has(NOMBRE_CACHE)) ? caches.open(NOMBRE_CACHE) : null),
  })
}
