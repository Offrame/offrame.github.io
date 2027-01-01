/// <reference lib="webworker" />
import { fill, type Pixels } from './fill'

export interface Ask {
  id: number
  pixels: Pixels
  hole: Uint8ClampedArray
  seed: number
}
export interface Answer {
  id: number
  /** Nothing when there is nowhere to copy from. */
  data?: Uint8ClampedArray | null
  failed?: string
}
declare const self: DedicatedWorkerGlobalScope
self.onmessage = ({ data: { id: iId, pixels: oPixels, hole: aHole, seed: iSeed } }: MessageEvent<Ask>) => {
  try {
    const aData = fill(oPixels, aHole, iSeed)
    self.postMessage({ id: iId, data: aData } satisfies Answer, aData ? [aData.buffer as ArrayBuffer] : [])
  } catch (oError) {
    self.postMessage({ id: iId, failed: oError instanceof Error ? oError.message : String(oError) } satisfies Answer)
  }
}
