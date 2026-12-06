import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Desplegable } from './Desplegable'
import { decirElError } from '../lib/decirElError'
import { supabase } from '../lib/supabase'
import { deliverResult, pendingResult } from '../lib/resultDelivery'
import type { ResultPayload } from '../lib/resultAttempt'
import { Icono } from './Icono'
import '../styles/resultado-salida.css'

export type SalidaResultadoEstado =
  | 'realizada'
  | 'parcial'
  | 'no_realizada'
  | 'cancelada'
  | 'sin_dato'

export type SalidaResultadoMotivo =
  | 'acceso'
  | 'edificio'
  | 'consorcio'
  | 'clima'
  | 'feriado'
  | 'sin_conductor'
  | 'sin_publicadores'
  | 'otro'

type SalidaResultadoActual = {
  resultado_id: string
  estado: SalidaResultadoEstado
  motivo: SalidaResultadoMotivo | null
  observaciones: string | null
  ocurrio_at: string | null
  informado_at: string
}

export type SalidaResultadoFormProps = {
  salidaId: string
  canReport: boolean
  canCorrect: boolean
  /** Si quien informó puede corregir su propio informe (hoy la base solo deja
   *  corregir a un administrador, por eso por defecto no se ofrece). */
  canCorrectOwn?: boolean
  /** Solo para casos en que el resultado ya está decidido (p. ej. «No se
   *  realizó»). Sin valor, no viene ningún resultado elegido. */
  initialEstado?: SalidaResultadoEstado
  onDirtyChange?: (dirty: boolean) => void
  occurredAt?: string
  autoEdit?: boolean
  hideOccurredAt?: boolean
  onSaved?: () => void
}

type QueryError = {
  message?: string
  code?: string
  details?: string
}

const estadoLabels: Record<SalidaResultadoEstado, string> = {
  realizada: 'Realizada',
  parcial: 'Parcial',
  no_realizada: 'No realizada',
  cancelada: 'Cancelada',
  sin_dato: 'Sin dato',
}

const motivoOptions: Array<{ valor: SalidaResultadoMotivo; texto: string }> = [
  { valor: 'acceso', texto: 'Acceso' },
  { valor: 'edificio', texto: 'Edificio' },
  { valor: 'consorcio', texto: 'Consorcio' },
  { valor: 'clima', texto: 'Clima' },
  { valor: 'feriado', texto: 'Feriado' },
  { valor: 'sin_conductor', texto: 'Sin conductor' },
  { valor: 'sin_publicadores', texto: 'Sin publicadores' },
  { valor: 'otro', texto: 'Otro' },
]

const estadoOptions: Array<{ valor: SalidaResultadoEstado; texto: string }> = [
  { valor: 'realizada', texto: 'Realizada' },
  { valor: 'parcial', texto: 'Parcial' },
  { valor: 'no_realizada', texto: 'No realizada' },
  { valor: 'cancelada', texto: 'Cancelada' },
]

function statusClass(estado: SalidaResultadoEstado) {
  if (estado === 'realizada') return 'status-activo'
  if (estado === 'parcial' || estado === 'sin_dato') return 'status-pendiente'
  return 'status-inactivo'
}

function formatDateTime(value: string | null) {
  if (!value) return 'Sin fecha'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'

  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(date)
}

function toLocalDateTimeValue(value: string | null) {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const pad = (part: number) => String(part).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function toIsoDateTimeValue(value: string) {
  if (!value) return null

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new Error('La fecha del resultado no es válida.')
  }

  return date.toISOString()
}

function createAttemptId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  throw new Error('No se puede identificar el envío de forma segura. Abrí la app mediante HTTPS o localhost.')
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) {
    return decirElError({ message: error.message }, fallback)
  }

  if (error && typeof error === 'object') {
    return decirElError(error as QueryError, fallback)
  }

  return fallback
}

export function SalidaResultadoForm({
  salidaId,
  canReport,
  canCorrect,
  canCorrectOwn = false,
  initialEstado,
  onDirtyChange,
  occurredAt,
  autoEdit = false,
  hideOccurredAt = false,
  onSaved,
}: SalidaResultadoFormProps) {
  const client = supabase
  const attemptId = useRef<string | null>(null)
  const pendingAttempt = useRef<ResultPayload | null>(null)
  const attemptUser = useRef<string | null>(null)
  const submissionRunning = useRef(false)
  const [resultado, setResultado] = useState<SalidaResultadoActual | null>(null)
  const [estado, setEstado] = useState<SalidaResultadoEstado | ''>(initialEstado ?? '')
  const [motivo, setMotivo] = useState<SalidaResultadoMotivo | ''>('')
  const [observaciones, setObservaciones] = useState('')
  const [ocurrioAt, setOcurrioAt] = useState('')
  const [modoEdicion, setModoEdicion] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [sinLectura, setSinLectura] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const puedeCorregir = canCorrect || canCorrectOwn
  const baseline = useRef({ estado: '', motivo: '', observaciones: '' })
  // Avisa al padre si hay algo escrito que todavía no se guardó, para que
  // «Cerrar» pregunte solo cuando de verdad se pierde algo.
  const hayCambios = modoEdicion && !unconfirmed && (
    estado !== baseline.current.estado ||
    motivo !== baseline.current.motivo ||
    observaciones !== baseline.current.observaciones
  )
  useEffect(() => { onDirtyChange?.(hayCambios) }, [hayCambios, onDirtyChange])

  useEffect(() => {
    if (!unconfirmed) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [unconfirmed])

  const loadCurrentResult = useCallback(
    async (showLoading = true) => {
      if (!client) {
        setError('Todavía no está configurada la conexión con la base.')
        setIsLoading(false)
        return false
      }

      if (!salidaId) {
        setError('Falta identificar la salida que se quiere informar.')
        setIsLoading(false)
        return false
      }

      if (showLoading) setIsLoading(true)
      setHasLoaded(false)
      setSinLectura(false)

      try {
        const recovered = await pendingResult(salidaId)
        const pending = recovered.payload
        attemptUser.current = recovered.userId
        const { data, error: loadError } = await client
          .from('salida_resultado_actual')
          .select('resultado_id, estado, motivo, observaciones, ocurrio_at, informado_at')
          .eq('salida_id', salidaId)
          .maybeSingle()

        if (loadError) {
          setError(errorMessage(loadError, 'No se pudo cargar el resultado de la salida.'))
          setIsLoading(false)
          return false
        }

        const currentResult = (data as SalidaResultadoActual | null) ?? null
        setResultado(currentResult)
        setHasLoaded(true)
        pendingAttempt.current = pending
        const startEstado = (pending?.p_estado ?? (currentResult?.estado === 'sin_dato' ? undefined : currentResult?.estado) ?? initialEstado ?? '') as SalidaResultadoEstado | ''
        const startMotivo = (pending ? pending.p_motivo ?? '' : currentResult?.motivo ?? '') as SalidaResultadoMotivo | ''
        const startObs = pending ? pending.p_observaciones ?? '' : currentResult?.observaciones ?? ''
        baseline.current = { estado: startEstado, motivo: startMotivo, observaciones: startObs }
        setEstado(startEstado)
        setMotivo(startMotivo)
        setObservaciones(startObs)
        setOcurrioAt(toLocalDateTimeValue(pending ? pending.p_ocurrio_at : currentResult?.ocurrio_at ?? occurredAt ?? null))
        setModoEdicion(Boolean(pending) || Boolean(autoEdit && (!currentResult || puedeCorregir)))
        attemptId.current = pending?.p_id ?? null
        setUnconfirmed(Boolean(pending))
        if (pending) setMessage('Hay un envío conservado en este dispositivo sin confirmación. Reintentá el mismo envío para comprobarlo sin duplicarlo.')
        setError(null)
        setIsLoading(false)
        return true
      } catch (caught) {
        setError(errorMessage(caught, 'No se pudo cargar el resultado de la salida.'))
        setIsLoading(false)
        return false
      }
    },
    [autoEdit, puedeCorregir, client, initialEstado, occurredAt, salidaId],
  )

  useEffect(() => {
    setResultado(null)
    setEstado(initialEstado ?? '')
    setSinLectura(false)
    baseline.current = { estado: initialEstado ?? '', motivo: '', observaciones: '' }
    setMotivo('')
    setObservaciones('')
    setOcurrioAt(toLocalDateTimeValue(occurredAt ?? null))
    setModoEdicion(false)
    setError(null)
    setMessage(null)
    attemptId.current = null
    void loadCurrentResult()
  }, [initialEstado, loadCurrentResult, occurredAt])

  useEffect(() => {
    const reintentarAlVolver = () => {
      const payload = pendingAttempt.current
      if (!payload || submissionRunning.current || !navigator.onLine) return
      submissionRunning.current = true
      setIsSaving(true)
      setError(null)
      return (async () => {
        try {
          await deliverResult(payload, attemptUser.current)
          pendingAttempt.current = null
          setUnconfirmed(false)
          setModoEdicion(false)
          const refreshed = await loadCurrentResult(false)
          setMessage(refreshed ? 'Resultado guardado.' : 'El resultado se guardó, pero no se pudo volver a cargar.')
          onSaved?.()
        } catch (caught) {
          const texto = errorMessage(caught, 'No se pudo guardar el resultado de la salida.')
          if ((caught as { definitivo?: boolean } | null)?.definitivo) {
            pendingAttempt.current = null
            attemptId.current = null
            setUnconfirmed(false)
            setModoEdicion(false)
            await loadCurrentResult(false)
            setError(`${texto} Mirá cómo quedó la salida y, si hace falta, volvé a intentar.`)
          } else {
            setError(texto)
          }
        } finally {
          submissionRunning.current = false
          setIsSaving(false)
        }
      })()
    }
    window.addEventListener('online', reintentarAlVolver)
    return () => window.removeEventListener('online', reintentarAlVolver)
  }, [loadCurrentResult, onSaved])

  // Sin señal no se puede ver si la salida ya tiene resultado. Se deja
  // informar igual: el envío queda en el teléfono y sale cuando vuelva la señal.
  // Si ya había uno, el servidor lo va a rechazar y se avisa.
  const informarSinLectura = () => {
    baseline.current = { estado: '', motivo: '', observaciones: '' }
    setSinLectura(true)
    setEstado(initialEstado ?? '')
    setModoEdicion(true)
    setError(null)
    setMessage(null)
    attemptId.current = null
  }

  const openEditor = () => {
    if (!hasLoaded) return
    const startEstado = (resultado?.estado === 'sin_dato' ? initialEstado : resultado?.estado ?? initialEstado) ?? ''
    baseline.current = { estado: startEstado, motivo: resultado?.motivo ?? '', observaciones: resultado?.observaciones ?? '' }
    setEstado(startEstado)
    setMotivo(resultado?.motivo ?? '')
    setObservaciones(resultado?.observaciones ?? '')
    setOcurrioAt(toLocalDateTimeValue(resultado?.ocurrio_at ?? occurredAt ?? null))
    setModoEdicion(true)
    setError(null)
    setMessage(null)
    attemptId.current = null
  }

  const cancelEditor = () => {
    if (unconfirmed) return
    setModoEdicion(false)
    setError(null)
    setMessage(null)
    attemptId.current = null
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!client || submissionRunning.current || isSaving || (!hasLoaded && !sinLectura)) return

    if (!canReport && !canCorrect) {
      setError('No tenés permiso para informar este resultado.')
      return
    }

    const isCorrection = pendingAttempt.current ? Boolean(pendingAttempt.current.p_corrige_id) : Boolean(resultado)
    if (isCorrection && !puedeCorregir) {
      setError('Este informe ya estaba cargado. Para corregirlo, pedíselo a un administrador.')
      return
    }
    if (!pendingAttempt.current && !estado) {
      setError('Elegí qué pasó con la salida antes de guardar.')
      return
    }

    const trimmedObservations = observaciones.trim()
    if (isCorrection && trimmedObservations.length < 2) {
      setError('Escribí el motivo de la corrección en las observaciones.')
      return
    }

    let occurredAtIso: string | null
    try {
      occurredAtIso = toIsoDateTimeValue(ocurrioAt)
    } catch (caught) {
      setError(errorMessage(caught, 'La fecha del resultado no es válida.'))
      return
    }

    setError(null)
    setMessage(null)
    setIsSaving(true)
    submissionRunning.current = true
    try {
      const stableAttemptId = attemptId.current ?? createAttemptId()
      attemptId.current = stableAttemptId
      setUnconfirmed(true)
      const payload = pendingAttempt.current ?? {
        p_id: stableAttemptId,
        p_salida_id: salidaId,
        p_estado: estado as SalidaResultadoEstado,
        p_motivo: motivo || null,
        p_observaciones: trimmedObservations || null,
        p_ocurrio_at: occurredAtIso,
        p_corrige_id: resultado?.resultado_id ?? null,
      }
      pendingAttempt.current = payload
      await deliverResult(payload, attemptUser.current)
      pendingAttempt.current = null

      // Ya confirmó la RPC: cerrar el formulario antes de recargar. Si esa
      // lectura falla, no habilitar otro envío con un ID distinto.
      setModoEdicion(false)
      setUnconfirmed(false)
      const refreshed = await loadCurrentResult(false)
      attemptId.current = null
      if (refreshed) {
        setMessage(isCorrection ? 'Corrección guardada como un nuevo evento.' : 'Resultado guardado.')
      } else {
        setMessage(
          isCorrection
            ? 'La corrección se guardó, pero no se pudo volver a cargar el resultado.'
            : 'El resultado se guardó, pero no se pudo volver a cargar.',
        )
      }
      onSaved?.()
    } catch (caught) {
      const texto = errorMessage(caught, 'No se pudo guardar el resultado de la salida.')
      if ((caught as { definitivo?: boolean } | null)?.definitivo) {
        // El servidor dijo que no: se suelta el intento y se vuelve a leer lo
        // que quedó guardado (por ejemplo, otra persona ya lo informó).
        pendingAttempt.current = null
        attemptId.current = null
        setUnconfirmed(false)
        setSinLectura(false)
        setModoEdicion(false)
        await loadCurrentResult(false)
        setError(`${texto} Mirá cómo quedó la salida y, si hace falta, volvé a intentar.`)
      } else {
        setError(texto)
      }
    } finally {
      submissionRunning.current = false
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return <div className="status-card">Cargando resultado de la salida...</div>
  }

  return (
    <section className="module-detail-list resultado-form">
      {error ? (
        <div className="form-feedback error" role="alert">
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="form-feedback success" role="status">
          {message}
        </div>
      ) : null}

      {!hasLoaded ? <div className="status-card">
        <p>No se pudo verificar el resultado actual. No significa que la salida esté sin informar.</p>
        <button type="button" className="secondary-button" disabled={isSaving}
          onClick={() => void loadCurrentResult()}>
          <Icono nombre="reintentar" tamaño={18} />
          Volver a consultar
        </button>
        {canReport && typeof navigator !== 'undefined' && navigator.onLine === false && !modoEdicion ? <button type="button" className="primary-button" onClick={informarSinLectura}>
          <Icono nombre="completo" tamaño={18} />
          Informar igual, sin señal
        </button> : null}
        {canReport && typeof navigator !== 'undefined' && navigator.onLine === false && !modoEdicion ? <p>El informe queda guardado en el teléfono y se envía solo cuando vuelva la señal.</p> : null}
      </div> : null}

      {/* En el informe del conductor (autoEdit) no va la tarjeta vacía «Sin
          resultado informado»: el formulario ya está abierto y lo dice solo. */}
      {hasLoaded && (resultado || !autoEdit) ? (
        /* La tarjeta se pinta con el estado en el nombre de la clase: la barra
           de color de la izquierda sale de ahi. */
        <div
          className={`module-detail-card resultado-actual resultado-actual--${resultado?.estado ?? 'sin_dato'}`}
        >
          <span className="resultado-rotulo">Resultado actual</span>
          {resultado ? (
            <>
              <span className={`status-pill ${statusClass(resultado.estado)}`}>
                {estadoLabels[resultado.estado]}
              </span>
              {/* Rotulo y valor, uno debajo del otro. Antes eran cuatro
                  renglones que empezaban todos con "Motivo:", "Ocurrió:". */}
              <dl className="resultado-datos">
                <div>
                  <dt>Motivo</dt>
                  <dd>
                    {resultado.motivo
                      ? motivoOptions.find((option) => option.valor === resultado.motivo)?.texto ??
                        resultado.motivo
                      : 'Sin motivo'}
                  </dd>
                </div>
                <div>
                  <dt>Ocurrió</dt>
                  <dd>{formatDateTime(resultado.ocurrio_at)}</dd>
                </div>
                <div>
                  <dt>Informado</dt>
                  <dd>{formatDateTime(resultado.informado_at)}</dd>
                </div>
              </dl>
              {resultado.observaciones ? (
                <p className="resultado-nota">{resultado.observaciones}</p>
              ) : null}
            </>
          ) : (
            <>
              <span className="status-pill status-pendiente">Sin resultado informado</span>
              <p className="resultado-vacio">
                Todavía no hay un dato sobre lo que ocurrió. Eso no se interpreta como “no realizada”.
              </p>
            </>
          )}
        </div>
      ) : null}

      {hasLoaded && resultado && puedeCorregir && !modoEdicion ? (
        <button type="button" className="secondary-button full-width" onClick={openEditor}>
          <Icono nombre="dibujar" tamaño={18} />
          Corregir el informe
        </button>
      ) : null}

      {hasLoaded && resultado && !puedeCorregir && canReport && !modoEdicion ? (
        <p className="resultado-ayuda">Este informe ya está cargado. Si hay que corregirlo, pedíselo a un administrador.</p>
      ) : null}

      {hasLoaded && !resultado && canReport && !modoEdicion ? (
        <button type="button" className="primary-button full-width" onClick={openEditor}>
          <Icono nombre="completo" tamaño={18} />
          Informar resultado
        </button>
      ) : null}

      {modoEdicion ? (
        <form className="form-stack resultado-editor" onSubmit={handleSubmit}>
          {unconfirmed && !isSaving ? <div className="form-feedback" role="status">
            <p>No se confirmó el envío. Los campos quedan bloqueados para reintentar exactamente el mismo resultado, sin duplicarlo.</p>
            <button type="button" className="secondary-button" onClick={() => void loadCurrentResult()}>
              <Icono nombre="reintentar" tamaño={18} />
              Consultar qué quedó guardado
            </button>
          </div> : null}
          <fieldset className="cierre-estado">
            <legend>¿Qué pasó?{!estado ? ' (elegí una opción)' : ''}</legend>
            <div className="cierre-estado-opciones">
              {estadoOptions.map((option) => (
                <button
                  type="button"
                  key={option.valor}
                  aria-pressed={estado === option.valor}
                  disabled={isSaving || unconfirmed}
                  onClick={() => {
                    attemptId.current = null
                    setEstado(option.valor)
                  }}
                >
                  {option.texto}
                </button>
              ))}
            </div>
          </fieldset>

          {(estado === 'parcial' || estado === 'no_realizada' || estado === 'cancelada' || resultado) ? <label>
            Motivo
            <Desplegable
              etiqueta="Elegir motivo"
              valor={motivo}
              alElegir={(value) => {
                attemptId.current = null
                setMotivo(value as SalidaResultadoMotivo | '')
              }}
              deshabilitado={isSaving || unconfirmed}
              opciones={[
                { valor: '', texto: 'Sin motivo' },
                ...motivoOptions,
              ]}
            />
          </label> : null}

          <label>
            {resultado
              ? 'Motivo de la corrección y observaciones (obligatorio)'
              : 'Comentario o casas para volver (opcional)'}
            <textarea
              value={observaciones}
              onChange={(event) => {
                attemptId.current = null
                setObservaciones(event.target.value)
              }}
              placeholder={
                resultado
                  ? 'Explicá qué se corrige y por qué.'
                  : 'Anotá una casa para volver o algo que convenga saber.'
              }
              rows={4}
              disabled={isSaving || unconfirmed}
            />
          </label>

          {!hideOccurredAt && <label>
            Cuándo ocurrió
            <input
              type="datetime-local"
              value={ocurrioAt}
              onChange={(event) => {
                attemptId.current = null
                setOcurrioAt(event.target.value)
              }}
              disabled={isSaving || unconfirmed}
            />
            {/* El navegador muestra el campo con el formato de su locale, que
                no siempre es el de 24 horas. Aca se lee como va a quedar
                guardado. */}
            {ocurrioAt ? (
              <small className="resultado-ayuda">{formatDateTime(ocurrioAt)}</small>
            ) : null}
          </label>}

          <div className="module-table-actions">
            {/* En un informe nuevo del conductor se sale con «Cerrar», que
                avisa si hay algo escrito. «Cancelar» queda para corregir. */}
            {autoEdit && !resultado ? null : <button
              type="button"
              className="secondary-button"
              onClick={cancelEditor}
              disabled={isSaving || unconfirmed}
            >
              <Icono nombre="cerrar" tamaño={18} />
              Cancelar
            </button>}
            <button type="submit" className="primary-button" disabled={isSaving}>
              <Icono nombre="guardar" tamaño={18} />
              {isSaving ? 'Guardando...' : unconfirmed ? 'Reintentar el mismo envío' : resultado ? 'Guardar corrección' : 'Guardar resultado'}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
