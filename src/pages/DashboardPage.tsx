import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import type { SystemRole } from '../context/AuthTypes'
import { Desplegable } from '../components/Desplegable'
import { Modal } from '../components/Modal'
import { TerritorySuggestions } from '../components/TerritorySuggestions'
import { useAuth } from '../context/useAuth'
import { canManageAdministrators, effectiveSystemRole, isSystemRole } from '../lib/access'
import { decirElError } from '../lib/decirElError'
import { supabase } from '../lib/supabase'
import '../styles/inicio-admin.css'
import '../styles/panel-personas.css'
import { Icono } from '../components/Icono'
import { SalidasDeHoyYAyer, TerritoriosPersonalesTerminados } from '../components/InicioAvisos'
import { RenglonErrores } from '../components/RenglonErrores'
import { contarSalidasIncompletas, type SalidaProxima } from '../lib/inicioAvisos.ts'

// LOS ROLES QUE EL SERVIDOR DISTINGUE HOY (migración 20260908040000 y
// siguientes). Son tres cosas separadas y la pantalla las muestra separadas:
//   · nivel en el sistema  -> profiles.system_role
//   · cargo en el grupo    -> grupo_miembros.rol_en_grupo
//   · conductor            -> no es un rol: es el vínculo profiles.driver_id
// Los rótulos viejos de `profiles.role` (conductor, siervo, superintendente)
// y los tildes de módulos ya no dan ni quitan nada: no se ofrecen.
const NIVELES: Array<{ valor: SystemRole; nombre: string; puede: string }> = [
  {
    valor: 'miembro',
    nombre: 'Publicador',
    puede: 'Usa la app: ve las salidas, pide territorio personal y marca lo que predicó. No entra al panel.',
  },
  {
    valor: 'admin_territorios',
    nombre: 'Administrador de territorios',
    puede: 'Entra al panel: mapas, salidas, conductores, grupos y cuentas de publicadores. No cambia cuentas de administradores.',
  },
  {
    valor: 'superadmin',
    nombre: 'Superadministrador',
    puede: 'Todo lo del administrador y, además, nombra y quita administradores.',
  },
]

type CargoGrupo = 'publicador' | 'auxiliar' | 'siervo' | 'superintendente'

// Para el servidor los tres cargos pueden lo mismo; el nombre dice quién es
// quién en el grupo. Decirlo así es lo honesto.
const QUE_PUEDE_EL_ENCARGADO =
  'aprueba a quien pide entrar al grupo, guarda el punto y el código, programa las salidas del grupo, informa cómo salieron y decide los pedidos de territorio personal de su grupo.'
const CARGOS: Array<{ valor: CargoGrupo; nombre: string; puede: string }> = [
  { valor: 'publicador', nombre: 'Publicador (sin cargo)', puede: 'Está en el grupo y no administra nada.' },
  { valor: 'auxiliar', nombre: 'Auxiliar', puede: `Está a cargo junto al superintendente: ${QUE_PUEDE_EL_ENCARGADO}` },
  { valor: 'siervo', nombre: 'Siervo de grupo', puede: `Está a cargo del grupo: ${QUE_PUEDE_EL_ENCARGADO}` },
  { valor: 'superintendente', nombre: 'Superintendente', puede: `Está a cargo del grupo: ${QUE_PUEDE_EL_ENCARGADO}` },
]

type DriverOption = {
  id: string
  full_name: string
  status: 'activo' | 'pendiente' | 'inactivo'
}

type GroupOption = {
  id: string
  group_number: number | null
  group_name: string | null
}

type GroupMembership = {
  id: string
  profile_id: string
  group_id: string
  rol_en_grupo: CargoGrupo
  estado: 'pendiente' | 'confirmado' | 'retirado'
}

type BorradorFicha = {
  nivel: SystemRole
  cargo: CargoGrupo
  driverId: string
  groupId: string
  /** Solo cuenta si la persona pidió entrar al grupo y sigue esperando. */
  apruebaIngreso: boolean
}

export function DashboardPage() {
  const { profile, moduleAccess } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const section = searchParams.get('seccion') === 'usuarios' ? 'usuarios' : 'resumen'

  if (profile?.role !== 'admin' && moduleAccess.length === 0) return <Navigate to="/predicacion" replace />

  return (
    <div className="page">
      <Saludo />
      {profile?.role === 'admin' ? (
        <div className="segmentado dashboard-sections" role="tablist" aria-label="Sección de Inicio">
          <button type="button" role="tab" aria-selected={section === 'resumen'} onClick={() => setSearchParams({ seccion: 'resumen' })}>
            <Icono nombre="inicio" tamaño={18} />
            Resumen
          </button>
          <button type="button" role="tab" aria-selected={section === 'usuarios'} onClick={() => setSearchParams({ seccion: 'usuarios' })}>
            <Icono nombre="persona" tamaño={18} />
            Usuarios
          </button>
        </div>
      ) : null}
      {section === 'resumen' ? (
        <>
          <QueNecesitaAtencion />
          {profile?.role === 'admin' ? <TerritorySuggestions /> : null}
          {profile?.role === 'admin' ? <SalidasDeHoyYAyer /> : null}
          {profile?.role === 'admin' ? <TerritoriosPersonalesTerminados /> : null}
          {profile?.role === 'admin' ? <RenglonErrores /> : null}
        </>
      ) : profile?.role === 'admin' ? <UserAccessPanel /> : null}
    </div>
  )
}

/**
 * EL INICIO DEL ADMIN
 *
 * Antes esta pantalla explicaba el sistema: "arquitectura sugerida",
 * "React + Capacitor + Supabase", la lista de modulos disponibles. Eso
 * es un pitch, y le sirve a alguien que todavia no lo compro. Al que
 * entra todos los dias no le dice nada que no sepa.
 *
 * La vista del hermano abre distinto: "Buenas noches, Mateo. Las salidas
 * de hoy ya pasaron". Contesta que necesita ahora. Esto hace lo mismo
 * para el que administra: lo que esta esperando una decision suya, y
 * nada mas. Si no hay nada, lo dice y se calla.
 */
function Saludo() {
  const { profile } = useAuth()
  const hora = new Date().getHours()
  const momento = hora < 13 ? 'Buen día' : hora < 20 ? 'Buenas tardes' : 'Buenas noches'
  const nombre = (profile?.full_name || '').split(' ')[0]
  return (
    <section className="page-header">
      <div>
        <p className="eyebrow">Inicio</p>
        <h2>
          {momento}
          {nombre ? `, ${nombre}` : ''}.
        </h2>
      </div>
    </section>
  )
}

type Pendiente = {
  clave: string
  cuantos: number
  titulo: string
  detalle: string
  a: string
  accion: string
}

function QueNecesitaAtencion() {
  const { profile, managedUsers, managedUsersError, loadManagedUsers } = useAuth()
  const [items, setItems] = useState<Pendiente[] | null>(null)
  const [unavailable, setUnavailable] = useState<string[]>([])
  const [reload, setReload] = useState(0)
  const esAdmin = profile?.role === 'admin'

  const enEspera = useMemo(
    () =>
      managedUsers.filter(
        (u) => u.access_status === 'pending',
      ).length,
    [managedUsers],
  )

  useEffect(() => {
    if (!supabase || !esAdmin) {
      setItems([])
      setUnavailable(esAdmin ? ['conexión con la base'] : [])
      return
    }
    const cliente = supabase
    let vivo = true
    setItems(null)
    setUnavailable([])
    void (async () => {
      // Mostrar lo que sí se pudo consultar, pero jamás confundir errores con
      // cero pendientes ni afirmar que todo está al día.
      try {
      const cuenta = async (p: PromiseLike<{ count: number | null; error: unknown }>) => {
        try {
          const { count, error } = await p
          return error ? null : count
        } catch {
          return null
        }
      }
      const cuantas = { count: 'exact', head: true } as const

      // Solo la corrida que vale. La primera importacion fallo a mitad y
      // quedo marcada 'revertida' con sus 1.800 filas: contarlas aca
      // inflaba el numero -decia 94 cuando eran 59- y un tablero que
      // exagera es peor que no tenerlo, porque se le deja de creer.
      const { data: corridas, error: corridaError } = await cliente
        .from('importaciones')
        .select('id')
        .neq('estado', 'revertida')
        .order('corrida_at', { ascending: false })
        .limit(1)
      const corrida = corridaError ? null : (corridas as { id: string }[] | null)?.[0]?.id ?? null

      const [conflictos, sinConductor, solicitudes, ingresos, incompletas] = await Promise.all([
        corrida
          ? cuenta(
              cliente
                .from('importacion_registros')
                .select('id', cuantas)
                .eq('importacion_id', corrida)
                .eq('estado', 'conflicto'),
            )
          : Promise.resolve(corridaError ? null : 0),
        (async () => {
          const conTexto = await cuenta(
            cliente
              .from('salidas')
              .select('id', cuantas)
              .is('driver_id', null)
              .or('conductor_texto.is.null,conductor_texto.eq.')
              .gte('scheduled_for', new Date().toISOString()),
          )
          if (conTexto !== null) return conTexto
          return cuenta(
            cliente
              .from('salidas')
              .select('id', cuantas)
              .is('driver_id', null)
              .gte('scheduled_for', new Date().toISOString()),
          )
        })(),
        cuenta(
          cliente
            .from('territorio_personal_reservas')
            .select('id', cuantas)
            .eq('status', 'solicitada'),
        ),
        // Pedidos de ingreso a un grupo que nadie confirmó todavía.
        cuenta(
          cliente
            .from('grupo_miembros')
            .select('id', cuantas)
            .eq('estado', 'pendiente')
            .is('hasta', null),
        ),
        // Salidas que vienen y les falta el punto de encuentro o el territorio.
        (async () => {
          try {
            const { data, error } = await cliente
              .from('salidas')
              .select('tipo, territory_id, meeting_point_id, meeting_point_name')
              .gte('scheduled_for', new Date().toISOString())
              .limit(500)
            if (error) return null
            return contarSalidasIncompletas((data ?? []) as SalidaProxima[])
          } catch {
            return null
          }
        })(),
      ])
      if (!vivo) return
      setUnavailable([
        ...(conflictos === null ? ['conflictos de importación'] : []),
        ...(sinConductor === null ? ['salidas sin conductor'] : []),
        ...(solicitudes === null ? ['solicitudes de territorio'] : []),
        ...(ingresos === null ? ['pedidos de ingreso a grupos'] : []),
        ...(incompletas === null ? ['salidas sin punto o sin territorio'] : []),
      ])

      const lista: Pendiente[] = []
      if (enEspera > 0) {
        lista.push({
          clave: 'usuarios',
          cuantos: enEspera,
          titulo: enEspera === 1 ? 'Una persona espera acceso' : `${enEspera} personas esperan acceso`,
          detalle: '',
          a: '/?seccion=usuarios&filtro=pendientes',
          accion: 'Darles acceso',
        })
      }
      if (solicitudes) {
        lista.push({
          clave: 'solicitudes',
          cuantos: solicitudes,
          titulo:
            solicitudes === 1
              ? 'Un hermano pidió un territorio'
              : `${solicitudes} hermanos pidieron territorio`,
          detalle: '',
          a: '/territorio-personal',
          accion: 'Ver los pedidos',
        })
      }
      if (sinConductor) {
        lista.push({
          clave: 'conductor',
          cuantos: sinConductor,
          titulo:
            sinConductor === 1
              ? 'Una salida no tiene conductor'
              : `${sinConductor} salidas no tienen conductor`,
          detalle: '',
          a: '/salidas?agenda=sin-conductor',
          accion: 'Asignar conductor',
        })
      }
      if (incompletas && incompletas.sinPunto > 0) {
        const n = incompletas.sinPunto
        lista.push({
          clave: 'sin-punto',
          cuantos: n,
          titulo: n === 1 ? 'Una salida no tiene punto de encuentro' : `${n} salidas no tienen punto de encuentro`,
          detalle: '',
          a: '/salidas?agenda=sin-punto',
          accion: 'Elegir el punto',
        })
      }
      if (incompletas && incompletas.sinTerritorio > 0) {
        const n = incompletas.sinTerritorio
        lista.push({
          clave: 'sin-territorio',
          cuantos: n,
          titulo: n === 1 ? 'Una salida no tiene territorio' : `${n} salidas no tienen territorio`,
          detalle: '',
          a: '/salidas?agenda=sin-territorio',
          accion: 'Elegir el territorio',
        })
      }
      if (ingresos) {
        lista.push({
          clave: 'ingresos',
          cuantos: ingresos,
          titulo: ingresos === 1 ? 'Una persona pidió entrar a un grupo' : `${ingresos} personas pidieron entrar a un grupo`,
          detalle: '',
          a: '/grupos',
          accion: 'Ver los pedidos',
        })
      }
      if (conflictos) {
        lista.push({
          clave: 'excel',
          cuantos: conflictos,
          titulo: `${conflictos} filas del Excel esperan tu decisión`,
          detalle: 'Ninguna cuenta las resuelve: la casilla dice una cosa y la observación otra.',
          a: '/importacion',
          accion: 'Revisarlas',
        })
      }
      setItems(lista)
      } catch {
        if (vivo) { setUnavailable(['pendientes del sistema']); setItems([]) }
      }
    })()
    return () => {
      vivo = false
    }
  }, [esAdmin, enEspera, reload])

  if (!esAdmin) return null

  if (items === null) {
    return (
      <section className="panel">
        <p className="lead">Viendo qué quedó pendiente…</p>
      </section>
    )
  }

  const missing = [...unavailable, ...(managedUsersError ? ['personas que esperan acceso'] : [])]
  const warning = missing.length ? <div className="form-feedback error" role="alert">
    <p>No se pudo comprobar: {missing.join(', ')}. No podemos afirmar que esté todo al día.</p>
    <button type="button" className="secondary-button" onClick={() => {
      setReload(value => value + 1)
      if (managedUsersError) void loadManagedUsers().catch(() => setUnavailable(current => [...current, 'accesos']))
    }}><Icono nombre="reintentar" tamaño={18} />Volver a consultar pendientes</button>
  </div> : null

  if (!items.length && !missing.length) {
    return (
      <section className="panel inicio-tranquilo">
        <p><strong>Al día.</strong> No hay nada esperándote.</p>
      </section>
    )
  }

  return (
    <section className="panel">
      {warning}
      <p className="eyebrow">Te está esperando</p>
      <ul className="inicio-lista">
        {items.map((p) => (
          <li key={p.clave}>
            <span className="inicio-cuantos">{p.cuantos}</span>
            <span className="inicio-texto">
              <strong>{p.titulo}</strong>
              {p.detalle ? <small>{p.detalle}</small> : null}
            </span>
            <Link to={p.a} className="inicio-accion">
              {p.accion} <Icono nombre="siguiente" tamaño={17} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function UserAccessPanel() {
  const {
    contexto,
    deactivateUser,
    loadManagedUsers,
    managedUsers,
    managedUsersError,
    profile,
    updateUserAccess,
  } = useAuth()
  const location = useLocation()
  const esSuper = canManageAdministrators(profile, contexto)
  const [drivers, setDrivers] = useState<DriverOption[]>([])
  const [groups, setGroups] = useState<GroupOption[]>([])
  const [membresias, setMembresias] = useState<Record<string, GroupMembership | undefined>>({})
  const [niveles, setNiveles] = useState<Record<string, SystemRole>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const initialFilter = new URLSearchParams(location.search).get('filtro')
  const [userFilter, setUserFilter] = useState<'todos' | 'pendientes' | 'activos' | 'inactivos'>(
    initialFilter === 'pendientes' || initialFilter === 'activos' || initialFilter === 'inactivos'
      ? initialFilter
      : 'todos',
  )
  // La ficha abierta: una sola a la vez, con un solo borrador y un solo «Guardar».
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<BorradorFicha | null>(null)
  const [confirmaBaja, setConfirmaBaja] = useState(false)
  const [errorFicha, setErrorFicha] = useState<string | null>(null)
  // La ficha se puede cerrar (Escape) mientras se guarda. Si el guardado
  // falla después, el error va a la pantalla: nadie lo vería en una hoja cerrada.
  const fichaAbierta = useRef<string | null>(null)
  const avisarError = (userId: string, mensaje: string) => {
    if (fichaAbierta.current === userId) setErrorFicha(mensaje)
    else setError(mensaje)
  }

  const pendingUsers = useMemo(
    () => managedUsers.filter((user) => user.access_status === 'pending'),
    [managedUsers],
  )
  const approvedUsers = useMemo(
    () => managedUsers.filter((user) => user.access_status === 'active'),
    [managedUsers],
  )
  const inactiveUsers = useMemo(
    () => managedUsers.filter((user) => user.access_status === 'inactive'),
    [managedUsers],
  )
  const pendingGroupMembers = useMemo(
    () => managedUsers.filter((user) => user.miembroEstado === 'pendiente').length,
    [managedUsers],
  )
  const visibleUsers = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase('es-AR')
    return managedUsers.filter((user) => {
      const matchesFilter =
        userFilter === 'todos' ||
        (userFilter === 'pendientes' && user.access_status === 'pending') ||
        (userFilter === 'activos' && user.access_status === 'active') ||
        (userFilter === 'inactivos' && user.access_status === 'inactive')
      if (!matchesFilter) return false
      if (!query) return true
      return [user.full_name, user.username, user.auth_email, user.groupName, user.groupNumber]
        .filter((value) => value != null)
        .join(' ')
        .toLocaleLowerCase('es-AR')
        .includes(query)
    })
  }, [managedUsers, searchTerm, userFilter])

  const loadDrivers = useCallback(async () => {
    if (!supabase || profile?.role !== 'admin') {
      setDrivers([])
      return
    }

    const { data, error: loadError } = await supabase
      .from('conductores')
      .select('id, full_name, status')
      .order('full_name', { ascending: true })

    if (loadError) {
      setError(decirElError(loadError))
      setDrivers([])
      return
    }

    setDrivers((data as DriverOption[]) ?? [])
  }, [profile?.role])

  const loadGroups = useCallback(async () => {
    if (!supabase || profile?.role !== 'admin') {
      setGroups([])
      setMembresias({})
      return
    }

    const [{ data: groupRows, error: groupsError }, { data: memberRows, error: membersError }] = await Promise.all([
      supabase
        .from('grupos_servicio')
        .select('id, group_number, group_name')
        .order('group_number', { ascending: true, nullsFirst: false })
        .order('group_name', { ascending: true }),
      supabase
        .from('grupo_miembros')
        .select('id, profile_id, group_id, rol_en_grupo, estado')
        .is('hasta', null),
    ])

    if (groupsError || membersError) {
      setError(decirElError(groupsError ?? membersError))
      return
    }

    setGroups((groupRows as GroupOption[]) ?? [])
    setMembresias(Object.fromEntries(
      ((memberRows as GroupMembership[]) ?? []).map((membership) => [membership.profile_id, membership]),
    ))
  }, [profile?.role])

  // El nivel del sistema vive en `profiles.system_role`. Si esa lectura
  // falla, la fila cae al rótulo histórico (`role`) y no se inventa nada.
  const loadNiveles = useCallback(async () => {
    if (!supabase || profile?.role !== 'admin') {
      setNiveles({})
      return
    }
    const { data, error: loadError } = await supabase.from('profiles').select('id, system_role')
    if (loadError) {
      setNiveles({})
      return
    }
    setNiveles(Object.fromEntries(
      ((data as Array<{ id: string; system_role: unknown }>) ?? [])
        .filter((fila) => isSystemRole(fila.system_role))
        .map((fila) => [fila.id, fila.system_role as SystemRole]),
    ))
  }, [profile?.role])

  useEffect(() => {
    void Promise.all([loadDrivers(), loadGroups(), loadNiveles()])
  }, [loadDrivers, loadGroups, loadNiveles])

  const refreshAccessPanel = async () => {
    setError(null)
    setFeedback(null)
    setIsRefreshing(true)

    await Promise.all([loadManagedUsers(), loadDrivers(), loadGroups(), loadNiveles()])

    setFeedback(
      `Panel actualizado ${new Intl.DateTimeFormat('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date())}.`,
    )
    setIsRefreshing(false)
  }

  useEffect(() => {
    if (location.hash !== '#accesos') return
    document.getElementById('accesos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash, pendingUsers.length, approvedUsers.length])

  type Usuario = (typeof managedUsers)[number]

  const nivelDe = (user: Usuario): SystemRole =>
    niveles[user.id] ?? effectiveSystemRole({ role: user.role, system_role: user.system_role })

  const nombreDe = (user: Usuario) =>
    user.full_name || user.username || user.auth_email || 'Sin nombre'

  const nombreDeGrupo = (group: GroupOption | undefined) =>
    !group
      ? ''
      : group.group_number
        ? `Grupo ${group.group_number}${group.group_name && group.group_name !== `Grupo ${group.group_number}` ? ` · ${group.group_name}` : ''}`
        : group.group_name || 'Grupo sin nombre'

  const abrirFicha = (user: Usuario) => {
    const membresia = membresias[user.id]
    setBorrador({
      nivel: nivelDe(user),
      cargo: membresia?.rol_en_grupo ?? 'publicador',
      driverId: user.driver_id ?? '',
      groupId: membresia?.group_id ?? '',
      apruebaIngreso: false,
    })
    setConfirmaBaja(false)
    setErrorFicha(null)
    setEditingUserId(user.id)
    fichaAbierta.current = user.id
  }

  const cerrarFicha = useCallback(() => {
    fichaAbierta.current = null
    setEditingUserId(null)
    setBorrador(null)
    setConfirmaBaja(false)
    setErrorFicha(null)
  }, [])

  const fichaUser = editingUserId
    ? managedUsers.find((user) => user.id === editingUserId) ?? null
    : null

  const guardarFicha = async () => {
    if (!supabase || !fichaUser || !borrador) return
    const user = fichaUser
    const membresia = membresias[user.id]
    const nivelActual = nivelDe(user)
    setErrorFicha(null)
    setFeedback(null)
    setIsSaving(true)

    try {
      // 1. Cuenta: estado, nivel y vínculo con el conductor.
      const cambiaCuenta =
        user.access_status !== 'active' ||
        borrador.nivel !== nivelActual ||
        borrador.driverId !== (user.driver_id ?? '')
      if (cambiaCuenta) {
        const result = await updateUserAccess(
          user.id,
          borrador.nivel === 'miembro' ? 'viewer' : 'admin',
          [],
          borrador.driverId || null,
        )
        if (result.error) throw new Error(result.error)
        // `administrar_acceso` deja «administrador» (o conserva al
        // superadministrador que ya lo era): el paso a o desde
        // superadministrador tiene su propia función en el servidor.
        const quedo: SystemRole =
          borrador.nivel === 'miembro'
            ? 'miembro'
            : nivelActual === 'superadmin' ? 'superadmin' : 'admin_territorios'
        if (quedo !== borrador.nivel) {
          const { error: nivelError } = await supabase.rpc('administrar_nivel_sistema', {
            p_user_id: user.id,
            p_system_role: borrador.nivel,
            p_motivo: null,
          })
          if (nivelError) throw nivelError
        }
      }

      // 2. Grupo. Cambiarlo abre una membresía nueva, sin cargo.
      const grupoActual = membresia?.group_id ?? ''
      const groupId = borrador.groupId
      const cambiaGrupo = groupId !== grupoActual
      let miembroId: string | null = membresia?.id ?? null
      if (cambiaGrupo || (borrador.apruebaIngreso && membresia?.estado === 'pendiente')) {
        const { data, error: grupoError } = await supabase.rpc('administrar_grupo_usuario', {
          p_profile_id: user.id,
          p_group_id: groupId || null,
        })
        if (grupoError) throw grupoError
        miembroId = (data as string | null) ?? null
      }

      // 3. Cargo dentro del grupo.
      const cargoActual: CargoGrupo = cambiaGrupo ? 'publicador' : membresia?.rol_en_grupo ?? 'publicador'
      if (groupId && miembroId && borrador.cargo !== cargoActual) {
        const { error: cargoError } = await supabase.rpc('confirmar_miembro', {
          p_miembro_id: miembroId,
          p_accion: 'cambiar_rol',
          p_rol: borrador.cargo,
        })
        if (cargoError) throw cargoError
      }

      await Promise.all([loadManagedUsers(), loadGroups(), loadNiveles()])
      setFeedback(
        user.access_status === 'pending'
          ? `Listo, ${nombreDe(user)} ya puede entrar.`
          : user.access_status === 'inactive'
            ? `Listo, ${nombreDe(user)} quedó reactivado.`
            : `Listo, se guardaron los cambios de ${nombreDe(user)}.`,
      )
      cerrarFicha()
    } catch (saveError) {
      // Puede haberse guardado una parte: se relee para que la ficha y la
      // lista muestren lo que de verdad quedó en el servidor.
      avisarError(user.id, decirElError(saveError as Parameters<typeof decirElError>[0]))
      await Promise.all([loadManagedUsers(), loadGroups(), loadNiveles()])
    } finally {
      setIsSaving(false)
    }
  }

  const darDeBaja = async () => {
    if (!fichaUser) return
    const user = fichaUser
    setErrorFicha(null)
    setFeedback(null)
    setIsSaving(true)

    const result = await deactivateUser(user.id)

    if (result.error) {
      avisarError(user.id, decirElError(new Error(result.error)))
    } else {
      await loadNiveles()
      setFeedback(`Listo, ${nombreDe(user)} quedó dado de baja.`)
      cerrarFicha()
    }

    setIsSaving(false)
  }

  const renderFila = (user: Usuario) => {
    const nivel = nivelDe(user)
    const membresia = membresias[user.id]
    const grupo = membresia ? nombreDeGrupo(groups.find((g) => g.id === membresia.group_id)) : ''
    const cargo = membresia && membresia.rol_en_grupo !== 'publicador'
      ? CARGOS.find((c) => c.valor === membresia.rol_en_grupo)?.nombre
      : null
    const pendiente = user.access_status === 'pending'
    const inactivo = user.access_status === 'inactive'

    return (
      <li key={user.id} className={pendiente ? 'pp-fila pp-fila-pendiente' : 'pp-fila'}>
        <div className="pp-quien">
          <strong>{nombreDe(user)}</strong>
          <span>{user.auth_email || 'Sin email en la cuenta'}</span>
        </div>
        {user.requestOnly ? (
          <div className="pp-roles">
            <span>Todavía sin cuenta</span>
          </div>
        ) : (
          <div className="pp-roles">
            <span>
              {NIVELES.find((n) => n.valor === nivel)?.nombre}
              {user.driver_id ? ' · Conductor' : ''}
            </span>
            <span>
              {grupo || user.groupName || 'Sin grupo'}
              {cargo ? ` · ${cargo}` : ''}
              {membresia?.estado === 'pendiente' || user.miembroEstado === 'pendiente'
                ? ' · espera la aprobación del grupo'
                : ''}
            </span>
          </div>
        )}
        <span
          className={
            pendiente
              ? 'status-pill status-pendiente pp-estado'
              : inactivo
                ? 'status-pill status-inactivo pp-estado'
                : 'status-pill status-activo pp-estado'
          }
        >
          <Icono nombre={pendiente ? 'pendiente' : inactivo ? 'cerrar' : 'tilde'} tamaño={14} />
          {user.requestOnly
            ? 'Solicitud recibida'
            : pendiente ? 'Espera autorización' : inactivo ? 'Dado de baja' : 'Autorizado'}
        </span>
        <button
          type="button"
          className="secondary-button pp-accion"
          onClick={() => abrirFicha(user)}
        >
          {user.requestOnly ? 'Ver' : pendiente ? 'Revisar' : 'Editar'}
        </button>
      </li>
    )
  }

  const renderFicha = (user: Usuario, draft: BorradorFicha) => {
    const membresia = membresias[user.id]
    const nivelActual = nivelDe(user)
    const esPropio = user.id === profile?.id
    const soloPedido = Boolean(user.requestOnly)
    // El servidor no deja que un administrador toque la cuenta de otro
    // administrador: eso es del superadministrador.
    const puedeCuenta = !soloPedido && (esSuper || nivelActual === 'miembro')
    const puedeNivel = puedeCuenta && esSuper && !esPropio
    const puedeBaja = puedeCuenta && !esPropio && user.access_status !== 'inactive'
    const ingresoPendiente =
      membresia?.estado === 'pendiente' && draft.groupId === membresia.group_id
    const cargoElegido = CARGOS.find((c) => c.valor === draft.cargo)
    const nivelElegido = NIVELES.find((n) => n.valor === draft.nivel)
    const cambia = (parte: Partial<BorradorFicha>) =>
      setBorrador((actual) => (actual ? { ...actual, ...parte } : actual))

    if (confirmaBaja) {
      return (
        <div className="pp-ficha">
          <p>
            Deja de poder entrar hasta que lo reactives. Pierde su nivel y el vínculo con su
            ficha de conductor: al reactivarlo vuelve como publicador y hay que vincularlo de nuevo.
            Su grupo y lo que ya predicó no se tocan.
          </p>
          {errorFicha ? <div className="form-feedback error" role="alert">{errorFicha}</div> : null}
          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={() => setConfirmaBaja(false)} disabled={isSaving}>
              Volver
            </button>
            <button type="button" className="danger-button" onClick={() => void darDeBaja()} disabled={isSaving}>
              {isSaving ? 'Dando de baja...' : 'Sí, dar de baja'}
            </button>
          </div>
        </div>
      )
    }

    // Una solicitud sin cuenta no tiene nada para editar: se dice y listo.
    if (soloPedido) {
      return (
        <div className="pp-ficha">
          <p>
            Pidió acceso pero su cuenta todavía no está creada: no hay nada que autorizar.
            Si no puede entrar, fijate que haya confirmado el email.
          </p>
          <div className="form-actions">
            <button type="button" className="primary-button" onClick={cerrarFicha}>
              Entendido
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="pp-ficha">
        {puedeNivel ? (
          <fieldset className="pp-bloque" disabled={isSaving}>
            <legend>Nivel en el sistema</legend>
            {NIVELES.map((nivel) => (
              <label key={nivel.valor} className="pp-opcion">
                <input
                  type="radio"
                  name="pp-nivel"
                  checked={draft.nivel === nivel.valor}
                  onChange={() => cambia({ nivel: nivel.valor })}
                />
                <span>
                  <strong>{nivel.nombre}</strong>
                  <small>{nivel.puede}</small>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          // Quien no puede cambiar el nivel no ve tres opciones apagadas:
          // ve cuál tiene la persona, qué puede hacer y quién lo cambia.
          <div className="pp-bloque">
            <p className="pp-dato">
              <span>Nivel en el sistema</span>
              <strong>{nivelElegido?.nombre}</strong>
            </p>
            <p className="pp-nota">{nivelElegido?.puede}</p>
            <p className="pp-nota">
              {esPropio
                ? 'Tu propio nivel lo cambia otro superadministrador.'
                : 'El nivel lo cambia un superadministrador.'}
            </p>
          </div>
        )}

        <div className="pp-bloque">
          <label>
            Grupo al que pertenece
            <Desplegable
              etiqueta="Grupo al que pertenece"
              valor={draft.groupId}
              deshabilitado={isSaving}
              alElegir={(valor) =>
                cambia({
                  groupId: valor,
                  cargo: valor === (membresia?.group_id ?? '') ? membresia?.rol_en_grupo ?? 'publicador' : 'publicador',
                  apruebaIngreso: false,
                })
              }
              opciones={[
                { valor: '', texto: 'Sin grupo' },
                ...groups.map((group) => ({ valor: group.id, texto: nombreDeGrupo(group) })),
              ]}
            />
          </label>
          {ingresoPendiente ? (
            <label className="pp-opcion">
              <input
                type="checkbox"
                checked={draft.apruebaIngreso}
                disabled={isSaving}
                onChange={(event) => cambia({ apruebaIngreso: event.target.checked })}
              />
              <span>
                <strong>Aprobar su ingreso al grupo</strong>
                <small>Pidió entrar y espera la aprobación de quien está a cargo del grupo.</small>
              </span>
            </label>
          ) : null}
          <label>
            Cargo en el grupo
            <Desplegable
              etiqueta="Cargo en el grupo"
              valor={draft.cargo}
              deshabilitado={isSaving || !draft.groupId || (ingresoPendiente && !draft.apruebaIngreso)}
              alElegir={(valor) => cambia({ cargo: valor as CargoGrupo })}
              opciones={CARGOS.map((cargo) => ({ valor: cargo.valor, texto: cargo.nombre }))}
            />
          </label>
          <p className="pp-nota">
            {draft.groupId ? cargoElegido?.puede : 'Sin grupo no hay cargo que asignar.'}
          </p>
        </div>

        <div className="pp-bloque">
          <label>
            Conductor vinculado
            <Desplegable
              etiqueta="Conductor vinculado"
              valor={draft.driverId}
              deshabilitado={isSaving || !puedeCuenta}
              alElegir={(valor) => cambia({ driverId: valor })}
              opciones={[
                { valor: '', texto: 'No es conductor' },
                ...drivers.map((driver) => ({
                  valor: driver.id,
                  texto:
                    driver.status === 'activo'
                      ? driver.full_name
                      : `${driver.full_name} (${driver.status === 'inactivo' ? 'desactivado' : 'pendiente'})`,
                })),
              ]}
            />
          </label>
          <p className="pp-nota">
            Conductor no es un nivel: es su ficha en Conductores. Vincularla le deja informar cómo salieron sus salidas.
          </p>
          {!puedeCuenta ? (
            <p className="pp-nota">
              Es la cuenta de un administrador: su nivel, su conductor y su baja los cambia un superadministrador.
            </p>
          ) : null}
        </div>

        {errorFicha ? <div className="form-feedback error" role="alert">{errorFicha}</div> : null}

        <div className="form-actions pp-pie">
          {puedeBaja ? (
            <button type="button" className="pp-baja" onClick={() => setConfirmaBaja(true)} disabled={isSaving}>
              Dar de baja
            </button>
          ) : null}
          <button type="button" className="secondary-button" onClick={cerrarFicha} disabled={isSaving}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void guardarFicha()}
            disabled={isSaving || (user.access_status !== 'active' && !puedeCuenta)}
          >
            {isSaving
              ? 'Guardando...'
              : user.access_status === 'pending'
                ? 'Autorizar acceso'
                : user.access_status === 'inactive'
                  ? 'Reactivar'
                  : 'Guardar'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <section className="panel admin-access-panel" id="accesos">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Administración</p>
          <h3>Personas y permisos</h3>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={() => void refreshAccessPanel()}
          disabled={isRefreshing}
        >
          <Icono nombre="reintentar" tamaño={18} />
          {isRefreshing ? 'Actualizando...' : 'Actualizar'}
        </button>
      </div>

      {error ? <div className="form-feedback error" role="alert">{error}</div> : null}
      {managedUsersError ? <div className="form-feedback error" role="alert">{managedUsersError}</div> : null}
      {feedback ? <div className="form-feedback success" role="status">{feedback}</div> : null}

      {pendingGroupMembers > 0 ? (
        <div className="status-card">
          <strong>{pendingGroupMembers} {pendingGroupMembers === 1 ? 'persona espera' : 'personas esperan'} la aprobación de su grupo.</strong>
          <Link to="/grupos">Abrir Grupos</Link>
        </div>
      ) : null}

      <div className="module-registry-toolbar admin-users-toolbar">
        <label className="module-search-field">
          <span className="sr-only">Buscar persona</span>
          <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Buscar por nombre, email o grupo" />
        </label>
        <Desplegable
          etiqueta="Estado"
          valor={userFilter}
          alElegir={(value) => setUserFilter(value as typeof userFilter)}
          opciones={[
            { valor: 'todos', texto: `Todos (${managedUsers.length})` },
            { valor: 'pendientes', texto: `Esperan autorización (${pendingUsers.length})` },
            { valor: 'activos', texto: `Autorizados (${approvedUsers.length})` },
            { valor: 'inactivos', texto: `Dados de baja (${inactiveUsers.length})` },
          ]}
        />
      </div>

      {visibleUsers.length === 0 ? (
        <div className="status-card">
          {managedUsers.length === 0
            ? 'Todavía no hay cuentas para mostrar.'
            : 'No hay personas que coincidan con la búsqueda y el filtro.'}
        </div>
      ) : (
        <ul className="pp-lista">{visibleUsers.map(renderFila)}</ul>
      )}

      <details className="pp-leyenda">
        <summary>Qué puede hacer cada rol</summary>
        <dl>
          {NIVELES.map((nivel) => (
            <div key={nivel.valor}>
              <dt>{nivel.nombre}</dt>
              <dd>{nivel.puede}</dd>
            </div>
          ))}
          {CARGOS.filter((cargo) => cargo.valor !== 'publicador').map((cargo) => (
            <div key={cargo.valor}>
              <dt>{cargo.nombre}</dt>
              <dd>{cargo.puede}</dd>
            </div>
          ))}
          <div>
            <dt>Conductor</dt>
            <dd>No es un nivel: es la cuenta vinculada a una ficha de Conductores. Puede informar cómo salieron sus salidas.</dd>
          </div>
        </dl>
      </details>

      <Modal
        abierto={Boolean(fichaUser && borrador)}
        alCerrar={cerrarFicha}
        titulo={
          fichaUser
            ? confirmaBaja ? `¿Dar de baja a ${nombreDe(fichaUser)}?` : nombreDe(fichaUser)
            : 'Persona'
        }
        bajada={fichaUser && !confirmaBaja ? fichaUser.auth_email || 'Sin email en la cuenta' : undefined}
      >
        {fichaUser && borrador ? renderFicha(fichaUser, borrador) : null}
      </Modal>
    </section>
  )
}
