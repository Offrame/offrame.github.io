/* What goes to the graphics chip and what comes back from it, in numbers of half the size. */

import { Tensor } from '#engine'
import { fromHalf, toHalf } from './half-numbers'

type Halves = Uint16Array<ArrayBuffer>
const Native = (globalThis as { Float16Array?: new (oBuffer: ArrayBuffer) => ArrayBufferView }).Float16Array
export const halfTensor = (aHalves: Halves, aSize: number[]): Tensor => new Tensor('float16', (Native ? new Native(aHalves.buffer) : aHalves) as unknown as Uint16Array, aSize)
export const halvesOf = (oTensor: Tensor): Halves => {
  const aData = oTensor.data as unknown as Uint16Array<ArrayBuffer>
  return new Uint16Array(aData.buffer, aData.byteOffset, aData.byteLength / 2)
}

/** What each value of a screen, from 0 to 255, is from 0 to 1. */
const LIGHT = Uint16Array.from({ length: 256 }, (_, i) => toHalf(i / 255))
/** Red, green and blue each on its own sheet. */
export function sheets(aPoints: Uint8ClampedArray): Halves {
  const iSize = aPoints.length / 4
  const aOut = new Uint16Array(iSize * 3)
  for (let i = 0; i < iSize; i++) {
    aOut[i] = LIGHT[aPoints[i * 4]]
    aOut[iSize + i] = LIGHT[aPoints[i * 4 + 1]]
    aOut[iSize * 2 + i] = LIGHT[aPoints[i * 4 + 2]]
  }
  return aOut
}
let aSure: Uint8Array | null = null
/** From what the model believes to how much of a square is part of it, from 0 to 255. */
export function covered(aHalves: Halves): Uint8Array<ArrayBuffer> {
  aSure ??= Uint8Array.from({ length: 65536 }, (_, i) => Math.round(255 / (1 + Math.exp(-fromHalf(i)))))
  const aOut = new Uint8Array(aHalves.length)
  for (let i = 0; i < aOut.length; i++) aOut[i] = aSure[aHalves[i]]
  return aOut
}
