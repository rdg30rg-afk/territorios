type LocalStore = Pick<Storage, 'length' | 'key' | 'getItem'>

// Aviso común para todos los botones de salir. Nunca borra pendientes.
export function pendingBeforeLogout(storage: LocalStore, project: string, user: string): string | null {
  try {
    let coverage = 0, results = 0
    const raw = storage.getItem(`coverage-outbox:v1:${encodeURIComponent(project)}:${encodeURIComponent(user)}`)
    if (raw !== null) {
      const box = JSON.parse(raw)
      if (box.version !== 1 || box.projectRef !== project || box.userId !== user || !Array.isArray(box.events)) throw Error('Formato inválido')
      // Las rechazadas para siempre (status 'error') no se van a enviar solas:
      // no frenan el cierre de sesión. Se ven y se descartan desde la pantalla.
      // Se cuentan cuadras, no eventos: marcar y deshacer la misma es una.
      const vivas = box.events.filter((e: { status?: unknown } | null) => e?.status !== 'error')
      coverage = new Set(vivas.map((e: { lado_id?: unknown } | null, i: number) => (typeof e?.lado_id === 'string' ? e.lado_id : `#${i}`))).size
    }
    const prefix = `territorios:result-attempt:v1:${project}:${user}:`
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key?.startsWith(prefix) && storage.getItem(key) !== null) results++
    }
    if (!coverage && !results) return null
    // Con las palabras del hermano (auditoría del marcado, C9): cuadras, no
    // «marcas»; informes, no «resultados»; teléfono, no «dispositivo».
    const partes = [
      coverage ? `${coverage} ${coverage === 1 ? 'cuadra' : 'cuadras'}` : '',
      results ? `${results} ${results === 1 ? 'informe de salida' : 'informes de salida'}` : '',
    ].filter(Boolean)
    return `Todavía falta enviar ${partes.join(' y ')}. Si cerrás sesión quedan en este teléfono y se envían cuando vuelvas a entrar con tu cuenta. ¿Cerrás igual?`
  } catch {
    return 'No pudimos comprobar los envíos pendientes de este dispositivo. No borres los datos del navegador. ¿Querés cerrar sesión igualmente?'
  }
}
