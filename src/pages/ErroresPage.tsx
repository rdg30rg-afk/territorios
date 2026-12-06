import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { Vacio } from '../components/Vacio'
import {
  MAX_ERRORES_LEIDOS,
  agruparErrores,
  decirCuando,
  decirVeces,
  type FilaDeError,
} from '../lib/erroresAgrupados'
import { supabase } from '../lib/supabase'
import '../styles/panel-personas.css'
import '../styles/errores-app.css'

type Lectura =
  | { estado: 'cargando' }
  | { estado: 'fallo' }
  | { estado: 'lista'; filas: FilaDeError[] }

/**
 * ERRORES DE LA APP
 *
 * Los hermanos no avisan cuando algo falla: cierran y vuelven a abrir. Cada
 * teléfono manda la falla a `errores_cliente` (src/lib/reportarError.ts) y
 * esta pantalla es donde el administrador las lee. Solo lee: no borra ni
 * marca nada. La base ya deja leer esa tabla únicamente a un administrador.
 */
export function ErroresPage() {
  const { profile } = useAuth()
  const esAdmin = profile?.role === 'admin'

  const [lectura, setLectura] = useState<Lectura>({ estado: 'cargando' })
  const [reintento, setReintento] = useState(0)

  useEffect(() => {
    if (!esAdmin) return
    let vivo = true
    void (async () => {
      try {
        if (!supabase) throw new Error('sin base')
        const { data, error } = await supabase
          .from('errores_cliente')
          .select('id, creado_at, version_app, ruta, mensaje, pila, user_agent')
          .order('creado_at', { ascending: false })
          .limit(MAX_ERRORES_LEIDOS)
        if (!vivo) return
        if (error) throw new Error(error.message)
        setLectura({ estado: 'lista', filas: (data as FilaDeError[] | null) ?? [] })
      } catch {
        if (vivo) setLectura({ estado: 'fallo' })
      }
    })()
    return () => {
      vivo = false
    }
  }, [esAdmin, reintento])

  const filas = lectura.estado === 'lista' ? lectura.filas : null
  const grupos = useMemo(() => agruparErrores(filas ?? []), [filas])

  if (!esAdmin) {
    return (
      <div className="page">
        <section className="page-header">
          <div>
            <h2>Errores de la app</h2>
            <p className="lead">Esta pantalla es solo para administradores.</p>
          </div>
        </section>
      </div>
    )
  }

  const reintentar = () => {
    setLectura({ estado: 'cargando' })
    setReintento((n) => n + 1)
  }

  return (
    <div className="page">
      <section className="page-header">
        <div>
          <h2>Errores de la app</h2>
          <p className="lead">Lo que falló en los teléfonos de los hermanos, lo más nuevo arriba.</p>
        </div>
      </section>

      <section className="panel">
        {lectura.estado === 'fallo' ? (
          <div className="form-feedback error" role="alert">
            No pudimos leer los errores.{' '}
            <button type="button" className="secondary-button" onClick={reintentar}>
              Reintentar
            </button>
          </div>
        ) : filas === null ? (
          <div className="status-card" role="status">Cargando errores…</div>
        ) : grupos.length === 0 ? (
          <Vacio hay={0} sinNada="No hay errores registrados" filtrados="" />
        ) : (
          <>
            <div className="errores-lista">
              {grupos.map((grupo) => (
                <details key={grupo.id} className="pp-grupo errores-fila">
                  <summary>
                    <strong>{grupo.mensaje}</strong>
                    <span className="pp-nota">
                      {decirVeces(grupo.veces)} · última vez: {decirCuando(grupo.ultimaVez)}
                    </span>
                    <span className="pp-nota">
                      {grupo.versiones.length === 1 ? 'Versión' : 'Versiones'}: {grupo.versiones.join(' · ')}
                    </span>
                    {grupo.rutas.length > 0 ? (
                      <span className="pp-nota">Dónde pasó: {grupo.rutas.join(' · ')}</span>
                    ) : null}
                  </summary>
                  <p className="pp-nota">
                    Teléfono y navegador de la última vez: {grupo.userAgent ?? 'no quedó anotado'}
                  </p>
                  {grupo.pila ? (
                    <pre className="errores-pila" aria-label="En qué parte del código falló">{grupo.pila}</pre>
                  ) : (
                    <p className="pp-nota">No quedó anotado en qué parte del código falló.</p>
                  )}
                </details>
              ))}
            </div>
            {filas.length >= MAX_ERRORES_LEIDOS ? (
              <p className="table-hint">Se muestran los últimos {MAX_ERRORES_LEIDOS} avisos.</p>
            ) : null}
          </>
        )}
      </section>
    </div>
  )
}
