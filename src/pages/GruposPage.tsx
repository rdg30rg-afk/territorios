import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMenusMas } from '../lib/useMenusMas'
import { Desplegable } from '../components/Desplegable'
import { Falta } from '../components/Falta'
import { Vacio } from '../components/Vacio'
import { Modal } from '../components/Modal'
import { HojaMiGrupo } from '../components/HojaMiGrupo'
import { useAuth } from '../context/useAuth'
import { decirElError } from '../lib/decirElError'
import { supabase } from '../lib/supabase'
import { Icono } from '../components/Icono'
import '../styles/panel-personas.css'

type GroupAssignment = 'superintendente' | 'siervo' | 'auxiliar'
type CargoGrupo = 'publicador' | GroupAssignment
type DriverStatus = 'activo' | 'pendiente' | 'inactivo'

type DriverOption = {
  id: string
  full_name: string
  status: DriverStatus
}

// La ficha del grupo (`grupos_servicio`). `manager_name` y `manager_role`
// son el dato anotado al cargarlo: NO dan permisos. Quién está a cargo de
// verdad sale de los miembros (`grupo_miembros.rol_en_grupo`).
type GroupRecord = {
  id: string
  group_name: string
  group_number: number | null
  driver_id: string | null
  manager_name: string
  manager_role: GroupAssignment
  created_at: string
}

// Un hermano que hoy está en el grupo, leído de donde lo lee el teléfono.
type MiembroReal = {
  id: string
  group_id: string
  profile_id: string
  rol_en_grupo: CargoGrupo
  estado: 'pendiente' | 'confirmado' | 'retirado'
  full_name: string
}

type DatosReales = {
  miembros: MiembroReal[]
  codigos: Record<string, string>
  puntos: Record<string, string>
}

const assignmentLabels: Record<GroupAssignment, string> = {
  superintendente: 'Superintendente',
  siervo: 'Siervo de grupo',
  auxiliar: 'Auxiliar',
}

const assignmentOptions: Array<{ value: GroupAssignment; label: string }> = [
  { value: 'superintendente', label: 'Superintendente' },
  { value: 'siervo', label: 'Siervo de grupo' },
  { value: 'auxiliar', label: 'Auxiliar' },
]

const ordenDeCargo: Record<CargoGrupo, number> = {
  superintendente: 0,
  siervo: 1,
  auxiliar: 2,
  publicador: 3,
}

function getGroupDisplayName(group: GroupRecord) {
  return group.group_number ? `Grupo ${group.group_number}` : group.group_name
}

function hermanos(cuantos: number) {
  return cuantos === 1 ? '1 hermano' : `${cuantos} hermanos`
}

export function GruposPage() {
  useMenusMas()
  const { profile } = useAuth()
  const client = supabase
  const [groups, setGroups] = useState<GroupRecord[]>([])
  const [drivers, setDrivers] = useState<DriverOption[]>([])
  // Miembros, códigos y puntos: null = no se pudieron leer (no es «cero»).
  const [reales, setReales] = useState<DatosReales | null>(null)
  const [administrandoId, setAdministrandoId] = useState<string | null>(null)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  // El formulario vive en una ventana encima: abajo de la tabla el cambio
  // pasaba fuera de la pantalla y parecia que el boton no hacia nada.
  const [formularioAbierto, setFormularioAbierto] = useState(false)
  const [groupNumber, setGroupNumber] = useState('')
  const [driverId, setDriverId] = useState('')
  const [assignment, setAssignment] = useState<GroupAssignment>('siervo')
  const [searchTerm, setSearchTerm] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  // `error` es del formulario (se ve dentro de la ventana). `errorPagina` y
  // `message` van sobre el listado: la ventana ya se cerró cuando llegan.
  const [error, setError] = useState<string | null>(null)
  const [errorPagina, setErrorPagina] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  // Eliminar se confirma (o se niega) en una hoja propia.
  const [aEliminar, setAEliminar] = useState<GroupRecord | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [eliminarError, setEliminarError] = useState<string | null>(null)
  const hojaEliminar = useRef<string | null>(null)

  const canManageGroups = profile?.role === 'admin'

  const activeDrivers = useMemo(
    () => drivers.filter((driver) => driver.status === 'activo'),
    [drivers],
  )

  useEffect(() => {
    if (!client) {
      setIsLoading(false)
      return
    }

    let isMounted = true

    const loadData = async () => {
      setIsLoading(true)
      setErrorPagina(null)

      const [
        { data: groupsData, error: groupsError },
        { data: driversData, error: driversError },
        miembrosRes,
        perfilesRes,
        codigosRes,
        puntosRes,
      ] = await Promise.all([
        client
          .from('grupos_servicio')
          .select('id, group_name, group_number, driver_id, manager_name, manager_role, created_at')
          .order('group_number', { ascending: true, nullsFirst: false })
          .order('group_name', { ascending: true }),
        client
          .from('conductores')
          .select('id, full_name, status')
          .order('full_name', { ascending: true }),
        // Los miembros reales: lo mismo que lee «Mi grupo» en el teléfono.
        client
          .from('grupo_miembros')
          .select('id, group_id, profile_id, rol_en_grupo, estado')
          .is('hasta', null),
        client.from('profiles').select('id, full_name'),
        client.from('grupo_invitaciones').select('group_id, codigo'),
        client
          .from('puntos_encuentro')
          .select('group_id, nombre')
          .eq('tipo', 'grupo')
          .eq('activo', true),
      ])

      if (!isMounted) {
        return
      }

      if (groupsError || driversError) {
        setErrorPagina(decirElError(groupsError ?? driversError, 'No pudimos cargar los grupos.'))
        setGroups([])
        setDrivers([])
        setReales(null)
      } else {
        setGroups((groupsData as GroupRecord[]) ?? [])
        setDrivers((driversData as DriverOption[]) ?? [])
        if (miembrosRes.error || perfilesRes.error || codigosRes.error || puntosRes.error) {
          // Sin esto no se puede decir «0 hermanos» ni «sin código»: no se sabe.
          setReales(null)
        } else {
          const nombres = new Map(
            ((perfilesRes.data ?? []) as Array<{ id: string; full_name: string | null }>).map(
              (perfil) => [perfil.id, perfil.full_name?.trim() || 'Sin nombre'],
            ),
          )
          setReales({
            miembros: ((miembrosRes.data ?? []) as Array<Omit<MiembroReal, 'full_name'>>).map((fila) => ({
              ...fila,
              full_name: nombres.get(fila.profile_id) ?? 'Sin nombre',
            })),
            codigos: Object.fromEntries(
              ((codigosRes.data ?? []) as Array<{ group_id: string; codigo: string }>).map((fila) => [fila.group_id, fila.codigo]),
            ),
            puntos: Object.fromEntries(
              ((puntosRes.data ?? []) as Array<{ group_id: string | null; nombre: string }>)
                .filter((fila) => fila.group_id)
                .map((fila) => [fila.group_id as string, fila.nombre]),
            ),
          })
        }
      }

      setIsLoading(false)
    }

    void loadData()

    return () => {
      isMounted = false
    }
  }, [client, recarga])

  const miembrosPorGrupo = useMemo(() => {
    const porGrupo = new Map<string, MiembroReal[]>()
    for (const miembro of reales?.miembros ?? []) {
      const lista = porGrupo.get(miembro.group_id) ?? []
      lista.push(miembro)
      porGrupo.set(miembro.group_id, lista)
    }
    for (const lista of porGrupo.values()) {
      lista.sort(
        (a, b) =>
          ordenDeCargo[a.rol_en_grupo] - ordenDeCargo[b.rol_en_grupo] ||
          a.full_name.localeCompare(b.full_name, 'es'),
      )
    }
    return porGrupo
  }, [reales])

  // Está a cargo quien tiene un cargo y ya está confirmado en el grupo: es
  // la misma regla que usa el servidor para dejarlo administrar.
  const aCargoDe = (groupId: string) =>
    (miembrosPorGrupo.get(groupId) ?? []).filter(
      (miembro) => miembro.estado === 'confirmado' && miembro.rol_en_grupo !== 'publicador',
    )

  // Lo único que se cuenta arriba es lo que pide hacer algo: un grupo sin
  // superintendente ni siervo. Un auxiliar solo no alcanza: es apoyo.
  const gruposSinResponsable = reales
    ? groups.filter(
        (group) =>
          !aCargoDe(group.id).some(
            (miembro) => miembro.rol_en_grupo === 'superintendente' || miembro.rol_en_grupo === 'siervo',
          ),
      ).length
    : 0

  const filteredGroups = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase('es-AR')
    if (!normalizedSearch) return groups

    return groups.filter((group) =>
      [
        getGroupDisplayName(group),
        group.manager_name,
        ...(miembrosPorGrupo.get(group.id) ?? []).map((miembro) => miembro.full_name),
      ]
        .join(' ')
        .toLocaleLowerCase('es-AR')
        .includes(normalizedSearch),
    )
  }, [groups, miembrosPorGrupo, searchTerm])

  const administrando = useMemo(
    () => groups.find((group) => group.id === administrandoId) ?? null,
    [groups, administrandoId],
  )

  const cerrarFormulario = () => {
    setFormularioAbierto(false)
    resetForm()
    setError(null)
  }

  const abrirNuevo = () => {
    resetForm()
    setError(null)
    setMessage(null)
    setFormularioAbierto(true)
  }

  const resetForm = () => {
    setEditingGroupId(null)
    setGroupNumber('')
    setDriverId('')
    setAssignment('siervo')
  }

  const startEditing = (group: GroupRecord) => {
    setFormularioAbierto(true)
    setEditingGroupId(group.id)
    setGroupNumber(group.group_number ? String(group.group_number) : '')
    setDriverId(group.driver_id ?? '')
    setAssignment(group.manager_role)
    setError(null)
    setMessage(null)
  }

  const pedirEliminar = (group: GroupRecord) => {
    setErrorPagina(null)
    setMessage(null)
    setEliminarError(null)
    hojaEliminar.current = group.id
    setAEliminar(group)
  }

  const cerrarEliminar = () => {
    hojaEliminar.current = null
    setAEliminar(null)
  }

  const confirmarEliminar = async () => {
    if (!client || !canManageGroups || !aEliminar) {
      return
    }
    const group = aEliminar
    setEliminando(true)
    setEliminarError(null)

    const { error: deleteError } = await client
      .from('grupos_servicio')
      .delete()
      .eq('id', group.id)

    setEliminando(false)

    if (deleteError) {
      // 23503: la base guarda la historia de quién entró y salió del grupo y
      // no deja borrarlo con ella adentro.
      const mensaje =
        deleteError.code === '23503'
          ? `${getGroupDisplayName(group)} ya tuvo hermanos y su historia se conserva: no se puede eliminar.`
          : decirElError(deleteError, 'No se pudo eliminar el grupo.')
      // La hoja se puede haber cerrado (Escape) mientras tanto.
      if (hojaEliminar.current === group.id) setEliminarError(mensaje)
      else setErrorPagina(mensaje)
      return
    }

    setGroups((current) => current.filter((item) => item.id !== group.id))
    if (editingGroupId === group.id) {
      resetForm()
    }
    cerrarEliminar()
    setMessage(`Listo, se eliminó ${getGroupDisplayName(group)}.`)
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setMessage(null)

    if (!client) {
      setError('Falta conectar la base para cargar grupos.')
      return
    }

    if (!canManageGroups) {
      setError('Solo un administrador puede cargar grupos.')
      return
    }

    const parsedGroupNumber = Number(groupNumber)

    if (!Number.isInteger(parsedGroupNumber) || parsedGroupNumber <= 0) {
      setError('Poné un número de grupo válido.')
      return
    }

    const selectedDriver = drivers.find((driver) => driver.id === driverId)

    if (!selectedDriver) {
      setError('Elegí un conductor de los que ya están cargados.')
      return
    }

    // La base guarda UNA fila por número de grupo (índice único).
    const mismoNumero = groups.find(
      (group) => group.id !== editingGroupId && group.group_number === parsedGroupNumber,
    )
    if (mismoNumero) {
      setError(
        `El grupo ${parsedGroupNumber} ya existe. Para sumarle hermanos o cambiar quién está a cargo, tocá «Administrar el grupo» en su tarjeta.`,
      )
      return
    }

    setIsSaving(true)

    const payload = {
      group_name: `Grupo ${parsedGroupNumber}`,
      group_number: parsedGroupNumber,
      driver_id: selectedDriver.id,
      manager_name: selectedDriver.full_name,
      manager_role: assignment,
    }

    const query = editingGroupId
      ? client.from('grupos_servicio').update(payload).eq('id', editingGroupId)
      : client.from('grupos_servicio').insert(payload)

    const { data, error: saveError } = await query
      .select('id, group_name, group_number, driver_id, manager_name, manager_role, created_at')
      .single()

    if (saveError) {
      setError(decirElError(saveError))
      setIsSaving(false)
      return
    }

    setGroups((current) =>
      [...current.filter((item) => item.id !== (data as GroupRecord).id), data as GroupRecord]
        .sort((left, right) => {
          const leftNumber = left.group_number ?? Number.MAX_SAFE_INTEGER
          const rightNumber = right.group_number ?? Number.MAX_SAFE_INTEGER

          if (leftNumber !== rightNumber) {
            return leftNumber - rightNumber
          }

          return left.group_name.localeCompare(right.group_name, 'es')
        }),
    )
    setMessage(
      editingGroupId
        ? `Listo, se guardó el Grupo ${parsedGroupNumber}.`
        : `Listo, se creó el Grupo ${parsedGroupNumber}. Sumale hermanos desde «Administrar el grupo».`,
    )
    resetForm()
    setFormularioAbierto(false)
    setIsSaving(false)
    // La base puede sembrar al responsable como miembro: se relee.
    setRecarga((n) => n + 1)
  }

  const miembrosDelQueSeElimina = aEliminar ? (miembrosPorGrupo.get(aEliminar.id) ?? []).length : 0
  // Sin saber cuántos hermanos tiene no se ofrece eliminarlo.
  const sePuedeEliminar = Boolean(reales) && miembrosDelQueSeElimina === 0

  return (
    <div className="page">
      <section className="page-header">
        <div>
          <h2>Grupos para el Servicio</h2>
          <p className="lead">
            Cada grupo con sus hermanos y quién está a cargo.
          </p>
        </div>
      </section>

      <div className="module-console">
        <Falta
          cuantos={gruposSinResponsable}
          uno="Un grupo no tiene superintendente ni siervo"
          varios="{n} grupos no tienen superintendente ni siervo"
        />

        <section className="panel module-registry-panel">
          <div className="module-registry-toolbar">
            <div className="module-registry-actions">
              {canManageGroups ? (
                <button type="button" className="primary-button" onClick={abrirNuevo}>
                  <Icono nombre="grupo" tamaño={18} />
                  Nuevo grupo
                </button>
              ) : null}
              <label className="module-search-field">
                <span className="sr-only">Buscar grupos</span>
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Buscar por grupo o por hermano"
                />
              </label>
            </div>
          </div>

          {errorPagina ? (
            <div className="form-feedback error" role="alert">
              {errorPagina}{' '}
              <button type="button" className="secondary-button" onClick={() => setRecarga((n) => n + 1)}>
                Probar de nuevo
              </button>
            </div>
          ) : null}
          {!errorPagina && !isLoading && !reales ? (
            <div className="form-feedback error" role="alert">
              No pudimos cargar los hermanos, el punto y el código de los grupos.{' '}
              <button type="button" className="secondary-button" onClick={() => setRecarga((n) => n + 1)}>
                Probar de nuevo
              </button>
            </div>
          ) : null}
          {message ? (
            <div className="form-feedback success" role="status">{message}</div>
          ) : null}

          {isLoading && groups.length === 0 ? (
            <div className="status-card">Cargando grupos...</div>
          ) : errorPagina ? null : filteredGroups.length === 0 ? (
            <Vacio
              hay={groups.length}
              sinNada="Todavía no hay ningún grupo armado."
              comoEmpezar={'Tocá "Nuevo grupo" para crear el primero.'}
              filtrados="Ningún grupo coincide con lo que buscás."
            />
          ) : (
            <div className="pp-grupos">
              {filteredGroups.map((group) => {
                const miembros = miembrosPorGrupo.get(group.id) ?? []
                const aCargo = aCargoDe(group.id)
                const confirmados = miembros.filter((miembro) => miembro.estado === 'confirmado')
                const esperan = miembros.filter((miembro) => miembro.estado === 'pendiente')

                return (
                  <article key={group.id} className="pp-grupo">
                    <header className="pp-grupo-cabecera">
                      <h3>{getGroupDisplayName(group)}</h3>
                      {canManageGroups ? (
                        <div className="pp-grupo-acciones">
                          <button
                            type="button"
                            className={esperan.length > 0 ? 'primary-button' : 'secondary-button'}
                            onClick={() => setAdministrandoId(group.id)}
                          >
                            <Icono nombre="grupo" tamaño={17} />
                            Administrar el grupo
                          </button>
                          <details className="menu-mas">
                            <summary>Más</summary>
                            <div className="menu-mas-caja">
                              <button type="button" className="secondary-button" onClick={() => startEditing(group)}>
                                Editar la ficha
                              </button>
                              <button type="button" className="danger-button" onClick={() => pedirEliminar(group)}>
                                Eliminar el grupo
                              </button>
                            </div>
                          </details>
                        </div>
                      ) : null}
                    </header>

                    {reales ? (
                      <dl className="pp-datos">
                        <div>
                          <dt>A cargo</dt>
                          <dd>
                            {aCargo.length > 0 ? (
                              aCargo.map((miembro, indice) => (
                                <span key={miembro.id}>
                                  {indice > 0 ? ' · ' : ''}
                                  <strong>{miembro.full_name}</strong>
                                  {` (${assignmentLabels[miembro.rol_en_grupo as GroupAssignment]})`}
                                </span>
                              ))
                            ) : (
                              <>
                                <strong>Nadie tiene cargo en este grupo todavía.</strong>
                                {group.manager_name ? (
                                  <span className="pp-nota">
                                    {' '}En la ficha figura {group.manager_name} ({assignmentLabels[group.manager_role]}), pero no está en el grupo con ese cargo: no puede administrarlo desde la app.
                                  </span>
                                ) : null}
                              </>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Hermanos</dt>
                          <dd>
                            {miembros.length === 0 ? (
                              'Todavía no tiene hermanos.'
                            ) : (
                              <details className="pp-miembros">
                                <summary>
                                  {hermanos(confirmados.length)}
                                  {esperan.length > 0
                                    ? ` · ${esperan.length === 1 ? '1 espera' : `${esperan.length} esperan`} la aprobación`
                                    : ''}
                                </summary>
                                <ul>
                                  {miembros.map((miembro) => (
                                    <li key={miembro.id}>
                                      {miembro.full_name}
                                      {miembro.rol_en_grupo !== 'publicador'
                                        ? ` · ${assignmentLabels[miembro.rol_en_grupo]}`
                                        : ''}
                                      {miembro.estado === 'pendiente' ? ' · espera la aprobación' : ''}
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Punto</dt>
                          <dd>{reales.puntos[group.id] ?? 'Todavía no está cargado'}</dd>
                        </div>
                        <div>
                          <dt>Código</dt>
                          <dd>{reales.codigos[group.id] ?? 'Todavía no tiene código'}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="pp-nota">No se pudieron cargar sus hermanos, su punto ni su código.</p>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <Modal
          abierto={formularioAbierto}
          alCerrar={cerrarFormulario}
          titulo={editingGroupId ? 'Editar la ficha del grupo' : 'Nuevo grupo'}
          bajada="El número del grupo y el responsable que figura en su ficha."
        >
          <form className="form-stack" onSubmit={handleSubmit}>
              <label>
                Número de grupo
                <input
                  type="number"
                  min="1"
                  value={groupNumber}
                  onChange={(event) => setGroupNumber(event.target.value)}
                  placeholder="Ej. 1"
                  disabled={!canManageGroups}
                />
              </label>

              <label>
                Responsable en la ficha
                <Desplegable
                  etiqueta="Elegir desde conductores"
                  valor={driverId}
                  alElegir={setDriverId}
                  deshabilitado={!canManageGroups}
                  opciones={[
                    { valor: '', texto: 'Elegir desde conductores' },
                    ...activeDrivers.map((driver) => ({
                      valor: driver.id,
                      texto: driver.full_name,
                    })),
                  ]}
                />
              </label>

              <label>
                Asignación
                <Desplegable
                  etiqueta="Asignación"
                  valor={assignment}
                  alElegir={(valor) => setAssignment(valor as GroupAssignment)}
                  deshabilitado={!canManageGroups}
                  opciones={assignmentOptions.map((option) => ({
                    valor: option.value,
                    texto: option.label,
                  }))}
                />
              </label>

              <p className="pp-nota">
                Esto es el dato de la ficha y no da permisos. Quién administra el grupo desde la app se decide
                con el cargo de cada hermano, en «Administrar el grupo» o en Usuarios.
              </p>

              {error ? <div className="form-feedback error" role="alert">{error}</div> : null}

              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={cerrarFormulario}
                  disabled={isSaving}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={!canManageGroups || isSaving}
                >
                  <Icono nombre="guardar" tamaño={18} />
                  {isSaving ? 'Guardando...' : editingGroupId ? 'Guardar' : 'Crear el grupo'}
                </button>
              </div>
          </form>
        </Modal>

        <Modal
          abierto={Boolean(aEliminar)}
          alCerrar={cerrarEliminar}
          titulo={aEliminar ? `¿Eliminar ${getGroupDisplayName(aEliminar)}?` : 'Eliminar grupo'}
        >
          {aEliminar ? (
            sePuedeEliminar ? (
              <>
                <ul className="pp-efectos">
                  <li>Se borra el grupo con su código de invitación.</li>
                  <li>Su punto de encuentro y las salidas que tenía quedan sin grupo.</li>
                  <li>No se puede deshacer.</li>
                </ul>
                {eliminarError ? (
                  <div className="form-feedback error" role="alert">{eliminarError}</div>
                ) : null}
                <div className="form-actions">
                  <button type="button" className="secondary-button" onClick={cerrarEliminar} disabled={eliminando}>
                    Cancelar
                  </button>
                  <button type="button" className="danger-button" onClick={() => void confirmarEliminar()} disabled={eliminando}>
                    {eliminando ? 'Eliminando...' : 'Sí, eliminar el grupo'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="pp-negarse">
                  {reales
                    ? `${getGroupDisplayName(aEliminar)} tiene ${hermanos(miembrosDelQueSeElimina)}. Pasalos a otro grupo (desde Usuarios o desde «Administrar el grupo») y después eliminalo.`
                    : 'No se pudo comprobar si el grupo tiene hermanos. Probá de nuevo antes de eliminarlo.'}
                </p>
                <div className="form-actions">
                  <button type="button" className="primary-button" onClick={cerrarEliminar}>
                    Entendido
                  </button>
                </div>
              </>
            )
          ) : null}
        </Modal>

        {/* La hoja del grupo ocupa toda la pantalla. Se cuelga del <body> para
            que ni la barra lateral ni el panel puedan quedarle encima. */}
        {profile && administrando ? createPortal(
          <HojaMiGrupo
            key={administrando.id}
            contexto={{
              role: profile.role,
              access_status: profile.access_status,
              driver_id: profile.driver_id,
              full_name: profile.full_name,
              group_id: administrando.id,
              group_number: administrando.group_number,
              group_name: administrando.group_name,
              rol_en_grupo: 'superintendente',
              miembro_estado: 'confirmado',
              punto_grupo_id: null,
              punto_grupo_nombre: reales?.puntos[administrando.id] ?? null,
              punto_grupo_lat: null,
              punto_grupo_lng: null,
              es_super_de_grupo: true,
            }}
            abierto
            onCerrar={() => setAdministrandoId(null)}
            onCambio={() => setRecarga((actual) => actual + 1)}
          />,
          document.body,
        ) : null}
      </div>
    </div>
  )
}
