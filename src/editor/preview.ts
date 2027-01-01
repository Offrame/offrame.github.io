/* What is seen while editing. It works with copies of the photos at the size of the screen; when the view is
   enlarged and the hand stops, it brings the piece that is seen from the original, so that it is sharp. */

import { paintBack } from '../collage/back'
import { celled, lookIn, roomOf } from '../collage/collage'
import { penOf } from '../engine/colour'
import { aroundOf } from '../engine/export-photo'
import { maskSheet, paintStroke } from '../engine/mask'
import { intoLayer, overlap, PLAIN, seenThrough, WHOLE, type Box } from '../engine/recipe'
import { Renderer, type Around, type Drawn } from '../engine/renderer'
import { scanOf, SILENT, type Tone } from '../engine/tone'
import { aspectOf, faceOf, lookOf, masksPage, picturesIn, sheetRatio, toneOfLayer, type Back, type Doc, type Layer, type Mask, type DrawLayer, type PhotoLayer, type StickerLayer, type Stroke, type TextLayer } from '../project/model'
import { drawFixed, paintPass, type OpenFix, type Pass } from '../fill/patch'
import { closeFixes, openFixes, openPhoto } from '../project/photos'
import type { Ink } from '../ink/ink'
import { sizeFor } from '../engine/sheets'
import { paintMark } from '../ink/paint'
import { paintSticker, type Dress } from '../sticker/sticker'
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
/** The same for a drawing, with its sheet at hand so that it can be rubbed out as the finger goes by. */
interface InkCopy {
  /** Those that are painted on it. None at all when what it has is no longer good. */
  marks: Ink[] | null
  sheet: HTMLCanvasElement
  texture: WebGLTexture
  /** Dots that each unit of the drawing takes up, and the piece of it that the sheet holds. */
  scale: number
  region: Box
}
/** A stroke that is still being made. It is painted on the screen, right above the layer it will be part of. */
export interface LiveInk {
  mark: Ink
  /** Above which layer. Without one, above all of them. */
  above?: string
  /** From the units of the drawing to those of the stage. */
  into: [number, number, number, number, number, number]
  opacity: number
  blend: Layer['blend']
}
/** A sticker that is already painted, and what is needed to paint it again: the piece of photo that it takes up, and its shape. */
interface StickerCopy {
  cut: string
  dress: Dress
  texture: WebGLTexture
  around: Around
  wide: number
}
interface Piece {
  photo: HTMLCanvasElement
  cut: HTMLCanvasElement
  thumb: string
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
  /** The last copy that was seen of each layer. */
  private mFaces = new Map<string, string>()
  private oQueue: Promise<void> = Promise.resolve()
  /** Photos that could not be opened. */
  private oLost = new Set<string>()
  private oBack: { of: Back; aspect: number; texture: WebGLTexture } | null = null
  private mLoading = new Map<string, Promise<void>>()
  private mMasks = new Map<string, MaskCopy>()
  private mDetails = new Map<string, Detail>()
  private mTexts = new Map<string, TextCopy>()
  /** The photos that fill letters, which are painted and not handed to the chip. */
  private mFillings = new Map<string, HTMLCanvasElement | null>()
  private oPainted = document.createElement('canvas')
  private mInks = new Map<string, InkCopy>()
  private mStickers = new Map<string, StickerCopy>()
  private mPieces = new Map<string, Promise<Piece> | Piece>()
  private oLive: (Omit<LiveInk, 'mark' | 'into'> & { tone?: Tone }) | null = null
  /** The photo in hand as a sheet, for copying parts of it while the finger goes by. */
  private oBench: { face: string; sheet: HTMLCanvasElement } | null = null
  private oLiveSheet = document.createElement('canvas')
  private oLiveTexture: WebGLTexture | undefined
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
    for (const oLayer of oDoc.layers) if (oLayer.kind === 'photo') void this.load(oLayer)
    this.dropFaces()
    for (const [sLayer, oText] of this.mTexts) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oText.texture)
      this.mTexts.delete(sLayer)
    }
    for (const [sLayer, oInk] of this.mInks) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oInk.texture)
      this.mInks.delete(sLayer)
    }
    for (const [sLayer, oSticker] of this.mStickers) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oSticker.texture)
      this.oRenderer.forgetAround(oSticker.around)
      this.mStickers.delete(sLayer)
    }
    this.paintSoon()
  }

  // ---- Pictures --------------------------------------------------------------------------------

  /** Keeps a copy the size of the screen of a photo that is already open, and closes it. */
  private take(sFace: string, oBitmap: ImageBitmap, aFixes: OpenFix[]): void {
    const fScale = Math.min(1, this.copySide / Math.max(oBitmap.width, oBitmap.height))
    const oSmall = new OffscreenCanvas(Math.max(1, Math.round(oBitmap.width * fScale)), Math.max(1, Math.round(oBitmap.height * fScale)))
    drawFixed(penOf(oSmall, this.bWide), oBitmap, aFixes, { x: 0, y: 0, w: oBitmap.width, h: oBitmap.height }, oSmall.width, oSmall.height)
    const oThumb = document.createElement('canvas')
    const fThumb = 108 / Math.min(oSmall.width, oSmall.height)
    oThumb.width = Math.round(oSmall.width * fThumb)
    oThumb.height = Math.round(oSmall.height * fThumb)
    oThumb.getContext('2d')!.drawImage(oSmall, 0, 0, oThumb.width, oThumb.height)
    const aPixels = oThumb.getContext('2d')!.getImageData(0, 0, oThumb.width, oThumb.height).data
    this.mCopies.set(sFace, { texture: this.oRenderer.upload(oSmall), around: aroundOf(this.oRenderer, oSmall), scan: scanOf(aPixels), square: squareOf(oSmall, this.bWide), thumb: oThumb.toDataURL('image/webp', 0.8), w: oSmall.width, h: oSmall.height, full: oBitmap.width })
    oSmall.width = oSmall.height = 1
    oBitmap.close()
    closeFixes(aFixes)
    this.paintSoon()
    this.tell.ready()
  }
  /** In a collage each photo is seen smaller, and there are many: smaller copies will do. */
  private get copySide(): number {
    const iCells = this.doc.grid?.cells.length ?? 1
    return iCells > 4 ? 1280 : iCells > 1 ? 1600 : COPY_SIDE
  }
  private load(oLayer: PhotoLayer): Promise<void> {
    const sFace = faceOf(oLayer)
    if (this.mCopies.has(sFace) || this.oLost.has(oLayer.picture)) return Promise.resolve()
    let oLoading = this.mLoading.get(sFace)
    if (!oLoading) {
      // One after another: several large photos open at once are more than a phone can take
      oLoading = this.oQueue.then(async () => {
        if (this.bGone) return
        const oBitmap = await openPhoto(oLayer.picture)
        const aFixes = await openFixes(oLayer.fixes)
        if (this.bGone) oBitmap.close()
        else this.take(sFace, oBitmap, aFixes)
      })
        .catch((oError: Error) => {
          // It is not waited for any more: what there is can be seen, and the layer can be taken away
          this.oLost.add(oLayer.picture)
          this.tell.missing(oError.message)
          this.tell.ready()
        })
        .finally(() => this.mLoading.delete(sFace))
      this.mLoading.set(sFace, (this.oQueue = oLoading))
    }
    return oLoading
  }
  /** The copy of a photo or, while the one with what has just been put right in it is being made, the one there was. */
  private copyOf(oLayer: PhotoLayer): Copy | undefined {
    const oCopy = this.mCopies.get(faceOf(oLayer))
    if (oCopy) this.mFaces.set(oLayer.id, faceOf(oLayer))
    return oCopy ?? this.mCopies.get(this.mFaces.get(oLayer.id) ?? '')
  }
  /** Each thing that is put right makes another copy of the photo: only the ones that are seen are kept. */
  private dropFaces(): void {
    const aSeen = new Set(this.doc.layers.flatMap((oLayer) => (oLayer.kind === 'photo' ? [faceOf(oLayer), this.mFaces.get(oLayer.id) ?? ''] : [])))
    for (const [sFace, oCopy] of this.mCopies) {
      if (!sFace.includes('+') || aSeen.has(sFace)) continue
      this.oRenderer.forget(oCopy.texture)
      this.oRenderer.forgetAround(oCopy.around)
      this.mCopies.delete(sFace)
    }
  }
  /** What a layer lacks. For one without a picture, what the picture under it all lacks. */
  scanFor(oLayer: Layer): number[] | undefined {
    const oPicture = oLayer.kind === 'photo' ? oLayer : this.doc.layers.find((oOne) => oOne.kind === 'photo')
    return oPicture?.kind === 'photo' ? this.copyOf(oPicture)?.scan : undefined
  }
  /** What a filter would be tried on: the photo of the layer or, if it has none, what is under it. */
  squareFor(oLayer: Layer): HTMLCanvasElement | undefined {
    if (oLayer.kind === 'text' || oLayer.kind === 'draw') return undefined
    if (oLayer.kind === 'sticker') {
      const oPiece = this.pieceOf(oLayer)
      return oPiece instanceof Promise ? undefined : squareOf(oPiece.photo, this.bWide)
    }
    if (oLayer.kind === 'photo') return this.copyOf(oLayer)?.square
    const aUnder = this.doc.layers.slice(0, this.doc.layers.indexOf(oLayer)).filter((oOne) => !oOne.hidden)
    return this.loading ? undefined : squareOf(this.snap(SQUARE * 2, aUnder), this.bWide)
  }
  async thumbOf(oLayer: PhotoLayer): Promise<string | undefined> {
    await this.load(oLayer)
    return this.mCopies.get(faceOf(oLayer))?.thumb
  }
  get loading(): boolean {
    return this.doc.layers.some((oLayer) => oLayer.kind === 'photo' && !oLayer.hidden && !this.oLost.has(oLayer.picture) && !this.copyOf(oLayer))
  }

  /** The colours that there are most of in the photo of the project. */
  palette(): string[] {
    const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
    const oSquare = oFirst?.kind === 'photo' ? this.copyOf(oFirst)?.square : undefined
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

  /** Dots that the sheet of a text or of a drawing takes up on the screen from side to side. */
  private sheetWide(oLayer: TextLayer | DrawLayer | StickerLayer): number {
    const { box: oBox } = lookOf(oLayer, aspectOf(this.doc))
    return Math.max(8, Math.min(TEXT_SIDE, oBox.w * this.doc.w * this.camera.zoom * this.fDots))
  }
  /** A text is painted again when it changes, and when it is seen at another size. While it grows under the fingers,
      what there is will do. */
  private textOf(oLayer: TextLayer, bExact = false): WebGLTexture | undefined {
    const oKept = this.mTexts.get(oLayer.id)
    const fWide = this.sheetWide(oLayer)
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
  // ---- Stickers --------------------------------------------------------------------------------

  private pieceOf({ picture: sPicture, cut: sCut, part: oPart }: StickerLayer): Promise<Piece> | Piece {
    let oPiece = this.mPieces.get(sCut)
    if (!oPiece) {
      oPiece = (async () => {
        const oBitmap = await openPhoto(sPicture)
        const oPhoto = document.createElement('canvas')
        const fScale = Math.min(1, FILL_SIDE / Math.max(oPart.w * oBitmap.width, oPart.h * oBitmap.height))
        oPhoto.width = Math.max(1, Math.round(oPart.w * oBitmap.width * fScale))
        oPhoto.height = Math.max(1, Math.round(oPart.h * oBitmap.height * fScale))
        penOf(oPhoto, this.bWide).drawImage(oBitmap, oPart.x * oBitmap.width, oPart.y * oBitmap.height, oPart.w * oBitmap.width, oPart.h * oBitmap.height, 0, 0, oPhoto.width, oPhoto.height)
        oBitmap.close()
        const oCut = await fillingFrom(sCut, FILL_SIDE, false)
        const oThumb = paintSticker({ ratio: oPhoto.width / oPhoto.height, dress: {}, margin: { x: 0, y: 0 } }, oPhoto, WHOLE, oCut, 120, false)
        const oMade = { photo: oPhoto, cut: oCut, thumb: oThumb.toDataURL() }
        this.mPieces.set(sCut, oMade)
        return oMade
      })()
      this.mPieces.set(sCut, oPiece)
      oPiece.then(() => this.paintSoon(), (oError: Error) => this.tell.missing(oError.message))
    }
    return oPiece
  }
  private stickerOf(oLayer: StickerLayer, bExact = false): StickerCopy | undefined {
    const oKept = this.mStickers.get(oLayer.id)
    const fWide = this.sheetWide(oLayer)
    const fOff = oKept ? fWide / oKept.wide : 0
    if (oKept?.dress === oLayer.dress && oKept.cut === oLayer.cut && (bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3)) return oKept
    const oPiece = this.pieceOf(oLayer)
    if (oPiece instanceof Promise) return oKept
    paintSticker(oLayer, oPiece.photo, WHOLE, oPiece.cut, Math.round(fWide), this.bWide, this.oPainted)
    if (oKept) this.oRenderer.forgetAround(oKept.around)
    const oNew = { cut: oLayer.cut, dress: oLayer.dress, texture: this.oRenderer.upload(this.oPainted, oKept?.texture, true), around: aroundOf(this.oRenderer, this.oPainted), wide: fWide }
    this.mStickers.set(oLayer.id, oNew)
    return oNew
  }
  async stickerThumb(oLayer: StickerLayer): Promise<string> {
    return (await this.pieceOf(oLayer)).thumb
  }

  // ---- Drawings --------------------------------------------------------------------------------

  /** A new stroke is painted on top of the ones that there were: a drawing with a hundred takes no longer than one with two. */
  private inkOf(oLayer: DrawLayer, bExact = false): InkCopy {
    const { marks: aMarks, frame: oFrame } = oLayer
    const oKept = this.mInks.get(oLayer.id)
    const fScale = this.sheetWide(oLayer) / oFrame.w
    const fOff = oKept ? fScale / oKept.scale : 0
    const bFits = bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3
    if (oKept && oKept.marks === aMarks && bFits) return oKept
    const bMore = !!oKept?.marks && bFits && oKept.marks.length < aMarks.length && oKept.marks.every((oMark, i) => oMark === aMarks[i])
    const oNew = bMore ? this.growInk(oKept as InkCopy & { marks: Ink[] }, aMarks, oFrame) : this.startInk(aMarks, oFrame, fScale, oKept)
    this.oRenderer.upload(oNew.sheet, oNew.texture, true)
    this.mInks.set(oLayer.id, oNew)
    return oNew
  }
  private startInk(aMarks: Ink[], oFrame: Box, fAsked: number, oKept?: InkCopy): InkCopy {
    const { scale: fScale } = sizeFor(fAsked * oFrame.w, oFrame.w, oFrame.h)
    const oSheet = oKept?.sheet ?? document.createElement('canvas')
    oSheet.width = Math.ceil(oFrame.w * fScale)
    oSheet.height = Math.ceil(oFrame.h * fScale)
    const oNew: InkCopy = { marks: aMarks, sheet: oSheet, texture: oKept?.texture ?? this.oRenderer.upload(oSheet), scale: fScale, region: { x: oFrame.x, y: oFrame.y, w: oSheet.width / fScale, h: oSheet.height / fScale } }
    this.paintOn(oNew, aMarks)
    return oNew
  }
  private growInk({ marks: aWas, sheet: oWas, texture: oTexture, scale: fScale, region: oRegion }: InkCopy & { marks: Ink[] }, aMarks: Ink[], oFrame: Box): InkCopy {
    // In whole dots, so that what was painted is not touched
    const iLeft = Math.max(0, Math.ceil((oRegion.x - oFrame.x) * fScale))
    const iTop = Math.max(0, Math.ceil((oRegion.y - oFrame.y) * fScale))
    const w = oWas.width + iLeft + Math.max(0, Math.ceil((oFrame.x + oFrame.w - oRegion.x - oRegion.w) * fScale))
    const h = oWas.height + iTop + Math.max(0, Math.ceil((oFrame.y + oFrame.h - oRegion.y - oRegion.h) * fScale))
    let oSheet = oWas
    if (w !== oWas.width || h !== oWas.height) {
      oSheet = document.createElement('canvas')
      oSheet.width = w
      oSheet.height = h
      penOf(oSheet, this.bWide).drawImage(oWas, iLeft, iTop)
      oWas.width = oWas.height = 1
    }
    const oNew: InkCopy = { marks: aMarks, sheet: oSheet, texture: oTexture, scale: fScale, region: { x: oRegion.x - iLeft / fScale, y: oRegion.y - iTop / fScale, w: w / fScale, h: h / fScale } }
    this.paintOn(oNew, aMarks.slice(aWas.length))
    return oNew
  }
  private paintOn({ sheet: oSheet, scale: fScale, region: oRegion }: InkCopy, aMarks: Ink[]): void {
    const oPen = penOf(oSheet, this.bWide)
    for (const oMark of aMarks) paintMark(oPen, oMark, (oOn) => oOn.setTransform(fScale, 0, 0, fScale, -oRegion.x * fScale, -oRegion.y * fScale), this.bWide)
  }
  /** Shows a stroke that is being made, or takes it off. */
  drawLive(oLive: LiveInk | null): void {
    this.oLive = oLive
    if (oLive) {
      const { oLiveSheet: oSheet } = this
      oSheet.width = this.oCanvas.width
      oSheet.height = this.oCanvas.height
      paintMark(penOf(oSheet, this.bWide), oLive.mark, (oOn) => oOn.setTransform(...(oLive.into.map((fValue) => fValue * this.fDots) as LiveInk['into'])), this.bWide)
      this.oLiveTexture = this.oRenderer.upload(oSheet, this.oLiveTexture)
    }
    this.paintSoon()
  }
  /** When it has what was last put right in it. */
  seen(oLayer: PhotoLayer): Promise<void> {
    return this.load(oLayer)
  }
  async layBench(oLayer: PhotoLayer): Promise<void> {
    const sFace = faceOf(oLayer)
    if (this.oBench?.face === sFace) return
    const oBitmap = await openPhoto(oLayer.picture)
    const aFixes = await openFixes(oLayer.fixes)
    const fScale = Math.min(1, COPY_SIDE / Math.max(oBitmap.width, oBitmap.height))
    const oSheet = this.oBench?.sheet ?? document.createElement('canvas')
    oSheet.width = Math.round(oBitmap.width * fScale)
    oSheet.height = Math.round(oBitmap.height * fScale)
    drawFixed(penOf(oSheet, this.bWide), oBitmap, aFixes, { x: 0, y: 0, w: oBitmap.width, h: oBitmap.height }, oSheet.width, oSheet.height)
    oBitmap.close()
    closeFixes(aFixes)
    this.oBench = { face: sFace, sheet: oSheet }
  }
  clearBench(): void {
    if (this.oBench) this.oBench.sheet.width = this.oBench.sheet.height = 1
    this.oBench = null
  }
  /** The photo, moved, where the finger has been so far. `aInto` takes a point of the photo to the stage, with its width as unit. */
  cloneLive(oLayer: PhotoLayer, oPass: Pass, oAway: { x: number; y: number }, aInto: LiveInk['into']): void {
    if (!this.oBench) return
    const { oLiveSheet: oSheet } = this
    oSheet.width = this.oCanvas.width
    oSheet.height = this.oCanvas.height
    const oPen = penOf(oSheet, this.bWide)
    oPen.setTransform(...(aInto.map((fValue) => fValue * this.fDots) as LiveInk['into']))
    paintPass(oPen, oPass, 1, 1 / oLayer.ratio, false, 0)
    oPen.globalCompositeOperation = 'source-in'
    oPen.drawImage(this.oBench.sheet, oAway.x, oAway.y / oLayer.ratio, 1, 1 / oLayer.ratio)
    this.oLive = { above: oLayer.id, opacity: oLayer.opacity / 100, blend: oLayer.blend, tone: toneOfLayer(oLayer) }
    this.oLiveTexture = this.oRenderer.upload(oSheet, this.oLiveTexture)
    this.paintSoon()
  }
  /** Rubs out of a drawing what has just been gone over, without waiting for the end. */
  rubLive(oLayer: DrawLayer, oMark: Ink): void {
    const oCopy = this.inkOf(oLayer)
    this.paintOn(oCopy, [oMark])
    this.oRenderer.upload(oCopy.sheet, oCopy.texture, true)
    this.paintSoon()
  }
  /** What was being rubbed out is left as it was. */
  spoilInk(sLayer: string): void {
    const oCopy = this.mInks.get(sLayer)
    if (oCopy) oCopy.marks = null
    this.paintSoon()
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
    const oLook = lookIn(this.doc, oLayer)
    const oMask = this.maskOf(oLayer)
    const oShared = { look: oLook, mask: oMask && { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
    if (oLayer.kind === 'adjust') return oShared
    if (oLayer.kind === 'text') {
      const oTexture = this.textOf(oLayer)
      return oTexture ? { ...oShared, texture: oTexture } : null
    }
    if (oLayer.kind === 'sticker') {
      const oSticker = this.stickerOf(oLayer)
      return oSticker ? { ...oShared, texture: oSticker.texture, around: oSticker.around } : null
    }
    if (oLayer.kind === 'draw') {
      const { frame: oFrame } = oLayer
      const { texture: oTexture, region: oRegion } = this.inkOf(oLayer)
      return { ...oShared, texture: oTexture, part: { x: (oRegion.x - oFrame.x) / oFrame.w, y: (oRegion.y - oFrame.y) / oFrame.h, w: oRegion.w / oFrame.w, h: oRegion.h / oFrame.h } }
    }
    const oCopy = this.copyOf(oLayer)
    if (!oCopy) return null
    const oDetail = bDetail ? this.mDetails.get(oLayer.id) : undefined
    const oDrawn = { ...oShared, around: oCopy.around }
    return oDetail?.key === this.keyOf(oLayer) ? { ...oDrawn, texture: oDetail.texture, part: oDetail.part } : { ...oDrawn, texture: oCopy.texture }
  }
  /** What is behind everything, if the project has something there. */
  private backDrawn(): Drawn[] {
    const { back: oBack } = this.doc
    const fAspect = aspectOf(this.doc)
    if (!oBack) return []
    if (this.oBack?.of !== oBack || this.oBack.aspect !== fAspect) {
      const oPhoto = oBack.kind === 'soft' ? this.fillingOf(oBack.picture) : undefined
      // While its photo is being opened, the one that there was
      if (oBack.kind !== 'soft' || oPhoto) this.oBack = { of: oBack, aspect: fAspect, texture: this.oRenderer.upload(paintBack(oBack, fAspect, this.bWide, oPhoto ?? undefined), this.oBack?.texture) }
    }
    return this.oBack ? [{ texture: this.oBack.texture, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT } }] : []
  }
  private pile(bDetail: boolean): Drawn[] {
    if (this.original) {
      const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
      const aPhotos = this.doc.grid ? celled(this.doc) : oFirst?.kind === 'photo' ? [oFirst] : []
      return [...this.backDrawn(), ...aPhotos.flatMap((oLayer) => this.drawnOne({ ...oLayer, recipe: PLAIN, filter: undefined, mask: undefined, opacity: 100, blend: 'normal' }, bDetail))]
    }
    const aLayers = this.doc.layers.filter((oLayer) => !oLayer.hidden)
    const oLive = bDetail ? this.liveDrawn() : undefined
    const iLive = oLive && this.oLive?.above ? aLayers.findIndex(({ id: sId }) => sId === this.oLive!.above) : -1
    return [...this.backDrawn(), ...aLayers.flatMap((oLayer, iLayer) => [...(this.drawnOne(oLayer, bDetail)), ...(oLive && iLayer === iLive ? [oLive] : [])]), ...(oLive && iLive < 0 ? [oLive] : [])]
  }
  private drawnOne(oLayer: Layer, bDetail: boolean): Drawn[] {
    const oDrawn = this.drawn(oLayer, bDetail)
    return oDrawn ? [oDrawn] : []
  }
  private liveDrawn(): Drawn | undefined {
    if (!this.oLive || !this.oLiveTexture) return undefined
    return { texture: this.oLiveTexture, look: { box: viewOf(this.camera, this.doc, this.oStage), opacity: this.oLive.opacity, blend: this.oLive.blend, tone: this.oLive.tone ?? SILENT } }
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
    return { look: masksPage(oLayer) ? { ...lookOf(oLayer, 1), box: WHOLE, turn: 0, leanX: 0, leanY: 0 } : lookIn(this.doc, oLayer), mask: { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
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
    return oLayer.kind === 'photo' ? JSON.stringify([faceOf(oLayer), oLayer.place, this.camera, this.oStage]) : ''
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
    // Letters and drawings, at the size at which they have stayed
    for (const oLayer of this.doc.layers) {
      if (oLayer.hidden) continue
      if (oLayer.kind === 'text' && areReady(oLayer.text)) {
        const oWas = this.mTexts.get(oLayer.id)
        this.textOf(oLayer, true)
        if (this.mTexts.get(oLayer.id) !== oWas) this.paintSoon()
      } else if (oLayer.kind === 'draw' && !this.oLive) {
        const oWas = this.mInks.get(oLayer.id)
        if (this.inkOf(oLayer, true) !== oWas) this.paintSoon()
      } else if (oLayer.kind === 'sticker') {
        const oWas = this.mStickers.get(oLayer.id)
        if (this.stickerOf(oLayer, true) !== oWas) this.paintSoon()
      }
    }
    for (const oLayer of this.doc.layers) {
      if (oLayer.kind !== 'photo' || oLayer.hidden || this.mDetails.has(oLayer.id)) continue
      const oCopy = this.copyOf(oLayer)
      const fNeeded = oLayer.place.w * this.doc.w * this.camera.zoom * this.fDots
      if (!oCopy || oCopy.full <= oCopy.w || fNeeded < oCopy.w * 1.1) continue
      const oLook = lookIn(this.doc, oLayer)
      const oShown = overlap(oSight, roomOf(oLook, fAspect))
      const oPart = oShown && seenThrough(intoLayer(oLook, fAspect), oShown)
      if (!oPart) continue
      const sKey = this.keyOf(oLayer)
      const oBitmap = await openPhoto(oLayer.picture).catch(() => null)
      if (!oBitmap) continue
      const aFixes = await openFixes(oLayer.fixes).catch(() => [])
      if (this.bGone || iRound !== this.iRound) {
        oBitmap.close()
        closeFixes(aFixes)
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
      drawFixed(penOf(oPiece, this.bWide), oBitmap, aFixes, { x: iLeft, y: iTop, w: iWide, h: iHigh }, oPiece.width, oPiece.height)
      const oReal = { x: iLeft / oBitmap.width, y: iTop / oBitmap.height, w: iWide / oBitmap.width, h: iHigh / oBitmap.height }
      oBitmap.close()
      closeFixes(aFixes)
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
