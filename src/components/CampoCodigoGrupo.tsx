import { useState } from 'react'
import { normalizarCodigoGrupo } from '../lib/vistaHermano'
import { Icono } from './Icono'

type CampoCodigoGrupoProps = {
  ocupado?: boolean
  deshabilitado?: boolean
  alUnir: (codigo: string) => Promise<string | null>
}

export function CampoCodigoGrupo({
  ocupado = false,
  deshabilitado = false,
  alUnir,
}: CampoCodigoGrupoProps) {
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // El código no da acceso solo: deja el pedido esperando al superintendente
  // (migración 20261206020000). Hay que decirlo en el momento.
  const [pedido, setPedido] = useState(false)

  const enviar = async () => {
    const limpio = normalizarCodigoGrupo(codigo)
    if (limpio.length !== 6) {
      setError('El código tiene 6 letras. Fijate si lo copiaste entero.')
      return
    }
    setEnviando(true)
    setError(null)
    setPedido(false)
    const fallo = await alUnir(limpio)
    setEnviando(false)
    if (fallo) setError(fallo)
    else {
      setCodigo('')
      setPedido(true)
    }
  }

  return (
    <div className="campo-codigo-grupo">
      <label className="sub">
        Código de tu grupo
        <input
          className="boton secundario codigo-grupo"
          value={codigo}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={6}
          disabled={deshabilitado || enviando || ocupado}
          placeholder="KPMRTX"
          onChange={(evento) => {
            setCodigo(normalizarCodigoGrupo(evento.target.value))
            setError(null)
          }}
        />
      </label>
      {error ? (
        <p className="nota" role="alert">
          {error}
        </p>
      ) : null}
      {pedido && !error ? (
        <p className="nota" role="status">
          <Icono nombre="pendiente" tamaño={22} />
          <span>
            Listo, tu pedido quedó anotado. Ahora esperá la aprobación del superintendente de tu grupo: no hace
            falta que hagas nada más.
          </span>
        </p>
      ) : null}
      {/* El código no mete a nadie solo: deja el pedido y quien está a cargo
          del grupo lo aprueba. Por eso el botón dice «Pedir». */}
      <button
        type="button"
        className="boton principal"
        disabled={deshabilitado || enviando || ocupado || codigo.length !== 6}
        onClick={() => void enviar()}
      >
        <Icono nombre="grupo" tamaño={18} />
        {enviando ? 'Enviando el pedido…' : ocupado ? 'Sin conexión' : 'Pedir entrar al grupo'}
      </button>
    </div>
  )
}
