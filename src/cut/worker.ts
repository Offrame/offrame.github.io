/// <reference lib="webworker" />
/* The heavy part of cutting, away from the page: meanwhile, it can still be touched. */

import { findAround, findUnder, refine, type Pixels } from './find'

export type Ask =
  | { id: number; kind: 'open'; small: Pixels; large: Pixels }
  | { id: number; kind: 'around'; inside: Uint8Array; was: Uint8ClampedArray | null }
  | { id: number; kind: 'under'; stroke: Uint8Array; was: Uint8ClampedArray | null; add: boolean }
export interface Answer {
  id: number
  alpha?: Uint8ClampedArray
  failed?: string
}
declare const self: DedicatedWorkerGlobalScope
let oSmall: Pixels
let oLarge: Pixels

/** What there is on the small copy, from how much there is on the large one. */
function rough(aAlpha: Uint8ClampedArray | null): Uint8Array {
  const { w, h } = oSmall
  const aIn = new Uint8Array(w * h)
  if (aAlpha) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) aIn[y * w + x] = aAlpha[Math.floor(((y + 0.5) * oLarge.h) / h) * oLarge.w + Math.floor(((x + 0.5) * oLarge.w) / w)] > 127 ? 1 : 0
  return aIn
}
/** Only what has changed is worked out again: what was already well cut, or painted by hand, stays as it was. */
function merge(aWas: Uint8ClampedArray | null, aBefore: Uint8Array, aNow: Uint8Array): Uint8ClampedArray {
  const aFresh = refine(oLarge, aNow, oSmall.w, oSmall.h)
  // What was already see-through in the photo is not part of anything
  for (let i = 0; i < aFresh.length; i++) if (oLarge.data[i * 4 + 3] < 255) aFresh[i] = (aFresh[i] * oLarge.data[i * 4 + 3]) / 255
  if (!aWas) return aFresh
  const { w, h } = oSmall
  const aChanged = new Uint8Array(w * h)
  const REACH = 3
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (aBefore[y * w + x] === aNow[y * w + x]) continue
      for (let iY = Math.max(0, y - REACH); iY <= Math.min(h - 1, y + REACH); iY++) for (let iX = Math.max(0, x - REACH); iX <= Math.min(w - 1, x + REACH); iX++) aChanged[iY * w + iX] = 1
    }
  for (let y = 0; y < oLarge.h; y++)
    for (let x = 0; x < oLarge.w; x++) if (!aChanged[Math.min(h - 1, Math.floor((y * h) / oLarge.h)) * w + Math.min(w - 1, Math.floor((x * w) / oLarge.w))]) aFresh[y * oLarge.w + x] = aWas[y * oLarge.w + x]
  return aFresh
}

self.onmessage = ({ data: oAsk }: MessageEvent<Ask>) => {
  const reply = (oAnswer: Answer): void => self.postMessage(oAnswer, oAnswer.alpha ? [oAnswer.alpha.buffer as ArrayBuffer] : [])
  try {
    if (oAsk.kind === 'open') {
      oSmall = oAsk.small
      oLarge = oAsk.large
      return reply({ id: oAsk.id })
    }
    const aBefore = rough(oAsk.was)
    const aNow = oAsk.kind === 'around' ? findAround(oSmall, oAsk.inside).map((iValue, i) => iValue | aBefore[i]) : findUnder(oSmall, aBefore, oAsk.stroke, oAsk.add)
    reply({ id: oAsk.id, alpha: merge(oAsk.was, aBefore, aNow) })
  } catch (oError) {
    reply({ id: oAsk.id, failed: oError instanceof Error ? oError.message : String(oError) })
  }
}
