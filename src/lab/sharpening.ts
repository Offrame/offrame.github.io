/* Real-ESRGAN with a few frames of a video, to know what a whole video would take. */

import { Room } from '../ai/room'
import { take } from '../ai/shelf'
import type { Picture } from '../box/talk'
import { MovingClip, readClip } from '../movie/clips'
import { RATE } from '../movie/pace'
import { fit } from './film'
import { round, trial, type Trial } from './trials'

/** The short side of what goes in, and by how much it is multiplied to fill 1080. */
export const WAYS = [
  { short: 360, times: 4, name: 'rápido' },
  { short: 540, times: 2, name: 'con más detalle' },
] as const
const SLOW_SIZE = 180
export interface Sharp {
  trial: Trial
  name: string
  before: ImageBitmap
  after: ImageBitmap
  perFrame: number
}

export const sharpen = (oFile: File, { short: iWanted, times: iTimes, name: sName }: (typeof WAYS)[number]) =>
  trial<Omit<Sharp, 'trial'>>(`Mejorar la resolución, ${sName}`, async (step) => {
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
      const aTimes = oRoom.graphics ? [0.25, 0.5, 0.75] : [0.5]
      const oLarge = fit(oFacts.w, oFacts.h, 1080)
      const oSmall = fit(oFacts.w, oFacts.h, oRoom.graphics ? iWanted : SLOW_SIZE)
      const oPen = new OffscreenCanvas(oSmall.w, oSmall.h).getContext('2d', { willReadFrequently: true })!
      oPen.imageSmoothingQuality = 'high'
      const oKnown = { motor: oRoom.engine, original: `${oFacts.w} × ${oFacts.h}`, entra: `${oSmall.w} × ${oSmall.h}`, abrirModeloSegundos: round(fOpened) }
      const aSpent: number[] = []
      let oBefore: ImageBitmap | null = null
      let oAfter: ImageBitmap | null = null
      for await (const oFrame of oClip.frames(aTimes.map((fPart) => fPart * oFacts.seconds))) {
        if (!oFrame) continue
        const iFrame = aSpent.length
        step('Mejorando', iFrame / aTimes.length, { ...oKnown, ...(iFrame && { msPorFotograma: Math.round(aSpent.at(-1)!) }) })
        oFrame.draw(oPen, 0, 0, oSmall.w, oSmall.h)
        if (iFrame === aTimes.length - 1) {
          const oWhole = new OffscreenCanvas(oLarge.w, oLarge.h)
          oFrame.draw(oWhole.getContext('2d')!, 0, 0, oLarge.w, oLarge.h)
          oBefore = oWhole.transferToImageBitmap()
        }
        oFrame.close()
        const oPicture: Picture = { ...oSmall, points: oPen.getImageData(0, 0, oSmall.w, oSmall.h).data as Uint8ClampedArray<ArrayBuffer> }
        const fStart = performance.now()
        const oOut = await oRoom.ask('sharpen', { picture: oPicture, times: iTimes }, [oPicture.points.buffer], (fDone) => step('Mejorando', (iFrame + fDone) / aTimes.length))
        aSpent.push(performance.now() - fStart)
        if (oBefore) oAfter = await createImageBitmap(new ImageData(oOut.points, oOut.w, oOut.h), { resizeWidth: oLarge.w, resizeHeight: oLarge.h, resizeQuality: 'high' })
      }
      // The first one also prepares the graphics chip
      const fFrame = Math.min(...aSpent)
      return {
        facts: { ...oKnown, msPorFotograma: Math.round(fFrame), msDelPrimero: Math.round(aSpent[0]), minutosPara20Segundos: round((fFrame * 20 * RATE) / 60000), memoriaMB: Math.round((await oRoom.ask('weigh', null)) / 1e6) },
        name: sName,
        before: oBefore!,
        after: oAfter!,
        perFrame: fFrame,
      }
    } finally {
      oClip.close()
      oRoom.close()
    }
  })
