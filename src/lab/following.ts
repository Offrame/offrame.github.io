/* EdgeTAM with a video: what is pointed at in the first frame is followed until the end, and with that
   the background goes away or the camera goes after it. */

import { Room } from '../ai/room'
import { take } from '../ai/shelf'
import type { Mask, Picture, Point } from '../box/talk'
import { MovingClip, readClip, type ClipFacts } from '../movie/clips'
import { RATE } from '../movie/pace'
import { film, fit, type Pen } from './film'
import { round, trial, type Step, type Trial } from './trials'

const SEEN = 1024
const DRAWN = 256
/** It is followed for this long at the most: enough to see how it goes. */
const LONGEST = 10
/** Without the graphics chip each frame takes seconds: a few are enough to know. */
const SLOW_FRAMES = 6

export interface Followed {
  trial: Trial
  cut: Blob
  chase: Blob
  perFrame: number
}

/** The mask as a picture, to be used as a stencil. */
function stencil({ points: aPoints }: Mask): OffscreenCanvas {
  const oCanvas = new OffscreenCanvas(DRAWN, DRAWN)
  const oImage = new ImageData(DRAWN, DRAWN)
  for (let i = 0; i < aPoints.length; i++) oImage.data[i * 4 + 3] = aPoints[i]
  oCanvas.getContext('2d')!.putImageData(oImage, 0, 0)
  return oCanvas
}
interface Place {
  x: number
  y: number
  /** How much of the height it takes. */
  tall: number
  wide: number
}
function placeOf({ points: aPoints, there: bThere }: Mask): Place | null {
  let [iSum, fX, fY, iTop, iLow, iLeft, iRight] = [0, 0, 0, DRAWN, 0, DRAWN, 0]
  for (let y = 0; y < DRAWN; y++)
    for (let x = 0; x < DRAWN; x++) {
      if (aPoints[y * DRAWN + x] < 128) continue
      iSum++
      fX += x
      fY += y
      iTop = Math.min(iTop, y)
      iLow = Math.max(iLow, y)
      iLeft = Math.min(iLeft, x)
      iRight = Math.max(iRight, x)
    }
  return bThere && iSum > 12 ? { x: fX / iSum / DRAWN, y: fY / iSum / DRAWN, tall: (iLow - iTop + 1) / DRAWN, wide: (iRight - iLeft + 1) / DRAWN } : null
}
/** A camera that does not shake: each instant looks at half a second before and after. */
export function steady(aPlaces: (Place | null)[]): Place[] {
  const aSure: Place[] = []
  let oLast = aPlaces.find((oPlace) => oPlace) ?? { x: 0.5, y: 0.5, tall: 1, wide: 1 }
  for (const oPlace of aPlaces) aSure.push((oLast = oPlace ?? oLast))
  const REACH = 15
  return aSure.map((_, i) => {
    const oMean: Place = { x: 0, y: 0, tall: 0, wide: 0 }
    let fSum = 0
    for (let j = Math.max(0, i - REACH); j <= Math.min(aSure.length - 1, i + REACH); j++) {
      const fWeight = Math.exp(-((j - i) ** 2) / (2 * 7 ** 2))
      fSum += fWeight
      for (const s of ['x', 'y', 'tall', 'wide'] as const) oMean[s] += aSure[j][s] * fWeight
    }
    for (const s of ['x', 'y', 'tall', 'wide'] as const) oMean[s] /= fSum
    return oMean
  })
}

export class Follower {
  private oEye = new OffscreenCanvas(SEEN, SEEN).getContext('2d', { willReadFrequently: true })!
  private fOpen = 0
  private constructor(private oRoom: Room, private oFile: File, readonly facts: ClipFacts, readonly first: ImageBitmap) {}

  static async open(oFile: File, step: Step): Promise<Follower> {
    step('Leyendo el vídeo')
    const oFacts = await readClip(oFile)
    const oClip = await MovingClip.open(oFile, oFacts.seconds)
    let oFirst: ImageBitmap | null = null
    try {
      for await (const oFrame of oClip.frames([0])) {
        if (!oFrame) continue
        const oSize = fit(oFacts.w, oFacts.h, 1080)
        const oCanvas = new OffscreenCanvas(oSize.w, oSize.h)
        oFrame.draw(oCanvas.getContext('2d')!, 0, 0, oSize.w, oSize.h)
        oFrame.close()
        oFirst = oCanvas.transferToImageBitmap()
      }
    } finally {
      oClip.close()
    }
    if (!oFirst) throw new Error('No se ha podido ver este vídeo.')
    step('Abriendo el modelo')
    const fStart = performance.now()
    const oRoom = await Room.openBest()
    try {
      const [see, remember, draw, keep] = await take('follow')
      await oRoom.ask('learnToFollow', { see, remember, draw, keep }, [see.buffer, remember.buffer, draw.buffer, keep.buffer])
      const oOwn = new Follower(oRoom, oFile, oFacts, oFirst)
      oOwn.fOpen = (performance.now() - fStart) / 1000
      return oOwn
    } catch (oError) {
      oRoom.close()
      throw oError
    }
  }
  get engine(): string {
    return this.oRoom.engine
  }
  get opened(): number {
    return this.fOpen
  }
  private look(draw: (oPen: Pen) => void): Picture {
    draw(this.oEye)
    return { w: SEEN, h: SEEN, points: this.oEye.getImageData(0, 0, SEEN, SEEN).data as Uint8ClampedArray<ArrayBuffer> }
  }
  private bSeen = false
  async point(aPoints: Point[]): Promise<{ mask: Mask; spent: number }> {
    const oPicture = this.bSeen ? null : this.look((oPen) => oPen.drawImage(this.first, 0, 0, SEEN, SEEN))
    const fStart = performance.now()
    const oMask = await this.oRoom.ask('point', { picture: oPicture, points: aPoints }, oPicture ? [oPicture.points.buffer] : [])
    this.bSeen = true
    return { mask: oMask, spent: (performance.now() - fStart) / 1000 }
  }

  /** From the first frame, already pointed at, to the last one. */
  follow = (oFirst: Mask, iPoints: number) =>
    trial('Seguir', async (step) => {
      const { oRoom, oFile, facts: oFacts } = this
      const fSeconds = Math.min(LONGEST, oFacts.seconds)
      const iAll = oRoom.graphics ? Math.round(fSeconds * RATE) : SLOW_FRAMES
      const aMasks = [oFirst]
      const aSpent: number[] = []
      const oClip = await MovingClip.open(oFile, oFacts.seconds)
      const fStart = performance.now()
      try {
        for await (const oFrame of oClip.frames(Array.from({ length: iAll - 1 }, (_, i) => (i + 1) / RATE))) {
          if (!oFrame) continue
          const oPicture = this.look((oPen) => oFrame.draw(oPen, 0, 0, SEEN, SEEN))
          oFrame.close()
          const fAsk = performance.now()
          aMasks.push(await oRoom.ask('follow', { picture: oPicture }, [oPicture.points.buffer]))
          aSpent.push(performance.now() - fAsk)
          step('Siguiéndolo', aMasks.length / iAll)
        }
      } finally {
        oClip.close()
      }
      const fSpent = (performance.now() - fStart) / 1000
      // The first ones also prepare the graphics chip
      const aUsual = aSpent.slice(3).sort((a, b) => a - b)
      const fUsual = aUsual[aUsual.length >> 1] ?? aSpent.at(-1) ?? 0
      const aPlaces = aMasks.map(placeOf)
      const { cut: oCut, chase: oChase, spent: fFilm } = await this.show(aMasks, aPlaces, step)
      return {
        facts: {
          motor: oRoom.engine,
          original: `${oFacts.w} × ${oFacts.h}`,
          toques: iPoints,
          fotogramas: aMasks.length,
          abrirModeloSegundos: round(this.fOpen),
          msPorFotograma: Math.round(fUsual),
          msDelPrimero: Math.round(aSpent[0] ?? 0),
          msPeor: Math.round(aUsual.at(-1) ?? 0),
          totalSegundos: round(fSpent),
          minutosPorMinutoDeVideo: round((fSpent / aMasks.length) * RATE),
          perdido: aPlaces.filter((oPlace) => !oPlace).length,
          montarSegundos: round(fFilm),
        },
        cut: oCut,
        chase: oChase,
        perFrame: fUsual,
      }
    })

  private async show(aMasks: Mask[], aPlaces: (Place | null)[], step: Step): Promise<{ cut: Blob; chase: Blob; spent: number }> {
    const { oFile, facts: oFacts } = this
    const oSize = fit(oFacts.w, oFacts.h, 1080)
    const fSeconds = aMasks.length / RATE
    const oScrap = new OffscreenCanvas(oSize.w, oSize.h)
    const oScissors = oScrap.getContext('2d')!
    const fStart = performance.now()
    const { blob: oCut } = await film(
      [
        {
          file: oFile,
          seconds: fSeconds,
          paint: (oPen, oFrame, _, iFrame) => {
            oScissors.globalCompositeOperation = 'copy'
            oScissors.imageSmoothingQuality = 'high'
            oScissors.drawImage(stencil(aMasks[Math.min(iFrame, aMasks.length - 1)]), 0, 0, oSize.w, oSize.h)
            oScissors.globalCompositeOperation = 'source-in'
            oFrame.draw(oScissors, 0, 0, oSize.w, oSize.h)
            oPen.fillStyle = '#ff4fa8'
            oPen.fillRect(0, 0, oSize.w, oSize.h)
            oPen.drawImage(oScrap, 0, 0)
          },
        },
      ],
      oSize,
      (fDone) => step('Montando el recorte', fDone),
    )
    const aCamera = steady(aPlaces)
    const { blob: oChase } = await film(
      [
        {
          file: oFile,
          seconds: fSeconds,
          paint: (oPen, oFrame, _, iFrame) => {
            const { x, y, tall, wide } = aCamera[Math.min(iFrame, aCamera.length - 1)]
            // It takes some two thirds of the picture, and never more than three times as large
            const fPart = Math.min(1, Math.max(1 / 3, Math.max(tall, wide) * 1.5))
            const [w, h] = [oSize.w / fPart, oSize.h / fPart]
            oFrame.draw(oPen, Math.min(0, Math.max(oSize.w - w, oSize.w / 2 - x * w)), Math.min(0, Math.max(oSize.h - h, oSize.h / 2 - y * h)), w, h)
          },
        },
      ],
      oSize,
      (fDone) => step('Montando el seguimiento', fDone),
    )
    return { cut: oCut, chase: oChase, spent: (performance.now() - fStart) / 1000 }
  }
  close(): void {
    this.first.close()
    this.oRoom.close()
  }
}
