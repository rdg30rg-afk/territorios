import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  LECCIONES, NIVELES, NOMBRE_DE_VISTA, claveDeBienvenida, conHechas, etiquetasDe, leccionesPara,
  leerRegistro, loTuyo, nombreDelRepaso, recorridoDe, recorridoRapido, siguienteSinAprender,
} from '../src/lib/bienvenida.ts'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const leer = (ruta) => readFileSync(join(repoRoot, ruta), 'utf8')

const base = {
  role: 'viewer', access_status: 'active', driver_id: null, group_id: null, group_number: null, group_name: null,
  rol_en_grupo: null, miembro_estado: null, punto_grupo_id: null, punto_grupo_nombre: null,
  punto_grupo_lat: null, punto_grupo_lng: null, es_super_de_grupo: false,
}
const enGrupo = { ...base, group_id: 'g3', group_number: 3, group_name: 'Grupo 3', rol_en_grupo: 'publicador', miembro_estado: 'confirmado' }
const conductor = { ...enGrupo, role: 'conductor', driver_id: 'd1', puede_informar_salidas: true }
const encargado = { ...enGrupo, role: 'superintendente', rol_en_grupo: 'superintendente', es_super_de_grupo: true }
const pendiente = { ...enGrupo, miembro_estado: 'pendiente' }

const para = (contexto, tengoTerritorio, nivel = 'justo') => leccionesPara({ contexto, tengoTerritorio, nivel })

// ------------------------------------------------ a cada uno, lo suyo

test('publicador con territorio: ver la salida, marcar y devolver', () => {
  assert.deepEqual(para(enGrupo, true), ['ver-salida', 'marcar', 'devolver'])
})

test('publicador sin territorio: ver la salida y pedir uno', () => {
  assert.deepEqual(para(enGrupo, false), ['ver-salida', 'pedir'])
})

test('conductor: suma el territorio del grupo e informar la salida', () => {
  assert.deepEqual(para(conductor, false), ['ver-salida', 'marcar-grupo', 'informar', 'pedir'])
  assert.deepEqual(loTuyo(para(conductor, true)), ['ver-salida', 'marcar-grupo', 'informar'])
})

test('encargado del grupo: primero lo del grupo (aprobar, programar, punto)', () => {
  const todas = para(encargado, false)
  assert.deepEqual(loTuyo(todas), ['aprobar', 'programar', 'punto'])
  assert.ok(todas.includes('invitar'))
  assert.ok(todas.includes('marcar-grupo'))
  assert.ok(todas.indexOf('ver-salida') > todas.indexOf('punto'))
})

test('todavía sin grupo: lo primero es poner el código', () => {
  const todas = para(base, false)
  assert.equal(todas[0], 'codigo')
  assert.ok(todas.includes('ver-salida'))
  assert.ok(!todas.includes('marcar-grupo'))
})

test('esperando que lo confirmen: no se le enseña a pedir ni a marcar el del grupo', () => {
  const todas = para(pendiente, false)
  assert.ok(!todas.includes('pedir'))
  assert.ok(!todas.includes('marcar-grupo'))
  assert.ok(todas.includes('ver-salida'))
})

test('sin datos de la cuenta igual hay algo para mostrar', () => {
  assert.ok(para(null, false).includes('ver-salida'))
  assert.ok(para(undefined, false).length > 0)
})

test('«Me cuesta» empieza por cómo moverse; los otros ritmos no', () => {
  assert.equal(para(enGrupo, true, 'poco')[0], 'tocar')
  for (const nivel of ['mucho', 'justo', 'sin-repaso']) assert.ok(!para(enGrupo, true, nivel).includes('tocar'))
})

test('nadie recibe una lección repetida y «lo tuyo» son tres como mucho', () => {
  for (const contexto of [base, enGrupo, conductor, encargado, pendiente, null]) {
    for (const territorio of [true, false]) {
      for (const nivel of ['mucho', 'justo', 'poco', 'sin-repaso']) {
        const todas = para(contexto, territorio, nivel)
        assert.equal(new Set(todas).size, todas.length)
        assert.ok(todas.length >= 1)
        assert.ok(loTuyo(todas).length <= 3)
        for (const id of todas) assert.ok(LECCIONES[id], id)
      }
    }
  }
})

test('las etiquetas dicen cargo, grupo y territorio', () => {
  assert.deepEqual(etiquetasDe(conductor, '12'), ['Conductor', 'Grupo 3', 'Territorio 12'])
  assert.deepEqual(etiquetasDe(base, null), ['Publicador', 'Sin grupo todavía'])
  assert.ok(etiquetasDe(pendiente, null).includes('Esperando aprobación'))
  assert.deepEqual(etiquetasDe(null, null), [])
})

// ------------------------------------------------ las tres preguntas

test('las tres maneras de llevarse con el teléfono llevan a un repaso', () => {
  assert.deepEqual(NIVELES.map((n) => n.id), ['mucho', 'justo', 'poco'])
  for (const nivel of NIVELES) {
    assert.ok(nivel.titulo && nivel.detalle && nivel.promesa)
    assert.notEqual(nombreDelRepaso(nivel.id), 'Sin repaso')
  }
  assert.equal(nombreDelRepaso('sin-repaso'), 'Sin repaso')
})

// ------------------------------------------------ las lecciones

const todosLosPasos = Object.values(LECCIONES).flatMap((l) => [...l.pasos, l.rapido].map((paso) => ({ leccion: l.id, paso })))

test('cada lección tiene título, cierre, pasos y un resumen rápido que solo se mira', () => {
  for (const leccion of Object.values(LECCIONES)) {
    assert.ok(leccion.titulo.length >= 8, leccion.id)
    assert.match(leccion.cierre, /^Ya sabés .+\.$/, leccion.id)
    assert.ok(leccion.pasos.length >= 1 && leccion.pasos.length <= 4, leccion.id)
    assert.equal(leccion.rapido.avanza, 'mirar', leccion.id)
  }
})

test('el repaso no guarda nada: lo único que se toca de verdad abre, entra o cierra', () => {
  // Marcar una manzana, pedir, devolver, confirmar o informar se MIRAN.
  const seTocan = new Set(todosLosPasos.filter((p) => p.paso.avanza === 'tocar').map((p) => p.paso.blanco))
  assert.deepEqual([...seTocan].sort(), ['listo', 'marcar', 'tu-grupo'])
})

test('cada paso es una frase corta, en voseo y con punto', () => {
  for (const { leccion, paso } of todosLosPasos) {
    for (const texto of [paso.orden, paso.ayuda, paso.siFalta].filter(Boolean)) {
      assert.ok(texto.length <= 120, `${leccion}: ${texto}`)
      assert.match(texto, /[.?]$/, `${leccion}: ${texto}`)
      assert.doesNotMatch(texto, /\b(clic|click|pulsa|presion|haz |toca |tienes|puedes|quieres)\b/i, `${leccion}: ${texto}`)
    }
  }
})

test('las pestañas se nombran como en la app', () => {
  assert.deepEqual(NOMBRE_DE_VISTA, { hoy: 'Hoy', salidas: 'Salidas', territorio: 'Mi territorio' })
})

test('todo lo que el pin señala existe en las pantallas', () => {
  const fuentes = [
    'src/pages/PredicacionPage.tsx', 'src/components/MiCuenta.tsx', 'src/components/BarraDeMarcado.tsx',
    'src/components/TerritorioDelGrupo.tsx', 'src/components/HojaMiGrupo.tsx',
    'src/components/GestionSalidasGrupo.tsx', 'src/components/ElegirTerritorio.tsx',
  ].map(leer).join('\n')
  const blancos = new Set(todosLosPasos.map((p) => p.paso.blanco).filter(Boolean))
  assert.ok(blancos.size >= 15)
  for (const blanco of blancos) assert.ok(fuentes.includes(`data-guia="${blanco}"`), `falta data-guia="${blanco}"`)
  // Las tres pestañas, a las que la guía manda a tocar.
  assert.ok(fuentes.includes('data-guia={`pestania-${id}`}'))
})

test('el recorrido numera los pasos y el rápido es uno por lección', () => {
  const marcar = recorridoDe('marcar')
  assert.deepEqual(marcar.map((t) => t.numero), [1, 2, 3, 4])
  assert.ok(marcar.every((t) => t.de === 4 && t.leccion === 'marcar'))
  const rapido = recorridoRapido(['ver-salida', 'marcar', 'devolver'])
  assert.deepEqual(rapido.map((t) => [t.leccion, t.numero, t.de]), [['ver-salida', 1, 3], ['marcar', 2, 3], ['devolver', 3, 3]])
  assert.ok(rapido.every((t) => t.paso.avanza === 'mirar'))
})

test('«seguir con la que falta» elige la primera sin ver', () => {
  assert.equal(siguienteSinAprender(['ver-salida', 'marcar', 'devolver'], ['ver-salida']), 'marcar')
  assert.equal(siguienteSinAprender(['ver-salida', 'marcar'], ['marcar', 'ver-salida']), null)
})

// ------------------------------------------------ lo que queda en el teléfono

test('lo guardado se lee con cuidado: lo roto o viejo es como no haber entrado', () => {
  assert.equal(claveDeBienvenida('abc'), 'vh-bienvenida:abc')
  for (const roto of [null, undefined, '', 'no es json', '{}', '{"v":2,"repaso":"justo","hechas":[]}', '{"v":1,"repaso":"otro"}', 'null', '[]']) {
    assert.equal(leerRegistro(roto), null, String(roto))
  }
  assert.deepEqual(leerRegistro('{"v":1,"repaso":"sin-repaso"}'), { v: 1, repaso: 'sin-repaso', hechas: [] })
  assert.deepEqual(
    leerRegistro('{"v":1,"repaso":"poco","hechas":["marcar","no-existe",7,"marcar","pedir"]}'),
    { v: 1, repaso: 'poco', hechas: ['marcar', 'pedir'] },
  )
})

test('anotar una lección vista no la repite ni cambia el ritmo', () => {
  const antes = { v: 1, repaso: 'justo', hechas: ['marcar'] }
  assert.deepEqual(conHechas(antes, ['marcar', 'devolver']), { v: 1, repaso: 'justo', hechas: ['marcar', 'devolver'] })
  assert.deepEqual(antes.hechas, ['marcar'])
})

// ------------------------------------------------ las reglas de la vista del hermano

const css = leer('src/styles/bienvenida.css').replace(/\/\*[\s\S]*?\*\//g, '')
const FICHAS = { '--t-label': 16, '--t-body': 18, '--t-lead': 21, '--t-h2': 29 }

/** Los px que da un tamaño de letra en un teléfono de `ancho` px con la letra en `paso`. */
function px(valor, paso, ancho) {
  const v = valor.trim()
  const partes = (texto) => {
    const salida = []
    let nivel = 0
    let actual = ''
    for (const letra of texto) {
      if (letra === '(') nivel += 1
      if (letra === ')') nivel -= 1
      if (letra === ',' && nivel === 0) { salida.push(actual); actual = '' } else actual += letra
    }
    return [...salida, actual]
  }
  let m
  if ((m = v.match(/^(min|max)\((.*)\)$/))) {
    const valores = partes(m[2]).map((parte) => px(parte, paso, ancho))
    return m[1] === 'min' ? Math.min(...valores) : Math.max(...valores)
  }
  if ((m = v.match(/^calc\((\d+(?:\.\d+)?)px \* var\(--step\)\)$/))) return Number(m[1]) * paso
  if ((m = v.match(/^var\((--t-[a-z0-9]+)\)$/))) return FICHAS[m[1]] * paso
  if ((m = v.match(/^(\d+(?:\.\d+)?)px$/))) return Number(m[1])
  if ((m = v.match(/^(\d+(?:\.\d+)?)vw$/))) return (Number(m[1]) * ancho) / 100
  throw new Error(`tamaño que no sé medir: ${valor}`)
}

test('regla 1 · ninguna letra baja de 16 px, con los tres tamaños y en teléfono angosto', () => {
  const tamanios = [
    ...[...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]),
    // `font: 700 <tamaño>/<alto> Urbanist`
    ...[...css.matchAll(/font:\s*\d{3}\s+(.+?)\/[\d.]+\s+Urbanist/g)].map((m) => m[1]),
  ]
  assert.ok(tamanios.length >= 25)
  for (const ancho of [320, 375, 430]) {
    for (const paso of [1, 1.25, 1.5]) {
      for (const valor of tamanios) assert.ok(px(valor, paso, ancho) >= 16, `${valor} a ${ancho}px con letra ×${paso}`)
    }
  }
})

test('regla 2 · todo lo que se toca mide 56 px o más', () => {
  const botones = ['bv-boton', 'bv-ahora-no', 'bv-volver', 'bv-letra', 'bv-nivel', 'bv-saltear', 'guia-salir', 'guia-entendido', 'usa-leccion']
  for (const clase of botones) {
    // Una clase puede tener más de una regla (la compartida y la propia).
    const altos = [...css.matchAll(new RegExp(`\\.vh \\.${clase} \\{([^}]*)\\}`, 'g'))]
      .map((regla) => regla[1].match(/min-height:\s*(\d+)px/))
      .filter(Boolean)
      .map((alto) => Number(alto[1]))
    assert.ok(altos.length > 0, `no encuentro el alto de .${clase}`)
    assert.ok(Math.min(...altos) >= 56, `.${clase} mide menos de 56 px`)
  }
  // Y no queda ningún botón de estas pantallas sin su clase medida.
  const pantallas = ['src/components/Bienvenida.tsx', 'src/components/GuiaPin.tsx', 'src/components/RepasoDelPin.tsx'].map(leer).join('\n')
  const clasesDeBoton = [...pantallas.matchAll(/<button[^>]*?className=(?:"([^"]+)"|\{[^}]*?'([^']+)'[^}]*\})/gs)].map((m) => (m[1] ?? m[2]).split(' ')[0])
  assert.ok(clasesDeBoton.length >= 10)
  for (const clase of clasesDeBoton) assert.ok([...botones, 'boton'].includes(clase), `botón sin medir: ${clase}`)
})

test('regla 3 · lo elegido no se dice solo con color: lleva tilde y borde', () => {
  const bienvenida = leer('src/components/Bienvenida.tsx')
  assert.match(bienvenida, /aria-checked=\{elegida\}/)
  assert.match(bienvenida, /aria-checked=\{elegido\}/)
  assert.match(bienvenida, /elegido && <Icono nombre="tilde"/)
  assert.match(css, /\.vh \.bv-letra\.on,\s*\.vh \.bv-nivel\.on \{ border-color: var\(--ink\); \}/)
  // Una lección vista dice «Ya la viste», además del tilde.
  assert.match(leer('src/components/RepasoDelPin.tsx'), /Ya la viste/)
})

test('la salida para quien ya usa la app está, y las tres opciones empiezan el repaso', () => {
  const bienvenida = leer('src/components/Bienvenida.tsx')
  assert.match(bienvenida, /Ya uso esta app: entrar sin repaso/)
  assert.match(bienvenida, /alTerminar\('sin-repaso', false\)/)
  assert.match(bienvenida, /alTerminar\(nivel, true\)/)
})
