// Marcar fácil (diciembre de 2026): reglas que se leen del código y de la CSS.
// Lo que no se puede probar en Node sin navegador (no se levantan servidores)
// se fija acá para que no vuelva: letra, tamaño de toque, nada de «…», el
// encuadre que no se mueve solo y la barra con palabra e icono.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'

const leer = (ruta) => readFile(new URL(`../${ruta}`, import.meta.url), 'utf8')
const [barraCss, marcadoCss, vhCss, pagina, salida, barra, volver, gancho] = await Promise.all([
  leer('src/styles/barra-marcado.css'),
  leer('src/styles/vista-hermano-marcado.css'),
  leer('src/styles/vista-hermano.css'),
  leer('src/pages/PredicacionPage.tsx'),
  leer('src/components/SalidaCoverageForm.tsx'),
  leer('src/components/BarraDeMarcado.tsx'),
  // «Volver al territorio» es uno solo por mapa: vive en el panel de «Dónde estoy».
  leer('src/components/DondeEstoyPanel.tsx'),
  leer('src/lib/useDondeEstoy.tsx'),
])

/** Las reglas de un selector (el bloque entre llaves), sin comentarios. */
function bloques(css, selector) {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const salida = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(limpio))) {
    if (m[1].split(',').some((s) => s.trim() === selector)) salida.push(m[2])
  }
  return salida
}
/** El tamaño mínimo de letra de un `font:` en px (con clamp, el mínimo). */
function letraMinima(declaracion) {
  const clamp = declaracion.match(/clamp\(\s*(\d+(?:\.\d+)?)px/)
  if (clamp) return Number(clamp[1])
  const px = declaracion.match(/(\d+(?:\.\d+)?)px(?:\s*\/|\s)/)
  return px ? Number(px[1]) : NaN
}

test('la medida de toque de la vista del hermano es 56 px', () => {
  assert.match(vhCss, /--tap:\s*56px/)
  assert.match(vhCss, /--t-label:\s*calc\(16px \* var\(--step\)\)/)
})

test('barra de marcado: letra de 16 px o más en todo lo que tiene letra', () => {
  const fuentes = [...barraCss.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/font:\s*([^;]+);/g)].map((m) => m[1])
  assert.ok(fuentes.length >= 5)
  for (const f of fuentes) assert.ok(letraMinima(f) >= 16, `Letra chica: ${f}`)
  assert.doesNotMatch(barraCss, /font-size:\s*(1[0-5]|[0-9])px/)
})

test('barra de marcado: todo lo que se toca mide 56 px (var(--tap)) y hay 12 px entre botones', () => {
  for (const sel of ['.vh .barraBoton', '.vh .barraTerminar', '.vh .barraEmpezar']) {
    assert.ok(bloques(barraCss, sel).some((b) => /min-height:\s*var\(--tap\)/.test(b)), `Sin 56 px: ${sel}`)
  }
  for (const sel of ['.vh .barraEstados', '.vh .barraFila', '.vh .barraModos']) {
    assert.ok(bloques(barraCss, sel).some((b) => /gap:\s*12px/.test(b)), `Sin 12 px entre botones: ${sel}`)
  }
  // El elegido no es solo color: en el componente cambia el icono por la tilde.
  assert.match(barraCss, /\.barraBoton\[aria-pressed='true'\]/)
  assert.match(barra, /nombre=\{estado === e\.valor \? 'tilde' : e\.icono\}/)
})

test('4: los avisos no se cortan con «…» en «Muy grande»: el texto se parte en renglones', () => {
  const texto = bloques(marcadoCss, '.vh .avisosCalle .avisoCalleTexto').join(';')
  assert.ok(texto, 'Falta la regla del texto del aviso')
  assert.doesNotMatch(texto, /line-clamp|text-overflow:\s*ellipsis|white-space:\s*nowrap|overflow:\s*hidden/)
  assert.match(texto, /white-space:\s*normal/)
  assert.doesNotMatch(marcadoCss.replace(/\/\*[\s\S]*?\*\//g, ''), /-webkit-line-clamp/)
})

test('5: el encabezado se acomoda en dos renglones en vez de empujar «Letra» fuera de la pantalla', () => {
  assert.ok(bloques(marcadoCss, '.vh .barra').some((b) => /flex-wrap:\s*wrap/.test(b)))
  const controles = bloques(marcadoCss, '.vh .barra-controles').join(';')
  assert.match(controles, /flex-wrap:\s*wrap/)
  assert.match(controles, /max-width:\s*100%/)
  assert.doesNotMatch(controles, /flex:\s*0 0 auto/)
})

test('3: el bloque de la cola arriba de la página solo aparece con un error o marcas rechazadas', () => {
  assert.match(pagina, /<div className="hoja" hidden=\{!cola\.error && !rechazadas\.length\}>/)
  // Lo que antes entraba y salía con cada marca y empujaba la página.
  assert.doesNotMatch(pagina, /marcas guardadas`\} en este dispositivo/)
  assert.doesNotMatch(pagina, /guardando…/)
})

test('2: el mapa de la pestaña se encuadra con hayQueEncuadrar, y no cuando llegan datos', () => {
  // Sin pedido y con el territorio ya encuadrado, solo se mide (y se vuelve a
  // encuadrar únicamente si la persona no movió el mapa: cuidarEncuadre).
  assert.match(pagina, /if \(!hayQueEncuadrar\(encuadrado\.current, id, \{ ancho: caja\.clientWidth, alto: caja\.clientHeight \}, pedidoPorLaPersona\)\) \{[\s\S]{0,160}cuidado\.medir\(\)\s+return\s+\}/)
  assert.match(pagina, /if \(cuidado\.encuadrar\(\)\) encuadrado\.current = \{ territorioEncuadrado: id \}/)
  // `fitBounds(encuadre` solo al crear el mapa (Leaflet necesita una vista):
  // el resto de los encuadres pasa por cuidarEncuadre.
  assert.equal((pagina.match(/fitBounds\(encuadre/g) ?? []).length, 1)
  // El mapa grande: quien encuadra depende del mapa creado, no de `formas`
  // (que cambia con cada marca). Se fue el «solo en el primer segundo».
  assert.match(pagina, /cuidado\.current = cuidarEncuadre\(m, \(\) => limitesRef\.current\)\s+cuidado\.current\.encuadrar\(\)/)
  assert.doesNotMatch(pagina, /Date\.now\(\) - desde < 1200/)
  // cuidarEncuadre: mide con cada cambio de tamaño de la caja y reencuadra
  // solo si sigue «en casa»; cualquier movimiento que no sea suyo la saca.
  const cuidar = readFileSync(new URL('../src/lib/cuidarEncuadre.ts', import.meta.url), 'utf8')
  assert.match(cuidar, /const seMovio = \(\) => \{ if \(!encuadrando\) enCasa = false \}/)
  assert.match(cuidar, /mapa\.on\('movestart zoomstart', seMovio\)/)
  assert.match(cuidar, /mapa\.invalidateSize\(\{ animate: false, pan: false \}\)\s+if \(hayQueReencuadrar\(\{ enCasa \}, tamanio\(\)\)\) encuadrar\(\)/)
  assert.match(cuidar, /new ResizeObserver\(/)
  // No escucha datos: nada de `formas`, `manzanas` ni marcas.
  assert.doesNotMatch(cuidar.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), /formas|manzanas|marca/)
})

test('6: la manzana mixta tiene su propio dibujo y su entrada en la leyenda', () => {
  assert.match(pagina, /if \(r\.mixta\) \{/)
  assert.match(marcadoCss, /\.punto\.mixta/)
})

test('7: «Volver al territorio» está en el mapa de la pestaña, en el grande y en el del conductor (uno solo en cada uno)', () => {
  // Va con «Dónde estoy» (useDondeEstoy), que está en los tres mapas. Antes de
  // juntar las ramas había dos botones distintos arriba a la derecha.
  assert.equal((pagina.match(/useDondeEstoy\(\{/g) ?? []).length, 2)
  assert.match(salida, /useDondeEstoy\(\{/)
  assert.doesNotMatch(pagina + salida, /VolverAlTerritorio/)
  // En la pestaña encuadra como lo pide la persona.
  assert.match(pagina, /alVolver: \(\) => encuadrarPestania\(true\)/)
  // Aparece si la vista se fue del territorio o si el GPS dice que estás fuera.
  assert.match(gancho, /seFueDelTerritorio\(/)
  assert.match(gancho, /volver=\{vista\.volver \|\| lejos\}/)
  assert.equal((volver.match(/Volver al territorio/g) ?? []).length, 1)
})

test('8: el formulario del conductor no se recarga cuando la cola confirma algo', () => {
  assert.match(salida, /\}, \[editing, allowed, outing\.terrId, revision\]\)/)
  // `remoteRevision` solo pone al día lo ya informado, en un efecto aparte.
  const usos = salida.split('\n').filter((l) => l.includes('remoteRevision') && !/^\s*(\*|\/\/)/.test(l))
  assert.ok(usos.length > 0)
  assert.ok(usos.every((l) => /remoteVista|\[queue\.remoteRevision, editing, allowed, outing\.terrId\]/.test(l)), usos.join('\n'))
})

test('la misma barra para el publicador (pestaña y mapa grande) y para el conductor, sin menús plegados', () => {
  assert.equal((pagina.match(/<BarraDeMarcado/g) ?? []).length, 2)
  assert.match(salida, /<BarraDeMarcado/)
  assert.match(pagina, /<BarraDeMarcado\s+fija/)
  assert.doesNotMatch(pagina, /marcandoAhora/)
  // Una sola cuenta de avance en toda la vista: la barra y el mapa grande
  // muestran la misma frase que las tarjetas (`cuentaDeAvance`).
  assert.equal((pagina.match(/contador=\{avance\.frase\}/g) ?? []).length, 2)
  assert.match(pagina, /const avance = useMemo\(\(\) => cuentaDeAvance\(manzanas\.map\(resumenDe\)\)/)
  assert.doesNotMatch(pagina, /contadorDeManzanas\(|de los metros|avance\.completas|coverageSummary/)
})

test('cada botón de la barra y de «Volver» lleva icono y palabra', () => {
  for (const [nombre, fuente] of [['BarraDeMarcado', barra], ['Volver al territorio', volver]]) {
    const botones = fuente.split('<button').slice(1).map((b) => b.slice(0, b.indexOf('</button>')))
      .filter((b) => nombre !== 'Volver al territorio' || /dondeEstoyVolver/.test(b))
    assert.ok(botones.length > 0, nombre)
    for (const b of botones) {
      assert.match(b, /<Icono /, `${nombre}: botón sin icono`)
      // Después del icono va la palabra (texto o una expresión con texto).
      assert.match(b.slice(b.lastIndexOf('/>') + 2), /[A-Za-zÁÉÍÓÚáéíóúñ]|\{[^}]+\}/, `${nombre}: botón sin palabra`)
    }
  }
})

test('al marcar: señal en el lugar, vibración y aviso, también en el mapa del conductor', () => {
  for (const fuente of [pagina, salida]) {
    assert.match(fuente, /mostrarSenalDeMarca\(/)
    assert.match(fuente, /vibrarAlMarcar\(/)
  }
  assert.match(pagina, /await enqueueAll\(conOrigenAdmin\(entradasDeMarca\(/)
})

// Ronda «después» (C, D, A): con la barra y el aviso de «Marcaste…» quedaban
// 115–238 px de mapa a 375×812 (meta: 300). El aviso va en el renglón del
// contador (lo reemplaza mientras se ve), sin caja encima del mapa, y la barra
// es más baja sin bajar de 56 px de toque ni de 16 px de letra.
test('el aviso de la marca va adentro de la barra, en el renglón del contador', () => {
  const avisos = barra.indexOf('className="avisosCalle enBarra"')
  const fila = barra.indexOf('className="barraFila"')
  const contador = barra.indexOf('className="barraContador"')
  assert.ok(fila > 0 && avisos > fila && contador > avisos, 'avisos después de los botones, en lugar del contador')
  // Tapan a la guía y al contador, que siguen ocupando su lugar (M9: la barra no cambia de alto).
  assert.match(barraCss, /\.barraRenglon:has\(\.avisosCalle\.enBarra > \.avisoCalle:not\(\[hidden\]\)\) \.barraGuia \{ visibility: hidden; \}/)
  const aviso = bloques(barraCss, '.vh .barraMarcado .avisosCalle.enBarra > .avisoCalle').join(';')
  assert.match(aviso, /box-shadow: none/)
  assert.match(aviso, /background: transparent/)
  assert.ok(letraMinima(aviso.match(/font:[^;]+/)[0]) >= 16)
  // Su «Deshacer» no aparece: el de la barra está siempre en el mismo lugar (B: doble toque).
  assert.match(barraCss, /\.vh \.barraMarcado \.avisoDeshacer \.avisoCalleBoton \{ display: none; \}/)
})

test('el mapa grande, marcando, no pone avisos encima del mapa: van a la barra', () => {
  assert.match(pagina, /\{propio && avisos && !marcandoAca && <div className="avisosCalle enMapa">/)
  assert.match(pagina, /pregunta=\{pregunta\}\n\s+avisos=\{avisos\}/)
})

test('barra más baja: 8 px de separación, estados con icono al lado en letra grande, nada bajo 56 px', () => {
  const base = bloques(barraCss, '.vh .barraMarcado').join(';')
  assert.match(base, /gap: 8px/)
  assert.match(base, /padding: 8px 12px/)
  assert.match(barraCss, /\.vh\[data-texto="muy-grande"\] \.barraEstados \.barraBoton \{ flex-direction: row; gap: 8px; \}/)
  const boton = bloques(barraCss, '.vh .barraBoton').join(';')
  assert.match(boton, /min-height: var\(--tap\)/)
  assert.match(vhCss, /--tap: 56px/)
})

// ------------------------------------------------- limpieza visual (D6)
test('D6: en la barra el único botón negro es «Listo»; lo elegido va teñido, con borde de tinta y tilde', () => {
  const sinComentarios = barraCss.replace(/\/\*[\s\S]*?\*\//g, '')
  const negros = [...sinComentarios.matchAll(/([^{}]+)\{([^}]*background:\s*var\(--ink\)[^}]*)\}/g)].map((m) => m[1].trim())
  assert.deepEqual(negros, ['.vh .barraTerminar'], `botones negros: ${negros.join(' | ')}`)
  const elegido = bloques(barraCss, ".vh .barraBoton[aria-pressed='true']").join(';')
  assert.match(elegido, /border: 2px solid var\(--ink\)/)
  assert.match(elegido, /background: var\(--tinte/)
  assert.match(elegido, /font-weight: 800/)
  // Sin elegir: borde fino (que se vea al sol: 3:1 contra el blanco) y fondo blanco.
  const boton = bloques(barraCss, '.vh .barraBoton').join(';')
  assert.match(boton, /border: 1px solid var\(--borde-fino\)/)
  assert.match(boton, /background: #fff/)
  const fino = barraCss.match(/--borde-fino: (#[0-9a-f]{6})/)[1]
  const canal = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  const lum = (hex) => [1, 3, 5].map((i) => canal(parseInt(hex.slice(i, i + 2), 16))).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0)
  assert.ok(1.05 / (lum(fino) + 0.05) >= 3, 'el borde fino se distingue del blanco')
  // `aria-pressed` y la tilde siguen diciendo cuál está elegido (no solo color).
  assert.match(barra, /aria-pressed=\{estado === e\.valor\}/)
  assert.match(barra, /aria-pressed=\{modo === m\.valor\}/)
  // «Empezar a marcar» ya no parece un hueco punteado.
  assert.doesNotMatch(sinComentarios, /dashed/)
})

test('D6: los estados miden según su palabra (una fila de 60 px) y hay 12 px entre filas de botones', () => {
  assert.match(barraCss, /\.vh \.barraEstados \{ display: flex; gap: 12px; \}/)
  assert.match(barraCss, /\.vh \.barraEstados \.barraBoton \{ flex: 1 1 auto; min-width: var\(--tap\); \}/)
  // Una palabra sola no se parte: «Recorrida» no se achica. «Volver a pasar»
  // (antes «Revisitar») son tres palabras: puede ir en dos renglones.
  assert.match(barraCss, /\.vh \.barraEstados \.estado-recorrido \{ flex-shrink: 0; \}/)
  assert.doesNotMatch(barraCss, /\.estado-revisitar \{ flex-shrink: 0; \}/)
  assert.match(barraCss, /\.vh \.barraEstados,\n\.vh \.barraFila \{ margin-top: 4px; \}/)
  // Con letra grande (y por debajo de 300 px), de a dos y con el icono al lado.
  assert.match(barraCss, /@media \(max-width: 299px\) \{\n\s+\.vh \.barraEstados \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/)
  assert.match(barraCss, /\.vh\[data-texto="muy-grande"\] \.barraEstados \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/)
})

// ------------------------------------ limpieza visual: pantalla chica y grande
test('marcando en la pestaña, el mapa ocupa lo que queda libre arriba de la barra fija (no queda tapada la franja)', async () => {
  const { altoDelMapaMarcando, ALTO_MAPA_PESTANIA_PX, ALTO_MINIMO_MARCANDO_PX } = await import('../src/lib/encuadreMapa.ts')
  // 375×740: encabezado de 85 px (+12 de aire) y la barra fija empieza en 411.
  assert.equal(altoDelMapaMarcando({ techo: 97, piso: 411 }), 306)
  // Con lugar de sobra no crece más que el mapa de siempre; sin lugar, no baja del mínimo.
  assert.equal(altoDelMapaMarcando({ techo: 97, piso: 900 }), ALTO_MAPA_PESTANIA_PX)
  assert.equal(altoDelMapaMarcando({ techo: 97, piso: 200 }), ALTO_MINIMO_MARCANDO_PX)
  assert.match(vhCss, new RegExp(`\\.vh #mapa \\{ height: ${ALTO_MAPA_PESTANIA_PX}px;`))
  // Se mide al empezar y al girar el teléfono; con una pregunta abierta no (el mapa se alejaría solo).
  assert.equal(pagina.includes("if (!barra || barra.querySelector('.barraPregunta')) return"), true)
  assert.equal(pagina.includes("caja.style.height = `${altoDelMapaMarcando({ techo: encabezado + 12, piso: barra.getBoundingClientRect().top })}px`"), true)
  assert.equal(pagina.includes("caja.style.height = ''"), true)
})

test('mapa grande en pantalla ancha: la barra no se estira; en tableta va en la columna de 560 px y acostada, al costado', () => {
  assert.equal(pagina.includes('className="sobre sobreMapa"'), true)
  assert.match(vhCss, /@media \(min-width: 720px\) \{\n\s+\.vh \.sobreMapa > \.barraMarcado,\n\s+\.vh \.sobreMapa > \.sobrePie \{ padding-inline: max\(var\(--pad\), calc\(\(100% - 560px\) \/ 2\)\); \}/)
  assert.match(vhCss, /@media \(min-width: 900px\) and \(min-aspect-ratio: 1\/1\) \{\n\s+\.vh \.sobreMapa:has\(> \.barraMarcado\) \{\n\s+display: grid; grid-template-columns: minmax\(0, 1fr\) 380px;/)
  // El historial y las hojas no cambian: la regla es solo del mapa grande.
  assert.doesNotMatch(vhCss.replace(/\/\*[\s\S]*?\*\//g, ''), /\.vh \.sobre:has\(> \.barraMarcado\)/)
})
