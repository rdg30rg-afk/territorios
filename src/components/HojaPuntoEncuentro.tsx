import { useCallback, useEffect, useMemo, useState } from 'react'
import { Desplegable } from './Desplegable'
import { Icono } from './Icono'
import { Modal } from './Modal'
import {
  MapaPuntosEncuentro,
  type ManzanaEnMapa,
  type PuntoEnMapa,
  type Vista,
} from './MapaPuntosEncuentro'
import { comoErrorDeLaBase, decirElError } from '../lib/decirElError'
import {
  CAMPOS_DEL_PUNTO,
  comoPuntoEditable,
  estaSinComprobar,
  guardarConCodigoLibre,
  limpiarNombre,
  limpiarNota,
  numeroDeTerritorio,
  quitarSinComprobar,
  redondearCoordenada,
  siguienteCodigoLibre,
  sugerirTerritorio,
  type PuntoEditable,
  type TerritorioSimple,
} from '../lib/puntosEncuentroEdicion'
import { supabase } from '../lib/supabase'

/**
 * La hoja de un punto: corregirlo o agregar uno nuevo.
 *
 * Lo que se hace sobre el mapa (mover el punto) y las dos acciones de un
 * toque («Ya lo comprobé», desactivar) se guardan al confirmarlas. Nombre,
 * territorio y nota se guardan juntos con «Guardar cambios». Mientras se
 * mueve el punto no se muestra nada más: una cosa por vez.
 *
 * En modo simulación la base no se toca: el candado de `simulacion.ts`
 * contesta «Modo simulación: esto no se guardó» y eso es lo que se muestra.
 */

const SIN_SENAL = 'Sin conexión: no se guardó. Probá de nuevo cuando vuelva la señal.'
const SIN_PERMISO = 'No se guardó: la base no dejó cambiar este punto. Puede que tu usuario no tenga permiso.'

type Lugar = { lat: number; lng: number }
/** Dónde se dice lo que pasó: al lado del botón que se tocó. */
type Donde = 'lugar' | 'datos' | 'comprobado' | 'activo'
type Mensaje = { texto: string; donde: Donde }

function mensajeDeError(error: unknown, queSeIntentaba: string): string {
  const base = comoErrorDeLaBase(error)
  // El candado de la simulación ya explica qué pasó: no se le agrega nada.
  if (base?.code === 'SIMUL' && base.message) return base.message
  return decirElError(base, queSeIntentaba)
}

function sinSenal(enLinea: boolean): boolean {
  return !enLinea || (typeof navigator !== 'undefined' && navigator.onLine === false)
}

export function HojaPuntoEncuentro({
  modo,
  punto,
  todos,
  territorios,
  manzanas,
  puntosEnMapa,
  vistaInicial,
  enLinea,
  perfilId,
  alCerrar,
  alGuardar,
}: {
  modo: 'editar' | 'nuevo'
  /** El punto a corregir; null al agregar. */
  punto: PuntoEditable | null
  /** Todas las filas, desactivados incluidos: de ahí sale el código libre. */
  todos: readonly PuntoEditable[]
  territorios: readonly TerritorioSimple[]
  manzanas: readonly ManzanaEnMapa[]
  puntosEnMapa: readonly PuntoEnMapa[]
  vistaInicial: Vista | null
  enLinea: boolean
  perfilId: string | null
  alCerrar: () => void
  /** `cerrar` pide cerrar la hoja y mostrar `aviso` en la página. */
  alGuardar: (fila: PuntoEditable, aviso: string, cerrar: boolean) => void
}) {
  const nuevo = modo === 'nuevo'
  const [nombre, setNombre] = useState(punto?.nombre ?? '')
  const [nota, setNota] = useState(punto?.notas ?? '')
  const [territorioId, setTerritorioId] = useState(punto?.territory_id ?? '')
  const [territorioAMano, setTerritorioAMano] = useState(false)
  const [moviendo, setMoviendo] = useState(nuevo)
  const [lugarNuevo, setLugarNuevo] = useState<Lugar | null>(null)
  const [confirmandoBaja, setConfirmandoBaja] = useState(false)
  const [salidasFuturas, setSalidasFuturas] = useState<number | null | 'buscando'>(null)
  const [guardando, setGuardando] = useState<Donde | null>(null)
  const [error, setErrorEn] = useState<Mensaje | null>(null)
  const [listo, setListo] = useState<Mensaje | null>(null)
  const setError = (texto: string | null, donde: Donde = 'datos') =>
    setErrorEn(texto ? { texto, donde } : null)
  const errorEn = (donde: Donde) =>
    error?.donde === donde ? <div className="form-feedback error" role="alert">{error.texto}</div> : null
  const listoEn = (donde: Donde) =>
    listo?.donde === donde ? <div className="form-feedback success" role="status">{listo.texto}</div> : null

  const porId = useMemo(() => new Map(territorios.map((t) => [t.id, t])), [territorios])
  // Solo los que tienen número pueden dar código.
  const opcionesDeTerritorio = useMemo(
    () => territorios
      .filter((t) => numeroDeTerritorio(t.name))
      .map((t) => ({ valor: t.id, texto: `Territorio ${t.name}` })),
    [territorios],
  )

  const lugarGuardado: Lugar | null =
    punto && punto.lat != null && punto.lng != null ? { lat: punto.lat, lng: punto.lng } : null
  const alfiler = lugarNuevo ?? lugarGuardado
  const esDeTerritorio = nuevo || Boolean(punto?.territory_id) || punto?.tipo === 'territorial'

  // Al agregar, el territorio sigue a la manzana más cercana hasta que se elige a mano.
  const sugerencia = useMemo(
    () => (lugarNuevo ? sugerirTerritorio(lugarNuevo, manzanas) : null),
    [lugarNuevo, manzanas],
  )
  useEffect(() => {
    if (nuevo && !territorioAMano && sugerencia && porId.has(sugerencia.territoryId)) {
      setTerritorioId(sugerencia.territoryId)
    }
  }, [nuevo, territorioAMano, sugerencia, porId])

  const territorioElegido = porId.get(territorioId) ?? null
  const cambiaDeTerritorio = !nuevo && Boolean(territorioId) && territorioId !== (punto?.territory_id ?? '')
  const codigoQueVa = useMemo(
    () => (territorioElegido && (nuevo || cambiaDeTerritorio) ? siguienteCodigoLibre(territorioElegido, todos) : null),
    [territorioElegido, nuevo, cambiaDeTerritorio, todos],
  )

  const nombreLimpio = limpiarNombre(nombre)
  const notaLimpia = limpiarNota(nota)
  const hayCambios = !nuevo && punto !== null && (
    nombreLimpio !== limpiarNombre(punto.nombre) ||
    notaLimpia !== limpiarNota(punto.notas) ||
    cambiaDeTerritorio
  )

  const resaltar = territorioId || null
  const otrosPuntos = useMemo(
    () => puntosEnMapa.filter((p) => p.id !== punto?.id),
    [puntosEnMapa, punto?.id],
  )

  const moverAlfiler = useCallback((lat: number, lng: number) => {
    setLugarNuevo({ lat: redondearCoordenada(lat), lng: redondearCoordenada(lng) })
    setErrorEn(null)
    setListo(null)
  }, [])

  // --------------------------------------------------------------- guardar

  const actualizar = async (cambios: Record<string, unknown>, queSeIntentaba: string) => {
    if (!supabase) return 'Todavía no está configurada la conexión con la base.'
    if (!punto) return 'No hay un punto elegido.'
    if (sinSenal(enLinea)) return SIN_SENAL
    const { data, error: fallo } = await supabase
      .from('puntos_encuentro')
      .update({ ...cambios, updated_at: new Date().toISOString() })
      .eq('id', punto.id)
      .select(CAMPOS_DEL_PUNTO)
    if (fallo) return mensajeDeError(fallo, queSeIntentaba)
    const fila = (data as Record<string, unknown>[] | null)?.[0]
    // Sin fila de vuelta, la base no cambió nada aunque no haya dado error.
    return fila ? comoPuntoEditable(fila) : SIN_PERMISO
  }

  const terminar = (resultado: PuntoEditable | string, donde: Donde, aviso: string, cerrar = false) => {
    if (typeof resultado === 'string') {
      setError(resultado, donde)
      setListo(null)
      return false
    }
    setErrorEn(null)
    setListo(cerrar ? null : { texto: aviso, donde })
    alGuardar(resultado, aviso, cerrar)
    return true
  }

  const guardarLugar = async () => {
    if (!lugarNuevo) return
    setGuardando('lugar')
    const resultado = await actualizar(
      { lat: lugarNuevo.lat, lng: lugarNuevo.lng, gps_origen: 'manual' },
      'No se guardó el lugar.',
    )
    setGuardando(null)
    if (terminar(resultado, 'lugar', 'Listo: el punto quedó en el lugar nuevo. Las salidas ya armadas no se tocan.')) {
      setLugarNuevo(null)
      setMoviendo(false)
    }
  }

  const marcarComprobado = async () => {
    if (!punto) return
    setGuardando('comprobado')
    const notaNueva = quitarSinComprobar(nota)
    const resultado = await actualizar({ notas: notaNueva }, 'No se guardó.')
    setGuardando(null)
    if (terminar(resultado, 'comprobado', 'Listo: quedó como comprobado en la calle.')) setNota(notaNueva ?? '')
  }

  const guardarDatos = async () => {
    if (!punto || !supabase) return
    if (!nombreLimpio) {
      setError('Falta el nombre. Por ejemplo, las dos calles de la esquina.')
      return
    }
    if (sinSenal(enLinea)) {
      setError(SIN_SENAL)
      return
    }
    const cambios: Record<string, unknown> = { nombre: nombreLimpio, notas: notaLimpia }
    setGuardando('datos')
    if (!cambiaDeTerritorio || !territorioElegido) {
      const resultado = await actualizar(cambios, 'No se guardaron los cambios.')
      setGuardando(null)
      terminar(resultado, 'datos', 'Cambios guardados.')
      return
    }
    const cliente = supabase
    const intento = await guardarConCodigoLibre(
      (desde) => siguienteCodigoLibre(territorioElegido, todos, desde),
      (propuesta) => cliente
        .from('puntos_encuentro')
        .update({
          ...cambios,
          territory_id: territorioElegido.id,
          codigo: propuesta.codigo,
          orden: propuesta.orden,
          updated_at: new Date().toISOString(),
        })
        .eq('id', punto.id)
        .select(CAMPOS_DEL_PUNTO),
    )
    setGuardando(null)
    if (!intento.ok) {
      setError(
        intento.motivo === 'error'
          ? mensajeDeError(intento.error, 'No se guardaron los cambios.')
          : intento.motivo === 'sin-codigo'
            ? 'Ese territorio no tiene número, así que el punto no puede tener código. Elegí otro.'
            : `No se encontró un número libre en el ${territorioElegido.name}: puede que otro administrador esté cargando puntos ahí. Cerrá la hoja, esperá un momento y probá de nuevo.`,
      )
      return
    }
    const fila = (intento.data as Record<string, unknown>[] | null)?.[0]
    terminar(
      fila ? comoPuntoEditable(fila) : SIN_PERMISO,
      'datos',
      `Cambios guardados. Ahora es el ${intento.codigo}.`,
    )
  }

  const pedirBaja = async () => {
    setConfirmandoBaja(true)
    setErrorEn(null)
    setListo(null)
    if (!supabase || !punto || sinSenal(enLinea)) return
    setSalidasFuturas('buscando')
    const { count, error: fallo } = await supabase
      .from('salidas')
      .select('id', { count: 'exact', head: true })
      .eq('meeting_point_id', punto.id)
      .gte('scheduled_for', new Date().toISOString())
    // Si no se puede saber, se pregunta igual, sin número.
    setSalidasFuturas(fallo || count == null ? null : count)
  }

  const cambiarActivo = async (activo: boolean) => {
    setGuardando('activo')
    const resultado = await actualizar({ activo }, activo ? 'No se pudo activar.' : 'No se pudo desactivar.')
    setGuardando(null)
    if (terminar(
      resultado,
      'activo',
      activo
        ? 'Listo: el punto vuelve a aparecer para armar salidas.'
        : 'Listo: el punto quedó desactivado. Lo podés volver a activar cuando quieras.',
    )) {
      setConfirmandoBaja(false)
    }
  }

  const agregar = async () => {
    if (!supabase) {
      setError('Todavía no está configurada la conexión con la base.')
      return
    }
    if (!lugarNuevo) {
      setError('Falta el lugar: tocá el mapa donde va el punto.')
      return
    }
    if (!territorioElegido) {
      setError('Falta elegir el territorio.')
      return
    }
    if (!nombreLimpio) {
      setError('Falta el nombre. Por ejemplo, las dos calles de la esquina.')
      return
    }
    if (sinSenal(enLinea)) {
      setError(SIN_SENAL)
      return
    }
    setGuardando('datos')
    setErrorEn(null)
    const cliente = supabase
    const intento = await guardarConCodigoLibre(
      (desde) => siguienteCodigoLibre(territorioElegido, todos, desde),
      (propuesta) => cliente
        .from('puntos_encuentro')
        .insert({
          nombre: nombreLimpio,
          notas: notaLimpia,
          lat: lugarNuevo.lat,
          lng: lugarNuevo.lng,
          territory_id: territorioElegido.id,
          codigo: propuesta.codigo,
          orden: propuesta.orden,
          tipo: 'territorial',
          origen: 'app',
          gps_origen: 'manual',
          activo: true,
          created_by: perfilId,
        })
        .select(CAMPOS_DEL_PUNTO),
    )
    setGuardando(null)
    if (!intento.ok) {
      setError(
        intento.motivo === 'error'
          ? mensajeDeError(intento.error, 'No se pudo agregar el punto.')
          : intento.motivo === 'sin-codigo'
            ? 'Ese territorio no tiene número, así que el punto no puede tener código. Elegí otro.'
            : `No se encontró un número libre en el ${territorioElegido.name}: puede que otro administrador esté cargando puntos ahí. Esperá un momento y probá de nuevo.`,
      )
      return
    }
    const fila = (intento.data as Record<string, unknown>[] | null)?.[0]
    terminar(
      fila ? comoPuntoEditable(fila) : 'No se pudo agregar: la base no lo guardó. Puede que tu usuario no tenga permiso.',
      'datos',
      `Se agregó el ${intento.codigo} · ${nombreLimpio}.`,
      true,
    )
  }

  // --------------------------------------------------------------- textos

  const titulo = nuevo ? 'Agregar un punto' : `Punto ${punto?.codigo ?? ''}`.trim()
  const bajada = nuevo
    ? 'Tres pasos: el lugar, el territorio y el nombre.'
    : punto?.territory_id
      ? `Territorio ${porId.get(punto.territory_id)?.name ?? '?'}`
      : 'No es de ningún territorio.'

  const textoSugerencia = !sugerencia
    ? lugarNuevo ? 'No hay manzanas cargadas cerca: elegilo a mano.' : null
    : sugerencia.adentro
      ? `Cae en una manzana del ${porId.get(sugerencia.territoryId)?.name ?? '?'}.`
      : `La manzana más cercana es del ${porId.get(sugerencia.territoryId)?.name ?? '?'} (a ${sugerencia.metros} m).`

  const ocupado = guardando !== null
  const sinComprobar = !nuevo && estaSinComprobar(punto?.notas)

  return (
    <Modal abierto alCerrar={alCerrar} titulo={titulo} bajada={bajada}>
      <div className="punto-hoja">
        {!nuevo && punto ? (
          <div className="punto-hoja-estados">
            {!punto.activo ? (
              <span className="punto-chip punto-chip-desactivado">
                <Icono nombre="cerrar" tamaño={16} />Desactivado
              </span>
            ) : null}
            {sinComprobar ? (
              <span className="punto-chip punto-chip-sin-comprobar">
                <Icono nombre="pendiente" tamaño={16} />Sin comprobar en la calle
              </span>
            ) : null}
            {!lugarGuardado ? (
              <span className="punto-chip">
                <Icono nombre="punto" tamaño={16} />Todavía no está en el mapa
              </span>
            ) : null}
          </div>
        ) : null}

        {nuevo ? (
          <p className={`punto-paso${lugarNuevo ? ' punto-paso-hecho' : ''}`}>
            {lugarNuevo ? <Icono nombre="tilde" tamaño={18} /> : <span className="punto-paso-numero">1</span>}
            {lugarNuevo ? 'Lugar elegido. Si hace falta, arrastralo.' : 'Tocá el mapa donde va el punto.'}
          </p>
        ) : null}

        <MapaPuntosEncuentro
          className="puntos-mapa-hoja"
          etiquetaAria={nuevo ? 'Mapa para poner el punto nuevo' : 'Mapa del punto'}
          manzanas={manzanas}
          puntos={otrosPuntos}
          puntosApagados
          resaltarTerritorio={resaltar}
          vistaInicial={vistaInicial}
          alfiler={alfiler}
          alfilerMovible={moviendo && !ocupado}
          alMoverAlfiler={moverAlfiler}
        />

        {!nuevo && moviendo ? (
          <div className="punto-hoja-bloque">
            <p className="punto-hoja-ayuda">
              {lugarGuardado ? 'Arrastrá el punto o tocá el mapa donde va.' : 'Tocá el mapa donde va el punto.'}
            </p>
            {errorEn('lugar')}
            <div className="punto-hoja-botones">
              <button
                type="button"
                className="secondary-button"
                disabled={ocupado}
                onClick={() => {
                  setMoviendo(false)
                  setLugarNuevo(null)
                  setErrorEn(null)
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!lugarNuevo || ocupado}
                onClick={() => void guardarLugar()}
              >
                <Icono nombre="guardar" tamaño={18} />
                {guardando === 'lugar' ? 'Guardando…' : 'Guardar el lugar'}
              </button>
            </div>
          </div>
        ) : null}

        {!nuevo && !moviendo && punto ? (
          <>
            <div className="punto-hoja-botones punto-hoja-botones-solos">
              <button
                type="button"
                className="secondary-button"
                disabled={ocupado}
                onClick={() => {
                  setMoviendo(true)
                  setErrorEn(null)
                  setListo(null)
                }}
              >
                <Icono nombre="mover" tamaño={18} />
                {lugarGuardado ? 'Mover el punto' : 'Ponerlo en el mapa'}
              </button>
            </div>

            {listoEn('lugar')}
            {listoEn('comprobado')}

            {sinComprobar ? (
              <div className="punto-hoja-comprobar">
                <p>Todavía no se comprobó en la calle.</p>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={ocupado}
                  onClick={() => void marcarComprobado()}
                >
                  <Icono nombre="tilde" tamaño={18} />
                  {guardando === 'comprobado' ? 'Guardando…' : 'Ya lo comprobé en la calle'}
                </button>
                {errorEn('comprobado')}
              </div>
            ) : null}

            <form
              className="form-stack punto-hoja-datos"
              onSubmit={(evento) => {
                evento.preventDefault()
                void guardarDatos()
              }}
            >
              <label>
                Nombre
                <input
                  value={nombre}
                  onChange={(evento) => setNombre(evento.target.value)}
                  placeholder="Por ejemplo: Rawson y Santa Fe"
                  autoComplete="off"
                  maxLength={160}
                />
              </label>
              {esDeTerritorio ? (
                <label>
                  Territorio
                  <Desplegable
                    etiqueta="Territorio"
                    valor={territorioId}
                    alElegir={setTerritorioId}
                    opciones={opcionesDeTerritorio}
                  />
                  {cambiaDeTerritorio && codigoQueVa ? (
                    <small className="punto-hoja-nota-campo">
                      Pasa a ser el {codigoQueVa.codigo}. Las salidas ya armadas no se tocan.
                    </small>
                  ) : null}
                </label>
              ) : null}
              <label>
                Nota
                <textarea
                  value={nota}
                  onChange={(evento) => setNota(evento.target.value)}
                  rows={3}
                  placeholder="Por ejemplo: frente a la panadería"
                />
              </label>
              {errorEn('datos')}
              {listoEn('datos')}
              <div className="punto-hoja-botones">
                <button type="submit" className="primary-button" disabled={!hayCambios || ocupado}>
                  <Icono nombre="guardar" tamaño={18} />
                  {guardando === 'datos' ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </div>
            </form>

            <div className="punto-hoja-baja">
              {errorEn('activo')}
              {listoEn('activo')}
              {punto.activo && !confirmandoBaja ? (
                <button type="button" className="danger-button" disabled={ocupado} onClick={() => void pedirBaja()}>
                  Desactivar el punto
                </button>
              ) : null}
              {punto.activo && confirmandoBaja ? (
                <div className="punto-hoja-confirmar" role="group" aria-label="Confirmar desactivar">
                  <strong>¿Desactivar el {punto.codigo ?? 'punto'}?</strong>
                  <p>
                    Deja de aparecer para armar salidas nuevas. No se borra: lo podés volver a activar cuando quieras.
                  </p>
                  {salidasFuturas === 'buscando' ? (
                    <p className="punto-hoja-ayuda">Buscando si alguna salida lo usa…</p>
                  ) : typeof salidasFuturas === 'number' && salidasFuturas > 0 ? (
                    <p className="punto-hoja-aviso">
                      <Icono nombre="pendiente" tamaño={16} />
                      {salidasFuturas === 1
                        ? 'Lo usa 1 salida que todavía no pasó. Esa salida no se toca.'
                        : `Lo usan ${salidasFuturas} salidas que todavía no pasaron. Esas salidas no se tocan.`}
                    </p>
                  ) : null}
                  <div className="punto-hoja-botones">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={ocupado}
                      onClick={() => setConfirmandoBaja(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      disabled={ocupado}
                      onClick={() => void cambiarActivo(false)}
                    >
                      {guardando === 'activo' ? 'Desactivando…' : 'Sí, desactivar'}
                    </button>
                  </div>
                </div>
              ) : null}
              {!punto.activo ? (
                <button type="button" className="secondary-button" disabled={ocupado} onClick={() => void cambiarActivo(true)}>
                  {guardando === 'activo' ? 'Activando…' : 'Volver a activarlo'}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {nuevo ? (
          <form
            className="form-stack punto-hoja-datos"
            onSubmit={(evento) => {
              evento.preventDefault()
              void agregar()
            }}
          >
            <label>
              <span className="punto-paso">
                <span className="punto-paso-numero">2</span>Territorio
              </span>
              <Desplegable
                etiqueta="Territorio"
                valor={territorioId}
                alElegir={(valor) => {
                  setTerritorioId(valor)
                  setTerritorioAMano(true)
                }}
                opciones={[{ valor: '', texto: 'Elegir territorio' }, ...opcionesDeTerritorio]}
              />
              {textoSugerencia ? <small className="punto-hoja-nota-campo">{textoSugerencia}</small> : null}
              {codigoQueVa ? <small className="punto-hoja-nota-campo">Va a ser el {codigoQueVa.codigo}.</small> : null}
            </label>
            <label>
              <span className="punto-paso">
                <span className="punto-paso-numero">3</span>Nombre
              </span>
              <input
                value={nombre}
                onChange={(evento) => setNombre(evento.target.value)}
                placeholder="Por ejemplo: Rawson y Santa Fe"
                autoComplete="off"
                maxLength={160}
              />
            </label>
            <label>
              Nota (si hace falta)
              <textarea
                value={nota}
                onChange={(evento) => setNota(evento.target.value)}
                rows={2}
                placeholder="Por ejemplo: frente a la panadería"
              />
            </label>
            {errorEn('datos')}
            <div className="punto-hoja-botones">
              <button type="button" className="secondary-button" disabled={ocupado} onClick={alCerrar}>
                Cancelar
              </button>
              <button type="submit" className="primary-button" disabled={ocupado}>
                <Icono nombre="agregar" tamaño={18} />
                {guardando === 'datos' ? 'Agregando…' : 'Agregar el punto'}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </Modal>
  )
}
