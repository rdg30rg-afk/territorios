import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import vm from 'node:vm'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')
const hoja = leer('src/components/ConfirmarCerrarSesion.tsx')
const miCuenta = leer('src/components/MiCuenta.tsx')
const css = leer('src/styles/ingreso.css')

// --- lib/cerrarSesion.ts con Supabase y almacenamiento falsos ---

function cablear({ pendientes = null, errorAlSalir = null, urlRota = false } = {}) {
  const salidas = []
  const consultas = []
  const codigo = ts.transpileModule(
    leer('src/lib/cerrarSesion.ts').replace(
      'import.meta.env.VITE_SUPABASE_URL',
      urlRota ? "'esto no es una dirección'" : "'https://proyecto.supabase.co'",
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText
  const exports = {}
  vm.runInNewContext(codigo, {
    exports,
    URL,
    localStorage: { marca: 'almacenamiento' },
    require(nombre) {
      if (nombre === './supabase') {
        return { supabase: { auth: { signOut: async () => { salidas.push(true); return { error: errorAlSalir } } } } }
      }
      if (nombre === './pendingBeforeLogout') {
        return {
          pendingBeforeLogout: (almacen, proyecto, usuario) => {
            consultas.push([almacen.marca, proyecto, usuario])
            return pendientes
          },
        }
      }
      throw new Error(`require inesperado: ${nombre}`)
    },
  })
  return { ...exports, salidas, consultas }
}

test('avisa lo que queda sin enviar de esa cuenta en este dispositivo', () => {
  const con = cablear({ pendientes: 'Tenés 2 marcas sin confirmar.' })
  assert.equal(con.avisoAntesDeSalir('u1'), 'Tenés 2 marcas sin confirmar.')
  assert.deepEqual(con.consultas, [['almacenamiento', 'proyecto', 'u1']])
  assert.equal(cablear().avisoAntesDeSalir('u1'), null)
  // Sin cuenta no hay nada que comprobar.
  const sin = cablear({ pendientes: 'no debería verse' })
  assert.equal(sin.avisoAntesDeSalir(null), null)
  assert.deepEqual(sin.consultas, [])
})

test('si no se puede comprobar, lo dice en vez de dejar salir en silencio', () => {
  assert.match(cablear({ urlRota: true }).avisoAntesDeSalir('u1'), /No pudimos comprobar los envíos pendientes/)
})

test('cerrar la sesión confirmada no vuelve a preguntar y avisa si falla', async () => {
  const bien = cablear()
  await bien.cerrarSesionConfirmada()
  assert.equal(bien.salidas.length, 1)
  const mal = cablear({ errorAlSalir: new Error('sin red') })
  await assert.rejects(() => mal.cerrarSesionConfirmada(), /sin red/)
  assert.doesNotMatch(leer('src/lib/cerrarSesion.ts'), /confirm\(/)
})

// --- La hoja ---

test('la hoja pregunta con el Modal de la app y resalta quedarse', () => {
  assert.match(hoja, /<Modal abierto=\{abierto\} alCerrar=\{alCerrar\} titulo="¿Cerrar sesión\?">/)
  assert.doesNotMatch(hoja, /window\.confirm/)
  // Quedarse es el botón lleno; salir, el de borde. Y los dos dicen qué hacen.
  assert.match(hoja, /className="ingreso-boton principal"[\s\S]*?onClick=\{alCerrar\}[\s\S]*?No, quedarme/)
  assert.match(hoja, /className="ingreso-boton"\s[\s\S]*?Sí, cerrar sesión/)
  assert.match(hoja, /avisoAntesDeSalir\(user\?\.id\)/)
  assert.match(hoja, /No pudimos cerrar la sesión\. Revisá la conexión y volvé a intentar\./)
})

test('Mi cuenta abre la hoja en vez de cerrar la sesión de una', () => {
  assert.doesNotMatch(miCuenta, /signOut/)
  assert.match(miCuenta, /setHojaSalir\(true\)/)
  assert.match(miCuenta, /<ConfirmarCerrarSesion abierto=\{hojaSalir\} alCerrar=\{\(\) => setHojaSalir\(false\)\} \/>/)
  // La hoja va fuera del <details>: adentro, al cerrarse el popover, no se vería.
  assert.ok(miCuenta.indexOf('</details>') < miCuenta.indexOf('<ConfirmarCerrarSesion'))
})

test('los botones de la hoja y los enlaces miden 56 px y no dependen del color', () => {
  assert.match(css, /\.ingreso-boton \{[\s\S]*?min-height: 56px;[\s\S]*?font: 600 17px/)
  assert.match(css, /\.ingreso-enlace \{[\s\S]*?min-height: 56px;[\s\S]*?text-decoration: underline;/)
})
