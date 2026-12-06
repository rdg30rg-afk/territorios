import { useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { modules } from '../data/modules'
import { usePwaInstall } from '../hooks/usePwaInstall'
import { canOpenAdminPanel } from '../lib/access'
import { ConfirmarCerrarSesion } from './ConfirmarCerrarSesion'
import { Icono } from './Icono'
import { SimboloTerritorios } from './SimboloTerritorios'
import '../styles/panel-nav.css'

const moduloNombre: Record<string, string> = {
  mapas: 'Mapas',
  conductores: 'Conductores',
  grupos: 'Grupos',
  salidas: 'Salidas',
  salidas_grupo: 'Salidas del grupo',
  territorio_personal: 'Territorio personal',
}

export function AppShell() {
  const location = useLocation()
  const [openAt, setOpenAt] = useState<string | null>(null)
  const menuOpen = openAt === location.key
  const menuButton = useRef<HTMLButtonElement>(null)
  const { profile, contexto, user, canAccessModule, moduleAccess } = useAuth()
  // «Cerrar sesión» salía de una: un toque de más y había que acordarse de la
  // contraseña. Ahora pregunta, con la misma hoja que usa la vista del hermano.
  const [hojaSalir, setHojaSalir] = useState(false)
  const { canInstall, isInstalled, isInstalling, promptInstall } = usePwaInstall()
  const adminPanel = canOpenAdminPanel(profile, contexto)
  const visibleModules = modules.filter((module) => {
    if (module.key === 'dashboard') {
      return true
    }

    return adminPanel || canAccessModule(module.key)
  })

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="mobile-admin-header">
          <span>Territorios</span>
          <button ref={menuButton} type="button" aria-expanded={menuOpen}
            aria-controls="admin-navigation" onClick={() => setOpenAt(menuOpen ? null : location.key)}
            onKeyDown={event => { if (event.key === 'Escape') setOpenAt(null) }}>
            <Icono nombre={menuOpen ? 'cerrar' : 'menu'} tamaño={18} />
            {menuOpen ? 'Cerrar menú' : 'Abrir menú'}
          </button>
        </div>
        <div id="admin-navigation" className={`sidebar-menu${menuOpen ? ' is-open' : ''}`}
          onKeyDown={event => {
            if (event.key === 'Escape' && menuOpen) {
              setOpenAt(null)
              menuButton.current?.focus()
            }
          }}
          onClick={event => {
            if (menuOpen && (event.target as HTMLElement).closest('a')) {
              setOpenAt(null)
              menuButton.current?.focus()
            }
          }}>
        <div className="brand-panel">
          <div className="marca-territorios">
            <SimboloTerritorios tamaño={40} />
            <div>
              <h1>Territorios</h1>
              <p className="brand-copy">Congregación San Juan</p>
            </div>
          </div>
        </div>

        <nav className="module-nav" aria-label="Módulos principales">
          {visibleModules.map((module) => (
            <NavLink
              key={module.path}
              to={module.path}
              title={module.summary}
              className={({ isActive }) =>
                isActive ? 'module-link active' : 'module-link'
              }
              end={module.path === '/'}
            >
            <span className="module-icon" aria-hidden="true">
                <Icono nombre={module.icon} tamaño={25} />
              </span>
              <span>
                <strong>{module.title}</strong>
                <small>{module.summary}</small>
              </span>
            </NavLink>
          ))}
        </nav>

        <NavLink to="/predicacion" className="module-link vista-hermano-link" title="Lo que ve un publicador en el teléfono.">
          <span className="module-icon" aria-hidden="true">
            <Icono nombre="persona" tamaño={25} />
          </span>
          <span>
            <strong>Vista del hermano</strong>
            <small>Lo que ve un publicador en el teléfono.</small>
          </span>
        </NavLink>

        <section className="user-card" aria-label="Sesión">
          <strong>{profile?.full_name || user?.email || 'Usuario'}</strong>
          {/* Decía «Rol: admin · Módulos: acceso completo»: el nombre interno
              del rol y una lista que el menú de arriba ya muestra. */}
          <small>
            {adminPanel
              ? 'Acceso a todo el panel'
              : moduleAccess.length > 0
                ? `Puede usar: ${moduleAccess.map((clave) => moduloNombre[clave] ?? clave).join(', ')}`
                : 'Todavía sin acceso asignado'}
          </small>
          <button type="button" className="ghost-button" onClick={() => setHojaSalir(true)}>
            <Icono nombre="cerrar" tamaño={18} />
            Cerrar sesión
          </button>
        </section>

        {/* La invitacion a instalar vive en un desplegable cerrado: no es una
            decision del dia. Antes compartia lugar con un cartel de "Base de
            prueba" que era falso (esta base es la de verdad) y se quito. */}
        {canInstall && !isInstalled ? (
          <details className="sidebar-extras">
            <summary>Ajustes de la app</summary>

            {canInstall && !isInstalled ? (
              <button
                type="button"
                className="ghost-button"
                disabled={isInstalling}
                onClick={() => void promptInstall()}
              >
                <Icono nombre="descargar" tamaño={18} />
                {isInstalling ? 'Abriendo instalación…' : 'Instalar como aplicación'}
              </button>
            ) : null}
          </details>
        ) : null}
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
      <ConfirmarCerrarSesion abierto={hojaSalir} alCerrar={() => setHojaSalir(false)} />
    </div>
  )
}
