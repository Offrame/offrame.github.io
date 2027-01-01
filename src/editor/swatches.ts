/* Tries many filters on a small square of the photo. It has a stage of its own, so as not to disturb the big one. */

import { penOf } from '../engine/colour'
import { aroundOf } from '../engine/export-photo'
import { WHOLE } from '../engine/recipe'
import { Renderer, type Around } from '../engine/renderer'
import type { Tone } from '../engine/tone'
import { SQUARE } from './preview'

export class Swatches {
  private oRenderer: Renderer
  private oTexture: WebGLTexture | undefined
  private oAround: Around | undefined

  constructor(private bWide: boolean) {
    this.oRenderer = new Renderer(new OffscreenCanvas(SQUARE, SQUARE), bWide)
  }
  take(oSquare: HTMLCanvasElement): void {
    const oCopy = new OffscreenCanvas(SQUARE, SQUARE)
    penOf(oCopy, this.bWide).drawImage(oSquare, 0, 0)
    this.oTexture = this.oRenderer.upload(oCopy, this.oTexture)
    this.oRenderer.forgetAround(this.oAround)
    this.oAround = aroundOf(this.oRenderer, oCopy)
  }
  paint(oTone: Tone, oInto: HTMLCanvasElement): void {
    if (!this.oTexture) return
    this.oRenderer.draw([{ texture: this.oTexture, around: this.oAround, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: oTone } }])
    if (oInto.width !== SQUARE) oInto.width = oInto.height = SQUARE
    const oPen = penOf(oInto, this.bWide)
    oPen.clearRect(0, 0, SQUARE, SQUARE)
    oPen.drawImage(this.oRenderer.canvas, 0, 0)
  }
  dispose(): void {
    this.oRenderer.dispose()
  }
}
