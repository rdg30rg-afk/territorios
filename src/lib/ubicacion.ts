/**
 * «Dónde estoy»: la ubicación del hermano sobre el mapa, sin Leaflet ni React.
 *
 * Quien la usa está parado en la vereda con el teléfono en la mano y quiere
 * saber en qué cuadra está. Tres reglas salen de ahí:
 *
 *  1. El permiso se pide SOLO cuando la persona toca el botón. Nunca al abrir
 *     el mapa: un cartel del sistema que aparece solo se contesta «No» y en el
 *     iPhone ese «No» cuesta mucho deshacer.
 *  2. El GPS corre solo mientras el mapa está a la vista. Al cerrarlo, al
 *     cambiar de pestaña o al pasar a segundo plano se corta (`clearWatch`):
 *     un recorrido dura horas y la batería es una sola.
 *  3. Nada de esto sale del teléfono. Las coordenadas no van a la consola, ni
 *     a los reportes de error, ni a la base.
 *
 * Es lógica pura (sin `import.meta`, sin DOM real) para poder probarla en Node
 * con un `navigator.geolocation` falso.
 */

/** Lo mínimo de `navigator.geolocation` que se usa. */
export type GeoMinima = {
  watchPosition(
    ok: (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void,
    mal?: (e: { code: number }) => void,
    opciones?: { enableHighAccuracy?: boolean; maximumAge?: number; timeout?: number },
  ): number
  clearWatch(id: number): void
}

type DocumentoMinimo = {
  visibilityState: string
  addEventListener(tipo: 'visibilitychange', escuchador: () => void): void
  removeEventListener(tipo: 'visibilitychange', escuchador: () => void): void
}

type PermisosMinimos = {
  query(descriptor: { name: 'geolocation' }): Promise<{ state: string }>
}

export type EntornoUbicacion = {
  geo?: GeoMinima | null
  doc?: DocumentoMinimo | null
  permisos?: PermisosMinimos | null
  programar?: (fn: () => void, ms: number) => unknown
  cancelar?: (id: unknown) => void
}

/** GPS real: más preciso, más batería. Por eso solo con el mapa abierto. */
export const OPCIONES_GPS = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 } as const
/** Si en este tiempo no llegó ninguna lectura, se dice. Nunca queda «Buscando…» para siempre. */
export const ESPERA_MAXIMA_MS = 20_000
/** Con más de esto de error el punto puede estar en otra cuadra: se avisa «señal débil». */
export const PRECISION_DEBIL_M = 50
/**
 * A partir de esta distancia se dice «estás a N m del territorio». La calle
 * del borde queda afuera de las manzanas (unos 10 a 20 m): eso es estar ahí.
 */
export const DISTANCIA_FUERA_M = 40

export type Lectura = { lat: number; lng: number; precision: number }

export type FaseUbicacion =
  | 'apagada'
  | 'buscando'
  | 'ubicada'
  | 'negada'
  | 'sin-senal'
  | 'no-disponible'
  | 'pausada'

export type EstadoUbicacion = { fase: FaseUbicacion; lectura: Lectura | null }

export type Ubicacion = {
  /** Lo llama el toque en «Dónde estoy». Es la única puerta al permiso. */
  pedir(): void
  /** El mapa se cerró o dejó de verse: se corta el GPS y se olvida la lectura. */
  detener(): void
  /** Como `detener`, y ya no se puede volver a pedir. */
  destruir(): void
  estado(): EstadoUbicacion
  suscribir(escuchador: () => void): () => void
  /** Hay un `watchPosition` prendido. */
  vigilando(): boolean
}

const APAGADA: EstadoUbicacion = { fase: 'apagada', lectura: null }

export function crearUbicacion(entorno: EntornoUbicacion): Ubicacion {
  const geo = entorno.geo ?? null
  const doc = entorno.doc ?? null
  const programar = entorno.programar ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const cancelar = entorno.cancelar ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>))

  let actual: EstadoUbicacion = APAGADA
  let idVigilancia: number | null = null
  // Qué seguimiento es el vigente (0: ninguno). Va aparte del id porque el
  // navegador puede responder ANTES de que `watchPosition` devuelva el id:
  // usar `id` adentro del callback daba «Cannot access 'id' before
  // initialization» (ronda «después», B y C, con reportes en producción).
  let turno = 0
  let turnos = 0
  let reloj: unknown = null
  // La persona la prendió y la pantalla se ocultó: al volver se retoma.
  let pausadaPorOcultar = false
  let destruida = false
  const escuchadores = new Set<() => void>()

  const poner = (nuevo: EstadoUbicacion) => {
    if (nuevo.fase === actual.fase && nuevo.lectura === actual.lectura) return
    actual = nuevo
    for (const e of [...escuchadores]) e()
  }

  const cortarReloj = () => {
    if (reloj !== null) cancelar(reloj)
    reloj = null
  }

  const cortarVigilancia = () => {
    cortarReloj()
    if (idVigilancia !== null && geo) geo.clearWatch(idVigilancia)
    idVigilancia = null
    turno = 0
  }

  const vigilar = () => {
    if (!geo || turno !== 0 || destruida) return
    cortarReloj()
    const miTurno = ++turnos
    turno = miTurno
    reloj = programar(() => {
      reloj = null
      if (!actual.lectura && turno === miTurno) poner({ fase: 'sin-senal', lectura: null })
    }, ESPERA_MAXIMA_MS)
    const id = geo.watchPosition(
      (p) => {
        if (turno !== miTurno) return
        cortarReloj()
        const { latitude: lat, longitude: lng, accuracy } = p.coords
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
        poner({
          fase: 'ubicada',
          lectura: { lat, lng, precision: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 0 },
        })
      },
      (e) => {
        if (turno !== miTurno) return
        if (e.code === 1) {
          // Sin permiso no tiene sentido seguir escuchando, y volver a
          // preguntar solo está prohibido: espera otro toque.
          cortarVigilancia()
          poner({ fase: 'negada', lectura: null })
          return
        }
        // Sin señal o tardó: el seguimiento sigue prendido por si aparece.
        // Si ya había una lectura, se deja la última a la vista.
        if (!actual.lectura) {
          cortarReloj()
          poner({ fase: 'sin-senal', lectura: null })
        }
      },
      OPCIONES_GPS,
    )
    // Si la respuesta inmediata ya lo cortó («sin permiso»), se suelta acá.
    if (turno === miTurno) idVigilancia = id
    else geo.clearWatch(id)
  }

  const alCambiarVisibilidad = () => {
    if (destruida || !doc) return
    if (doc.visibilityState !== 'visible') {
      if (turno !== 0) {
        pausadaPorOcultar = true
        cortarVigilancia()
      }
      return
    }
    if (!pausadaPorOcultar) return
    pausadaPorOcultar = false
    // Al volver se retoma solo si el permiso ya está dado: retomar no puede
    // hacer aparecer el cartel del sistema sin que nadie haya tocado nada.
    const permisos = entorno.permisos
    if (!permisos) {
      poner({ fase: 'pausada', lectura: actual.lectura })
      return
    }
    permisos
      .query({ name: 'geolocation' })
      .then((r) => {
        if (destruida || actual.fase === 'apagada') return
        if (r.state === 'granted') vigilar()
        else poner({ fase: 'pausada', lectura: actual.lectura })
      })
      .catch(() => {
        if (!destruida && actual.fase !== 'apagada') poner({ fase: 'pausada', lectura: actual.lectura })
      })
  }
  // Se escucha la pantalla solo desde el toque hasta que se cierra el mapa.
  let escuchandoPantalla = false
  const escucharPantalla = (si: boolean) => {
    if (!doc || si === escuchandoPantalla) return
    escuchandoPantalla = si
    if (si) doc.addEventListener('visibilitychange', alCambiarVisibilidad)
    else doc.removeEventListener('visibilitychange', alCambiarVisibilidad)
  }

  return {
    pedir() {
      if (destruida) return
      if (!geo) {
        poner({ fase: 'no-disponible', lectura: null })
        return
      }
      pausadaPorOcultar = false
      escucharPantalla(true)
      if (turno !== 0) {
        // Ya está escuchando. Solo «Reintentar» después de no encontrar
        // señal vuelve a empezar; si no, el toque es para centrar y lo
        // resuelve quien dibuja.
        if (actual.fase !== 'sin-senal') return
        cortarVigilancia()
      }
      if (actual.fase !== 'ubicada') poner({ fase: 'buscando', lectura: null })
      vigilar()
    },
    detener() {
      pausadaPorOcultar = false
      cortarVigilancia()
      escucharPantalla(false)
      poner(APAGADA)
    },
    destruir() {
      pausadaPorOcultar = false
      cortarVigilancia()
      escucharPantalla(false)
      destruida = true
      actual = APAGADA
      escuchadores.clear()
    },
    estado: () => actual,
    suscribir(escuchador) {
      escuchadores.add(escuchador)
      return () => escuchadores.delete(escuchador)
    },
    vigilando: () => turno !== 0,
  }
}

// ------------------------------------------------------------ distancia

type Punto = readonly [number, number]
/** Un anillo de manzana en `[lat, lng]`, como lo usa Leaflet. */
export type Anillo = ReadonlyArray<Punto>

// Los mismos metros por grado que usa el resto de la vista del hermano.
const METROS_POR_GRADO_LAT = 110540
const METROS_POR_GRADO_LNG_ECUADOR = 111320

function aMetros(p: Punto, origen: Punto): [number, number] {
  const cos = Math.cos((origen[0] * Math.PI) / 180)
  return [(p[1] - origen[1]) * METROS_POR_GRADO_LNG_ECUADOR * cos, (p[0] - origen[0]) * METROS_POR_GRADO_LAT]
}

function adentro(x: number, y: number, anillo: Array<[number, number]>) {
  let dentro = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]
    const [xj, yj] = anillo[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro
  }
  return dentro
}

function distanciaASegmento(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const largo2 = dx * dx + dy * dy
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / largo2))
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy))
}

/**
 * Metros desde el punto hasta la manzana más cercana del territorio: 0 si está
 * adentro de una. `null` si el territorio no tiene dibujo.
 */
export function distanciaAlTerritorio(punto: Punto, anillos: ReadonlyArray<Anillo>): number | null {
  let mejor: number | null = null
  for (const anillo of anillos) {
    if (anillo.length < 3) continue
    const enMetros = anillo.map((p) => aMetros(p, punto))
    if (adentro(0, 0, enMetros)) return 0
    for (let i = 0; i < enMetros.length; i++) {
      const d = distanciaASegmento(0, 0, enMetros[i], enMetros[(i + 1) % enMetros.length])
      if (mejor === null || d < mejor) mejor = d
    }
  }
  return mejor
}

/** El centro del territorio (promedio de los vértices), en `[lat, lng]`. */
export function centroDeAnillos(anillos: ReadonlyArray<Anillo>): Punto | null {
  let lat = 0, lng = 0, n = 0
  for (const anillo of anillos) for (const [la, ln] of anillo) { lat += la; lng += ln; n++ }
  return n ? [lat / n, lng / n] : null
}

/** Rumbo de brújula de `desde` a `hacia` (0 = norte, 90 = este), en grados. */
export function rumbo(desde: Punto, hacia: Punto): number {
  const [este, norte] = aMetros(hacia, desde)
  return ((Math.atan2(este, norte) * 180) / Math.PI + 360) % 360
}

const ROSA = [
  ['↑', 'el norte'], ['↗', 'el noreste'], ['→', 'el este'], ['↘', 'el sureste'],
  ['↓', 'el sur'], ['↙', 'el suroeste'], ['←', 'el oeste'], ['↖', 'el noroeste'],
] as const

/**
 * La flecha que apunta de verdad, con palabras (el signo solo no alcanza).
 * Antes la flecha de «fuera» era siempre «↗» (ronda «después», B y C).
 */
export function flechaDeRumbo(grados: number): { flecha: string; hacia: string } {
  const i = Math.round((((grados % 360) + 360) % 360) / 45) % 8
  return { flecha: ROSA[i][0], hacia: ROSA[i][1] }
}

/** Un rectángulo en píxeles del mapa. */
export type Rect = { izquierda: number; arriba: number; derecha: number; abajo: number }

/**
 * Cuánto mover el mapa (para `panBy`) para que el punto no quede debajo de un
 * control de «Dónde estoy» (ronda «después», A: «Estás acá» tapaba el punto).
 * Lo corre lo menos posible, al costado más cercano de lo que tapa (arriba,
 * abajo, izquierda o derecha) que siga a la vista (`marco`). `null` si no lo
 * tapa o no hay adónde correrlo.
 */
export function corrimientoParaDestapar(
  punto: { x: number; y: number },
  tapa: Rect,
  margen = 20,
  marco?: Rect,
): [number, number] | null {
  const dentro = punto.x > tapa.izquierda - margen && punto.x < tapa.derecha + margen &&
    punto.y > tapa.arriba - margen && punto.y < tapa.abajo + margen
  if (!dentro) return null
  const destinos = [
    { x: punto.x, y: tapa.abajo + margen },
    { x: punto.x, y: tapa.arriba - margen },
    { x: tapa.izquierda - margen, y: punto.y },
    { x: tapa.derecha + margen, y: punto.y },
  ].filter((d) => !marco || puntoALaVista(d, marco))
  let mejor: { x: number; y: number } | null = null
  const lejos = (d: { x: number; y: number }) => Math.abs(d.x - punto.x) + Math.abs(d.y - punto.y)
  for (const d of destinos) if (!mejor || lejos(d) < lejos(mejor)) mejor = d
  return mejor ? [punto.x - mejor.x, punto.y - mejor.y] : null
}

/** ¿El punto se ve? (adentro de lo visible del mapa, con un margen). */
export function puntoALaVista(punto: { x: number; y: number }, visible: Rect, margen = 8): boolean {
  return punto.x >= visible.izquierda + margen && punto.x <= visible.derecha - margen &&
    punto.y >= visible.arriba + margen && punto.y <= visible.abajo - margen
}

/**
 * Los anillos de las manzanas, dados como vienen de la base (GeoJSON, en
 * `[lng, lat]`), pasados a `[lat, lng]`. Acepta Polygon y MultiPolygon y
 * saltea lo que no entiende.
 */
export function anillosDeFormas(formas: ReadonlyArray<{ geometry_geojson?: unknown }>): Anillo[] {
  const anillos: Anillo[] = []
  const tomar = (anillo: unknown) => {
    if (!Array.isArray(anillo)) return
    const puntos = anillo.flatMap((p) =>
      Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [[p[1], p[0]] as const] : [],
    )
    if (puntos.length >= 3) anillos.push(puntos)
  }
  for (const f of formas) {
    const g = f.geometry_geojson as { type?: string; coordinates?: unknown } | null | undefined
    if (!g || !Array.isArray(g.coordinates)) continue
    if (g.type === 'MultiPolygon') for (const poligono of g.coordinates) tomar(Array.isArray(poligono) ? poligono[0] : null)
    else tomar(g.coordinates[0])
  }
  return anillos
}

// ------------------------------------------------------------ palabras

export type Plataforma = 'iphone' | 'android' | 'otra'

/** iPadOS se presenta como Mac: se lo reconoce por la pantalla táctil. */
export function plataformaDe(userAgent: string, puntosTactiles = 0): Plataforma {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iphone'
  if (/Macintosh/i.test(userAgent) && puntosTactiles > 1) return 'iphone'
  if (/Android/i.test(userAgent)) return 'android'
  return 'otra'
}

/** «±8 m». Nunca «±0 m»: ninguna lectura es exacta. */
export function textoPrecision(precision: number) {
  return `±${Math.max(1, Math.round(precision))} m`
}

/** «350 m» (de a 10), «1,2 km». */
export function textoDistancia(metros: number) {
  if (metros < 1000) return `${Math.max(10, Math.round(metros / 10) * 10)} m`
  const km = Math.round(metros / 100) / 10
  return `${km.toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`
}

export type ClaseUbicacion =
  | 'apagada'
  | 'buscando'
  | 'aca'
  | 'debil'
  | 'fuera'
  | 'negada'
  | 'sin-senal'
  | 'no-disponible'
  | 'pausada'

export type VistaUbicacion = {
  clase: ClaseUbicacion
  /** Lo que dice el botón grande. */
  boton: 'Dónde estoy' | 'Reintentar'
  /** Una línea, siempre con palabras: el color nunca va solo. */
  titulo: string
  detalle?: string
  /** El signo del cartel cuando depende del lugar (una flecha que apunta). */
  signo?: string
  /** Ofrecer «Volver al territorio». */
  volver: boolean
}

// Cortos a propósito: con «Muy grande» en 375×812 el cartel largo se cortaba
// 135 px dentro del mapa de la pestaña (ronda «después», A).
const PERMISO: Record<Plataforma, string> = {
  iphone:
    'Ajustes > Privacidad y seguridad > Localización: prendela y, en Safari, «Al usar la app». Después, Reintentar.',
  android:
    'Ajustes > Ubicación: prendela. En Chrome, ⋮ > Configuración > Ubicación: permitila. Después, Reintentar.',
  otra: 'Permití la ubicación en los ajustes del navegador. Después, Reintentar.',
}

/** Clasifica una lectura: acá, señal débil o fuera del territorio. */
export function claseDeLectura(lectura: Lectura, distancia: number | null): 'aca' | 'debil' | 'fuera' {
  // Fuera solo si ni el error de la lectura alcanza para estar en el borde.
  if (distancia !== null && distancia > Math.max(DISTANCIA_FUERA_M, lectura.precision)) return 'fuera'
  return lectura.precision > PRECISION_DEBIL_M ? 'debil' : 'aca'
}

export function describirUbicacion(
  estado: EstadoUbicacion,
  contexto: {
    distancia: number | null
    plataforma: Plataforma
    /** Hacia dónde queda el territorio desde vos (grados), para «fuera». */
    rumboAlTerritorio?: number | null
    /** Si tu punto quedó fuera de lo que se ve: hacia dónde está (grados). */
    rumboAlPunto?: number | null
  },
): VistaUbicacion {
  const vista = describirSinPunto(estado, contexto)
  // El punto se fue de la pantalla (o quedó bajo la barra): se dice y se
  // señala hacia dónde, en lugar de dejarlo perdido sin aviso (C y B).
  if (estado.fase === 'ubicada' && contexto.rumboAlPunto != null) {
    const { flecha, hacia } = flechaDeRumbo(contexto.rumboAlPunto)
    const aviso = `Tu punto quedó fuera de la vista, hacia ${hacia} ${flecha}. Tocá «Dónde estoy» para verlo.`
    return { ...vista, signo: flecha, detalle: vista.detalle ? `${vista.detalle} ${aviso}` : aviso }
  }
  return vista
}

function describirSinPunto(
  estado: EstadoUbicacion,
  contexto: { distancia: number | null; plataforma: Plataforma; rumboAlTerritorio?: number | null },
): VistaUbicacion {
  const base = { boton: 'Dónde estoy' as const, volver: false }
  switch (estado.fase) {
    case 'apagada':
      return { ...base, clase: 'apagada', titulo: '' }
    case 'buscando':
      return { ...base, clase: 'buscando', titulo: 'Buscando tu ubicación…' }
    case 'negada':
      return {
        clase: 'negada',
        boton: 'Reintentar',
        volver: false,
        titulo: 'No tenemos permiso: activalo en Ajustes',
        detalle: PERMISO[contexto.plataforma],
      }
    case 'sin-senal':
      return {
        clase: 'sin-senal',
        boton: 'Reintentar',
        volver: false,
        titulo: 'No encontramos señal de GPS',
        detalle: 'Probá en la vereda, lejos de techos, y tocá Reintentar. El mapa sigue andando igual.',
      }
    case 'no-disponible':
      return {
        ...base,
        clase: 'no-disponible',
        titulo: 'Este teléfono no deja ver la ubicación acá',
        detalle: 'El mapa y el marcado andan igual.',
      }
    case 'pausada':
      return {
        ...base,
        clase: 'pausada',
        titulo: 'Ubicación en pausa',
        detalle: 'Tocá «Dónde estoy» para volver a verte.',
      }
    case 'ubicada': {
      const lectura = estado.lectura!
      const clase = claseDeLectura(lectura, contexto.distancia)
      const precision = textoPrecision(lectura.precision)
      if (clase === 'fuera') {
        const debil = lectura.precision > PRECISION_DEBIL_M ? `Señal de GPS débil (${precision}).` : ''
        // La flecha apunta de verdad hacia el territorio (antes era «↗» fija).
        const hacia = contexto.rumboAlTerritorio != null ? flechaDeRumbo(contexto.rumboAlTerritorio) : null
        // La flecha va una sola vez, en el signo del cartel.
        const camino = hacia ? `Queda hacia ${hacia.hacia}.` : ''
        return {
          ...base,
          clase,
          volver: true,
          titulo: `Estás a ${textoDistancia(contexto.distancia!)} del territorio`,
          signo: hacia?.flecha,
          detalle: [camino, debil].filter(Boolean).join(' ') || undefined,
        }
      }
      if (clase === 'debil') {
        return {
          ...base,
          clase,
          titulo: `Señal de GPS débil (${precision})`,
          detalle: 'El punto puede estar corrido una cuadra. Esperá un momento.',
        }
      }
      return { ...base, clase, titulo: `Estás acá (${precision})` }
    }
  }
}

/**
 * Qué hacer con el mapa en la primera lectura después del toque.
 *  - `centrar`: el mapa se mueve hasta vos (lo pedido con el dedo).
 *  - `incluir`: estás lejos, o el mapa no se puede mover a mano (el del
 *    conductor): se encuadran juntos el territorio y vos, así nunca se pierde
 *    el territorio.
 */
export function encuadreAlUbicar(clase: 'aca' | 'debil' | 'fuera', mapaFijo: boolean): 'centrar' | 'incluir' {
  if (clase === 'fuera' || mapaFijo) return 'incluir'
  return 'centrar'
}
