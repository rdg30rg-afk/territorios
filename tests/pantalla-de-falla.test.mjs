import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import vm from 'node:vm'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')
const fuente = leer('src/components/PantallaDeFalla.tsx')
const app = leer('src/App.tsx')

const codigo = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText

function montar() {
  const reportados = []
  const exports = {}
  const jsx = (type, props) => ({ type, props: props ?? {} })
  class Component {
    constructor(props) { this.props = props }
  }
  vm.runInNewContext(codigo, {
    exports,
    window: { location: { reload() { reportados.push('recarga') }, assign(ruta) { reportados.push(`ir:${ruta}`) } } },
    require(nombre) {
      if (nombre === 'react') return { Component }
      if (nombre === 'react/jsx-runtime') return { jsx, jsxs: jsx }
      if (nombre.endsWith('/reportarError')) return { reportarError: (error) => reportados.push(error) }
      if (nombre.endsWith('.css')) return {}
      throw new Error(`Dependencia inesperada: ${nombre}`)
    },
  })
  return { Pantalla: exports.PantallaDeFalla, reportados }
}

function textos(nodo, salida = []) {
  if (typeof nodo === 'string') salida.push(nodo)
  else if (Array.isArray(nodo)) nodo.forEach((hijo) => textos(hijo, salida))
  else if (nodo?.props) textos(nodo.props.children, salida)
  return salida
}

function botones(nodo, salida = []) {
  if (Array.isArray(nodo)) nodo.forEach((hijo) => botones(hijo, salida))
  else if (nodo?.props) {
    if (nodo.type === 'button') salida.push(nodo)
    botones(nodo.props.children, salida)
  }
  return salida
}

test('sin falla muestra la app tal cual', () => {
  const { Pantalla } = montar()
  const pantalla = new Pantalla({ children: 'la app' })
  assert.equal(pantalla.render(), 'la app')
})

test('con una falla muestra qué pasó y «Volver a cargar», no una página en blanco', () => {
  const { Pantalla, reportados } = montar()
  const pantalla = new Pantalla({ children: 'la app' })
  pantalla.state = Pantalla.getDerivedStateFromError(new Error('se rompió'))
  const dibujo = pantalla.render()
  const dicho = textos(dibujo).join(' ')
  assert.match(dicho, /Esta pantalla no se pudo mostrar/)
  assert.match(dicho, /Volver a cargar/)
  assert.doesNotMatch(dicho, /se rompió|Error|undefined/)

  const [recargar, inicio] = botones(dibujo)
  assert.equal(textos(recargar).join('').trim(), 'Volver a cargar')
  recargar.props.onClick()
  inicio.props.onClick()
  assert.deepEqual(reportados, ['recarga', 'ir:/'])
})

test('la falla atrapada se sigue registrando en errores_cliente', () => {
  const { Pantalla, reportados } = montar()
  const error = new Error('se rompió el mapa')
  new Pantalla({ children: null }).componentDidCatch(error)
  assert.deepEqual(reportados, [error])
})

test('App envuelve las rutas con la pantalla de falla y dice «Cargando…»', () => {
  assert.ok(app.indexOf('<PantallaDeFalla>') < app.indexOf('<Routes>'))
  assert.ok(app.indexOf('</Routes>') < app.indexOf('</PantallaDeFalla>'))
  assert.match(app, />Cargando…</)
  assert.doesNotMatch(app, /Cargando modulo/)
})
