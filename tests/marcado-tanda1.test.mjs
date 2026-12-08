// Auditoría del marcado (diciembre de 2026), tanda 1: textos y estados, sin
// tocar la base. Ver docs/auditoria-marcado-2026-12/AUDITORIA-MARCADO.md
// (sección 4, sección 5 «Tanda 1» y sección 7, decisiones del dueño).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { ARRANQUE_DEL_MARCADO, ESTADOS_DE_LA_BARRA, estadoDespuesDeMarcar, textoDeBorrador } from '../src/lib/marcadoFacil.ts'
import { nombreDelAlcance, textoDeMarca, textoSinCambio } from '../src/lib/deshacerMarca.ts'
import { LEYENDA_DE_ESTADOS, textoDeCuadras } from '../src/lib/estadoManzana.ts'
import { describirCuadra } from '../src/lib/marcasRechazadas.ts'

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')

// ------------------------------------------- una sola palabra (C3, decisión 4)

test('C3 y decisión 4: «No se pudo» y «Volver a pasar» en todo lo que ve el hermano', () => {
  const mz = { tipo: 'manzana', etiqueta: 'c' }
  assert.equal(ESTADOS_DE_LA_BARRA.find((e) => e.valor === 'revisitar').texto, 'Volver a pasar')
  assert.equal(ESTADOS_DE_LA_BARRA.find((e) => e.valor === 'no_accesible').activo, 'No se pudo')
  assert.equal(LEYENDA_DE_ESTADOS.find((e) => e.clave === 'revisitar').texto, 'Volver a pasar')
  assert.equal(textoSinCambio('no_accesible', mz), 'La manzana C ya estaba en «No se pudo»: no cambió nada')
  assert.equal(textoSinCambio('revisitar', mz), 'La manzana C ya estaba en «Volver a pasar»: no cambió nada')
  assert.match(textoDeBorrador('no_accesible', mz, false), /«No se pudo»/)
  assert.equal(
    textoDeCuadras({ total: 4, recorridas: 1, noAccesibles: 1, revisitar: 1, sinDato: 1 }),
    '1 recorrida · 1 que no se pudo · 1 para volver a pasar · 1 sin marcar',
  )
  assert.match(textoDeCuadras({ total: 2, recorridas: 0, noAccesibles: 2, revisitar: 0, sinDato: 0 }), /2 que no se pudieron/)
  const mzs = [{ id: 'm', label: 'c' }]
  assert.match(describirCuadra({ lado_id: 'l', manzana_id: 'm', estado: 'no_accesible' }, mzs, []), /\(no se pudo\)/)
  assert.match(describirCuadra({ lado_id: 'l', manzana_id: 'm', estado: 'revisitar' }, mzs, []), /\(volver a pasar\)/)
  for (const estado of ['recorrido', 'revisitar', 'no_accesible', 'sin_dato']) {
    assert.doesNotMatch(textoDeMarca(estado, mz), /accesible|revisitar/i)
  }
})

test('C3 y decisión 4: ningún texto de la vista del hermano dice «Revisitar» ni «no accesible»', () => {
  const archivos = [
    'src/lib/marcadoFacil.ts',
    'src/lib/deshacerMarca.ts',
    'src/lib/estadoManzana.ts',
    'src/lib/marcasRechazadas.ts',
    'src/lib/marcasPendientes.ts',
    'src/components/BarraDeMarcado.tsx',
    'src/components/AvisoDeshacer.tsx',
    'src/components/SalidaCoverageForm.tsx',
    'src/components/CoverageCorrectionForm.tsx',
    'src/pages/PredicacionPage.tsx',
  ]
  for (const ruta of archivos) {
    // Sin comentarios: lo que se lee son los textos entre comillas y el JSX.
    const codigo = leer(ruta).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    const textos = (codigo.match(/'[^'\n]*'|`[^`]*`|>[^<>{}\n]+</g) ?? [])
      // Lo de adentro de ${…} es código, no texto.
      .map((t) => t.replace(/\$\{[^}]*\}/g, ''))
      // Un nombre suelto en minúscula ('revisitar', 'noAccesibles') es un valor o una clave.
      .filter((t) => !/^'[a-z][A-Za-z_]*'$/.test(t))
    const malos = textos.filter((t) => /revisit|accesible/i.test(t))
    assert.deepEqual(malos, [], `${ruta} todavía dice: ${malos.join(' | ')}`)
  }
})

// ------------------------------- arranque y excepciones de un toque (M1, decisión 5)

const pagina = leer('src/pages/PredicacionPage.tsx')

test('M1a: entrar a marcar arranca siempre en «Recorrida» y «Manzana»', () => {
  assert.deepEqual(ARRANQUE_DEL_MARCADO, { estado: 'recorrido', modo: 'manzana' })
  const empezar = pagina.match(/const empezarAMarcar = \(\) => \{([\s\S]*?)\n {2}\}/)
  assert.ok(empezar, 'falta empezarAMarcar')
  assert.match(empezar[1], /setEstadoElegido\(ARRANQUE_DEL_MARCADO\.estado\)/)
  assert.match(empezar[1], /setModoMarcar\(ARRANQUE_DEL_MARCADO\.modo\)/)
  assert.match(empezar[1], /setMarcando\(true\)/)
  // Las dos puertas («Marcar lo que recorrí» y «Empezar a marcar» del mapa grande) pasan por ahí.
  assert.match(pagina, /const abrirParaMarcar = \(\) => \{\n\s+setHoja\(\{ propio: true \}\)\n\s+empezarAMarcar\(\)/)
  assert.match(pagina, /onEmpezar=\{empezarAMarcar\}/)
  assert.equal((pagina.match(/setMarcando\(true\)/g) ?? []).length, 1, 'otra puerta entra a marcar sin reiniciar la barra')
})

test('M1b y decisión 5: «No se pudo» y «Volver a pasar» valen para un toque y el aviso lo dice', () => {
  for (const e of ['revisitar', 'no_accesible', 'sin_dato', 'recorrido']) assert.equal(estadoDespuesDeMarcar(e), 'recorrido')
  const c = { tipo: 'manzana', etiqueta: 'c' }
  assert.equal(textoDeMarca('no_accesible', c), 'Manzana C: no se pudo. Seguís marcando Recorrida.')
  assert.equal(textoDeMarca('revisitar', c), 'Manzana C: volver a pasar. Seguís marcando Recorrida.')
  assert.equal(textoDeMarca('recorrido', c), 'Marcaste la manzana C')
  const cuadra = { tipo: 'cuadra', numero: 2, etiqueta: 'c', rumbo: 'de arriba' }
  assert.equal(nombreDelAlcance(cuadra), 'Cuadra de arriba de la manzana C')
  assert.equal(textoDeMarca('no_accesible', cuadra), 'Cuadra de arriba de la manzana C: no se pudo. Seguís marcando Recorrida.')
  assert.equal(nombreDelAlcance({ tipo: 'manzana', etiqueta: ' ' }), 'Una manzana sin rótulo')
  // La página y el formulario del conductor usan la misma regla.
  assert.match(pagina, /const siguiente = estadoDespuesDeMarcar\(estado\)\n\s+if \(siguiente !== estado\) setEstadoElegido\(siguiente\)/)
  assert.match(leer('src/components/SalidaCoverageForm.tsx'), /estadoDespuesDeMarcar\(state\)/)
})

// ------------------------------------------------ marcar encima (M2)

test('M2: cuando una marca pisa otras se dice, con «Deshacer», y el aviso queda hasta el toque siguiente', async () => {
  const { textoDePisada } = await import('../src/lib/deshacerMarca.ts')
  const c = (estadoPrevio) => ({ ladoId: estadoPrevio + Math.random(), manzanaId: 'm', geometryVersion: 1, estadoPrevio })
  const mz = { tipo: 'manzana', etiqueta: 'c' }
  // La manzana vacía: lo de siempre.
  assert.equal(textoDePisada('recorrido', [c('sin_dato'), c('sin_dato')]), null)
  assert.equal(textoDeMarca('recorrido', mz, [c('sin_dato')]), 'Marcaste la manzana C')
  // Dos «No se pudo» pisados por «Recorrida»: las palabras de la auditoría.
  const pisa = [c('no_accesible'), c('no_accesible'), c('sin_dato')]
  assert.equal(
    textoDeMarca('recorrido', mz, pisa),
    'Marcaste la manzana C. Dos cuadras estaban en «No se pudo» y ahora figuran recorridas. Si fue sin querer, tocá Deshacer.',
  )
  assert.equal(
    textoDePisada('no_accesible', [c('recorrido')]),
    'Una cuadra estaba recorrida y ahora figura en «No se pudo». Si fue sin querer, tocá Deshacer.',
  )
  assert.equal(
    textoDePisada('recorrido', [c('no_accesible'), c('no_accesible'), c('revisitar')]),
    'Dos cuadras estaban en «No se pudo» y una en «Volver a pasar»; ahora figuran recorridas. Si fue sin querer, tocá Deshacer.',
  )
  // Una excepción que pisa: la pisada y después que la barra volvió.
  assert.equal(
    textoDeMarca('revisitar', mz, [c('recorrido')]),
    'Manzana C: volver a pasar. Una cuadra estaba recorrida y ahora figura en «Volver a pasar». Si fue sin querer, tocá Deshacer. Seguís marcando Recorrida.',
  )
  // «Quitar» saca lo que había: eso es lo que se pidió, no una pisada.
  assert.equal(textoDePisada('sin_dato', [c('recorrido')]), null)
  // La página guarda la marca como fija y el reloj de 12 s no corre mientras se marca.
  assert.match(pagina, /texto: textoDeMarca\(estado, alcance, cambios\)/)
  assert.match(pagina, /fija: Boolean\(textoDePisada\(estado, cambios\)\)/)
  assert.match(pagina, /if \(reciente\.fija && reciente\.fase !== 'deshecha' && editando\) return/)
})

// --------------------------------- toques que no aciertan y doble toque (M3, M4)

test('M3: un toque que no cae en ninguna cuadra se contesta, y si se ven chicas pide acercar', async () => {
  const t = await import('../src/lib/toqueCuadra.ts')
  assert.equal(t.TEXTO_TOQUE_SIN_CUADRA, 'No tocaste ninguna cuadra. Tocá sobre la línea de la manzana.')
  assert.match(t.TEXTO_CUADRAS_CHICAS, /Para tocar una cuadra, acercá el mapa con \+\./)
  assert.equal(t.largoDeLinea([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 10 }]), 11)
  assert.equal(t.largoTipicoDeCuadra([]), null)
  const linea = (largo) => [{ x: 0, y: 0 }, { x: largo, y: 0 }]
  assert.equal(t.largoTipicoDeCuadra([linea(10), linea(30), linea(200)]), 30)
  assert.equal(t.largoTipicoDeCuadra([linea(10), linea(30), linea(50), linea(200)]), 40)
  // Territorio entero en pantalla: la cuadra mediana mide menos que la yema del dedo.
  assert.equal(t.textoToqueSinCuadra(30), t.TEXTO_CUADRAS_CHICAS)
  assert.equal(t.textoToqueSinCuadra(120), t.TEXTO_TOQUE_SIN_CUADRA)
  assert.equal(t.textoToqueSinCuadra(null), t.TEXTO_TOQUE_SIN_CUADRA)
  // En la página: «nada» ya no es silencio, en Cuadra ni en Manzana.
  assert.match(pagina, /if \(toque\.tipo === 'nada'\) \{\n\s+avisarToque\(textoToqueSinCuadra\(largoTipicoDeCuadra\(/)
  assert.match(pagina, /if \(!mz\) avisarToque\(TEXTO_TOQUE_SIN_MANZANA\)/)
})

test('M4: el segundo toque sobre lo mismo dentro del primer segundo no marca de nuevo', async () => {
  const { TOQUE_REPETIDO_MS, esToqueRepetido } = await import('../src/lib/marcadoFacil.ts')
  assert.equal(TOQUE_REPETIDO_MS, 1000)
  assert.equal(esToqueRepetido({ clave: 'm:c', en: 0 }, 'm:c', 900, TOQUE_REPETIDO_MS), true)
  assert.equal(esToqueRepetido({ clave: 'm:c', en: 0 }, 'm:c', 1000, TOQUE_REPETIDO_MS), false)
  assert.equal(esToqueRepetido({ clave: 'm:c', en: 0 }, 'm:d', 100, TOQUE_REPETIDO_MS), false)
  assert.match(pagina, /esToqueRepetido\(ultimoToque\.current, clave, ahora, TOQUE_REPETIDO_MS\)/)
  assert.match(pagina, /else if \(!esRepetido\(`m:\$\{mz\.id\}`\)\) marcarManzana\(mz, mapaVivo\)/)
  assert.match(pagina, /if \(!esRepetido\(`l:\$\{toque\.cuadra\.id\}`\)\) marcarLado\(toque\.cuadra, mapaVivo\)/)
  // Elegir otro estado o modo en la barra es a propósito: el toque que sigue cuenta.
  assert.match(pagina, /const elegirEstado = useCallback\(\(estado: CoverageInput\['estado'\]\) => \{\n\s+ultimoToque\.current = null/)
  assert.match(pagina, /alElegirEstado=\{elegirEstado\}/)
  assert.match(pagina, /setEstadoElegido=\{elegirEstado\}/)
})

// ------------------------------- contar en manzanas y cuadras; tarjeta viva (B1, B5)

test('B5: lo que falta enviar se cuenta en lo que se tocó, y «marcas» no aparece más', async () => {
  const { contarCuadras, decirConteo, textoDeEnvio } = await import('../src/lib/marcasPendientes.ts')
  const cuadrasDe = (id) => ({ c: 4, d: 4 })[id] ?? 0
  const ev = (manzana_id, lado_id) => ({ manzana_id, lado_id })
  // Tocó la manzana C entera: «1 manzana», no «4 marcas».
  assert.deepEqual(contarCuadras(['1', '2', '3', '4'].map((l) => ev('c', l)), cuadrasDe), { manzanas: 1, cuadras: 0 })
  // Manzana C entera y dos cuadras de la D; la misma cuadra dos veces (marcar y deshacer) cuenta una.
  const mezcla = [...['1', '2', '3', '4'].map((l) => ev('c', l)), ev('d', '5'), ev('d', '6'), ev('d', '6')]
  assert.equal(decirConteo(contarCuadras(mezcla, cuadrasDe)), '1 manzana y 2 cuadras')
  // De otro territorio no se sabe cuántas cuadras tiene: se cuentan cuadras.
  assert.deepEqual(contarCuadras([ev('x', '9')], cuadrasDe), { manzanas: 0, cuadras: 1 })
  for (const enLinea of [true, false]) {
    for (const conError of [true, false]) {
      const f = textoDeEnvio('pendientes', { porEnviar: { manzanas: 1, cuadras: 0 }, conError, enLinea })
      assert.doesNotMatch(f.texto, /marca/)
      assert.match(f.texto, /1 manzana/)
    }
  }
  assert.match(leer('src/components/MarcasPendientes.tsx'), /textoDeEnvio\(modo, \{ porEnviar, conError, enLinea \}\)/)
  assert.match(pagina, /const porEnviar = contarCuadras\(enCaminoLista, cuadrasDe\)/)
})

test('B1: la frase de la tarjeta se calcula con la cola de ahora, no la del toque en «Listo»', () => {
  assert.doesNotMatch(pagina, /textoDeGuardado|setGuardado\(/)
  assert.match(pagina, /const fraseTarjeta = terminoDeMarcar \? fraseDeLaTarjeta\(porEnviar, conteoRechazadas\) : null/)
  assert.match(pagina, /<p className="guardado" role="status" hidden=\{!fraseTarjeta\}>/)
})

// ------------------------------------------------ la pregunta en modo Cuadra (C8)

test('C8: el toque dudoso pregunta «¿Cuál cuadra tocaste?» con «La de la manzana D» y «La de la manzana E»', async () => {
  const t = await import('../src/lib/toqueCuadra.ts')
  assert.equal(t.preguntaToqueDudoso(['d', 'e']), '¿Cuál cuadra tocaste?')
  assert.equal(t.opcionDeCuadraDudosa('d'), 'La de la manzana D')
  assert.match(leer('src/components/BarraDeMarcado.tsx'), /aria-label="Elegí la cuadra"/)
  assert.match(leer('src/components/SalidaCoverageForm.tsx'), /texto: opcionDeCuadraDudosa\(o\.etiqueta\)/)
})

// ------------------------------- renglón de alto fijo y la guía (M9, C6)

const barra = leer('src/components/BarraDeMarcado.tsx')
const barraCss = leer('src/styles/barra-marcado.css')

test('M9: el renglón de avisos tiene alto fijo y la pregunta va encima de los botones sin agrandar la barra', () => {
  // Avisos y guía comparten la misma celda: uno tapa al otro, ninguno empuja.
  assert.match(barraCss, /\.vh \.barraRenglon \{[^}]*min-height: calc\(2\.5em \+ 12px\);/)
  assert.match(barraCss, /\.vh \.barraRenglon > \* \{ grid-area: 1 \/ 1;/)
  assert.match(barraCss, /\.barraRenglon:has\([^)]*\)\) \.barraGuia \{ visibility: hidden; \}/)
  const renglon = barra.indexOf('className="barraRenglon"')
  assert.ok(renglon > barra.indexOf('className="barraFila"'))
  assert.ok(barra.indexOf('className="avisosCalle enBarra"') > renglon && barra.indexOf('className="barraGuia"') > renglon)
  // La pregunta flota sobre «Marcando» y los estados (que no se pueden tocar mientras tanto).
  assert.match(barraCss, /\.vh \.barraTapable \{ position: relative;/)
  assert.match(barraCss, /\.vh \.barraPregunta \{\n\s+position: absolute;[^}]*min-height: 100%;/)
  const tapable = barra.indexOf('className="barraTapable"')
  assert.ok(tapable > 0 && barra.indexOf('className="barraPregunta"') > tapable && barra.indexOf('className="barraFila"') > barra.indexOf('className="barraEstados"'))
  assert.match(barra, /<div className="barraArriba" inert=\{tapado\}>/)
  assert.match(barra, /aria-label="Qué marcás" inert=\{tapado\}>/)
})

test('C6: sin avisos, la barra dice qué tocar según el modo', async () => {
  const { guiaParaMarcar } = await import('../src/lib/marcadoFacil.ts')
  assert.equal(guiaParaMarcar('manzana'), 'Tocá la manzana que recorriste.')
  assert.equal(guiaParaMarcar('lado'), 'Tocá la línea de la cuadra que recorriste.')
  assert.match(barra, /<p className="barraInstruccion">\s*<Icono nombre="marcar"[^>]*\/>\s*<span>\{guia\}<\/span>/)
  // Las dos barras del hermano (pestaña y mapa grande) la muestran.
  assert.equal((pagina.match(/guia=\{guiaParaMarcar\(modoMarcar\)\}/g) ?? []).length, 2)
  // Las frases viejas del pie, que nunca se veían marcando, ya no están.
  assert.doesNotMatch(pagina, /Tocá una manzana para marcarla entera/)
})

// ------------------------- errores y rechazos en la barra; «✓» después de guardar (M6, M7)

test('M7: la señal «✓ C» va después de guardar y el error se dice en la barra', async () => {
  const { TEXTO_MARCA_NO_GUARDADA, TEXTO_NO_SE_DESHIZO } = await import('../src/lib/deshacerMarca.ts')
  assert.equal(TEXTO_MARCA_NO_GUARDADA, 'No se pudo guardar esta marca. Probá de nuevo.')
  assert.match(TEXTO_NO_SE_DESHIZO, /Probá de nuevo/)
  const informar = pagina.slice(pagina.indexOf('const informar = useCallback('), pagina.indexOf('const deshacerUltima = useCallback('))
  const guardar = informar.indexOf('await enqueueAll(conOrigenAdmin(entradasDeMarca(')
  const senales = [...informar.matchAll(/mostrarSenalDeMarca\(/g)].map((m) => m.index)
  // Una señal para «ya estaba así» (no hay nada que guardar) y la otra, después de guardar.
  assert.equal(senales.length, 2)
  assert.ok(senales[1] > guardar, 'la señal de la marca nueva va después de guardar')
  assert.ok(senales[0] < informar.indexOf('textoSinCambio(estado, alcance)'))
  // El error ya no va a la página (detrás del mapa): va al aviso de la barra, y queda.
  assert.doesNotMatch(informar, /setAviso\(failure/)
  assert.match(informar, /fase: 'error', fija: true/)
  assert.match(informar, /avisarFalla\(TEXTO_MARCA_NO_GUARDADA\)/)
  assert.match(leer('src/components/AvisoDeshacer.tsx'), /marca\?\.fase === 'error' && \(\s*<>\s*<Icono nombre="error"/)
})

test('M6: lo rechazado se dice en la barra y en la tarjeta, con «Ver cuáles»; «dibujo» está en el filtro', async () => {
  const { fraseDeLaTarjeta, textoDeRechazadas } = await import('../src/lib/marcasPendientes.ts')
  const { motivoHumano } = await import('../src/lib/marcasRechazadas.ts')
  assert.equal(motivoHumano('El dibujo cambió. Volvé a cargar el mapa.'), 'El dibujo del territorio cambió después de marcar.')
  assert.equal(textoDeRechazadas({ manzanas: 0, cuadras: 2 }), '2 cuadras no se guardaron')
  assert.equal(textoDeRechazadas({ manzanas: 1, cuadras: 0 }), '1 manzana no se guardó')
  // En la tarjeta, en vez de «Guardado»: las palabras de la auditoría, y abre la lista.
  const conRechazo = fraseDeLaTarjeta({ manzanas: 0, cuadras: 0 }, { manzanas: 0, cuadras: 2 })
  assert.deepEqual(conRechazo, { texto: '2 cuadras no se guardaron. Tocá para ver cuáles.', icono: 'error', verCuales: true })
  assert.match(pagina, /const fraseTarjeta = terminoDeMarcar \? fraseDeLaTarjeta\(porEnviar, conteoRechazadas\) : null/)
  assert.match(pagina, /<button type="button" className="guardadoVerCuales" onClick=\{\(\) => setVerRechazadas\(true\)\}>/)
  // En la barra, con los otros avisos.
  assert.match(pagina, /<AvisoRechazadas rechazadas=\{enMapa \? conteoRechazadas : CONTEO_VACIO\} onVer=\{\(\) => setVerRechazadas\(true\)\} \/>/)
  const aviso = leer('src/components/AvisoRechazadas.tsx')
  assert.match(aviso, /role="status" hidden=\{!hay\}/)
  assert.match(aviso, /<Icono nombre="buscar"[^>]*\/>\s*Ver cuáles/)
  // La lista se abre en un <dialog> (se ve encima del mapa grande) y es la misma de arriba de la página.
  assert.match(pagina, /abierto=\{verRechazadas && rechazadas\.length > 0\}[\s\S]{0,200}\{listaDeRechazadas\}/)
  assert.match(pagina, /<summary>[\s\S]{0,80}\{textoDeRechazadas\(conteoRechazadas\)\}\s*<\/summary>\s*\{listaDeRechazadas\}/)
  assert.doesNotMatch(pagina, /marcas que no se pudieron enviar|¿Descartar esta marca\?/)
})

// ------------------------------------------- salir del informe (C11)

test('C11: al salir del informe el botón resaltado es «Seguir con el informe»', () => {
  const flujo = leer('src/components/InformePredicacionFlow.tsx')
  const aviso = flujo.slice(flujo.indexOf('{confirmClose && '))
  assert.match(aviso, /'Si salís ahora se pierde lo que marcaste'/)
  assert.match(aviso, /<button type="button" className="boton principal" onClick=\{\(\) => setConfirmClose\(false\)\}>\s*<Icono nombre="anterior"[^>]*\/>\s*Seguir con el informe/)
  assert.match(aviso, /<button type="button" className="boton secundario" onClick=\{onClose\}>\s*<Icono nombre="eliminar"[^>]*\/>\s*\{stage === 'coverage' \? 'Salir y perder lo marcado'/)
  assert.doesNotMatch(aviso, /Salir sin guardar/)
})

// ------------------------------------- palabras de programador y pedir un territorio (C9, M13)

test('C9: los textos dicen qué pasa y qué hacer, sin «Actualizar», «pestañas» ni «datos del navegador»', () => {
  assert.match(pagina, /const AVISO_COBERTURA_FALLO = 'No pudimos cargar lo que ya está marcado\.'/)
  // Con su botón, salvo en «Mi territorio», donde el título ya trae uno.
  assert.match(pagina, /\{aviso === AVISO_COBERTURA_FALLO && !\(vista === 'territorio' && mapaFallo === miTerritorio\?\.id\) && \(\s*<div className="hoja">\s*<button className="boton principal" onClick=\{[^\n]*\}>\s*<Icono nombre="reintentar"[^>]*\/>\s*Volver a intentar/)
  assert.match(pagina, /Hay marcas que todavía no se enviaron\. No desinstales la app hasta que diga «Todo enviado»\./)
  assert.doesNotMatch(pagina, /Tocá Actualizar|No borres los datos del navegador hasta que termine/)
  assert.doesNotMatch(leer('src/lib/coverageOutbox.ts'), /entre pestañas/)
})

test('M13: al pedir un territorio ocupado se muestra el motivo de la base', async () => {
  const { textoDelPedidoFallido, TEXTO_YA_PEDIDO, TEXTO_PEDIDO_FALLO } = await import('../src/lib/pedirTerritorio.ts')
  const ocupado = 'Este territorio ya está asignado a otra persona. Pedile a tu encargado otro territorio.'
  assert.equal(textoDelPedidoFallido({ code: '23505', message: ocupado }), ocupado)
  assert.equal(textoDelPedidoFallido({ code: '22023', message: 'Ya tenés este territorio asignado' }), 'Ya tenés este territorio asignado')
  // El índice único crudo: ya hay un pedido esperando.
  assert.equal(textoDelPedidoFallido({ code: '23505', message: 'duplicate key value violates unique constraint "x"' }), TEXTO_YA_PEDIDO)
  // La red o un mensaje técnico: lo de siempre.
  assert.equal(textoDelPedidoFallido({ message: 'TypeError: Failed to fetch' }), TEXTO_PEDIDO_FALLO)
  assert.equal(textoDelPedidoFallido({ code: 'PGRST202', message: 'Could not find the function' }), TEXTO_PEDIDO_FALLO)
  assert.equal(textoDelPedidoFallido(null), TEXTO_PEDIDO_FALLO)
  assert.match(pagina, /setAviso\(textoDelPedidoFallido\(error\)\)/)
  // La base sigue diciendo exactamente eso.
  const sql = leer('supabase/migrations/20261113030000_reservas_bloquear_territorio_asignado.sql')
  assert.ok(sql.includes(`raise exception '${ocupado}'`))
})

// ------------------------------------------- «Deshacer» sobrevive a «Listo» (M10)

test('M10: «Listo» no vacía «Deshacer»; cambiar de territorio sí', () => {
  const efecto = pagina.match(/useEffect\(\(\) => \{\s*pila\.current = \[\]\s*setHayParaDeshacer\(false\)\s*\}, \[([^\]]*)\]\)/)
  assert.ok(efecto, 'falta el efecto que vacía la pila')
  assert.equal(efecto[1].trim(), 'miTerritorio?.id')
  // Ningún otro lugar vacía la pila (deshacer la achica de a una).
  assert.equal(pagina.match(/pila\.current = \[\]/g).length, 1)
})

// ------------------------------------------------------ sin raya al costado (C15)

test('C15: la salida propia no lleva raya de color al costado; lo dice «Conducís vos»', () => {
  const css = leer('src/styles/vista-hermano-marcado.css')
  assert.doesNotMatch(css, /\.salida\.esMia\s*\{[^}]*border-left/)
  // Ninguna raya gruesa al costado en las hojas de la vista del hermano.
  for (const hoja of ['src/styles/vista-hermano.css', 'src/styles/vista-hermano-marcado.css', 'src/styles/barra-marcado.css']) {
    assert.doesNotMatch(leer(hoja), /border-(left|inline-start)\s*:\s*([3-9]|\d\d)px/, hoja)
  }
  assert.match(pagina, /<span className="marca-chip mia">\s*<Icono nombre="conductor"[^>]*\/> Conducís vos/)
})
