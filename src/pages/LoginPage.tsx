import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { accessLanding } from '../lib/access'
import {
  LARGO_DEL_CODIGO, LARGO_MINIMO_DE_CLAVE, PASOS_DE_REGISTRO, errorDeRegistro, faltaEnElPaso, finDeRegistro,
  leerFinDeRegistro, sugerirUsuario, type FinDeRegistro, type FinGuardado, type PasoRegistro,
} from '../lib/registro'
import { normalizarCodigoGrupo } from '../lib/vistaHermano'
import { nombreDeTamanio, tamanioGuardado } from '../lib/vistaHermanoSalidas'
import { Icono } from '../components/Icono'
import { OlvideContrasena } from '../components/OlvideContrasena'
import { ChispasDelPin, ManoDelPin, PinCompanero, PinMarca } from '../components/PinCompanero'
import '../styles/vista-hermano.css'
import '../styles/bienvenida.css'
import '../styles/ingreso.css'
import '../styles/entrada.css'

/**
 * LA PUERTA DE LA APP
 *
 * Tres cosas se hacen acá, cada una en su pantalla:
 *   - Entrar: usuario y contraseña, con el pin que recibe.
 *   - Crear la cuenta: cuatro preguntas, de a una por pantalla, y al final
 *     «lo que sigue» dicho en pasos (confirmar el correo, que el
 *     superintendente apruebe).
 *   - Recuperar la contraseña.
 *
 * Usa la letra, los colores y las reglas de la vista del hermano: texto de
 * 16 px o más, 56 px lo que se toca, y nada que se entienda solo por el color.
 */

// La misma clave que usa la vista del hermano: quien agrandó la letra adentro
// la encuentra grande también acá.
const TAMANIO_GUARDADO = 'vh-tamanio-del-texto'
// Lo que se muestra al terminar de crear la cuenta, mientras dure la pestaña.
const FIN_GUARDADO = 'entrada:fin'

const finGuardado = (busqueda: string): FinGuardado | null => {
  // Quien llega por un enlace del correo viene a otra cosa.
  if (/[?&](confirmado|olvide)=1/.test(busqueda)) return null
  try { return leerFinDeRegistro(sessionStorage.getItem(FIN_GUARDADO)) } catch { return null }
}
const guardarFin = (fin: FinGuardado | null) => {
  try {
    if (fin) sessionStorage.setItem(FIN_GUARDADO, JSON.stringify(fin))
    else sessionStorage.removeItem(FIN_GUARDADO)
  } catch { /* sin almacenamiento, la pantalla igual se muestra */ }
}

const getFriendlyAuthError = (error: string | null) => {
  if (!error) {
    return null
  }

  const normalizedError = error.toLowerCase()

  if (normalizedError.includes('email not confirmed')) {
    return 'Todavía falta confirmar el email. Abrí el correo de Territorios y tocá “Confirmar email”.'
  }

  if (normalizedError.includes('email rate limit exceeded')) {
    return 'Se alcanzó el límite temporal de correos. El administrador debe reenviar la confirmación cuando el correo del dominio esté configurado.'
  }

  // «Usuario no encontrado» y «contraseña equivocada» se dicen igual: si se
  // distinguieran, probando nombres se sabría quién tiene cuenta. Y la salida
  // que se nombra existe: el botón está justo abajo.
  if (
    normalizedError.includes('invalid login credentials') ||
    normalizedError.includes('usuario no encontrado')
  ) {
    return 'El usuario o la contraseña no coinciden. Revisá lo que escribiste. Si no te acordás de la contraseña, tocá «Olvidé mi contraseña».'
  }

  return error
}

/** Qué se le dice al terminar, según cómo quedó la cuenta. */
const CIERRES: Record<FinDeRegistro, { saludo: string; titulo: string; detalle: string; pasos: string[] }> = {
  grupo: {
    saludo: 'Listo',
    titulo: 'Cuenta creada.',
    detalle: 'Tu pedido para entrar al grupo quedó anotado: falta que el superintendente de tu grupo lo apruebe.',
    pasos: ['El superintendente de tu grupo te aprueba.', 'Entrás con tu usuario y tu contraseña.'],
  },
  lista: {
    saludo: 'Listo',
    titulo: 'Cuenta creada.',
    detalle: 'Ya podés ingresar con tu usuario y contraseña.',
    pasos: [
      'Entrá con tu usuario y tu contraseña.',
      'Adentro, poné el código de tu grupo. Te lo pasa el superintendente.',
      'El superintendente te aprueba y ya ves todo lo de tu grupo.',
    ],
  },
  correo: {
    saludo: 'Ya casi',
    titulo: 'Mirá tu correo.',
    detalle: 'Te enviamos un email para confirmar la cuenta. Sin ese paso no se puede entrar.',
    pasos: ['Abrí el correo de Territorios.', 'Tocá «Confirmar email».', 'Volvé acá y entrá con tu usuario y tu contraseña.'],
  },
  'codigo-malo': {
    saludo: 'Listo',
    titulo: 'Cuenta creada.',
    detalle: 'Eso sí: el código que pusiste no es de ningún grupo. No pasa nada, lo ponés después.',
    pasos: [
      'Pedile el código al superintendente de tu grupo.',
      'Entrá con tu usuario y tu contraseña.',
      'Adentro, en «Hoy», poné el código.',
    ],
  },
}

function Aviso({ tipo, children }: { tipo: 'error' | 'bien'; children: ReactNode }) {
  return (
    <div className={`entrada-aviso ${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      <Icono nombre={tipo === 'error' ? 'error' : 'completo'} tamaño={22} />
      <span>{children}</span>
    </div>
  )
}

function Puntos({ actual }: { actual: number }) {
  return (
    <div className="bv-puntos" role="img" aria-label={`Paso ${actual} de ${PASOS_DE_REGISTRO}`}>
      {Array.from({ length: PASOS_DE_REGISTRO }, (_, i) => (
        <i key={i} className={i + 1 === actual ? 'on' : undefined} />
      ))}
    </div>
  )
}

/** «Ver lo que escribo»: toda la fila se toca, no solo el cuadradito. */
function VerLoQueEscribo({ marcado, alCambiar }: { marcado: boolean; alCambiar: (ver: boolean) => void }) {
  return (
    <label className="entrada-casilla">
      <input type="checkbox" checked={marcado} onChange={(event) => alCambiar(event.target.checked)} />
      Ver lo que escribo
    </label>
  )
}

export function LoginPage() {
  const { isConfigured, isAuthenticated, isLoading, signIn, signUp, profile, moduleAccess } = useAuth()
  const location = useLocation()
  // `?olvide=1` abre directo el pedido del enlace: ahí manda la pantalla de
  // la contraseña nueva cuando el enlace del correo ya venció.
  const [fin, setFin] = useState<FinGuardado | null>(() => finGuardado(location.search))
  const [mode, setMode] = useState<'login' | 'register' | 'olvide'>(() => {
    // Con un final guardado (que nunca convive con `?olvide=1`) se vuelve a él.
    if (fin) return 'register'
    return new URLSearchParams(location.search).get('olvide') === '1' ? 'olvide' : 'login'
  })
  const [login, setLogin] = useState(() => fin?.usuario ?? '')
  const [password, setPassword] = useState('')
  const [verClave, setVerClave] = useState(false)
  // Mientras se escribe la contraseña sin verla, el pin no mira.
  const [claveEnFoco, setClaveEnFoco] = useState(false)
  const noMira = claveEnFoco && !verClave
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  // El usuario se sugiere a partir del nombre hasta que la persona lo cambia.
  const [usuarioPropio, setUsuarioPropio] = useState(false)
  const [email, setEmail] = useState('')
  const [groupCode, setGroupCode] = useState('')
  const [paso, setPaso] = useState<PasoRegistro>(1)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(() =>
    new URLSearchParams(location.search).get('confirmado') === '1'
      ? 'Email confirmado. Ya podés ingresar con tu usuario y contraseña.'
      : null,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Lo último que le pasó al pin: se asomó a una pregunta nueva o vio un error.
  // Mientras no pasa nada, cada pantalla tiene su gesto de entrada.
  const [reaccion, setReaccion] = useState<{ gesto: 'asoma' | 'niega'; n: number } | null>(null)
  // Mientras vuelve a asomar todavía no se tapa los ojos: las manos esperan a la cabeza.
  const [asomando, setAsomando] = useState(false)
  const finDeAsomar = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(finDeAsomar.current), [])
  const reaccionar = (gesto: 'asoma' | 'niega') => {
    setReaccion((antes) => ({ gesto, n: (antes?.n ?? 0) + 1 }))
    if (gesto === 'asoma') {
      setAsomando(true)
      window.clearTimeout(finDeAsomar.current)
      finDeAsomar.current = window.setTimeout(() => setAsomando(false), 780)
    }
  }
  /** Muestra un error y el pin lo acusa. */
  const fallar = (texto: string | null) => {
    setError(texto)
    if (texto) reaccionar('niega')
  }
  const [letra] = useState(() => {
    try { return tamanioGuardado(localStorage.getItem(TAMANIO_GUARDADO)) } catch { return 1 }
  })

  const redirectTo = accessLanding(profile, moduleAccess, location.state?.from?.pathname)

  // Pedir el enlace no exige estar afuera: quien llega con un enlace vencido
  // puede tener la sesión abierta en este teléfono y aun así no saber su
  // contraseña. Si acá lo rebotáramos a la app, no tendría cómo pedir otro.
  if (isAuthenticated && !isLoading && mode !== 'olvide') {
    return <Navigate to={redirectTo} replace />
  }

  const irA = (modo: 'login' | 'register' | 'olvide') => {
    setMode(modo)
    setError(null)
    setReaccion(null)
    setVerClave(false)
    if (modo !== 'login') setMessage(null)
    setFin(null)
    guardarFin(null)
    if (modo === 'register') {
      setPaso(1)
      setPassword('')
    }
    window.scrollTo(0, 0)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setIsSubmitting(true)

    try {
      const result = await signIn(login, password)
      fallar(getFriendlyAuthError(result.error))
    } catch {
      fallar('No pudimos ingresar. Revisá la conexión y volvé a intentar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const datos = { nombre: fullName, correo: email, usuario: username, clave: password, codigo: groupCode }

  const crearCuenta = async () => {
    setError(null)
    setIsSubmitting(true)

    try {
      const result = await signUp(fullName, email, password, username, groupCode)
      if (result.error && !result.cuentaCreada) {
        // Cada error vuelve al paso donde se arregla.
        const donde = errorDeRegistro(result.error)
        setPaso(donde.paso)
        fallar(donde.texto ?? getFriendlyAuthError(result.error))
        return
      }
      const tipo = finDeRegistro(result)
      const usuario = username.trim() || email.trim()
      const cierre: FinGuardado = {
        tipo,
        usuario,
        nombre: fullName.trim().split(/\s+/)[0] ?? '',
        // El código solo se anota si la cuenta quedó abierta en el momento.
        // Si no, se lo recordamos para que lo ponga adentro.
        codigo: tipo === 'correo' ? groupCode.trim() : '',
      }
      setFin(cierre)
      // Con el grupo ya anotado la sesión queda abierta y se entra derecho.
      if (tipo !== 'grupo') guardarFin(cierre)
      setLogin(usuario)
      setFullName('')
      setUsername('')
      setUsuarioPropio(false)
      setEmail('')
      setPassword('')
      setGroupCode('')
      window.scrollTo(0, 0)
    } catch {
      fallar('No pudimos confirmar el envío. Revisá la conexión antes de volver a intentar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const seguir = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    const falta = faltaEnElPaso(paso, datos)
    if (falta) {
      fallar(falta)
      return
    }
    setError(null)
    if (paso === 1 && !usuarioPropio) setUsername(sugerirUsuario(fullName))
    if (paso < PASOS_DE_REGISTRO) {
      setPaso((paso + 1) as PasoRegistro)
      reaccionar('asoma')
      setVerClave(false)
      window.scrollTo(0, 0)
      return
    }
    void crearCuenta()
  }

  const volver = () => {
    setError(null)
    if (paso === 1) irA('login')
    else {
      setPaso((paso - 1) as PasoRegistro)
      reaccionar('asoma')
    }
  }

  const escala = { ['--step' as string]: letra.toFixed(2) } as CSSProperties
  const pantalla = (clase: string, hijos: ReactNode) => (
    <div className={`vh entrada ${clase}`} style={escala} data-texto={nombreDeTamanio(letra)}>
      <div className="entrada-columna">{hijos}</div>
    </div>
  )
  const cabecera = (alVolver?: () => void) => (
    <header className="bv-cab">
      <span className="bv-marca">
        <PinMarca />
        Territorios
      </span>
      {alVolver && (
        <button type="button" className="bv-volver" disabled={isSubmitting} onClick={alVolver}>
          Volver
        </button>
      )}
    </header>
  )
  // Qué variables faltan le sirve a quien publica, no a quien entra: eso
  // está en el README. Acá va qué pasa y a quién avisarle.
  const sinConexion = (
    <Aviso tipo="error">La app todavía no está conectada y no se puede ingresar. Avisale a quien la administra.</Aviso>
  )

  // ------------------------------------------------ recuperar la contraseña
  if (mode === 'olvide') {
    return pantalla(
      'entrada-olvide',
      <>
        {cabecera()}
        <main className="entrada-cuerpo">
          <div className="entrada-tarjeta">
            <PinCompanero className="entrada-asoma" pose="asoma" ancho={132} sonrisa={1.05} gesto="asoma" />
            <div className="entrada-tarjeta-cuerpo">
              {isConfigured ? (
                <OlvideContrasena inicial={login} alVolver={() => irA('login')} />
              ) : (
                sinConexion
              )}
            </div>
            <ManoDelPin className="entrada-mano uno" />
            <ManoDelPin className="entrada-mano dos" />
          </div>
        </main>
      </>,
    )
  }

  // ------------------------------------------------ crear la cuenta: el final
  if (mode === 'register' && fin) {
    const cierre = CIERRES[fin.tipo]
    const pasos = fin.codigo
      ? [...cierre.pasos, `Adentro, poné el código de tu grupo: ${fin.codigo}.`]
      : cierre.pasos
    return pantalla(
      'entrada-fin',
      <>
        {cabecera()}
        <main className="entrada-cuerpo">
          <PinCompanero className="entrada-feliz" ancho={128} suelo="lima" sonrisa={1.3} mirada={[4, -12]} gesto="festeja" />
          <h1 className="bv-titulo">
            {cierre.saludo}{fin.nombre ? `, ${fin.nombre}` : ''}.
            {' '}
            <br />
            <span className="bv-pildora lima">
              {cierre.titulo}
              <ChispasDelPin abajo />
            </span>
          </h1>
          <p className="bv-sub" role="status">{cierre.detalle}</p>
          <h2 className="entrada-sigue">Lo que sigue</h2>
          <ol className="bv-lista entrada-lista">
            {pasos.map((texto, i) => (
              <li key={texto}>
                <span className="bv-numero" aria-hidden="true">{i + 1}</span>
                <b>{texto}</b>
              </li>
            ))}
          </ol>
          <button type="button" className="bv-boton" onClick={() => irA('login')}>
            Ir a ingresar
            <Icono nombre="siguiente" tamaño={24} />
          </button>
        </main>
      </>,
    )
  }

  // ------------------------------------------------ crear la cuenta: los pasos
  if (mode === 'register') {
    return pantalla(
      'entrada-registro',
      <>
        {cabecera(volver)}
        <main className="entrada-cuerpo">
          {!isConfigured ? (
            sinConexion
          ) : (
            <form className="entrada-paso" onSubmit={seguir} noValidate>
              {paso === 1 && (
                <>
                  <h1 className="bv-titulo">
                    ¿Cómo te
                    {' '}
                    <br />
                    <span className="bv-pildora lima">
                      llamás?
                      <ChispasDelPin abajo />
                    </span>
                  </h1>
                  <p className="bv-sub">Poné tu nombre y tu apellido, como te conocen los hermanos.</p>
                </>
              )}
              {paso === 2 && (
                <>
                  <h1 className="bv-titulo">
                    ¿Cuál es tu
                    {' '}
                    <br />
                    <span className="bv-pildora lima">
                      correo?
                      <ChispasDelPin abajo />
                    </span>
                  </h1>
                  <p className="bv-sub">Ahí te avisamos de tu cuenta. También sirve si un día te olvidás la contraseña.</p>
                </>
              )}
              {paso === 3 && (
                <>
                  <h1 className="bv-titulo">
                    ¿Con qué vas a
                    {' '}
                    <br />
                    <span className="bv-pildora lima">
                      entrar?
                      <ChispasDelPin abajo />
                    </span>
                  </h1>
                  <p className="bv-sub">Con este usuario y esta contraseña entrás siempre. Anotalos en un papel.</p>
                </>
              )}
              {paso === 4 && (
                <>
                  <h1 className="bv-titulo">
                    ¿Tenés el código
                    {' '}
                    <br />
                    <span className="bv-pildora lima">
                      del grupo?
                      <ChispasDelPin abajo />
                    </span>
                  </h1>
                  <p className="bv-sub">Son {LARGO_DEL_CODIGO} letras o números. Te lo pasa el superintendente de tu grupo.</p>
                </>
              )}

              <div className="entrada-tarjeta" data-tapa={paso === 3 && noMira && !asomando ? '' : undefined}>
                <PinCompanero
                  className="entrada-asoma"
                  pose="asoma"
                  ancho={132}
                  gafas={paso === 3}
                  mirada={paso === 3 ? [-4, 12] : [-9, -11]}
                  gesto={reaccion?.gesto ?? 'asoma'}
                  gestoClave={reaccion?.n ?? 0}
                />
                <div className="entrada-tarjeta-cuerpo" key={paso}>
                  {paso === 1 && (
                    <label className="entrada-campo">
                      Nombre y apellido
                      <input
                        value={fullName}
                        autoComplete="name"
                        autoCapitalize="words"
                        enterKeyHint="next"
                        autoFocus
                        onChange={(event) => setFullName(event.target.value)}
                        placeholder="Ej. Juan Pérez"
                      />
                    </label>
                  )}
                  {paso === 2 && (
                    <label className="entrada-campo">
                      Tu correo (email)
                      <input
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        enterKeyHint="next"
                        autoFocus
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="nombre@gmail.com"
                      />
                    </label>
                  )}
                  {paso === 3 && (
                    <>
                      <label className="entrada-campo">
                        Usuario
                        <input
                          value={username}
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          onChange={(event) => {
                            setUsuarioPropio(true)
                            setUsername(event.target.value)
                          }}
                          placeholder="Ej. jperez"
                        />
                        <small>Va todo junto. Lo podés cambiar.</small>
                      </label>
                      <label className="entrada-campo">
                        Contraseña
                        <input
                          type={verClave ? 'text' : 'password'}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          enterKeyHint="next"
                          autoFocus
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          onFocus={() => setClaveEnFoco(true)}
                          onBlur={() => setClaveEnFoco(false)}
                          placeholder="Mínimo 6 caracteres"
                          minLength={LARGO_MINIMO_DE_CLAVE}
                        />
                        <small>Con {LARGO_MINIMO_DE_CLAVE} letras o números, o más.</small>
                      </label>
                      <VerLoQueEscribo marcado={verClave} alCambiar={setVerClave} />
                    </>
                  )}
                  {paso === 4 && (
                    <label className="entrada-campo">
                      Código de tu grupo
                      <input
                        className="entrada-codigo"
                        value={groupCode}
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        enterKeyHint="done"
                        maxLength={LARGO_DEL_CODIGO}
                        onChange={(event) => setGroupCode(normalizarCodigoGrupo(event.target.value))}
                      />
                      <small>Si no lo tenés, dejalo vacío: lo ponés después, adentro.</small>
                    </label>
                  )}
                </div>
                <ManoDelPin className="entrada-mano uno" />
                <ManoDelPin className="entrada-mano dos" />
              </div>

              {error ? <Aviso tipo="error">{error}</Aviso> : null}

              <div className="entrada-pie">
                <Puntos actual={paso} />
                <button type="submit" className="bv-boton" disabled={isSubmitting || isLoading}>
                  {paso < PASOS_DE_REGISTRO ? 'Seguir' : isSubmitting ? 'Creando tu cuenta…' : 'Crear mi cuenta'}
                  <Icono nombre={paso < PASOS_DE_REGISTRO ? 'siguiente' : 'tilde'} tamaño={24} />
                </button>
                {paso === PASOS_DE_REGISTRO && (
                  <p className="bv-nota entrada-despues">Después, el superintendente de tu grupo te aprueba.</p>
                )}
              </div>
            </form>
          )}
        </main>
      </>,
    )
  }

  // ------------------------------------------------ entrar
  return pantalla(
    'entrada-ingreso',
    <>
      <header className="entrada-heroe">
        <span className="bv-marca">
          <PinMarca />
          Territorios
        </span>
        <h1 className="bv-titulo grande">
          Entrá a tu
          {' '}
          <br />
          <span className="bv-pildora tinta">
            cuenta.
            <ChispasDelPin abajo />
          </span>
        </h1>
        <PinCompanero
          className="entrada-pin"
          ancho={132}
          sonrisa={1.12}
          gesto={reaccion?.gesto === 'niega' ? 'niega' : 'saluda'}
          gestoClave={reaccion?.n ?? 0}
          noMira={noMira}
        />
      </header>

      <main className="entrada-hoja">
        {!isConfigured ? (
          sinConexion
        ) : (
          <>
            <form className="entrada-form" onSubmit={handleSubmit}>
              <label className="entrada-campo">
                Usuario o email
                <input
                  value={login}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => setLogin(event.target.value)}
                  required
                />
              </label>

              <label className="entrada-campo">
                Contraseña
                <input
                  type={verClave ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onFocus={() => setClaveEnFoco(true)}
                  onBlur={() => setClaveEnFoco(false)}
                  required
                />
              </label>
              <VerLoQueEscribo marcado={verClave} alCambiar={setVerClave} />

              {error ? <Aviso tipo="error">{error}</Aviso> : null}
              {message ? <Aviso tipo="bien">{message}</Aviso> : null}

              <button type="submit" className="bv-boton" disabled={isSubmitting || isLoading}>
                {isSubmitting ? 'Entrando…' : 'Ingresar'}
                <Icono nombre="siguiente" tamaño={24} />
              </button>
              <button type="button" className="ingreso-enlace" disabled={isSubmitting} onClick={() => irA('olvide')}>
                Olvidé mi contraseña
              </button>
            </form>

            <button type="button" className="entrada-nuevo" disabled={isSubmitting} onClick={() => irA('register')}>
              <span className="entrada-nuevo-texto">
                <span>¿Es tu primera vez?</span>
                <b>Crear mi cuenta</b>
              </span>
              <span className="entrada-nuevo-flecha" aria-hidden="true">
                <Icono nombre="siguiente" tamaño={24} />
              </span>
            </button>
          </>
        )}
      </main>
    </>,
  )
}
