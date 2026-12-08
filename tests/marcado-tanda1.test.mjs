// Auditoría del marcado (diciembre de 2026), tanda 1: textos y estados, sin
// tocar la base. Ver docs/auditoria-marcado-2026-12/AUDITORIA-MARCADO.md
// (sección 4, sección 5 «Tanda 1» y sección 7, decisiones del dueño).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { ESTADOS_DE_LA_BARRA, textoDeBorrador } from '../src/lib/marcadoFacil.ts'
import { textoDeMarca, textoSinCambio } from '../src/lib/deshacerMarca.ts'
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
