import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { recoveryRedirectUrl, RUTA_NUEVA_CONTRASENA } from '../src/lib/authRedirect.ts'
import {
  MENSAJE_ENLACE_ENVIADO,
  MENSAJE_ENLACE_VENCIDO,
  MENSAJE_SI_NO_LLEGA,
  decirErrorAlGuardar,
  esFallaDeConexion,
  leerLlegada,
  pedirEnlaceDeRecuperacion,
  revisarContrasenaNueva,
} from '../src/lib/recuperarContrasena.ts'

const root = new URL('..', import.meta.url)
const leer = (ruta) => readFile(new URL(ruta, root), 'utf8')
const [login, olvide, pagina, app] = await Promise.all([
  leer('src/pages/LoginPage.tsx'),
  leer('src/components/OlvideContrasena.tsx'),
  leer('src/pages/NuevaContrasenaPage.tsx'),
  leer('src/App.tsx'),
])

function pasos({ correoDelUsuario = 'juan@ejemplo.com', error = null, falla = false } = {}) {
  const llamadas = []
  return {
    llamadas,
    resolverUsuario: async (usuario) => {
      llamadas.push(['resolver', usuario])
      if (falla) throw new Error('Failed to fetch')
      return correoDelUsuario
    },
    mandarCorreo: async (correo) => {
      llamadas.push(['mandar', correo])
      return error
    },
  }
}

test('el enlace del correo vuelve a /nueva-contrasena del sitio real', () => {
  assert.equal(RUTA_NUEVA_CONTRASENA, '/nueva-contrasena')
  assert.equal(
    recoveryRedirectUrl('https://congregacion.estracom.com.ar/login'),
    'https://congregacion.estracom.com.ar/nueva-contrasena',
  )
  assert.equal(recoveryRedirectUrl('http://127.0.0.1:5173/'), 'http://127.0.0.1:5173/nueva-contrasena')
  // Una vista previa o un alias no pueden quedar dentro del correo.
  assert.equal(
    recoveryRedirectUrl('https://preview.example.com/login'),
    'https://congregacion.estracom.com.ar/nueva-contrasena',
  )
})

test('con un correo pide el enlace a ese correo, sin pasar por el usuario', async () => {
  const p = pasos()
  assert.deepEqual(await pedirEnlaceDeRecuperacion('  ana@ejemplo.com ', p), { estado: 'enviado' })
  assert.deepEqual(p.llamadas, [['mandar', 'ana@ejemplo.com']])
})

test('con un usuario lo traduce a su correo y pide el enlace', async () => {
  const p = pasos()
  assert.deepEqual(await pedirEnlaceDeRecuperacion('juanp', p), { estado: 'enviado' })
  assert.deepEqual(p.llamadas, [['resolver', 'juanp'], ['mandar', 'juan@ejemplo.com']])
})

test('la respuesta es la misma exista o no la cuenta', async () => {
  const existe = await pedirEnlaceDeRecuperacion('juanp', pasos())
  const noExiste = pasos({ correoDelUsuario: null })
  assert.deepEqual(await pedirEnlaceDeRecuperacion('nadie', noExiste), existe)
  // Sin cuenta no se manda nada, pero la persona ve lo mismo.
  assert.deepEqual(noExiste.llamadas, [['resolver', 'nadie']])
  // Un rechazo que depende de la cuenta (correo desconocido, «ya pediste uno
  // hace un minuto») tampoco se distingue.
  for (const error of [
    { status: 400, message: 'User not found' },
    { status: 429, message: 'For security purposes, you can only request this after 52 seconds.' },
    { status: 429, message: 'email rate limit exceeded' },
  ]) {
    assert.deepEqual(await pedirEnlaceDeRecuperacion('ana@ejemplo.com', pasos({ error })), existe)
  }
})

test('solo dice «no salió» cuando falla la conexión o el servidor', async () => {
  const sinRed = await pedirEnlaceDeRecuperacion('ana@ejemplo.com', pasos({
    error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 },
  }))
  assert.equal(sinRed.estado, 'no_salio')
  assert.match(sinRed.mensaje, /Revisá la conexión/)
  assert.equal((await pedirEnlaceDeRecuperacion('ana@ejemplo.com', pasos({ error: { status: 503 } }))).estado, 'no_salio')
  assert.equal((await pedirEnlaceDeRecuperacion('juanp', pasos({ falla: true }))).estado, 'no_salio')
  assert.equal(esFallaDeConexion(null), false)
  assert.equal(esFallaDeConexion({ status: 400, message: 'User not found' }), false)
})

test('lo que falta se dice antes de llamar a nadie', async () => {
  const p = pasos()
  const vacio = await pedirEnlaceDeRecuperacion('   ', p)
  assert.equal(vacio.estado, 'revisar')
  assert.match(vacio.mensaje, /usuario o tu correo/)
  const incompleto = await pedirEnlaceDeRecuperacion('ana@', p)
  assert.equal(incompleto.estado, 'revisar')
  assert.match(incompleto.mensaje, /no está completo/)
  assert.deepEqual(p.llamadas, [])
})

test('el mensaje no promete un correo que quizá no llega y dice a quién pedirle', () => {
  assert.match(MENSAJE_ENLACE_ENVIADO, /^Si hay una cuenta/)
  assert.match(MENSAJE_SI_NO_LLEGA, /Pedile a tu superintendente que te ponga una contraseña nueva/)
  assert.match(olvide, /MENSAJE_ENLACE_ENVIADO/)
  assert.match(olvide, /MENSAJE_SI_NO_LLEGA/)
})

test('la llegada se lee de la dirección: enlace bueno, vencido o nada', () => {
  assert.equal(leerLlegada('#access_token=abc&refresh_token=def&type=recovery', ''), 'recuperacion')
  assert.equal(leerLlegada('', '?type=recovery&code=abc'), 'recuperacion')
  assert.equal(
    leerLlegada('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', ''),
    'vencido',
  )
  assert.equal(leerLlegada('', ''), 'nada')
  assert.equal(leerLlegada('#access_token=abc&type=signup', ''), 'nada')
})

test('la contraseña nueva: al menos 6 y escrita igual las dos veces', () => {
  assert.match(revisarContrasenaNueva('12345', '12345'), /al menos 6/)
  assert.match(revisarContrasenaNueva('secreta1', 'secreta2'), /no son iguales/)
  assert.equal(revisarContrasenaNueva('secreta1', 'secreta1'), null)
})

test('los rechazos al guardar se dicen en castellano y con salida', () => {
  assert.match(
    decirErrorAlGuardar({ status: 422, message: 'New password should be different from the old password.' }),
    /ya tenías/,
  )
  assert.match(decirErrorAlGuardar({ status: 422, message: 'Password should be at least 6 characters.' }), /al menos 6/)
  assert.equal(decirErrorAlGuardar({ status: 403, message: 'Auth session missing!' }), MENSAJE_ENLACE_VENCIDO)
  assert.match(decirErrorAlGuardar({ status: 0, message: 'Failed to fetch' }), /Revisá la conexión/)
  assert.match(decirErrorAlGuardar({ status: 400, message: 'otra cosa' }), /Volvé a intentar/)
  assert.doesNotMatch(decirErrorAlGuardar({ status: 400, message: 'otra cosa' }), /otra cosa/)
})

test('el ingreso ofrece «Olvidé mi contraseña» y ya no promete un enlace que no existe', () => {
  assert.match(login, /Olvidé mi contraseña/)
  assert.match(login, /<OlvideContrasena/)
  assert.doesNotMatch(login, /pedí un enlace de recuperación/)
  // «Usuario no encontrado» delata quién tiene cuenta: se dice igual que una
  // contraseña equivocada.
  assert.match(login, /normalizedError\.includes\('usuario no encontrado'\)/)
  // La ayuda del largo va solo donde se crea la contraseña, no al ingresar.
  assert.equal(login.match(/Mínimo 6 caracteres/g)?.length, 1)
  assert.doesNotMatch(login, /Minimo 6 caracteres/)
  const ingreso = login.slice(login.indexOf('autoComplete="current-password"'), login.indexOf('Olvidé mi contraseña'))
  assert.doesNotMatch(ingreso, /placeholder|minLength/)
})

test('pedir el enlace usa Supabase Auth con la dirección de retorno', () => {
  assert.match(olvide, /resetPasswordForEmail\(correo, \{\s*redirectTo: recoveryRedirectUrl\(window\.location\.origin\),?\s*\}\)/)
  assert.match(olvide, /rpc\('resolve_login_email'/)
})

test('la pantalla de la contraseña nueva atiende PASSWORD_RECOVERY y guarda con updateUser', () => {
  assert.match(pagina, /evento !== 'PASSWORD_RECOVERY'/)
  assert.match(pagina, /auth\.updateUser\(\{ password: nueva \}\)/)
  // Una sesión abierta cualquiera no alcanza para cambiar la contraseña.
  assert.match(pagina, /data\.session && porEnlace/)
  assert.match(pagina, /Pedir otro enlace/)
  assert.match(pagina, /\/login\?olvide=1/)
  // Está fuera del AuthGuard y no se carga en diferido.
  assert.match(app, /^import \{ LlegadaDelCorreo, NuevaContrasenaPage \} from '\.\/pages\/NuevaContrasenaPage'$/m)
  assert.ok(
    app.indexOf('path={RUTA_NUEVA_CONTRASENA}') < app.indexOf('<Route element={<AuthGuard />}>'),
    'la ruta tiene que estar antes y fuera del AuthGuard',
  )
})

test('si el enlace cae en otra dirección, igual se llega a la contraseña nueva', () => {
  // Supabase vuelve al inicio cuando /nueva-contrasena no está permitida: sin
  // esto la persona quedaba adentro sin haber cambiado la contraseña.
  assert.match(app, /<LlegadaDelCorreo \/>/)
  const llegada = pagina.slice(pagina.indexOf('export function LlegadaDelCorreo'), pagina.indexOf('type Estado'))
  assert.match(llegada, /LLEGADA !== 'recuperacion' \|\| llevada/)
  // Primero Supabase termina de leer el permiso; recién después se navega.
  assert.match(llegada, /auth\.getSession\(\)\.then\(llevar, llevar\)/)
  assert.doesNotMatch(llegada.replace(/const llevar = .*\n/, ''), /navegar\(/)
})

test('pedir otro enlace no rebota a quien ya tiene la sesión abierta', () => {
  assert.match(login, /isAuthenticated && !isLoading && mode !== 'olvide'/)
  assert.match(login, /get\('olvide'\) === '1' \? 'olvide' : 'login'/)
})
