import { describe, expect, test } from 'vitest'
import type { Figure } from '../project/model'
import { after, chaseAt, trackOf, undone, whereIn } from './figure'
import { from, type Move } from './steady'

const figure = (aWhere: (ReturnType<typeof whereIn>)[], near = 100): Figure => ({ clip: { parts: [], size: 0, type: '', seconds: 1, sound: false }, from: 2, track: trackOf(aWhere), near })
describe('going after something', () => {
  test('where its shape is', () => {
    const aMask = new Uint8Array(64)
    for (const [x, y] of [[4, 1], [5, 1], [4, 2], [5, 2], [4, 3], [5, 3]]) aMask[y * 8 + x] = 255
    expect(whereIn(aMask, 8)).toEqual({ x: 0.625, y: 0.3125, wide: 0.25, tall: 0.375 })
    expect(whereIn(new Uint8Array(64), 8)).toBeNull()
  })
  test('while it is not seen it stays where it was', () => {
    expect(trackOf([null, { x: 0.2, y: 0.3, wide: 0.1, tall: 0.1 }, null]).filter((_, i) => i % 4 === 0)).toEqual([2000, 2000, 2000])
  })
  const aStill = Array.from({ length: 30 }, () => ({ x: 0.6, y: 0.5, wide: 0.2, tall: 0.4 }))
  test('it is left in the middle and made larger, without going out of the frame', () => {
    const aMove = chaseAt(figure(aStill), 2.5, 16 / 9, [1, 1])
    expect(aMove[0]).toBeCloseTo(0.6)
    expect(from(aMove, 0, 0)[0]).toBeCloseTo(0.1)
    const aCorner = chaseAt(figure(aStill.map((oOne) => ({ ...oOne, x: 0.98 }))), 2.5, 16 / 9, [1, 1])
    expect(from(aCorner, 0.5, 0)[0]).toBeCloseTo(0.5)
  })
  test('without being made larger, what is out of the page is used for going after it', () => {
    const aMove = chaseAt(figure(aStill, 0), 2.5, 16 / 9, [0.4, 1])
    expect(aMove).toEqual([1, 0, expect.closeTo(0.1), 0])
  })
  test('one movement after another is the two of them, and it can be undone', () => {
    const [aOne, aOther]: Move[] = [[0.9, 0.1, 0.05, -0.02], [0.5, -0.2, -0.1, 0.03]]
    const [x, y] = from(aOne, ...from(aOther, 0.3, -0.2))
    const [u, v] = from(after(aOne, aOther), 0.3, -0.2)
    expect([u, v]).toEqual([expect.closeTo(x), expect.closeTo(y)])
    expect(undone(aOne, ...from(aOne, 0.3, -0.2))).toEqual([expect.closeTo(0.3), expect.closeTo(-0.2)])
  })
})
