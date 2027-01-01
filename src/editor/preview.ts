/* What is seen while editing. It works with copies of the photos at the size of the screen; when the view is
   enlarged and the hand stops, it brings the piece that is seen from the original, so that it is sharp. */

import { penOf } from '../engine/colour'
import { aroundOf } from '../engine/export-photo'
import { maskSheet, paintStroke } from '../engine/mask'
import { intoLayer, overlap, PLAIN, seenThrough, WHOLE, type Box } from '../engine/recipe'
import { Renderer, type Around, type Drawn } from '../engine/renderer'
import { scanOf } from '../engine/tone'
import { aspectOf, lookOf, masksPage, picturesIn, sheetRatio, type Doc, type Layer, type Mask, type Stroke, type TextLayer } from '../project/model'
import { openPhoto } from '../project/photos'
import { areReady, openFonts } from '../text/fonts'
import { paintText } from '../text/paint'
import type { TextBody } from '../text/style'
import { paletteOf } from './palette'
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
/** A photo that fills the letters of a text, no larger than needed. */
export async function fillingFrom(sPicture: string, iLongest: number, bWide: boolean): Promise<HTMLCanvasElement> {
  const oBitmap = await openPhoto(sPicture)
  const fScale = Math.min(1, iLongest / Math.max(oBitmap.width, oBitmap.height))
  const oSheet = document.createElement('canvas')
  oSheet.width = Math.max(1, Math.round(oBitmap.width * fScale))
  oSheet.height = Math.max(1, Math.round(oBitmap.height * fScale))
  penOf(oSheet, bWide).drawImage(oBitmap, 0, 0, oSheet.width, oSheet.height)
  oBitmap.close()
  return oSheet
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

/** A text that is already painted, and the size it was painted at. */
interface TextCopy {
  text: TextBody
  texture: WebGLTexture
  wide: number
  filled: boolean
}
const TEXT_SIDE = 4096
const FILL_SIDE = 1600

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
  private mTexts = new Map<string, TextCopy>()
  /** The photos that fill letters, which are painted and not handed to the chip. */
  private mFillings = new Map<string, HTMLCanvasElement | null>()
  private oPainted = document.createElement('canvas')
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
    for (const [sLayer, oText] of this.mTexts) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oText.texture)
      this.mTexts.delete(sLayer)
    }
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
    if (oLayer.kind === 'text') return undefined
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

  /** The colours that there are most of in the photo of the project. */
  palette(): string[] {
    const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
    const oSquare = oFirst?.kind === 'photo' ? this.mCopies.get(oFirst.picture)?.square : undefined
    return oSquare ? paletteOf(oSquare.getContext('2d')!.getImageData(0, 0, SQUARE, SQUARE).data) : []
  }
  /** What is being seen, as a sheet on which a colour can be read. */
  still(): HTMLCanvasElement {
    const oSheet = document.createElement('canvas')
    oSheet.width = this.oCanvas.width
    oSheet.height = this.oCanvas.height
    this.paint()
    oSheet.getContext('2d', { willReadFrequently: true })!.drawImage(this.oCanvas, 0, 0)
    return oSheet
  }

  // ---- Texts -----------------------------------------------------------------------------------

  /** Dots that the sheet of a text takes up on the screen from side to side. */
  private textWide(oLayer: TextLayer): number {
    const { box: oBox } = lookOf(oLayer, aspectOf(this.doc))
    return Math.max(8, Math.min(TEXT_SIDE, oBox.w * this.doc.w * this.camera.zoom * this.fDots))
  }
  /** A text is painted again when it changes, and when it is seen at another size. While it grows under the fingers,
      what there is will do. */
  private textOf(oLayer: TextLayer, bExact = false): WebGLTexture | undefined {
    const oKept = this.mTexts.get(oLayer.id)
    const fWide = this.textWide(oLayer)
    const fOff = oKept ? fWide / oKept.wide : 0
    const bSame = oKept?.text === oLayer.text && oKept.filled
    if (bSame && (bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3)) return oKept.texture
    if (!areReady(oLayer.text)) {
      void openFonts(oLayer.text).then(() => this.paintSoon())
      return oKept?.texture
    }
    const [sFilling] = picturesIn(oLayer)
    const oFilling = sFilling ? this.fillingOf(sFilling) : undefined
    paintText(oLayer.text, Math.round(fWide), this.bWide, oFilling ?? undefined, this.oPainted)
    const oTexture = this.oRenderer.upload(this.oPainted, oKept?.texture, true)
    this.mTexts.set(oLayer.id, { text: oLayer.text, texture: oTexture, wide: fWide, filled: !sFilling || oFilling !== undefined })
    return oTexture
  }
  private fillingOf(sPicture: string): HTMLCanvasElement | null | undefined {
    if (this.mFillings.has(sPicture)) return this.mFillings.get(sPicture) ?? undefined
    this.mFillings.set(sPicture, null)
    void fillingFrom(sPicture, FILL_SIDE, this.bWide).then(
      (oSheet) => {
        this.mFillings.set(sPicture, oSheet)
        this.paintSoon()
      },
      (oError: Error) => this.tell.missing(oError.message),
    )
    return undefined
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
    const oShared = { look: oLook, mask: oMask && { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
    if (oLayer.kind === 'adjust') return oShared
    if (oLayer.kind === 'text') {
      const oTexture = this.textOf(oLayer)
      return oTexture ? { ...oShared, texture: oTexture } : null
    }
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
      screen: { stage: this.aStage, square: this.rehearsing ? 0 : 8 * this.fDots, veil: oVeiled && this.veiled(oVeiled) },
    })
    clearTimeout(this.iStill)
    this.iStill = window.setTimeout(() => void this.sharpen(), STILL)
  }

  /** What tints the part that a mask hides: the layer or, when the mask is of the page, all of it. */
  private veiled(oLayer: Layer): Drawn | undefined {
    const oMask = this.maskOf(oLayer)
    if (!oMask) return undefined
    return { look: masksPage(oLayer) ? { ...lookOf(oLayer, 1), box: WHOLE, turn: 0, leanX: 0, leanY: 0 } : lookOf(oLayer, aspectOf(this.doc)), mask: { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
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
    // The letters, at the size at which they have stayed
    for (const oLayer of this.doc.layers) {
      if (oLayer.kind !== 'text' || oLayer.hidden || !areReady(oLayer.text)) continue
      const oWas = this.mTexts.get(oLayer.id)
      this.textOf(oLayer, true)
      if (this.mTexts.get(oLayer.id) !== oWas) this.paintSoon()
    }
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
