import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as nucleo from '../src/lib/reportarErrorNucleo.ts'
import { MAX_VERSION, limpiarTexto } from '../src/lib/reportarErrorNucleo.ts'
import { PASOS_PARA_INSTALAR, comoInstalar } from '../src/lib/instalarApp.ts'

const raiz = new URL('..', import.meta.url)
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8')
const sinComentarios = (codigo) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const vite = sinComentarios(leer('vite.config.ts'))

// --- App instalada: atajos, orientación, «Instalar la app» ---

test('los atajos de la app instalada llevan a pantallas que el hermano puede abrir', () => {
  const atajos = vite.slice(vite.indexOf('shortcuts: ['), vite.indexOf('workbox:'))
  const destinos = [...atajos.matchAll(/url:\s*'([^']+)'/g)].map((m) => m[1])
  assert.ok(destinos.length >= 1)
  // /mapas, /salidas y el resto del panel rebotan a quien no administra.
  for (const destino of destinos) assert.equal(destino, '/predicacion')
  assert.doesNotMatch(atajos, /modulo/)
})

test('la app instalada ya no queda trabada en vertical', () => {
  assert.doesNotMatch(vite, /orientation\s*:/)
})

test('instalar: botón si el navegador deja, pasos si no, nada si ya es la app', () => {
  const android = 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile'
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'
  assert.equal(comoInstalar({ estado: 'se-puede-pedir', abiertaComoApp: false, userAgent: android }), 'boton')
  assert.equal(comoInstalar({ estado: 'sin-aviso', abiertaComoApp: false, userAgent: android }), 'pasos-navegador')
  assert.equal(comoInstalar({ estado: 'sin-aviso', abiertaComoApp: false, userAgent: iphone }), 'pasos-iphone')
  assert.equal(comoInstalar({ estado: 'recien-instalada', abiertaComoApp: false, userAgent: android }), 'lista')
  for (const estado of ['se-puede-pedir', 'sin-aviso', 'recien-instalada']) {
    assert.equal(comoInstalar({ estado, abiertaComoApp: true, userAgent: iphone }), 'nada')
  }
  assert.match(PASOS_PARA_INSTALAR['pasos-iphone'], /Compartir.*«Agregar a inicio»/)
  assert.match(PASOS_PARA_INSTALAR['pasos-navegador'], /menú del navegador/)
})

test('«Instalar la app» está en Mi cuenta y el aviso del navegador se escucha desde el arranque', () => {
  const miCuenta = leer('src/components/MiCuenta.tsx')
  const instalar = leer('src/components/InstalarApp.tsx')
  assert.match(miCuenta, /<InstalarApp \/>/)
  assert.match(instalar, /'Instalar la app'/)
  assert.match(instalar, /pedirInstalacion\(\)/)
  assert.match(leer('src/App.tsx'), /^import '\.\/lib\/instalarApp'$/m)
  assert.match(leer('src/lib/instalarApp.ts'), /addEventListener\('beforeinstallprompt'/)
})

// --- Errores con versión ---

test('el build define la versión (fecha y commit) y entra en lo que guarda la base', () => {
  assert.match(vite, /__VERSION_APP__:\s*JSON\.stringify\(versionDeLaApp\(\)\)/)
  assert.match(vite, /rev-parse --short=7 HEAD/)
  assert.match(leer('src/version-app.d.ts'), /declare const __VERSION_APP__: string/)
  // La forma que arma vite.config.ts, en su peor caso, no se recorta ni se
  // confunde con un token, un correo o una coordenada.
  const peorCaso = '2026-12-06 05:20 5e098d8+cambios'
  assert.ok(peorCaso.length <= MAX_VERSION)
  assert.equal(limpiarTexto(peorCaso), peorCaso)
})

function reportarCon({ deLaVariable, delBuild }) {
  const codigo = ts.transpileModule(
    leer('src/lib/reportarError.ts')
      .replace('import.meta.env.VITE_APP_VERSION', JSON.stringify(deLaVariable) ?? 'undefined')
      .replace('import.meta.env.VITE_APP_COMMIT', 'undefined'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText
  const llamadas = []
  const window = Object.assign(new EventTarget(), { location: { pathname: '/predicacion' } })
  vm.runInNewContext(codigo, {
    exports: {},
    window,
    navigator: { userAgent: 'Mozilla/5.0 (prueba)' },
    __VERSION_APP__: delBuild,
    require(nombre) {
      if (nombre === './supabase') {
        return {
          supabase: {
            auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
            rpc: async (funcion, parametros) => { llamadas.push(parametros); return { error: null, status: 204 } },
          },
        }
      }
      if (nombre === './reportarErrorNucleo') return nucleo
      throw new Error(`require inesperado: ${nombre}`)
    },
  })
  window.dispatchEvent(Object.assign(new Event('error'), { error: new Error('falló'), message: 'falló' }))
  return new Promise((listo) => setTimeout(() => listo(llamadas), 10))
}

test('los errores llevan la versión real del build, no «sin-version»', async () => {
  const [reporte] = await reportarCon({ deLaVariable: undefined, delBuild: '2026-12-06 05:20 5e098d8' })
  assert.equal(reporte.p_version_app, '2026-12-06 05:20 5e098d8')
  assert.doesNotMatch(leer('src/lib/reportarError.ts'), /'sin-version'/)
})

test('si quien publica define VITE_APP_VERSION, manda esa', async () => {
  const [reporte] = await reportarCon({ deLaVariable: 'v2.0.0', delBuild: '2026-12-06 05:20 5e098d8' })
  assert.equal(reporte.p_version_app, 'v2.0.0')
})

// --- Nada le dice «DEV», «clon» ni «base de prueba» a quien usa la app ---

function archivosDe(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name)
    if (entrada.isDirectory()) return archivosDe(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

test('ningún texto de la app nombra DEV, el clon ni la base de prueba', () => {
  const src = decodeURIComponent(new URL('src/', raiz).pathname)
  const hallazgos = []
  for (const archivo of archivosDe(src)) {
    const codigo = sinComentarios(readFileSync(archivo, 'utf8'))
    // Solo lo que está entre comillas o es texto de pantalla: los nombres de
    // variables (const DEV = …, import.meta.env.DEV) no los lee nadie.
    const textos = codigo.match(/'[^'\n]*'|`[^`]*`|"[^"\n]*"|>[^<>{}\n]+</g) ?? []
    for (const completo of textos) {
      // Lo que va dentro de ${…} es código, no texto.
      const texto = completo.replace(/\$\{[^}]*\}/g, '')
      if (/\bDEV\b|\bclon\b|base de prueba/.test(texto)) hallazgos.push(`${archivo.slice(src.length)}: ${texto.slice(0, 90)}`)
    }
  }
  assert.deepEqual(hallazgos, [])
})

test('el ingreso sin configurar no le habla de variables ni de archivos a quien entra', () => {
  const login = sinComentarios(leer('src/pages/LoginPage.tsx'))
  assert.doesNotMatch(login, /VITE_|\.env/)
  assert.match(login, /Avisale a quien la administra/)
})
