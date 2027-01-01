/* A whole video with more resolution, frame by frame, and how long it takes. */

import { Room } from '../ai/room'
import { take } from '../ai/shelf'
import type { Picture } from '../box/talk'
import { MovingClip, readClip } from '../movie/clips'
import { RATE } from '../movie/pace'
import { film, fit, type Pen } from './film'
import { round, trial, type Trial } from './trials'

/** The short side of what goes in. What comes out is twice as large. */
export const WAYS = [
  { short: 360, name: 'rápido' },
  { short: 540, name: 'con más detalle' },
] as const
const TIMES = 2
/** The most that is done of a video, in seconds, and the most that the person waits for it. */
const LONGEST = 20
const PATIENCE = 100
/** From these places of the video it learns how it is, and with them it measures how long each frame is going to take. */
const PLACES = [0.1, 0.3, 0.5, 0.7, 0.9]

export interface Sharp {
  trial: Trial
  name: string
  before: ImageBitmap
  after: ImageBitmap
  movie: Blob
  seconds: number
  spent: number
}

export const sharpen = (oFile: File, { short: iShort, name: sName }: (typeof WAYS)[number]) =>
  trial<Omit<Sharp, 'trial'>>(`Mejorar la resolución, ${sName}`, async (step) => {
    step('Leyendo el vídeo')
    const oFacts = await readClip(oFile)
    const fOpen = performance.now()
    step('Abriendo el modelo')
    const oRoom = await Room.openChip()
    try {
      const [oModel] = await take('sharpen')
      await oRoom.ask('learnToSharpen', { sharpen: oModel }, [oModel.buffer])
      const fOpened = (performance.now() - fOpen) / 1000
      const oSmall = fit(oFacts.w, oFacts.h, iShort)
      const oLarge = { w: oSmall.w * TIMES, h: oSmall.h * TIMES }
      const oKnown = { motor: oRoom.engine, original: `${oFacts.w} × ${oFacts.h}`, entra: `${oSmall.w} × ${oSmall.h}`, sale: `${oLarge.w} × ${oLarge.h}`, abrirModeloSegundos: round(fOpened) }
      const oPen = new OffscreenCanvas(oSmall.w, oSmall.h).getContext('2d', { willReadFrequently: true })!
      oPen.imageSmoothingQuality = 'high'
      const look = (draw: (oPen: Pen) => void): Picture => {
        draw(oPen)
        return { ...oSmall, points: oPen.getImageData(0, 0, oSmall.w, oSmall.h).data as Uint8ClampedArray<ArrayBuffer> }
      }
      const improve = async (oPicture: Picture): Promise<ImageData> => {
        const { points: aPoints, w, h } = await oRoom.ask('sharpen', { picture: oPicture }, [oPicture.points.buffer])
        return new ImageData(aPoints, w, h)
      }

      step('Mirando cómo es el vídeo', 0, oKnown)
      const aSamples: Picture[] = []
      let oBefore: ImageBitmap | null = null
      const oClip = await MovingClip.open(oFile, oFacts.seconds)
      try {
        for await (const oFrame of oClip.frames(PLACES.map((fPart) => fPart * oFacts.seconds))) {
          if (!oFrame) continue
          aSamples.push(look((oPen) => oFrame.draw(oPen, 0, 0, oSmall.w, oSmall.h)))
          if (aSamples.length === 3 || !oBefore) {
            oBefore?.close()
            const oWhole = new OffscreenCanvas(oLarge.w, oLarge.h)
            oFrame.draw(oWhole.getContext('2d')!, 0, 0, oLarge.w, oLarge.h)
            oBefore = oWhole.transferToImageBitmap()
          }
          oFrame.close()
        }
      } finally {
        oClip.close()
      }
      if (!oBefore) throw new Error('No se ha podido ver este vídeo.')
      const oKept = aSamples[2] ?? aSamples[0]
      await oRoom.ask('getUsedTo', { pictures: aSamples })
      step('Midiendo cuánto va a tardar')
      const aFirst: number[] = []
      let oAfter: ImageBitmap | null = null
      for (let i = 0; i < 4; i++) {
        const fStart = performance.now()
        const oImage = await improve({ ...oKept, points: oKept.points.slice() })
        aFirst.push(performance.now() - fStart)
        oAfter ??= await createImageBitmap(oImage)
        // The first one also prepares the chip. Where there is none, one is enough to know
        if (aFirst[i] > 4000) break
      }
      const fGuess = Math.min(...aFirst)
      const fSeconds = Math.max(1 / 3, Math.min(LONGEST, oFacts.seconds, (PATIENCE * 1000) / fGuess / RATE))

      const aSpent: number[] = []
      const fStart = performance.now()
      const { blob: oMovie } = await film(
        [
          {
            file: oFile,
            seconds: fSeconds,
            paint: async (oOut, oFrame) => {
              const fAsk = performance.now()
              const oImage = await improve(look((oPen) => oFrame.draw(oPen, 0, 0, oSmall.w, oSmall.h)))
              aSpent.push(performance.now() - fAsk)
              oOut.putImageData(oImage, 0, 0)
              if (aSpent.length % 60 === 0) step('Mejorando el vídeo', aSpent.length / (fSeconds * RATE), { fotogramas: aSpent.length, msPorFotograma: Math.round(aSpent.at(-1)!) })
            },
          },
        ],
        oLarge,
        (fDone) => step('Mejorando el vídeo', fDone),
      )
      const fSpent = (performance.now() - fStart) / 1000
      const aOrder = [...aSpent].sort((a, b) => a - b)
      return {
        facts: {
          ...oKnown,
          fotogramas: aSpent.length,
          msPorFotograma: Math.round(aOrder[aOrder.length >> 1]),
          msPeor: Math.round(aOrder.at(-1)!),
          msDelPrimero: Math.round(aFirst[0]),
          duraSegundos: round(fSeconds),
          enTotalSegundos: round(fSpent),
          segundosPara20DeVideo: Math.round((fSpent / aSpent.length) * 20 * RATE),
          pesaMB: round(oMovie.size / 1e6),
          memoriaMB: Math.round((await oRoom.ask('weigh', null)) / 1e6),
        },
        name: sName,
        before: oBefore,
        after: oAfter!,
        movie: oMovie,
        seconds: fSeconds,
        spent: fSpent,
      }
    } finally {
      oRoom.close()
    }
  })
