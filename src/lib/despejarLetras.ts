/**
 * Dos letras de manzana no se pisan.
 *
 * La letra nunca baja de 32 px con letra de 16 (regla dura de la vista del
 * hermano). Mirando de lejos, si dos se pisan, se hace lo que se puede sin
 * romper esa regla, en este orden:
 *
 *  1. La letra se corre ADENTRO de su manzana: en manzanas angostas, una más
 *     arriba y la otra más abajo. De paso, la letra de una manzana en «L» deja
 *     de caer afuera (el promedio de sus esquinas quedaba en la calle).
 *  2. Con «Letra grande» o «Muy grande» la letra mide 40 o 48 px: vuelve a su
 *     piso de 32 px (`.letrasJuntas`). Al acercar, crece otra vez.
 *  3. Si aun así se pisan, la que choca suelta el signo («✕», «↻») que lleva
 *     al lado: la píldora «B ✕» mide casi el doble que el círculo «B». El
 *     estado no se pierde: sigue en el color de la letra, en el trazo de sus
 *     cuadras (puntos o rayas) y en la leyenda.
 *
 * Lógica pura (sin DOM) para probarla en Node; el pegado a Leaflet está abajo.
 */
import type L from 'leaflet'

export type CajaDeLetra = {
  /** Centro de la letra, en píxeles de pantalla. */
  x: number
  y: number
  /** Ancho y alto con el signo puesto. */
  ancho: number
  alto: number
  /** Cuánto se achica si suelta el signo (0 si no lleva). */
  signo: number
}

/** Aire mínimo entre dos letras. */
export const AIRE_ENTRE_LETRAS_PX = 2

const anchoDe = (c: CajaDeLetra, sinSigno: boolean) => (sinSigno ? Math.max(c.alto, c.ancho - c.signo) : c.ancho)

function sePisan(a: CajaDeLetra, b: CajaDeLetra, anchoA: number, anchoB: number, aire: number) {
  return Math.abs(a.x - b.x) < (anchoA + anchoB) / 2 + aire && Math.abs(a.y - b.y) < (a.alto + b.alto) / 2 + aire
}

/** Los pares de letras que se pisan, dado quién soltó el signo. */
export function letrasEncimadas(cajas: readonly CajaDeLetra[], sinSigno: ReadonlySet<number> = new Set(), aire = 0) {
  const pares: [number, number][] = []
  for (let i = 0; i < cajas.length; i++) {
    for (let j = i + 1; j < cajas.length; j++) {
      if (sePisan(cajas[i], cajas[j], anchoDe(cajas[i], sinSigno.has(i)), anchoDe(cajas[j], sinSigno.has(j)), aire)) pares.push([i, j])
    }
  }
  return pares
}

/** Qué letras tienen que soltar el signo para que ninguna pise a otra. */
export function letrasSinSigno(cajas: readonly CajaDeLetra[], aire = AIRE_ENTRE_LETRAS_PX): Set<number> {
  const sueltan = new Set<number>()
  let cambio = true
  while (cambio) {
    cambio = false
    for (const par of letrasEncimadas(cajas, sueltan, aire)) {
      for (const i of par) {
        if (cajas[i].signo > 0 && !sueltan.has(i)) {
          sueltan.add(i)
          cambio = true
        }
      }
    }
  }
  return sueltan
}

export type Px = readonly [number, number]
/** Una manzana en píxeles de pantalla y lo que mide su letra. */
export type ManzanaConLetra = { anillo: readonly Px[]; ancho: number; alto: number; signo: number }

function estaAdentro(p: Px, anillo: readonly Px[]) {
  let adentro = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]
    const [xj, yj] = anillo[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) adentro = !adentro
  }
  return adentro
}

function distanciaAlBorde(p: Px, anillo: readonly Px[]) {
  let mejor = Infinity
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [ax, ay] = anillo[j]
    const [bx, by] = anillo[i]
    const largo2 = (bx - ax) ** 2 + (by - ay) ** 2
    const t = largo2 ? Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / largo2)) : 0
    mejor = Math.min(mejor, Math.hypot(p[0] - (ax + (bx - ax) * t), p[1] - (ay + (by - ay) * t)))
  }
  return mejor
}

type Lugar = { p: Px; borde: number }

/** Los lugares de una manzana donde puede ir su letra: una grilla de puntos de adentro. */
function lugaresDe(m: ManzanaConLetra): { lugares: Lugar[]; preferido: Px } {
  const xs = m.anillo.map((p) => p[0])
  const ys = m.anillo.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const centro: Px = [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length]
  const paso = Math.max(3, Math.min(8, Math.min(x1 - x0, y1 - y0) / 8))
  const lugares: Lugar[] = []
  const probar = (p: Px) => {
    if (estaAdentro(p, m.anillo)) lugares.push({ p, borde: distanciaAlBorde(p, m.anillo) })
  }
  probar(centro)
  for (let x = x0 + paso / 2; x < x1; x += paso) for (let y = y0 + paso / 2; y < y1; y += paso) probar([x, y])
  if (!lugares.length) return { lugares: [{ p: centro, borde: 0 }], preferido: centro }
  // Donde iba siempre (el medio), si cae adentro y con lugar; si no, lo más adentro que haya.
  const radio = m.alto / 2
  const masAdentro = Math.max(...lugares.map((l) => l.borde))
  const elCentro = lugares[0].p === centro ? lugares[0] : null
  if (elCentro && elCentro.borde >= Math.min(radio, masAdentro * 0.8)) return { lugares, preferido: centro }
  const hondos = lugares.filter((l) => l.borde >= masAdentro - 1)
  hondos.sort((a, b) => Math.hypot(a.p[0] - centro[0], a.p[1] - centro[1]) - Math.hypot(b.p[0] - centro[0], b.p[1] - centro[1]))
  return { lugares, preferido: hondos[0].p }
}

/**
 * Dónde va la letra de cada manzana (su centro, en píxeles): adentro de su
 * manzana, sin pisar a otra y lo más cerca del medio que se pueda.
 */
export function acomodarLetras(manzanas: readonly ManzanaConLetra[], aire = AIRE_ENTRE_LETRAS_PX): Px[] {
  const datos = manzanas.map((m) => ({ ...lugaresDe(m), radio: m.alto / 2 }))
  const puestos: (Px | null)[] = manzanas.map(() => null)
  const pisada = (i: number, p: Px) => {
    let total = 0
    for (let j = 0; j < manzanas.length; j++) {
      const q = puestos[j]
      if (j === i || !q) continue
      const ox = (manzanas[i].ancho + manzanas[j].ancho) / 2 + aire - Math.abs(p[0] - q[0])
      const oy = (manzanas[i].alto + manzanas[j].alto) / 2 + aire - Math.abs(p[1] - q[1])
      if (ox > 0 && oy > 0) total += Math.min(ox, oy)
    }
    return total
  }
  const elegir = (i: number) => {
    const { lugares, preferido, radio } = datos[i]
    let mejor = lugares[0]
    let costo = Infinity
    for (const lugar of lugares) {
      // Primero no pisar a otra; después, quedar adentro; después, cerca del medio.
      const c =
        pisada(i, lugar.p) * 1e6 +
        (Math.max(0, radio - lugar.borde) / radio) * 1e3 +
        Math.hypot(lugar.p[0] - preferido[0], lugar.p[1] - preferido[1])
      if (c < costo) {
        costo = c
        mejor = lugar
      }
    }
    puestos[i] = mejor.p
  }
  // Las que tienen menos lugar eligen primero; después, más vueltas con todas
  // puestas, hasta que ninguna se mueva.
  const orden = manzanas
    .map((_, i) => i)
    .sort((a, b) => datos[a].lugares.filter((l) => l.borde >= datos[a].radio).length - datos[b].lugares.filter((l) => l.borde >= datos[b].radio).length || a - b)
  for (const i of orden) elegir(i)
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const antes = puestos.map((p) => p)
    for (const i of orden) elegir(i)
    if (puestos.every((p, i) => p === antes[i])) break
  }
  return puestos.map((p, i) => p ?? datos[i].preferido)
}

const cajasDe = (manzanas: readonly ManzanaConLetra[], lugares: readonly Px[]): CajaDeLetra[] =>
  manzanas.map((m, i) => ({ x: lugares[i][0], y: lugares[i][1], ancho: m.ancho, alto: m.alto, signo: m.signo }))

/**
 * Qué hacer con las letras de un mapa: `lugares` es dónde va cada una,
 * `juntas` las lleva a su piso de 32 px y `sinSigno` dice cuáles sueltan el
 * signo. `chicas` mide las mismas letras ya en su piso (solo si hace falta).
 */
export function despejarLetras(
  grandes: readonly ManzanaConLetra[],
  chicas: () => readonly ManzanaConLetra[],
  aire = AIRE_ENTRE_LETRAS_PX,
): { lugares: Px[]; juntas: boolean; sinSigno: Set<number> } {
  const lugares = acomodarLetras(grandes, aire)
  if (!letrasEncimadas(cajasDe(grandes, lugares), new Set(), aire).length) return { lugares, juntas: false, sinSigno: new Set() }
  const piso = chicas()
  const juntas = acomodarLetras(piso, aire)
  const sinSigno = letrasSinSigno(cajasDe(piso, juntas), aire)
  if (!sinSigno.size) return { lugares: juntas, juntas: true, sinSigno }
  const sueltas = piso.map((m, i) => (sinSigno.has(i) ? { ...m, ancho: Math.max(m.alto, m.ancho - m.signo), signo: 0 } : m))
  return { lugares: acomodarLetras(sueltas, aire), juntas: true, sinSigno }
}

type MarcaConLetra = L.Marker & { options: L.MarkerOptions & { anillo?: readonly (readonly [number, number])[] } }

/**
 * Mantiene despejadas las letras de un mapa de Leaflet: cada vez que cambia el
 * zoom o se vuelven a pintar las manzanas, las mide y aplica `despejarLetras`
 * (`.letrasJuntas` y `.sinSigno`, en vista-hermano.css). Las letras son las
 * marcas que llevan su manzana en `options.anillo`.
 */
export function cuidarLetras(mapa: L.Map): () => void {
  let pendiente = 0
  let vivo = true
  const despejar = () => {
    pendiente = 0
    if (!vivo) return
    const contenedor = mapa.getContainer()
    const tamanio = mapa.getSize()
    if (!tamanio.x || !tamanio.y) return
    const marcas: { marca: MarcaConLetra; letra: HTMLElement; anillo: Px[] }[] = []
    mapa.eachLayer((capa) => {
      const marca = capa as MarcaConLetra
      const anillo = marca.options?.anillo
      const letra = anillo && typeof marca.getElement === 'function' ? marca.getElement()?.querySelector<HTMLElement>('.etiquetaMz') : null
      if (!anillo || !letra) return
      marcas.push({
        marca,
        letra,
        anillo: anillo.map(([lat, lng]): Px => {
          const p = mapa.latLngToContainerPoint([lat, lng])
          return [p.x, p.y]
        }),
      })
    })
    contenedor.classList.remove('letrasJuntas')
    for (const { letra } of marcas) letra.classList.remove('sinSigno')
    const medir = () =>
      marcas.map(({ letra, anillo }): ManzanaConLetra => {
        const r = letra.getBoundingClientRect()
        return { anillo, ancho: r.width, alto: r.height, signo: letra.querySelector('.etiquetaSigno') ? r.width - r.height : 0 }
      })
    const { lugares, juntas, sinSigno } = despejarLetras(medir(), () => {
      contenedor.classList.add('letrasJuntas')
      return medir()
    })
    contenedor.classList.toggle('letrasJuntas', juntas)
    marcas.forEach(({ marca, letra }, i) => {
      letra.classList.toggle('sinSigno', sinSigno.has(i))
      marca.setLatLng(mapa.containerPointToLatLng([lugares[i][0], lugares[i][1]]))
    })
  }
  const programar = () => {
    if (!vivo || pendiente) return
    pendiente = requestAnimationFrame(despejar)
  }
  const soltar = () => {
    vivo = false
    if (pendiente) cancelAnimationFrame(pendiente)
    mapa.off('zoomend layeradd', programar)
  }
  mapa.on('zoomend layeradd', programar)
  mapa.once('unload', soltar)
  programar()
  return soltar
}
