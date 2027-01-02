/* What is done to the frames of a video before anything else: putting them where a steady hand would have, and taking their noise
   away. What that needs is found out once, in `measure`; from then on, each frame knows its place. */

import type { Mend } from '../engine/renderer'
import type { Layer, PhotoLayer, Shake, Take } from '../project/model'
import { after, chaseAt } from './figure'
import { isPiece } from './strip'
import { moveAt, steadied, type Steadied } from './steady'

const MOST_KNOWN = 6
const mSteady = new WeakMap<Shake, Map<string, Steadied>>()
function steadyOf(oShake: Shake, fStrength: number, fRatio: number): Steadied {
  const mKnown = mSteady.get(oShake) ?? new Map<string, Steadied>()
  mSteady.set(oShake, mKnown)
  const sWhat = `${fStrength} ${fRatio}`
  const oSteady = mKnown.get(sWhat) ?? steadied(oShake, fStrength, fRatio)
  mKnown.delete(sWhat)
  mKnown.set(sWhat, oSteady)
  if (mKnown.size > MOST_KNOWN) mKnown.delete(mKnown.keys().next().value!)
  return oSteady
}
/** What has to be done to the frame of a layer that was recorded at that instant of its video, on a page of that shape. */
export function mendOf(oLayer: Layer | undefined, fStamp: number, fAspect: number): Mend | undefined {
  if (oLayer?.kind !== 'photo' || !oLayer.take) return undefined
  const { take: { steady: fSteady, calm: fCalm }, shake: oShake, figure: oFigure, ratio: fRatio, place: { w: fWide, turn: fTurn } } = oLayer
  let aMove = fSteady && oShake ? moveAt(steadyOf(oShake, fSteady, fRatio), fStamp) : undefined
  if (oFigure?.near !== undefined) {
    // How much of it is on the page, for one that is in its middle and has not been turned
    const aShown: [number, number] = isPiece(oLayer) && !fTurn ? [Math.min(1, 1 / fWide), Math.min(1, fRatio / (fWide * fAspect))] : [1, 1]
    const aChase = chaseAt(oFigure, fStamp, fRatio, aShown, aMove)
    aMove = aMove ? after(aMove, aChase) : aChase
  }
  return aMove || fCalm ? { move: aMove, calm: (fCalm ?? 0) / 100 } : undefined
}
/** How much of each side is lost for the edges not to be seen, from 0 to 1. */
export const lostIn = ({ take: oTake, shake: oShake, ratio: fRatio }: PhotoLayer): number => (oTake?.steady && oShake ? 1 - 1 / steadyOf(oShake, oTake.steady, fRatio).zoom : 0)
/** What is looked at before and after what is used, in seconds. */
export const AIR = 0.1
/** Whether how it moved is known for all that is used of it. */
export const isMeasured = ({ from: fFrom, to: fTo }: Take, oShake?: Shake): boolean => !!oShake?.times.length && oShake.times[0] / 1000 < fFrom + AIR * 1.5 && oShake.times.at(-1)! / 1000 > fTo - AIR * 1.5
