// Copia de seguridad de la base por la API de Supabase (solo lectura).
//
// Qué copia:
//   - TODAS las tablas y vistas de `public` que expone la API. No hay lista
//     fija: se descubren en la raíz OpenAPI de PostgREST.
//   - Los usuarios de autenticación con sus identidades de acceso (API de
//     administración). SIN contraseñas: por este camino los hashes no vienen;
//     después de restaurar, cada persona tendría que pedir una contraseña nueva.
//   - La lista de depósitos de Storage (y avisa si tienen archivos).
//   - La descripción OpenAPI viva (columnas, tipos, claves, firmas de RPC) y la
//     copia local de schema.sql y las migraciones.
//
// Qué NO copia: ver `noIncluye` en el manifiesto y docs/COPIAS-DE-SEGURIDAD.md.
//
// Uso (la clave se lee de un archivo; nunca va en la línea de comandos):
//   SUPABASE_PROJECT_REF=rkmioktcsgqqjshrlkmy \
//   SUPABASE_SERVICE_ROLE_KEY_FILE=/ruta/al/archivo-de-la-clave \
//   SUPABASE_BACKUP_DIR=/ruta/respaldos/AAAA-MM-DD-completo \
//   node scripts/backup-supabase.mjs
//
//   --listar          solo descubre las tablas y cuenta filas; no guarda datos.
//   --sobrescribir    permite volver a escribir en una carpeta que ya tiene copia.
//
// Garantías:
//   - Solo hace GET y HEAD, y solo contra el proyecto permitido. Antes de cada
//     llamada se comprueba el destino; cualquier otro aborta.
//   - No lee `.env` ni ninguna otra configuración del repo.
//   - Si una tabla no se pudo leer entera, termina con código 1 y lo dice.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

process.umask(0o077)

// La única base que este guion puede leer. `dwgvzcnarrjgqjotocdw` está
// prohibida: no se toca ni para leer.
const PROYECTO_PERMITIDO = 'rkmioktcsgqqjshrlkmy'
const HOST_PERMITIDO = `${PROYECTO_PERMITIDO}.supabase.co`
const METODOS_PERMITIDOS = new Set(['GET', 'HEAD'])

const projectRef = process.env.SUPABASE_PROJECT_REF
const serviceRoleKeyFile = process.env.SUPABASE_SERVICE_ROLE_KEY_FILE
const outputDir = process.env.SUPABASE_BACKUP_DIR && path.resolve(process.env.SUPABASE_BACKUP_DIR)
const soloListar = process.argv.includes('--listar')
const sobrescribir = process.argv.includes('--sobrescribir')
const pageSize = Number(process.env.SUPABASE_BACKUP_PAGE_SIZE || 1000)
const INTENTOS_POR_TABLA = 3

function abortar(mensaje) {
  console.error(`\nERROR: ${mensaje}\n`)
  process.exit(1)
}

if (!projectRef || !serviceRoleKeyFile || (!outputDir && !soloListar)) {
  abortar('Faltan SUPABASE_PROJECT_REF, SUPABASE_SERVICE_ROLE_KEY_FILE o SUPABASE_BACKUP_DIR.')
}
if (projectRef !== PROYECTO_PERMITIDO) {
  abortar(
    `SUPABASE_PROJECT_REF no es ${PROYECTO_PERMITIDO}. Este guion solo lee esa base; no se hizo ninguna llamada.`,
  )
}
if (/(^|\/)\.env(\.|$)/.test(serviceRoleKeyFile)) {
  abortar('La clave no se lee de un archivo .env. Usá el archivo propio de la clave de servicio.')
}
if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
  abortar('SUPABASE_BACKUP_PAGE_SIZE debe ser un entero entre 1 y 1000.')
}

const serviceRoleKey = (await readFile(serviceRoleKeyFile, 'utf8')).trim()
if (!serviceRoleKey) abortar('El archivo de la clave de servicio está vacío.')

const baseUrl = `https://${HOST_PERMITIDO}`
const repoRoot = path.resolve(import.meta.dirname, '..')
const startedAt = new Date()
let llamadas = 0

/** Nunca deja escapar la clave en un mensaje de error. */
function sinSecretos(texto) {
  return String(texto)
    .replaceAll(serviceRoleKey, '[clave]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[jwt]')
    .replace(/\bsb_(secret|publishable)_[A-Za-z0-9_-]+/g, '[clave]')
}

/**
 * Única puerta de salida a la red. Comprueba, en CADA llamada, que el destino
 * sea el proyecto permitido y que el método sea de lectura.
 */
async function leer(ruta, { method = 'GET', headers = {} } = {}) {
  const url = new URL(ruta, baseUrl)
  if (url.protocol !== 'https:' || url.hostname !== HOST_PERMITIDO || url.port !== '') {
    abortar(`Destino no permitido (${url.hostname}). Solo se lee ${HOST_PERMITIDO}.`)
  }
  if (!METODOS_PERMITIDOS.has(method)) {
    abortar(`Método ${method} no permitido: esta copia es de solo lectura (GET y HEAD).`)
  }

  llamadas += 1
  let response
  try {
    response = await fetch(url, {
      method,
      redirect: 'error',
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, ...headers },
    })
  } catch (error) {
    throw new Error(sinSecretos(`${method} ${url.pathname}: ${error.cause?.message || error.message}`))
  }

  if (!response.ok) {
    const body = method === 'HEAD' ? '' : (await response.text()).slice(0, 300)
    throw new Error(sinSecretos(`${method} ${url.pathname}: ${response.status} ${response.statusText} ${body}`))
  }
  return response
}

const sha256 = (contenido) => createHash('sha256').update(contenido).digest('hex')

async function escribir(relativePath, contenido) {
  const destino = path.join(outputDir, relativePath)
  await mkdir(path.dirname(destino), { recursive: true, mode: 0o700 })
  await writeFile(destino, contenido, { mode: 0o600 })
  await chmod(destino, 0o600)
  return { archivo: relativePath, bytes: Buffer.byteLength(contenido), sha256: sha256(contenido) }
}

const escribirJson = (relativePath, valor) =>
  escribir(relativePath, `${JSON.stringify(valor, null, 2)}\n`)

/** Total de filas según `Content-Range` ("0-999/3275", "x/0"). */
function totalDeContentRange(response, donde) {
  const valor = response.headers.get('content-range') || ''
  const total = Number(valor.split('/')[1])
  if (!Number.isInteger(total)) throw new Error(`${donde}: la API no informó el total de filas (${valor}).`)
  return total
}

// ---------------------------------------------------------------------------
// Tablas de public
// ---------------------------------------------------------------------------

const FORMATOS_SIN_ORDEN = new Set(['json', 'xml', 'point', 'line', 'lseg', 'box', 'path', 'polygon', 'circle'])

/** Lee la raíz OpenAPI de PostgREST: todo lo que la API expone de `public`. */
async function descubrirRelaciones() {
  const response = await leer('/rest/v1/', { headers: { Accept: 'application/openapi+json' } })
  const texto = await response.text()
  const openapi = JSON.parse(texto)
  const rutas = Object.keys(openapi.paths ?? {})
  const nombres = rutas
    .filter((ruta) => ruta !== '/' && !ruta.startsWith('/rpc/'))
    .map((ruta) => ruta.slice(1))
    .sort()
  if (nombres.length === 0) throw new Error('La raíz OpenAPI no lista ninguna tabla: no se puede copiar a ciegas.')

  const relaciones = nombres.map((nombre) => {
    const propiedades = openapi.definitions?.[nombre]?.properties ?? {}
    const columnas = Object.entries(propiedades).map(([columna, detalle]) => ({
      columna,
      formato: detalle.format ?? detalle.type ?? '',
      clavePrimaria: /<pk\/>/.test(detalle.description ?? ''),
    }))
    if (columnas.length === 0) throw new Error(`${nombre}: la API no describe sus columnas.`)
    const clavePrimaria = columnas.filter((c) => c.clavePrimaria).map((c) => c.columna)
    // Orden estable: la clave primaria. Sin clave, todas las columnas ordenables.
    const orden = clavePrimaria.length
      ? clavePrimaria
      : columnas.filter((c) => !FORMATOS_SIN_ORDEN.has(c.formato)).map((c) => c.columna)
    return { nombre, columnas: columnas.map((c) => c.columna), clavePrimaria, orden }
  })

  const funciones = rutas.filter((ruta) => ruta.startsWith('/rpc/')).map((ruta) => ruta.slice(5)).sort()
  return { relaciones, funciones, openapiTexto: texto }
}

async function contarFilas(relacion) {
  const columna = relacion.clavePrimaria[0] ?? relacion.columnas[0]
  const response = await leer(
    `/rest/v1/${encodeURIComponent(relacion.nombre)}?select=${encodeURIComponent(columna)}&limit=1`,
    { method: 'HEAD', headers: { 'Accept-Profile': 'public', Prefer: 'count=exact' } },
  )
  return totalDeContentRange(response, relacion.nombre)
}

/**
 * Baja una tabla entera, página por página y en orden estable.
 * Guarda el texto tal cual lo devolvió la API (sin pasar los números por
 * JavaScript, que redondearía los `numeric` largos) y lo analiza solo para
 * contar y buscar repetidos.
 */
async function bajarUnaVez(relacion) {
  const orden = relacion.orden.map((columna) => `${encodeURIComponent(columna)}.asc`).join(',')
  const trozos = []
  const claves = new Set()
  let total = null
  let filas = 0
  let paginas = 0

  for (let offset = 0; ; ) {
    const consulta = `select=*${orden ? `&order=${orden}` : ''}&limit=${pageSize}&offset=${offset}`
    const response = await leer(`/rest/v1/${encodeURIComponent(relacion.nombre)}?${consulta}`, {
      headers: { Accept: 'application/json', 'Accept-Profile': 'public', Prefer: 'count=exact' },
    })
    const totalAhora = totalDeContentRange(response, relacion.nombre)
    if (total !== null && totalAhora !== total) {
      throw new Error(`la cantidad de filas cambió mientras se copiaba (${total} → ${totalAhora})`)
    }
    total = totalAhora

    const texto = (await response.text()).trim()
    const pagina = JSON.parse(texto)
    if (!Array.isArray(pagina) || !texto.startsWith('[') || !texto.endsWith(']')) {
      throw new Error('la API no devolvió una lista de filas')
    }
    paginas += 1
    if (pagina.length > 0) trozos.push(texto.slice(1, -1).trim())

    for (const fila of pagina) {
      if (relacion.clavePrimaria.length === 0) continue
      const clave = JSON.stringify(relacion.clavePrimaria.map((columna) => fila[columna]))
      if (claves.has(clave)) throw new Error('una fila vino repetida entre páginas (hubo escrituras durante la copia)')
      claves.add(clave)
    }

    filas += pagina.length
    offset += pagina.length
    // No se confía en "vino una página corta": el servidor puede tener un tope
    // menor que el pedido. Se sigue hasta juntar el total o recibir una vacía.
    if (pagina.length === 0 || filas >= total) break
  }

  if (filas !== total) throw new Error(`se leyeron ${filas} filas pero la base dice ${total}`)
  const totalDespues = await contarFilas(relacion)
  if (totalDespues !== total) {
    throw new Error(`la cantidad de filas cambió al terminar la copia (${total} → ${totalDespues})`)
  }

  const contenido = trozos.length ? `[${trozos.join(',\n')}]\n` : '[]\n'
  if (JSON.parse(contenido).length !== filas) throw new Error('el archivo armado no tiene las filas leídas')
  return { contenido, filas, paginas }
}

async function exportarRelacion(relacion) {
  let ultimoError
  for (let intento = 1; intento <= INTENTOS_POR_TABLA; intento += 1) {
    try {
      const { contenido, filas, paginas } = await bajarUnaVez(relacion)
      const archivo = await escribir(`public/${relacion.nombre}.json`, contenido)
      return {
        tabla: relacion.nombre,
        filas,
        ...archivo,
        clavePrimaria: relacion.clavePrimaria,
        orden: relacion.orden,
        paginas,
        intentos: intento,
      }
    } catch (error) {
      ultimoError = error
      console.error(`  ${relacion.nombre}: intento ${intento} falló: ${sinSecretos(error.message)}`)
    }
  }
  throw ultimoError
}

// ---------------------------------------------------------------------------
// Usuarios de autenticación
// ---------------------------------------------------------------------------

/** La API ya no manda hashes ni tokens; por las dudas, se sacan si aparecen. */
function sanitizeAuthUser(user) {
  return Object.fromEntries(
    Object.entries(user).filter(([key]) => !/(password|token|secret)/i.test(key)),
  )
}

async function exportarUsuarios() {
  const usuarios = []
  const ids = new Set()
  const porPagina = 200
  let total = null

  for (let pagina = 1; ; pagina += 1) {
    const response = await leer(`/auth/v1/admin/users?page=${pagina}&per_page=${porPagina}`)
    const encabezado = Number(response.headers.get('x-total-count'))
    if (Number.isInteger(encabezado) && response.headers.has('x-total-count')) total = encabezado
    const lote = (await response.json()).users ?? []
    for (const usuario of lote) {
      if (ids.has(usuario.id)) throw new Error('auth: un usuario vino repetido entre páginas')
      ids.add(usuario.id)
      usuarios.push(sanitizeAuthUser(usuario))
    }
    if (lote.length === 0 || (total !== null && usuarios.length >= total)) break
  }

  if (total === null) throw new Error('auth: la API no informó el total de usuarios')
  if (usuarios.length !== total) throw new Error(`auth: se leyeron ${usuarios.length} usuarios de ${total}`)

  // La lista viene con `identities: null`. El detalle de cada usuario sí trae
  // sus identidades de acceso (con qué correo o proveedor entra).
  const completos = []
  for (const { id } of usuarios) {
    const detalle = await (await leer(`/auth/v1/admin/users/${encodeURIComponent(id)}`)).json()
    if (detalle.id !== id) throw new Error('auth: el detalle de un usuario no coincide con la lista')
    completos.push(sanitizeAuthUser(detalle))
  }
  completos.sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const archivo = await escribirJson('auth/users.json', completos)
  return {
    usuarios: completos.length,
    identidades: completos.reduce((suma, usuario) => suma + (usuario.identities?.length ?? 0), 0),
    ...archivo,
    conHashDeContrasena: false,
  }
}

// ---------------------------------------------------------------------------
// Storage (solo el inventario de depósitos)
// ---------------------------------------------------------------------------

async function exportarStorage() {
  const buckets = await (await leer('/storage/v1/bucket')).json()
  const archivo = await escribirJson('storage/buckets.json', buckets)
  return {
    buckets: buckets.length,
    nombres: buckets.map((bucket) => bucket.id),
    ...archivo,
    // Listar y bajar objetos necesita POST; esta copia solo hace GET.
    archivosCopiados: false,
  }
}

// ---------------------------------------------------------------------------

async function listarArchivos(directorio, prefijo = '') {
  const archivos = []
  for (const entrada of await readdir(directorio, { withFileTypes: true })) {
    const relativo = path.join(prefijo, entrada.name)
    if (entrada.isDirectory()) archivos.push(...(await listarArchivos(path.join(directorio, entrada.name), relativo)))
    else if (entrada.isFile()) archivos.push(relativo)
  }
  return archivos.sort()
}

/** Carpetas 700 y archivos 600, también lo que se copió del repo con sus permisos. */
async function cerrarPermisos(directorio) {
  await chmod(directorio, 0o700)
  for (const entrada of await readdir(directorio, { withFileTypes: true })) {
    const ruta = path.join(directorio, entrada.name)
    if (entrada.isDirectory()) await cerrarPermisos(ruta)
    else if (entrada.isFile()) await chmod(ruta, 0o600)
  }
}

/** Los datos son personales: la carpeta de destino no puede quedar a la vista de git. */
function comprobarQueGitLaIgnora(directorio) {
  try {
    execFileSync('git', ['check-ignore', '-q', directorio], { cwd: path.dirname(directorio), stdio: 'ignore' })
  } catch (error) {
    if (error.status === 1) {
      abortar(
        `git NO ignora ${directorio}. Los datos son personales: agregá la carpeta a .gitignore o a .git/info/exclude antes de copiar.`,
      )
    }
    // 128 = no es un repositorio (o no hay git): no hay nada que pueda subirlos.
  }
}

function commitDelRepo() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------

const { relaciones, funciones, openapiTexto } = await descubrirRelaciones()
console.log(`Proyecto ${PROYECTO_PERMITIDO}: la API expone ${relaciones.length} tablas/vistas de public y ${funciones.length} funciones RPC.`)

if (soloListar) {
  let total = 0
  for (const relacion of relaciones) {
    const filas = await contarFilas(relacion)
    total += filas
    console.log(`${relacion.nombre}\t${filas}\t${relacion.clavePrimaria.join(',') || '(sin clave primaria)'}`)
  }
  console.log(`Total: ${total} filas en ${relaciones.length} tablas/vistas. No se guardó nada.`)
  process.exit(0)
}

await mkdir(outputDir, { recursive: true, mode: 0o700 })
await chmod(outputDir, 0o700)
comprobarQueGitLaIgnora(outputDir)
if (!sobrescribir && (await listarArchivos(outputDir)).length > 0) {
  abortar(`${outputDir} ya tiene archivos. Usá una carpeta nueva o pasá --sobrescribir.`)
}

const errores = []
const tablas = []
for (const relacion of relaciones) {
  try {
    const resultado = await exportarRelacion(relacion)
    tablas.push(resultado)
    console.log(`${relacion.nombre}: ${resultado.filas}`)
  } catch (error) {
    errores.push({ tabla: relacion.nombre, error: sinSecretos(error.message) })
    console.error(`${relacion.nombre}: NO SE PUDO COPIAR ENTERA: ${sinSecretos(error.message)}`)
  }
}

let authUsers = null
try {
  authUsers = await exportarUsuarios()
  console.log(`auth.users (sin contraseñas): ${authUsers.usuarios} · identidades de acceso: ${authUsers.identidades}`)
} catch (error) {
  errores.push({ tabla: 'auth.users', error: sinSecretos(error.message) })
  console.error(`auth.users: NO SE PUDO COPIAR: ${sinSecretos(error.message)}`)
}

let storage = null
try {
  storage = await exportarStorage()
  console.log(`storage: ${storage.buckets} depósitos`)
} catch (error) {
  errores.push({ tabla: 'storage.buckets', error: sinSecretos(error.message) })
  console.error(`storage: NO SE PUDO LEER: ${sinSecretos(error.message)}`)
}

await escribir('schema/openapi-public.json', openapiTexto)
await mkdir(path.join(outputDir, 'schema'), { recursive: true, mode: 0o700 })
await cp(path.join(repoRoot, 'supabase', 'schema.sql'), path.join(outputDir, 'schema', 'schema.sql'))
const migrationsSource = path.join(repoRoot, 'supabase', 'migrations')
try {
  if ((await stat(migrationsSource)).isDirectory()) {
    await cp(migrationsSource, path.join(outputDir, 'schema', 'migrations'), { recursive: true })
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}

await cerrarPermisos(outputDir)

const checksums = {}
let bytesTotales = 0
for (const relativePath of await listarArchivos(outputDir)) {
  if (relativePath === 'manifest.json' || relativePath.startsWith('restauracion')) continue
  const contenido = await readFile(path.join(outputDir, relativePath))
  checksums[relativePath] = sha256(contenido)
  bytesTotales += contenido.length
}

const completo = errores.length === 0
await escribirJson('manifest.json', {
  format: 'territorios-supabase-application-backup-v2',
  projectRef,
  createdAt: startedAt.toISOString(),
  finishedAt: new Date().toISOString(),
  completo,
  errores,
  camino: 'API de Supabase (PostgREST + administración de Auth), solo GET/HEAD',
  repoCommit: commitDelRepo(),
  llamadas,
  bytesTotales,
  tablas,
  publicTables: Object.fromEntries(tablas.map((tabla) => [tabla.tabla, tabla.filas])),
  filasTotales: tablas.reduce((suma, tabla) => suma + tabla.filas, 0),
  funcionesRpcExpuestas: funciones,
  authUsers,
  storage,
  checksums,
  noIncluye: [
    'Hashes de contraseñas de auth.users: la API no los entrega. Tras restaurar, cada persona debe pedir una contraseña nueva.',
    'Sesiones, tokens de refresco, factores MFA y demás tablas internas de auth.',
    'El código vivo de funciones, disparadores, políticas RLS y permisos: solo va la copia del repo (schema.sql y migraciones), que puede no coincidir con la base.',
    'Tablas que la API no expone (otros esquemas, o tablas de public sin permiso para service_role).',
    'El valor actual de las secuencias.',
    'Los archivos de Storage (solo se guarda la lista de depósitos).',
    'Configuración del proyecto: proveedores y plantillas de Auth, SMTP, extensiones, cron, webhooks, secretos.',
    'No es una foto de un instante: cada tabla se lee por separado. Conviene copiar cuando nadie está cargando datos.',
  ],
})

console.log(`\nCarpeta: ${outputDir}`)
console.log(`Tablas/vistas: ${tablas.length} de ${relaciones.length} · filas: ${tablas.reduce((s, t) => s + t.filas, 0)} · ${bytesTotales} bytes · ${llamadas} llamadas de lectura`)
if (!completo) {
  console.error(`\nCOPIA INCOMPLETA: ${errores.length} sin copiar → ${errores.map((e) => e.tabla).join(', ')}`)
  process.exit(1)
}
console.log('Copia completa.')
