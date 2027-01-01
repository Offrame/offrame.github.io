/* A cut while it is being made: the photo, what is taken of it so far and the steps that led to it. */

import { ref } from 'vue'
import { penOf } from '../engine/colour'
import type { Box } from '../engine/recipe'
import type { Pixels } from './find'
import type { Answer, Ask } from './worker'
// Made from the page itself and not from a file: that way the same policy that stops the page stops it too
import CutWorker from './worker?worker&inline'

const SMALL = 380
const LARGE = 1600
const MOST_STEPS = 12
export type CutWay = 'around' | 'add' | 'take'

function copyOf(oBitmap: ImageBitmap | HTMLCanvasElement, iLongest: number, bWide = false): HTMLCanvasElement {
  const fScale = Math.min(1, iLongest / Math.max(oBitmap.width, oBitmap.height))
  const oSheet = document.createElement('canvas')
  oSheet.width = Math.max(2, Math.round(oBitmap.width * fScale))
  oSheet.height = Math.max(2, Math.round(oBitmap.height * fScale))
  penOf(oSheet, bWide).drawImage(oBitmap, 0, 0, oSheet.width, oSheet.height)
  return oSheet
}
const pixelsOf = (oSheet: HTMLCanvasElement): Pixels => ({ w: oSheet.width, h: oSheet.height, data: oSheet.getContext('2d')!.getImageData(0, 0, oSheet.width, oSheet.height).data })

export class Cutting {
  readonly way = ref<CutWay>('around')
  /** Paints exactly where the finger goes, without looking for any edge. */
  readonly exact = ref(false)
  /** In points of the screen. */
  readonly size = ref(34)
  readonly busy = ref(true)
  /** How many times what is taken has changed. */
  readonly round = ref(0)
  readonly some = ref(false)
  readonly canUndo = ref(false)
  readonly canRedo = ref(false)
  /** A copy for the screen, and what is taken of it: white where it is, and nothing where it is not. */
  readonly photo: HTMLCanvasElement
  readonly taken: HTMLCanvasElement
  private oSmall: { w: number; h: number }
  private oWorker: Worker
  private mWaiting = new Map<number, (oAnswer: Answer) => void>()
  private iAsks = 0
  private aSteps: (Uint8ClampedArray | null)[] = [null]
  private iAt = 0

  /** `source` is the layer that it is taken from, when it is one of the project. */
  constructor(oBitmap: ImageBitmap, readonly picture: string, readonly source: string | undefined, bWide: boolean) {
    this.photo = copyOf(oBitmap, LARGE, bWide)
    this.taken = document.createElement('canvas')
    this.taken.width = this.photo.width
    this.taken.height = this.photo.height
    const oSmall = copyOf(this.photo, SMALL)
    this.oSmall = { w: oSmall.width, h: oSmall.height }
    this.oWorker = new CutWorker()
    this.oWorker.onmessage = ({ data: oAnswer }: MessageEvent<Answer>) => {
      this.mWaiting.get(oAnswer.id)?.(oAnswer)
      this.mWaiting.delete(oAnswer.id)
    }
    this.oWorker.onerror = (oError) => {
      for (const answer of this.mWaiting.values()) answer({ id: 0, failed: oError.message })
      this.mWaiting.clear()
    }
    // The photo of the screen has its own kind of colour; the one that is looked at has the usual one
    void this.ask({ kind: 'open', small: pixelsOf(oSmall), large: pixelsOf(bWide ? copyOf(this.photo, LARGE) : this.photo) }).then(() => (this.busy.value = false))
  }
  private ask(oAsk: DistributiveOmit<Ask, 'id'>): Promise<Answer> {
    const iId = ++this.iAsks
    return new Promise((fnDone) => {
      this.mWaiting.set(iId, fnDone)
      this.oWorker.postMessage({ ...oAsk, id: iId })
    })
  }
  private get now(): Uint8ClampedArray | null {
    return this.aSteps[this.iAt]
  }

  /** What some points of the photo, in fractions of it, go around or over, on the small copy. */
  private drawn(aPoints: number[], fSize?: number): Uint8Array {
    const { w, h } = this.oSmall
    const oSheet = document.createElement('canvas')
    oSheet.width = w
    oSheet.height = h
    const oPen = oSheet.getContext('2d', { willReadFrequently: true })!
    trace(oPen, aPoints, w, h)
    if (fSize === undefined) oPen.fill()
    else {
      oPen.lineWidth = Math.max(2, fSize * w)
      oPen.stroke()
    }
    const { data: aDots } = oPen.getImageData(0, 0, w, h)
    return Uint8Array.from({ length: w * h }, (_, i) => (aDots[i * 4 + 3] > 127 ? 1 : 0))
  }
  /** Goes around something, or over it with a brush as wide as `fSize`. */
  async go(aPoints: number[], fSize: number): Promise<string | undefined> {
    if (this.busy.value) return undefined
    if (this.exact.value && this.way.value !== 'around') return this.paint(aPoints, fSize)
    this.busy.value = true
    const oAnswer = await this.ask(this.way.value === 'around' ? { kind: 'around', inside: this.drawn(aPoints), was: this.now } : { kind: 'under', stroke: this.drawn(aPoints, fSize), was: this.now, add: this.way.value === 'add' })
    this.busy.value = false
    if (oAnswer.alpha) this.keep(oAnswer.alpha)
    return oAnswer.failed
  }
  private paint(aPoints: number[], fSize: number): undefined {
    const { width: w, height: h } = this.taken
    const oPen = this.taken.getContext('2d', { willReadFrequently: true })!
    oPen.globalCompositeOperation = this.way.value === 'add' ? 'source-over' : 'destination-out'
    trace(oPen, aPoints, w, h)
    oPen.lineWidth = Math.max(1.5, fSize * w)
    oPen.stroke()
    oPen.globalCompositeOperation = 'source-over'
    const { data: aDots } = oPen.getImageData(0, 0, w, h)
    this.keep(Uint8ClampedArray.from({ length: w * h }, (_, i) => aDots[i * 4 + 3]))
  }
  private keep(aAlpha: Uint8ClampedArray): void {
    this.aSteps = [...this.aSteps.slice(0, this.iAt + 1), aAlpha].slice(-MOST_STEPS)
    this.iAt = this.aSteps.length - 1
    this.show()
  }
  step(iWay: 1 | -1): void {
    if (this.busy.value) return
    this.iAt = Math.max(0, Math.min(this.aSteps.length - 1, this.iAt + iWay))
    this.show()
  }
  private show(): void {
    const { width: w, height: h } = this.taken
    const oDots = new ImageData(w, h)
    oDots.data.fill(255)
    let iTaken = 0
    for (let i = 0; i < w * h; i++) {
      const iValue = this.now?.[i] ?? 0
      oDots.data[i * 4 + 3] = iValue
      if (iValue > 127) iTaken++
    }
    this.taken.getContext('2d', { willReadFrequently: true })!.putImageData(oDots, 0, 0)
    this.some.value = iTaken > w * h * 0.0002
    this.canUndo.value = this.iAt > 0
    this.canRedo.value = this.iAt < this.aSteps.length - 1
    this.round.value++
  }

  /** The piece of the photo in which there is something taken, and how much of each point. */
  result(): { part: Box; sheet: HTMLCanvasElement } | null {
    const aAlpha = this.now
    const { width: w, height: h } = this.taken
    if (!aAlpha || !this.some.value) return null
    let iLeft = w
    let iTop = h
    let iRight = 0
    let iBottom = 0
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (aAlpha[y * w + x] < 10) continue
        iLeft = Math.min(iLeft, x)
        iRight = Math.max(iRight, x + 1)
        iTop = Math.min(iTop, y)
        iBottom = Math.max(iBottom, y + 1)
      }
    const oSheet = document.createElement('canvas')
    oSheet.width = iRight - iLeft
    oSheet.height = iBottom - iTop
    oSheet.getContext('2d')!.drawImage(this.taken, -iLeft, -iTop)
    return { part: { x: iLeft / w, y: iTop / h, w: (iRight - iLeft) / w, h: (iBottom - iTop) / h }, sheet: oSheet }
  }
  dispose(): void {
    this.oWorker.terminate()
    this.aSteps = [null]
    this.photo.width = this.photo.height = this.taken.width = this.taken.height = 1
  }
}
type DistributiveOmit<T, K extends string> = T extends unknown ? Omit<T, K> : never
export function trace(oPen: CanvasRenderingContext2D, aPoints: number[], w: number, h: number): void {
  oPen.lineJoin = oPen.lineCap = 'round'
  oPen.fillStyle = oPen.strokeStyle = '#fff'
  oPen.beginPath()
  for (let i = 0; i < aPoints.length; i += 2) oPen.lineTo(aPoints[i] * w, aPoints[i + 1] * h)
  if (aPoints.length === 2) oPen.lineTo(aPoints[0] * w + 0.01, aPoints[1] * h)
}
