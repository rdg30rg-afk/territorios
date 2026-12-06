import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DIAS_DEL_RENGLON,
  MAX_ERRORES_LEIDOS,
  agruparErrores,
  decirCuando,
  decirVeces,
  decirVersion,
  desdeHaceDias,
  renglonDeErrores,
} from '../src/lib/erroresAgrupados.ts'
import { accessLanding } from '../src/lib/access.ts'
import { crearReportero } from '../src/lib/reportarErrorNucleo.ts'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')

let proximo = 0
function fila(mensaje, creado_at, extra = {}) {
  proximo += 1
  return {
    id: `e${proximo}`,
    creado_at,
    version_app: '2026-12-06 05:20 5e098d8',
    ruta: '/predicacion',
    mensaje,
    pila: `Error: ${mensaje}\n    at f (app.js:1:1)`,
    user_agent: 'Mozilla/5.0 (Linux; Android 12)',
    ...extra,
  }
}

// --- Agrupar ---

test('una fila por mensaje, con cuántas veces y la última vez', () => {
  const grupos = agruparErrores([
    fila('No se pudo cargar el mapa', '2026-12-05T10:00:00Z'),
    fila('Otra cosa', '2026-12-04T10:00:00Z'),
    fila('No se pudo cargar el mapa', '2026-12-06T08:20:00Z'),
    fila('No se pudo cargar el mapa', '2026-12-01T08:20:00Z'),
  ])
  assert.equal(grupos.length, 2)
  assert.deepEqual(
    grupos.map((g) => [g.mensaje, g.veces, g.ultimaVez]),
    [
      ['No se pudo cargar el mapa', 3, '2026-12-06T08:20:00Z'],
      ['Otra cosa', 1, '2026-12-04T10:00:00Z'],
    ],
  )
})

test('el que pasó último va arriba, lleguen en el orden que lleguen', () => {
  const grupos = agruparErrores([
    fila('viejo', '2026-11-01T00:00:00Z'),
    fila('nuevo', '2026-12-06T00:00:00Z'),
    fila('del medio', '2026-11-20T00:00:00Z'),
  ])
  assert.deepEqual(grupos.map((g) => g.mensaje), ['nuevo', 'del medio', 'viejo'])
})

test('versiones y rutas sin repetir, la más reciente primero', () => {
  const [grupo] = agruparErrores([
    fila('falla', '2026-12-01T00:00:00Z', { version_app: 'sin-version', ruta: '/mapas' }),
    fila('falla', '2026-12-06T00:00:00Z', { version_app: '2026-12-06 05:20 5e098d8', ruta: '/predicacion' }),
    fila('falla', '2026-12-05T00:00:00Z', { version_app: '2026-12-06 05:20 5e098d8', ruta: '/mapas' }),
    fila('falla', '2026-12-04T00:00:00Z', { version_app: null, ruta: '  ' }),
  ])
  assert.deepEqual(grupo.versiones, ['2026-12-06 05:20 5e098d8', 'sin versión'])
  assert.deepEqual(grupo.rutas, ['/predicacion', '/mapas'])
})

test('la pila y el teléfono son los del aviso más reciente', () => {
  const vieja = fila('falla', '2026-12-01T00:00:00Z', { pila: 'pila vieja', user_agent: 'teléfono viejo' })
  const nueva = fila('falla', '2026-12-06T00:00:00Z', { pila: 'pila nueva', user_agent: 'teléfono nuevo' })
  const [grupo] = agruparErrores([vieja, nueva])
  assert.equal(grupo.pila, 'pila nueva')
  assert.equal(grupo.userAgent, 'teléfono nuevo')
  assert.equal(grupo.id, nueva.id)
})

test('datos vacíos no rompen: sin mensaje, sin pila, sin teléfono, fecha rara', () => {
  const grupos = agruparErrores([
    fila(null, 'no es una fecha', { pila: null, user_agent: '', ruta: null }),
    fila('   ', '2026-12-06T00:00:00Z', { pila: '  ', user_agent: null, ruta: '' }),
  ])
  assert.equal(grupos.length, 1)
  assert.equal(grupos[0].mensaje, '(sin mensaje)')
  assert.equal(grupos[0].veces, 2)
  assert.equal(grupos[0].ultimaVez, '2026-12-06T00:00:00Z')
  assert.equal(grupos[0].pila, null)
  assert.equal(grupos[0].userAgent, null)
  assert.deepEqual(grupos[0].rutas, [])
  assert.deepEqual(agruparErrores([]), [])
})

test('no cambia la lista que recibe', () => {
  const filas = [fila('a', '2026-12-01T00:00:00Z'), fila('b', '2026-12-06T00:00:00Z')]
  const copia = structuredClone(filas)
  agruparErrores(filas)
  assert.deepEqual(filas, copia)
})

// --- Cómo se dice ---

test('la fecha y la hora, en castellano y en la zona pedida', () => {
  assert.equal(decirCuando('2026-12-06T08:20:00Z', 'America/Argentina/Buenos_Aires'), '6 de diciembre de 2026, 05:20')
  // Pasada la medianoche de acá sigue siendo el día de acá, no el de UTC.
  assert.equal(decirCuando('2026-12-07T02:05:00Z', 'America/Argentina/Buenos_Aires'), '6 de diciembre de 2026, 23:05')
  assert.equal(decirCuando('2026-12-06T03:00:00Z', 'America/Argentina/Buenos_Aires'), '6 de diciembre de 2026, 00:00')
  assert.equal(decirCuando('cualquier cosa'), 'fecha desconocida')
})

test('veces y versión en palabras', () => {
  assert.equal(decirVeces(1), '1 vez')
  assert.equal(decirVeces(12), '12 veces')
  assert.equal(decirVersion('sin-version'), 'sin versión')
  assert.equal(decirVersion(null), 'sin versión')
  assert.equal(decirVersion(' 2026-12-06 05:20 5e098d8 '), '2026-12-06 05:20 5e098d8')
})

// --- El renglón del Inicio ---

test('el renglón del Inicio: con errores, sin errores y sin saber', () => {
  assert.deepEqual(renglonDeErrores(3), { texto: 'Errores de la app: 3 en los últimos 7 días', conEnlace: true })
  assert.deepEqual(renglonDeErrores(0), { texto: 'Sin errores en los últimos 7 días', conEnlace: false })
  // Si la lectura falló no se afirma nada.
  assert.equal(renglonDeErrores(null), null)
  assert.equal(renglonDeErrores(Number.NaN), null)
})

test('los 7 días se cuentan hacia atrás desde ahora', () => {
  assert.equal(DIAS_DEL_RENGLON, 7)
  assert.equal(desdeHaceDias(7, new Date('2026-12-06T12:00:00Z')), '2026-11-29T12:00:00.000Z')
})

// --- Lo que lee de la base y dónde está ---

test('la pantalla lee los últimos 200, lo más nuevo primero, y no escribe', () => {
  const pagina = leer('src/pages/ErroresPage.tsx')
  assert.equal(MAX_ERRORES_LEIDOS, 200)
  assert.match(pagina, /\.from\('errores_cliente'\)/)
  assert.match(pagina, /\.order\('creado_at', \{ ascending: false \}\)/)
  assert.match(pagina, /\.limit\(MAX_ERRORES_LEIDOS\)/)
  assert.doesNotMatch(pagina, /\.(insert|update|delete|upsert|rpc)\(/)
  // Solo administradores, con el mismo chequeo que Importación.
  assert.match(pagina, /const esAdmin = profile\?\.role === 'admin'/)
  assert.match(pagina, /Esta pantalla es solo para administradores\./)
  // Los tres estados.
  assert.match(pagina, /Cargando errores…/)
  assert.match(pagina, /No hay errores registrados/)
  assert.match(pagina, /No pudimos leer los errores\.[\s\S]*Reintentar/)
})

test('/errores está dentro del panel del administrador y no en el menú', () => {
  const app = leer('src/App.tsx')
  const dentroDelPanel = app.slice(app.indexOf('<Route element={<AdminGuard />}>'))
  assert.match(dentroDelPanel, /<Route path="errores" element=\{loadRoute\(<ErroresPage \/>\)\} \/>/)
  assert.doesNotMatch(leer('src/components/AppShell.tsx'), /errores/i)
  // Al entrar con el enlace guardado, el administrador llega; un hermano no.
  const perfil = (role) => ({ id: 'p', full_name: 'Prueba', role, access_status: 'active', driver_id: null })
  assert.equal(accessLanding(perfil('admin'), [], '/errores'), '/errores')
  assert.equal(accessLanding(perfil('viewer'), [], '/errores'), '/predicacion')
})

test('el renglón del Inicio es solo del administrador y hace una sola consulta que cuenta', () => {
  assert.match(leer('src/pages/DashboardPage.tsx'), /profile\?\.role === 'admin' \? <RenglonErrores \/> : null/)
  const renglon = leer('src/components/RenglonErrores.tsx')
  assert.equal(renglon.match(/\.from\(/g).length, 1)
  assert.match(renglon, /\.select\('id', \{ count: 'exact', head: true \}\)/)
  assert.match(renglon, /\.gte\('creado_at', desdeHaceDias\(DIAS_DEL_RENGLON\)\)/)
  assert.match(renglon, /<Link to="\/errores">Ver<\/Link>/)
})

// --- La versión llega hasta la pantalla ---

test('lo que manda el teléfono con la versión del build se lee con esa versión', async () => {
  const enviados = []
  const reportero = crearReportero({
    enviar: async (reporte) => { enviados.push(reporte); return 'ok' },
    contexto: () => ({ ruta: '/predicacion', version: '2026-12-06 05:20 5e098d8+cambios', userAgent: 'Mozilla/5.0' }),
  })
  await reportero.reportar(new Error('No se pudo cargar el mapa'))
  const [reporte] = enviados
  assert.equal(reporte.version_app, '2026-12-06 05:20 5e098d8+cambios')
  // Así queda guardado y así lo agrupa la pantalla.
  const [grupo] = agruparErrores([{
    id: 'e',
    creado_at: '2026-12-06T08:20:00Z',
    version_app: reporte.version_app,
    ruta: reporte.ruta,
    mensaje: reporte.mensaje,
    pila: reporte.pila,
    user_agent: reporte.user_agent,
  }])
  assert.deepEqual(grupo.versiones, ['2026-12-06 05:20 5e098d8+cambios'])
  // El reportero toma la constante del build; nunca escribe «sin-version».
  const cliente = leer('src/lib/reportarError.ts')
  assert.match(cliente, /\?\? __VERSION_APP__/)
  assert.match(cliente, /p_version_app: reporte\.version_app/)
  assert.match(cliente, /version: VERSION_DE_LA_APP/)
})
