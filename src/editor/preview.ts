/* What is seen while editing. It works with copies of the photos at the size of the screen; when the view is
   enlarged and the hand stops, it brings the piece that is seen from the original, so that it is sharp. */

import { penOf } from '../engine/colour'
import { aroundOf } from '../engine/export-photo'
import { maskSheet, paintStroke } from '../engine/mask'
import { intoLayer, overlap, PLAIN, seenThrough, WHOLE, type Box } from '../engine/recipe'
import { Renderer, type Around, type Drawn } from '../engine/renderer'
import { scanOf } from '../engine/tone'
import { aspectOf, lookOf, sheetRatio, type Doc, type Layer, type Mask, type Stroke } from '../project/model'
import { openPhoto } from '../project/photos'
import { viewOf, type Camera, type Size } from './view'

const COPY_SIDE = 2048
export const SQUARE = 156
function squareOf(oFrom: OffscreenCanvas | HTMLCanvasElement, bWide: boolean): HTMLCanvasElement {
  const oSquare = document.createElement('canvas')
  oSquare.width = oSquare.height = SQUARE
  const iSide = Math.min(oFrom.width, oFrom.height)
  penOf(oSquare, bWide).drawImage(oFrom, (oFrom.width - iSide) / 2, (oFrom.height - iSide) / 2, iSide, iSide, 0, 0, SQUARE, SQUARE)
  return oSquare
}
const MASK_SIDE = 1536
const STILL = 260
interface Copy {
  texture: WebGLTexture
  /** What surrounds each of its points, for the controls that look at it. */
  around: Around
  /** What it lacks, for correcting it with one touch. */
  scan: number[]
  /** For the list of layers. */
  thumb: string
  /** A small square of it, for trying filters on. */
  square: HTMLCanvasElement
  w: number
  h: number
  /** Width of the original. */
  full: number
}
interface MaskCopy {
  mask: Mask
  sheet: OffscreenCanvas
  texture: WebGLTexture
}
interface Detail {
  texture: WebGLTexture
  part: Box
  /** What it was made for. Anything else and it no longer fits. */
  key: string
}

export class Preview {
  doc: Doc = { w: 1, h: 1, layers: [] }
  camera: Camera = { x: 0, y: 0, zoom: 1 }
  /** Shows the first photo as it came. */
  original = false
  /** The layer whose mask is being painted, to tint what it hides. */
  veil = ''
  private oStage: Size = { w: 1, h: 1 }
  private fDots = 1
  private oRenderer: Renderer
  private mCopies = new Map<string, Copy>()
  private mLoading = new Map<string, Promise<void>>()
  private mMasks = new Map<string, MaskCopy>()
  private mDetails = new Map<string, Detail>()
  private iFrame = 0
  private iStill = 0
  private iRound = 0
  private bGone = false
  /** While the crop is being decided, what is shown is not the document but a rehearsal of it. */
  rehearsing = false

  constructor(private oCanvas: HTMLCanvasElement, private aStage: [number, number, number], private tell: { missing: (sWhy: string) => void; lost: () => void; ready: () => void }, private bWide = false) {
    this.oRenderer = new Renderer(oCanvas, bWide)
    oCanvas.addEventListener('webglcontextlost', (oEvent) => {
      oEvent.preventDefault()
      if (!this.bGone) tell.lost()
    })
  }

  resize(oStage: Size): void {
    this.oStage = oStage
    this.fDots = Math.min(3, devicePixelRatio || 1)
    this.oRenderer.resize(Math.max(1, Math.round(oStage.w * this.fDots)), Math.max(1, Math.round(oStage.h * this.fDots)))
    this.paint()
  }
  show(oDoc: Doc): void {
    if (this.rehearsing) return
    this.doc = oDoc
    for (const oLayer of oDoc.layers) if (oLayer.kind === 'photo' && !this.mCopies.has(oLayer.picture)) void this.load(oLayer.picture)
    this.paintSoon()
  }

  // ---- Pictures --------------------------------------------------------------------------------

  /** Keeps a copy the size of the screen of a photo that is already open, and closes it. */
  take(sPicture: string, oBitmap: ImageBitmap): void {
    const fScale = Math.min(1, COPY_SIDE / Math.max(oBitmap.width, oBitmap.height))
    const oSmall = new OffscreenCanvas(Math.max(1, Math.round(oBitmap.width * fScale)), Math.max(1, Math.round(oBitmap.height * fScale)))
    penOf(oSmall, this.bWide).drawImage(oBitmap, 0, 0, oSmall.width, oSmall.height)
    const oThumb = document.createElement('canvas')
    const fThumb = 108 / Math.min(oSmall.width, oSmall.height)
    oThumb.width = Math.round(oSmall.width * fThumb)
    oThumb.height = Math.round(oSmall.height * fThumb)
    oThumb.getContext('2d')!.drawImage(oSmall, 0, 0, oThumb.width, oThumb.height)
    const aPixels = oThumb.getContext('2d')!.getImageData(0, 0, oThumb.width, oThumb.height).data
    this.mCopies.set(sPicture, { texture: this.oRenderer.upload(oSmall), around: aroundOf(this.oRenderer, oSmall), scan: scanOf(aPixels), square: squareOf(oSmall, this.bWide), thumb: oThumb.toDataURL('image/webp', 0.8), w: oSmall.width, h: oSmall.height, full: oBitmap.width })
    oSmall.width = oSmall.height = 1
    oBitmap.close()
    this.paintSoon()
    this.tell.ready()
  }
  private load(sPicture: string): Promise<void> {
    if (this.mCopies.has(sPicture)) return Promise.resolve()
    let oLoading = this.mLoading.get(sPicture)
    if (!oLoading) {
      oLoading = openPhoto(sPicture)
        .then((oBitmap) => (this.bGone ? oBitmap.close() : this.take(sPicture, oBitmap)))
        .catch((oError: Error) => this.tell.missing(oError.message))
      this.mLoading.set(sPicture, oLoading)
    }
    return oLoading
  }
  /** What a layer lacks. For one without a picture, what the picture under it all lacks. */
  scanFor(oLayer: Layer): number[] | undefined {
    const oPicture = oLayer.kind === 'photo' ? oLayer : this.doc.layers.find((oOne) => oOne.kind === 'photo')
    return oPicture?.kind === 'photo' ? this.mCopies.get(oPicture.picture)?.scan : undefined
  }
  /** What a filter would be tried on: the photo of the layer or, if it has none, what is under it. */
  squareFor(oLayer: Layer): HTMLCanvasElement | undefined {
    if (oLayer.kind === 'photo') return this.mCopies.get(oLayer.picture)?.square
    const aUnder = this.doc.layers.slice(0, this.doc.layers.indexOf(oLayer)).filter((oOne) => !oOne.hidden)
    return this.loading ? undefined : squareOf(this.snap(SQUARE * 2, aUnder), this.bWide)
  }
  async thumbOf(sPicture: string): Promise<string | undefined> {
    if (!this.mCopies.has(sPicture)) await this.load(sPicture)
    return this.mCopies.get(sPicture)?.thumb
  }
  get loading(): boolean {
    return this.doc.layers.some((oLayer) => oLayer.kind === 'photo' && !oLayer.hidden && !this.mCopies.has(oLayer.picture))
  }

  // ---- Masks -----------------------------------------------------------------------------------

  private maskOf(oLayer: Layer): MaskCopy | undefined {
    const oMask = oLayer.mask
    const oKept = this.mMasks.get(oLayer.id)
    if (!oMask) return undefined
    if (oKept?.mask === oMask) return oKept
    // Only the way round changed: the sheet is the same
    if (oKept && oKept.mask.strokes === oMask.strokes && oKept.mask.ramp === oMask.ramp && oKept.mask.from === oMask.from) {
      oKept.mask = oMask
      return oKept
    }
    const oSheet = maskSheet(oMask, sheetRatio(oLayer, this.doc), MASK_SIDE)
    const oNew = { mask: oMask, sheet: oSheet, texture: this.oRenderer.upload(oSheet, oKept?.texture) }
    this.mMasks.set(oLayer.id, oNew)
    return oNew
  }
  /** Paints a stroke that is still being made, from the point `iFrom` on, without waiting for it to end. */
  paintLive(oLayer: Layer, oMask: Mask, oStroke: Stroke, iFrom: number): void {
    const oCopy = this.maskOf({ ...oLayer, mask: oMask })!
    paintStroke(oCopy.sheet.getContext('2d', { alpha: false })!, oStroke, iFrom)
    this.oRenderer.upload(oCopy.sheet, oCopy.texture)
    this.paintSoon()
  }
  /** What was painted live is now the mask of the layer: there is no need to paint it again. */
  adopt(sLayer: string, oMask: Mask): void {
    const oCopy = this.mMasks.get(sLayer)
    if (oCopy) oCopy.mask = oMask
  }
  /** What was painted live is thrown away. */
  spoil(sLayer: string): void {
    const oCopy = this.mMasks.get(sLayer)
    if (oCopy) this.oRenderer.forget(oCopy.texture)
    this.mMasks.delete(sLayer)
    this.paintSoon()
  }

  // ---- Drawing ---------------------------------------------------------------------------------

  paintSoon(): void {
    if (!this.iFrame && !this.bGone) this.iFrame = requestAnimationFrame(() => this.paint())
  }
  private drawn(oLayer: Layer, bDetail: boolean): Drawn | null {
    const oLook = lookOf(oLayer, aspectOf(this.doc))
    const oMask = this.maskOf(oLayer)
    const oShared = { look: oLook, mask: oMask && { texture: oMask.texture, inverse: oMask.mask.inverse } }
    if (oLayer.kind === 'adjust') return oShared
    const oCopy = this.mCopies.get(oLayer.picture)
    if (!oCopy) return null
    const oDetail = bDetail ? this.mDetails.get(oLayer.id) : undefined
    const oDrawn = { ...oShared, around: oCopy.around }
    return oDetail?.key === this.keyOf(oLayer) ? { ...oDrawn, texture: oDetail.texture, part: oDetail.part } : { ...oDrawn, texture: oCopy.texture }
  }
  private pile(bDetail: boolean): Drawn[] {
    if (this.original) {
      const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
      const oDrawn = oFirst && this.drawn({ ...oFirst, recipe: PLAIN, filter: undefined, mask: undefined, opacity: 100, blend: 'normal' }, bDetail)
      return oDrawn ? [oDrawn] : []
    }
    return this.doc.layers.filter((oLayer) => !oLayer.hidden).flatMap((oLayer) => this.drawn(oLayer, bDetail) ?? [])
  }
  paint(): void {
    cancelAnimationFrame(this.iFrame)
    this.iFrame = 0
    if (this.bGone) return
    const oVeiled = this.doc.layers.find((oLayer) => oLayer.id === this.veil)
    this.oRenderer.draw(this.pile(true), {
      view: viewOf(this.camera, this.doc, this.oStage),
      aspect: aspectOf(this.doc),
      screen: { stage: this.aStage, square: this.rehearsing ? 0 : 8 * this.fDots, veil: (oVeiled && this.drawn(oVeiled, false)) ?? undefined },
    })
    clearTimeout(this.iStill)
    this.iStill = window.setTimeout(() => void this.sharpen(), STILL)
  }

  /** The whole document, or some of its layers, in a small picture of its own. */
  snap(iLongest: number, aLayers?: Layer[], oInto?: HTMLCanvasElement): HTMLCanvasElement {
    const { w, h } = this.doc
    const fScale = Math.min(1, iLongest / Math.max(w, h))
    const oSmall = oInto ?? document.createElement('canvas')
    oSmall.width = Math.max(1, Math.round(w * fScale))
    oSmall.height = Math.max(1, Math.round(h * fScale))
    if (this.bGone) return oSmall
    const aDrawn = aLayers ? aLayers.flatMap((oLayer) => this.drawn(oLayer, false) ?? []) : this.pile(false)
    this.oRenderer.draw(aDrawn, { view: WHOLE, aspect: aspectOf(this.doc) })
    penOf(oSmall, this.bWide).drawImage(this.oCanvas, 0, 0, oSmall.width, oSmall.height)
    // The screen is not refreshed until this ends, so nobody sees the change
    this.paint()
    return oSmall
  }

  /** Shows a document that is not the one of the project, from where it is asked. */
  rehearse(oDoc: Doc, oCamera: Camera): void {
    this.rehearsing = true
    this.doc = oDoc
    this.camera = oCamera
    this.paintSoon()
  }

  // ---- Detail ----------------------------------------------------------------------------------

  private keyOf(oLayer: Layer): string {
    return oLayer.kind === 'photo' ? JSON.stringify([oLayer.picture, oLayer.place, this.camera, this.oStage]) : ''
  }
  private async sharpen(): Promise<void> {
    const iRound = ++this.iRound
    if (this.rehearsing) return
    const fAspect = aspectOf(this.doc)
    const oSight = overlap(viewOf(this.camera, this.doc, this.oStage), WHOLE)
    for (const [sLayer, oDetail] of this.mDetails) {
      const oLayer = this.doc.layers.find(({ id: sId }) => sId === sLayer)
      if (oLayer && this.keyOf(oLayer) === oDetail.key) continue
      this.oRenderer.forget(oDetail.texture)
      this.mDetails.delete(sLayer)
    }
    if (!oSight) return
    for (const oLayer of this.doc.layers) {
      if (oLayer.kind !== 'photo' || oLayer.hidden || this.mDetails.has(oLayer.id)) continue
      const oCopy = this.mCopies.get(oLayer.picture)
      const fNeeded = oLayer.place.w * this.doc.w * this.camera.zoom * this.fDots
      if (!oCopy || oCopy.full <= oCopy.w || fNeeded < oCopy.w * 1.1) continue
      const oPart = seenThrough(intoLayer(lookOf(oLayer, fAspect), fAspect), oSight)
      if (!oPart) continue
      const sKey = this.keyOf(oLayer)
      const oBitmap = await openPhoto(oLayer.picture).catch(() => null)
      if (!oBitmap) continue
      if (this.bGone || iRound !== this.iRound) {
        oBitmap.close()
        return
      }
      // And a little around it, for the controls that look at the neighbours
      const iRim = Math.ceil(Math.max(oBitmap.width, oBitmap.height) * 0.01)
      const iLeft = Math.max(0, Math.floor(oPart.x * oBitmap.width) - iRim)
      const iTop = Math.max(0, Math.floor(oPart.y * oBitmap.height) - iRim)
      const iWide = Math.min(oBitmap.width - iLeft, Math.ceil(oPart.w * oBitmap.width) + iRim * 2)
      const iHigh = Math.min(oBitmap.height - iTop, Math.ceil(oPart.h * oBitmap.height) + iRim * 2)
      const fScale = Math.min(1, fNeeded / oBitmap.width, 4096 / Math.max(iWide, iHigh))
      const oPiece = new OffscreenCanvas(Math.max(1, Math.round(iWide * fScale)), Math.max(1, Math.round(iHigh * fScale)))
      penOf(oPiece, this.bWide).drawImage(oBitmap, iLeft, iTop, iWide, iHigh, 0, 0, oPiece.width, oPiece.height)
      const oReal = { x: iLeft / oBitmap.width, y: iTop / oBitmap.height, w: iWide / oBitmap.width, h: iHigh / oBitmap.height }
      oBitmap.close()
      this.mDetails.set(oLayer.id, { texture: this.oRenderer.upload(oPiece), part: oReal, key: sKey })
      oPiece.width = oPiece.height = 1
      this.paintSoon()
    }
  }

  dispose(): void {
    this.bGone = true
    cancelAnimationFrame(this.iFrame)
    clearTimeout(this.iStill)
    this.oRenderer.dispose()
  }
}
