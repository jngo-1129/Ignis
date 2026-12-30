// Run with: node --test src/ops/geo.test.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedStretches, inCollection, roadNames } from './geo.js'

const square = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]]
const collection = (...rings) => ({ features: rings.length ? [{ geometry: { type: 'Polygon', coordinates: rings } }] : [] })
const fire = { risk_polygons: { current: collection(), h1: collection(square(0, 0.01)) } }

test('holes are outside', () => {
  const donut = collection(square(0, 10), square(4, 6))
  assert.equal(inCollection([1, 1], donut), true)
  assert.equal(inCollection([5, 5], donut), false)
})

test('a long segment crossing the region is caught even when both ends are clear', () => {
  const found = blockedStretches([[-0.01, 0.005], [0.02, 0.005]], fire)
  assert.equal(found.length, 1)
  assert.ok(found[0][0][0] >= 0 && found[0].at(-1)[0] <= 0.01)
})

test('a clear route has no blocked stretch', () => {
  assert.deepEqual(blockedStretches([[0.02, 0.02], [0.03, 0.03]], fire), [])
})

test('double-named roads are split and repeats dropped', () => {
  assert.deepEqual(roadNames(['Bille Road', "['Ripley Lane', 'Edwards Lane']", 'Edwards Lane']),
    ['Bille Road', 'Ripley Lane', 'Edwards Lane'])
})
