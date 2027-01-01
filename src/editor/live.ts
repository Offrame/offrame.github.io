/* What a finger leaves while it is still on the glass. Painting all of it again with each move, and handing a whole
   screen to the chip, is what a phone notices: here only the piece that changed is painted. When nothing is above it,
   it goes on a clear sheet over the screen, and the chip has nothing to do until the finger is lifted. */

import { penOf } from '../engine/colour'
import type { Box } from '../engine/recipe'
import type { Renderer } from '../engine/renderer'
import type { Tone } from '../engine/tone'
import type { Layer } from '../project/model'

/** From the units of what is being drawn to other ones: two sides and a corner. */
export type Grid = [number, number, number, number, number, number]
type Pen = OffscreenCanvasRenderingContext2D

/** The whole dots that a box takes up, with some to spare for its edges, or nothing if it falls outside. */
export function dotsUnder({ x, y, w, h }: Box, [a, b, c, d, e, f]: Grid, iWide: number, iHigh: number): Box | null {
  const aAcross = [x, x + w].flatMap((fX) => [y, y + h].map((fY) => a * fX + c * fY + e))
  const aDown = [x, x + w].flatMap((fX) => [y, y + h].map((fY) => b * fX + d * fY + f))
  const iLeft = Math.max(0, Math.floor(Math.min(...aAcross)) - 2)
  const iTop = Math.max(0, Math.floor(Math.min(...aDown)) - 2)
  const iRight = Math.min(iWide, Math.ceil(Math.max(...aAcross)) + 2)
  const iBottom = Math.min(iHigh, Math.ceil(Math.max(...aDown)) + 2)
  return iRight > iLeft && iBottom > iTop ? { x: iLeft, y: iTop, w: iRight - iLeft, h: iBottom - iTop } : null
}
/** And what those dots take up in the units of the drawing. */
export function unitsUnder({ x, y, w, h }: Box, [a, b, c, d, e, f]: Grid): Box {
  const fSize = a * d - b * c
  const aSpots = [x, x + w].flatMap((fX) => [y, y + h].map((fY) => [(d * (fX - e) - c * (fY - f)) / fSize, (a * (fY - f) - b * (fX - e)) / fSize]))
  const aAcross = aSpots.map(([fX]) => fX)
  const aDown = aSpots.map(([, fY]) => fY)
  const [fLeft, fTop] = [Math.min(...aAcross), Math.min(...aDown)]
  return { x: fLeft, y: fTop, w: Math.max(...aAcross) - fLeft, h: Math.max(...aDown) - fTop }
}
function hull(oOne: Box, oOther: Box): Box {
  const x = Math.min(oOne.x, oOther.x)
  const y = Math.min(oOne.y, oOther.y)
  return { x, y, w: Math.max(oOne.x + oOne.w, oOther.x + oOther.w) - x, h: Math.max(oOne.y + oOne.h, oOther.y + oOther.h) - y }
}

/** Changes pieces of what the chip holds without handing it everything again. */
export class Patches {
  private oSheet = document.createElement('canvas')
  constructor(private oRenderer: Renderer, private bWide: boolean) {}
  /** `paint` gets a clean sheet whose first dot is the one in the corner of the piece. */
  put(oTexture: WebGLTexture, oDots: Box, paint: (oPen: Pen) => void, bCopies = false): void {
    const { oSheet } = this
    const roomy = (iSide: number): number => Math.ceil(iSide / 128) * 128
    if (oSheet.width < oDots.w || oSheet.height < oDots.h) {
      oSheet.width = Math.max(oSheet.width, roomy(oDots.w))
      oSheet.height = Math.max(oSheet.height, roomy(oDots.h))
    }
    const oPen = penOf(oSheet, this.bWide)
    oPen.save()
    oPen.setTransform(1, 0, 0, 1, 0, 0)
    oPen.clearRect(0, 0, oDots.w, oDots.h)
    oPen.beginPath()
    oPen.rect(0, 0, oDots.w, oDots.h)
    oPen.clip()
    paint(oPen)
    oPen.restore()
    this.oRenderer.patch(oTexture, oSheet, oDots, bCopies)
    // One that had to be large is not kept: phones have little memory for them
    if (oSheet.width * oSheet.height > 1e6) oSheet.width = oSheet.height = 1
  }
  /** The same piece of a sheet that is already painted. */
  copy(oTexture: WebGLTexture, oFrom: HTMLCanvasElement | OffscreenCanvas, oDots: Box, bCopies = false): void {
    this.put(oTexture, oDots, (oPen) => oPen.drawImage(oFrom, oDots.x, oDots.y, oDots.w, oDots.h, 0, 0, oDots.w, oDots.h), bCopies)
  }
}

export interface Trace {
  /** Above which layer. Without one, above all of them. */
  above?: string
  opacity: number
  blend: Layer['blend']
  tone?: Tone
  /** From its units to those of the stage. */
  into: Grid
  /** How many points it has. It changes all at once if it is not a line. */
  points: () => number
  /** What is seen differently since it had `iShown` of them. */
  changed: (iShown: number) => Box
  paint: (oPen: Pen, base: (oPen: Pen) => void, oNear: Box) => void
}
interface Room {
  w: number
  h: number
  dots: number
  /** What the page takes up, in dots. */
  page: Box
}

export class LiveSheet {
  /** What is being drawn, if it has to go among the layers. */
  among: Trace | null = null
  texture: WebGLTexture | undefined
  private oNow: Trace | null = null
  private bOver = false
  private bLeaving = false
  private iShown = 0
  private oLast: Box | null = null
  private iFrame = 0

  constructor(private oOver: HTMLCanvasElement, private oRenderer: Renderer, private oPatches: Patches, private bWide: boolean, private room: () => Room, private paint: () => void) {}

  get busy(): boolean {
    return !!this.oNow
  }
  /** Shows it as it is now. `bOnTop` is when it has nothing above and covers what is under it without more. */
  show(oTrace: Trace, bOnTop: boolean): void {
    const { w, h } = this.room()
    if (!this.oNow || (this.bOver && (this.oOver.width !== w || this.oOver.height !== h))) this.start(oTrace, bOnTop)
    this.oNow = oTrace
    if (!this.bOver) this.among = oTrace
    if (!this.iFrame) this.iFrame = requestAnimationFrame(() => this.trace())
  }
  end(): void {
    cancelAnimationFrame(this.iFrame)
    this.iFrame = 0
    this.bLeaving = !!this.oNow && this.bOver
    this.oNow = this.among = null
  }
  /** What it has become is now on the screen. The sheet is cleaned one frame later, so that there is never a gap. */
  settled(): void {
    if (!this.bLeaving) return
    this.bLeaving = false
    requestAnimationFrame(() => !this.oNow && this.wipe())
  }
  /** Nothing is going to be drawn for now: its memory is given back. */
  rest(): void {
    this.end()
    this.bLeaving = false
    this.oOver.width = this.oOver.height = 1
    this.oRenderer.forget(this.texture)
    this.texture = undefined
  }

  private wipe(): void {
    const oPen = penOf(this.oOver, this.bWide)
    oPen.setTransform(1, 0, 0, 1, 0, 0)
    oPen.clearRect(0, 0, this.oOver.width, this.oOver.height)
  }
  private start(oTrace: Trace, bOnTop: boolean): void {
    const { w, h } = this.room()
    this.bOver = bOnTop
    this.bLeaving = false
    this.iShown = 0
    this.oLast = null
    if (!bOnTop) {
      this.texture = this.oRenderer.clean(w, h, this.texture)
      return
    }
    if (this.oOver.width !== w || this.oOver.height !== h) {
      this.oOver.width = w
      this.oOver.height = h
    } else this.wipe()
    this.oOver.style.opacity = String(oTrace.opacity)
  }
  private trace(): void {
    this.iFrame = 0
    const oTrace = this.oNow
    if (!oTrace) return
    const { w, h, dots: fDots, page: oPage } = this.room()
    const oIs = oTrace.changed(this.iShown)
    const oChanged = this.oLast ? hull(this.oLast, oIs) : oIs
    // What is not a line leaves the place where it was
    this.oLast = oTrace.points() > 0 ? null : oIs
    this.iShown = oTrace.points()
    const oInto = oTrace.into.map((fValue) => fValue * fDots) as Grid
    const oDots = dotsUnder(oChanged, oInto, w, h)
    if (!oDots) return
    const oNear = unitsUnder(oDots, oInto)
    const [a, b, c, d, e, f] = oInto
    if (!this.bOver) {
      this.oPatches.put(this.texture!, oDots, (oPen) => oTrace.paint(oPen, (oOn) => oOn.setTransform(a, b, c, d, e - oDots.x, f - oDots.y), oNear))
      return this.paint()
    }
    const oPen = penOf(this.oOver, this.bWide)
    oPen.save()
    oPen.setTransform(1, 0, 0, 1, 0, 0)
    oPen.clearRect(oDots.x, oDots.y, oDots.w, oDots.h)
    for (const oEdge of [oDots, oPage]) {
      oPen.beginPath()
      oPen.rect(oEdge.x, oEdge.y, oEdge.w, oEdge.h)
      oPen.clip()
    }
    oTrace.paint(oPen, (oOn) => oOn.setTransform(a, b, c, d, e, f), oNear)
    oPen.restore()
  }
}
