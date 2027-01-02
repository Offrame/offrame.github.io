/* What is heard in a film: when each sound begins and ends, how loud it is and how it comes and goes. */

import type { Clip, Doc } from '../project/model'
import { isOver, lengthOf, onGrid, slotsOf, spanOf, tuneLength } from './strip'

export interface Voice {
  clip: Clip
  /** From which second of the film to which one. */
  at: number
  to: number
  /** Where it begins in its own sound, and how many seconds of it go by in one. */
  from: number
  speed: number
  /** How loud, where 1 is as it was recorded. */
  gain: number
  fadeIn: number
  fadeOut: number
}
export function voicesOf(oDoc: Doc): Voice[] {
  const oFilm = oDoc.film
  if (!oFilm) return []
  const fAll = oFilm.volume / 100
  const aSlots = slotsOf(oDoc)
  const aVoices: Voice[] = []
  aSlots.forEach(({ piece: { clip: oClip, take: oTake }, from: fFrom, to: fTo, shared: fShared }, i) => {
    // In a change from one piece to another, one goes away while the other comes
    if (oClip?.sound) aVoices.push({ clip: oClip, at: fFrom, to: fTo, from: oTake.from, speed: oTake.speed, gain: (oTake.volume / 100) * fAll, fadeIn: Math.max(fShared, oTake.fadeIn ?? 0), fadeOut: Math.max(aSlots[i + 1]?.shared ?? 0, oTake.fadeOut ?? 0) })
  })
  for (const oLayer of oDoc.layers) {
    if (!isOver(oLayer) || !oLayer.clip?.sound || oLayer.hidden) continue
    const { clip: oClip, take: oTake } = oLayer
    const { from: fFrom, to: fTo } = spanOf(oDoc, oLayer)
    aVoices.push({ clip: oClip, at: fFrom, to: Math.min(fTo, onGrid(fFrom + lengthOf(oTake))), from: oTake.from, speed: oTake.speed, gain: (oTake.volume / 100) * fAll, fadeIn: oTake.fadeIn ?? 0, fadeOut: oTake.fadeOut ?? 0 })
  }
  const fEnd = aSlots.at(-1)?.to ?? 0
  for (const oTune of oFilm.tunes) aVoices.push({ clip: oTune.clip, at: oTune.at, to: Math.min(fEnd, onGrid(oTune.at + tuneLength(oTune))), from: oTune.from, speed: 1, gain: oTune.volume / 100, fadeIn: oTune.fadeIn, fadeOut: oTune.fadeOut })
  return aVoices.filter(({ gain: fGain, at: fAt, to: fTo }) => fGain > 0 && fTo > fAt)
}
/** How loud it is at an instant of the film. */
export function gainAt({ at: fAt, to: fTo, gain: fGain, fadeIn: fIn, fadeOut: fOut }: Voice, fTime: number): number {
  if (fTime < fAt || fTime > fTo) return 0
  return fGain * Math.min(1, fIn ? (fTime - fAt) / fIn : 1, fOut ? (fTo - fTime) / fOut : 1)
}
