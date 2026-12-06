import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { accessLanding } from '../lib/access'
import { normalizarCodigoGrupo } from '../lib/vistaHermano'
import { Icono } from '../components/Icono'
import { OlvideContrasena } from '../components/OlvideContrasena'
import { SimboloTerritorios } from '../components/SimboloTerritorios'
import '../styles/ingreso.css'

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

export function LoginPage() {
  const { isConfigured, isAuthenticated, isLoading, signIn, signUp, profile, moduleAccess } = useAuth()
  const location = useLocation()
  // `?olvide=1` abre directo el pedido del enlace: ahí manda la pantalla de
  // la contraseña nueva cuando el enlace del correo ya venció.
  const [mode, setMode] = useState<'login' | 'register' | 'olvide'>(() =>
    new URLSearchParams(location.search).get('olvide') === '1' ? 'olvide' : 'login',
  )
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [groupCode, setGroupCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(() =>
    new URLSearchParams(location.search).get('confirmado') === '1'
      ? 'Email confirmado. Ya podés ingresar con tu usuario y contraseña.'
      : null,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)

  const redirectTo = accessLanding(profile, moduleAccess, location.state?.from?.pathname)

  // Pedir el enlace no exige estar afuera: quien llega con un enlace vencido
  // puede tener la sesión abierta en este teléfono y aun así no saber su
  // contraseña. Si acá lo rebotáramos a la app, no tendría cómo pedir otro.
  if (isAuthenticated && !isLoading && mode !== 'olvide') {
    return <Navigate to={redirectTo} replace />
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setIsSubmitting(true)

    try {
      const result = await signIn(login, password)
      setError(getFriendlyAuthError(result.error))
    } catch {
      setError('No pudimos ingresar. Revisá la conexión y volvé a intentar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setIsSubmitting(true)

    try {
      const result = await signUp(fullName, email, password, username, groupCode)
      if (result.error) {
        setError(getFriendlyAuthError(result.error))
      } else if (result.joined) {
        // El código no da acceso solo: deja el pedido esperando al superintendente.
        setMessage('Cuenta creada. Tu pedido para entrar al grupo quedó anotado: falta que el superintendente de tu grupo lo apruebe.')
        setFullName('')
        setUsername('')
        setEmail('')
        setPassword('')
        setGroupCode('')
      } else if (result.confirmed) {
        setMessage('Cuenta creada. Ya podés ingresar con tu usuario y contraseña.')
        setMode('login')
        setFullName('')
        setUsername('')
        setEmail('')
        setPassword('')
        setGroupCode('')
      } else {
        setMessage('Te enviamos un email para confirmar la cuenta. Después volvé e ingresá con tu usuario y contraseña.')
        setMode('login')
        setFullName('')
        setUsername('')
        setEmail('')
        setPassword('')
        setGroupCode('')
      }
    } catch {
      setError('No pudimos confirmar el envío. Revisá la conexión antes de volver a intentar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-layout">
      <section className={mode === 'olvide' ? 'auth-card ingreso-simple' : 'auth-card'}>
        <div className="auth-copy">
          <p className="eyebrow marca-territorios">
            <SimboloTerritorios tamaño={32} />
            Territorios
          </p>
          <h2>{mode === 'olvide' ? 'Recuperá tu contraseña' : 'Entrá a tu cuenta'}</h2>
          <p className="lead">
            {mode === 'olvide'
              ? 'Te mandamos un correo para que pongas una contraseña nueva.'
              : 'Usá tu usuario o email y tu contraseña para ver el programa y tu territorio.'}
          </p>
        </div>

        {!isConfigured ? (
          // Qué variables faltan le sirve a quien publica, no a quien entra:
          // eso está en el README. Acá va qué pasa y a quién avisarle.
          <div className="status-card" role="alert">
            La app todavía no está conectada y no se puede ingresar. Avisale a quien la administra.
          </div>
        ) : mode === 'olvide' ? (
          <OlvideContrasena
            inicial={login}
            alVolver={() => {
              setMode('login')
              setError(null)
              setMessage(null)
            }}
          />
        ) : (
          <>
            <div className="auth-mode-tabs">
              <button
                type="button"
                className={mode === 'login' ? 'active' : ''}
                aria-pressed={mode === 'login'}
                disabled={isSubmitting}
                onClick={() => {
                  setMode('login')
                  setError(null)
                }}
              >
                <Icono nombre="persona" tamaño={18} />
                Ingresar
              </button>
              <button
                type="button"
                className={mode === 'register' ? 'active' : ''}
                aria-pressed={mode === 'register'}
                disabled={isSubmitting}
                onClick={() => {
                  setMode('register')
                  setError(null)
                }}
              >
                <Icono nombre="reservar" tamaño={18} />
                Solicitar acceso
              </button>
            </div>

            {mode === 'login' ? (
              <form className="auth-form" onSubmit={handleSubmit}>
                <label>
                  Usuario o email
                  <input
                    value={login}
                    autoComplete="username"
                    autoCapitalize="none"
                    onChange={(event) => setLogin(event.target.value)}
                    placeholder="usuario o nombre@ejemplo.com"
                    required
                  />
                </label>

                <label>
                  Contraseña
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>

                {error ? <div className="form-feedback error" role="alert">{error}</div> : null}
                {message ? <div className="form-feedback success" role="status">{message}</div> : null}

                <button type="submit" className="primary-button" disabled={isSubmitting || isLoading}>
                  <Icono nombre="persona" tamaño={18} />
                  {isSubmitting ? 'Procesando...' : 'Ingresar'}
                </button>
                <button
                  type="button"
                  className="ingreso-enlace"
                  disabled={isSubmitting}
                  onClick={() => {
                    setMode('olvide')
                    setError(null)
                    setMessage(null)
                  }}
                >
                  Olvidé mi contraseña
                </button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handleRegister}>
                <label>
                  Nombre completo
                  <input
                    value={fullName}
                    autoComplete="name"
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Ej. Juan Perez"
                    required
                  />
                </label>

                <label>
                  Usuario
                  <input
                    value={username}
                    autoComplete="username"
                    autoCapitalize="none"
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Ej. jperez"
                    required
                  />
                </label>

                <label>
                  Email
                  <input
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="nombre@ejemplo.com"
                    required
                  />
                </label>

                <label>
                  Contraseña
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    minLength={6}
                    required
                  />
                </label>

                <label>
                  Código de tu grupo (opcional)
                  <input
                    value={groupCode}
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={6}
                    onChange={(event) => setGroupCode(normalizarCodigoGrupo(event.target.value))}
                    placeholder="Te lo pasa el superintendente"
                  />
                </label>

                {error ? <div className="form-feedback error" role="alert">{error}</div> : null}

                <button type="submit" className="primary-button" disabled={isSubmitting || isLoading}>
                  <Icono nombre="reservar" tamaño={18} />
                  {isSubmitting ? 'Enviando...' : 'Enviar solicitud'}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  )
}
