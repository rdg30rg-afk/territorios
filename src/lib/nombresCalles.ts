/**
 * Nombres de calles legibles encima de las manzanas.
 *
 * El fondo (`fondoMapa.ts`, MapTiler `dataviz-light` raster) trae los nombres
 * pintados adentro de la imagen: grises, de unos 7 a 10 px, y por debajo de
 * los rellenos de las manzanas. Las pruebas de la ronda de diciembre midieron
 * 1,4:1 a 4:1 de contraste y casi ningún nombre entero (docs/mapas-hermano-
 * 2026-12/05-ronda-antes-*.md).
 *
 * Esta capa dibuja SOLO los nombres de calle, como texto de verdad, en un
 * panel propio de Leaflet que queda encima de los rellenos y de los trazos y
 * debajo de las letras de manzana y del punto azul. No toma toques.
 *
 * De dónde salen: las teselas vectoriales de MapTiler (las mismas calles de
 * OpenStreetMap que pinta el fondo) con la MISMA clave que ya usa el fondo.
 * MapTiler no publica un estilo raster de «solo etiquetas» (no hay uno en su
 * catálogo) y Carto `light_only_labels` hoy pide su propia clave y marca de
 * agua sin ella. Con teselas vectoriales el texto se dibuja en el teléfono:
 * letra de 16 px o más, oscura, con halo blanco, nítida con zoom fraccionario
 * y que crece con «Letra grande».
 *
 * Todo lo de este archivo es lógica pura (sin `import.meta`, sin DOM) para
 * poder probarlo en Node. El pegado a Leaflet vive en `capaNombresCalles.ts`.
 */

import { planificarTeselas, urlDeTesela, type Recuadro } from './teselasPrecarga.ts'

/** Las teselas vectoriales de MapTiler llegan hasta el 14; de ahí en más se agrandan solas. */
export const ZOOM_MAXIMO_VECTORIAL = 14
/** Debajo de esto (zoom de Leaflet) no se dibujan nombres: es la ciudad entera. */
export const ZOOM_MINIMO_NOMBRES = 14
/** Una letra gruesa que MapTiler sirve en su API de fuentes. */
export const LETRA_NOMBRES = 'Noto Sans Bold'
/** El rango de glifos con todo el castellano (á, é, ñ, ü, ¿, ¡). */
export const RANGO_GLIFOS = '0-255'
/**
 * El panel de Leaflet: arriba de los rellenos (overlayPane, 400) y del panel
 * propio de las cuadras (450), abajo de las letras de manzana (600).
 */
export const PANEL_NOMBRES = 'nombresCalles'
export const PANEL_NOMBRES_Z = 520

/** Letra casi negra sobre halo blanco: se lee sobre cualquier relleno y al sol. */
export const COLOR_LETRA = '#1b1f24'
export const COLOR_HALO = '#ffffff'

export type PlantillasNombres = { teselas: string; glifos: string }

export function plantillasNombresDeCalles(clave: string): PlantillasNombres {
  const k = encodeURIComponent(clave)
  return {
    teselas: `https://api.maptiler.com/tiles/v3/{z}/{x}/{y}.pbf?key=${k}`,
    glifos: `https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=${k}`,
  }
}

/** Leaflet usa teselas de 256 px; MapLibre, de 512. El mismo lugar es un zoom menos. */
export const zoomMapLibre = (zoomLeaflet: number) => zoomLeaflet - 1

/** 16 px por el escalón de letra que eligió el hermano (Normal, Grande, Muy grande). */
export function tamanioNombres(escalon: number) {
  const e = Number.isFinite(escalon) && escalon > 0 ? escalon : 1
  return Math.round(16 * Math.max(1, e) * 10) / 10
}

/**
 * El estilo de MapLibre con una sola capa: los nombres de calle a lo largo de
 * la calle. Sin fondo, sin calles, sin nada más: lo de abajo ya está dibujado.
 */
export function estiloNombresDeCalles(p: PlantillasNombres, opciones: { tamanio?: number } = {}) {
  const tamanio = opciones.tamanio ?? 16
  return {
    version: 8 as const,
    glyphs: p.glifos,
    sources: {
      calles: {
        type: 'vector' as const,
        tiles: [p.teselas],
        minzoom: 0,
        maxzoom: ZOOM_MAXIMO_VECTORIAL,
      },
    },
    layers: [
      {
        id: 'nombres-de-calles',
        type: 'symbol' as const,
        source: 'calles',
        'source-layer': 'transportation_name',
        minzoom: zoomMapLibre(ZOOM_MINIMO_NOMBRES),
        // Calles y avenidas con nombre. Las vías del tren y los ferris no son
        // una calle donde parar a tocar timbre.
        filter: [
          'all',
          ['has', 'name'],
          ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'aerialway']]]],
        ],
        layout: {
          'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']],
          'text-font': [LETRA_NOMBRES],
          'text-size': tamanio,
          'symbol-placement': 'line' as const,
          'symbol-spacing': 320,
          'text-max-angle': 35,
          'text-padding': 4,
          'text-letter-spacing': 0.02,
          'text-keep-upright': true,
        },
        paint: {
          'text-color': COLOR_LETRA,
          'text-halo-color': COLOR_HALO,
          // El halo máximo que dibuja MapLibre es un cuarto de la letra.
          'text-halo-width': Math.min(3, tamanio / 4),
          'text-halo-blur': 0,
        },
      },
    ],
  }
}

/** Cuántas teselas vectoriales se guardan para usar sin señal. Una del 14 cubre unos 2 km. */
export const TOPE_TESELAS_NOMBRES = 16

/**
 * Lo que hay que bajar para ver los nombres sin señal: las teselas
 * vectoriales del territorio (zooms 13 y 14) y el único archivo de letras.
 * Mismas URLs que pide MapLibre, así el service worker las encuentra.
 */
export function urlsNombresSinSenal(p: PlantillasNombres, recuadro: Recuadro): string[] {
  const teselas = planificarTeselas(recuadro, {
    zoomMin: zoomMapLibre(ZOOM_MINIMO_NOMBRES),
    zoomMax: ZOOM_MAXIMO_VECTORIAL,
    tope: TOPE_TESELAS_NOMBRES,
  }).teselas
  const glifos = p.glifos
    .replace('{fontstack}', encodeURIComponent(LETRA_NOMBRES))
    .replace('{range}', RANGO_GLIFOS)
  return [glifos, ...teselas.map((t) => urlDeTesela(p.teselas, t))]
}

/**
 * Reparte el tope de la precarga: primero los nombres (son pocos y sin ellos
 * el mapa sin señal no dice en qué calle estás) y lo que queda, fondo.
 */
export function repartirTope(tope: number, nombres: readonly string[]) {
  const n = Math.min(nombres.length, Math.max(0, tope))
  return { nombres: nombres.slice(0, n), topeFondo: Math.max(0, tope - n) }
}

// ------------------------------------------------------------ contraste

const canal = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function rgbDe(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const largo = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [0, 2, 4].map((i) => parseInt(largo.slice(i, i + 2), 16)) as [number, number, number]
}

export function luminancia(rgb: readonly [number, number, number]) {
  return 0.2126 * canal(rgb[0]) + 0.7152 * canal(rgb[1]) + 0.0722 * canal(rgb[2])
}

/** Razón de contraste WCAG entre dos colores. */
export function contraste(a: string | readonly [number, number, number], b: string | readonly [number, number, number]) {
  const la = luminancia(typeof a === 'string' ? rgbDe(a) : a)
  const lb = luminancia(typeof b === 'string' ? rgbDe(b) : b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Un relleno con opacidad, en modo `multiply`, sobre el color de abajo: lo que ve el ojo. */
export function rellenoMultiplicado(fondo: string, relleno: string, opacidad: number): [number, number, number] {
  const f = rgbDe(fondo)
  const r = rgbDe(relleno)
  return f.map((c, i) => Math.round(c * (1 - opacidad) + ((c * r[i]) / 255) * opacidad)) as [number, number, number]
}
