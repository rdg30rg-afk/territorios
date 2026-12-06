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
 * gris oscuro con halo blanco, nítido con zoom fraccionario, una sola vez por
 * calle y que crece con «Letra grande».
 *
 * Todo lo de este archivo es lógica pura (sin `import.meta`, sin DOM) para
 * poder probarlo en Node. El pegado a Leaflet vive en `capaNombresCalles.ts`.
 */

import { planificarTeselas, urlDeTesela, type Recuadro } from './teselasPrecarga.ts'

/** Las teselas vectoriales de MapTiler llegan hasta el 14; de ahí en más se agrandan solas. */
export const ZOOM_MAXIMO_VECTORIAL = 14
/** Debajo de esto (zoom de Leaflet) no se dibujan nombres: es la ciudad entera. */
export const ZOOM_MINIMO_NOMBRES = 14
/**
 * La letra común que MapTiler sirve en su API de fuentes. Los nombres van en
 * segundo plano: el mapa manda, y lo que más pesa son las manzanas y su letra.
 */
export const LETRA_NOMBRES = 'Noto Sans Regular'
/** El rango de glifos con todo el castellano (á, é, ñ, ü, ¿, ¡). */
export const RANGO_GLIFOS = '0-255'
/**
 * El panel de Leaflet: arriba de los rellenos (overlayPane, 400) y del panel
 * propio de las cuadras (450), abajo de las letras de manzana (600).
 */
export const PANEL_NOMBRES = 'nombresCalles'
export const PANEL_NOMBRES_Z = 520

/**
 * Gris oscuro sobre halo blanco: 9,4:1 contra el halo y 5,5:1 o más sobre
 * cualquier relleno, pero sin competir con la letra negra de las manzanas.
 */
export const COLOR_LETRA = '#41474f'
export const COLOR_HALO = '#ffffff'
export const HALO_PX = 2

/** De dónde salen las calles y dónde se escriben sus nombres (ver `ubicarNombres.ts`). */
export const FUENTE_CALLES = 'calles'
export const CAPA_DE_CALLES = 'transportation_name'
export const FUENTE_NOMBRES = 'nombres'

/**
 * Calles y avenidas con nombre. Las vías del tren y los ferris no son una
 * calle donde parar a tocar timbre.
 */
export const FILTRO_CALLES = [
  'all',
  ['has', 'name'],
  ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'aerialway']]]],
]

export function nombreDeCalle(propiedades: Record<string, unknown> | null | undefined): string {
  const nombre = propiedades?.['name:es'] ?? propiedades?.name
  return typeof nombre === 'string' ? nombre.trim() : ''
}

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

/**
 * El cuerpo según el zoom de Leaflet: 13 px con el territorio entero a la
 * vista, 15 px en el 17 y 16 px del 18 en adelante. De lejos hay muchas calles
 * y poco lugar; de cerca, el nombre es lo que se busca.
 */
export const CUERPO_POR_ZOOM: readonly (readonly [number, number])[] = [
  [16, 13],
  [17, 15],
  [18, 16],
]

const escalonValido = (escalon: number) => (Number.isFinite(escalon) && escalon > 0 ? Math.max(1, escalon) : 1)

/** El cuerpo por el escalón de letra que eligió el hermano (Normal, Grande, Muy grande). */
export function tamanioNombres(escalon: number, zoomLeaflet = 18) {
  const tabla = CUERPO_POR_ZOOM
  let cuerpo = tabla[tabla.length - 1][1]
  if (zoomLeaflet <= tabla[0][0]) cuerpo = tabla[0][1]
  else {
    for (let i = 1; i < tabla.length; i++) {
      const [z0, c0] = tabla[i - 1]
      const [z1, c1] = tabla[i]
      if (zoomLeaflet <= z1) {
        cuerpo = c0 + ((c1 - c0) * (zoomLeaflet - z0)) / (z1 - z0)
        break
      }
    }
  }
  return Math.round(cuerpo * escalonValido(escalon) * 10) / 10
}

/**
 * El estilo de MapLibre. Dos capas y nada más (lo de abajo ya está dibujado):
 *
 *  - las calles con nombre, invisibles: solo para tener su recorrido;
 *  - los nombres, uno por calle, en el punto y con el giro que decide
 *    `ubicarNombres.ts`. Por eso no se dejan a la colisión de MapLibre.
 */
export function estiloNombresDeCalles(p: PlantillasNombres, opciones: { escalon?: number } = {}) {
  const escalon = escalonValido(opciones.escalon ?? 1)
  return {
    version: 8 as const,
    glyphs: p.glifos,
    sources: {
      [FUENTE_CALLES]: {
        type: 'vector' as const,
        tiles: [p.teselas],
        minzoom: 0,
        maxzoom: ZOOM_MAXIMO_VECTORIAL,
      },
      [FUENTE_NOMBRES]: {
        type: 'geojson' as const,
        data: { type: 'FeatureCollection' as const, features: [] },
      },
    },
    layers: [
      {
        id: 'calles-con-nombre',
        type: 'line' as const,
        source: FUENTE_CALLES,
        'source-layer': CAPA_DE_CALLES,
        minzoom: zoomMapLibre(ZOOM_MINIMO_NOMBRES),
        filter: FILTRO_CALLES,
        paint: { 'line-opacity': 0 },
      },
      {
        id: 'nombres-de-calles',
        type: 'symbol' as const,
        source: FUENTE_NOMBRES,
        minzoom: zoomMapLibre(ZOOM_MINIMO_NOMBRES),
        layout: {
          'text-field': ['get', 'nombre'],
          'text-font': [LETRA_NOMBRES],
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            ...CUERPO_POR_ZOOM.flatMap(([zoom]) => [zoomMapLibre(zoom), tamanioNombres(escalon, zoom)]),
          ],
          'text-rotate': ['get', 'angulo'],
          'text-rotation-alignment': 'map' as const,
          // Un nombre es un renglón: nunca se parte en dos.
          'text-max-width': 100,
          'text-letter-spacing': 0.02,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': COLOR_LETRA,
          'text-halo-color': COLOR_HALO,
          // El halo máximo que dibuja MapLibre es un cuarto de la letra.
          'text-halo-width': HALO_PX,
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
