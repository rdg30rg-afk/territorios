import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { RUTA_NUEVA_CONTRASENA } from '../lib/authRedirect'
import { supabase } from '../lib/supabase'
import {
  LARGO_MINIMO_CONTRASENA,
  MENSAJE_ENLACE_VENCIDO,
  decirErrorAlGuardar,
  leerLlegada,
  revisarContrasenaNueva,
} from '../lib/recuperarContrasena'
import { Icono } from '../components/Icono'
import { SimboloTerritorios } from '../components/SimboloTerritorios'
import '../styles/ingreso.css'

/**
 * «PONÉ TU CONTRASEÑA NUEVA»: a donde lleva el enlace del correo
 *
 * Vive fuera del AuthGuard: quien llega acá todavía no «entró», llega con el
 * permiso de un solo uso que trae el enlace. Supabase lee ese permiso de la
 * dirección, abre la sesión y avisa con el evento PASSWORD_RECOVERY; recién
 * ahí se muestra el formulario.
 *
 * Solo se puede cambiar la contraseña si se llegó por el enlace. Una sesión
 * abierta cualquiera no alcanza: si alcanzara, quien agarra un teléfono
 * desbloqueado podría cambiarle la contraseña al dueño.
 */

// Se lee al cargar el módulo y no en un efecto: Supabase borra el permiso de
// la dirección apenas lo procesa, y para cuando React monta ya no está.
const LLEGADA = typeof window === 'undefined'
  ? 'nada'
  : leerLlegada(window.location.hash, window.location.search)

// Recargar la página no puede dejar afuera a quien ya abrió el enlace: la
// sesión de recuperación sigue, pero la dirección ya no lo dice.
const MARCA = 'territorios:poniendo-contrasena-nueva'
const recordar = () => { try { sessionStorage.setItem(MARCA, '1') } catch { /* sin almacenamiento, sin recarga */ } }
const olvidar = () => { try { sessionStorage.removeItem(MARCA) } catch { /* nada que borrar */ } }
const recordado = () => { try { return sessionStorage.getItem(MARCA) === '1' } catch { return false } }

/**
 * Si el enlace del correo cae en otra dirección, lleva igual a esta pantalla.
 * Pasa cuando /nueva-contrasena no está entre las direcciones permitidas en
 * Supabase: el correo vuelve al inicio, la sesión se abre, y la persona
 * quedaba adentro de la app sin haber puesto nunca la contraseña nueva. Va
 * una sola vez por carga: después de guardar hay que poder salir de acá.
 */
let llevada = false
export function LlegadaDelCorreo() {
  const navegar = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (LLEGADA !== 'recuperacion' || llevada || !supabase) return
    llevada = true
    if (pathname === RUTA_NUEVA_CONTRASENA) return
    recordar()
    // Recién después de getSession: cambiar de dirección antes le borraría a
    // Supabase el permiso que todavía no terminó de leer.
    const llevar = () => navegar(RUTA_NUEVA_CONTRASENA, { replace: true })
    supabase.auth.getSession().then(llevar, llevar)
  }, [navegar, pathname])
  return null
}

type Estado = 'comprobando' | 'lista' | 'vencido' | 'guardada'

export function NuevaContrasenaPage() {
  const navegar = useNavigate()
  const [estado, setEstado] = useState<Estado>(
    !supabase || LLEGADA === 'vencido' ? 'vencido' : 'comprobando',
  )
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')
  const [aLaVista, setALaVista] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || LLEGADA === 'vencido') return
    let vivo = true
    const pasar = (siguiente: Estado) =>
      setEstado((actual) => (actual === 'comprobando' ? siguiente : actual))

    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento, sesion) => {
      if (!vivo || evento !== 'PASSWORD_RECOVERY' || !sesion) return
      recordar()
      pasar('lista')
    })

    // getSession espera a que Supabase termine de leer la dirección: si el
    // enlace servía, acá ya hay sesión aunque el evento se haya escapado.
    supabase.auth.getSession()
      .then(({ data }) => {
        if (!vivo) return
        const porEnlace = LLEGADA === 'recuperacion' || recordado()
        if (data.session && porEnlace) {
          recordar()
          pasar('lista')
        } else {
          pasar('vencido')
        }
      })
      .catch(() => { if (vivo) pasar('vencido') })

    return () => {
      vivo = false
      subscription.unsubscribe()
    }
  }, [])

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (!supabase || guardando) return
    const falta = revisarContrasenaNueva(nueva, repetida)
    if (falta) {
      setError(falta)
      return
    }
    setGuardando(true)
    setError(null)
    try {
      const { error: fallo } = await supabase.auth.updateUser({ password: nueva })
      if (fallo) {
        setError(decirErrorAlGuardar(fallo))
      } else {
        olvidar()
        setNueva('')
        setRepetida('')
        setEstado('guardada')
      }
    } catch {
      setError(decirErrorAlGuardar({ status: 0 }))
    } finally {
      setGuardando(false)
    }
  }

  const titulo =
    estado === 'guardada' ? 'Contraseña guardada'
    : estado === 'vencido' ? 'El enlace ya no sirve'
    : 'Poné tu contraseña nueva'

  return (
    <div className="auth-layout">
      <section className="auth-card ingreso-simple">
        <div className="auth-copy">
          <p className="eyebrow marca-territorios">
            <SimboloTerritorios tamaño={32} />
            Territorios
          </p>
          <h2>{titulo}</h2>
          {estado === 'lista' || estado === 'comprobando' ? (
            <p className="lead">Es la que vas a usar de ahora en adelante para entrar.</p>
          ) : null}
        </div>

        {estado === 'comprobando' ? (
          <div className="auth-form ingreso-paso" aria-busy="true">
            <p className="ingreso-texto" role="status">Comprobando el enlace…</p>
          </div>
        ) : null}

        {estado === 'vencido' ? (
          <div className="auth-form ingreso-paso">
            <p className="ingreso-texto" role="alert">{MENSAJE_ENLACE_VENCIDO}</p>
            <button
              type="button"
              className="primary-button"
              onClick={() => navegar('/login?olvide=1', { replace: true })}
            >
              Pedir otro enlace
            </button>
          </div>
        ) : null}

        {estado === 'lista' ? (
          <form className="auth-form ingreso-paso" onSubmit={guardar} noValidate>
            <label>
              Contraseña nueva
              <input
                type={aLaVista ? 'text' : 'password'}
                autoComplete="new-password"
                autoCapitalize="none"
                value={nueva}
                onChange={(evento) => setNueva(evento.target.value)}
                aria-describedby="nueva-contrasena-ayuda"
                disabled={guardando}
              />
              <small id="nueva-contrasena-ayuda" className="ingreso-ayuda">
                Al menos {LARGO_MINIMO_CONTRASENA} letras o números.
              </small>
            </label>
            <label>
              Escribila otra vez
              <input
                type={aLaVista ? 'text' : 'password'}
                autoComplete="new-password"
                autoCapitalize="none"
                value={repetida}
                onChange={(evento) => setRepetida(evento.target.value)}
                disabled={guardando}
              />
            </label>
            <label className="ingreso-casilla">
              <input
                type="checkbox"
                checked={aLaVista}
                onChange={(evento) => setALaVista(evento.target.checked)}
              />
              Ver lo que escribo
            </label>

            {error ? <div className="form-feedback error" role="alert">{error}</div> : null}

            <button type="submit" className="primary-button" disabled={guardando}>
              <Icono nombre="guardar" tamaño={18} />
              {guardando ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </form>
        ) : null}

        {estado === 'guardada' ? (
          <div className="auth-form ingreso-paso">
            <p className="ingreso-texto" role="status">
              Listo. Desde ahora entrás con tu contraseña nueva.
            </p>
            <button
              type="button"
              className="primary-button"
              onClick={() => navegar('/login', { replace: true })}
            >
              Entrar a Territorios
            </button>
          </div>
        ) : null}
      </section>
    </div>
  )
}
