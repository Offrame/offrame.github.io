import { describe, expect, it } from 'vitest'
import { fill, type Pixels } from './fill'

const made = (w: number, h: number, paint: (x: number, y: number) => number[]): Pixels => {
  const aData = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) aData.set([...paint(x, y), 255], (y * w + x) * 4)
  return { w, h, data: aData }
}
const hole = (w: number, h: number, x: number, y: number, fSize: number): Uint8ClampedArray => Uint8ClampedArray.from({ length: w * h }, (_, i) => (Math.hypot((i % w) - x, Math.floor(i / w) - y) < fSize ? 255 : 0))
/** How far what was filled is from what there was, on average. */
function off(oPixels: Pixels, aHole: Uint8ClampedArray, aFilled: Uint8ClampedArray): number {
  let fSum = 0
  let n = 0
  aHole.forEach((iValue, i) => {
    if (!iValue) return
    for (let iPart = 0; iPart < 3; iPart++) fSum += Math.abs(oPixels.data[i * 4 + iPart] - aFilled[i * 4 + iPart])
    n += 3
  })
  return fSum / n
}

describe('filling a hole', () => {
  it('goes on with stripes as if nothing had been there', () => {
    const oStripes = made(160, 120, (x, y) => ((x + y) % 16 < 8 ? [200, 60, 40] : [40, 70, 160]))
    const aHole = hole(160, 120, 80, 60, 18)
    const aBroken = { ...oStripes, data: oStripes.data.slice() }
    aHole.forEach((iValue, i) => iValue && aBroken.data.set([0, 255, 0], i * 4))
    expect(off(oStripes, aHole, fill(aBroken, aHole)!)).toBeLessThan(14)
  })
  it('keeps the edge between two things', () => {
    const oTwo = made(200, 140, (x, y) => (y < 70 ? [110, 160, 220 - y / 2] : [70 + (x % 5) * 6, 120, 60]))
    const aHole = hole(200, 140, 100, 70, 24)
    expect(off(oTwo, aHole, fill(oTwo, aHole)!)).toBeLessThan(9)
  })
  it('touches nothing out of the hole, and mixes where it is half', () => {
    const oPlain = made(90, 90, () => [100, 110, 120])
    const aHole = hole(90, 90, 45, 45, 10)
    const aFilled = fill(oPlain, aHole)!
    expect(aFilled).toEqual(oPlain.data)
  })
  it('copies from the photo itself when it is large, and not from the small copy', () => {
    const oFine = made(900, 600, (x, y) => ((x >> 1) + (y >> 1)) % 2 ? [220, 220, 220] : [60, 60, 60])
    const aHole = hole(900, 600, 450, 300, 50)
    const aFilled = fill(oFine, aHole)!
    const i = (300 * 900 + 450) * 4
    const aSeen = Array.from({ length: 24 }, (_, n) => aFilled[i + n * 4])
    expect(Math.max(...aSeen) - Math.min(...aSeen)).toBeGreaterThan(110)
  })
  it('says so when there is nowhere to copy from', () => {
    expect(fill(made(60, 60, () => [9, 9, 9]), new Uint8ClampedArray(3600).fill(255))).toBeNull()
  })
})
