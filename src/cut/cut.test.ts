import { describe, expect, it } from 'vitest'
import { findAround, findUnder, refine, tidy, type Pixels } from './find'
import { split } from './flow'

let iSeed = 7
const chance = (): number => (iSeed = (iSeed * 16807) % 2147483647) / 2147483647
/** Something round of several reds on a green that changes, all of it with noise. */
function scene(w: number, h: number): { pixels: Pixels; truth: Uint8Array } {
  const aData = new Uint8ClampedArray(w * h * 4)
  const aTruth = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const bIn = Math.hypot(x / w - 0.5, (y / h - 0.52) * 1.2) < 0.24
      aTruth[i] = bIn ? 1 : 0
      const fNoise = (chance() - 0.5) * 46
      const aColour = bIn ? (x > w / 2 ? [190, 60, 50] : [225, 130, 60]) : [60 + (x / w) * 70, 120 + Math.sin(y / 5) * 18, 70 + (y / h) * 60]
      aColour.forEach((fValue, iPart) => (aData[i * 4 + iPart] = fValue + fNoise))
      aData[i * 4 + 3] = 255
    }
  return { pixels: { w, h, data: aData }, truth: aTruth }
}
const alike = (aOne: ArrayLike<number>, aOther: ArrayLike<number>): number => {
  let iBoth = 0
  let iAny = 0
  for (let i = 0; i < aOne.length; i++) {
    if (aOne[i] && aOther[i]) iBoth++
    if (aOne[i] || aOther[i]) iAny++
  }
  return iBoth / iAny
}
const loop = (w: number, h: number, fSize: number): Uint8Array => Uint8Array.from({ length: w * h }, (_, i) => (Math.hypot((i % w) / w - 0.5, (Math.floor(i / w) / h - 0.5) * 1.1) < fSize ? 1 : 0))

describe('the cheapest line between two sides', () => {
  /** Every way of splitting a small picture, to know for sure which one is the cheapest. */
  function cheapest(w: number, h: number, aOwn: Float32Array, aOther: Float32Array, aLinks: Float32Array): number {
    const cost = (aFront: ArrayLike<number>): number => {
      let f = 0
      for (let i = 0; i < w * h; i++) {
        f += aFront[i] ? aOther[i] : aOwn[i]
        ;[[1, 0], [0, 1], [1, 1], [-1, 1]].forEach(([iX, iY], iWay) => {
          const x = (i % w) + iX
          const y = Math.floor(i / w) + iY
          if (x >= 0 && x < w && y < h && aFront[i] !== aFront[y * w + x]) f += aLinks[i * 4 + iWay]
        })
      }
      return f
    }
    const fGot = cost(split(w, h, aOwn, aOther, aLinks))
    let fBest = Infinity
    for (let iWay = 0; iWay < 2 ** (w * h); iWay++) fBest = Math.min(fBest, cost(Array.from({ length: w * h }, (_, i) => (iWay >> i) & 1)))
    return fGot - fBest
  }
  it('is the best of all there are', () => {
    for (let iTime = 0; iTime < 12; iTime++) {
      const random = (n: number, f: number): Float32Array => Float32Array.from({ length: n }, () => Math.round(chance() * f))
      expect(cheapest(4, 3, random(12, 20), random(12, 20), random(48, 12))).toBeCloseTo(0, 3)
    }
  })
})
describe('cutting something out', () => {
  const { pixels: oPixels, truth: aTruth } = scene(200, 150)
  it('finds what was surrounded, however loosely', () => {
    expect(alike(findAround(oPixels, loop(200, 150, 0.33)), aTruth)).toBeGreaterThan(0.97)
    expect(alike(findAround(oPixels, loop(200, 150, 0.45)), aTruth)).toBeGreaterThan(0.97)
  })
  it('takes it all when everything is surrounded', () => {
    expect(findAround(oPixels, new Uint8Array(200 * 150).fill(1)).every(Boolean)).toBe(true)
  })
  it('adds and takes away what goes with a stroke, up to its edges', () => {
    // From top to bottom, without reaching the edges
    const at = (fX: number): Uint8Array => Uint8Array.from({ length: 200 * 150 }, (_, i) => (Math.abs((i % 200) - fX) < 7 && Math.abs(Math.floor(i / 200) - 78) < 20 ? 1 : 0))
    const aNone = new Uint8Array(200 * 150)
    const aLeft = findUnder(oPixels, aNone, at(78), true)
    // Only the half of that colour, and nothing of what is behind it
    const aHalf = aTruth.map((iValue, i) => (iValue && i % 200 <= 100 ? 1 : 0))
    expect(alike(aLeft, aHalf)).toBeGreaterThan(0.9)
    const aWhole = findUnder(oPixels, aLeft, at(122), true)
    expect(alike(aWhole, aTruth)).toBeGreaterThan(0.93)
    const aLess = findUnder(oPixels, aTruth, at(122), false)
    expect(alike(aLess, aHalf)).toBeGreaterThan(0.88)
  })
  it('leaves no crumbs', () => {
    const aDirty = aTruth.slice()
    aDirty[5 * 200 + 5] = 1
    aDirty[78 * 200 + 100] = 0
    expect([...tidy(aDirty, 200, 150)]).toEqual([...aTruth])
  })
  it('goes by the edges of a larger copy', () => {
    const { pixels: oLarge, truth: aFine } = scene(800, 600)
    const aSoft = refine(oLarge, aTruth, 200, 150)
    expect(alike(aSoft.map((iValue) => (iValue > 127 ? 1 : 0)), aFine)).toBeGreaterThan(0.97)
    expect(aSoft[300 * 800 + 400]).toBe(255)
    expect(aSoft[10 * 800 + 10]).toBe(0)
  })
})
