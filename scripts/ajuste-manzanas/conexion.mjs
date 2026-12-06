// Conexión a la base para los guiones del ajuste. Un solo proyecto posible.
//
//   SUPABASE_PROJECT_REF            tiene que ser rkmioktcsgqqjshrlkmy
//   SUPABASE_SERVICE_ROLE_KEY_FILE  archivo con la clave de servicio
//
// La clave se lee del archivo, viaja sólo en las cabeceras y nunca se imprime
// ni se guarda (tampoco en los mensajes de error).
//
// AJUSTE_ENSAYO_URL sirve sólo para el ensayo local: tiene que ser
// http://127.0.0.1:<puerto> o http://localhost:<puerto>.
import { readFile } from 'node:fs/promises'
import { PROYECTO } from './plan.mjs'

function comprobarClave(clave) {
  const partes = clave.split('.')
  if (partes.length === 3 && clave.startsWith('eyJ')) {
    let datos
    try {
      datos = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'))
    } catch {
      throw new Error('La clave de servicio no se puede leer (no es un JWT válido).')
    }
    if (datos.ref !== PROYECTO) {
      throw new Error(`La clave de servicio es de otro proyecto. Sólo se usa la de ${PROYECTO}.`)
    }
    if (datos.role !== 'service_role') {
      throw new Error('La clave del archivo no es la de servicio (service_role).')
    }
    return
  }
  // Las claves nuevas de Supabase no dicen de qué proyecto son: alcanza con la dirección.
  if (clave.startsWith('sb_secret_')) return
  throw new Error('El archivo de SUPABASE_SERVICE_ROLE_KEY_FILE no tiene una clave de servicio.')
}

export async function conectar() {
  const ref = process.env.SUPABASE_PROJECT_REF
  if (ref !== PROYECTO) {
    throw new Error(
      `SUPABASE_PROJECT_REF tiene que ser ${PROYECTO} (vino «${ref ?? ''}»). Este guion no se conecta a ningún otro proyecto.`,
    )
  }
  const archivo = process.env.SUPABASE_SERVICE_ROLE_KEY_FILE
  if (!archivo) {
    throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY_FILE: la ruta del archivo con la clave de servicio.')
  }
  let clave
  try {
    clave = (await readFile(archivo, 'utf8')).trim()
  } catch (error) {
    throw new Error(`No se pudo leer el archivo de la clave de servicio (${error.code || 'error'}).`)
  }
  if (!clave) throw new Error('El archivo de la clave de servicio está vacío.')
  comprobarClave(clave)

  let base = `https://${PROYECTO}.supabase.co`
  let ensayo = false
  if (process.env.AJUSTE_ENSAYO_URL) {
    const url = new URL(process.env.AJUSTE_ENSAYO_URL)
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
      throw new Error('AJUSTE_ENSAYO_URL sólo puede apuntar a esta máquina (http://127.0.0.1:<puerto>).')
    }
    base = url.origin
    ensayo = true
  }

  const limpiar = (texto) => String(texto).split(clave).join('[clave]')

  async function pedir(ruta, opciones = {}) {
    let respuesta
    try {
      respuesta = await fetch(`${base}${ruta}`, {
        ...opciones,
        headers: { apikey: clave, Authorization: `Bearer ${clave}`, ...opciones.headers },
        signal: AbortSignal.timeout(120000),
      })
    } catch (error) {
      const fallo = new Error(`No hubo respuesta de la base: ${limpiar(error.message)}`)
      fallo.sinRespuesta = true
      throw fallo
    }
    const texto = await respuesta.text()
    if (!respuesta.ok) {
      let cuerpo = null
      try { cuerpo = JSON.parse(texto) } catch { /* no era JSON */ }
      const fallo = new Error(limpiar(cuerpo?.message || `${respuesta.status} ${respuesta.statusText}: ${texto.slice(0, 300)}`))
      fallo.codigo = cuerpo?.code || String(respuesta.status)
      throw fallo
    }
    return texto ? JSON.parse(texto) : null
  }

  return {
    base,
    ensayo,
    /** Llama una función de la base (POST /rest/v1/rpc/<nombre>). */
    rpc: (nombre, args) =>
      pedir(`/rest/v1/rpc/${nombre}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Profile': 'public' },
        body: JSON.stringify(args),
      }),
    /** Lee una tabla entera, de a mil filas, ordenada por `id`. Sólo lectura. */
    async leer(tabla, columnas, { vigentes = false } = {}) {
      const filas = []
      const consulta = new URLSearchParams({ select: columnas.join(','), order: 'id' })
      if (vigentes) consulta.set('vigente_hasta', 'is.null')
      for (let desde = 0; ; desde += 1000) {
        const pagina = await pedir(`/rest/v1/${tabla}?${consulta}`, {
          headers: { Accept: 'application/json', 'Accept-Profile': 'public', Range: `${desde}-${desde + 999}` },
        })
        filas.push(...pagina)
        if (pagina.length < 1000) return filas
      }
    },
  }
}
