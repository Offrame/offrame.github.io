/* Something that has been followed in a video: where it is at each instant, for the camera to go after it. Its shape goes apart, in a
   video of its own in shades of grey. */

import type { Figure } from '../project/model'
import type { Move } from './steady'

export const FINE = 1e4
/** At each instant, thirty a second: its middle and how wide and how tall it is, in parts of the frame. */
export interface Where {
  x: number
  y: number
  wide: number
  tall: number
}
/** Instants a second at which it is known. */
export const EACH = 30

/** Where the shape is, or nothing if it is not seen. */
export function whereIn(aPoints: ArrayLike<number>, iSide: number): Where | null {
  let [iAll, fX, fY, iTop, iLow, iLeft, iRight] = [0, 0, 0, iSide, 0, iSide, 0]
  for (let y = 0; y < iSide; y++)
    for (let x = 0; x < iSide; x++) {
      if (aPoints[y * iSide + x] < 128) continue
      iAll++
      fX += x
      fY += y
      iTop = Math.min(iTop, y)
      iLow = Math.max(iLow, y)
      iLeft = Math.min(iLeft, x)
      iRight = Math.max(iRight, x)
    }
  if (iAll < 6) return null
  return { x: (fX / iAll + 0.5) / iSide, y: (fY / iAll + 0.5) / iSide, wide: (iRight - iLeft + 1) / iSide, tall: (iLow - iTop + 1) / iSide }
}
/** For being kept. While it is not seen, it stays where it was. */
export function trackOf(aWhere: (Where | null)[]): number[] {
  let oLast = aWhere.find(Boolean) ?? { x: 0.5, y: 0.5, wide: 1, tall: 1 }
  return aWhere.flatMap((oWhere) => {
    oLast = oWhere ?? oLast
    return [oLast.x, oLast.y, oLast.wide, oLast.tall].map((fValue) => Math.round(fValue * FINE))
  })
}

// ---- The camera that goes after it -------------------------------------------------------------

/** What the camera looks at, in seconds: it goes smoothly, and not after each step. */
const CALM = 0.38
const mCalm = new WeakMap<number[], Where[]>()
function calmOf(aTrack: number[]): Where[] {
  const aKnown = mCalm.get(aTrack)
  if (aKnown) return aKnown
  const iAll = aTrack.length / 4
  const iReach = Math.round(CALM * EACH * 3)
  const aCalm = Array.from({ length: iAll }, (_, i) => {
    const aSum = [0, 0, 0, 0]
    let fAll = 0
    for (let k = Math.max(0, i - iReach); k <= Math.min(iAll - 1, i + iReach); k++) {
      const fWeight = Math.exp(-0.5 * ((k - i) / (CALM * EACH)) ** 2)
      fAll += fWeight
      for (let j = 0; j < 4; j++) aSum[j] += aTrack[k * 4 + j] * fWeight
    }
    const [x, y, wide, tall] = aSum.map((fSum) => fSum / fAll / FINE)
    return { x, y, wide, tall }
  })
  mCalm.set(aTrack, aCalm)
  return aCalm
}
/** It takes some two thirds of what is seen, and it is never made more than three times as large. */
const [TAKES, MOST] = [1.5, 3]
/** From what is seen to the frame, for a camera that goes after it from an instant of the video on. `aShown` is the part of the frame that the page lets
    be seen, across and down: what is out of the page can be used for going further. */
export function chaseAt({ track: aTrack, from: fFrom, near: fNear = 0 }: Figure, fAt: number, fRatio: number, [fShownX, fShownY]: [number, number], steadied?: Move): Move {
  const aCalm = calmOf(aTrack)
  if (!aCalm.length) return [1, 0, 0, 0]
  const fPlace = Math.max(0, Math.min(aCalm.length - 1, (fAt - fFrom) * EACH))
  const [iLow, fShare] = [Math.floor(fPlace), fPlace % 1]
  const [oLow, oHigh] = [aCalm[iLow], aCalm[Math.min(aCalm.length - 1, iLow + 1)]]
  const between = (s: keyof Where): number => oLow[s] + (oHigh[s] - oLow[s]) * fShare
  const fZoom = 1 + (fNear / 100) * (Math.max(1, Math.min(MOST, 1 / (Math.max(between('wide') / fShownX, between('tall') / fShownY) * TAKES))) - 1)
  // Its middle, as it is seen once the trembling has been taken away
  let [x, y] = [between('x') - 0.5, (between('y') - 0.5) / fRatio]
  if (steadied) [x, y] = undone(steadied, x, y)
  const [fMostX, fMostY] = [Math.max(0, 0.5 - fShownX / 2 / fZoom), Math.max(0, 0.5 - fShownY / 2 / fZoom) / fRatio]
  return [1 / fZoom, 0, Math.max(-fMostX, Math.min(fMostX, x)), Math.max(-fMostY, Math.min(fMostY, y))]
}
/** Where a point of the frame is seen. */
export function undone([fA, fB, fX, fY]: Move, x: number, y: number): [number, number] {
  const fAll = fA * fA + fB * fB
  const [u, v] = [x - fX, y - fY]
  return [(fA * u - fB * v) / fAll, (fB * u + fA * v) / fAll]
}
/** First one and then the other. */
export const after = ([fA, fB, fX, fY]: Move, [fC, fD, fU, fV]: Move): Move => [fA * fC - fB * fD, fA * fD + fB * fC, fA * fU + fB * fV + fX, fA * fV - fB * fU + fY]
