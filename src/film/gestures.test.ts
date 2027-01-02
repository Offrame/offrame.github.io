import { describe, expect, test } from 'vitest'
import { photoLayer } from '../project/model'
import { actOf, GESTURES, gestured } from './gestures'

const oStill = photoLayer('Foto', 'a', 1, { w: 0.4 })
describe('what comes in and goes away', () => {
  test('each way of coming in ends at rest', () => {
    for (const { id } of GESTURES) {
      const oEnd = actOf(id, 1)
      for (const [sKey, fValue] of Object.entries({ x: 0, y: 0, size: 1, turn: 0, seen: 1 })) expect(oEnd[sKey as 'x']).toBeCloseTo(fValue)
      expect(actOf(id, 0).seen).toBe(0)
    }
  })
  test('in the middle it is as it is, and it goes away in the same direction', () => {
    const oLayer = { ...oStill, enter: { kind: 'rise' as const, seconds: 0.5 }, leave: { kind: 'rise' as const, seconds: 0.5 } }
    expect(gestured(oLayer, 1, 3)).toBe(oLayer)
    const [oIn, oOut] = [gestured(oLayer, 0.1, 3), gestured(oLayer, 2.9, 3)]
    expect(oIn.place.y).toBeGreaterThan(0.53)
    expect(oOut.place.y - 0.5).toBeCloseTo(0.5 - oIn.place.y)
    expect(oOut.opacity).toBeCloseTo(oIn.opacity)
  })
  test('what is there for very little shares its time between coming and going', () => {
    const oLayer = { ...oStill, enter: { kind: 'fade' as const, seconds: 1 }, leave: { kind: 'fade' as const, seconds: 1 } }
    expect(gestured(oLayer, 0.25, 0.5).opacity).toBeCloseTo(100)
    expect(gestured(oLayer, 0.125, 0.5).opacity).toBeCloseTo(50)
  })
  test('what always moves does not stop', () => {
    const oLayer = { ...oStill, loop: 'swing' as const }
    expect(gestured(oLayer, 10.45, 30).place.turn).not.toBe(gestured(oLayer, 10.9, 30).place.turn)
  })
})
