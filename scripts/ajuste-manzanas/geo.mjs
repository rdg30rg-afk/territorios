// Geometría plana para el análisis y el ajuste de manzanas.
//
// Todo se hace en metros sobre una proyección equirectangular local
// centrada en San Juan. En 10 km el error contra una proyección "de verdad"
// es de centímetros, muy por debajo de lo que se mide (decímetros a metros).
// Las mismas constantes que usa la app (111320 · cos(lat) y 110540).

export const LAT0 = -31.525
export const LNG0 = -68.554
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320
const KY = 110540

export const aXY = ([lng, lat]) => [(lng - LNG0) * KX, (lat - LAT0) * KY]
export const aLL = ([x, y]) => [x / KX + LNG0, y / KY + LAT0]
// 6 decimales, como vienen de la base (~0,1 m).
export const red6 = (v) => Math.round(v * 1e6) / 1e6
export const aLL6 = (p) => aLL(p).map(red6)

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]]
export const mul = (a, k) => [a[0] * k, a[1] * k]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0]
export const len = (a) => Math.hypot(a[0], a[1])
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l] }

/** Anillo abierto (sin el punto de cierre repetido). */
export function abrir(coords) {
  const r = coords.slice()
  const a = r[0], b = r[r.length - 1]
  if (r.length > 1 && a[0] === b[0] && a[1] === b[1]) r.pop()
  return r
}

export function areaFirmada(pts) {
  let s = 0
  for (let i = 0; i < pts.length; i++) s += cross(pts[i], pts[(i + 1) % pts.length])
  return s / 2
}

export function centroide(pts) {
  let a = 0, cx = 0, cy = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length]
    const c = cross(p, q)
    a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c
  }
  if (Math.abs(a) < 1e-9) return pts[0]
  return [cx / (3 * a), cy / (3 * a)]
}

export function perimetro(pts) {
  let s = 0
  for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length])
  return s
}

/** Distancia de p al segmento ab, y el parámetro t del punto más cercano. */
export function distSeg(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d)
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), d) / l2))
  return { d: dist(p, add(a, mul(d, t))), t }
}

export function distAnillo(p, pts) {
  let m = Infinity
  for (let i = 0; i < pts.length; i++) m = Math.min(m, distSeg(p, pts[i], pts[(i + 1) % pts.length]).d)
  return m
}

export function dentro(p, pts) {
  let r = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r
  }
  return r
}

/** Cruce propio de dos segmentos (no cuenta tocarse en un extremo). */
export function seCruzan(a, b, c, d) {
  const d1 = cross(sub(b, a), sub(c, a)), d2 = cross(sub(b, a), sub(d, a))
  const d3 = cross(sub(d, c), sub(a, c)), d4 = cross(sub(d, c), sub(b, c))
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
         ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))
}

export function autointersecciones(pts) {
  const n = pts.length
  let k = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (seCruzan(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) k++
    }
  }
  return k
}

/** Ángulo interior en el vértice i (grados, 0-360) para un anillo antihorario. */
export function anguloInterior(pts, i, ccw = true) {
  const n = pts.length
  const p = pts[(i - 1 + n) % n], q = pts[i], r = pts[(i + 1) % n]
  const a = Math.atan2(p[1] - q[1], p[0] - q[0])
  const b = Math.atan2(r[1] - q[1], r[0] - q[0])
  let g = ((b - a) * 180) / Math.PI
  g = ((g % 360) + 360) % 360
  // g es el ángulo barrido de la anterior a la siguiente; en un anillo
  // antihorario el interior es el complemento.
  return ccw ? 360 - g : g
}

/** Rumbo de un segmento en grados (0-180, sin sentido). */
export const rumbo180 = (a, b) => {
  const g = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  return ((g % 180) + 180) % 180
}
export const difRumbo180 = (a, b) => { const d = Math.abs(a - b) % 180; return d > 90 ? 180 - d : d }

/** Corte de un rayo p + t·v (t>0) con el segmento ab: devuelve t o null. */
export function rayoSegmento(p, v, a, b) {
  const s = sub(b, a)
  const den = cross(v, s)
  if (Math.abs(den) < 1e-12) return null
  const w = sub(a, p)
  const t = cross(w, s) / den
  const u = cross(w, v) / den
  if (t > 1e-6 && u >= 0 && u <= 1) return t
  return null
}

/** Intersección de dos rectas (punto + dirección). null si son casi paralelas. */
export function cruceRectas(p, u, q, v) {
  const den = cross(u, v)
  if (Math.abs(den) < Math.sin((12 * Math.PI) / 180)) return null
  const t = cross(sub(q, p), v) / den
  return add(p, mul(u, t))
}

export function proyectarEnRecta(p, o, u) {
  return add(o, mul(u, dot(sub(p, o), u)))
}

export const cuantil = (arr, q) => {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i)
  return s[lo] + (s[hi] - s[lo]) * (i - lo)
}
export const prom = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null)
export const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)
export const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100)

/** Caja de un anillo con margen. */
export function caja(pts, m = 0) {
  let a = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of pts) { a[0] = Math.min(a[0], x); a[1] = Math.min(a[1], y); a[2] = Math.max(a[2], x); a[3] = Math.max(a[3], y) }
  return [a[0] - m, a[1] - m, a[2] + m, a[3] + m]
}
export const cajasSeTocan = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

/** Grilla simple para buscar segmentos cerca de un punto. */
export class Grilla {
  constructor(celda = 50) { this.c = celda; this.m = new Map() }
  _k(i, j) { return i + ',' + j }
  agregarSeg(a, b, dato) {
    const bx = caja([a, b])
    for (let i = Math.floor(bx[0] / this.c); i <= Math.floor(bx[2] / this.c); i++)
      for (let j = Math.floor(bx[1] / this.c); j <= Math.floor(bx[3] / this.c); j++) {
        const k = this._k(i, j)
        if (!this.m.has(k)) this.m.set(k, [])
        this.m.get(k).push({ a, b, dato })
      }
  }
  cerca(p, r) {
    const out = new Set()
    for (let i = Math.floor((p[0] - r) / this.c); i <= Math.floor((p[0] + r) / this.c); i++)
      for (let j = Math.floor((p[1] - r) / this.c); j <= Math.floor((p[1] + r) / this.c); j++)
        for (const s of this.m.get(this._k(i, j)) || []) out.add(s)
    return [...out]
  }
}
