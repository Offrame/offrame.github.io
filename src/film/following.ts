/* Following something in a video: it is pointed at in the frame that is being seen, and from there it is looked for until the end
   and back to the beginning. What comes out is its shape at each instant, as a small video of its own, and where it has been. */

import { CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'
import { ref, shallowRef } from 'vue'
import { canUseGraphics, Room } from '../ai/room'
import { bring, stillToCome, take } from '../ai/shelf'
import type { ModelId } from '../ai/models'
import type { Mask, Picture, Point } from '../box/talk'
import { Bundle } from '../movie/bundle'
import { MovingClip, type ClipSource } from '../movie/clips'
import { SURE } from './strip'
import { EACH, trackOf, whereIn, type Where } from './figure'

/** What is pointed at is looked at in this size, and then it is followed in a smaller one. */
const POINTED = 1024
export const PACES = [
  { side: 512, name: 'Rápido' },
  { side: 768, name: 'Fino' },
] as const
/** Of the video with its shape. */
const SHAPE = 256
/** Longest side of the frame that is pointed at. */
const SEEN = 1440
/** Frames that wait for their turn when it is followed backwards. */
const WAITING = 32
const models = (): ModelId[] => [...(canUseGraphics() ? (['graphics'] as const) : []), 'processor', 'follow']
export const followToCome = (): Promise<number> => stillToCome(models())

export interface Stretch {
  from: number
  to: number
  /** What is being seen, in seconds of the video. */
  at: number
}
export class Following {
  readonly points = ref<Point[]>([])
  readonly mask = shallowRef<Mask | null>(null)
  readonly wanted = ref(true)
  /** Something is being worked out, which cannot be hurried. */
  readonly busy = ref(false)
  readonly doing = ref<{ what: string; done: number; left?: number } | null>(null)
  readonly stop = new AbortController()
  private oEye = new OffscreenCanvas(POINTED, POINTED).getContext('2d', { willReadFrequently: true })!
  private bLooked = false
  private constructor(readonly id: string, readonly first: ImageBitmap, private oFrom: ClipSource, private fSeconds: number, private oStretch: Stretch, private iAt: number, private oRoom: Room) {}

  static async open(sId: string, oFrom: ClipSource, fSeconds: number, oStretch: Stretch, tell: (sWhat: string, fDone?: number) => void): Promise<Following> {
    await navigator.storage?.persist?.()
    if (await followToCome()) await bring(models(), (fDone) => tell('Descargando', fDone))
    tell('Preparando')
    // Everything is known thirty times a second, counting from the beginning of what is used
    const iAt = Math.max(0, Math.round((oStretch.at - oStretch.from) * EACH))
    const oClip = await MovingClip.open(oFrom, fSeconds)
    let oFirst: ImageBitmap | null = null
    try {
      for await (const oFrame of oClip.frames([oStretch.from + iAt / EACH + SURE])) {
        if (!oFrame) continue
        const fScale = Math.min(1, SEEN / Math.max(oClip.w, oClip.h))
        const oSheet = new OffscreenCanvas(Math.round(oClip.w * fScale), Math.round(oClip.h * fScale))
        oFrame.draw(oSheet.getContext('2d')!, 0, 0, oSheet.width, oSheet.height)
        oFrame.close()
        oFirst = await createImageBitmap(oSheet)
        oSheet.width = oSheet.height = 1
      }
    } finally {
      oClip.close()
    }
    if (!oFirst) throw new Error('No se ha podido ver este vídeo.')
    const oRoom = await Room.openBest()
    try {
      const [places, see, remember, draw, keep] = await take('follow')
      await oRoom.ask('learnToFollow', { places, see, remember, draw, keep }, [places.buffer, see.buffer, remember.buffer, draw.buffer, keep.buffer])
    } catch (oError) {
      oRoom.close()
      throw oError
    }
    return new Following(sId, oFirst, oFrom, fSeconds, oStretch, iAt, oRoom)
  }

  private look(iSide: number, draw: (oPen: OffscreenCanvasRenderingContext2D) => void): Picture {
    const { canvas: oCanvas } = this.oEye
    if (oCanvas.width !== iSide) oCanvas.width = oCanvas.height = iSide
    this.oEye.imageSmoothingQuality = 'high'
    draw(this.oEye)
    return { w: iSide, h: iSide, points: this.oEye.getImageData(0, 0, iSide, iSide).data as Uint8ClampedArray<ArrayBuffer> }
  }
  /** In fractions of the frame. */
  async touch(x: number, y: number): Promise<void> {
    if (this.busy.value) return
    this.points.value = [...this.points.value, { x, y, wanted: this.wanted.value || !this.points.value.length }]
    await this.ask()
  }
  async untouch(): Promise<void> {
    if (this.busy.value) return
    this.points.value = this.points.value.slice(0, -1)
    await this.ask()
  }
  private async ask(): Promise<void> {
    if (!this.points.value.length) return void (this.mask.value = null)
    this.busy.value = true
    try {
      const oPicture = this.bLooked ? null : this.look(POINTED, (oPen) => oPen.drawImage(this.first, 0, 0, POINTED, POINTED))
      this.mask.value = await this.oRoom.ask('point', { picture: oPicture, points: this.points.value.map((oPoint) => ({ ...oPoint })) }, oPicture ? [oPicture.points.buffer] : [])
      this.bLooked = true
    } finally {
      this.busy.value = false
    }
  }

  /** All of it, with the shape at each instant as a video. */
  async follow(iSide: number): Promise<{ blob: Blob; track: number[]; from: number }> {
    const { oStretch: { from: fFrom, to: fTo }, iAt, oRoom } = this
    const oFirst = this.mask.value!
    const iAll = Math.max(iAt + 1, Math.ceil((fTo - fFrom) * EACH) + 1)
    const aShapes: (Mask | undefined)[] = Array(iAll)
    aShapes[iAt] = oFirst
    let iDone = 1
    const fStart = performance.now()
    this.doing.value = { what: 'Siguiéndolo', done: 0 }
    const oClip = await MovingClip.open(this.oFrom, this.fSeconds)
    const next = async (i: number, oPicture: Picture): Promise<void> => {
      this.stop.signal.throwIfAborted()
      aShapes[i] = await oRoom.ask('follow', { picture: oPicture, measure: false }, [oPicture.points.buffer])
      iDone++
      const fEach = (performance.now() - fStart) / 1000 / (iDone - 1)
      this.doing.value = { what: 'Siguiéndolo', done: iDone / iAll, ...(iDone > 6 && { left: fEach * (iAll - iDone) }) }
    }
    const begin = async (): Promise<void> => {
      const oPicture = this.look(iSide, (oPen) => oPen.drawImage(this.first, 0, 0, iSide, iSide))
      await oRoom.ask('begin', { picture: oPicture }, [oPicture.points.buffer])
    }
    const timeOf = (i: number): number => Math.min(this.fSeconds - 0.001, fFrom + i / EACH + SURE)
    try {
      if (iAt < iAll - 1) {
        await begin()
        let i = iAt + 1
        for await (const oFrame of oClip.frames(Array.from({ length: iAll - 1 - iAt }, (_, k) => timeOf(iAt + 1 + k)))) {
          if (oFrame) {
            const oPicture = this.look(iSide, (oPen) => oFrame.draw(oPen, 0, 0, iSide, iSide))
            oFrame.close()
            await next(i, oPicture)
          }
          i++
        }
      }
      if (iAt > 0) {
        await begin()
        // A video is only read forwards: some at a time, and from the last one of them to the first
        for (let iEnd = iAt; iEnd > 0; iEnd -= WAITING) {
          const iStart = Math.max(0, iEnd - WAITING)
          const aWaiting: (Picture | null)[] = []
          for await (const oFrame of oClip.frames(Array.from({ length: iEnd - iStart }, (_, k) => timeOf(iStart + k)))) {
            aWaiting.push(oFrame && this.look(iSide, (oPen) => oFrame.draw(oPen, 0, 0, iSide, iSide)))
            oFrame?.close()
          }
          for (let k = aWaiting.length - 1; k >= 0; k--) if (aWaiting[k]) await next(iStart + k, aWaiting[k]!)
        }
      }
    } finally {
      oClip.close()
    }
    this.doing.value = { what: 'Guardando su forma', done: 1 }
    const aWhere: (Where | null)[] = aShapes.map((oShape) => (oShape?.there ? whereIn(oShape.points, oShape.side) : null))
    return { blob: await this.film(aShapes), track: trackOf(aWhere), from: fFrom }
  }
  private async film(aShapes: (Mask | undefined)[]): Promise<Blob> {
    const sCodec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: SHAPE, height: SHAPE })
    if (!sCodec) throw new Error('Este navegador no puede guardar lo que se ha seguido.')
    const oBundle = new Bundle()
    const oOutput = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: oBundle.target })
    const oSheet = new OffscreenCanvas(SHAPE, SHAPE)
    const oPen = oSheet.getContext('2d', { alpha: false })!
    oPen.imageSmoothingQuality = 'high'
    const oSource = new CanvasSource(oSheet, { codec: sCodec, quality: QUALITY_HIGH, keyFrameInterval: 1 })
    oOutput.addVideoTrack(oSource, { frameRate: EACH })
    await oOutput.start()
    try {
      for (const [i, oShape] of aShapes.entries()) {
        oPen.fillStyle = '#000'
        oPen.fillRect(0, 0, SHAPE, SHAPE)
        if (oShape?.there) {
          const oImage = new ImageData(oShape.side, oShape.side)
          oShape.points.forEach((iHow, iPoint) => oImage.data.set([iHow, iHow, iHow, 255], iPoint * 4))
          const oSmall = new OffscreenCanvas(oShape.side, oShape.side)
          oSmall.getContext('2d')!.putImageData(oImage, 0, 0)
          oPen.drawImage(oSmall, 0, 0, SHAPE, SHAPE)
        }
        await oSource.add(i / EACH, 1 / EACH)
      }
      oSource.close()
      await oOutput.finalize()
    } catch (oError) {
      if (oOutput.state !== 'finalized') await oOutput.cancel().catch(() => {})
      throw oError
    }
    return oBundle.file('video/mp4')
  }
  /** With the room goes everything that it had in memory. */
  close(): void {
    this.stop.abort()
    this.oRoom.close()
    this.first.close()
  }
}
