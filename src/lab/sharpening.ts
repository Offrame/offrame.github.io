/* Real-ESRGAN with a few frames of a video, in two sizes, to know what a whole video would take. */

import { Room } from '../ai/room'
import { take } from '../ai/shelf'
import type { Picture } from '../box/talk'
import { MovingClip, readClip } from '../movie/clips'
import { RATE } from '../movie/pace'
import { fit } from './film'
import { round, trial, type Trial } from './trials'

/** The short side of what goes in. It comes out four times as large, and stays in 1080. */
const SIZES = [360, 540]
const SLOW_SIZE = 180
export interface Sharp {
  trial: Trial
  before: ImageBitmap
  after: ImageBitmap
  perFrame: number
}

export const sharpen = (oFile: File) =>
  trial('Mejorar la resolución', async (step) => {
    step('Leyendo el vídeo')
    const oFacts = await readClip(oFile)
    const fOpen = performance.now()
    step('Abriendo el modelo')
    const oRoom = await Room.openBest()
    const oClip = await MovingClip.open(oFile, oFacts.seconds)
    try {
      const [oModel] = await take('sharpen')
      await oRoom.ask('learnToSharpen', { sharpen: oModel }, [oModel.buffer])
      const fOpened = (performance.now() - fOpen) / 1000
      const aSizes = oRoom.graphics ? SIZES : [SLOW_SIZE]
      const aTimes = oRoom.graphics ? [0.2, 0.4, 0.6, 0.8] : [0.5]
      const mSpent: Record<string, number> = {}
      const oLarge = fit(oFacts.w, oFacts.h, 1080)
      let oBefore: ImageBitmap | null = null
      let oAfter: ImageBitmap | null = null
      for (const [iSize, iShort] of aSizes.entries()) {
        const oSmall = fit(oFacts.w, oFacts.h, iShort)
        const oPen = new OffscreenCanvas(oSmall.w, oSmall.h).getContext('2d', { willReadFrequently: true })!
        oPen.imageSmoothingQuality = 'high'
        const aSpent: number[] = []
        for await (const oFrame of oClip.frames(aTimes.map((fPart) => fPart * oFacts.seconds))) {
          if (!oFrame) continue
          const bLast = iSize === aSizes.length - 1 && aSpent.length === aTimes.length - 1
          const oDoing = `Mejorando a partir de ${iShort}p`
          step(oDoing, aSpent.length / aTimes.length)
          oFrame.draw(oPen, 0, 0, oSmall.w, oSmall.h)
          if (bLast) {
            const oWhole = new OffscreenCanvas(oLarge.w, oLarge.h)
            oFrame.draw(oWhole.getContext('2d')!, 0, 0, oLarge.w, oLarge.h)
            oBefore = oWhole.transferToImageBitmap()
          }
          oFrame.close()
          const oPicture: Picture = { ...oSmall, points: oPen.getImageData(0, 0, oSmall.w, oSmall.h).data as Uint8ClampedArray<ArrayBuffer> }
          const fStart = performance.now()
          const oOut = await oRoom.ask('sharpen', { picture: oPicture }, [oPicture.points.buffer])
          aSpent.push(performance.now() - fStart)
          if (bLast) oAfter = await createImageBitmap(new ImageData(oOut.points, oOut.w, oOut.h), { resizeWidth: oLarge.w, resizeHeight: oLarge.h, resizeQuality: 'high' })
        }
        // The first one also prepares the graphics chip
        mSpent[`msPorFotograma${iShort}p`] = Math.round(aSpent.slice(1).reduce((fSum, fOne) => fSum + fOne, 0) / Math.max(1, aSpent.length - 1) || aSpent[0])
      }
      const fFrame = Object.values(mSpent).at(-1)!
      return {
        facts: { motor: oRoom.engine, original: `${oFacts.w} × ${oFacts.h}`, abrirModeloSegundos: round(fOpened), ...mSpent, minutosPara20Segundos: round((fFrame * 20 * RATE) / 60000) },
        before: oBefore!,
        after: oAfter!,
        perFrame: fFrame,
      }
    } finally {
      oClip.close()
      oRoom.close()
    }
  })
