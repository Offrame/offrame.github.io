import { describe, expect, test } from 'vitest'
import { follow, greyOf, marksOf, stepOf, type Step } from './motion'
import { from, moveAt, shakeBack, shakeFrom, steadied } from './steady'

const [W, H] = [320, 180]
/** A landscape that never ends, with detail of several sizes. */
const land = (x: number, y: number): number => 128 + 40 * Math.sin(x * 0.11 + 2 * Math.sin(y * 0.05)) + 32 * Math.sin(y * 0.17 + 1.5 * Math.cos(x * 0.07)) + 24 * Math.sin((x + y) * 0.31) * Math.cos((x - y) * 0.23)
/** What a camera sees that is there, turned and that close. */
const shot = ({ x, y, turn: fTurn, size: fSize }: Step) => {
  const aPixels = new Float32Array(W * H * 4)
  for (let iY = 0; iY < H; iY++)
    for (let iX = 0; iX < W; iX++) {
      const [fX, fY] = [(iX - (W - 1) / 2) / fSize, (iY - (H - 1) / 2) / fSize]
      aPixels.fill(land(Math.cos(fTurn) * fX + Math.sin(fTurn) * fY + x * W, Math.cos(fTurn) * fY - Math.sin(fTurn) * fX + y * W), (iY * W + iX) * 4, (iY * W + iX) * 4 + 3)
    }
  return greyOf(aPixels, W, H)
}
const steps = (aWay: Step[]) => aWay.map((oAt, i) => {
  if (!i) return { at: 0, step: null }
  const [oWas, oIs] = [shot(aWay[i - 1]), shot(oAt)]
  const aMarks = marksOf(oWas)
  return { at: i / 30, step: stepOf(aMarks, follow(oWas, oIs, aMarks), W, H) }
})

describe('how the camera moves', () => {
  test('across, turned and closer, with the precision of a fraction of a point', () => {
    const { step: oStep } = steps([{ x: 0, y: 0, turn: 0, size: 1 }, { x: 0.021, y: -0.013, turn: 0.02, size: 1.015 }])[1]
    // The camera goes one way, and what it sees goes the other
    const [fCos, fSin] = [Math.cos(0.02) * 1.015, Math.sin(0.02) * 1.015]
    expect(oStep!.x * W).toBeCloseTo((-0.021 * fCos - 0.013 * fSin) * W, 1)
    expect(oStep!.y * W).toBeCloseTo((-0.021 * fSin + 0.013 * fCos) * W, 1)
    expect(oStep!.turn).toBeCloseTo(0.02, 3)
    expect(oStep!.size).toBeCloseTo(1.015, 3)
  })
  test('with nothing to hold on to, it says so', () => {
    const oFlat = greyOf(new Uint8Array(W * H * 4).fill(90), W, H)
    const aMarks = marksOf(oFlat)
    expect(aMarks).toHaveLength(0)
    expect(stepOf(aMarks, follow(oFlat, oFlat, aMarks), W, H)).toBeNull()
  })
})
describe('a steady hand', () => {
  // It goes to the right little by little, and trembles
  const aWay = Array.from({ length: 60 }, (_, i) => ({ x: i * 0.004 + 0.012 * Math.sin(i * 1.3), y: 0.01 * Math.sin(i * 1.7), turn: 0.012 * Math.sin(i * 1.1), size: 1 }))
  const oShake = shakeFrom(steps(aWay))
  const fRatio = W / H
  test('the way that was found is the one that it went', () => {
    for (const i of [10, 30, 59]) {
      expect(oShake.path[i * 4] / 1e5).toBeCloseTo(aWay[i].x - aWay[0].x, 2)
      expect(oShake.path[i * 4 + 2] / 1e5).toBeCloseTo(aWay[i].turn - aWay[0].turn, 2)
    }
  })
  test('what is still in the landscape goes by without trembling, and no edge is seen', () => {
    const oCalm = steadied(oShake, 50, fRatio)
    expect(oCalm.zoom).toBeGreaterThan(1.01)
    expect(oCalm.zoom).toBeLessThan(1.2)
    /** Where a point of the landscape is seen, before and after. */
    const seen = (i: number, bCalm: boolean): [number, number] => {
      const { x, y, turn: fTurn } = aWay[i]
      const [fX, fY] = [0.12 - x, 0.03 - y]
      const [fAtX, fAtY] = [Math.cos(fTurn) * fX - Math.sin(fTurn) * fY, Math.sin(fTurn) * fX + Math.cos(fTurn) * fY]
      if (!bCalm) return [fAtX, fAtY]
      const [fA, fB, fC, fD] = moveAt(oCalm, i / 30)
      const fBy = fA * fA + fB * fB
      const [fU, fV] = [fAtX - fC, fAtY - fD]
      return [(fA * fU - fB * fV) / fBy, (fB * fU + fA * fV) / fBy]
    }
    // How much its speed changes from one frame to the next
    const jolts = (bCalm: boolean): number => Array.from({ length: 50 }, (_, i) => i + 5).reduce((fSum, i) => {
      const [[x1, y1], [x2, y2], [x3, y3]] = [seen(i - 1, bCalm), seen(i, bCalm), seen(i + 1, bCalm)]
      return fSum + Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3)
    }, 0)
    expect(jolts(true)).toBeLessThan(jolts(false) * 0.06)
    for (let i = 0; i < 60; i++)
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const [fX, fY] = from(moveAt(oCalm, i / 30), x, y / fRatio)
        expect(Math.abs(fX)).toBeLessThan(0.5002)
        expect(Math.abs(fY * fRatio)).toBeLessThan(0.5005)
      }
  })
  test('one that shakes too much is not made larger without end', () => {
    const oWild = shakeFrom(Array.from({ length: 60 }, (_, i) => ({ at: i / 30, step: { x: 0.3 * Math.cos(i * 2), y: 0, turn: 0, size: 1 } })))
    expect(steadied(oWild, 100, fRatio).zoom).toBeLessThan(1.46)
    expect(steadied(oWild, 20, fRatio).zoom).toBeLessThan(1.15)
  })
  test('backwards, each frame keeps its place', () => {
    const oBack = shakeBack(oShake, 0.5, 1.5, 1 / 30)
    // What was at 1 s is now half a second from the beginning, less the frame itself
    const i = oBack.times.findIndex((iAt) => iAt === Math.round((1.5 - 1 - 1 / 30) * 1000))
    expect(oBack.path.slice(i * 4, i * 4 + 4)).toEqual(oShake.path.slice(30 * 4, 30 * 4 + 4))
  })
})
