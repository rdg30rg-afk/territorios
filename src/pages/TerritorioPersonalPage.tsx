import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { Link } from 'react-router-dom'
import { Desplegable } from '../components/Desplegable'
import { Vacio } from '../components/Vacio'
import { Modal } from '../components/Modal'
import { useAuth } from '../context/useAuth'
import { decirElError } from '../lib/decirElError'
import { rotuloTerritorio } from '../lib/salidaEtiquetas'
import { supabase } from '../lib/supabase'
import { loadCoverageHeatmap } from '../lib/loadCoverageHeatmap'
import { ultimasMarcas, haceCuanto } from '../lib/coverageDetalle'
import { ordenarTerritorios } from '../lib/ordenarTerritorios'
import { Icono } from '../components/Icono'
import '../styles/territorio-personal.css'

type ReservationStatus = 'solicitada' | 'activa' | 'liberada' | 'rechazada'

type TerritoryRecord = {
  id: string
  name: string
}

type ProfileRecord = {
  id: string
  full_name: string | null
  access_status: 'active' | 'pending' | 'inactive'
}

type PersonalTerritoryReservation = {
  id: string
  territory_id: string
  reserved_for: string
  status: ReservationStatus
  assigned_to: string | null
  requested_by: string | null
  requested_at: string | null
  decided_by: string | null
  decided_at: string | null
  nota: string | null
  reserved_at: string | null
  released_at: string | null
}

type ReservationMovement = {
  id: string
  reserva_id: string
  estado_anterior: string | null
  estado_nuevo: string
  actor_id: string
  assigned_to: string | null
  nota: string | null
  created_at: string
}

type GroupMembership = {
  profile_id: string
  grupos_servicio:
    | { group_number: number | null; group_name: string | null }
    | Array<{ group_number: number | null; group_name: string | null }>
    | null
}

type QueryError = {
  message?: string
  code?: string
  details?: string
}

type PageQuery<T> = (
  from: number,
  to: number,
) => PromiseLike<{ data: T[] | null; error: QueryError | null }>

type LoadedPersonalData = {
  territories: TerritoryRecord[]
  profiles: ProfileRecord[]
  reservations: PersonalTerritoryReservation[]
  movements: ReservationMovement[]
  memberships: GroupMembership[]
  error: QueryError | null
}

type TerritoryProgress = {
  total: number
  recorridas: number
  percent: number | null
}

type ReservationAction = 'aprobar' | 'rechazar' | 'devolver' | 'vincular'

const PAGE_SIZE = 1000
const ONE_MONTH_IN_MS = 30 * 24 * 60 * 60 * 1000

const statusLabels: Record<ReservationStatus, string> = {
  solicitada: 'Solicitada',
  activa: 'Activa',
  liberada: 'Liberada',
  rechazada: 'Rechazada',
}

/**
 * PostgREST devuelve como máximo su límite configurado por respuesta. Leer
 * por rangos evita que la bandeja quede truncada cuando el historial supera
 * 1.000 filas y, además, deja un orden estable para cada consulta.
 */
async function readAllPages<T>(query: PageQuery<T>) {
  const rows: T[] = []

  for (let page = 0; ; page += 1) {
    const response = await query(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)

    if (response.error) {
      return { rows: [], error: response.error }
    }

    const pageRows = response.data ?? []
    rows.push(...pageRows)

    if (pageRows.length < PAGE_SIZE) {
      return { rows, error: null }
    }
  }
}

async function loadPersonalData(
  client: NonNullable<typeof supabase>,
): Promise<LoadedPersonalData> {
  const territories = readAllPages<TerritoryRecord>((from, to) =>
    client
      .from('territorios')
      .select('id, name')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  )

  const profiles = readAllPages<ProfileRecord>((from, to) =>
    client
      .from('profiles')
      .select('id, full_name, access_status')
      .eq('access_status', 'active')
      .order('full_name', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true })
      .range(from, to),
  )

  const reservations = readAllPages<PersonalTerritoryReservation>((from, to) =>
    client
      .from('territorio_personal_reservas')
      .select(
        'id, territory_id, reserved_for, status, assigned_to, requested_by, requested_at, decided_by, decided_at, nota, reserved_at, released_at',
      )
      .order('requested_at', { ascending: false, nullsFirst: false })
      .order('reserved_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .range(from, to),
  )

  const movements = readAllPages<ReservationMovement>((from, to) =>
    client
      .from('reserva_movimientos')
      .select(
        'id, reserva_id, estado_anterior, estado_nuevo, actor_id, assigned_to, nota, created_at',
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  )

  const memberships = readAllPages<GroupMembership>((from, to) =>
    client
      .from('grupo_miembros')
      .select('profile_id, grupos_servicio(group_number, group_name)')
      .is('hasta', null)
      .range(from, to),
  )

  const [territoriesData, profilesData, reservationsData, movementsData, membershipsData] = await Promise.all([
    territories,
    profiles,
    reservations,
    movements,
    memberships,
  ])

  return {
    territories: territoriesData.rows,
    profiles: profilesData.rows,
    reservations: reservationsData.rows,
    movements: movementsData.rows,
    memberships: membershipsData.rows,
    error:
      territoriesData.error ??
      profilesData.error ??
      reservationsData.error ??
      movementsData.error ??
      membershipsData.error,
  }
}

function normalizedSearch(value: string) {
  return value
    .trim()
    .toLocaleLowerCase('es-AR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function profileName(profile: ProfileRecord | undefined) {
  const name = profile?.full_name?.trim()
  return name || 'Sin nombre cargado'
}

function profileOptionText(
  profile: ProfileRecord,
  profiles: ProfileRecord[],
) {
  const name = profileName(profile)
  const homonimos = profiles.filter((item) => profileName(item) === name).length > 1
  if (!homonimos) return name
  return `${name} · ${profile.id.slice(0, 8)}`
}

function profileDisplay(id: string | null, profilesById: Map<string, ProfileRecord>) {
  if (!id) {
    return 'Sin persona vinculada'
  }

  const profile = profilesById.get(id)
  return profile ? profileName(profile) : 'Cuenta no disponible'
}

function formatDate(value: string | null) {
  if (!value) return 'Sin fecha'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function formatDateTime(value: string | null) {
  if (!value) return 'Sin fecha'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function getReservedDays(reservedAt: string | null) {
  if (!reservedAt) return null

  const timestamp = new Date(reservedAt).getTime()
  if (Number.isNaN(timestamp)) return null

  return Math.max(0, Math.floor((Date.now() - timestamp) / (24 * 60 * 60 * 1000)))
}

function isMonthOld(reservedAt: string | null) {
  if (!reservedAt) return false

  const timestamp = new Date(reservedAt).getTime()
  return !Number.isNaN(timestamp) && Date.now() - timestamp >= ONE_MONTH_IN_MS
}

function statusClass(status: string) {
  if (status === 'activa') return 'status-activo'
  if (status === 'solicitada') return 'status-pendiente'
  return 'status-inactivo'
}

function statusText(status: string) {
  return status in statusLabels
    ? statusLabels[status as ReservationStatus]
    : status || 'Sin estado'
}

function reservationTimestamp(reservation: PersonalTerritoryReservation) {
  return new Date(
    reservation.requested_at ?? reservation.reserved_at ?? reservation.released_at ?? 0,
  ).getTime()
}

function movementText(movement: ReservationMovement) {
  if (!movement.estado_anterior && movement.estado_nuevo === 'solicitada') {
    return 'Solicitud creada'
  }
  if (movement.estado_anterior === 'solicitada' && movement.estado_nuevo === 'activa') {
    return 'Solicitud aprobada'
  }
  if (movement.estado_anterior === 'solicitada' && movement.estado_nuevo === 'rechazada') {
    return 'Solicitud rechazada'
  }
  if (movement.estado_anterior === 'activa' && movement.estado_nuevo === 'liberada') {
    return 'Territorio devuelto'
  }
  if (movement.estado_anterior === 'activa' && movement.estado_nuevo === 'activa') {
    return 'Persona vinculada'
  }
  return `${statusText(movement.estado_anterior ?? 'inicio')} → ${statusText(
    movement.estado_nuevo,
  )}`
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

export function TerritorioPersonalPage() {
  const { profile } = useAuth()
  const client = supabase
  const canManagePersonalTerritories = profile?.role === 'admin'
  const isMounted = useRef(false)

  const [territories, setTerritories] = useState<TerritoryRecord[]>([])
  const [profiles, setProfiles] = useState<ProfileRecord[]>([])
  const [reservations, setReservations] = useState<PersonalTerritoryReservation[]>([])
  const [movements, setMovements] = useState<ReservationMovement[]>([])
  const [memberships, setMemberships] = useState<GroupMembership[]>([])
  const [manualTerritoryId, setManualTerritoryId] = useState('')
  const [manualAssignedTo, setManualAssignedTo] = useState('')
  const [manualNote, setManualNote] = useState('')
  const [beneficiaryByReservation, setBeneficiaryByReservation] = useState<
    Record<string, string>
  >({})
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({})
  const [searchTerm, setSearchTerm] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [view, setView] = useState<'pendientes' | 'activos' | 'historial'>('pendientes')
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  // Rechazar y devolver se confirman en una hoja propia, no en el cartel del
  // navegador: ahí se lee a quién afecta y, al devolver, se escribe el motivo.
  const [confirmando, setConfirmando] = useState<{
    reservation: PersonalTerritoryReservation
    action: 'rechazar' | 'devolver'
  } | null>(null)
  const cerrarConfirmacion = useCallback(() => setConfirmando(null), [])
  const [progress, setProgress] = useState<Map<string, TerritoryProgress>>(() => new Map())
  const [lastMarks, setLastMarks] = useState<Map<string, string>>(() => new Map())
  const [progressError, setProgressError] = useState<string | null>(null)
  const [progressLoading, setProgressLoading] = useState(false)

  useEffect(() => {
    isMounted.current = true

    return () => {
      isMounted.current = false
    }
  }, [])

  const reloadData = useCallback(
    async (showLoading = false) => {
      if (!client) {
        if (isMounted.current) {
          setError('Falta conectar la base para gestionar territorios personales.')
          setIsLoading(false)
        }
        return false
      }

      if (!canManagePersonalTerritories) {
        if (isMounted.current) setIsLoading(false)
        return false
      }

      if (showLoading) setIsLoading(true)

      try {
        const loaded = await loadPersonalData(client)
        if (!isMounted.current) return false

        if (loaded.error) {
          setError(errorMessage(loaded.error, 'No se pudo cargar Territorio Personal.'))
          setTerritories([])
          setProfiles([])
          setReservations([])
          setMovements([])
          setMemberships([])
          setIsLoading(false)
          return false
        }

        const activeProfiles = loaded.profiles.filter(
          (item) => item.access_status === 'active',
        )
        const activeProfileIds = new Set(activeProfiles.map((item) => item.id))
        const defaults: Record<string, string> = {}

        loaded.reservations
          .filter((item) => item.status === 'solicitada')
          .forEach((item) => {
            defaults[item.id] =
              item.requested_by && activeProfileIds.has(item.requested_by)
                ? item.requested_by
                : ''
          })

        setTerritories(loaded.territories)
        setProfiles(activeProfiles)
        setReservations(loaded.reservations)
        setMovements(loaded.movements)
        setMemberships(loaded.memberships)
        // Lo escrito en las demás tarjetas no se pierde al refrescar: solo se
        // descartan las notas y elecciones de pedidos que ya no existen.
        const vigentes = new Set(loaded.reservations.map((item) => item.id))
        setBeneficiaryByReservation((current) => {
          const kept: Record<string, string> = {}
          Object.entries(current).forEach(([id, value]) => {
            if (vigentes.has(id) && value) kept[id] = value
          })
          return { ...defaults, ...kept }
        })
        setDecisionNotes((current) => {
          const kept: Record<string, string> = {}
          Object.entries(current).forEach(([id, value]) => {
            if (vigentes.has(id)) kept[id] = value
          })
          return kept
        })
        setError(null)
        setIsLoading(false)
        return true
      } catch (caught) {
        if (!isMounted.current) return false

        setError(errorMessage(caught, 'No se pudo cargar Territorio Personal.'))
        setTerritories([])
        setProfiles([])
        setReservations([])
        setMovements([])
        setMemberships([])
        setIsLoading(false)
        return false
      }
    },
    [canManagePersonalTerritories, client],
  )

  useEffect(() => {
    if (!canManagePersonalTerritories) {
      setIsLoading(false)
      return
    }

    void reloadData(true)
  }, [canManagePersonalTerritories, reloadData])

  const activeProfiles = useMemo(
    () => profiles.filter((item) => item.access_status === 'active'),
    [profiles],
  )

  const profilesById = useMemo(
    () => new Map(activeProfiles.map((item) => [item.id, item])),
    [activeProfiles],
  )

  const groupsByProfile = useMemo(() => {
    const result = new Map<string, string>()
    memberships.forEach((membership) => {
      const group = Array.isArray(membership.grupos_servicio)
        ? membership.grupos_servicio[0]
        : membership.grupos_servicio
      if (!group) return
      result.set(
        membership.profile_id,
        group.group_number ? `Grupo ${group.group_number}` : group.group_name || 'Grupo sin nombre',
      )
    })
    return result
  }, [memberships])

  const activeProfileIds = useMemo(
    () => new Set(activeProfiles.map((item) => item.id)),
    [activeProfiles],
  )

  const territoriesById = useMemo(
    () => new Map(territories.map((item) => [item.id, item])),
    [territories],
  )

  const reservationsById = useMemo(
    () => new Map(reservations.map((item) => [item.id, item])),
    [reservations],
  )

  const activeReservations = useMemo(
    () =>
      reservations
        .filter((item) => item.status === 'activa')
        .sort((a, b) => reservationTimestamp(b) - reservationTimestamp(a)),
    [reservations],
  )

  const pendingReservations = useMemo(
    () =>
      reservations
        .filter((item) => item.status === 'solicitada')
        .sort((a, b) => reservationTimestamp(b) - reservationTimestamp(a)),
    [reservations],
  )

  const legacyActiveReservations = useMemo(
    () => activeReservations.filter((item) => !item.assigned_to),
    [activeReservations],
  )

  const overdueReservations = useMemo(
    () => activeReservations.filter((item) => isMonthOld(item.reserved_at)),
    [activeReservations],
  )

  const activeReservationsByTerritory = useMemo(() => {
    const map = new Map<string, PersonalTerritoryReservation>()

    activeReservations.forEach((reservation) => {
      map.set(reservation.territory_id, reservation)
    })

    return map
  }, [activeReservations])

  // Cuánto lleva recorrido cada territorio asignado. Se pide solo al mirar la
  // pestaña de activos y solo de esos territorios.
  const activeTerritoryKey = useMemo(
    () => [...new Set(activeReservations.map((item) => item.territory_id))].sort().join(','),
    [activeReservations],
  )

  useEffect(() => {
    if (!client || view !== 'activos' || !activeTerritoryKey) return
    let live = true
    setProgressLoading(true)
    setProgressError(null)
    void (async () => {
      try {
        const snapshot = await loadCoverageHeatmap(
          client,
          new Date().toISOString(),
          activeTerritoryKey.split(','),
        )
        if (!live) return
        const next = new Map<string, TerritoryProgress>()
        snapshot.territories.forEach((item) => {
          const total = item.counts.recorrido + item.counts.revisitar + item.counts.no_accesible + item.counts.sin_dato
          if (total > 0) next.set(item.id, { total, recorridas: item.counts.recorrido, percent: item.percent })
        })
        setProgress(next)
        setLastMarks(ultimasMarcas(snapshot.events).porPersona)
      } catch (caught) {
        if (live) setProgressError(errorMessage(caught, 'No se pudo leer lo recorrido.'))
      } finally {
        if (live) setProgressLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [activeTerritoryKey, client, view, reservations])

  const freeTerritories = useMemo(
    () =>
      ordenarTerritorios(
        territories.filter((item) => !activeReservationsByTerritory.has(item.id)),
      ),
    [activeReservationsByTerritory, territories],
  )

  const pendingByTerritory = useMemo(() => {
    const map = new Map<string, number>()
    pendingReservations.forEach((item) => {
      map.set(item.territory_id, (map.get(item.territory_id) ?? 0) + 1)
    })
    return map
  }, [pendingReservations])

  const query = normalizedSearch(searchTerm)

  const matchesReservation = useCallback(
    (reservation: PersonalTerritoryReservation) => {
      if (!query) return true

      const territoryName = territoriesById.get(reservation.territory_id)?.name ?? ''
      const requesterName = profileDisplay(reservation.requested_by, profilesById)
      const beneficiaryName = profileDisplay(reservation.assigned_to, profilesById)

      return normalizedSearch(
        [
          territoryName,
          reservation.reserved_for,
          requesterName,
          beneficiaryName,
          reservation.id,
        ].join(' '),
      ).includes(query)
    },
    [profilesById, query, territoriesById],
  )

  const filteredPendingReservations = useMemo(
    () => pendingReservations.filter(matchesReservation),
    [matchesReservation, pendingReservations],
  )

  const filteredActiveReservations = useMemo(
    () => activeReservations.filter(matchesReservation),
    [activeReservations, matchesReservation],
  )

  const filteredMovements = useMemo(() => {
    return movements.filter((movement) => {
      if (!query) return true

      const reservation = reservationsById.get(movement.reserva_id)
      const territoryName = reservation
        ? territoriesById.get(reservation.territory_id)?.name ?? ''
        : ''
      const actorName = profileDisplay(movement.actor_id, profilesById)
      const beneficiaryName = profileDisplay(movement.assigned_to, profilesById)
      const originalText = reservation?.reserved_for ?? ''

      return normalizedSearch(
        [
          territoryName,
          originalText,
          actorName,
          beneficiaryName,
          movement.estado_anterior ?? '',
          movement.estado_nuevo,
          movement.nota ?? '',
          movement.reserva_id,
        ].join(' '),
      ).includes(query)
    })
  }, [movements, profilesById, query, reservationsById, territoriesById])

  const territoryOptions = useMemo(
    () => [
      { valor: '', texto: 'Elegir territorio' },
      ...territories.map((territory) => {
        const reservation = activeReservationsByTerritory.get(territory.id)
        const activeText = reservation
          ? reservation.assigned_to
            ? ` — activo para ${profileDisplay(reservation.assigned_to, profilesById)}`
            : ' — activo, sin persona vinculada'
          : ''

        return {
          valor: territory.id,
          texto: `${territory.name}${activeText}`,
          deshabilitada: Boolean(reservation),
        }
      }),
    ],
    [activeReservationsByTerritory, profilesById, territories],
  )

  const profileOptions = useMemo(
    () => [
      { valor: '', texto: 'Elegir persona' },
      ...activeProfiles.map((item) => ({
        valor: item.id,
        texto: profileOptionText(item, activeProfiles),
      })),
    ],
    [activeProfiles],
  )

  const setReservationBeneficiary = (reservationId: string, value: string) => {
    setBeneficiaryByReservation((current) => ({ ...current, [reservationId]: value }))
  }

  const setReservationNote = (reservationId: string, value: string) => {
    setDecisionNotes((current) => ({ ...current, [reservationId]: value }))
  }

  const actionSuccessMessage = (action: ReservationAction) => {
    if (action === 'aprobar') return 'Solicitud aprobada y territorio asignado.'
    if (action === 'rechazar') return 'Solicitud rechazada y motivo guardado.'
    if (action === 'vincular') return 'Persona vinculada a la reserva antigua.'
    return 'Territorio devuelto y movimiento guardado en el historial.'
  }

  const actionErrorMessage = (action: ReservationAction) => {
    if (action === 'aprobar') return 'No se pudo aprobar la solicitud.'
    if (action === 'rechazar') return 'No se pudo rechazar la solicitud.'
    if (action === 'vincular') return 'No se pudo vincular la persona.'
    return 'No se pudo devolver el territorio.'
  }

  const handleReservationAction = async (
    reservation: PersonalTerritoryReservation,
    action: Exclude<ReservationAction, 'vincular'>,
    confirmado = false,
  ) => {
    if (!client || !canManagePersonalTerritories || isSaving) return

    const note = decisionNotes[reservation.id]?.trim() ?? ''
    let assignedTo: string | null = null

    if (action === 'aprobar') {
      const selected = beneficiaryByReservation[reservation.id] ?? ''
      assignedTo = selected || reservation.requested_by

      if (!assignedTo || !activeProfileIds.has(assignedTo)) {
        setError(
          'Elegí a quién se le da el territorio. No se puede aprobar por el nombre escrito en la solicitud.',
        )
        setMessage(null)
        return
      }
    }

    if (action === 'rechazar' && note.length < 2) {
      setError('Escribí el motivo del rechazo antes de resolver la solicitud.')
      setMessage(null)
      return
    }

    if ((action === 'rechazar' || action === 'devolver') && !confirmado) {
      setError(null)
      setMessage(null)
      setConfirmando({ reservation, action })
      return
    }

    if (note.length > 2000) {
      setError('La nota no puede superar los 2.000 caracteres.')
      setMessage(null)
      return
    }

    setError(null)
    setMessage(null)
    setIsSaving(true)

    try {
      const { error: actionError } = await client.rpc('gestionar_reserva', {
        p_reserva_id: reservation.id,
        p_accion: action,
        p_assigned_to: assignedTo,
        p_nota: note || null,
      })

      if (actionError) {
        setError(errorMessage(actionError, actionErrorMessage(action)))
        return
      }

      setDecisionNotes((current) => {
        const { [reservation.id]: _resuelta, ...resto } = current
        return resto
      })
      const refreshed = await reloadData()
      setMessage(
        refreshed
          ? actionSuccessMessage(action)
          : `${actionSuccessMessage(action)} La lista no pudo actualizarse; volvé a cargarla.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, actionErrorMessage(action)))
    } finally {
      setIsSaving(false)
    }
  }

  const confirmarAccion = () => {
    if (!confirmando) return
    const { reservation, action } = confirmando
    setConfirmando(null)
    void handleReservationAction(reservation, action, true)
  }

  const handleLinkLegacy = async (reservation: PersonalTerritoryReservation) => {
    if (
      !client ||
      !canManagePersonalTerritories ||
      isSaving ||
      reservation.status !== 'activa' ||
      reservation.assigned_to
    ) {
      return
    }

    const assignedTo = beneficiaryByReservation[reservation.id] ?? ''
    const note = decisionNotes[reservation.id]?.trim() ?? ''

    if (!assignedTo || !activeProfileIds.has(assignedTo)) {
      setError('Elegí a la persona para vincular esta reserva antigua.')
      setMessage(null)
      return
    }

    if (note.length > 2000) {
      setError('La nota no puede superar los 2.000 caracteres.')
      setMessage(null)
      return
    }

    setError(null)
    setMessage(null)
    setIsSaving(true)

    try {
      const { error: actionError } = await client.rpc('gestionar_reserva', {
        p_reserva_id: reservation.id,
        p_accion: 'vincular',
        p_assigned_to: assignedTo,
        p_nota: note || null,
      })

      if (actionError) {
        setError(errorMessage(actionError, actionErrorMessage('vincular')))
        return
      }

      const refreshed = await reloadData()
      setMessage(
        refreshed
          ? actionSuccessMessage('vincular')
          : `${actionSuccessMessage('vincular')} La lista no pudo actualizarse; volvé a cargarla.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, actionErrorMessage('vincular')))
    } finally {
      setIsSaving(false)
    }
  }

  const handleManualAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!client || !canManagePersonalTerritories || isSaving) return

    const selectedTerritory = territoriesById.get(manualTerritoryId)
    const activeReservation = activeReservationsByTerritory.get(manualTerritoryId)
    const note = manualNote.trim()

    if (!selectedTerritory || !manualAssignedTo) {
      setError('Elegí un territorio y una persona para crear la asignación.')
      setMessage(null)
      return
    }

    if (activeReservation) {
      setError('Ese territorio ya tiene una reserva activa. Actualizá la lista antes de elegir otro.')
      setMessage(null)
      return
    }

    if (!activeProfileIds.has(manualAssignedTo)) {
      setError('Elegí un perfil que esté activo en el sistema.')
      setMessage(null)
      return
    }

    if (note.length > 2000) {
      setError('La nota no puede superar los 2.000 caracteres.')
      setMessage(null)
      return
    }

    setError(null)
    setMessage(null)
    setIsSaving(true)

    try {
      const { error: actionError } = await client.rpc('asignar_territorio', {
        p_territory_id: selectedTerritory.id,
        p_assigned_to: manualAssignedTo,
        p_nota: note || null,
      })

      if (actionError) {
        setError(errorMessage(actionError, 'No se pudo crear la asignación manual.'))
        return
      }

      setManualTerritoryId('')
      setManualAssignedTo('')
      setManualNote('')
      setAssignmentOpen(false)

      const refreshed = await reloadData()
      setMessage(
        refreshed
          ? 'Asignación manual creada y registrada en el historial.'
          : 'Asignación manual creada. La lista no pudo actualizarse; volvé a cargarla.',
      )
    } catch (caught) {
      setError(errorMessage(caught, 'No se pudo crear la asignación manual.'))
    } finally {
      setIsSaving(false)
    }
  }

  if (!canManagePersonalTerritories) {
    return (
      <div className="page">
        <section className="page-header">
          <div>
            <p className="eyebrow">Administración</p>
            <h2>Territorio Personal</h2>
            <p className="lead">
              Las solicitudes y asignaciones personales se resuelven desde el panel administrativo.
            </p>
          </div>
        </section>

        <section className="panel">
          <div className="status-card">
            <strong>Solo un administrador puede gestionar reservas personales.</strong>
            <span>Tu acceso no habilita decisiones, devoluciones ni asignaciones.</span>
          </div>
        </section>
      </div>
    )
  }

  const confirmandoTerritorio = confirmando
    ? rotuloTerritorio(territoriesById.get(confirmando.reservation.territory_id)?.name)
    : ''
  const confirmandoPersona = confirmando
    ? profileDisplay(
        confirmando.action === 'rechazar'
          ? confirmando.reservation.requested_by
          : confirmando.reservation.assigned_to,
        profilesById,
      )
    : ''

  return (
    <div className="page personal-pagina">
      {/* Título, pestañas y buscador en una sola franja. Antes eran tres
          bloques apilados (encabezado con bajada, pestañas y un panel entero
          para el buscador) antes de llegar a la primera fila. */}
      <section className="page-header">
        <h2>Territorio personal</h2>
        <div className="personal-cabecera-controles">
          <div className="segmentado personal-tabs" role="tablist" aria-label="Territorios personales">
            <button type="button" role="tab" aria-selected={view === 'pendientes'} onClick={() => setView('pendientes')}>
              <Icono nombre="pendiente" tamaño={18} />
              Pendientes ({pendingReservations.length})
            </button>
            <button type="button" role="tab" aria-selected={view === 'activos'} onClick={() => setView('activos')}>
              <Icono nombre="completo" tamaño={18} />
              Activos ({activeReservations.length})
            </button>
            <button type="button" role="tab" aria-selected={view === 'historial'} onClick={() => setView('historial')}>
              <Icono nombre="historial" tamaño={18} />
              Historial
            </button>
          </div>
          <label className="module-search-field personal-buscar">
            <span className="sr-only">Buscar en territorios personales</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Territorio, persona o nota"
            />
          </label>
        </div>
      </section>

      <div className="module-console module-console-plano">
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

        {isLoading ? (
          <div className="status-card">Cargando territorios, personas y movimientos…</div>
        ) : (
          <>
            <section className="panel module-registry-panel" hidden={view !== 'pendientes'}>
              <h3 className="sr-only">Solicitudes pendientes</h3>

              {filteredPendingReservations.length === 0 ? (
                <Vacio
                  hay={pendingReservations.length}
                  sinNada="No hay solicitudes pendientes."
                  comoEmpezar="Cuando alguien pida un territorio, va a aparecer acá para resolverlo."
                  filtrados="Ninguna solicitud coincide con la búsqueda."
                />
              ) : (
                <div className="personal-reservation-list">
                  {filteredPendingReservations.map((reservation) => {
                    const territoryName =
                      rotuloTerritorio(territoriesById.get(reservation.territory_id)?.name)
                    const requestedByName = profileDisplay(reservation.requested_by, profilesById)
                    const selectedBeneficiary =
                      beneficiaryByReservation[reservation.id] ??
                      (reservation.requested_by && activeProfileIds.has(reservation.requested_by)
                        ? reservation.requested_by
                        : '')
                    const ocupadoPor = activeReservationsByTerritory.get(reservation.territory_id)
                    const requestedProfileIsNotActive =
                      Boolean(reservation.requested_by) &&
                      !activeProfileIds.has(reservation.requested_by ?? '')

                    return (
                      <article key={reservation.id} className="personal-reservation-card">
                        <div>
                          <strong>{territoryName}</strong>
                          <p>
                            {reservation.requested_by
                              ? `Lo pide ${requestedByName} · ${groupsByProfile.get(reservation.requested_by) ?? 'Sin grupo'}`
                              : 'Pedido sin persona vinculada'}
                          </p>
                          {reservation.reserved_for && reservation.reserved_for !== requestedByName ? (
                            <p>Nombre escrito en el pedido: {reservation.reserved_for}</p>
                          ) : null}
                          <small>Pedido el {formatDateTime(reservation.requested_at)}</small>

                          {ocupadoPor ? (
                            <div className="form-feedback error" role="alert">
                              Este territorio ya lo tiene{' '}
                              {ocupadoPor.assigned_to
                                ? profileDisplay(ocupadoPor.assigned_to, profilesById)
                                : 'alguien sin persona vinculada'}{' '}
                              desde {formatDate(ocupadoPor.reserved_at)}. Para aprobar este pedido, primero hay
                              que devolverlo en Activos. Si no, se le daría a dos personas.
                            </div>
                          ) : null}
                          {requestedProfileIsNotActive ? (
                            <div className="form-feedback error">
                              Quien lo pidió ya no figura entre las personas activas. Elegí a quién se
                              le da; no se asocia solo por el nombre escrito.
                            </div>
                          ) : null}
                          {!reservation.requested_by ? (
                            <div className="form-feedback error">
                              Esta solicitud no tiene solicitante vinculado. Requiere revisión manual.
                            </div>
                          ) : null}

                          <div className="form-stack">
                            <label>
                              A quién se le da
                              <Desplegable
                                etiqueta="Elegir persona"
                                valor={selectedBeneficiary}
                                alElegir={(value) =>
                                  setReservationBeneficiary(reservation.id, value)
                                }
                                deshabilitado={isSaving || activeProfiles.length === 0}
                                opciones={profileOptions}
                              />
                            </label>

                            <label>
                              Nota de decisión
                              <textarea
                                value={decisionNotes[reservation.id] ?? ''}
                                onChange={(event) =>
                                  setReservationNote(reservation.id, event.target.value)
                                }
                                placeholder="Obligatoria si rechazás; opcional si aprobás"
                                maxLength={2000}
                                rows={3}
                                disabled={isSaving}
                              />
                              <small>Lo lee el hermano tal como lo escribas.</small>
                            </label>

                            <div className="module-table-actions">
                              <button
                                type="button"
                                className="primary-button"
                                onClick={() => void handleReservationAction(reservation, 'aprobar')}
                                disabled={isSaving || Boolean(ocupadoPor)}
                              >
                                <Icono nombre="completo" tamaño={18} />
                                {isSaving ? 'Procesando…' : 'Aprobar'}
                              </button>
                              <button
                                type="button"
                                className="danger-button"
                                onClick={() => void handleReservationAction(reservation, 'rechazar')}
                                disabled={isSaving}
                              >
                                <Icono nombre="error" tamaño={18} />
                                {isSaving ? 'Procesando…' : 'Rechazar'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            {legacyActiveReservations.length > 0 ? (
              <section className="panel personal-alert-panel" hidden={view !== 'activos'}>
                <p className="eyebrow">Revisión manual</p>
                <h3>
                  {legacyActiveReservations.length === 1
                    ? 'Hay una reserva activa antigua sin persona vinculada.'
                    : `Hay ${legacyActiveReservations.length} reservas activas antiguas sin persona vinculada.`}
                </h3>
                <p>Usá “Vincular persona” en cada fila para dejarlo resuelto.</p>
              </section>
            ) : null}

            <section className="panel module-registry-panel" hidden={view !== 'activos'}>
              <div className="module-registry-toolbar">
                <div>
                  <h3 className="sr-only">Territorios activos</h3>
                  {/* El aviso «N hace más de un mes» era un panel aparte que
                      repetía los nombres de abajo. Queda la cuenta acá y la
                      marca en cada fila, donde se decide. */}
                  <p className="personal-resumen">
                    {activeReservations.length === 1
                      ? '1 territorio dado'
                      : `${activeReservations.length} territorios dados`}
                    {overdueReservations.length > 0
                      ? ` · ${overdueReservations.length} hace más de un mes`
                      : ''}
                  </p>
                </div>
                <button type="button" className="primary-button" onClick={() => setAssignmentOpen(true)}>
                  <Icono nombre="reservar" tamaño={18} />
                  Asignar territorio
                </button>
              </div>

              {filteredActiveReservations.length === 0 ? (
                <Vacio
                  hay={activeReservations.length}
                  sinNada="No hay territorios personales activos."
                  comoEmpezar="Con «Asignar territorio» le das uno a una persona."
                  filtrados="Ninguna asignación coincide con la búsqueda."
                />
              ) : (
                <div className="personal-reservation-list personal-filas">
                  {filteredActiveReservations.map((reservation) => {
                    const territoryName =
                      rotuloTerritorio(territoriesById.get(reservation.territory_id)?.name)
                    const days = getReservedDays(reservation.reserved_at)
                    const vencido = isMonthOld(reservation.reserved_at)
                    const isLegacy = !reservation.assigned_to
                    const selectedBeneficiary = beneficiaryByReservation[reservation.id] ?? ''
                    const avance = progress.get(reservation.territory_id)
                    const ultimaMarca = reservation.assigned_to
                      ? lastMarks.get(`${reservation.territory_id}|${reservation.assigned_to}`)
                      : undefined
                    const esMio = Boolean(profile?.id) && reservation.assigned_to === profile?.id

                    // Una fila = qué territorio y desde cuándo · quién lo tiene ·
                    // cuánto avanzó · qué se puede hacer. Las columnas tienen el
                    // mismo ancho en todas las filas para leerlas de arriba abajo.
                    return (
                      <article key={reservation.id} className="personal-reservation-card personal-fila">
                        <div className="personal-fila-que">
                          <strong className="personal-nombre-largo" title={territoryName}>{territoryName}</strong>
                          <small>
                            Desde el {formatDate(reservation.reserved_at)}
                            {days === null ? '' : ` · ${days === 1 ? '1 día' : `${days} días`}`}
                          </small>
                          {vencido ? (
                            <span className="status-pill status-pendiente">Más de un mes</span>
                          ) : null}
                        </div>

                        <div className="personal-fila-quien">
                          <p>
                            {isLegacy
                              ? 'Sin persona vinculada'
                              : profileDisplay(reservation.assigned_to, profilesById)}
                          </p>
                          {reservation.assigned_to ? (
                            <small>{groupsByProfile.get(reservation.assigned_to) ?? 'Sin grupo'}</small>
                          ) : null}
                        </div>

                        <div className="personal-fila-avance">
                          {avance && avance.percent !== null ? (
                            <span className="personal-barra" aria-hidden="true">
                              <i style={{ width: `${Math.max(0, Math.min(100, avance.percent))}%` }} />
                            </span>
                          ) : null}
                          <p>
                            {progressLoading && !avance
                              ? 'Leyendo lo recorrido…'
                              : avance
                                ? `${avance.recorridas} de ${avance.total} ${avance.total === 1 ? 'cuadra' : 'cuadras'}${avance.percent === null ? '' : ` · ${avance.percent} %`}`
                                : progressError
                                  ? 'No se pudo leer lo recorrido'
                                  : 'Sin cuadras marcadas'}
                          </p>
                          {reservation.assigned_to ? (
                            <small>
                              {ultimaMarca ? `Última marca ${haceCuanto(ultimaMarca)}` : 'Todavía no marcó nada'}
                            </small>
                          ) : null}
                        </div>

                        <div className="personal-fila-acciones">
                          {esMio ? (
                            <Link className="ghost-button" to="/predicacion">
                              <Icono nombre="marcar" tamaño={18} />
                              Marcar
                            </Link>
                          ) : null}
                          <Link
                            className="ghost-button"
                            to={`/mapas?territorio=${reservation.territory_id}&vista=cobertura`}
                          >
                            <Icono nombre="cobertura" tamaño={18} />
                            Ver lo marcado
                          </Link>
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => void handleReservationAction(reservation, 'devolver')}
                            disabled={isSaving}
                          >
                            <Icono nombre="mover" tamaño={18} />
                            Devolver
                          </button>
                        </div>

                        {reservation.assigned_to && !activeProfileIds.has(reservation.assigned_to) ? (
                          <div className="form-feedback error personal-fila-extra">
                            La persona asignada ya no aparece entre las personas activas. Revisá el
                            vínculo; no se reemplaza automáticamente.
                          </div>
                        ) : null}

                        {isLegacy ? (
                          <div className="form-stack personal-fila-extra">
                            <label>
                              Vincular con una persona
                              <Desplegable
                                etiqueta="Elegir persona"
                                valor={selectedBeneficiary}
                                alElegir={(value) =>
                                  setReservationBeneficiary(reservation.id, value)
                                }
                                deshabilitado={isSaving || activeProfiles.length === 0}
                                opciones={profileOptions}
                              />
                            </label>
                            <label>
                              Nota de revisión
                              <textarea
                                value={decisionNotes[reservation.id] ?? ''}
                                onChange={(event) =>
                                  setReservationNote(reservation.id, event.target.value)
                                }
                                placeholder="Opcional; deja constancia de cómo se resolvió"
                                maxLength={2000}
                                rows={2}
                                disabled={isSaving}
                              />
                            </label>
                            <button
                              type="button"
                              className="primary-button"
                              onClick={() => void handleLinkLegacy(reservation)}
                              disabled={isSaving}
                            >
                              <Icono nombre="persona" tamaño={18} />
                              {isSaving ? 'Procesando…' : 'Vincular persona'}
                            </button>
                          </div>
                        ) : null}
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="panel module-registry-panel" hidden={view !== 'activos'}>
              <details className="para-revisar-como">
              <summary>Territorios libres ({freeTerritories.length}) · tocá uno para asignarlo</summary>
              {freeTerritories.length === 0 ? (
                <p>Todos los territorios están asignados.</p>
              ) : (
                <ul className="personal-free-list">
                  {freeTerritories.map((territory) => (
                    <li key={territory.id}>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => {
                          setManualTerritoryId(territory.id)
                          setAssignmentOpen(true)
                        }}
                      >
                        <Icono nombre="reservar" tamaño={18} />
                        <span className="personal-free-nombre" title={rotuloTerritorio(territory.name)}>
                          {rotuloTerritorio(territory.name)}
                        </span>
                        {pendingByTerritory.has(territory.id) ? <span> · tiene un pedido pendiente</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              </details>
            </section>

            <Modal abierto={assignmentOpen} alCerrar={() => setAssignmentOpen(false)} titulo="Asignar territorio" bajada="Elegí una persona y un territorio disponible.">
            <section>
                <p>
                  Para dar un territorio sin que haya un pedido. No se puede dar uno que ya está activo.
                </p>

                <form className="form-stack" onSubmit={handleManualAssignment}>
                  <label>
                    Territorio
                    <Desplegable
                      etiqueta="Elegir territorio"
                      valor={manualTerritoryId}
                      alElegir={setManualTerritoryId}
                      deshabilitado={isSaving || territories.length === 0}
                      opciones={territoryOptions}
                    />
                  </label>

                  <label>
                    Persona
                    <Desplegable
                      etiqueta="Elegir persona"
                      valor={manualAssignedTo}
                      alElegir={setManualAssignedTo}
                      deshabilitado={isSaving || activeProfiles.length === 0}
                      opciones={profileOptions}
                    />
                  </label>

                  <label>
                    Nota
                    <textarea
                      value={manualNote}
                      onChange={(event) => setManualNote(event.target.value)}
                      placeholder="Opcional; por qué se asigna manualmente"
                      maxLength={2000}
                      rows={3}
                      disabled={isSaving}
                    />
                  </label>

                  <button
                    type="submit"
                    className="primary-button full-width"
                    disabled={
                      isSaving ||
                      !manualTerritoryId ||
                      !manualAssignedTo ||
                      territories.length === 0 ||
                      activeProfiles.length === 0
                    }
                  >
                    <Icono nombre="guardar" tamaño={18} />
                    {isSaving ? 'Procesando…' : 'Asignar'}
                  </button>
                </form>
            </section>
            </Modal>

            <Modal
              abierto={confirmando !== null}
              alCerrar={cerrarConfirmacion}
              titulo={confirmando?.action === 'rechazar' ? 'Rechazar el pedido' : 'Devolver el territorio'}
              bajada={
                !confirmando
                  ? undefined
                  : confirmando.action === 'rechazar'
                    ? `Es el pedido de ${confirmandoPersona} por ${confirmandoTerritorio}. La decisión queda en el historial.`
                    : confirmando.reservation.assigned_to
                      ? `${confirmandoTerritorio} deja de estar a nombre de ${confirmandoPersona} y queda libre para darlo de nuevo.`
                      : `${confirmandoTerritorio} deja de estar reservado y queda libre para darlo de nuevo.`
              }
            >
              {confirmando ? (
                <div className="form-stack personal-confirmacion">
                  {confirmando.action === 'rechazar' ? (
                    <p>
                      Motivo que va a leer: «{decisionNotes[confirmando.reservation.id]?.trim() ?? ''}»
                    </p>
                  ) : (
                    <label>
                      Motivo de la devolución (opcional)
                      <textarea
                        value={decisionNotes[confirmando.reservation.id] ?? ''}
                        onChange={(event) =>
                          setReservationNote(confirmando.reservation.id, event.target.value)
                        }
                        placeholder="Por qué se devuelve"
                        maxLength={2000}
                        rows={3}
                        disabled={isSaving}
                      />
                    </label>
                  )}
                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={cerrarConfirmacion}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className={confirmando.action === 'rechazar' ? 'danger-button' : 'primary-button'}
                      onClick={confirmarAccion}
                      disabled={isSaving}
                    >
                      <Icono nombre={confirmando.action === 'rechazar' ? 'error' : 'mover'} tamaño={18} />
                      {confirmando.action === 'rechazar' ? 'Sí, rechazar' : 'Devolver'}
                    </button>
                  </div>
                </div>
              ) : null}
            </Modal>

            <section className="panel module-registry-panel" hidden={view !== 'historial'}>
              <h3 className="sr-only">Historial de decisiones</h3>
              <p className="personal-resumen">
                {movements.length === 1 ? '1 movimiento' : `${movements.length} movimientos`}, del más nuevo al más viejo
              </p>

              {filteredMovements.length === 0 ? (
                <Vacio
                  hay={movements.length}
                  sinNada="Todavía no hay movimientos registrados."
                  comoEmpezar="Las solicitudes, aprobaciones, devoluciones y vínculos quedan acá."
                  filtrados="Ningún movimiento coincide con la búsqueda."
                />
              ) : (
                <div className="personal-reservation-list">
                  {filteredMovements.map((movement) => {
                    const reservation = reservationsById.get(movement.reserva_id)
                    const territoryName = reservation
                      ? rotuloTerritorio(territoriesById.get(reservation.territory_id)?.name)
                      : 'Territorio no disponible'

                    return (
                      <article key={movement.id} className="personal-reservation-card">
                        <div>
                          <span className={`status-pill ${statusClass(movement.estado_nuevo)}`}>
                            {movementText(movement)}
                          </span>
                          <strong>{territoryName}</strong>
                          <p>
                            {reservation
                              ? `Texto conservado: ${reservation.reserved_for || 'Sin texto cargado'}`
                              : `Reserva ${movement.reserva_id}`}
                          </p>
                          <small>
                            {formatDateTime(movement.created_at)} · Lo hizo:{' '}
                            {profileDisplay(movement.actor_id, profilesById)}
                          </small>
                          <small>
                            Estado: {statusText(movement.estado_anterior ?? 'inicio')} →{' '}
                            {statusText(movement.estado_nuevo)} · Para:{' '}
                            {profileDisplay(movement.assigned_to, profilesById)}
                          </small>
                          {movement.nota ? <p>Nota: {movement.nota}</p> : null}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
