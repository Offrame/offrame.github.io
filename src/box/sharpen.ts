/* Real-ESRGAN in its light version: a picture with more detail than it had, or at least with the detail that it believes
   there was. It works in pieces: that way a large picture needs no more memory than a small one. */

import { InferenceSession, Tensor } from '#engine'
import type { Bytes, Picture } from './talk'

/** The model multiplies by four. */
const TIMES = 4
/** The longest that a piece can be. */
const LONGEST = 320
/** What each one sees of the ones beside it, so that the joins are not noticed. */
const AROUND = 16

export class Lens {
  private constructor(private oModel: InferenceSession) {}
  static open = async (oFile: Bytes, bGraphics: boolean): Promise<Lens> => new Lens(await InferenceSession.create(oFile, { executionProviders: [bGraphics ? 'webgpu' : 'wasm'] }))

  /** Four times as large, or twice: then each point is the mean of four of the ones that it makes. */
  async sharpen({ w, h, points: aPoints }: Picture, iTimes: 2 | 4, onProgress: (fDone: number) => void): Promise<Picture> {
    const [W, H] = [w * iTimes, h * iTimes]
    const aOut = new Uint8ClampedArray(W * H * 4)
    // All of them as large as each other, and as few as possible: what they share is worked out twice
    const [iOwnW, iOwnH] = [w, h].map((iSide) => Math.ceil(iSide / Math.ceil(iSide / LONGEST)))
    const [iPieceW, iPieceH] = [iOwnW + 2 * AROUND, iOwnH + 2 * AROUND]
    const aPieces: [number, number][] = []
    for (let y = 0; y < h; y += iOwnH) for (let x = 0; x < w; x += iOwnW) aPieces.push([x, y])
    const aIn = new Float32Array(iPieceW * iPieceH * 3)
    const iStep = TIMES / iTimes
    const iMadeW = iPieceW * TIMES
    const iSheet = iMadeW * iPieceH * TIMES
    for (const [i, [iLeft, iTop]] of aPieces.entries()) {
      // Beyond the edge of the picture, its last point again
      for (let y = 0; y < iPieceH; y++) {
        const iRow = Math.max(0, Math.min(h - 1, iTop - AROUND + y)) * w
        for (let x = 0; x < iPieceW; x++) {
          const iFrom = (iRow + Math.max(0, Math.min(w - 1, iLeft - AROUND + x))) * 4
          for (let c = 0; c < 3; c++) aIn[(c * iPieceH + y) * iPieceW + x] = aPoints[iFrom + c] / 255
        }
      }
      const oIn = new Tensor('float32', aIn, [1, 3, iPieceH, iPieceW])
      const { output: oMade } = await this.oModel.run({ input: oIn })
      const aMade = (await oMade.getData()) as Float32Array
      const iWide = Math.min(iOwnW, w - iLeft) * iTimes
      const iHigh = Math.min(iOwnH, h - iTop) * iTimes
      for (let y = 0; y < iHigh; y++)
        for (let x = 0; x < iWide; x++) {
          const iTo = ((iTop * iTimes + y) * W + iLeft * iTimes + x) * 4
          for (let c = 0; c < 3; c++) {
            let fSum = 0
            for (let b = 0; b < iStep; b++) for (let a = 0; a < iStep; a++) fSum += aMade[c * iSheet + (AROUND * TIMES + y * iStep + b) * iMadeW + AROUND * TIMES + x * iStep + a]
            aOut[iTo + c] = (fSum / (iStep * iStep)) * 255
          }
          aOut[iTo + 3] = 255
        }
      oMade.dispose()
      oIn.dispose()
      onProgress((i + 1) / aPieces.length)
    }
    return { w: W, h: H, points: aOut }
  }
}
