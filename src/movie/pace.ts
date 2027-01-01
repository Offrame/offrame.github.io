/* How large a video is and how many instants it has. */

import { aspectOf, secondsOf, type Doc } from '../project/model'

/** Instants a second. */
export const RATE = 30
export interface Size {
  w: number
  h: number
}
/** The size of a page whose short side is that one, in even numbers: what makes videos takes no others. */
export function movieSize(oDoc: Doc, iShort: number): Size {
  const fAspect = aspectOf(oDoc)
  const even = (fSide: number): number => Math.round(fSide / 2) * 2
  return fAspect < 1 ? { w: even(iShort), h: even(iShort / fAspect) } : { w: even(iShort * fAspect), h: even(iShort) }
}
/** How many instants there are, all of them as long as each other. */
export const framesIn = (oDoc: Doc): number => Math.max(1, Math.round(secondsOf(oDoc) * RATE))
