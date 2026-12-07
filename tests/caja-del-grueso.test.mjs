import test from 'node:test'
import assert from 'node:assert/strict'
import { cajaDelGrueso } from '../src/lib/cajaDelGrueso.ts'

const caja = (lat, lng, lado = 0.002) => ({ sur: lat, oeste: lng, norte: lat + lado, este: lng + lado })

test('sin cajas no hay encuadre', () => {
  assert.equal(cajaDelGrueso([]), null)
  assert.equal(cajaDelGrueso([{ sur: NaN, oeste: 0, norte: 1, este: 1 }]), null)
})

test('una sola caja es su propio encuadre', () => {
  assert.deepEqual(cajaDelGrueso([caja(-31.53, -68.58)]), caja(-31.53, -68.58))
})

test('el territorio alejado no agranda el encuadre', () => {
  // Veinte territorios juntos y uno a unos 6 km al noreste.
  const juntos = Array.from({ length: 20 }, (_, i) => caja(-31.54 + (i % 5) * 0.003, -68.59 + Math.floor(i / 5) * 0.003))
  const lejos = caja(-31.48, -68.52)
  const grueso = cajaDelGrueso([...juntos, lejos])
  assert.ok(grueso)
  assert.ok(grueso.norte < lejos.sur, 'el alejado queda fuera por el norte')
  assert.ok(grueso.este < lejos.oeste, 'y por el este')
  // Y no se pierde el grueso: entra por lo menos el 85 % de los juntos.
  const adentro = juntos.filter((c) => c.sur >= grueso.sur && c.norte <= grueso.norte && c.oeste >= grueso.oeste && c.este <= grueso.este)
  assert.ok(adentro.length >= 17, `entran ${adentro.length} de 20`)
})

test('territorios muy pegados entran todos (piso de 0,005 grados)', () => {
  const pegados = [caja(-31.53, -68.58), caja(-31.531, -68.581), caja(-31.532, -68.579)]
  const grueso = cajaDelGrueso(pegados)
  for (const c of pegados) {
    assert.ok(c.sur >= grueso.sur && c.norte <= grueso.norte && c.oeste >= grueso.oeste && c.este <= grueso.este)
  }
})
