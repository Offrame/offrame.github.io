/* Looks at a video to find out how its camera moved and what it lacks. It takes a while, and is done once. */

import { scanOf } from '../engine/tone'
import { MovingClip, type ClipSource } from '../movie/clips'
import type { Shake, Take } from '../project/model'
import { AIR } from './mend'
import { follow, greyOf, marksOf, stepOf, type Grey, type Step } from './motion'
import { shakeFrom } from './steady'

/** Longest side of the copy on which it is measured. */
const SMALL = 384
/** Of a video with more of them, one of every two says enough. */
const APART = 1 / 31
export async function measure(oFrom: ClipSource, fSeconds: number, fFrom: number, fTo: number, onProgress: (fDone: number) => void): Promise<Shake> {
  const oClip = await MovingClip.open(oFrom, fSeconds)
  const fScale = SMALL / Math.max(oClip.w, oClip.h)
  const [w, h] = [Math.round((oClip.w * fScale) / 4) * 4, Math.round((oClip.h * fScale) / 4) * 4]
  const oSheet = new OffscreenCanvas(w, h)
  const oPen = oSheet.getContext('2d', { willReadFrequently: true })!
  const aSteps: { at: number; step: Step | null }[] = []
  let oWas: Grey | undefined
  let fLast = -1
  try {
    for await (const oFrame of oClip.all(Math.max(0, fFrom - AIR), Math.min(fSeconds, fTo + AIR))) {
      const fAt = oFrame.timestamp
      if (fAt - fLast >= APART) {
        oFrame.draw(oPen, 0, 0, w, h)
        const oNow = greyOf(oPen.getImageData(0, 0, w, h).data, w, h)
        const aMarks = oWas && marksOf(oWas)
        aSteps.push({ at: fAt, step: oWas && aMarks ? stepOf(aMarks, follow(oWas, oNow, aMarks), w, h) : null })
        oWas = oNow
        fLast = fAt
        onProgress(Math.max(0, Math.min(1, (fAt - fFrom) / (fTo - fFrom))))
      }
      oFrame.close()
    }
  } finally {
    oClip.close()
    oSheet.width = oSheet.height = 1
  }
  return shakeFrom(aSteps)
}

// ---- What it lacks -----------------------------------------------------------------------------

export interface Lacks {
  /** As for a photo, but of several instants at once: the same is done to all of it, and its light does not come and go. */
  scan: number[]
  /** From 0 to 100. */
  calm: number
  sharpen: number
}
const LOOKS = 6
const SEEN = 192
const CLOSE = 320
/** How much each point differs from what the ones around it would say, in the zones with less detail, which is where only noise does. */
export function noiseOf(aPixels: ArrayLike<number>, w: number, h: number): number {
  const aZones: number[] = []
  const light = (x: number, y: number): number => aPixels[(y * w + x) * 4 + 1]
  const SIDE = 16
  for (let iTop = 1; iTop + SIDE < h; iTop += SIDE)
    for (let iLeft = 1; iLeft + SIDE < w; iLeft += SIDE) {
      let [fOff, fLight] = [0, 0]
      for (let y = iTop; y < iTop + SIDE; y++)
        for (let x = iLeft; x < iLeft + SIDE; x++) {
          fLight += light(x, y)
          fOff += Math.abs(light(x - 1, y - 1) - 2 * light(x, y - 1) + light(x + 1, y - 1) - 2 * light(x - 1, y) + 4 * light(x, y) - 2 * light(x + 1, y) + light(x - 1, y + 1) - 2 * light(x, y + 1) + light(x + 1, y + 1))
        }
      // Where it is burnt or black, noise cannot be seen
      if (fLight > 18 * SIDE * SIDE && fLight < 238 * SIDE * SIDE) aZones.push((Math.sqrt(Math.PI / 2) * fOff) / (6 * SIDE * SIDE))
    }
  aZones.sort((fOne, fOther) => fOne - fOther)
  return aZones.length ? aZones[Math.floor(aZones.length * 0.2)] : 0
}
export async function lacksOf(oFrom: ClipSource, fSeconds: number, { from: fFrom, to: fTo }: Take): Promise<Lacks> {
  const oClip = await MovingClip.open(oFrom, fSeconds)
  const aSeen = new Uint8ClampedArray(SEEN * SEEN * 4 * LOOKS)
  const aNoise: number[] = []
  const oSmall = new OffscreenCanvas(SEEN, SEEN).getContext('2d', { willReadFrequently: true })!
  const [iWide, iHigh] = [Math.min(CLOSE, oClip.w), Math.min(CLOSE, oClip.h)]
  const oClose = new OffscreenCanvas(iWide, iHigh).getContext('2d', { willReadFrequently: true })!
  try {
    let i = 0
    for await (const oFrame of oClip.frames(Array.from({ length: LOOKS }, (_, iLook) => fFrom + ((iLook + 0.5) / LOOKS) * (fTo - fFrom)))) {
      if (!oFrame) continue
      oFrame.draw(oSmall, 0, 0, SEEN, SEEN)
      aSeen.set(oSmall.getImageData(0, 0, SEEN, SEEN).data, SEEN * SEEN * 4 * i++)
      // Its middle, point by point
      oFrame.draw(oClose, (iWide - oClip.w) / 2, (iHigh - oClip.h) / 2, oClip.w, oClip.h)
      oFrame.close()
      aNoise.push(noiseOf(oClose.getImageData(0, 0, iWide, iHigh).data, iWide, iHigh))
    }
  } finally {
    oClip.close()
  }
  const fNoise = aNoise.sort((fOne, fOther) => fOne - fOther)[aNoise.length >> 1] ?? 0
  const iCalm = Math.round(Math.max(0, Math.min(80, (fNoise - 0.7) * 16)) / 5) * 5
  return { scan: scanOf(aSeen), calm: iCalm, sharpen: Math.round(30 - iCalm * 0.15) }
}
