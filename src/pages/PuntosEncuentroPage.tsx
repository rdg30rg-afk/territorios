import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { HojaPuntoEncuentro } from '../components/HojaPuntoEncuentro'
import { Icono } from '../components/Icono'
import {
  MapaPuntosEncuentro,
  type EtiquetaDeTerritorio,
  type ManzanaEnMapa,
  type PuntoEnMapa,
  type Vista,
} from '../components/MapaPuntosEncuentro'
import { Vacio } from '../components/Vacio'
import { useAuth } from '../context/useAuth'
import { comoErrorDeLaBase, decirElError } from '../lib/decirElError'
import { loadManzanaFormas } from '../lib/loadManzanaFormas'
import { ordenarTerritorios } from '../lib/ordenarTerritorios'
import { normalizarCodigo } from '../lib/puntosEncuentro'
import {
  CAMPOS_DEL_PUNTO,
  agruparPorTerritorio,
  buscarParaEditar,
  comoPuntoEditable,
  contarPorEstado,
  estadoDelPunto,
  limitesDe,
  numeroDeTerritorio,
  pasaElFiltro,
  verticesDe,
  type FiltroDeEstado,
  type PuntoEditable,
  type TerritorioSimple,
} from '../lib/puntosEncuentroEdicion'
import { readAllRows } from '../lib/readAllRows'
import { modoSimulacion } from '../lib/simulacion'
import { supabase } from '../lib/supabase'
import { tamanioGuardado } from '../lib/vistaHermanoSalidas'
import '../styles/puntos-encuentro.css'

/**
 * PUNTOS DE ENCUENTRO
 *
 * Quién entra: el administrador, muchas veces desde el teléfono y en la calle,
 * a corregir los puntos de a poco (casi 80 quedaron «sin comprobar»).
 * La acción principal: tocar un punto y corregirlo. Agregar uno es la otra.
 *
 * Nada se borra: las salidas guardan el punto y una copia de su código, así
 * que un punto que ya no sirve se desactiva y se puede volver a activar.
 * Los puntos de grupo (la casa donde se junta cada grupo) se manejan en
 * Grupos y no aparecen acá.
 */

// La misma clave que el botón «Letra» de la vista del hermano: si quien
// administra eligió «Grande» o «Muy grande», esta pantalla también crece.
const TAMANIO_DEL_TEXTO = 'vh-tamanio-del-texto'

// Al agregar, el mapa de la hoja abre donde estaba mirando el de la página.
type Hoja = { modo: 'editar'; id: string } | { modo: 'nuevo'; vista: Vista | null } | null

const FILTROS: { valor: FiltroDeEstado; texto: string }[] = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'sin-comprobar', texto: 'Sin comprobar' },
  { valor: 'desactivados', texto: 'Desactivados' },
]

function leerPaso(): number {
  try {
    return tamanioGuardado(localStorage.getItem(TAMANIO_DEL_TEXTO))
  } catch {
    return 1
  }
}

export function PuntosEncuentroPage() {
  const { profile } = useAuth()
  const [parametros] = useSearchParams()
  const [paso] = useState(leerPaso)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando')
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [recargar, setRecargar] = useState(0)
  const [todos, setTodos] = useState<PuntoEditable[]>([])
  const [territorios, setTerritorios] = useState<TerritorioSimple[]>([])
  const [manzanas, setManzanas] = useState<ManzanaEnMapa[]>([])
  const [manzanasFallaron, setManzanasFallaron] = useState(false)
  const [consulta, setConsulta] = useState(() => parametros.get('buscar') ?? '')
  const [filtro, setFiltro] = useState<FiltroDeEstado>('todos')
  const [hoja, setHoja] = useState<Hoja>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const vistaRef = useRef<Vista | null>(null)

  useEffect(() => {
    const prender = () => setEnLinea(true)
    const apagar = () => setEnLinea(false)
    window.addEventListener('online', prender)
    window.addEventListener('offline', apagar)
    return () => {
      window.removeEventListener('online', prender)
      window.removeEventListener('offline', apagar)
    }
  }, [])

  useEffect(() => {
    let vivo = true
    const cliente = supabase
    void (async () => {
      if (!cliente) {
        setErrorCarga('Todavía no está configurada la conexión con la base.')
        setEstado('error')
        return
      }
      setEstado('cargando')
      setErrorCarga(null)
      setManzanasFallaron(false)
      try {
        const [filasTerritorios, filasPuntos] = await Promise.all([
          readAllRows<TerritorioSimple>((desde, hasta) =>
            cliente.from('territorios').select('id, name').order('id').range(desde, hasta)),
          readAllRows<Record<string, unknown>>((desde, hasta) =>
            cliente.from('puntos_encuentro').select(CAMPOS_DEL_PUNTO).order('id').range(desde, hasta)),
        ])
        if (!vivo) return
        setTerritorios(ordenarTerritorios(filasTerritorios))
        setTodos(filasPuntos.map(comoPuntoEditable))
        setEstado('listo')
        // Las manzanas van aparte: los puntos se ven aunque tarden o fallen.
        try {
          const formas = await loadManzanaFormas(cliente, filasTerritorios.map((t) => t.id))
          if (!vivo) return
          setManzanas([...formas].flatMap(([territoryId, lista]) =>
            lista.map((forma) => ({ territoryId, geom: forma.geom }))))
        } catch {
          if (vivo) setManzanasFallaron(true)
        }
      } catch (fallo) {
        if (!vivo) return
        setErrorCarga(decirElError(comoErrorDeLaBase(fallo), 'No se pudieron leer los puntos.'))
        setEstado('error')
      }
    })()
    return () => {
      vivo = false
    }
  }, [recargar])

  // ------------------------------------------------------------ lo que se ve

  const porId = useMemo(() => new Map(territorios.map((t) => [t.id, t])), [territorios])
  const nombreDelTerritorio = useCallback(
    (id: string | null) => (id ? porId.get(id)?.name ?? null : null),
    [porId],
  )
  // Los de grupo son de Grupos: no se corrigen acá.
  const puntos = useMemo(() => todos.filter((p) => p.tipo !== 'grupo'), [todos])
  const cuantos = useMemo(() => contarPorEstado(puntos), [puntos])
  const filtrados = useMemo(
    () => buscarParaEditar(puntos.filter((p) => pasaElFiltro(p, filtro)), consulta, nombreDelTerritorio),
    [puntos, filtro, consulta, nombreDelTerritorio],
  )
  const grupos = useMemo(() => agruparPorTerritorio(filtrados, territorios), [filtrados, territorios])

  const enMapa = useCallback(
    (lista: readonly PuntoEditable[]): PuntoEnMapa[] =>
      lista.flatMap((p) => (p.lat != null && p.lng != null
        ? [{ id: p.id, lat: p.lat, lng: p.lng, codigo: p.codigo, estado: estadoDelPunto(p) }]
        : [])),
    [],
  )
  const puntosEnMapa = useMemo(() => enMapa(filtrados), [enMapa, filtrados])
  const todosEnMapa = useMemo(() => enMapa(puntos.filter((p) => p.activo)), [enMapa, puntos])
  const sinLugar = useMemo(() => filtrados.filter((p) => p.lat == null || p.lng == null).length, [filtrados])

  // Si lo que se busca es un número de territorio que existe, el mapa lo resalta.
  const territorioBuscado = useMemo(() => {
    const codigo = normalizarCodigo(consulta)
    if (!/^\d+$/.test(codigo)) return null
    const numero = String(Number(codigo))
    return territorios.find((t) => numeroDeTerritorio(t.name) === numero) ?? null
  }, [consulta, territorios])

  const manzanasPorTerritorio = useMemo(() => {
    const mapa = new Map<string, ManzanaEnMapa[]>()
    for (const manzana of manzanas) {
      const lista = mapa.get(manzana.territoryId) ?? []
      lista.push(manzana)
      mapa.set(manzana.territoryId, lista)
    }
    return mapa
  }, [manzanas])

  const etiquetas = useMemo<EtiquetaDeTerritorio[]>(() => {
    const lista: EtiquetaDeTerritorio[] = []
    for (const [id, propias] of manzanasPorTerritorio) {
      const territorio = porId.get(id)
      const limites = limitesDe(verticesDe(propias))
      if (!territorio || !limites || !numeroDeTerritorio(territorio.name)) continue
      lista.push({
        id,
        name: territorio.name,
        lat: (limites[0][0] + limites[1][0]) / 2,
        lng: (limites[0][1] + limites[1][1]) / 2,
      })
    }
    return lista
  }, [manzanasPorTerritorio, porId])

  // Se encuadra al cambiar lo que se busca o el filtro, no cada vez que se
  // guarda un punto: el mapa no salta debajo del dedo.
  const encuadre = useMemo(() => {
    if (estado !== 'listo') return null
    if (territorioBuscado) {
      // El territorio y sus puntos activos: uno desactivado puede haber
      // quedado lejos (por algo se desactivó) y achicaría todo.
      const propias = manzanasPorTerritorio.get(territorioBuscado.id) ?? []
      const activos = puntosEnMapa.filter((p) => p.estado !== 'desactivado')
      const limites = limitesDe([
        ...verticesDe(propias),
        ...(propias.length || activos.length ? activos : puntosEnMapa).map((p) => [p.lat, p.lng] as [number, number]),
      ])
      return limites ? { clave: `t:${territorioBuscado.id}:${propias.length > 0}`, limites } : null
    }
    const limites = limitesDe(puntosEnMapa.map((p) => [p.lat, p.lng] as [number, number]))
    return limites ? { clave: `q:${consulta.trim()}|${filtro}`, limites } : null
  }, [estado, territorioBuscado, manzanasPorTerritorio, puntosEnMapa, consulta, filtro])

  // ------------------------------------------------------------ acciones

  const cerrarHoja = useCallback(() => setHoja(null), [])
  const abrirPunto = useCallback((id: string) => {
    setAviso(null)
    setHoja({ modo: 'editar', id })
  }, [])
  const guardarVista = useCallback((vista: Vista) => {
    vistaRef.current = vista
  }, [])

  const alGuardar = useCallback((fila: PuntoEditable, texto: string, cerrar: boolean) => {
    setTodos((actuales) => {
      const esta = actuales.some((p) => p.id === fila.id)
      return esta ? actuales.map((p) => (p.id === fila.id ? fila : p)) : [...actuales, fila]
    })
    if (!cerrar) return
    setHoja(null)
    setAviso(texto)
    // Un punto recién agregado se muestra en su territorio, aunque hubiera un filtro.
    const territorio = fila.territory_id ? porId.get(fila.territory_id) : null
    if (territorio) {
      setFiltro('todos')
      setConsulta(territorio.name)
    }
  }, [porId])

  const puntoAbierto = hoja?.modo === 'editar' ? todos.find((p) => p.id === hoja.id) ?? null : null
  const estilo = { ['--h-step' as string]: paso.toFixed(2) } as CSSProperties

  return (
    <div className="page puntos-pagina" style={estilo}>
      <section className="page-header puntos-encabezado">
        <Link to="/salidas" className="puntos-volver">
          <Icono nombre="anterior" tamaño={16} />
          Salidas
        </Link>
        <h2>Puntos de encuentro</h2>
        <p className="lead">Dónde se junta cada salida. Tocá un punto para corregirlo.</p>
      </section>

      {modoSimulacion ? (
        <div className="form-feedback puntos-simulacion" role="note">
          Modo simulación: podés mirar y probar, pero nada se guarda en la base.
        </div>
      ) : null}
      {!enLinea ? (
        <div className="form-feedback error puntos-sin-senal" role="status">
          <Icono nombre="sin-conexion" tamaño={18} />
          Sin conexión. Podés mirar los puntos; para guardar cambios hace falta internet.
        </div>
      ) : null}

      <div className="puntos-barra">
        <label className="puntos-buscar">
          <span className="sr-only">Buscar un punto</span>
          <Icono nombre="buscar" tamaño={18} aria-hidden="true" />
          <input
            type="search"
            value={consulta}
            onChange={(evento) => setConsulta(evento.target.value)}
            placeholder="Número de territorio o nombre"
            inputMode="search"
            autoComplete="off"
          />
        </label>
        <button
          type="button"
          className="primary-button puntos-agregar"
          disabled={estado !== 'listo'}
          onClick={() => {
            setAviso(null)
            setHoja({ modo: 'nuevo', vista: vistaRef.current })
          }}
        >
          <Icono nombre="agregar" tamaño={18} />
          Agregar punto
        </button>
      </div>

      <div className="puntos-filtros" role="group" aria-label="Qué puntos mostrar">
        {FILTROS.map((opcion) => (
          <button
            key={opcion.valor}
            type="button"
            aria-pressed={filtro === opcion.valor}
            onClick={() => setFiltro(opcion.valor)}
          >
            {opcion.texto}
            <span className="puntos-filtro-cuenta">{estado === 'listo' ? cuantos[opcion.valor] : '…'}</span>
          </button>
        ))}
      </div>

      <MapaPuntosEncuentro
        className="puntos-mapa-pagina"
        etiquetaAria="Mapa de los puntos de encuentro"
        manzanas={manzanas}
        etiquetas={etiquetas}
        puntos={puntosEnMapa}
        resaltarTerritorio={territorioBuscado?.id ?? null}
        encuadre={encuadre}
        alTocarPunto={abrirPunto}
        alCambiarVista={guardarVista}
      />

      <ul className="puntos-leyenda" aria-label="Qué quiere decir cada marca">
        <li><span className="puntos-simbolo puntos-simbolo-activo" aria-hidden="true" />Activo</li>
        <li><span className="puntos-simbolo puntos-simbolo-sin-comprobar" aria-hidden="true" />Sin comprobar en la calle</li>
        <li><span className="puntos-simbolo puntos-simbolo-desactivado" aria-hidden="true" />Desactivado</li>
      </ul>
      {sinLugar > 0 ? (
        <p className="puntos-nota">
          {sinLugar === 1
            ? '1 punto todavía no está en el mapa: está en la lista con «Sin lugar».'
            : `${sinLugar} puntos todavía no están en el mapa: están en la lista con «Sin lugar».`}
        </p>
      ) : null}
      {manzanasFallaron ? (
        <p className="puntos-nota">
          No se pudieron cargar las manzanas. Los puntos se ven igual, pero al agregar uno el territorio hay que elegirlo a mano.
        </p>
      ) : null}

      {aviso ? (
        <div className="form-feedback success puntos-aviso" role="status">
          <span>{aviso}</span>
          <button type="button" className="puntos-aviso-cerrar" onClick={() => setAviso(null)} aria-label="Cerrar el aviso">
            <Icono nombre="cerrar" tamaño={16} />
          </button>
        </div>
      ) : null}

      {estado === 'cargando' ? (
        <div className="status-card" role="status">Cargando los puntos…</div>
      ) : estado === 'error' ? (
        <div className="form-feedback error puntos-error" role="alert">
          <span>{errorCarga}</span>
          <button type="button" className="secondary-button" onClick={() => setRecargar((n) => n + 1)}>
            <Icono nombre="reintentar" tamaño={18} />
            Probar de nuevo
          </button>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="puntos-vacio">
          <Vacio
            hay={puntos.length}
            sinNada="Todavía no hay puntos de encuentro."
            comoEmpezar="Tocá «Agregar punto» y marcá el primero en el mapa."
            filtrados={consulta.trim() ? `Ningún punto coincide con «${consulta.trim()}».` : 'No hay puntos en este grupo.'}
          />
          {puntos.length > 0 ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setConsulta('')
                setFiltro('todos')
              }}
            >
              Ver todos los puntos
            </button>
          ) : null}
        </div>
      ) : (
        <section className="puntos-lista" aria-label="Puntos por territorio">
          {grupos.map((grupo) => (
            <div className="puntos-grupo" key={grupo.territorio?.id ?? 'sin-territorio'}>
              <h3>
                {grupo.territorio ? `Territorio ${grupo.territorio.name}` : 'Sin territorio'}
                <small>{grupo.puntos.length === 1 ? '1 punto' : `${grupo.puntos.length} puntos`}</small>
              </h3>
              <ul>
                {grupo.puntos.map((punto) => {
                  const estadoPunto = estadoDelPunto(punto)
                  const sinUbicacion = punto.lat == null || punto.lng == null
                  return (
                    <li key={punto.id}>
                      <button
                        type="button"
                        className={`puntos-fila puntos-fila-${estadoPunto}`}
                        onClick={() => abrirPunto(punto.id)}
                      >
                        <span className="puntos-fila-codigo">{punto.codigo ?? '—'}</span>
                        <span className="puntos-fila-texto">
                          <strong>{punto.nombre}</strong>
                          {punto.barrio ? <small>{punto.barrio}</small> : null}
                          {estadoPunto !== 'activo' || sinUbicacion ? (
                            <span className="puntos-fila-estados">
                              {estadoPunto === 'sin-comprobar' ? (
                                <span className="punto-chip punto-chip-sin-comprobar">
                                  <Icono nombre="pendiente" tamaño={14} />Sin comprobar
                                </span>
                              ) : null}
                              {estadoPunto === 'desactivado' ? (
                                <span className="punto-chip punto-chip-desactivado">
                                  <Icono nombre="cerrar" tamaño={14} />Desactivado
                                </span>
                              ) : null}
                              {sinUbicacion ? (
                                <span className="punto-chip">
                                  <Icono nombre="punto" tamaño={14} />Sin lugar
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </span>
                        <Icono nombre="siguiente" tamaño={18} className="puntos-fila-flecha" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {hoja && (hoja.modo === 'nuevo' || puntoAbierto) ? (
        <HojaPuntoEncuentro
          key={hoja.modo === 'editar' ? hoja.id : 'nuevo'}
          modo={hoja.modo}
          punto={puntoAbierto}
          todos={todos}
          territorios={territorios}
          manzanas={manzanas}
          puntosEnMapa={todosEnMapa}
          vistaInicial={hoja.modo === 'nuevo' ? hoja.vista : null}
          enLinea={enLinea}
          perfilId={profile?.id ?? null}
          alCerrar={cerrarHoja}
          alGuardar={alGuardar}
        />
      ) : null}
    </div>
  )
}
