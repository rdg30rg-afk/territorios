import { useCallback, useEffect, useRef, useState } from 'react'
import { CreateOutbox, mensajeSiFaltaHabilitarOrigen, type CoverageInput, type CoverageOutbox, type CoverageQueuedEvent } from './coverageOutbox'
import { confirmadasAlDesaparecer } from './conciliarCobertura'
import { supabase } from './supabase'

/* La base de la congregación. Se llamó «DEV» cuando era la copia de trabajo;
   desde el 5/12/2026 es la de producción. El número queda fijo a propósito:
   si la app se arma apuntando a otra base, no guarda marcas (y la cola de
   marcas sin enviar de cada teléfono lleva este número en su nombre). */
const PROYECTO_DE_LA_APP = 'rkmioktcsgqqjshrlkmy'
export function useCoverageOutbox(userId: string | undefined) {
  const active = useRef<{ userId: string; box: CoverageOutbox; live: boolean; running: boolean } | null>(null)
  const [events, setEvents] = useState<CoverageQueuedEvent[]>([])
  const [confirmed, setConfirmed] = useState<Array<CoverageQueuedEvent & { confirmationOrder: number }>>([])
  const confirmationOrder = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [remoteRevision, setRemoteRevision] = useState(0)
  // Lo último que se leyó de la cola y lo que esta pestaña ya sabe confirmado.
  // Una marca que desaparece de la cola sin haber estado rechazada la confirmó
  // otra pestaña: se sigue mostrando como confirmada (ver conciliarCobertura).
  const conocidas = useRef<CoverageQueuedEvent[]>([])
  const yaConfirmadas = useRef(new Set<string>())
  const verCola = useCallback((box: CoverageOutbox) => {
    const ahora = box.getEvents()
    const deOtra = confirmadasAlDesaparecer(conocidas.current, ahora).filter(e => !yaConfirmadas.current.has(e.id))
    conocidas.current = ahora
    if (deOtra.length) {
      for (const e of deOtra) yaConfirmadas.current.add(e.id)
      const ids = new Set(deOtra.map(e => e.id))
      const nuevas = deOtra.map(e => ({ ...e, confirmationOrder: ++confirmationOrder.current }))
      setConfirmed(previous => [...previous.filter(e => !ids.has(e.id)), ...nuevas])
    }
    setEvents(ahora)
    return { ahora, deOtra }
  }, [])

  const sync = useCallback(async (forzar = false) => {
    const scope = active.current
    if (!scope?.live || scope.running || !navigator.onLine) return
    try {
      if (!scope.box.getEvents().some(e => e.status === 'pending' || e.status === 'sending')) return
    } catch (failure) { setError(String(failure)); return }
    scope.running = true
    setSending(true)
    try {
      const result = await scope.box.drain(undefined, { ignoreBackoff: forzar })
      if (scope.live && result.confirmed) setRemoteRevision(value => value + 1)
      if (scope.live) { verCola(scope.box); setError(null) }
    } catch (failure) {
      if (scope.live) setError(failure instanceof Error ? failure.message : 'No se pudo sincronizar la cobertura.')
    } finally {
      scope.running = false
      if (scope.live) setSending(false)
    }
    // Una marca que se encoló justo cuando terminaba este envío (por ejemplo,
    // un «Deshacer» al final) no puede quedar esperando a que pase otra cosa:
    // si quedó alguna lista para salir, se envía ya.
    try {
      const ahora = Date.now()
      if (scope.live && scope.box.getEvents().some(e => e.status === 'pending' && !(e.nextAttemptAt && e.nextAttemptAt > ahora))) {
        window.setTimeout(() => void otraVez.current(), 0)
      }
    } catch { /* El error de lectura ya lo muestra la cola. */ }
  }, [verCola])
  const otraVez = useRef<() => Promise<void>>(async () => {})
  otraVez.current = sync

  useEffect(() => {
    setEvents([]); setConfirmed([]); setError(null); setSending(false)
    conocidas.current = []
    yaConfirmadas.current = new Set()
    if (!userId || !supabase) return
    let scope: NonNullable<typeof active.current>
    try {
      if (import.meta.env.VITE_SUPABASE_URL !== `https://${PROYECTO_DE_LA_APP}.supabase.co`) throw new Error('Esta versión de la app no puede guardar marcas. Avisale a tu superintendente.')
      const box = CreateOutbox({
        projectRef: PROYECTO_DE_LA_APP, userId, storage: localStorage,
        shouldContinue: () => scope.live,
        send: async event => {
          if (!scope.live) throw new Error('La sesión cambió. La marca sigue pendiente en su cuenta original.')
          const { data, error: sessionError } = await supabase!.auth.getSession()
          if (sessionError || data.session?.user.id !== userId || !scope.live) throw new Error('Volvé a ingresar con la cuenta que informó esta marca.')
          // Fijar el JWT de su autor evita tomar otra cuenta si cambia la sesión
          // entre la comprobación anterior y la petición de PostgREST.
          const response = await supabase!.rpc('informar_cobertura', {
            p_event_id: event.id, p_lado_id: event.lado_id, p_estado: event.estado,
            p_origen: event.origen, p_salida_id: event.salida_id ?? null,
            p_corrige_evento_id: event.corrige_evento_id ?? null,
            p_nota: event.nota ?? null, p_geometry_version: event.geometry_version,
          }).setHeader('Authorization', `Bearer ${data.session.access_token}`)
          if (response.error) {
            // Un rechazo del servidor (la reserva ya no es tuya, se republicó el dibujo)
            // no se arregla esperando. Sin señal, con el servidor caído o con la sesión
            // vencida, en cambio, la marca sigue en camino y se reintenta sola.
            const estado = response.status
            const definitivo = estado >= 400 && estado < 500 && ![401, 408, 425, 429].includes(estado)
            const faltaHabilitar = mensajeSiFaltaHabilitarOrigen(event.origen, response.error.message)
            if (faltaHabilitar) return { confirmed: false, error: faltaHabilitar, transient: false }
            return { confirmed: false, error: response.error.message, transient: !definitivo }
          }
          if (response.data !== event.id) return { confirmed: false, error: 'El servidor no confirmó el identificador de la marca.' }
          yaConfirmadas.current.add(event.id)
          if (scope.live) {
            const order = ++confirmationOrder.current
            setConfirmed(previous => [...previous.filter(e => e.id !== event.id), { ...event, confirmationOrder: order }])
          }
          return true
        },
      })
      scope = { userId, box, live: true, running: false }
      active.current = scope
      conocidas.current = box.getEvents()
      setEvents(conocidas.current)
    } catch (failure) {
      active.current = null
      setError(failure instanceof Error ? failure.message : 'No se pudo abrir la cola de marcas.')
      return
    }
    const refresh = (forzar = false) => {
      try { verCola(scope.box) } catch (failure) { setError(String(failure)) }
      void sync(forzar)
    }
    const storageChanged = (event: StorageEvent) => {
      if (event.key === scope.box.key || event.key === null) {
        // Otra pestaña confirmó (o descartó) marcas: se vuelve a pedir la foto
        // de la base. Mientras tanto, lo confirmado se sigue mostrando.
        try {
          const antes = new Set(conocidas.current.map(item => item.id))
          const { ahora } = verCola(scope.box)
          const siguen = new Set(ahora.map(item => item.id))
          if ([...antes].some(id => !siguen.has(id))) setRemoteRevision(value => value + 1)
        } catch (failure) { setError(String(failure)) }
        void sync()
      }
    }
    const alVolverLaSenal = () => refresh(true)
    const alVolverAlFoco = () => refresh(false)
    const beforeUnload = (event: BeforeUnloadEvent) => {
      try { if (!scope.box.getEvents().some(item => item.status !== 'error')) return } catch { /* Advertir también si no podemos leer. */ }
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('storage', storageChanged)
    window.addEventListener('online', alVolverLaSenal)
    window.addEventListener('focus', alVolverAlFoco)
    window.addEventListener('beforeunload', beforeUnload)
    void sync()
    return () => {
      scope.live = false
      if (active.current === scope) active.current = null
      window.removeEventListener('storage', storageChanged)
      window.removeEventListener('online', alVolverLaSenal)
      window.removeEventListener('focus', alVolverAlFoco)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [userId, sync, verCola])

  const enqueue = useCallback(async (input: CoverageInput) => {
    const scope = active.current
    if (!scope?.live || scope.userId !== input.informado_por) throw new Error('No se pudo abrir la cola para esta cuenta.')
    const event = await scope.box.enqueue(input)
    if (scope.live) verCola(scope.box)
    // Quien llama encola todos los lados primero y después pide sync.
    return event
  }, [verCola])
  /** Varias cuadras en una sola escritura: todas o ninguna, y la pantalla las pinta juntas. */
  const enqueueAll = useCallback(async (inputs: readonly CoverageInput[]) => {
    const scope = active.current
    if (!scope?.live || inputs.some(input => scope.userId !== input.informado_por)) throw new Error('No se pudo abrir la cola para esta cuenta.')
    const nuevos = await scope.box.enqueueAll(inputs)
    if (scope.live) verCola(scope.box)
    return nuevos
  }, [verCola])
  const retry = useCallback(async () => {
    const scope = active.current
    if (!scope?.live) return
    try { await scope.box.retryErrors(); verCola(scope.box); await sync(true) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo reintentar.') }
  }, [sync, verCola])
  const discard = useCallback(async (ids?: string[]) => {
    const scope = active.current
    if (!scope?.live) return 0
    try {
      const quitadas = await scope.box.discard(ids)
      verCola(scope.box)
      if (quitadas) setRemoteRevision(value => value + 1)
      setError(null)
      return quitadas
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo descartar.')
      return 0
    }
  }, [verCola])
  // Reintento automático: la marca en espera por mala señal vuelve a salir
  // sola cuando se cumple su espera, sin que nadie toque nada.
  useEffect(() => {
    const scope = active.current
    if (!scope?.live) return
    let proximo: number | null = null
    try { proximo = scope.box.nextAttemptAt() } catch { return }
    if (proximo === null) return
    const timer = window.setTimeout(() => void sync(), Math.max(500, proximo - Date.now()) + 50)
    return () => window.clearTimeout(timer)
  }, [events, sync])
  const checkpoint = useCallback(() => confirmationOrder.current, [])
  const acknowledgeSnapshot = useCallback((order: number) => {
    setConfirmed(previous => previous.filter(event => event.confirmationOrder > order))
  }, [])
  return { events, confirmed, error, sending, remoteRevision, enqueue, enqueueAll, sync, retry, discard, checkpoint, acknowledgeSnapshot }
}
