/* Real-ESRGAN in its light version: a picture four times as wide and as high, with the detail that it believes there was. */

import { InferenceSession, Tensor } from '#engine'
import type { Bytes, Picture } from './talk'

export const TIMES = 4

export class Lens {
  private constructor(private oModel: InferenceSession) {}
  static open = async (oFile: Bytes, bGraphics: boolean): Promise<Lens> => new Lens(await InferenceSession.create(oFile, { executionProviders: [bGraphics ? 'webgpu' : 'wasm'] }))

  async sharpen({ w, h, points: aPoints }: Picture): Promise<Picture> {
    const iSize = w * h
    const aIn = new Float32Array(iSize * 3)
    for (let i = 0; i < iSize; i++) for (let c = 0; c < 3; c++) aIn[iSize * c + i] = aPoints[i * 4 + c] / 255
    const { output: oOut } = await this.oModel.run({ input: new Tensor('float32', aIn, [1, 3, h, w]) })
    const aOut = (await oOut.getData()) as Float32Array
    const iLarge = iSize * TIMES * TIMES
    const aLarge = new Uint8ClampedArray(iLarge * 4)
    for (let i = 0; i < iLarge; i++) {
      aLarge[i * 4] = aOut[i] * 255
      aLarge[i * 4 + 1] = aOut[iLarge + i] * 255
      aLarge[i * 4 + 2] = aOut[iLarge * 2 + i] * 255
      aLarge[i * 4 + 3] = 255
    }
    oOut.dispose()
    return { w: w * TIMES, h: h * TIMES, points: aLarge }
  }
}
