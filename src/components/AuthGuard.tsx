import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { SalirAparte } from './ConfirmarCerrarSesion'
import { Icono } from './Icono'
import '../styles/ingreso.css'

export function AuthGuard() {
  const { isApproved, isConfigured, isLoading, isAuthenticated, profile, authError, retryAuth } = useAuth()
  const location = useLocation()

  if (!isConfigured) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (isLoading) {
    return (
      <div className="auth-guard-loading" aria-busy="true">
        <span className="auth-guard-loading-mark" aria-hidden="true"><Icono nombre="pendiente" tamaño={28} /></span>
      </div>
    )
  }

  // Una sola acción: volver a intentar. «Cerrar sesión» estaba pegado al
  // lado, del mismo tamaño, y tocarlo sin querer deja afuera a quien no se
  // acuerda de la contraseña. Queda como enlace aparte y pide confirmación:
  // sacarlo del todo dejaría sin salida a una sesión que no se recupera.
  if (authError) return (
    <div className="auth-layout"><section className="auth-card ingreso-simple">
      <div className="auth-copy">
        <h2>No pudimos comprobar tu acceso</h2>
      </div>
      <div className="auth-form ingreso-paso">
        <p className="ingreso-texto" role="alert">{authError}</p>
        <button type="button" className="primary-button" onClick={retryAuth}><Icono nombre="reintentar" tamaño={18} />Volver a intentar</button>
        <SalirAparte />
      </div>
    </section></div>
  )

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!isApproved) {
    if (profile?.access_status === 'pending' && location.pathname === '/predicacion') {
      return <Outlet />
    }
    if (profile?.access_status === 'pending') {
      return <Navigate to="/predicacion" replace />
    }
    return (
      <div className="auth-layout">
        <section className="auth-card ingreso-simple">
          <div className="auth-copy">
            <p className="eyebrow">{profile?.access_status === 'inactive' ? 'Acceso suspendido' : 'Acceso pendiente'}</p>
            <h2>{profile?.access_status === 'inactive' ? 'Tu cuenta está inactiva' : 'Tu usuario espera autorización'}</h2>
            <p className="lead">
              {profile?.access_status === 'inactive'
                ? 'Hablá con un administrador si necesitás volver a entrar.'
                : profile ? 'Si tenés el código de tu grupo, andá a Predicación y ponelo: entrás al instante. Si no, un administrador tiene que autorizarte.'
                : 'Tu perfil se está preparando. Si el mensaje persiste, avisá al administrador.'}
            </p>
          </div>
          <div className="auth-form ingreso-paso">
            <button type="button" className="primary-button" onClick={retryAuth}><Icono nombre="reintentar" tamaño={18} />Comprobar de nuevo</button>
            <SalirAparte />
          </div>
        </section>
      </div>
    )
  }

  return <Outlet />
}
