import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { recoveryRedirectUrl } from '../lib/authRedirect'
import {
  MENSAJE_ENLACE_ENVIADO,
  MENSAJE_PEDIDO_NO_SALIO,
  MENSAJE_SI_NO_LLEGA,
  pedirEnlaceDeRecuperacion,
} from '../lib/recuperarContrasena'
import { Icono } from './Icono'
import '../styles/ingreso.css'

/**
 * «OLVIDÉ MI CONTRASEÑA»: pedir el enlace
 *
 * Un solo dato y un solo botón. Acepta usuario o correo porque el ingreso
 * también: quien entra siempre con su usuario no tiene por qué acordarse de
 * con qué correo se anotó. La respuesta es la misma exista o no la cuenta
 * (las reglas están en lib/recuperarContrasena.ts).
 */
export function OlvideContrasena({
  inicial,
  alVolver,
}: {
  /** Lo que ya había escrito en «Usuario o email», para no pedirlo dos veces. */
  inicial: string
  alVolver: () => void
}) {
  const [dato, setDato] = useState(inicial)
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pedir = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviando) return
    const cliente = supabase
    if (!cliente) {
      setError(MENSAJE_PEDIDO_NO_SALIO)
      return
    }
    setEnviando(true)
    setError(null)
    const resultado = await pedirEnlaceDeRecuperacion(dato, {
      resolverUsuario: async (usuario) => {
        const { data, error: fallo } = await cliente.rpc('resolve_login_email', {
          login_identifier: usuario,
        })
        if (fallo) throw fallo
        return typeof data === 'string' && data ? data : null
      },
      mandarCorreo: async (correo) => {
        const { error: fallo } = await cliente.auth.resetPasswordForEmail(correo, {
          redirectTo: recoveryRedirectUrl(window.location.origin),
        })
        return fallo
      },
    })
    setEnviando(false)
    if (resultado.estado === 'enviado') setEnviado(true)
    else setError(resultado.mensaje)
  }

  if (enviado) {
    return (
      <div className="auth-form ingreso-paso">
        <h3 className="ingreso-titulo">Revisá tu correo</h3>
        <p className="ingreso-texto" role="status">{MENSAJE_ENLACE_ENVIADO}</p>
        <p className="ingreso-texto ingreso-aparte">{MENSAJE_SI_NO_LLEGA}</p>
        <button type="button" className="primary-button" onClick={alVolver}>
          <Icono nombre="persona" tamaño={18} />
          Volver a ingresar
        </button>
      </div>
    )
  }

  return (
    <form className="auth-form ingreso-paso" onSubmit={pedir} noValidate>
      <h3 className="ingreso-titulo">¿Olvidaste la contraseña?</h3>
      <p className="ingreso-texto">
        Escribí tu usuario o tu correo. Te mandamos un correo con un enlace para poner una
        contraseña nueva.
      </p>
      <label>
        Usuario o correo
        <input
          value={dato}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(evento) => setDato(evento.target.value)}
          disabled={enviando}
        />
      </label>

      {error ? <div className="form-feedback error" role="alert">{error}</div> : null}

      <button type="submit" className="primary-button" disabled={enviando}>
        {enviando ? 'Pidiendo el enlace…' : 'Mandarme el enlace'}
      </button>
      <button type="button" className="ingreso-enlace" disabled={enviando} onClick={alVolver}>
        Volver a ingresar
      </button>
    </form>
  )
}
