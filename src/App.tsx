import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { AdminGuard } from './components/AdminGuard'
import { AuthGuard } from './components/AuthGuard'
import { AvisoAccesoLento } from './components/AvisoAccesoLento'
import { ModuleGuard } from './components/ModuleGuard'
import { PantallaDeFalla } from './components/PantallaDeFalla'
import { RUTA_NUEVA_CONTRASENA } from './lib/authRedirect'
// Se importa acá para que escuche desde el arranque: el navegador avisa una
// sola vez que la app se puede instalar, antes de que cargue «Mi cuenta».
import './lib/instalarApp'
import { LoginPage } from './pages/LoginPage'
// Sin `lazy` a propósito: esta página lee el permiso del enlace del correo en
// la dirección al cargar el módulo, antes de que Supabase lo borre. Cargada
// en diferido llegaría tarde.
import { LlegadaDelCorreo, NuevaContrasenaPage } from './pages/NuevaContrasenaPage'

const ConductoresPage = lazy(() =>
  import('./pages/ConductoresPage').then((module) => ({
    default: module.ConductoresPage,
  })),
)
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
)
const ErroresPage = lazy(() =>
  import('./pages/ErroresPage').then((module) => ({
    default: module.ErroresPage,
  })),
)
const GruposPage = lazy(() =>
  import('./pages/GruposPage').then((module) => ({
    default: module.GruposPage,
  })),
)
const ImportacionPage = lazy(() =>
  import('./pages/ImportacionPage').then((module) => ({
    default: module.ImportacionPage,
  })),
)
const MapasPage = lazy(() =>
  import('./pages/MapasPage').then((module) => ({ default: module.MapasPage })),
)
const SalidasGrupoPage = lazy(() =>
  import('./pages/SalidasGrupoPage').then((module) => ({
    default: module.SalidasGrupoPage,
  })),
)
const SalidasPage = lazy(() =>
  import('./pages/SalidasPage').then((module) => ({ default: module.SalidasPage })),
)
const PuntosEncuentroPage = lazy(() =>
  import('./pages/PuntosEncuentroPage').then((module) => ({
    default: module.PuntosEncuentroPage,
  })),
)
const PredicacionPage = lazy(() =>
  import('./pages/PredicacionPage').then((module) => ({
    default: module.PredicacionPage,
  })),
)
const TerritorioPersonalPage = lazy(() =>
  import('./pages/TerritorioPersonalPage').then((module) => ({
    default: module.TerritorioPersonalPage,
  })),
)

function loadRoute(element: ReactNode) {
  return (
    <Suspense fallback={<div className="status-card" role="status">Cargando…</div>}>
      {element}
    </Suspense>
  )
}

function App() {
  return (
    // Un error al dibujar cualquier pantalla dejaba la página en blanco, sin
    // nada que tocar. Ahora cae acá: dice qué pasó y ofrece «Volver a cargar».
    <PantallaDeFalla>
    <LlegadaDelCorreo />
    <AvisoAccesoLento />
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* Fuera del AuthGuard: se llega desde el correo, sin haber entrado. */}
      <Route path={RUTA_NUEVA_CONTRASENA} element={<NuevaContrasenaPage />} />
      <Route element={<AuthGuard />}>
        {/* Fuera del AppShell a proposito: la vista del hermano tiene sus
            propias pestanias abajo, y dos navegaciones a la vez no son
            navegacion. Sin ModuleGuard: es la pantalla de cualquier
            publicador, y cada seccion muestra su estado vacio si RLS no le
            deja leer esos datos. */}
        <Route path="predicacion" element={loadRoute(<PredicacionPage />)} />
        <Route element={<AdminGuard />}>
          <Route element={<AppShell />}>
            <Route index element={loadRoute(<DashboardPage />)} />
            {/* Sin ModuleGuard: no es un modulo, es del admin. La pagina se
                guarda sola y el RLS del staging solo deja leer a un admin. */}
            <Route path="importacion" element={loadRoute(<ImportacionPage />)} />
            {/* Tampoco es un módulo ni está en el menú: se llega desde el
                renglón del Inicio. La página se guarda sola (solo admin). */}
            <Route path="errores" element={loadRoute(<ErroresPage />)} />
            <Route element={<ModuleGuard moduleKey="mapas" />}>
              <Route path="mapas" element={loadRoute(<MapasPage />)} />
            </Route>
            <Route element={<ModuleGuard moduleKey="conductores" />}>
              <Route path="conductores" element={loadRoute(<ConductoresPage />)} />
            </Route>
            <Route element={<ModuleGuard moduleKey="grupos" />}>
              <Route path="grupos" element={loadRoute(<GruposPage />)} />
            </Route>
            <Route element={<ModuleGuard moduleKey="salidas" />}>
              <Route path="salidas" element={loadRoute(<SalidasPage />)} />
              {/* No está en el menú: se llega desde Salidas. Corregir los
                  puntos es parte de armar las salidas. */}
              <Route path="puntos" element={loadRoute(<PuntosEncuentroPage />)} />
            </Route>
            <Route element={<ModuleGuard moduleKey="salidas_grupo" />}>
              <Route path="salidas-grupo" element={loadRoute(<SalidasGrupoPage />)} />
            </Route>
            <Route element={<ModuleGuard moduleKey="territorio_personal" />}>
              <Route
                path="territorio-personal"
                element={loadRoute(<TerritorioPersonalPage />)}
              />
            </Route>
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </PantallaDeFalla>
  )
}

export default App
