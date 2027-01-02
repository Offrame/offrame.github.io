/* Takes the trembling out of a video. Where the camera was at each instant is known; where it would have been in a steady hand is the
   same way, smoothed. Each frame is put where the second one would have left it, and made a little larger so that its edges are not
   seen. */

import type { Shake } from '../project/model'
import { STILL, type Step } from './motion'

/** What is kept is in whole numbers: a position in ten thousandths of the width, and the turn and the size in hundred thousandths. */
const [FINE, FINER] = [1e5, 1e5]
/** Where the camera is at each instant, from how each frame moves onto the next. */
export function shakeFrom(aSteps: { at: number; step: Step | null }[]): Shake {
  const oShake: Shake = { times: [], path: [] }
  // Of the camera: its middle as it would be seen from the first frame, how it is turned and how close it is
  let [x, y, fTurn, fSize] = [0, 0, 0, 0]
  for (const { at: fAt, step: oStep } of aSteps) {
    const { x: fX, y: fY, turn: fBy, size: fTimes } = oStep ?? STILL
    // The middle of this frame is, in the one before, what goes to the middle
    const back = (fA: number, fB: number, fAround: number, fScale: number): [number, number] => [(Math.cos(fAround) * fA + Math.sin(fAround) * fB) / fScale, (Math.cos(fAround) * fB - Math.sin(fAround) * fA) / fScale]
    const [fMidX, fMidY] = back(-fX, -fY, fBy, fTimes)
    const [fGoX, fGoY] = back(fMidX, fMidY, fTurn, Math.exp(fSize))
    x += fGoX
    y += fGoY
    fTurn += fBy
    fSize += Math.log(fTimes)
    oShake.times.push(Math.round(fAt * 1000))
    oShake.path.push(Math.round(x * FINE), Math.round(y * FINE), Math.round(fTurn * FINER), Math.round(fSize * FINER))
  }
  return oShake
}
/** The same way, for the same stretch going backwards. */
export const shakeBack = ({ times: aTimes, path: aPath }: Shake, fFrom: number, fTo: number, fFrame: number): Shake => {
  const oBack: Shake = { times: [], path: [] }
  for (let i = aTimes.length - 1; i >= 0; i--) {
    const fAt = fTo - aTimes[i] / 1000 - fFrame
    if (fAt < -0.05 || aTimes[i] / 1000 < fFrom - 0.05) continue
    oBack.times.push(Math.round(fAt * 1000))
    oBack.path.push(...aPath.slice(i * 4, i * 4 + 4))
  }
  return oBack
}

/** From a point of what is seen to the one of the frame that goes there, both from the middle and in widths of it. */
export type Move = [fA: number, fB: number, fX: number, fY: number]
interface Put {
  x: number
  y: number
  turn: number
  size: number
}
const LARGEST = 1.45
/** How much larger a frame has to be so that it covers its place once it is put there. */
function roomFor({ x, y, turn: fTurn, size: fSize }: Put, fRatio: number): number {
  const [fHalfW, fHalfH] = [0.5, 0.5 / fRatio]
  const [fCos, fSin] = [Math.cos(fTurn), Math.sin(fTurn)]
  const covers = (fTimes: number): boolean =>
    [-1, 1].every((iX) => [-1, 1].every((iY) => {
      const [fX, fY] = [(iX * fHalfW) / fTimes - x, (iY * fHalfH) / fTimes - y]
      return Math.abs(fCos * fX + fSin * fY) <= fHalfW * fSize + 1e-6 && Math.abs(fCos * fY - fSin * fX) <= fHalfH * fSize + 1e-6
    }))
  let [fLow, fHigh] = [1, 3]
  if (covers(1)) return 1
  for (let i = 0; i < 14; i++) {
    const fMiddle = (fLow + fHigh) / 2
    if (covers(fMiddle)) fHigh = fMiddle
    else fLow = fMiddle
  }
  return fHigh
}
/** The line that best follows what is around each instant, and where it is then. Near the ends, where there is only one side, a line
    knows where things were going and a mean does not. */
function smooth(aValues: number[], aTimes: number[], fWide: number): number[] {
  return aValues.map((_, i) => {
    let [fAll, fT, fTt, fV, fTv] = [0, 0, 0, 0, 0]
    for (let iWay = -1; iWay <= 1; iWay += 2)
      for (let k = iWay < 0 ? i : i + 1; k >= 0 && k < aValues.length; k += iWay) {
        const fApart = (aTimes[k] - aTimes[i]) / fWide
        if (Math.abs(fApart) > 3) break
        const fWeight = Math.exp(-0.5 * fApart * fApart)
        fAll += fWeight
        fT += fWeight * fApart
        fTt += fWeight * fApart * fApart
        fV += fWeight * aValues[k]
        fTv += fWeight * fApart * aValues[k]
      }
    const fSpread = fAll * fTt - fT * fT
    return fSpread > 1e-9 ? (fTt * fV - fT * fTv) / fSpread : fV / fAll
  })
}
export interface Steadied {
  /** The instants, in seconds, and how each frame is put. */
  times: number[]
  puts: Put[]
  /** The same for all, so that it does not come and go. */
  zoom: number
}
/** From 0 to 100, how still it is going to be. How much larger it is made is for all that was looked at, so that cutting it in two does
    not make one of the halves larger than the other. */
export function steadied({ times: aStamps, path: aPath }: Shake, fStrength: number, fRatio: number): Steadied {
  const aTimes = aStamps.map((iAt) => iAt / 1000)
  const fWide = 0.08 + 1.6 * (fStrength / 100) ** 1.6
  const of = (iPart: number, fUnit: number): number[] => aTimes.map((_, i) => aPath[i * 4 + iPart] / fUnit)
  const aReal = [of(0, FINE), of(1, FINE), of(2, FINER), of(3, FINER)]
  const aCalm = aReal.map((aOne) => smooth(aOne, aTimes, fWide))
  const putAt = (i: number, fShare = 1): Put => {
    const [fTurn, fSize] = [(aCalm[2][i] - aReal[2][i]) * fShare, Math.exp((aCalm[3][i] - aReal[3][i]) * fShare)]
    // How far the real middle is from the steady one, as the steady camera sees it
    const [fOffX, fOffY] = [(aReal[0][i] - aCalm[0][i]) * fShare, (aReal[1][i] - aCalm[1][i]) * fShare]
    const [fAround, fClose] = [aReal[2][i] + fTurn, Math.exp(aReal[3][i]) * fSize]
    return { x: (Math.cos(fAround) * fOffX - Math.sin(fAround) * fOffY) * fClose, y: (Math.sin(fAround) * fOffX + Math.cos(fAround) * fOffY) * fClose, turn: fTurn, size: fSize }
  }
  // One that would have to be made too large is put only part of the way, and so are those around it
  const fMost = 1.06 + (LARGEST - 1.06) * (fStrength / 100)
  const aShares = aTimes.map((_, i) => {
    if (roomFor(putAt(i), fRatio) <= fMost) return 1
    let [fLow, fHigh] = [0, 1]
    for (let iTry = 0; iTry < 10; iTry++) {
      const fMiddle = (fLow + fHigh) / 2
      if (roomFor(putAt(i, fMiddle), fRatio) <= fMost) fLow = fMiddle
      else fHigh = fMiddle
    }
    return fLow
  })
  const aLeast = aTimes.map((fAt, i) => {
    let fLeast = aShares[i]
    for (let k = i - 1; k >= 0 && fAt - aTimes[k] < 0.5; k--) fLeast = Math.min(fLeast, aShares[k])
    for (let k = i + 1; k < aTimes.length && aTimes[k] - fAt < 0.5; k++) fLeast = Math.min(fLeast, aShares[k])
    return fLeast
  })
  const aHow = aShares.every((fShare) => fShare === 1) ? aShares : smooth(aLeast, aTimes, 0.2).map((fShare, i) => Math.min(aShares[i], fShare))
  const aPuts = aTimes.map((_, i) => putAt(i, aHow[i]))
  return { times: aTimes, puts: aPuts, zoom: Math.max(1, ...aPuts.map((oPut) => roomFor(oPut, fRatio))) }
}
/** At an instant of the video, which may be between two that were looked at. */
export function moveAt({ times: aTimes, puts: aPuts, zoom: fZoom }: Steadied, fAt: number): Move {
  if (!aTimes.length) return [1, 0, 0, 0]
  let [iLow, iHigh] = [0, aTimes.length - 1]
  while (iHigh - iLow > 1) {
    const iMiddle = (iLow + iHigh) >> 1
    if (aTimes[iMiddle] <= fAt) iLow = iMiddle
    else iHigh = iMiddle
  }
  const fShare = iHigh === iLow ? 0 : Math.max(0, Math.min(1, (fAt - aTimes[iLow]) / (aTimes[iHigh] - aTimes[iLow])))
  const between = (sPart: keyof Put): number => aPuts[iLow][sPart] + (aPuts[iHigh][sPart] - aPuts[iLow][sPart]) * fShare
  const [fX, fY, fTurn, fSize] = [between('x'), between('y'), between('turn'), between('size')]
  // The way back: first it is as large as it was, then it goes to its place, and then it turns
  const [fCos, fSin] = [Math.cos(fTurn) / fSize, Math.sin(fTurn) / fSize]
  return [fCos / fZoom, fSin / fZoom, -(fCos * fX + fSin * fY), -(fCos * fY - fSin * fX)]
}
/** Goes to where a point of what is seen comes from. */
export const from = ([fA, fB, fX, fY]: Move, x: number, y: number): [number, number] => [fA * x + fB * y + fX, fA * y - fB * x + fY]
