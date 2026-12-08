/**
 * EL TERRITORIO DEL GRUPO, para el teléfono.
 *
 * Muestra «El territorio de tu grupo: N», lo que falta y quién marca. A los
 * responsables del grupo les suma «Asignar un territorio al grupo» y «Devolver».
 * Pieza suelta: no sabe nada de la página que la contiene.
 *
 * Cómo enchufarla (dentro del contenedor `.vh`):
 *
 *   <TerritorioDelGrupo
 *     groupId={contexto.group_id}
 *     puedeGestionar={Boolean(contexto.es_super_de_grupo)}
 *     sinConexion={!enLinea}
 *     alAbrir={(territorio) => abrirMapa(territorio.territory_id, territorio.puedo_marcar)}
 *   />
 *
 * Las reglas de la vista del hermano valen acá: nada por debajo de 16 px, todo
 * lo que se toca mide 56 px y el color nunca va solo (ícono + palabra). Los
 * botones del bloque son secundarios (la acción principal es de la pantalla);
 * sólo el paso de confirmar tiene una principal, y es una a la vez.
 *
 * Si la base todavía no tiene las funciones del grupo (llegan con la versión
 * 2), o si no hay nada que le cambie una decisión a quien mira, no se muestra.
 */
import { useCallback, useEffect, useState } from 'react'
import { comoErrorDeLaBase, decirElError } from '../lib/decirElError'
import { supabase } from '../lib/supabase'
import {
  asignarTerritorioAGrupo,
  cargarTerritoriosDeGrupo,
  cargarTerritoriosLibresParaGrupo,
  desdeCuando,
  devolverTerritorioDeGrupo,
  nombreDeGrupo,
  quienMarca,
  resumenDeAvance,
  type TerritorioDeGrupoConAvance,
  type TerritorioLibre,
} from '../lib/territorioDelGrupo'
import { Icono } from './Icono'
import '../styles/territorio-del-grupo.css'

export type TerritorioDelGrupoProps = {
  /** El grupo de quien mira (`contexto.group_id`). Sin grupo sólo aparece el de la salida que conduce. */
  groupId: string | null
  /** Responsable del grupo o administrador: ve «Asignar» y «Devolver». La base vuelve a comprobarlo. */
  puedeGestionar: boolean
  /** Para el administrador, que no es miembro: lista sólo ese grupo. */
  soloEsteGrupo?: boolean
  sinConexion?: boolean
  /** Abre el mapa del territorio. `territorio.puedo_marcar` dice si entra a marcar o sólo a mirar. */
  alAbrir?: (territorio: TerritorioDeGrupoConAvance) => void
  /** Después de asignar o devolver, por si la página tiene algo más que refrescar. */
  alCambiar?: () => void
}

export function TerritorioDelGrupo({
  groupId,
  puedeGestionar,
  soloEsteGrupo = false,
  sinConexion = false,
  alAbrir,
  alCambiar,
}: TerritorioDelGrupoProps) {
  const [territorios, setTerritorios] = useState<TerritorioDeGrupoConAvance[] | null>(null)
  const [falloCarga, setFalloCarga] = useState(false)
  // La base todavía no tiene las funciones del grupo (llegan con la versión 2):
  // el bloque no se muestra, sin cartel y sin volver a preguntar.
  const [noDisponible, setNoDisponible] = useState(false)
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [porDevolver, setPorDevolver] = useState<string | null>(null)
  const [libres, setLibres] = useState<TerritorioLibre[] | null>(null)
  const [eligiendo, setEligiendo] = useState(false)
  const [elegido, setElegido] = useState<TerritorioLibre | null>(null)

  const recargar = useCallback(() => setVuelta((n) => n + 1), [])

  useEffect(() => {
    // Sin conexión no se pregunta (ni se muestra un cartel): se deja lo último
    // que se supo y se vuelve a preguntar cuando vuelve la red.
    if (!supabase || sinConexion) return
    let vivo = true
    setFalloCarga(false)
    cargarTerritoriosDeGrupo(supabase, soloEsteGrupo ? groupId : null)
      .then((filas) => {
        if (!vivo) return
        if (filas === 'no_disponible') setNoDisponible(true)
        else setTerritorios(filas)
      })
      .catch(() => {
        if (vivo) setFalloCarga(true)
      })
    return () => {
      vivo = false
    }
  }, [groupId, soloEsteGrupo, vuelta, sinConexion])

  const abrirEleccion = async () => {
    if (!supabase || !groupId) return
    // Un paso de confirmar por vez: una sola acción principal a la vista.
    setPorDevolver(null)
    setEligiendo(true)
    setElegido(null)
    setAviso(null)
    setLibres(null)
    try {
      setLibres(await cargarTerritoriosLibresParaGrupo(supabase, groupId))
    } catch (error) {
      setEligiendo(false)
      setAviso(decirElError(comoErrorDeLaBase(error), 'traer los territorios libres'))
    }
  }

  const asignar = async () => {
    if (!supabase || !groupId || !elegido) return
    setOcupado(true)
    setAviso(null)
    try {
      await asignarTerritorioAGrupo(supabase, groupId, elegido.id)
      setEligiendo(false)
      setElegido(null)
      recargar()
      alCambiar?.()
    } catch (error) {
      setAviso(decirElError(comoErrorDeLaBase(error), 'asignar el territorio al grupo'))
    } finally {
      setOcupado(false)
    }
  }

  const devolver = async (asignacionId: string) => {
    if (!supabase) return
    setOcupado(true)
    setAviso(null)
    try {
      await devolverTerritorioDeGrupo(supabase, asignacionId)
      setPorDevolver(null)
      recargar()
      alCambiar?.()
    } catch (error) {
      setAviso(decirElError(comoErrorDeLaBase(error), 'devolver el territorio del grupo'))
    } finally {
      setOcupado(false)
    }
  }

  if (!supabase || noDisponible) return null
  const gestiona = puedeGestionar && Boolean(groupId)

  if (falloCarga) {
    if (!groupId) return null
    return (
      <section className="panel territorio-grupo" data-guia="territorio-del-grupo" aria-label="El territorio de tu grupo">
        <h2>El territorio de tu grupo</h2>
        <p className="territorio-grupo-aviso" role="alert">
          <Icono nombre="error" tamaño={22} />
          <span>No se pudo traer el territorio de tu grupo. Fijate si tenés conexión.</span>
        </p>
        <button type="button" className="boton secundario" onClick={recargar}>
          <Icono nombre="reintentar" tamaño={20} />
          Probar de nuevo
        </button>
      </section>
    )
  }

  // Mientras no se sabe, nada: un «Buscando…» que aparece y se va en cada
  // entrada no le cambia ninguna decisión a nadie.
  if (territorios === null) return null

  // Sin territorio, sólo le sirve a quien lo puede asignar: al resto no le
  // cambia nada saber que todavía no hay uno.
  if (territorios.length === 0 && !gestiona) return null

  return (
    <section className="panel territorio-grupo" data-guia="territorio-del-grupo" aria-label="El territorio de tu grupo">
      {territorios.length === 0 ? (
        <>
          <h2>El territorio de tu grupo</h2>
          <p className="sub">
            Tu grupo todavía no tiene un territorio. Elegí cuál van a trabajar y les aparece a todos los del grupo.
          </p>
        </>
      ) : null}

      {territorios.map((territorio) => {
        const avance = resumenDeAvance(territorio.avance)
        const deMiGrupo = territorio.group_id === groupId
        const cuando = desdeCuando(territorio.desde)
        const confirmando = porDevolver === territorio.asignacion_id
        return (
          <article className="territorio-grupo-item" key={territorio.asignacion_id}>
            <h2 className="territorio-grupo-titulo">
              <span>
                {deMiGrupo ? 'El territorio de tu grupo:' : `El territorio de ${nombreDeGrupo(territorio)}:`}
              </span>{' '}
              <strong>{territorio.territory_name}</strong>
            </h2>

            <p className={`territorio-grupo-estado ${avance.estado}`}>
              <Icono nombre={avance.icono} tamaño={22} />
              <span>
                <strong>{avance.rotulo}.</strong> {avance.detalle}
              </span>
            </p>

            {/* A quien marca se lo dice el botón; al publicador, esta frase. */}
            {!territorio.puedo_marcar ? (
              <p className="territorio-grupo-dato">
                <Icono nombre="conductor" tamaño={20} />
                <span>{quienMarca(territorio)}</span>
              </p>
            ) : null}

            {territorio.puedo_gestionar && (cuando || territorio.asignado_por || territorio.nota) ? (
              <p className="territorio-grupo-dato">
                <Icono nombre="historial" tamaño={20} />
                <span>
                  {cuando ? `Lo tienen ${cuando}.` : null}
                  {territorio.asignado_por ? ` Lo asignó ${territorio.asignado_por}.` : null}
                  {territorio.nota ? ` ${territorio.nota}` : null}
                </span>
              </p>
            ) : null}

            {alAbrir ? (
              <button type="button" className="boton secundario" onClick={() => alAbrir(territorio)}>
                <Icono nombre={territorio.puedo_marcar ? 'marcar' : 'territorios'} tamaño={20} />
                {territorio.puedo_marcar ? 'Marcar lo que se hizo' : 'Ver el mapa'}
              </button>
            ) : null}

            {territorio.puedo_gestionar && !confirmando ? (
              <button
                type="button"
                className="boton alternativa"
                disabled={ocupado || sinConexion}
                onClick={() => {
                  setAviso(null)
                  setEligiendo(false)
                  setElegido(null)
                  setPorDevolver(territorio.asignacion_id)
                }}
              >
                <Icono nombre="deshacer" tamaño={20} />
                {sinConexion ? 'Devolver (sin conexión)' : 'Devolver'}
              </button>
            ) : null}

            {confirmando ? (
              <div className="territorio-grupo-confirmar" role="group" aria-label="Confirmar la devolución">
                <p>
                  ¿Devolver el territorio <strong>{territorio.territory_name}</strong>? Deja de aparecerle al grupo
                  y queda libre. Lo que ya se marcó no se pierde.
                </p>
                <button
                  type="button"
                  className="boton principal"
                  disabled={ocupado || sinConexion}
                  onClick={() => void devolver(territorio.asignacion_id)}
                >
                  <Icono nombre="tilde" tamaño={20} />
                  {ocupado ? 'Devolviendo…' : 'Sí, devolver'}
                </button>
                <button
                  type="button"
                  className="boton secundario"
                  disabled={ocupado}
                  onClick={() => setPorDevolver(null)}
                >
                  <Icono nombre="cerrar" tamaño={20} />
                  No, dejarlo
                </button>
              </div>
            ) : null}
          </article>
        )
      })}

      {aviso ? (
        <p className="territorio-grupo-aviso" role="alert">
          <Icono nombre="error" tamaño={22} />
          <span>{aviso}</span>
        </p>
      ) : null}

      {gestiona && !eligiendo ? (
        <button
          type="button"
          className="boton secundario"
          disabled={ocupado || sinConexion}
          onClick={() => void abrirEleccion()}
        >
          <Icono nombre="agregar" tamaño={20} />
          {sinConexion
            ? 'Asignar (sin conexión)'
            : territorios.length === 0
              ? 'Asignar un territorio al grupo'
              : 'Asignar otro territorio al grupo'}
        </button>
      ) : null}

      {gestiona && eligiendo ? (
        <div className="territorio-grupo-elegir" role="group" aria-label="Asignar un territorio al grupo">
          <h3>Asignar un territorio al grupo</h3>
          {libres === null ? <p className="sub">Buscando los territorios libres…</p> : null}
          {libres !== null && libres.length === 0 ? (
            <p className="sub">No hay territorios libres: todos los tiene un hermano o un grupo.</p>
          ) : null}
          {libres !== null && libres.length > 0 ? (
            <>
              <p className="sub">Tocá el número. Sólo aparecen los que no tiene nadie.</p>
              <div className="elegir-territorio-grilla">
                {libres.map((libre) => (
                  <button
                    key={libre.id}
                    type="button"
                    aria-pressed={elegido?.id === libre.id}
                    className={
                      elegido?.id === libre.id
                        ? 'boton secundario elegir-territorio-celda elegida'
                        : 'boton secundario elegir-territorio-celda'
                    }
                    disabled={ocupado}
                    onClick={() => setElegido(libre)}
                  >
                    <strong>{libre.name}</strong>
                    {elegido?.id === libre.id ? <small>Elegido</small> : null}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {elegido ? (
            <button
              type="button"
              className="boton principal"
              disabled={ocupado || sinConexion}
              onClick={() => void asignar()}
            >
              <Icono nombre="tilde" tamaño={20} />
              {ocupado ? 'Asignando…' : `Asignar el territorio ${elegido.name}`}
            </button>
          ) : null}
          <button
            type="button"
            className="boton secundario"
            disabled={ocupado}
            onClick={() => {
              setEligiendo(false)
              setElegido(null)
            }}
          >
            <Icono nombre="cerrar" tamaño={20} />
            Cancelar
          </button>
        </div>
      ) : null}
    </section>
  )
}
