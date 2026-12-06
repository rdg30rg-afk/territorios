import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const leer = (ruta) => readFile(new URL(ruta, import.meta.url), 'utf8')

const usuarios = await leer('../src/pages/DashboardPage.tsx')
const conductores = await leer('../src/pages/ConductoresPage.tsx')
const grupos = await leer('../src/pages/GruposPage.tsx')
const codigo = await leer('../src/components/CampoCodigoGrupo.tsx')
const hoja = await leer('../src/styles/panel-personas.css')
const roles = await leer('../supabase/migrations/20260908040000_roles_unificados_y_auditoria.sql')

const entreComillas = (texto) => [...texto.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])

test('Usuarios ofrece exactamente los niveles que acepta la base', () => {
  const enLaBase = entreComillas(roles.match(/check \(system_role in \(([^)]*)\)\)/)[1])
  const bloque = usuarios.slice(usuarios.indexOf('const NIVELES'), usuarios.indexOf('type CargoGrupo'))
  const enPantalla = [...bloque.matchAll(/valor: '([a-z_]+)'/g)].map((m) => m[1])
  assert.deepEqual([...enPantalla].sort(), [...enLaBase].sort())
})

test('Usuarios ofrece exactamente los cargos de grupo que acepta la base', () => {
  const enLaBase = entreComillas(roles.match(/check \(rol_en_grupo in \(([^)]*)\)\)/)[1])
  const bloque = usuarios.slice(usuarios.indexOf('const CARGOS'), usuarios.indexOf('type DriverOption'))
  const enPantalla = [...bloque.matchAll(/valor: '([a-z_]+)'/g)].map((m) => m[1])
  assert.deepEqual([...enPantalla].sort(), [...enLaBase].sort())
})

test('cada nivel y cada cargo dice qué puede hacer', () => {
  const bloque = usuarios.slice(usuarios.indexOf('const NIVELES'), usuarios.indexOf('type DriverOption'))
  const valores = [...bloque.matchAll(/valor: '/g)].length
  const frases = [...bloque.matchAll(/puede: ['`]/g)].length
  assert.equal(valores, 7)
  assert.equal(frases, valores)
})

test('Usuarios asigna cada rol con la función del servidor que lo cambia de verdad', () => {
  assert.match(usuarios, /rpc\('administrar_nivel_sistema'/)
  assert.match(usuarios, /rpc\('confirmar_miembro'/)
  assert.match(usuarios, /p_accion: 'cambiar_rol'/)
  assert.match(usuarios, /rpc\('administrar_grupo_usuario'/)
})

test('Usuarios ya no muestra lo que el servidor ignora', () => {
  assert.doesNotMatch(usuarios, /sinEfecto|todavía no hace nada|moduleLabels|admin-module-checks|toggleModule/)
  assert.doesNotMatch(usuarios, /type="checkbox"[^>]*\bdisabled\b(?!=)/)
})

test('Conductores desactiva en vez de eliminar', () => {
  assert.doesNotMatch(conductores, /\.delete\(\)/)
  assert.doesNotMatch(conductores, />\s*Eliminar\s*</)
  assert.match(conductores, /\.update\(\{ status: nuevo \}\)/)
  assert.match(conductores, /cambiarEstado\(driver, 'inactivo'\)/)
  assert.match(conductores, /cambiarEstado\(driver, 'activo'\)/)
  assert.match(conductores, /Conserva su ficha y toda su historia/)
})

test('Grupos lee los miembros reales y no el modelo viejo para decir quién está a cargo', () => {
  assert.match(grupos, /from\('grupo_miembros'\)\s*\.select\('id, group_id, profile_id, rol_en_grupo, estado'\)\s*\.is\('hasta', null\)/)
  assert.match(grupos, /miembro\.estado === 'confirmado' && miembro\.rol_en_grupo !== 'publicador'/)
  assert.doesNotMatch(grupos, /manager_role === 'superintendente' \|\| group\.manager_role === 'siervo'/)
})

test('Grupos se niega a eliminar un grupo con hermanos y dice cómo salir', () => {
  assert.match(grupos, /sePuedeEliminar = Boolean\(reales\) && miembrosDelQueSeElimina === 0/)
  assert.match(grupos, /Pasalos a otro grupo/)
})

test('el código de grupo deja un pedido, no promete la entrada', () => {
  assert.match(codigo, /Pedir entrar al grupo/)
  assert.doesNotMatch(codigo, /'Entrar al grupo'|Entrando…/)
})

test('ninguna confirmación del panel de personas es nativa', () => {
  for (const [nombre, fuente] of Object.entries({ usuarios, conductores, grupos })) {
    assert.doesNotMatch(fuente, /\b(window\.)?(confirm|alert)\(/, nombre)
  }
})

test('nada del panel de personas dice DEV, clon ni base de prueba', () => {
  for (const [nombre, fuente] of Object.entries({ usuarios, conductores, grupos, codigo })) {
    const visible = fuente.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    assert.doesNotMatch(visible, /\bDEV\b|\bclon\b|base de prueba/i, nombre)
  }
})

test('la hoja del panel no fija anchos que se corten a 768 px', () => {
  const sinComentarios = hoja.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(sinComentarios, /(^|[\s;{])(min-)?width:\s*(\d{3,})px/m)
  assert.doesNotMatch(sinComentarios, /white-space:\s*nowrap[^}]*overflow:\s*hidden/)
})
