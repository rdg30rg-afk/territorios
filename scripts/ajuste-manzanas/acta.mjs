// Lo que comparten aplicar.mjs, revertir.mjs y verificar.mjs: los argumentos,
// el acta local de las tandas y la comprobación del respaldo.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { PROYECTO } from './plan.mjs'

export const FORMATO_ACTA = 'territorios-ajuste-manzanas-acta-v1'
export const RAIZ = path.resolve(import.meta.dirname, '../..')

/** Argumentos `--nombre valor` y `--bandera`. Falla con uno que no se conoce. */
export function argumentos(conValor, banderas) {
  const args = process.argv.slice(2)
  const salida = {}
  for (let i = 0; i < args.length; i++) {
    const nombre = args[i].replace(/^--/, '')
    if (!args[i].startsWith('--')) throw new Error(`No entiendo «${args[i]}»`)
    if (banderas.includes(nombre)) salida[nombre] = true
    else if (conValor.includes(nombre)) {
      if (args[i + 1] === undefined || args[i + 1].startsWith('--')) throw new Error(`A --${nombre} le falta el valor`)
      salida[nombre] = args[++i]
    } else throw new Error(`No conozco la opción --${nombre}`)
  }
  return salida
}

export const lista = (texto) => (texto ? texto.split(',').map((s) => s.trim()).filter(Boolean) : undefined)

export function leerActa(archivo) {
  const acta = JSON.parse(fs.readFileSync(archivo, 'utf8'))
  if (acta.formato !== FORMATO_ACTA) throw new Error(`${archivo} no es un acta del ajuste de manzanas`)
  if (acta.proyecto !== PROYECTO) throw new Error(`El acta es de otro proyecto (${acta.proyecto})`)
  return acta
}

/** Escribe el acta entera y recién entonces reemplaza la anterior. */
export function guardarActa(archivo, acta) {
  acta.actualizada = new Date().toISOString()
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const temporal = `${archivo}.tmp`
  fs.writeFileSync(temporal, `${JSON.stringify(acta, null, 1)}\n`, { mode: 0o600 })
  fs.renameSync(temporal, archivo)
}

export const actaPorDefecto = () =>
  path.join(RAIZ, 'respaldos/ajuste-manzanas', `acta-${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}.json`)

const TABLAS_DEL_RESPALDO = ['territorio_manzanas', 'manzana_lados', 'cobertura_eventos']

/**
 * El respaldo tiene que ser una copia de ESTE proyecto, de menos de 24 horas,
 * con las tablas de las que depende la vuelta atrás y con los archivos enteros
 * (mismo SHA-256 que anotó el manifiesto). Lee el manifiesto que escribe
 * scripts/backup-supabase.mjs.
 */
export function comprobarRespaldo(carpeta, ahora = new Date()) {
  const dir = path.resolve(carpeta)
  const archivo = path.join(dir, 'manifest.json')
  if (!fs.existsSync(archivo)) throw new Error(`En ${dir} no hay un manifiesto de copia (manifest.json).`)
  const manifiesto = JSON.parse(fs.readFileSync(archivo, 'utf8'))

  const proyecto = manifiesto.projectRef ?? manifiesto.project_ref ?? manifiesto.proyecto
  if (proyecto !== PROYECTO) {
    throw new Error(`El respaldo es del proyecto «${proyecto ?? '?'}» y hace falta uno de ${PROYECTO}.`)
  }
  const fecha = manifiesto.createdAt ?? manifiesto.created_at ?? manifiesto.creadoAt ?? manifiesto.creado
  const creado = new Date(fecha)
  if (!fecha || Number.isNaN(creado.getTime())) throw new Error('El manifiesto del respaldo no dice cuándo se hizo.')
  const horas = (ahora.getTime() - creado.getTime()) / 3600000
  if (horas < -0.1) throw new Error(`El respaldo tiene fecha futura (${creado.toISOString()}).`)
  if (horas >= 24) {
    throw new Error(`El respaldo es de hace ${horas.toFixed(1)} horas (${creado.toISOString()}). Hace falta uno de menos de 24.`)
  }

  const cuentas = manifiesto.publicTables ?? manifiesto.tables ?? manifiesto.tablas ?? {}
  const sumas = manifiesto.checksums ?? manifiesto.sumas ?? {}
  const tablas = {}
  for (const tabla of TABLAS_DEL_RESPALDO) {
    const filas = cuentas[tabla]?.rows ?? cuentas[tabla]?.filas ?? cuentas[tabla]
    if (!Number.isInteger(filas) || filas < 1) {
      throw new Error(`El respaldo no incluye la tabla ${tabla} (o está vacía). Sin ella no hay vuelta atrás completa.`)
    }
    const relativo = path.join('public', `${tabla}.json`)
    const datos = path.join(dir, relativo)
    if (!fs.existsSync(datos)) throw new Error(`Al respaldo le falta el archivo ${relativo}.`)
    const esperada = sumas[relativo]
    if (!esperada) throw new Error(`El manifiesto del respaldo no trae la suma de ${relativo}.`)
    const suma = createHash('sha256').update(fs.readFileSync(datos)).digest('hex')
    if (suma !== esperada) throw new Error(`El archivo ${relativo} del respaldo no coincide con su manifiesto (está incompleto o cambió).`)
    tablas[tabla] = filas
  }
  return { carpeta: dir, creado: creado.toISOString(), horas: Math.round(horas * 10) / 10, tablas }
}

/** Sale con el mensaje, sin la pila: son errores para leer. */
export function terminarCon(error) {
  console.error(`\nNO SE HIZO: ${error.message}`)
  process.exit(1)
}
