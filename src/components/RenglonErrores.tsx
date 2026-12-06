import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DIAS_DEL_RENGLON, desdeHaceDias, renglonDeErrores } from '../lib/erroresAgrupados'
import { supabase } from '../lib/supabase'

/**
 * Un renglón al pie del Inicio, solo para el administrador: cuántos errores
 * mandaron los teléfonos en la última semana. Una sola consulta que cuenta
 * (no trae filas). Mientras no se sabe, o si no se pudo contar, no se
 * muestra nada: es un aviso de fondo, no un pendiente.
 */
export function RenglonErrores() {
  const [cuantos, setCuantos] = useState<number | null>(null)

  useEffect(() => {
    if (!supabase) return
    const base = supabase
    let vivo = true
    void (async () => {
      try {
        const { count, error } = await base
          .from('errores_cliente')
          .select('id', { count: 'exact', head: true })
          .gte('creado_at', desdeHaceDias(DIAS_DEL_RENGLON))
        if (vivo && !error && typeof count === 'number') setCuantos(count)
      } catch {
        // Sin red o sin permiso: el renglón no aparece.
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  const renglon = renglonDeErrores(cuantos)
  if (!renglon) return null

  return (
    <p className="table-hint">
      {renglon.texto}
      {renglon.conEnlace ? <> · <Link to="/errores">Ver</Link></> : null}
    </p>
  )
}
