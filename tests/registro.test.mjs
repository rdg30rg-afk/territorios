import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  LARGO_DEL_CODIGO, PASOS_DE_REGISTRO, correoValido, errorDeRegistro, faltaEnElPaso, finDeRegistro,
  leerFinDeRegistro, sugerirUsuario,
} from '../src/lib/registro.ts'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')
const completos = { nombre: 'Juan Pérez', correo: 'juan@gmail.com', usuario: 'jperez', clave: 'abc123', codigo: '' }

test('el usuario sugerido sale del nombre: inicial y apellido, sin acentos ni espacios', () => {
  assert.equal(sugerirUsuario('Juan Pérez'), 'jperez')
  assert.equal(sugerirUsuario('  María del Carmen Núñez  '), 'mnunez')
  assert.equal(sugerirUsuario('Ana'), 'ana')
  assert.equal(sugerirUsuario(''), '')
  const largo = sugerirUsuario('Maximiliano Fernandezdelaconcepcionylasmercedes')
  assert.ok(largo.length <= 20)
  assert.match(largo, /^[a-z0-9]+$/)
})

test('un correo vale si tiene arroba, algo antes y un dominio con punto', () => {
  for (const bueno of ['juan@gmail.com', ' ana.luz@yahoo.com.ar ']) assert.equal(correoValido(bueno), true, bueno)
  for (const malo of ['', 'juan', 'juan@', '@gmail.com', 'juan@gmail', 'juan perez@gmail.com']) {
    assert.equal(correoValido(malo), false, malo)
  }
})

test('cada paso pide lo suyo y nada más', () => {
  assert.equal(PASOS_DE_REGISTRO, 4)
  for (const paso of [1, 2, 3, 4]) assert.equal(faltaEnElPaso(paso, completos), null, `paso ${paso}`)
  // Con todo lo demás vacío, cada paso solo mira su dato.
  const vacios = { nombre: '', correo: '', usuario: '', clave: '', codigo: '' }
  assert.equal(faltaEnElPaso(1, { ...vacios, nombre: 'Juan Pérez' }), null)
  assert.equal(faltaEnElPaso(2, { ...vacios, correo: 'juan@gmail.com' }), null)
  assert.equal(faltaEnElPaso(3, { ...vacios, usuario: 'jperez', clave: 'abc123' }), null)
  assert.equal(faltaEnElPaso(4, vacios), null, 'el código es opcional')
})

test('lo que falta se dice con palabras que dicen qué hacer', () => {
  assert.match(faltaEnElPaso(1, { ...completos, nombre: ' a ' }), /nombre/)
  assert.match(faltaEnElPaso(2, { ...completos, correo: '' }), /Escribí tu correo/)
  assert.match(faltaEnElPaso(2, { ...completos, correo: 'juanperez' }), /arroba \(@\)/)
  assert.match(faltaEnElPaso(2, { ...completos, correo: 'juan@gmail' }), /completo/)
  assert.match(faltaEnElPaso(3, { ...completos, usuario: 'jp' }), /3 letras/)
  assert.match(faltaEnElPaso(3, { ...completos, usuario: 'juan perez' }), /sin espacios/)
  assert.match(faltaEnElPaso(3, { ...completos, usuario: 'juan@gmail.com' }), /sin arroba/)
  assert.match(faltaEnElPaso(3, { ...completos, clave: '12345' }), /6 letras o números/)
  assert.match(faltaEnElPaso(4, { ...completos, codigo: 'ABC' }), /dejalo vacío/)
  assert.equal(faltaEnElPaso(4, { ...completos, codigo: 'A'.repeat(LARGO_DEL_CODIGO) }), null)
})

test('un error del servidor vuelve al paso donde se arregla', () => {
  assert.equal(errorDeRegistro('User already registered').paso, 2)
  assert.match(errorDeRegistro('User already registered').texto, /Olvidé mi contraseña/)
  assert.equal(errorDeRegistro('Email address "x" is invalid').paso, 2)
  assert.equal(errorDeRegistro('Password should be at least 6 characters').paso, 3)
  assert.equal(errorDeRegistro('Database error saving new user').paso, 3)
  assert.match(errorDeRegistro('duplicate key value violates unique constraint').texto, /otro/)
  // Lo que no se reconoce se queda en el último paso y lo explica la pantalla.
  assert.deepEqual(errorDeRegistro('Failed to fetch'), { paso: 4, texto: null })
})

test('el final depende de cómo quedó la cuenta', () => {
  assert.equal(finDeRegistro({ joined: true, confirmed: true }), 'grupo')
  assert.equal(finDeRegistro({ joined: false, confirmed: true }), 'lista')
  assert.equal(finDeRegistro({ joined: false, confirmed: false }), 'correo')
  // La cuenta existe aunque el código estuviera mal: no se le pide crearla de nuevo.
  assert.equal(finDeRegistro({ cuentaCreada: true }), 'codigo-malo')
})

test('el final guardado se lee con cuidado: lo roto o ajeno no se muestra', () => {
  const bueno = { tipo: 'correo', nombre: 'Juan', codigo: 'ABC234', usuario: 'jperez' }
  assert.deepEqual(leerFinDeRegistro(JSON.stringify(bueno)), bueno)
  for (const malo of [null, '', 'no es json', '[]', '{"tipo":"otro"}', 'null', '7']) {
    assert.equal(leerFinDeRegistro(malo), null, String(malo))
  }
  const raro = leerFinDeRegistro(JSON.stringify({ tipo: 'lista', nombre: 7, codigo: 'X'.repeat(40), usuario: null }))
  assert.deepEqual(raro, { tipo: 'lista', nombre: '', codigo: 'X'.repeat(LARGO_DEL_CODIGO), usuario: '' })
})

// ---------------------------------------------------------------- la pantalla

test('la entrada usa las piezas del pin y cada final tiene sus pasos', () => {
  const pagina = leer('src/pages/LoginPage.tsx')
  assert.match(pagina, /className=\{`vh entrada \$\{clase\}`\}/)
  assert.match(pagina, /<PinCompanero\s+className="entrada-pin"/)
  for (const tipo of ['grupo', 'lista', 'correo', "'codigo-malo'"]) {
    assert.match(pagina, new RegExp(`\\n  ${tipo}: \\{\\n    saludo: `), `falta el cierre «${tipo}»`)
  }
  // Las pestañas «Ingresar / Solicitar acceso» ya no están: crear la cuenta es
  // una tarjeta aparte, y los pasos validan con palabras propias.
  assert.doesNotMatch(pagina, /auth-mode-tabs|Solicitar acceso/)
  assert.match(pagina, /onSubmit=\{seguir\} noValidate/)
})

test('los estilos de la entrada respetan las reglas: 16 px o más y 56 px lo que se toca', () => {
  const css = leer('src/styles/entrada.css')
  // Ninguna letra fija por debajo de 16 px.
  for (const [, px] of css.matchAll(/font(?:-size)?:[^;]*?\b(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(px) >= 16, `hay una letra de ${px}px`)
  }
  const reglaDe = (selector) => {
    const desde = css.indexOf(`${selector} {`)
    assert.notEqual(desde, -1, `no está la regla ${selector}`)
    return css.slice(desde, css.indexOf('}', desde))
  }
  const alto = (selector) => Number(/min-height: (\d+)px/.exec(reglaDe(selector))?.[1] ?? 0)
  assert.ok(alto('.vh.entrada .ingreso-paso input') >= 56, 'el campo mide menos de 56 px')
  assert.ok(alto('.vh.entrada .entrada-casilla') >= 56, '«Ver lo que escribo» mide menos de 56 px')
  assert.ok(alto('.vh.entrada .entrada-nuevo') >= 56, '«Crear mi cuenta» mide menos de 56 px')
  assert.ok(alto('.vh.entrada .ingreso-paso .primary-button') >= 56, 'el botón mide menos de 56 px')
  // Los avisos no dependen del color: llevan borde, y en la pantalla, un dibujo.
  assert.match(reglaDe('.vh.entrada .ingreso-paso .form-feedback.error'), /border: 2px solid/)
  assert.match(leer('src/pages/LoginPage.tsx'), /<Icono nombre=\{tipo === 'error' \? 'error' : 'completo'\}/)
})
