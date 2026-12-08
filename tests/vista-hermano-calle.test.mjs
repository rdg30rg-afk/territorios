import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { textoDeEnvio } from '../src/lib/marcasPendientes.ts'
import { describirPrecarga } from '../src/lib/teselasPrecarga.ts'
import { TEXTO_DESHECHO, textoDeMarca } from '../src/lib/deshacerMarca.ts'
import { mensajeDeCopia } from '../src/lib/copiaDeMapa.ts'

const root = new URL('..', import.meta.url)
const leer = (ruta) => fs.readFileSync(new URL(ruta, root), 'utf8')

const calleCss = leer('src/styles/vista-hermano-calle.css')
const baseCss = leer('src/styles/vista-hermano.css')
const pagina = leer('src/pages/PredicacionPage.tsx')
const sprite = leer('public/iconos-territorios/sprite.svg')
const iconosTs = leer('src/lib/iconos.ts')
const componentes = {
  'AvisoDeshacer.tsx': leer('src/components/AvisoDeshacer.tsx'),
  'MarcasPendientes.tsx': leer('src/components/MarcasPendientes.tsx'),
  'MapaSinSenal.tsx': leer('src/components/MapaSinSenal.tsx'),
  'AvisoRechazadas.tsx': leer('src/components/AvisoRechazadas.tsx'),
}

// ----------------------------------------------------------- medir el CSS
// Se lee el CSS como lo lee el navegador: variables resueltas, @media aplanado.

function variablesDeLaEscala() {
  const bloque = baseCss.match(/\.vh \{([^}]*)\}/)?.[1]
  assert.ok(bloque, 'no se encontró el bloque de variables de .vh')
  const vars = {}
  for (const [, nombre, valor] of bloque.matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[nombre] = valor.trim()
  return vars
}
const VARS = variablesDeLaEscala()

/** Un valor de CSS en píxeles, o null si no se puede resolver. `paso` es la perilla de tamaño del texto. */
function aPx(valor, paso = 1) {
  const v = valor.trim()
  let m
  if ((m = v.match(/^(\d+(?:\.\d+)?)px$/))) return Number(m[1])
  if ((m = v.match(/^var\((--[\w-]+)\)$/))) return VARS[m[1]] ? aPx(VARS[m[1]], paso) : null
  if ((m = v.match(/^calc\(\s*(\d+(?:\.\d+)?)px\s*\*\s*var\(--step\)\s*\)$/))) return Number(m[1]) * paso
  return null
}

function reglasDe(css) {
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const reglas = []
  for (const [, selectores, cuerpo] of sinComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declaraciones = []
    for (const par of cuerpo.split(';')) {
      const i = par.indexOf(':')
      if (i > 0) declaraciones.push([par.slice(0, i).trim(), par.slice(i + 1).trim()])
    }
    reglas.push({ selectores: selectores.split(',').map((s) => s.trim()), declaraciones })
  }
  return reglas
}
const REGLAS = reglasDe(calleCss)

/** El tamaño de letra de una declaración `font-size` o `font`. */
function tamanioDeLetra([propiedad, valor], paso = 1) {
  if (propiedad === 'font-size') return aPx(valor, paso)
  if (propiedad === 'font') {
    const m = valor.match(/(var\(--t-[a-z0-9]+\)|\d+(?:\.\d+)?px)(?:\/[\d.]+)?/)
    return m ? aPx(m[1], paso) : null
  }
  return undefined
}

const declaracionesDe = (selector) =>
  REGLAS.filter((r) => r.selectores.includes(selector)).flatMap((r) => r.declaraciones)

test('la medición lee la escala real: 16 px de etiqueta y 56 px de toque', () => {
  assert.equal(aPx('var(--t-label)'), 16)
  assert.equal(aPx('var(--t-body)'), 18)
  assert.equal(aPx('var(--tap)'), 56)
  assert.equal(aPx('var(--t-label)', 1.3), 20.8)
  assert.ok(REGLAS.length >= 15, 'el parser tiene que ver las reglas del archivo, incluidas las de @media')
})

test('regla 1: ninguna letra de los avisos nuevos baja de 16 px, con el texto normal ni agrandado', () => {
  const medidos = new Set()
  for (const regla of REGLAS) {
    for (const declaracion of regla.declaraciones) {
      for (const paso of [1, 1.15, 1.3]) {
        const px = tamanioDeLetra(declaracion, paso)
        if (px === undefined) continue
        assert.notEqual(px, null, `no se pudo medir ${declaracion.join(': ')} en ${regla.selectores[0]}`)
        assert.ok(px >= 16, `${regla.selectores[0]}: ${declaracion.join(': ')} da ${px}px`)
        medidos.add(regla.selectores[0])
      }
    }
  }
  // Los cuatro componentes con texto tienen su tamaño declarado y medido.
  assert.deepEqual([...medidos].sort(), [
    '.vh .avisoCalle', '.vh .avisoCalleBoton', '.vh .estadoSinSenal', '.vh .estadoSinSenalBoton',
  ])
})

test('regla 2: todo lo que se toca mide 56 px de alto como mínimo', () => {
  const botones = [...new Set(REGLAS.flatMap((r) => r.selectores).filter((s) => /Boton$/.test(s)))]
  const propios = botones.filter((s) => s.split(' ').length === 2)
  assert.deepEqual(propios.sort(), ['.vh .avisoCalleBoton', '.vh .estadoSinSenalBoton'])
  // Las variantes (el botón de adentro de un aviso de color) solo cambian el color.
  for (const variante of botones.filter((s) => !propios.includes(s))) {
    for (const [propiedad] of declaracionesDe(variante)) {
      assert.match(propiedad, /^(background|color)$/, `${variante} cambia ${propiedad}`)
    }
  }
  for (const selector of propios) {
    const alto = declaracionesDe(selector).find(([p]) => p === 'min-height')
    assert.ok(alto, `${selector} no declara min-height`)
    assert.ok(aPx(alto[1]) >= 56, `${selector}: ${alto[1]}`)
  }
  // Los avisos enteros también: el de deshacer es de 56 px.
  for (const selector of ['.vh .avisoCalle', '.vh .estadoSinSenal']) {
    const alto = declaracionesDe(selector).find(([p]) => p === 'min-height')
    assert.ok(alto && aPx(alto[1]) >= 56, `${selector}: ${alto?.[1]}`)
  }
})

test('regla 2: ninguna regla fija una altura que achique un control por debajo de 56 px', () => {
  for (const regla of REGLAS) {
    for (const [propiedad, valor] of regla.declaraciones) {
      if (propiedad !== 'height' && propiedad !== 'max-height') continue
      const px = aPx(valor)
      assert.ok(px === null || px >= 56, `${regla.selectores[0]}: ${propiedad}: ${valor}`)
    }
  }
  // En teléfonos angostos el botón crece a todo el ancho; no se achica.
  const angosto = calleCss.slice(calleCss.indexOf('@media (max-width: 360px)'))
  assert.doesNotMatch(angosto, /min-height:\s*(?:[0-4]?\d)px/)
})

test('el estilo base de botones de la vista no se pisa: los nuevos nacen de .vh', () => {
  for (const regla of REGLAS) {
    for (const selector of regla.selectores) assert.match(selector, /^\.vh\b/, selector)
  }
  assert.match(calleCss, /\.vh \.avisoCalle\[hidden\] \{ display: none; \}/)
  assert.match(calleCss, /\.vh \.estadoSinSenal\[hidden\] \{ display: none; \}/)
})

// ------------------------------------------------- icono más palabra

const iconosPermitidos = new Set([...iconosTs.matchAll(/\| '([a-z-]+)'/g)].map((m) => m[1]))
const iconosEnSprite = new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]))
const palabras = (texto) => texto.trim().split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p))

function estadosDeLosAvisos() {
  const envio = []
  for (const enLinea of [true, false]) {
    for (const conError of [true, false]) {
      for (const cuadras of [1, 3]) envio.push(textoDeEnvio('pendientes', { porEnviar: { manzanas: 0, cuadras }, conError, enLinea }))
    }
  }
  envio.push(textoDeEnvio('enviado', { porEnviar: { manzanas: 0, cuadras: 0 }, conError: false, enLinea: true }))
  const precarga = [
    { fase: 'guardando', hechas: 3, total: 90 }, { fase: 'lista' },
    { fase: 'incompleta', motivo: 'fallas' }, { fase: 'incompleta', motivo: 'sin-cache' },
    { fase: 'ahorro-de-datos' },
  ].map(describirPrecarga)
  const marca = ['recorrido', 'no_accesible', 'revisitar', 'sin_dato']
    .map((estado) => ({ texto: textoDeMarca(estado, { tipo: 'manzana', etiqueta: 'b' }), icono: 'completo' }))
  const copia = ['red', 'otra'].map((causa) => ({ texto: mensajeDeCopia(new Date().toISOString(), causa), icono: 'sin-conexion' }))
  return { envio, precarga, marca, copia }
}

test('regla 3: cada aviso lleva un icono que existe y palabras enteras', () => {
  const { envio, precarga, marca, copia } = estadosDeLosAvisos()
  const todos = [
    ...envio, ...precarga, ...marca, ...copia,
    { texto: TEXTO_DESHECHO, icono: 'deshacer' },
    { texto: 'Deshacer', icono: 'deshacer' },
    ...precarga.flatMap((p) => (p.accion ? [{ texto: p.accion.etiqueta, icono: p.accion.icono }] : [])),
  ]
  assert.ok(todos.length >= 20)
  for (const aviso of todos) {
    assert.ok(iconosPermitidos.has(aviso.icono), `icono fuera del tipo IconoNombre: ${aviso.icono}`)
    assert.ok(iconosEnSprite.has(aviso.icono), `icono sin dibujo en el sprite: ${aviso.icono}`)
    assert.ok(palabras(aviso.texto).length >= 1 && /\p{L}{4,}/u.test(aviso.texto), `sin palabras: ${aviso.texto}`)
  }
  // Los avisos de estado dicen más que una palabra suelta.
  for (const aviso of [...envio, ...precarga, ...copia]) assert.ok(palabras(aviso.texto).length >= 2, aviso.texto)
})

test('regla 3: los estados que cambian de color también cambian de icono y de palabras', () => {
  const { precarga } = estadosDeLosAvisos()
  const [guardando, lista, incompleta, , ahorro] = precarga
  const distintos = (a, b) => a.icono !== b.icono && a.texto !== b.texto
  for (const [x, y] of [[guardando, lista], [lista, incompleta], [lista, ahorro], [incompleta, ahorro], [guardando, incompleta]]) {
    assert.ok(distintos(x, y), `${x.texto} / ${y.texto}`)
  }
  const dos = { manzanas: 0, cuadras: 2 }
  const pendientes = textoDeEnvio('pendientes', { porEnviar: dos, conError: false, enLinea: false })
  const enviando = textoDeEnvio('pendientes', { porEnviar: dos, conError: false, enLinea: true })
  const trabadas = textoDeEnvio('pendientes', { porEnviar: dos, conError: true, enLinea: true })
  const enviado = textoDeEnvio('enviado', { porEnviar: { manzanas: 0, cuadras: 0 }, conError: false, enLinea: true })
  for (const [x, y] of [[pendientes, enviado], [enviando, enviado], [trabadas, enviado], [trabadas, enviando], [pendientes, trabadas]]) {
    assert.ok(distintos(x, y), `${x.texto} / ${y.texto}`)
  }
})

test('regla 3: cada botón nuevo lleva un <Icono> y su palabra', () => {
  let botones = 0
  for (const [archivo, fuente] of Object.entries(componentes)) {
    for (const [, cuerpo] of fuente.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
      botones++
      assert.match(cuerpo, /<Icono nombre=/, `${archivo}: un botón sin icono`)
      const sinIcono = cuerpo.replace(/<Icono[^>]*\/>/g, '').trim()
      assert.ok(/\p{L}{4,}/u.test(sinIcono) || /\{[\w.]*etiqueta\}/.test(sinIcono), `${archivo}: un botón sin palabra: ${sinIcono}`)
    }
  }
  assert.equal(botones, 4, 'Deshacer, Reintentar (envío), el botón del mapa guardado y «Ver cuáles» (rechazadas)')
})

test('regla 3: cada aviso muestra su icono junto a su texto, no uno de los dos', () => {
  assert.match(componentes['AvisoDeshacer.tsx'], /<Icono nombre="completo"[^>]*\/>\s*<span className="avisoCalleTexto">\{marca\.texto\}<\/span>/)
  assert.match(componentes['MarcasPendientes.tsx'], /<Icono nombre=\{frase\.icono\}[^>]*\/>\s*<span className="avisoCalleTexto">\{frase\.texto\}<\/span>/)
  assert.match(componentes['MapaSinSenal.tsx'], /<Icono nombre=\{vista\.icono\}[^>]*\/>\s*<span className="estadoSinSenalTexto">\{vista\.texto\}<\/span>/)
  assert.match(componentes['MapaSinSenal.tsx'], /<Icono nombre="sin-conexion"[^>]*\/>\s*<span className="avisoCalleTexto">\{mensajeDeCopia/)
  // Las regiones de estado viven siempre (aunque estén ocultas) para que se anuncien.
  for (const fuente of Object.values(componentes)) assert.match(fuente, /role="status"/)
})

// ------------------------------------------------- la página los usa

test('la página arma la vista de la calle con los cuatro pedidos', () => {
  // H6: pantalla encendida solo con el mapa propio en modo marcar.
  assert.match(pagina, /usePantallaEncendida\(editando && vista === 'territorio'\)/)
  // H3: aviso de deshacer y el camino de siempre (eventos nuevos, no borrado).
  assert.match(pagina, /<AvisoDeshacer marca=\{enMapa \? reciente : null\}/)
  // Deshacer escribe todas las cuadras de una vez (todas o ninguna).
  assert.match(pagina, /await enqueueAll\(conOrigenAdmin\(entradasParaDeshacer\(reciente\.cambios, territorioId, userId\)/)
  // H4: marcas pendientes a partir de la cola.
  assert.match(pagina, /const marcasEnCola = enCaminoLista\.length/)
  assert.match(pagina, /<MarcasPendientes[\s\S]*?enLinea=\{online\}/)
  // H1: copia al cargar, copia si falla, y límite de espera.
  assert.match(pagina, /guardarCopiaDeMapa\(almacenDelTelefono\(\)/)
  assert.match(pagina, /leerCopiaDeMapa<Manzana, Lado>\(almacenDelTelefono\(\)/)
  assert.match(pagina, /conLimiteDeCarga\(Promise\.all\([\s\S]*?\), LIMITE_CARGA_MAPA_MS\)/)
  assert.match(pagina, /<EstadoMapaSinSenal estado=\{mapaSinSenal\.estado\}/)
  assert.match(pagina, /<AvisoDeCopia copia=/)
  assert.match(pagina, /import '\.\.\/styles\/vista-hermano-calle\.css'/)
})

test('la copia solo se guarda del territorio propio y solo desde lo que trajo la base', () => {
  const guardado = pagina.match(/if \(asignadoRef\.current && perfilIdRef\.current\) \{([\s\S]*?)\n      \}\n/)
  assert.ok(guardado, 'no se encontró el guardado de la copia')
  assert.match(guardado[1], /manzanas: manzanasNuevas/)
  assert.match(guardado[1], /lados: ladosNuevos/)
  assert.match(guardado[1], /estados: estadosNuevos/)
  assert.match(guardado[1], /guardadoEl: new Date\(\)\.toISOString\(\)/)
  // Las marcas pendientes no se mezclan en la copia: viven en la cola.
  assert.doesNotMatch(guardado[1], /cola\./)
})

test('las cuadras se pintan sobre el borde (una sola línea) y se tocan del lado de su manzana', () => {
  // Se fue el «9 m hacia el centro» (inclinaba, quebraba y sacaba cuadras de
  // su manzana): la línea del toque la calcula trazoCuadra, probada con datos
  // reales en tests/trazo-cuadra.test.mjs.
  assert.doesNotMatch(pagina, /haciaAdentro/)
  assert.match(pagina, /from '\.\.\/lib\/trazoCuadra'/)
  assert.match(pagina, /from '\.\.\/lib\/bordeCuadra'/)
  const pintar = pagina.match(/const dibujarPropio = useCallback\(([\s\S]*?)\n  \)\n/)?.[1]
  const tocar = pagina.match(/const resolverToque = useCallback\(([\s\S]*?)\n  \)\n/)?.[1]
  assert.ok(pintar && tocar, 'no se encontraron dibujarPropio y resolverToque')
  // Limpieza de diciembre: se DIBUJA una sola línea por lado, sobre el borde
  // de la manzana (bordeCuadra), y solo los lados marcados: el lado sin marcar
  // es el marco del polígono. Antes se dibujaba el marco MÁS un trazo 7 m
  // adentro: dos líneas por lado.
  assert.match(pintar, /bordeDeLado\(mz\.geometry_geojson, lado\.geometry_geojson\)/)
  assert.doesNotMatch(pintar, /trazoDeLado\(/)
  assert.match(pintar, /if \(estado === 'sin_marca'\) continue/)
  assert.match(pagina, /L\.polygon\(anillo, \{\s+\/\/[^\n]*\n\s+\/\/[^\n]*\n\s+\.\.\.estiloMarco\(undefined\),/)
  // El TOQUE no cambió: sigue eligiendo con la paralela hacia adentro, del
  // lado de la calle de su manzana. Que lo dibujado y lo tocado son la misma
  // cuadra lo prueba tests/trazo-cuadra.test.mjs con datos reales.
  assert.match(tocar, /trazoDeLado\(m\.geometry_geojson!, lado\.geometry_geojson\)/)
  // El toque elige del lado correcto de la calle; sobre el eje no marca y lo dice.
  assert.match(tocar, /elegirCuadraDelLado\(/)
  // (con el mapa, para la señal en el lugar marcado de 08-marcado-facil)
  // (y un doble toque sobre la misma cuadra no la marca dos veces: M4)
  assert.match(tocar, /toque\.tipo === 'cuadra'\) \{\n\s+if \(!esRepetido\(`l:\$\{toque\.cuadra\.id\}`\)\) marcarLado\(toque\.cuadra, mapaVivo\)/)
  // Sobre el eje la pregunta va a la barra de marcado (ronda «después», A y
  // D): antes era un cartel sobre el mapa que salía cortado o tapado.
  assert.match(tocar, /toque\.tipo === 'dudoso'[\s\S]*setDudaDelToque\(\{/)
  assert.doesNotMatch(tocar, /avisarEnElMapa\(/)
  // C8: «¿Cuál cuadra tocaste?», con «La de la manzana D» y «La de la manzana E».
  assert.match(pagina, /texto: opcionDeCuadraDudosa\(o\.etiqueta\)/)
  // El estilo (grosor según zoom, tramas) es uno solo, el de estiloTrazo:
  // ningún grosor clavado para las cuadras en la página.
  assert.match(pintar, /dibujarTrazo\(L, capa, /)
  assert.doesNotMatch(pintar, /weight:/)
  // ponerFondo prepara el panel de las cuadras (y además pone los nombres de
  // calle, que van encima): se mira el cuerpo entero, no qué línea va última.
  const fondo = pagina.match(/function ponerFondo\(m: L\.Map\) \{([^}]*)\n\}/)?.[1] ?? ''
  assert.match(fondo, /prepararTrazos\(m\)/)
  // T8: el conductor dibuja con las mismas piezas.
  const formulario = leer('src/components/SalidaCoverageForm.tsx')
  for (const modulo of ['trazoCuadra', 'bordeCuadra', 'toqueCuadra', 'estiloTrazo']) assert.match(formulario, new RegExp(`from '\\.\\./lib/${modulo}'`))
})

test('las piezas de lógica no dependen del navegador ni de Vite, así que se prueban en Node', () => {
  for (const archivo of ['teselasPrecarga', 'copiaDeMapa', 'almacenSinSenal', 'deshacerMarca', 'marcasPendientes', 'pantallaEncendida', 'trazoCuadra', 'toqueCuadra', 'estiloTrazo']) {
    const fuente = leer(`src/lib/${archivo}.ts`)
    assert.doesNotMatch(fuente, /import\.meta\.env/, archivo)
    assert.doesNotMatch(fuente, /from '\.\/(?:fondoMapa|supabase)/, archivo)
  }
})

test('la precarga toma las URLs de fondoMapa, respeta el ahorro de datos y usa la caché acordada', () => {
  const gancho = leer('src/lib/useMapaSinSenal.ts')
  assert.match(gancho, /FONDO_MAPA\.url/)
  assert.match(gancho, /saveData === true/)
  assert.match(gancho, /NOMBRE_CACHE_TESELAS/)
  assert.match(gancho, /devicePixelRatio > 1/)
  assert.match(leer('src/lib/teselasPrecarga.ts'), /NOMBRE_CACHE_TESELAS = 'teselas-mapa'/)
})
